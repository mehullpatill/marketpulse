import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import { findUnsafeObjectKey } from '../../src/middleware/validate.js';
import { AppError, ERROR_CODES, createValidationError } from '../../src/utils/errors.js';
import { isValidObjectId, objectIdSchema, toObjectId } from '../../src/utils/objectId.js';
import { buildPaginationMeta, parsePaginationQuery } from '../../src/utils/pagination.js';
import { sendSuccess } from '../../src/utils/response.js';

describe('objectId helpers', () => {
  it('accepts valid 24-hex ObjectId strings and rejects non-hex 12-char strings', () => {
    const validId = new mongoose.Types.ObjectId().toHexString();
    expect(isValidObjectId(validId)).toBe(true);
    expect(toObjectId(validId, 'companyId')).toBeInstanceOf(mongoose.Types.ObjectId);
    expect(objectIdSchema('companyId').safeParse(validId).success).toBe(true);

    // 12-character ASCII strings pass mongoose.Types.ObjectId.isValid(), so strict hex check must reject them
    expect(isValidObjectId('123456789012')).toBe(false);
    expect(isValidObjectId('not-an-object-id')).toBe(false);
    expect(isValidObjectId(null)).toBe(false);
    expect(() => toObjectId('bad-id', 'companyId')).toThrow(AppError);
  });
});

describe('pagination helpers', () => {
  it('applies defaults and validates sort allowlist', () => {
    const parsed = parsePaginationQuery(
      { page: '2', pageSize: '15', sortBy: 'name', sortOrder: 'ASC', q: '  acme ' },
      { allowedSortFields: ['name', 'createdAt'] }
    );

    expect(parsed).toEqual({
      page: 2,
      pageSize: 15,
      skip: 15,
      limit: 15,
      sortBy: 'name',
      sortOrder: 'asc',
      sortDirection: 1,
      q: 'acme',
    });

    expect(buildPaginationMeta({ page: 2, pageSize: 15, totalItems: 31 })).toEqual({
      page: 2,
      pageSize: 15,
      totalItems: 31,
      totalPages: 3,
    });
    expect(buildPaginationMeta({ page: 1, pageSize: 20, totalItems: 0 })).toEqual({
      page: 1,
      pageSize: 20,
      totalItems: 0,
      totalPages: 0,
    });
  });

  it('rejects invalid page, oversized pageSize, disallowed sortBy, and bad sortOrder', () => {
    let caught;
    try {
      parsePaginationQuery(
        { page: '0', pageSize: '101', sortBy: 'passwordHash', sortOrder: 'random' },
        { allowedSortFields: ['name', 'createdAt'] }
      );
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(AppError);
    expect(caught.statusCode).toBe(422);
    expect(caught.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    expect(caught.details.fieldErrors).toHaveProperty('page');
    expect(caught.details.fieldErrors).toHaveProperty('pageSize');
    expect(caught.details.fieldErrors).toHaveProperty('sortBy');
    expect(caught.details.fieldErrors).toHaveProperty('sortOrder');
  });
});

describe('validate helper and response/error envelopes', () => {
  it('detects $-prefixed, dotted, and null-byte object keys recursively', () => {
    expect(findUnsafeObjectKey({ $ne: '' })).toBe('$ne');
    expect(findUnsafeObjectKey({ filter: { $gt: 10 } })).toBe('filter.$gt');
    expect(findUnsafeObjectKey({ items: [{ 'a.b': 1 }] })).toBe('items[0].a.b');
    expect(findUnsafeObjectKey({ 'bad\0key': 1 })).toBe('bad\0key');

    // Dotted URLs or emails inside string values remain allowed
    expect(
      findUnsafeObjectKey({
        email: 'user@example.com',
        metadata: { referrer: 'https://demo.example.com/pricing?plan=pro' },
      })
    ).toBeNull();
  });

  it('formats success and validation error responses cleanly', () => {
    const err = createValidationError({ email: ['Invalid email.'] });
    expect(err.statusCode).toBe(422);
    expect(err.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    expect(err.details).toEqual({ fieldErrors: { email: ['Invalid email.'] } });

    const calls = [];
    const mockRes = {
      status(code) {
        calls.push({ status: code });
        return {
          json(body) {
            calls.push({ body });
            return body;
          },
          end() {
            calls.push({ ended: true });
          },
        };
      },
    };

    sendSuccess(mockRes, { statusCode: 200, data: { ok: true } });
    expect(calls[1].body).toEqual({ success: true, data: { ok: true } });

    sendSuccess(mockRes, { statusCode: 204 });
    expect(calls[2].status).toBe(204);
    expect(calls[3].ended).toBe(true);
  });
});
