import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  changeUserRoleBodySchema,
  deleteUserBodySchema,
  disableUserBodySchema,
} from '../../src/validators/userValidators.js';

describe('TASK-006 user admin Zod validators', () => {
  const oid = new mongoose.Types.ObjectId().toString();

  it('validates changeUserRoleBodySchema managerId rules and rejects unknown keys', () => {
    expect(
      changeUserRoleBodySchema.safeParse({
        role: 'Sales Representative',
      }).success
    ).toBe(false);

    expect(
      changeUserRoleBodySchema.safeParse({
        role: 'Sales Representative',
        managerId: oid,
      }).success
    ).toBe(true);

    expect(
      changeUserRoleBodySchema.safeParse({
        role: 'Sales Manager',
        managerId: oid,
      }).success
    ).toBe(false);

    expect(
      changeUserRoleBodySchema.safeParse({
        role: 'Sales Manager',
        replacementUserId: oid,
      }).success
    ).toBe(true);

    expect(
      changeUserRoleBodySchema.safeParse({
        role: 'Admin',
        extraField: true,
      }).success
    ).toBe(false);
  });

  it('validates disableUserBodySchema accepts only Disabled and optional replacementUserId', () => {
    expect(
      disableUserBodySchema.safeParse({ status: 'Disabled' }).success
    ).toBe(true);
    expect(
      disableUserBodySchema.safeParse({
        status: 'Disabled',
        replacementUserId: oid,
      }).success
    ).toBe(true);
    expect(
      disableUserBodySchema.safeParse({ status: 'Active' }).success
    ).toBe(false);
    expect(
      disableUserBodySchema.safeParse({
        status: 'Disabled',
        unknown: 1,
      }).success
    ).toBe(false);
  });

  it('validates deleteUserBodySchema accepts optional replacementUserId and rejects invalid ObjectId/unknown keys', () => {
    expect(deleteUserBodySchema.parse(undefined)).toEqual({});
    expect(deleteUserBodySchema.parse({})).toEqual({});
    expect(
      deleteUserBodySchema.parse({ replacementUserId: oid })
    ).toEqual({ replacementUserId: oid });
    expect(
      deleteUserBodySchema.safeParse({ replacementUserId: 'bad-id' }).success
    ).toBe(false);
    expect(
      deleteUserBodySchema.safeParse({ replacementUserId: oid, extra: 1 }).success
    ).toBe(false);
  });
});
