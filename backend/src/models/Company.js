import mongoose from 'mongoose';

export const COMPANY_INDUSTRIES = Object.freeze([
  'Technology',
  'Financial Services',
  'Healthcare',
  'Manufacturing',
  'Retail',
  'Education',
  'Telecommunications',
  'Media & Entertainment',
  'Professional Services',
  'Construction & Real Estate',
  'Transportation & Logistics',
  'Energy & Utilities',
  'Hospitality & Travel',
  'Government & Public Sector',
  'Nonprofit',
  'Jewellery',
  'Wholesale & Distribution',
  'Other',
]);

export const COMPANY_SIZES = Object.freeze(['Small', 'Medium', 'Large']);

export const COMPANY_ACCOUNT_STATUSES = Object.freeze([
  'Prospect',
  'Customer',
  'Inactive',
]);

export const INTENT_TIERS = Object.freeze(['Low', 'Medium', 'High']);

/**
 * Derive stored `companySize` strictly from `employeeCount` (absent when employeeCount is absent).
 */
export function deriveCompanySize(employeeCount) {
  if (employeeCount === undefined || employeeCount === null) {
    return undefined;
  }
  if (!Number.isInteger(employeeCount) || employeeCount < 1) {
    throw new RangeError('employeeCount must be a positive integer.');
  }
  if (employeeCount < 50) return 'Small';
  if (employeeCount <= 249) return 'Medium';
  return 'Large';
}

/**
 * Derive `intentTier` on read only from `intentScore` (raw max 80; never stored).
 */
export function deriveIntentTier(intentScore) {
  const score = Number(intentScore ?? 0);
  if (score >= 70) return 'High';
  if (score >= 40) return 'Medium';
  return 'Low';
}

/**
 * Normalize Decimal128 / decimal string values into a consistent non-negative decimal string.
 */
export function formatDecimal128(value) {
  if (value === undefined || value === null) {
    return null;
  }
  const raw = typeof value === 'object' && typeof value.toString === 'function'
    ? value.toString()
    : String(value);

  const match = /^(\d+)(?:\.(\d+))?$/.exec(raw.trim());
  if (!match) {
    return raw;
  }
  const intPart = match[1];
  const fracPart = match[2] || '';
  if (fracPart.length === 0) {
    return `${intPart}.00`;
  }
  if (fracPart.length === 1) {
    return `${intPart}.${fracPart}0`;
  }
  return `${intPart}.${fracPart}`;
}

const intentBreakdownSchema = new mongoose.Schema(
  {
    homepageVisit: { type: Number, required: true, default: 0, min: 0, max: 1 },
    productPageVisit: { type: Number, required: true, default: 0, min: 0, max: 1 },
    pricingPageVisit: { type: Number, required: true, default: 0, min: 0, max: 1 },
    brochureDownload: { type: Number, required: true, default: 0, min: 0, max: 1 },
    contactFormSubmission: { type: Number, required: true, default: 0, min: 0, max: 1 },
    repeatVisit: { type: Number, required: true, default: 0, min: 0 },
  },
  { _id: false }
);

const companySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 200,
    },
    domain: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 253,
    },
    industry: {
      type: String,
      default: null,
      validate: {
        validator: (value) => value === null || value === undefined || COMPANY_INDUSTRIES.includes(value),
        message: 'Invalid company industry.',
      },
    },
    website: {
      type: String,
      trim: true,
      default: null,
      maxlength: 500,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    archivedAt: {
      type: Date,
      default: null,
    },
    archivedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    purgeEligibleAt: {
      type: Date,
      default: null,
    },
    intentScore: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      max: 80,
      validate: {
        validator: Number.isInteger,
        message: 'intentScore must be an integer between 0 and 80.',
      },
    },
    location: {
      type: String,
      trim: true,
      maxlength: 200,
    },
    employeeCount: {
      type: Number,
      min: 1,
      validate: {
        validator: (value) => value === undefined || value === null || (Number.isInteger(value) && value >= 1),
        message: 'employeeCount must be a positive integer.',
      },
    },
    annualRevenue: {
      type: mongoose.Schema.Types.Decimal128,
      validate: {
        validator: (value) => {
          if (value === undefined || value === null) return true;
          const num = Number.parseFloat(value.toString());
          return Number.isFinite(num) && num >= 0;
        },
        message: 'annualRevenue must be a non-negative INR amount.',
      },
    },
    companySize: {
      type: String,
      validate: {
        validator: (value) => value === undefined || value === null || COMPANY_SIZES.includes(value),
        message: 'Invalid companySize.',
      },
    },
    accountStatus: {
      type: String,
      default: 'Prospect',
      enum: COMPANY_ACCOUNT_STATUSES,
    },
    intentBreakdown: {
      type: intentBreakdownSchema,
      required: true,
      default: () => ({
        homepageVisit: 0,
        productPageVisit: 0,
        pricingPageVisit: 0,
        brochureDownload: 0,
        contactFormSubmission: 0,
        repeatVisit: 0,
      }),
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// Indexes matching database-schema.md §2.2
companySchema.index(
  { ownerId: 1, updatedAt: -1 },
  { partialFilterExpression: { archivedAt: null } }
);
companySchema.index(
  { industry: 1, location: 1, companySize: 1, accountStatus: 1 },
  { partialFilterExpression: { archivedAt: null } }
);
companySchema.index(
  { intentScore: -1, updatedAt: -1 },
  { partialFilterExpression: { archivedAt: null } }
);
companySchema.index(
  { annualRevenue: -1 },
  { partialFilterExpression: { archivedAt: null } }
);
companySchema.index({ archivedAt: 1, purgeEligibleAt: 1 });
companySchema.index({ domain: 1 });
companySchema.index({ name: 1 });

export const Company =
  mongoose.models.Company || mongoose.model('Company', companySchema);
