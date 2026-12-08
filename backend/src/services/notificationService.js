import { Notification } from '../models/Notification.js';
import { AppError, ERROR_CODES } from '../utils/errors.js';
import { buildPaginationMeta, parsePaginationQuery } from '../utils/pagination.js';

export function toNotificationDTO(doc) {
  return {
    id: doc._id.toString(),
    type: doc.type,
    title: doc.title,
    message: doc.message,
    entityType: doc.entityType ?? null,
    entityId: doc.entityId ? doc.entityId.toString() : null,
    readAt: doc.readAt ? doc.readAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function toNotificationSocketPayload(doc) {
  return {
    id: doc._id.toString(),
    type: doc.type,
    title: doc.title,
    message: doc.message,
    entityType: doc.entityType ?? null,
    entityId: doc.entityId ? doc.entityId.toString() : null,
    readAt: doc.readAt ? doc.readAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
  };
}

function buildNotificationPayload({
  recipientId,
  type,
  title,
  message,
  entityType = null,
  entityId = null,
  dedupeKey,
}) {
  const docData = {
    recipientId,
    type,
    title,
    message,
    entityType,
    entityId,
    readAt: null,
  };

  if (typeof dedupeKey === 'string' && dedupeKey.trim().length > 0) {
    docData.dedupeKey = dedupeKey.trim();
  }

  return docData;
}

/**
 * Persist a notification to MongoDB and emit `notification:new` post-commit if socketService is attached.
 */
export async function createNotification(input, { socketService } = {}) {
  const created = await Notification.create(buildNotificationPayload(input));
  socketService?.emitNotificationToUser(
    created.recipientId.toString(),
    toNotificationSocketPayload(created)
  );
  return toNotificationDTO(created);
}

/**
 * Persist a notification guarded by a deterministic unique `dedupeKey` (used by task reminders).
 * Duplicate `dedupeKey` inserts resolve cleanly with `{ created: false, notification: null }`.
 */
export async function createIdempotentNotification(input, { socketService } = {}) {
  try {
    const created = await Notification.create(buildNotificationPayload(input));
    socketService?.emitNotificationToUser(
      created.recipientId.toString(),
      toNotificationSocketPayload(created)
    );
    return { created: true, notification: toNotificationDTO(created) };
  } catch (err) {
    if (err?.code === 11000) {
      return { created: false, notification: null };
    }
    throw err;
  }
}

/**
 * Persist and emit notifications for multiple recipients post-commit.
 */
export async function createNotificationsForRecipients(inputs, { socketService } = {}) {
  if (!Array.isArray(inputs) || inputs.length === 0) {
    return [];
  }

  const createdDocs = await Notification.insertMany(inputs.map(buildNotificationPayload));
  for (const doc of createdDocs) {
    socketService?.emitNotificationToUser(
      doc.recipientId.toString(),
      toNotificationSocketPayload(doc)
    );
  }
  return createdDocs.map(toNotificationDTO);
}

/**
 * List notifications strictly for the authenticated recipient, including unreadCount.
 */
export async function listOwnNotifications(recipientId, query) {
  const { page, pageSize, skip, limit } = parsePaginationQuery(query, {
    allowedSortFields: ['createdAt'],
    defaultSortBy: 'createdAt',
    defaultSortOrder: 'desc',
  });

  const filter = { recipientId };
  if (query.unreadOnly === 'true') {
    filter.readAt = null;
  } else if (query.unreadOnly === 'false') {
    filter.readAt = { $ne: null };
  }
  if (query.type) {
    filter.type = query.type;
  }

  const [docs, totalItems, unreadCount] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit),
    Notification.countDocuments(filter),
    Notification.countDocuments({ recipientId, readAt: null }),
  ]);

  return {
    items: docs.map(toNotificationDTO),
    pagination: buildPaginationMeta({ page, pageSize, totalItems }),
    unreadCount,
  };
}

/**
 * Mark a single notification owned by `recipientId` as read (idempotent; 404 if missing or another user's).
 */
export async function markNotificationAsRead(recipientId, notificationId, { socketService } = {}) {
  const notification = await Notification.findOne({ _id: notificationId, recipientId });
  if (!notification) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Notification not found.');
  }

  if (!notification.readAt) {
    notification.readAt = new Date();
    await notification.save();
    socketService?.emitNotificationRead(String(recipientId), {
      id: notification._id.toString(),
      readAt: notification.readAt.toISOString(),
    });
  }

  return toNotificationDTO(notification);
}

/**
 * Mark all unread notifications owned by `recipientId` as read.
 */
export async function markAllNotificationsAsRead(recipientId, { socketService } = {}) {
  const readAt = new Date();
  const result = await Notification.updateMany(
    { recipientId, readAt: null },
    { $set: { readAt } }
  );

  const markedCount = result.modifiedCount || 0;
  if (markedCount > 0) {
    socketService?.emitNotificationsReadAll(String(recipientId), {
      readAt: readAt.toISOString(),
      markedCount,
    });
  }

  return { markedCount };
}
