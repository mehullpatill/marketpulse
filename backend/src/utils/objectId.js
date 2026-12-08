import mongoose from 'mongoose';
import { z } from 'zod';
import { createValidationError } from './errors.js';

const OBJECT_ID_HEX_REGEX = /^[a-fA-F0-9]{24}$/;

/**
 * Validate strictly against 24-hex-character MongoDB ObjectId strings.
 */
export function isValidObjectId(value) {
  return (
    typeof value === 'string' &&
    OBJECT_ID_HEX_REGEX.test(value) &&
    mongoose.Types.ObjectId.isValid(value)
  );
}

/**
 * Convert a validated 24-hex-character string into a Mongoose ObjectId, or throw 422 VALIDATION_ERROR.
 */
export function toObjectId(value, fieldName = 'id') {
  if (!isValidObjectId(value)) {
    throw createValidationError({
      [fieldName]: [`Invalid ${fieldName} ObjectId.`],
    });
  }
  return new mongoose.Types.ObjectId(value);
}

/**
 * Reusable Zod schema for MongoDB ObjectId string fields.
 */
export function objectIdSchema(fieldName = 'id') {
  return z
    .string({ error: `${fieldName} must be a valid ObjectId string.` })
    .trim()
    .refine(isValidObjectId, `Invalid ${fieldName} ObjectId.`);
}
