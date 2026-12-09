import mongoose from 'mongoose';
import { formatDecimal128 } from '../models/Company.js';
import { Contact } from '../models/Contact.js';
import { FINAL_LEAD_STATUSES, Lead } from '../models/Lead.js';
import { User } from '../models/User.js';
import { AppError, ERROR_CODES } from '../utils/errors.js';
import { buildPaginationMeta, parsePaginationQuery } from '../utils/pagination.js';
import { withTransaction } from '../utils/transaction.js';
import { evaluateAndClaimCampaignTarget } from './campaignService.js';
import { getAccessibleActiveCompanyIds } from './companyService.js';
import {
  createNotification,
  createNotificationsForRecipients,
  emitNotificationsPostCommit,
} from './notificationService.js';

const LEAD_SORT_FIELDS = [
  'title',
  'status',
  'estimatedValue',
  'expectedCloseDate',
  'createdAt',
  'updatedAt',
];

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function toLeadSummaryDTO(lead) {
  return {
    id: lead._id.toString(),
    title: lead.title,
    companyId: lead.companyId.toString(),
    contactId: lead.contactId ? lead.contactId.toString() : null,
    assignedTo: lead.assignedTo ? lead.assignedTo.toString() : null,
    status: lead.status,
    estimatedValue: formatDecimal128(lead.estimatedValue) ?? '0.00',
    currency: lead.currency ?? null,
    expectedCloseDate: lead.expectedCloseDate
      ? lead.expectedCloseDate.toISOString()
      : null,
    source: lead.source ?? null,
    campaignId: lead.campaignId ? lead.campaignId.toString() : null,
    createdBy: lead.createdBy ? lead.createdBy.toString() : null,
    noteCount: Array.isArray(lead.notes) ? lead.notes.length : 0,
    convertedAt: lead.convertedAt ? lead.convertedAt.toISOString() : null,
    createdAt: lead.createdAt.toISOString(),
    updatedAt: lead.updatedAt.toISOString(),
  };
}

export function toLeadDetailDTO(lead, authorMap = new Map()) {
  const notes = (lead.notes || []).map((note) => {
    const authorId = note.authorId.toString();
    return {
      _id: note._id.toString(),
      body: note.body,
      authorId,
      authorName: authorMap.get(authorId) ?? 'Deleted user',
      createdAt: note.createdAt.toISOString(),
    };
  });

  return {
    ...toLeadSummaryDTO(lead),
    notes,
  };
}

async function resolveNoteAuthorsMap(lead) {
  const authorIds = Array.from(
    new Set((lead.notes || []).map((note) => note.authorId.toString()))
  );
  if (authorIds.length === 0) {
    return new Map();
  }
  const users = await User.find({ _id: { $in: authorIds } }).select('name').lean();
  return new Map(users.map((user) => [user._id.toString(), user.name]));
}

async function buildLeadDetail(lead) {
  const authorMap = await resolveNoteAuthorsMap(lead);
  return toLeadDetailDTO(lead, authorMap);
}

function assertLeadRole(caller) {
  if (
    caller.role !== 'Admin' &&
    caller.role !== 'Sales Manager' &&
    caller.role !== 'Sales Representative'
  ) {
    throw new AppError(
      403,
      ERROR_CODES.FORBIDDEN,
      'You do not have permission to access leads.'
    );
  }
}

async function getManagerTeamUserIds(managerId) {
  const teamUsers = await User.find({ managerId }).select('_id').lean();
  return [managerId, ...teamUsers.map((member) => member._id)];
}

async function buildLeadAssigneeScopeFilter(caller) {
  if (caller.role === 'Admin') {
    return {};
  }
  if (caller.role === 'Sales Manager') {
    const teamIds = await getManagerTeamUserIds(caller._id);
    return {
      $or: [{ assignedTo: { $in: teamIds } }, { assignedTo: null }],
    };
  }
  if (caller.role === 'Sales Representative') {
    return { assignedTo: caller._id };
  }
  throw new AppError(403, ERROR_CODES.FORBIDDEN, 'You do not have permission to access leads.');
}

async function resolveActiveCompanyIdsForLeadAccess(caller, optionalCompanyId = undefined) {
  if (caller.role === 'Sales Representative') {
    return getAccessibleActiveCompanyIds({ role: 'Admin' }, optionalCompanyId);
  }
  return getAccessibleActiveCompanyIds(caller, optionalCompanyId);
}

async function validateContactBelongsToCompany(contactId, companyId) {
  if (contactId === undefined || contactId === null) {
    return null;
  }
  const contact = await Contact.findById(contactId).select('companyId').lean();
  if (!contact) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Contact not found.');
  }
  if (String(contact.companyId) !== String(companyId)) {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      'Contact does not belong to the lead company.'
    );
  }
  return contact._id;
}

async function validateLeadAssignee(assignedTo, caller) {
  if (assignedTo === undefined || assignedTo === null) {
    return null;
  }

  const targetUser = await User.findById(assignedTo)
    .select('role status managerId')
    .lean();
  if (!targetUser || targetUser.status !== 'Active') {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      'assignedTo must reference an Active eligible user.'
    );
  }

  if (caller.role === 'Admin') {
    if (
      targetUser.role !== 'Sales Representative' &&
      targetUser.role !== 'Sales Manager'
    ) {
      throw new AppError(
        409,
        ERROR_CODES.CONFLICT,
        'assignedTo must reference an Active Sales Representative or Sales Manager.'
      );
    }
    return targetUser._id;
  }

  if (caller.role === 'Sales Manager') {
    const isSelf =
      String(targetUser._id) === String(caller._id) &&
      targetUser.role === 'Sales Manager';
    const isTeamRep =
      targetUser.role === 'Sales Representative' &&
      Boolean(targetUser.managerId) &&
      String(targetUser.managerId) === String(caller._id);

    if (!isSelf && !isTeamRep) {
      throw new AppError(
        409,
        ERROR_CODES.CONFLICT,
        'Sales Managers may only assign leads to themselves or Active Sales Representatives in their team.'
      );
    }
    return targetUser._id;
  }

  throw new AppError(403, ERROR_CODES.FORBIDDEN, 'You cannot assign leads.');
}

async function resolveStatusChangeRecipients(assignedTo, actorId) {
  if (!assignedTo) {
    return [];
  }

  const assignee = await User.findById(assignedTo)
    .select('role status managerId')
    .lean();
  if (!assignee || assignee.status !== 'Active') {
    return [];
  }

  const recipients = [assignee._id.toString()];

  if (assignee.role === 'Sales Representative' && assignee.managerId) {
    const manager = await User.findById(assignee.managerId)
      .select('status')
      .lean();
    if (manager && manager.status === 'Active') {
      recipients.push(manager._id.toString());
    }
  }

  const actorKey = actorId ? String(actorId) : null;
  return Array.from(new Set(recipients)).filter((id) => id !== actorKey);
}

async function findAccessibleLead(leadId, caller) {
  const activeCompanyIds = await resolveActiveCompanyIdsForLeadAccess(caller);
  if (activeCompanyIds.length === 0) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Lead not found.');
  }

  const scopeFilter = await buildLeadAssigneeScopeFilter(caller);
  const lead = await Lead.findOne({
    $and: [
      { _id: leadId },
      { companyId: { $in: activeCompanyIds } },
      scopeFilter,
    ],
  });

  if (!lead) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Lead not found.');
  }

  return lead;
}

export async function listLeads(query, caller) {
  assertLeadRole(caller);

  if (caller.role === 'Sales Representative') {
    if (query.unassigned === 'true') {
      throw new AppError(
        403,
        ERROR_CODES.FORBIDDEN,
        'Sales Representatives cannot query unassigned leads.'
      );
    }
    if (query.assignedTo && String(query.assignedTo) !== String(caller._id)) {
      throw new AppError(
        403,
        ERROR_CODES.FORBIDDEN,
        'Sales Representatives cannot query leads assigned to another user.'
      );
    }
  }

  const { page, pageSize, skip, limit, sortBy, sortDirection, q } =
    parsePaginationQuery(query, {
      allowedSortFields: LEAD_SORT_FIELDS,
      defaultSortBy: 'createdAt',
      defaultSortOrder: 'desc',
    });

  const activeCompanyIds = await resolveActiveCompanyIdsForLeadAccess(
    caller,
    query.companyId
  );

  if (query.companyId && activeCompanyIds.length === 0) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Company not found.');
  }

  if (activeCompanyIds.length === 0) {
    return {
      items: [],
      pagination: buildPaginationMeta({ page, pageSize, totalItems: 0 }),
    };
  }

  const clauses = [
    { companyId: { $in: activeCompanyIds } },
    await buildLeadAssigneeScopeFilter(caller),
  ];

  if (query.status) clauses.push({ status: query.status });
  if (query.source) clauses.push({ source: query.source });
  if (query.campaignId) {
    clauses.push({ campaignId: new mongoose.Types.ObjectId(query.campaignId) });
  }
  if (query.contactId) {
    clauses.push({ contactId: new mongoose.Types.ObjectId(query.contactId) });
  }
  if (query.unassigned === 'true') {
    clauses.push({ assignedTo: null });
  } else if (query.unassigned === 'false') {
    clauses.push({ assignedTo: { $ne: null } });
  }
  if (query.assignedTo && caller.role !== 'Sales Representative') {
    clauses.push({ assignedTo: new mongoose.Types.ObjectId(query.assignedTo) });
  }
  if (q) {
    const regex = new RegExp(escapeRegex(q), 'i');
    clauses.push({ title: regex });
  }

  const filter = clauses.length === 1 ? clauses[0] : { $and: clauses };

  const [leads, totalItems] = await Promise.all([
    Lead.find(filter)
      .sort({ [sortBy]: sortDirection, _id: -1 })
      .skip(skip)
      .limit(limit),
    Lead.countDocuments(filter),
  ]);

  return {
    items: leads.map(toLeadSummaryDTO),
    pagination: buildPaginationMeta({ page, pageSize, totalItems }),
  };
}

export async function createLead(body, caller, { socketService } = {}) {
  assertLeadRole(caller);

  const accessibleCompanyIds = await getAccessibleActiveCompanyIds(caller, body.companyId);
  if (accessibleCompanyIds.length === 0) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Company not found.');
  }
  const targetCompanyId = accessibleCompanyIds[0];

  const resolvedContactId = await validateContactBelongsToCompany(
    body.contactId,
    targetCompanyId
  );

  let resolvedAssignedTo = null;
  if (caller.role === 'Sales Representative') {
    if (
      'assignedTo' in body &&
      (body.assignedTo === null || String(body.assignedTo) !== String(caller._id))
    ) {
      throw new AppError(
        403,
        ERROR_CODES.FORBIDDEN,
        'Sales Representatives may only create leads assigned to themselves.'
      );
    }
    resolvedAssignedTo = caller._id;
  } else if (body.assignedTo !== undefined && body.assignedTo !== null) {
    resolvedAssignedTo = await validateLeadAssignee(body.assignedTo, caller);
  }

  const initialStatus = body.status ?? 'New';
  const now = new Date();
  const payload = {
    title: body.title,
    companyId: targetCompanyId,
    contactId: resolvedContactId,
    status: initialStatus,
    estimatedValue: mongoose.Types.Decimal128.fromString(
      body.estimatedValue ?? '0.00'
    ),
    currency: body.currency ?? null,
    expectedCloseDate: body.expectedCloseDate ?? null,
    source: body.source ?? null,
    createdBy: caller._id,
    convertedAt: initialStatus === 'Converted' ? now : null,
  };

  if (resolvedAssignedTo) {
    payload.assignedTo = resolvedAssignedTo;
  }

  const shouldNotifyAssignee =
    Boolean(resolvedAssignedTo) && String(resolvedAssignedTo) !== String(caller._id);

  if (shouldNotifyAssignee) {
    const pendingNotifications = [];
    const created = await withTransaction(async (session) => {
      const [lead] = await Lead.create([payload], { session });
      const notification = await createNotification(
        {
          recipientId: resolvedAssignedTo,
          type: 'lead_assigned',
          title: 'Lead assigned',
          message: `Lead "${lead.title}" was assigned to you.`,
          entityType: 'Lead',
          entityId: lead._id,
        },
        { session }
      );
      pendingNotifications.push({
        recipientId: resolvedAssignedTo.toString(),
        notification,
      });
      return lead;
    });

    emitNotificationsPostCommit(pendingNotifications, { socketService });
    return buildLeadDetail(created);
  }

  const created = await Lead.create(payload);
  return buildLeadDetail(created);
}

export async function getLeadById(leadId, caller) {
  assertLeadRole(caller);
  const lead = await findAccessibleLead(leadId, caller);
  return buildLeadDetail(lead);
}

export async function updateLead(
  leadId,
  body,
  caller,
  { socketService, timeZone } = {}
) {
  assertLeadRole(caller);

  const existing = await findAccessibleLead(leadId, caller);
  const previousStatus = existing.status;
  const nextStatus = 'status' in body ? body.status : previousStatus;
  const statusChanged = 'status' in body && nextStatus !== previousStatus;

  if (
    statusChanged &&
    FINAL_LEAD_STATUSES.includes(previousStatus) &&
    caller.role === 'Sales Representative'
  ) {
    throw new AppError(
      403,
      ERROR_CODES.FORBIDDEN,
      'Only Admin or Sales Manager may reopen a Converted or Lost lead.'
    );
  }

  if ('contactId' in body && body.contactId !== null) {
    await validateContactBelongsToCompany(body.contactId, existing.companyId);
  }

  const updateFields = {};
  if ('title' in body) updateFields.title = body.title;
  if ('contactId' in body) updateFields.contactId = body.contactId;
  if ('status' in body) updateFields.status = nextStatus;
  if ('estimatedValue' in body) {
    updateFields.estimatedValue = mongoose.Types.Decimal128.fromString(
      body.estimatedValue ?? '0.00'
    );
  }
  if ('currency' in body) updateFields.currency = body.currency;
  if ('expectedCloseDate' in body) {
    updateFields.expectedCloseDate = body.expectedCloseDate;
  }
  if ('source' in body) updateFields.source = body.source;

  if (statusChanged) {
    if (nextStatus === 'Converted') {
      updateFields.convertedAt = new Date();
    } else if (previousStatus === 'Converted') {
      updateFields.convertedAt = null;
    }
  }

  if (statusChanged) {
    const recipients = await resolveStatusChangeRecipients(
      existing.assignedTo,
      caller._id
    );
    const pendingNotifications = [];

    const updated = await withTransaction(async (session) => {
      const doc = await Lead.findOneAndUpdate(
        { _id: existing._id },
        { $set: updateFields },
        { returnDocument: 'after', runValidators: true, session }
      );
      if (!doc) {
        throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Lead not found.');
      }

      if (recipients.length > 0) {
        const inputs = recipients.map((recipientId) => ({
          recipientId,
          type: 'lead_status_changed',
          title: 'Lead status updated',
          message: `Lead "${doc.title}" moved from ${previousStatus} to ${doc.status}.`,
          entityType: 'Lead',
          entityId: doc._id,
        }));
        const created = await createNotificationsForRecipients(inputs, { session });
        for (let i = 0; i < created.length; i += 1) {
          pendingNotifications.push({
            recipientId: recipients[i],
            notification: created[i],
          });
        }
      }

      if (nextStatus === 'Converted' && doc.campaignId) {
        const targetNotifs = await evaluateAndClaimCampaignTarget({
          campaignId: doc.campaignId,
          now: new Date(),
          session,
          timeZone,
        });
        pendingNotifications.push(...targetNotifs);
      }

      return doc;
    });

    emitNotificationsPostCommit(pendingNotifications, { socketService });
    return buildLeadDetail(updated);
  }

  const updated = await Lead.findOneAndUpdate(
    { _id: existing._id },
    { $set: updateFields },
    { returnDocument: 'after', runValidators: true }
  );
  if (!updated) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Lead not found.');
  }

  return buildLeadDetail(updated);
}

export async function assignLead(leadId, body, caller, { socketService } = {}) {
  if (caller.role !== 'Admin' && caller.role !== 'Sales Manager') {
    throw new AppError(
      403,
      ERROR_CODES.FORBIDDEN,
      'Only Admin and Sales Manager may assign leads.'
    );
  }

  const existing = await findAccessibleLead(leadId, caller);
  const resolvedAssignedTo = await validateLeadAssignee(body.assignedTo, caller);

  const prevAssigneeId = existing.assignedTo ? existing.assignedTo.toString() : null;
  const nextAssigneeId = resolvedAssignedTo ? resolvedAssignedTo.toString() : null;
  const assignmentChanged = nextAssigneeId !== prevAssigneeId;

  const updateOps = resolvedAssignedTo
    ? { $set: { assignedTo: resolvedAssignedTo } }
    : { $unset: { assignedTo: 1 } };

  const shouldNotifyAssignee =
    Boolean(resolvedAssignedTo) &&
    assignmentChanged &&
    nextAssigneeId !== String(caller._id);

  if (shouldNotifyAssignee) {
    const pendingNotifications = [];
    const updated = await withTransaction(async (session) => {
      const doc = await Lead.findOneAndUpdate(
        { _id: existing._id },
        updateOps,
        { returnDocument: 'after', runValidators: true, session }
      );
      if (!doc) {
        throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Lead not found.');
      }

      const notification = await createNotification(
        {
          recipientId: resolvedAssignedTo,
          type: 'lead_assigned',
          title: 'Lead assigned',
          message: `Lead "${doc.title}" was assigned to you.`,
          entityType: 'Lead',
          entityId: doc._id,
        },
        { session }
      );
      pendingNotifications.push({
        recipientId: nextAssigneeId,
        notification,
      });

      return doc;
    });

    emitNotificationsPostCommit(pendingNotifications, { socketService });
    return buildLeadDetail(updated);
  }

  const updated = await Lead.findOneAndUpdate(
    { _id: existing._id },
    updateOps,
    { returnDocument: 'after', runValidators: true }
  );
  if (!updated) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Lead not found.');
  }

  return buildLeadDetail(updated);
}

export async function addLeadNote(leadId, body, caller) {
  assertLeadRole(caller);
  const existing = await findAccessibleLead(leadId, caller);

  const now = new Date();
  const updated = await Lead.findOneAndUpdate(
    { _id: existing._id },
    {
      $push: {
        notes: {
          body: body.body,
          authorId: caller._id,
          createdAt: now,
        },
      },
    },
    { returnDocument: 'after', runValidators: true }
  );

  if (!updated) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Lead not found.');
  }

  const note = updated.notes[updated.notes.length - 1];
  return {
    _id: note._id.toString(),
    body: note.body,
    authorId: note.authorId.toString(),
    createdAt: note.createdAt.toISOString(),
  };
}
