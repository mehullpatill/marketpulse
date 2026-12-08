import mongoose from 'mongoose';

const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Normalize and validate international phone numbers (7–15 digits, optional leading `+`).
 * Preserves leading `+` when present without assuming any country code; returns `null` if invalid.
 */
export function normalizePhone(rawPhone) {
  if (typeof rawPhone !== 'string') {
    return null;
  }
  const trimmed = rawPhone.trim();
  if (!trimmed || !/^\+?[\d\s().-]+$/.test(trimmed)) {
    return null;
  }
  if (trimmed.indexOf('+', 1) !== -1) {
    return null;
  }

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return null;
  }
  if (hasPlus && digits.startsWith('0')) {
    return null;
  }
  if (!hasPlus && /^0+$/.test(digits)) {
    return null;
  }

  return hasPlus ? `+${digits}` : digits;
}

const contactSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
    },
    firstName: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    lastName: {
      type: String,
      trim: true,
      default: null,
      maxlength: 100,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: null,
      maxlength: 254,
      validate: {
        validator: (value) =>
          value === null || value === undefined || BASIC_EMAIL_REGEX.test(value),
        message: 'Invalid contact email address.',
      },
    },
    phone: {
      type: String,
      default: null,
      maxlength: 20,
      set: (value) => {
        if (value === null || value === undefined) return value;
        return normalizePhone(value) ?? value;
      },
      validate: {
        validator: (value) =>
          value === null || value === undefined || normalizePhone(value) !== null,
        message: 'Invalid international phone format.',
      },
    },
    jobTitle: {
      type: String,
      trim: true,
      default: null,
      maxlength: 120,
    },
    visitorId: {
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 128,
      validate: {
        validator: (value) =>
          value === undefined || (typeof value === 'string' && value.length >= 1),
        message: 'visitorId must be a non-empty string when present.',
      },
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// Indexes matching database-schema.md §2.3
contactSchema.index({ companyId: 1, lastName: 1, firstName: 1 });
contactSchema.index(
  { visitorId: 1 },
  {
    unique: true,
    partialFilterExpression: { visitorId: { $type: 'string' } },
  }
);
contactSchema.index({ email: 1 });

export const Contact =
  mongoose.models.Contact || mongoose.model('Contact', contactSchema);
