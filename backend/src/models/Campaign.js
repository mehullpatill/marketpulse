import mongoose from 'mongoose';
import { COMPANY_INDUSTRIES, COMPANY_SIZES } from './Company.js';

export const CAMPAIGN_STATUSES = Object.freeze(['Draft', 'Active', 'Completed']);
export const CAMPAIGN_TARGET_METRICS = Object.freeze(['enquiries', 'conversions']);

const audienceCriteriaSchema = new mongoose.Schema(
  {
    industry: {
      type: String,
      validate: {
        validator: (value) => value === undefined || COMPANY_INDUSTRIES.includes(value),
        message: 'Invalid audienceCriteria.industry.',
      },
    },
    location: {
      type: String,
      trim: true,
      maxlength: 200,
    },
    minIntentScore: {
      type: Number,
      min: 0,
      max: 80,
      validate: {
        validator: (value) =>
          value === undefined || (Number.isInteger(value) && value >= 0 && value <= 80),
        message: 'audienceCriteria.minIntentScore must be an integer between 0 and 80.',
      },
    },
    companySize: {
      type: String,
      validate: {
        validator: (value) => value === undefined || COMPANY_SIZES.includes(value),
        message: 'Invalid audienceCriteria.companySize.',
      },
    },
  },
  { _id: false }
);

const campaignSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 200,
    },
    description: {
      type: String,
      trim: true,
      default: null,
      maxlength: 2000,
    },
    status: {
      type: String,
      required: true,
      enum: CAMPAIGN_STATUSES,
      default: 'Draft',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    startAt: {
      type: Date,
      required: true,
    },
    endAt: {
      type: Date,
      required: true,
    },
    audienceCriteria: {
      type: audienceCriteriaSchema,
      required: true,
      default: () => ({}),
    },
    targetMetric: {
      type: String,
      required: true,
      enum: CAMPAIGN_TARGET_METRICS,
    },
    targetValue: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'targetValue must be a positive integer.',
      },
    },
    targetReachedAt: {
      type: Date,
    },
    purgedEnquiryCount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'purgedEnquiryCount must be a non-negative integer.',
      },
    },
    purgedConversionCount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'purgedConversionCount must be a non-negative integer.',
      },
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// Indexes matching database-schema.md §2.6
campaignSchema.index({ status: 1, startAt: 1, endAt: 1 });
campaignSchema.index({ createdBy: 1, status: 1 });
campaignSchema.index({ status: 1, targetMetric: 1 });
campaignSchema.index({ targetReachedAt: 1 });

export const Campaign =
  mongoose.models.Campaign || mongoose.model('Campaign', campaignSchema);
