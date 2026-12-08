import mongoose from 'mongoose';

export const USER_ROLES = Object.freeze([
  'Admin',
  'Sales Manager',
  'Marketing Manager',
  'Sales Representative',
]);

export const USER_STATUSES = Object.freeze([
  'Pending',
  'Active',
  'Rejected',
  'Disabled',
]);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 120,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      required: true,
      enum: USER_ROLES,
      default: 'Sales Representative',
    },
    status: {
      type: String,
      required: true,
      enum: USER_STATUSES,
      default: 'Pending',
    },
    managerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    // Internal monotonic counter incremented during last-Admin checks to force WiredTiger
    // document write locks without altering business fields or updatedAt.
    adminLockSeq: {
      type: Number,
      default: 0,
      select: false,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ role: 1, status: 1 });
userSchema.index({ managerId: 1, status: 1 });
userSchema.index({ status: 1, createdAt: -1 });

export const User = mongoose.models.User || mongoose.model('User', userSchema);
