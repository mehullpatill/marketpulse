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
    id: doc._id ? doc._id.toString() : doc.id,
    type: doc.type,
    title: doc.title,
    message: doc.message,
    entityType: doc.entityType ?? null,
    entityId: doc.entityId ? doc.entityId.toString() : null,
    readAt: doc.readAt instanceof Date ? doc.readAt.toISOString() : doc.readAt ?? null,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
  };
}

/**
 * Emit `notification:new` Socket.IO events after an enclosing transaction has committed.
 */
export function emitNotificationsPostCommit(items, { socketService } = {}) {
  if (!socketService || !Array.isArray(items) || items.length === 0) {
    return;
  }

  for (const item of items) {
    const recipientId = item?.recipientId ? String(item.recipientId) : null;
    const payloadSource = item?.notification || item;
    if (!recipientId || !payloadSource) {
      continue;
    }
    socketService.emitNotificationToUser(
      recipientId,
      toNotificationSocketPayload(payloadSource)
    );
  }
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
 * When `session` is supplied, persistence participates in that transaction and socket emission is deferred
 * to the caller after commit via `emitNotificationsPostCommit`.
 */
export async function createNotification(input, { socketService, session } = {}) {
  const payload = buildNotificationPayload(input);
  const created = session
    ? (await Notification.create([payload], { session }))[0]
    : await Notification.create(payload);

  if (!session) {
    socketService?.emitNotificationToUser(
      created.recipientId.toString(),
      toNotificationSocketPayload(created)
    );
  }
  return toNotificationDTO(created);
}

/**
 * Persist a notification guarded by a deterministic unique `dedupeKey` (used by task reminders).
 * Duplicate `dedupeKey` inserts resolve cleanly with `{ created: false, notification: null }`.
 */
export async function createIdempotentNotification(input, { socketService, session } = {}) {
  try {
    const payload = buildNotificationPayload(input);
    const created = session
      ? (await Notification.create([payload], { session }))[0]
      : await Notification.create(payload);

    if (!session) {
      socketService?.emitNotificationToUser(
        created.recipientId.toString(),
        toNotificationSocketPayload(created)
      );
    }
    return { created: true, notification: toNotificationDTO(created) };
  } catch (err) {
    if (err?.code === 11000) {
      return { created: false, notification: null };
    }
    throw err;
  }
}

/**
 * Persist notifications for multiple recipients; emits immediately only when no `session` is open.
 */
export async function createNotificationsForRecipients(inputs, { socketService, session } = {}) {
  if (!Array.isArray(inputs) || inputs.length === 0) {
    return [];
  }

  const payloads = inputs.map(buildNotificationPayload);
  const createdDocs = session
    ? await Notification.insertMany(payloads, { session })
    : await Notification.insertMany(payloads);

  if (!session) {
    for (const doc of createdDocs) {
      socketService?.emitNotificationToUser(
        doc.recipientId.toString(),
        toNotificationSocketPayload(doc)
      );
    }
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
  const readAt = new Date();
  const updated = await Notification.findOneAndUpdate(
    { _id: notificationId, recipientId, readAt: null },
    { $set: { readAt } },
    { returnDocument: 'after' }
  );

  if (updated) {
    socketService?.emitNotificationRead(String(recipientId), {
      id: updated._id.toString(),
      readAt: updated.readAt.toISOString(),
    });
    return toNotificationDTO(updated);
  }

  const existing = await Notification.findOne({ _id: notificationId, recipientId });
  if (!existing) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Notification not found.');
  }

  return toNotificationDTO(existing);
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
