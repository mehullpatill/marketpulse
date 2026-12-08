import { describe, expect, it, vi } from 'vitest';
import { requireRoles } from '../../src/middleware/authorize.js';
import { AppError, ERROR_CODES } from '../../src/utils/errors.js';
import {
  changePasswordBodySchema,
  passwordPolicySchema,
  registerBodySchema,
  updateOwnProfileBodySchema,
} from '../../src/validators/authValidators.js';

describe('auth validators', () => {
  it('enforces 8-character minimum and 72 UTF-8 byte maximum password policy', () => {
    expect(passwordPolicySchema.safeParse('1234567').success).toBe(false);
    expect(passwordPolicySchema.safeParse('12345678').success).toBe(true);

    // 20 4-byte emojis = 20 chars (<72 chars) but 80 UTF-8 bytes (>72 bytes)
    const multiByteTooLong = '😀'.repeat(20);
    expect(multiByteTooLong.length).toBe(40);
    expect(Buffer.byteLength(multiByteTooLong, 'utf8')).toBe(80);
    expect(passwordPolicySchema.safeParse(multiByteTooLong).success).toBe(false);

    const exactly72Bytes = 'a'.repeat(72);
    expect(passwordPolicySchema.safeParse(exactly72Bytes).success).toBe(true);
  });

  it('normalizes email and rejects privileged fields on registration', () => {
    const valid = registerBodySchema.safeParse({
      name: '  Alice Rep  ',
      email: '  Alice.Rep@Example.COM  ',
      password: 'Password123!',
    });
    expect(valid.success).toBe(true);
    expect(valid.data).toEqual({
      name: 'Alice Rep',
      email: 'alice.rep@example.com',
      password: 'Password123!',
    });

    for (const extra of [
      { role: 'Admin' },
      { status: 'Active' },
      { managerId: '507f1f77bcf86cd799439011' },
      { approvedBy: '507f1f77bcf86cd799439011' },
      { approvedAt: '2026-12-07T00:00:00Z' },
      { passwordHash: 'fake' },
    ]) {
      const rejected = registerBodySchema.safeParse({
        name: 'Alice',
        email: 'alice@example.com',
        password: 'Password123!',
        ...extra,
      });
      expect(rejected.success).toBe(false);
    }
  });

  it('validates updateOwnProfile requirements cleanly', () => {
    expect(updateOwnProfileBodySchema.safeParse({}).success).toBe(false);
    expect(updateOwnProfileBodySchema.safeParse({ name: 'New Name' }).success).toBe(true);
    expect(
      updateOwnProfileBodySchema.safeParse({ email: 'new@example.com' }).success
    ).toBe(false);
    expect(
      updateOwnProfileBodySchema.safeParse({
        email: '  NEW@Example.com ',
        currentPassword: 'Password123!',
      }).success
    ).toBe(true);

    expect(
      changePasswordBodySchema.safeParse({
        currentPassword: 'oldPassword',
        newPassword: 'newPassword123',
      }).success
    ).toBe(true);
  });
});

describe('authorize role middleware', () => {
  it('allows active users with permitted roles and rejects missing/inactive/unauthorized callers', () => {
    const guard = requireRoles('Admin', 'Sales Manager');

    const okNext = vi.fn();
    guard({ user: { role: 'Admin', status: 'Active' } }, {}, okNext);
    expect(okNext).toHaveBeenCalledWith();

    const noUserNext = vi.fn();
    guard({}, {}, noUserNext);
    expect(noUserNext.mock.calls[0][0]).toBeInstanceOf(AppError);
    expect(noUserNext.mock.calls[0][0].statusCode).toBe(401);

    const inactiveNext = vi.fn();
    guard({ user: { role: 'Admin', status: 'Disabled' } }, {}, inactiveNext);
    expect(inactiveNext.mock.calls[0][0].statusCode).toBe(403);
    expect(inactiveNext.mock.calls[0][0].code).toBe(ERROR_CODES.ACCOUNT_NOT_ACTIVE);

    const forbiddenNext = vi.fn();
    guard({ user: { role: 'Sales Representative', status: 'Active' } }, {}, forbiddenNext);
    expect(forbiddenNext.mock.calls[0][0].statusCode).toBe(403);
    expect(forbiddenNext.mock.calls[0][0].code).toBe(ERROR_CODES.FORBIDDEN);
  });
});
