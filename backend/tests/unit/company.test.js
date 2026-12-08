import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  deriveCompanySize,
  deriveIntentTier,
  formatDecimal128,
} from '../../src/models/Company.js';
import {
  assignCompanyOwnerBodySchema,
  companyIdParamSchema,
  createCompanyBodySchema,
  listCompaniesQuerySchema,
  normalizeDomain,
  updateCompanyBodySchema,
} from '../../src/validators/companyValidators.js';

describe('TASK-007 Company helpers and validators unit tests', () => {
  it('derives companySize across documented employeeCount boundaries', () => {
    expect(deriveCompanySize(undefined)).toBeUndefined();
    expect(deriveCompanySize(null)).toBeUndefined();
    expect(deriveCompanySize(1)).toBe('Small');
    expect(deriveCompanySize(49)).toBe('Small');
    expect(deriveCompanySize(50)).toBe('Medium');
    expect(deriveCompanySize(249)).toBe('Medium');
    expect(deriveCompanySize(250)).toBe('Large');
    expect(() => deriveCompanySize(0)).toThrow(RangeError);
    expect(() => deriveCompanySize(-3)).toThrow(RangeError);
    expect(() => deriveCompanySize(49.5)).toThrow(RangeError);
  });

  it('derives intentTier across 0-80 raw score boundaries without normalizing to 100', () => {
    expect(deriveIntentTier(0)).toBe('Low');
    expect(deriveIntentTier(39)).toBe('Low');
    expect(deriveIntentTier(40)).toBe('Medium');
    expect(deriveIntentTier(69)).toBe('Medium');
    expect(deriveIntentTier(70)).toBe('High');
    expect(deriveIntentTier(80)).toBe('High');
  });

  it('formats Decimal128 values to normalized non-negative decimal strings', () => {
    expect(formatDecimal128(null)).toBeNull();
    expect(formatDecimal128(undefined)).toBeNull();
    expect(formatDecimal128(mongoose.Types.Decimal128.fromString('0'))).toBe('0.00');
    expect(formatDecimal128(mongoose.Types.Decimal128.fromString('1500000.5'))).toBe(
      '1500000.50'
    );
    expect(formatDecimal128(mongoose.Types.Decimal128.fromString('250000.25'))).toBe(
      '250000.25'
    );
  });

  it('normalizes valid hostnames and rejects URLs, ports, or single labels', () => {
    expect(normalizeDomain('  ACME.Example.COM. ')).toBe('acme.example.com');
    expect(normalizeDomain('https://acme.com')).toBeNull();
    expect(normalizeDomain('acme.com/pricing')).toBeNull();
    expect(normalizeDomain('acme.com:3000')).toBeNull();
    expect(normalizeDomain('localhost')).toBeNull();
  });

  it('rejects protected fields and unknown keys on create and update schemas', () => {
    const protectedFields = [
      { companySize: 'Large' },
      { intentScore: 80 },
      { intentBreakdown: { pricingPageVisit: 1 } },
      { archivedAt: new Date().toISOString() },
      { archivedBy: new mongoose.Types.ObjectId().toString() },
      { purgeEligibleAt: new Date().toISOString() },
      { unexpectedKey: 'nope' },
    ];

    for (const extra of protectedFields) {
      const createRes = createCompanyBodySchema.safeParse({ name: 'Acme', ...extra });
      expect(createRes.success).toBe(false);

      const updateRes = updateCompanyBodySchema.safeParse({ name: 'Acme', ...extra });
      expect(updateRes.success).toBe(false);
    }

    const updateOwnerRes = updateCompanyBodySchema.safeParse({
      ownerId: new mongoose.Types.ObjectId().toString(),
    });
    expect(updateOwnerRes.success).toBe(false);

    const emptyUpdate = updateCompanyBodySchema.safeParse({});
    expect(emptyUpdate.success).toBe(false);
  });

  it('rejects invalid industry, URL, domain, ObjectId, revenue, and list query ranges', () => {
    expect(
      createCompanyBodySchema.safeParse({ name: 'Acme', industry: 'Crypto' }).success
    ).toBe(false);
    expect(
      createCompanyBodySchema.safeParse({ name: 'Acme', website: 'ftp://acme.com' }).success
    ).toBe(false);
    expect(
      createCompanyBodySchema.safeParse({ name: 'Acme', website: 'javascript:alert(1)' }).success
    ).toBe(false);
    expect(
      createCompanyBodySchema.safeParse({ name: 'Acme', domain: 'http://acme.com' }).success
    ).toBe(false);
    expect(
      createCompanyBodySchema.safeParse({ name: 'Acme', annualRevenue: '-10.00' }).success
    ).toBe(false);
    expect(
      createCompanyBodySchema.safeParse({ name: 'Acme', annualRevenue: '10.123' }).success
    ).toBe(false);
    expect(
      createCompanyBodySchema.safeParse({ name: 'Acme', ownerId: 'bad-id' }).success
    ).toBe(false);
    expect(companyIdParamSchema.safeParse({ id: 'bad-id' }).success).toBe(false);
    expect(assignCompanyOwnerBodySchema.safeParse({ ownerId: 'not-an-id' }).success).toBe(
      false
    );
    expect(
      listCompaniesQuerySchema.safeParse({ minIntentScore: '70', maxIntentScore: '40' })
        .success
    ).toBe(false);
    expect(
      listCompaniesQuerySchema.safeParse({ minIntentScore: '81' }).success
    ).toBe(false);
    expect(
      listCompaniesQuerySchema.safeParse({
        unassigned: 'true',
        ownerId: new mongoose.Types.ObjectId().toString(),
      }).success
    ).toBe(false);
  });

  it('accepts valid normalized create, update, and owner assignment payloads', () => {
    const ownerId = new mongoose.Types.ObjectId().toString();
    const createParsed = createCompanyBodySchema.parse({
      name: '  Acme Jewellery Pvt Ltd  ',
      domain: ' ACME.COM ',
      industry: 'Jewellery',
      website: 'https://acme.com',
      employeeCount: 250,
      annualRevenue: 1500000,
      ownerId,
    });
    expect(createParsed.name).toBe('Acme Jewellery Pvt Ltd');
    expect(createParsed.domain).toBe('acme.com');
    expect(createParsed.annualRevenue).toBe('1500000.00');

    const clearEmployee = updateCompanyBodySchema.parse({
      employeeCount: null,
      annualRevenue: '0.00',
    });
    expect(clearEmployee.employeeCount).toBeNull();
    expect(clearEmployee.annualRevenue).toBe('0.00');

    expect(assignCompanyOwnerBodySchema.parse({ ownerId: null })).toEqual({
      ownerId: null,
    });
  });
});
