import mongoose from 'mongoose';

const campaignAccountSchema = new mongoose.Schema(
  {
    campaignId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Campaign',
      required: true,
    },
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
    },
    companyNameSnapshot: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 200,
    },
    joinedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    leftAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// Indexes matching database-schema.md §2.7
campaignAccountSchema.index(
  { campaignId: 1, companyId: 1 },
  {
    unique: true,
    partialFilterExpression: { leftAt: null },
  }
);
campaignAccountSchema.index({ campaignId: 1, joinedAt: -1 });
campaignAccountSchema.index({ companyId: 1, joinedAt: -1 });
campaignAccountSchema.index(
  { campaignId: 1, leftAt: 1 },
  {
    partialFilterExpression: { leftAt: null },
  }
);

export const CampaignAccount =
  mongoose.models.CampaignAccount ||
  mongoose.model('CampaignAccount', campaignAccountSchema);
