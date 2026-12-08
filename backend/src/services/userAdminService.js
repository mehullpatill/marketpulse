import { Company } from '../models/Company.js';
import { Lead } from '../models/Lead.js';
import { Notification } from '../models/Notification.js';
import { Task } from '../models/Task.js';
import { User } from '../models/User.js';
import { AppError, ERROR_CODES } from '../utils/errors.js';
import { buildPaginationMeta, parsePaginationQuery } from '../utils/pagination.js';
import { withTransaction } from '../utils/transaction.js';

const USER_SORT_FIELDS = ['name', 'email', 'role', 'status', 'createdAt'];

const COMPATIBLE_REPLACEMENT_ROLES = Object.freeze({
  'Sales Representative': Object.freeze(['Sales Representative', 'Sales Manager']),
  'Sales Manager': Object.freeze(['Sales Manager', 'Admin']),
  'Marketing Manager': Object.freeze(['Marketing Manager', 'Admin']),
  Admin: Object.freeze(['Admin']),
});

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function toAdminUserDTO(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    managerId: user.managerId ? user.managerId.toString() : null,
    approvedBy: user.approvedBy ? user.approvedBy.toString() : null,
    approvedAt: user.approvedAt ? user.approvedAt.toISOString() : null,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

async function assertValidActiveSalesManager(managerId, targetUserId, session = null) {
  if (String(managerId) === String(targetUserId)) {
    throw new AppError(409, ERROR_CODES.CONFLICT, 'A user cannot be assigned as their own manager.');
  }

  const query = User.findById(managerId).select('role status');
  if (session) query.session(session);
  const manager = await query.lean();
  if (!manager || manager.status !== 'Active' || manager.role !== 'Sales Manager') {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      'managerId must reference an Active Sales Manager.'
    );
  }
}

async function assertNotLastActiveAdmin(targetUserId, session) {
  // Acquire write locks on all Active Admin documents inside the transaction so concurrent
  // demotions/disablements/deletions across 2, 3, or N Active Admins serialize via WiredTiger
  // WriteConflict and cannot leave zero Active Admins.
  await User.updateMany(
    { role: 'Admin', status: 'Active' },
    { $inc: { adminLockSeq: 1 } },
    { session, timestamps: false }
  );

  const otherActiveAdminCount = await User.countDocuments({
    role: 'Admin',
    status: 'Active',
    _id: { $ne: targetUserId },
  }).session(session);

  if (otherActiveAdminCount === 0) {
    throw new AppError(
      409,
      ERROR_CODES.LAST_ADMIN,
      'Cannot demote, disable, or delete the last Active Admin.'
    );
  }
}

async function countUserDependencies(targetUserId, session) {
  const [companies, leads, tasks, directReports] = await Promise.all([
    Company.countDocuments({ ownerId: targetUserId }).session(session),
    Lead.countDocuments({ assignedTo: targetUserId }).session(session),
    Task.countDocuments({ assignedTo: targetUserId }).session(session),
    User.countDocuments({ managerId: targetUserId }).session(session),
  ]);

  return {
    companies,
    leads,
    tasks,
    directReports,
    hasAny: companies > 0 || leads > 0 || tasks > 0 || directReports > 0,
  };
}

const COMPANY_AND_LEAD_ELIGIBLE_ROLES = Object.freeze([
  'Sales Representative',
  'Sales Manager',
]);

const TASK_ELIGIBLE_ROLES = Object.freeze([
  'Admin',
  'Sales Manager',
  'Sales Representative',
]);

async function validateReplacementUser(targetUser, replacementUserId, deps, session) {
  if (!replacementUserId) {
    throw new AppError(
      409,
      ERROR_CODES.REPLACEMENT_REQUIRED,
      'replacementUserId is required when dependent records or direct reports exist.'
    );
  }

  if (String(replacementUserId) === targetUser._id.toString()) {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      'replacementUserId cannot reference the target user.'
    );
  }

  const replacement = await User.findById(replacementUserId)
    .select('_id role status')
    .session(session)
    .lean();

  if (!replacement || replacement.status !== 'Active') {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      'replacementUserId must reference an Active user.'
    );
  }

  const allowedRoles = COMPATIBLE_REPLACEMENT_ROLES[targetUser.role] || [];
  if (!allowedRoles.includes(replacement.role)) {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      `Replacement user role ${replacement.role} is incompatible with ${targetUser.role}.`
    );
  }

  if (deps.directReports > 0 && replacement.role !== 'Sales Manager') {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      'replacementUserId must reference an Active Sales Manager when reassigning direct reports.'
    );
  }

  if (
    deps.companies > 0 &&
    !COMPANY_AND_LEAD_ELIGIBLE_ROLES.includes(replacement.role)
  ) {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      `Replacement user role ${replacement.role} is not eligible to own Companies.`
    );
  }

  if (
    deps.leads > 0 &&
    !COMPANY_AND_LEAD_ELIGIBLE_ROLES.includes(replacement.role)
  ) {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      `Replacement user role ${replacement.role} is not eligible for Lead assignment.`
    );
  }

  if (deps.tasks > 0 && !TASK_ELIGIBLE_ROLES.includes(replacement.role)) {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      `Replacement user role ${replacement.role} is not eligible for Task assignment.`
    );
  }

  return replacement._id;
}

async function reassignUserDependents(targetUserId, replacementId, session) {
  const [companyRes, leadRes, taskRes, directReportRes] = await Promise.all([
    Company.updateMany(
      { ownerId: targetUserId },
      { $set: { ownerId: replacementId } },
      { session }
    ),
    Lead.updateMany(
      { assignedTo: targetUserId },
      { $set: { assignedTo: replacementId } },
      { session }
    ),
    Task.updateMany(
      { assignedTo: targetUserId },
      { $set: { assignedTo: replacementId } },
      { session }
    ),
    User.updateMany(
      { managerId: targetUserId },
      { $set: { managerId: replacementId } },
      { session }
    ),
  ]);

  return {
    companies: companyRes.modifiedCount ?? 0,
    leads: leadRes.modifiedCount ?? 0,
    tasks: taskRes.modifiedCount ?? 0,
    directReports: directReportRes.modifiedCount ?? 0,
  };
}

/**
 * List users across all statuses for Admin review (newest first by default).
 */
export async function listUsers(query) {
  const { page, pageSize, skip, limit, sortBy, sortDirection, q } = parsePaginationQuery(query, {
    allowedSortFields: USER_SORT_FIELDS,
    defaultSortBy: 'createdAt',
    defaultSortOrder: 'desc',
  });

  const filter = {};
  if (query.role) {
    filter.role = query.role;
  }
  if (query.status) {
    filter.status = query.status;
  }
  if (q) {
    const regex = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ name: regex }, { email: regex }];
  }

  const [users, totalItems] = await Promise.all([
    User.find(filter)
      .sort({ [sortBy]: sortDirection, _id: -1 })
      .skip(skip)
      .limit(limit),
    User.countDocuments(filter),
  ]);

  return {
    items: users.map(toAdminUserDTO),
    pagination: buildPaginationMeta({ page, pageSize, totalItems }),
  };
}

/**
 * Approve a Pending user, assign role, and validate Active Sales Manager when role is Sales Representative.
 */
export async function approveUser(targetUserId, { role, managerId }, adminUserId) {
  const user = await User.findById(targetUserId);
  if (!user) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'User not found.');
  }

  if (user.status !== 'Pending') {
    throw new AppError(409, ERROR_CODES.CONFLICT, 'Only Pending users can be approved.');
  }

  if (role === 'Sales Representative') {
    await assertValidActiveSalesManager(managerId, user._id);
  }

  user.role = role;
  user.status = 'Active';
  user.managerId = role === 'Sales Representative' ? managerId : null;
  user.approvedBy = adminUserId;
  user.approvedAt = new Date();

  await user.save();
  return toAdminUserDTO(user);
}

/**
 * Reject a Pending user account.
 */
export async function rejectUser(targetUserId) {
  const user = await User.findById(targetUserId);
  if (!user) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'User not found.');
  }

  if (user.status !== 'Pending') {
    throw new AppError(409, ERROR_CODES.CONFLICT, 'Only Pending users can be rejected.');
  }

  user.status = 'Rejected';
  await user.save();
  return toAdminUserDTO(user);
}

/**
 * Assign or update a Sales Representative's Sales Manager.
 */
export async function setUserManager(targetUserId, managerId) {
  const user = await User.findById(targetUserId);
  if (!user) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'User not found.');
  }

  if (user.role !== 'Sales Representative') {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      'managerId can only be assigned to a Sales Representative.'
    );
  }

  await assertValidActiveSalesManager(managerId, user._id);

  user.managerId = managerId;
  await user.save();
  return toAdminUserDTO(user);
}

/**
 * Change an Active user's role with transactional reassignment and post-commit socket disconnect.
 */
export async function changeUserRole(
  targetUserId,
  { role, managerId, replacementUserId },
  { socketService = null } = {}
) {
  const result = await withTransaction(async (session) => {
    const user = await User.findById(targetUserId).session(session);
    if (!user) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, 'User not found.');
    }

    if (user.status !== 'Active') {
      throw new AppError(
        409,
        ERROR_CODES.CONFLICT,
        'Only Active users can have their role changed.'
      );
    }

    if (user.role === 'Admin' && role !== 'Admin') {
      await assertNotLastActiveAdmin(user._id, session);
    }

    if (role === 'Sales Representative') {
      await assertValidActiveSalesManager(managerId, user._id, session);
    }

    const deps = await countUserDependencies(user._id, session);
    let reassignedCounts = {
      companies: 0,
      leads: 0,
      tasks: 0,
      directReports: 0,
    };

    const isRoleChanging = user.role !== role;
    if (isRoleChanging && deps.hasAny) {
      const replacementId = await validateReplacementUser(
        user,
        replacementUserId,
        deps,
        session
      );
      reassignedCounts = await reassignUserDependents(
        user._id,
        replacementId,
        session
      );
    } else if (replacementUserId !== undefined) {
      await validateReplacementUser(
        user,
        replacementUserId,
        deps,
        session
      );
    }

    user.role = role;
    user.managerId = role === 'Sales Representative' ? managerId : null;
    await user.save({ session });

    return {
      user: toAdminUserDTO(user),
      reassignedCounts,
    };
  });

  await socketService?.disconnectUserSockets(targetUserId);
  return result;
}

/**
 * Disable an Active user account with transactional reassignment and post-commit socket disconnect.
 */
export async function disableUser(
  targetUserId,
  { replacementUserId } = {},
  { socketService = null } = {}
) {
  const result = await withTransaction(async (session) => {
    const user = await User.findById(targetUserId).session(session);
    if (!user) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, 'User not found.');
    }

    if (user.status !== 'Active') {
      throw new AppError(
        409,
        ERROR_CODES.CONFLICT,
        'Only Active users can be disabled.'
      );
    }

    if (user.role === 'Admin') {
      await assertNotLastActiveAdmin(user._id, session);
    }

    const deps = await countUserDependencies(user._id, session);
    let reassignedCounts = {
      companies: 0,
      leads: 0,
      tasks: 0,
      directReports: 0,
    };

    if (deps.hasAny) {
      const replacementId = await validateReplacementUser(
        user,
        replacementUserId,
        deps,
        session
      );
      reassignedCounts = await reassignUserDependents(
        user._id,
        replacementId,
        session
      );
    } else if (replacementUserId !== undefined) {
      await validateReplacementUser(
        user,
        replacementUserId,
        deps,
        session
      );
    }

    user.status = 'Disabled';
    await user.save({ session });

    return {
      user: toAdminUserDTO(user),
      reassignedCounts,
    };
  });

  await socketService?.disconnectUserSockets(targetUserId);
  return result;
}

/**
 * Delete a user account with mandatory compatible Active replacement, transactional reassignment,
 * Notification cleanup, and post-commit socket disconnect.
 */
export async function deleteUser(
  targetUserId,
  { replacementUserId } = {},
  adminUserId,
  { socketService = null } = {}
) {
  if (String(targetUserId) === String(adminUserId)) {
    throw new AppError(
      409,
      ERROR_CODES.SELF_DELETE_FORBIDDEN,
      'Administrators cannot delete their own account.'
    );
  }

  const result = await withTransaction(async (session) => {
    const user = await User.findById(targetUserId).session(session);
    if (!user) {
      throw new AppError(404, ERROR_CODES.NOT_FOUND, 'User not found.');
    }

    if (user.role === 'Admin' && user.status === 'Active') {
      await assertNotLastActiveAdmin(user._id, session);
    }

    const deps = await countUserDependencies(user._id, session);
    const replacementId = await validateReplacementUser(
      user,
      replacementUserId,
      deps,
      session
    );

    const reassignedCounts = await reassignUserDependents(
      user._id,
      replacementId,
      session
    );

    await Notification.deleteMany({ recipientId: user._id }, { session });
    await User.deleteOne({ _id: user._id }, { session });

    return {
      deletedUserId: user._id.toString(),
      replacementUserId: replacementId.toString(),
      reassignedCounts,
    };
  });

  await socketService?.disconnectUserSockets(targetUserId);
  return result;
}
