import { User } from '../models/User.js';
import { AppError, ERROR_CODES } from '../utils/errors.js';
import { buildPaginationMeta, parsePaginationQuery } from '../utils/pagination.js';

const USER_SORT_FIELDS = ['name', 'email', 'role', 'status', 'createdAt'];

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

async function assertValidActiveSalesManager(managerId, targetUserId) {
  if (String(managerId) === String(targetUserId)) {
    throw new AppError(409, ERROR_CODES.CONFLICT, 'A user cannot be assigned as their own manager.');
  }

  const manager = await User.findById(managerId).select('role status').lean();
  if (!manager || manager.status !== 'Active' || manager.role !== 'Sales Manager') {
    throw new AppError(
      409,
      ERROR_CODES.CONFLICT,
      'managerId must reference an Active Sales Manager.'
    );
  }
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
