import mongoose from 'mongoose';

export const NOTIFICATION_TYPES = Object.freeze([
  'high_intent',
  'lead_assigned',
  'task_reminder',
  'lead_status_changed',
  'campaign_target_reached',
  'ownerless_website_lead',
]);

export const NOTIFICATION_ENTITY_TYPES = Object.freeze([
  'Company',
  'Lead',
  'Task',
  'Campaign',
]);

const notificationSchema = new mongoose.Schema(
  {
    recipientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    type: {
      type: String,
      required: true,
      enum: NOTIFICATION_TYPES,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 160,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 1000,
    },
    entityType: {
      type: String,
      enum: NOTIFICATION_ENTITY_TYPES,
      default: null,
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    // Intentionally omit `default` so unused documents leave `dedupeKey` absent for the partial unique index.
    dedupeKey: {
      type: String,
      trim: true,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

notificationSchema.index(
  { dedupeKey: 1 },
  {
    unique: true,
    partialFilterExpression: { dedupeKey: { $type: 'string' } },
  }
);
notificationSchema.index({ recipientId: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ recipientId: 1, createdAt: -1 });
notificationSchema.index({ entityType: 1, entityId: 1 });

export const Notification =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
