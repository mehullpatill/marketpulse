import { Company } from '../models/Company.js';
import { User } from '../models/User.js';

export const EVENT_SCORE_CONFIG = Object.freeze({
  homepage_visit: Object.freeze({ flag: 'homepageVisit', points: 5 }),
  product_page_visit: Object.freeze({ flag: 'productPageVisit', points: 10 }),
  pricing_page_visit: Object.freeze({ flag: 'pricingPageVisit', points: 20 }),
  brochure_download: Object.freeze({ flag: 'brochureDownload', points: 15 }),
  contact_form_submission: Object.freeze({ flag: 'contactFormSubmission', points: 30 }),
});

export const HIGH_INTENT_THRESHOLD = 70;

/**
 * Atomically score an active Company once per scored event type (`intentBreakdown.<flag>: 0 -> 1`)
 * or increment `intentBreakdown.repeatVisit` for `repeat_visit`.
 * Never scores archived Companies (`archivedAt: null` required).
 */
export async function scoreCompanyForActivity({ companyId, eventType, session = null }) {
  if (eventType === 'repeat_visit') {
    const updated = await Company.findOneAndUpdate(
      { _id: companyId, archivedAt: null },
      { $inc: { 'intentBreakdown.repeatVisit': 1 } },
      { returnDocument: 'after', session }
    );
    return {
      scorePoints: 0,
      scoreApplied: false,
      crossedHighIntent: false,
      company: updated,
    };
  }

  const config = EVENT_SCORE_CONFIG[eventType];
  if (!config) {
    return {
      scorePoints: 0,
      scoreApplied: false,
      crossedHighIntent: false,
      company: null,
    };
  }

  const { flag, points } = config;
  const previousDoc = await Company.findOneAndUpdate(
    {
      _id: companyId,
      archivedAt: null,
      [`intentBreakdown.${flag}`]: 0,
    },
    {
      $set: { [`intentBreakdown.${flag}`]: 1 },
      $inc: { intentScore: points },
    },
    { returnDocument: 'before', session }
  );

  if (!previousDoc) {
    return {
      scorePoints: 0,
      scoreApplied: false,
      crossedHighIntent: false,
      company: null,
    };
  }

  const previousScore = Number(previousDoc.intentScore || 0);
  const newScore = previousScore + points;
  const crossedHighIntent =
    previousScore < HIGH_INTENT_THRESHOLD && newScore >= HIGH_INTENT_THRESHOLD;

  const updatedCompany = {
    ...previousDoc.toObject(),
    intentScore: newScore,
  };

  return {
    scorePoints: points,
    scoreApplied: true,
    crossedHighIntent,
    company: previousDoc,
    updatedCompany,
  };
}

/**
 * Resolve Active recipients (`company.ownerId` and relevant `Sales Manager`) for a `high_intent` alert.
 */
export async function resolveHighIntentRecipients(company, { session = null } = {}) {
  if (!company?.ownerId) {
    return [];
  }

  const ownerQuery = User.findById(company.ownerId).select('role status managerId');
  if (session) ownerQuery.session(session);
  const owner = await ownerQuery.lean();

  if (!owner || owner.status !== 'Active') {
    return [];
  }

  const recipients = [owner._id.toString()];

  if (owner.role === 'Sales Representative' && owner.managerId) {
    const managerQuery = User.findById(owner.managerId).select('status');
    if (session) managerQuery.session(session);
    const manager = await managerQuery.lean();
    if (manager && manager.status === 'Active') {
      recipients.push(manager._id.toString());
    }
  }

  return Array.from(new Set(recipients));
}
