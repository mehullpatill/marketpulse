import mongoose from 'mongoose';

export const LEAD_STATUSES = Object.freeze([
  'New',
  'Contacted',
  'Qualified',
  'Proposal',
  'Negotiation',
  'Converted',
  'Lost',
]);

export const FINAL_LEAD_STATUSES = Object.freeze(['Converted', 'Lost']);

export const LEAD_SOURCES = Object.freeze([
  'website_form',
  'campaign',
  'referral',
  'manual',
  'other',
]);

export const CRM_LEAD_SOURCES = Object.freeze([
  'campaign',
  'referral',
  'manual',
  'other',
]);

const CURRENCY_REGEX = /^[A-Z]{3}$/;

const leadNoteSchema = new mongoose.Schema({
  body: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 2000,
  },
  authorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  createdAt: {
    type: Date,
    required: true,
    default: Date.now,
  },
});

const leadSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 200,
    },
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
    },
    contactId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Contact',
      default: null,
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    status: {
      type: String,
      required: true,
      enum: LEAD_STATUSES,
      default: 'New',
    },
    estimatedValue: {
      type: mongoose.Schema.Types.Decimal128,
      default: () => mongoose.Types.Decimal128.fromString('0.00'),
      validate: {
        validator: (value) => {
          if (value === undefined || value === null) return true;
          const num = Number.parseFloat(value.toString());
          return Number.isFinite(num) && num >= 0;
        },
        message: 'estimatedValue must be a non-negative decimal amount.',
      },
    },
    currency: {
      type: String,
      trim: true,
      uppercase: true,
      default: null,
      validate: {
        validator: (value) =>
          value === null || value === undefined || CURRENCY_REGEX.test(value),
        message: 'currency must be a 3-letter uppercase ISO 4217 code.',
      },
    },
    expectedCloseDate: {
      type: Date,
      default: null,
    },
    source: {
      type: String,
      default: null,
      validate: {
        validator: (value) =>
          value === null || value === undefined || LEAD_SOURCES.includes(value),
        message: 'Invalid lead source.',
      },
    },
    campaignId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Campaign',
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    notes: {
      type: [leadNoteSchema],
      default: [],
    },
    convertedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// Indexes matching database-schema.md §2.4
leadSchema.index({ companyId: 1, status: 1, updatedAt: -1 });
leadSchema.index({ assignedTo: 1, status: 1, updatedAt: -1 });
leadSchema.index({ contactId: 1 });
leadSchema.index({ campaignId: 1, status: 1 });
leadSchema.index({ companyId: 1, createdAt: -1 });

export const Lead = mongoose.models.Lead || mongoose.model('Lead', leadSchema);
