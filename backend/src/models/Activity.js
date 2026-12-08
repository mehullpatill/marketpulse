import mongoose from 'mongoose';

export const ACTIVITY_EVENT_TYPES = Object.freeze([
  'homepage_visit',
  'product_page_visit',
  'pricing_page_visit',
  'brochure_download',
  'contact_form_submission',
  'repeat_visit',
]);

export const PUBLIC_TRACKING_EVENT_TYPES = Object.freeze([
  'homepage_visit',
  'product_page_visit',
  'pricing_page_visit',
  'brochure_download',
  'repeat_visit',
]);

const activitySchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
    },
    contactId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Contact',
      default: null,
    },
    visitorId: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 128,
    },
    eventType: {
      type: String,
      required: true,
      enum: ACTIVITY_EVENT_TYPES,
    },
    page: {
      type: String,
      trim: true,
      default: null,
      maxlength: 500,
    },
    sessionId: {
      type: String,
      trim: true,
      default: null,
      maxlength: 128,
    },
    occurredAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 128,
    },
    scorePoints: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      max: 30,
    },
    scoreApplied: {
      type: Boolean,
      required: true,
      default: false,
    },
    requestHash: {
      type: String,
      required: true,
      select: false,
    },
    responseSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
      select: false,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// Indexes matching database-schema.md §2.5
activitySchema.index({ idempotencyKey: 1 }, { unique: true });
activitySchema.index({ companyId: 1, occurredAt: -1 });
activitySchema.index({ visitorId: 1, occurredAt: -1 });
activitySchema.index({ eventType: 1, occurredAt: -1 });

export const Activity =
  mongoose.models.Activity || mongoose.model('Activity', activitySchema);
