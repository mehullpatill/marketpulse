import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import { Contact, normalizePhone } from '../../src/models/Contact.js';
import {
  contactIdParamSchema,
  createContactBodySchema,
  deleteContactBodySchema,
  listContactsQuerySchema,
  updateContactBodySchema,
} from '../../src/validators/contactValidators.js';

describe('TASK-008 Contact model, phone normalization, and validators unit tests', () => {
  it('normalizes valid international phone formats without assuming one country code and rejects invalid numbers', () => {
    expect(normalizePhone('+91 98765-43210')).toBe('+919876543210');
    expect(normalizePhone('+1 (415) 555-2671')).toBe('+14155552671');
    expect(normalizePhone('+44 20 7946 0958')).toBe('+442079460958');
    expect(normalizePhone('98765 43210')).toBe('9876543210');

    expect(normalizePhone('abc')).toBeNull();
    expect(normalizePhone('12345')).toBeNull();
    expect(normalizePhone('+01234567')).toBeNull();
    expect(normalizePhone('12+3456789')).toBeNull();
    expect(normalizePhone('0000000')).toBeNull();
    expect(normalizePhone('1234567890123456')).toBeNull();
  });

  it('validates Mongoose Contact model fields and keeps visitorId absent unless provided', () => {
    const valid = new Contact({
      companyId: new mongoose.Types.ObjectId(),
      firstName: '  Asha ',
      lastName: ' Patel ',
      email: ' ASHA@EXAMPLE.COM ',
      phone: '+91 (22) 4000-1234',
      jobTitle: ' VP Engineering ',
    });
    expect(valid.validateSync()).toBeUndefined();
    expect(valid.firstName).toBe('Asha');
    expect(valid.email).toBe('asha@example.com');
    expect(valid.phone).toBe('+912240001234');
    expect(valid.visitorId).toBeUndefined();

    const missingFirst = new Contact({ companyId: new mongoose.Types.ObjectId() });
    expect(missingFirst.validateSync()?.errors?.firstName).toBeDefined();

    const invalidEmail = new Contact({
      companyId: new mongoose.Types.ObjectId(),
      firstName: 'Bad',
      email: 'not-an-email',
    });
    expect(invalidEmail.validateSync()?.errors?.email).toBeDefined();

    const invalidPhone = new Contact({
      companyId: new mongoose.Types.ObjectId(),
      firstName: 'Bad',
      phone: '123-nope',
    });
    expect(invalidPhone.validateSync()?.errors?.phone).toBeDefined();

    const nullVisitorId = new Contact({
      companyId: new mongoose.Types.ObjectId(),
      firstName: 'Bad',
      visitorId: null,
    });
    expect(nullVisitorId.validateSync()?.errors?.visitorId).toBeDefined();
  });

  it('rejects visitorId on create, companyId/visitorId changes on update, unknown fields, and empty updates', () => {
    const companyId = new mongoose.Types.ObjectId().toString();

    expect(
      createContactBodySchema.safeParse({
        companyId,
        firstName: 'Ravi',
        visitorId: 'vis-123',
      }).success
    ).toBe(false);

    expect(
      createContactBodySchema.safeParse({
        companyId,
        firstName: 'Ravi',
        archivedAt: new Date().toISOString(),
      }).success
    ).toBe(false);

    expect(
      updateContactBodySchema.safeParse({
        companyId,
      }).success
    ).toBe(false);

    expect(
      updateContactBodySchema.safeParse({
        visitorId: 'vis-123',
      }).success
    ).toBe(false);

    expect(
      updateContactBodySchema.safeParse({
        firstName: 'Ravi',
        unknownField: true,
      }).success
    ).toBe(false);

    expect(updateContactBodySchema.safeParse({}).success).toBe(false);
    expect(contactIdParamSchema.safeParse({ id: 'invalid-id' }).success).toBe(false);
    expect(
      listContactsQuerySchema.safeParse({ companyId: 'invalid-id' }).success
    ).toBe(false);
    expect(
      listContactsQuerySchema.safeParse({ unknownQuery: '1' }).success
    ).toBe(false);
  });

  it('accepts and normalizes valid create, update, and list query payloads', () => {
    const companyId = new mongoose.Types.ObjectId().toString();
    const parsedCreate = createContactBodySchema.parse({
      companyId,
      firstName: '  Meera ',
      lastName: ' Nair ',
      email: ' MEERA.NAIR@ACME.IN ',
      phone: '+91 98200 11223',
      jobTitle: ' Head of Procurement ',
    });
    expect(parsedCreate.firstName).toBe('Meera');
    expect(parsedCreate.lastName).toBe('Nair');
    expect(parsedCreate.email).toBe('meera.nair@acme.in');
    expect(parsedCreate.phone).toBe('+919820011223');
    expect(parsedCreate.jobTitle).toBe('Head of Procurement');

    const parsedUpdate = updateContactBodySchema.parse({
      lastName: null,
      email: null,
      phone: null,
      jobTitle: null,
    });
    expect(parsedUpdate).toEqual({
      lastName: null,
      email: null,
      phone: null,
      jobTitle: null,
    });

    const parsedQuery = listContactsQuerySchema.parse({
      page: '2',
      pageSize: '10',
      sortBy: 'lastName',
      sortOrder: 'asc',
      q: 'Acme',
      companyId,
    });
    expect(parsedQuery.sortBy).toBe('lastName');
    expect(parsedQuery.companyId).toBe(companyId);
  });

  it('validates deleteContactBodySchema with optional replacementContactId and rejects unknown/malformed keys', () => {
    const validReplacement = new mongoose.Types.ObjectId().toString();

    expect(deleteContactBodySchema.parse(undefined)).toEqual({});
    expect(deleteContactBodySchema.parse({})).toEqual({});
    expect(
      deleteContactBodySchema.parse({ replacementContactId: validReplacement })
    ).toEqual({ replacementContactId: validReplacement });

    expect(
      deleteContactBodySchema.safeParse({ replacementContactId: 'not-an-oid' })
        .success
    ).toBe(false);
    expect(
      deleteContactBodySchema.safeParse({
        replacementContactId: validReplacement,
        extraKey: true,
      }).success
    ).toBe(false);
  });
});
