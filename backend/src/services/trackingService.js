import crypto from 'node:crypto';
import { Activity } from '../models/Activity.js';
import { Company } from '../models/Company.js';
import { Contact } from '../models/Contact.js';
import { Lead } from '../models/Lead.js';
import { User } from '../models/User.js';
import { AppError, ERROR_CODES } from '../utils/errors.js';
import { withTransaction } from '../utils/transaction.js';
import { recomputeForCompany } from './campaignAudienceService.js';
import {
  evaluateAndClaimCampaignTarget,
  resolveWebsiteFormCampaignForCompany,
} from './campaignService.js';
import {
  createNotification,
  createNotificationsForRecipients,
  emitNotificationsPostCommit,
} from './notificationService.js';
import {
  resolveHighIntentRecipients,
  scoreCompanyForActivity,
} from './scoringService.js';

function canonicalizeValue(value) {
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (value !== null && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) {
        sorted[key] = canonicalizeValue(value[key]);
      }
    }
    return sorted;
  }
  return value;
}

export function computeTrackingRequestHash(endpoint, body) {
  const canonical = JSON.stringify({
    endpoint,
    payload: canonicalizeValue(body),
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

async function resolveIdempotentReplay(idempotencyKey, requestHash) {
  const existing = await Activity.findOne({ idempotencyKey })
    .select('+requestHash +responseSnapshot')
    .lean();
  if (!existing) {
    return null;
  }
  if (existing.requestHash !== requestHash) {
    throw new AppError(
      409,
      ERROR_CODES.IDEMPOTENCY_CONFLICT,
      'Idempotency-Key was already used with a different request payload.'
    );
  }
  return {
    statusCode: 200,
    data: existing.responseSnapshot ?? {
      activityId: existing._id.toString(),
      eventType: existing.eventType,
      recorded: true,
    },
  };
}

function buildLeadTitle(companyName, metadata) {
  const suffix = metadata?.subject ? ` — ${metadata.subject}` : ' — Website Enquiry';
  return `${companyName}${suffix}`.slice(0, 200);
}

/**
 * `POST /api/public/tracking/events`
 */
export async function trackPublicEvent({ idempotencyKey, body, socketService }) {
  const requestHash = computeTrackingRequestHash('events', body);

  const replay = await resolveIdempotentReplay(idempotencyKey, requestHash);
  if (replay) {
    return replay;
  }

  const executeEventTransaction = async () => {
    const pendingNotifications = [];
    const responseData = await withTransaction(async (session) => {
      const contact = await Contact.findOne({ visitorId: body.visitorId })
        .select('_id companyId')
        .session(session)
        .lean();

      let company = null;
      if (contact) {
        company = await Company.findById(contact.companyId)
          .select('archivedAt ownerId name')
          .session(session)
          .lean();
      }

      const activityDoc = {
        visitorId: body.visitorId,
        eventType: body.eventType,
        page: body.page ?? null,
        sessionId: body.sessionId ?? null,
        occurredAt: body.occurredAt ?? new Date(),
        metadata: body.metadata ?? {},
        idempotencyKey,
        scorePoints: 0,
        scoreApplied: false,
        requestHash,
      };

      if (contact && company) {
        activityDoc.companyId = company._id;
        activityDoc.contactId = contact._id;
      }

      const [createdActivity] = await Activity.create([activityDoc], { session });

      const snapshot = {
        activityId: createdActivity._id.toString(),
        eventType: createdActivity.eventType,
        recorded: true,
      };

      const activitySet = { responseSnapshot: snapshot };

      // Score only when Contact belongs to an active Company (archivedAt === null).
      if (contact && company && company.archivedAt === null) {
        const scoreResult = await scoreCompanyForActivity({
          companyId: company._id,
          eventType: body.eventType,
          session,
        });

        if (scoreResult.scoreApplied) {
          activitySet.scorePoints = scoreResult.scorePoints;
          activitySet.scoreApplied = true;
          await recomputeForCompany({
            company: scoreResult.updatedCompany,
            now: new Date(),
            session,
          });
        }

        if (scoreResult.crossedHighIntent) {
          const recipients = await resolveHighIntentRecipients(company, { session });
          if (recipients.length > 0) {
            const createdNotifs = await createNotificationsForRecipients(
              recipients.map((recipientId) => ({
                recipientId,
                type: 'high_intent',
                title: 'High-intent account detected',
                message: `${company.name} reached High Intent status.`,
                entityType: 'Company',
                entityId: company._id,
              })),
              { session }
            );
            for (let i = 0; i < createdNotifs.length; i += 1) {
              pendingNotifications.push({
                recipientId: recipients[i],
                notification: createdNotifs[i],
              });
            }
          }
        }
      }

      await Activity.updateOne(
        { _id: createdActivity._id },
        { $set: activitySet },
        { session }
      );

      return snapshot;
    });

    emitNotificationsPostCommit(pendingNotifications, { socketService });
    return {
      statusCode: 201,
      data: responseData,
    };
  };

  try {
    return await executeEventTransaction();
  } catch (err) {
    if (err?.code === 11000) {
      const concurrentReplay = await resolveIdempotentReplay(idempotencyKey, requestHash);
      if (concurrentReplay) {
        return concurrentReplay;
      }
    }
    throw err;
  }
}

/**
 * `POST /api/public/tracking/identify`
 */
export async function identifyVisitor({
  idempotencyKey,
  body,
  socketService,
  timeZone,
}) {
  const requestHash = computeTrackingRequestHash('identify', body);

  const replay = await resolveIdempotentReplay(idempotencyKey, requestHash);
  if (replay) {
    return replay;
  }

  const existingContact = await Contact.findOne({ visitorId: body.visitorId }).lean();
  if (existingContact) {
    const parentCompany = await Company.findById(existingContact.companyId)
      .select('archivedAt')
      .lean();
    if (!parentCompany || parentCompany.archivedAt !== null) {
      // Approved B3: store Activity unlinked and unscored, create no Lead, return HTTP 200.
      const unlinkedSnapshot = {
        activityId: null,
        identified: false,
        leadRecorded: false,
      };
      let unlinkedActivity;
      try {
        unlinkedActivity = await Activity.create({
          visitorId: body.visitorId,
          eventType: 'contact_form_submission',
          page: body.page ?? null,
          sessionId: body.sessionId ?? null,
          occurredAt: body.occurredAt ?? new Date(),
          metadata: body.metadata ?? {},
          idempotencyKey,
          scorePoints: 0,
          scoreApplied: false,
          requestHash,
          responseSnapshot: unlinkedSnapshot,
        });
      } catch (err) {
        if (err?.code === 11000) {
          const concurrentReplay = await resolveIdempotentReplay(idempotencyKey, requestHash);
          if (concurrentReplay) {
            return concurrentReplay;
          }
        }
        throw err;
      }

      const finalResponse = {
        activityId: unlinkedActivity._id.toString(),
        identified: false,
        leadRecorded: false,
      };
      await Activity.updateOne(
        { _id: unlinkedActivity._id },
        { $set: { responseSnapshot: finalResponse } }
      );
      return {
        statusCode: 200,
        data: finalResponse,
      };
    }
  }

  const emailDomain = body.email.split('@')[1].toLowerCase();

  const executeIdentificationTransaction = async () => {
    const pendingNotifications = [];
    const txResult = await withTransaction(async (session) => {
      let contact = await Contact.findOne({ visitorId: body.visitorId })
        .session(session)
        .lean();
      let company = null;
      let createdNewProspect = false;

      if (contact) {
        company = await Company.findOne({
          _id: contact.companyId,
          archivedAt: null,
        }).session(session);
        if (!company) {
          throw new AppError(
            409,
            ERROR_CODES.CONFLICT,
            'Company archive state changed concurrently.'
          );
        }
      } else {
        company = await Company.findOne({
          archivedAt: null,
          domain: emailDomain,
        })
          .sort({ createdAt: 1, _id: 1 })
          .session(session);

        if (!company) {
          const [createdProspect] = await Company.create(
            [
              {
                name: body.companyName || emailDomain,
                domain: emailDomain,
                accountStatus: 'Prospect',
              },
            ],
            { session }
          );
          company = createdProspect;
          createdNewProspect = true;
        }

        const [createdContact] = await Contact.create(
          [
            {
              companyId: company._id,
              firstName: body.firstName,
              lastName: body.lastName ?? null,
              email: body.email,
              phone: body.phone ?? null,
              jobTitle: body.jobTitle ?? null,
              visitorId: body.visitorId,
            },
          ],
          { session }
        );
        contact = createdContact;
      }

      const [formActivity] = await Activity.create(
        [
          {
            companyId: company._id,
            contactId: contact._id,
            visitorId: body.visitorId,
            eventType: 'contact_form_submission',
            page: body.page ?? null,
            sessionId: body.sessionId ?? null,
            occurredAt: body.occurredAt ?? new Date(),
            metadata: body.metadata ?? {},
            idempotencyKey,
            scorePoints: 0,
            scoreApplied: false,
            requestHash,
          },
        ],
        { session }
      );

      // Backfill anonymous activities matching exact visitorId only (never sessionId).
      const anonymousActivities = await Activity.find({
        visitorId: body.visitorId,
        companyId: { $exists: false },
        _id: { $ne: formActivity._id },
      })
        .sort({ occurredAt: 1, _id: 1 })
        .session(session);

      if (anonymousActivities.length > 0) {
        const anonymousIds = anonymousActivities.map((act) => act._id);
        await Activity.updateMany(
          { _id: { $in: anonymousIds }, companyId: { $exists: false } },
          { $set: { companyId: company._id, contactId: contact._id } },
          { session }
        );
      }

      let crossedHighIntent = false;
      let scoreChanged = false;
      let latestCompanySnapshot = company.toObject ? company.toObject() : company;
      const activitiesToScore = [...anonymousActivities, formActivity];
      for (const act of activitiesToScore) {
        if (act.scoreApplied) {
          continue;
        }
        const scoreResult = await scoreCompanyForActivity({
          companyId: company._id,
          eventType: act.eventType,
          session,
        });
        if (scoreResult.scoreApplied) {
          scoreChanged = true;
          latestCompanySnapshot = scoreResult.updatedCompany;
          await Activity.updateOne(
            { _id: act._id },
            {
              $set: {
                scorePoints: scoreResult.scorePoints,
                scoreApplied: true,
              },
            },
            { session }
          );
        }
        if (scoreResult.crossedHighIntent) {
          crossedHighIntent = true;
        }
      }

      const now = new Date();
      if (createdNewProspect || scoreChanged) {
        await recomputeForCompany({
          company: latestCompanySnapshot,
          now,
          session,
        });
      }

      const matchedCampaign = await resolveWebsiteFormCampaignForCompany({
        companyId: company._id,
        submissionDate: formActivity.occurredAt,
        session,
        timeZone,
      });

      let leadRecorded = true;
      let createdLead = null;

      if (matchedCampaign) {
        const existingOpenLead = await Lead.findOne({
          companyId: company._id,
          campaignId: matchedCampaign._id,
          status: { $nin: ['Converted', 'Lost'] },
        })
          .select('_id')
          .session(session)
          .lean();

        if (existingOpenLead) {
          leadRecorded = false;
        }
      }

      if (leadRecorded) {
        const leadData = {
          title: buildLeadTitle(company.name, body.metadata),
          companyId: company._id,
          contactId: contact._id,
          source: 'website_form',
          campaignId: matchedCampaign ? matchedCampaign._id : null,
          createdBy: null,
        };
        if (company.ownerId) {
          leadData.assignedTo = company.ownerId;
        }

        const [insertedLead] = await Lead.create([leadData], { session });
        createdLead = insertedLead;
      }

      if (crossedHighIntent) {
        const highIntentRecipients = await resolveHighIntentRecipients(company, {
          session,
        });
        if (highIntentRecipients.length > 0) {
          const createdNotifs = await createNotificationsForRecipients(
            highIntentRecipients.map((recipientId) => ({
              recipientId,
              type: 'high_intent',
              title: 'High-intent account detected',
              message: `${company.name} reached High Intent status.`,
              entityType: 'Company',
              entityId: company._id,
            })),
            { session }
          );
          for (let i = 0; i < createdNotifs.length; i += 1) {
            pendingNotifications.push({
              recipientId: highIntentRecipients[i],
              notification: createdNotifs[i],
            });
          }
        }
      }

      if (createdLead) {
        if (company.ownerId) {
          const assignedNotif = await createNotification(
            {
              recipientId: company.ownerId,
              type: 'lead_assigned',
              title: 'New website lead assigned',
              message: `Website enquiry lead "${createdLead.title}" was assigned to you.`,
              entityType: 'Lead',
              entityId: createdLead._id,
            },
            { session }
          );
          pendingNotifications.push({
            recipientId: company.ownerId.toString(),
            notification: assignedNotif,
          });
        } else {
          const managersAndAdmins = await User.find({
            status: 'Active',
            role: { $in: ['Admin', 'Sales Manager'] },
          })
            .select('_id')
            .session(session)
            .lean();

          if (managersAndAdmins.length > 0) {
            const recipientIds = managersAndAdmins.map((u) => u._id.toString());
            const ownerlessNotifs = await createNotificationsForRecipients(
              recipientIds.map((recipientId) => ({
                recipientId,
                type: 'ownerless_website_lead',
                title: 'Ownerless website lead',
                message: `New unassigned website lead "${createdLead.title}" requires assignment.`,
                entityType: 'Lead',
                entityId: createdLead._id,
              })),
              { session }
            );
            for (let i = 0; i < ownerlessNotifs.length; i += 1) {
              pendingNotifications.push({
                recipientId: recipientIds[i],
                notification: ownerlessNotifs[i],
              });
            }
          }
        }

        if (matchedCampaign && matchedCampaign.targetMetric === 'enquiries') {
          const targetNotifs = await evaluateAndClaimCampaignTarget({
            campaignId: matchedCampaign._id,
            now,
            session,
            timeZone,
          });
          pendingNotifications.push(...targetNotifs);
        }
      }

      const responseData = {
        activityId: formActivity._id.toString(),
        identified: true,
        leadRecorded,
      };
      await Activity.updateOne(
        { _id: formActivity._id },
        { $set: { responseSnapshot: responseData } },
        { session }
      );

      return responseData;
    });

    emitNotificationsPostCommit(pendingNotifications, { socketService });
    return {
      statusCode: 201,
      data: txResult,
    };
  };

  try {
    return await executeIdentificationTransaction();
  } catch (err) {
    if (err?.code === 11000) {
      if (err?.keyPattern?.idempotencyKey || String(err?.message).includes('idempotencyKey')) {
        const concurrentReplay = await resolveIdempotentReplay(idempotencyKey, requestHash);
        if (concurrentReplay) {
          return concurrentReplay;
        }
      }
      if (err?.keyPattern?.visitorId || String(err?.message).includes('visitorId')) {
        return executeIdentificationTransaction();
      }
    }
    throw err;
  }
}
