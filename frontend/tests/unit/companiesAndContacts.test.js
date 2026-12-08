import { describe, expect, it } from 'vitest';
import {
  buildCompanyFormPayload,
  buildCompanyListQuery,
  canArchiveOrRestoreCompany,
  canFilterCompanyOwnership,
  canViewArchivedCompanies,
  canWriteCompanies,
  COMPANY_SIZES,
  COMPANY_SORT_OPTIONS,
  formatInrAmount,
} from '../../src/features/companies/companyUtils.js';
import {
  buildContactFormPayload,
  buildContactListQuery,
  canWriteContacts,
  CONTACT_SORT_OPTIONS,
  normalizeContactPhone,
} from '../../src/features/contacts/contactUtils.js';
import * as contactsApi from '../../src/services/contactsApi.js';
import { ROLES, getNavItemsForRole } from '../../src/utils/navigation.js';

describe('Frontend TASK-002 Companies & Contacts unit tests', () => {
  it('enforces role capabilities for Companies and Contacts across all 4 roles', () => {
    expect(canWriteCompanies(ROLES.ADMIN)).toBe(true);
    expect(canWriteCompanies(ROLES.SALES_MANAGER)).toBe(true);
    expect(canWriteCompanies(ROLES.SALES_REP)).toBe(true);
    expect(canWriteCompanies(ROLES.MARKETING_MANAGER)).toBe(false);

    expect(canArchiveOrRestoreCompany(ROLES.ADMIN)).toBe(true);
    expect(canArchiveOrRestoreCompany(ROLES.SALES_MANAGER)).toBe(true);
    expect(canArchiveOrRestoreCompany(ROLES.SALES_REP)).toBe(false);
    expect(canArchiveOrRestoreCompany(ROLES.MARKETING_MANAGER)).toBe(false);

    expect(canViewArchivedCompanies(ROLES.ADMIN)).toBe(true);
    expect(canViewArchivedCompanies(ROLES.SALES_MANAGER)).toBe(true);
    expect(canViewArchivedCompanies(ROLES.SALES_REP)).toBe(false);
    expect(canViewArchivedCompanies(ROLES.MARKETING_MANAGER)).toBe(false);

    expect(canWriteContacts(ROLES.ADMIN)).toBe(true);
    expect(canWriteContacts(ROLES.SALES_MANAGER)).toBe(true);
    expect(canWriteContacts(ROLES.SALES_REP)).toBe(true);
    expect(canWriteContacts(ROLES.MARKETING_MANAGER)).toBe(false);
  });

  it('validates and builds Company create/edit payloads without protected or speculative fields', () => {
    const missingName = buildCompanyFormPayload({ name: '   ' }, { isCreate: true });
    expect(missingName.payload).toBeNull();
    expect(missingName.fieldErrors.name).toBeDefined();

    const invalidFields = buildCompanyFormPayload(
      {
        name: 'Acme',
        website: 'ftp://acme.com',
        employeeCount: '0',
        annualRevenue: '-10',
      },
      { isCreate: true }
    );
    expect(invalidFields.payload).toBeNull();
    expect(invalidFields.fieldErrors.website).toBeDefined();
    expect(invalidFields.fieldErrors.employeeCount).toBeDefined();
    expect(invalidFields.fieldErrors.annualRevenue).toBeDefined();

    const createOk = buildCompanyFormPayload(
      {
        name: '  Raj Jewels ',
        domain: 'rajjewels.in',
        industry: 'Jewellery',
        website: 'https://rajjewels.in',
        location: 'Mumbai',
        employeeCount: '120',
        annualRevenue: '1500000.50',
        accountStatus: 'Customer',
      },
      { isCreate: true }
    );
    expect(createOk.payload).toEqual({
      name: 'Raj Jewels',
      domain: 'rajjewels.in',
      industry: 'Jewellery',
      website: 'https://rajjewels.in',
      location: 'Mumbai',
      employeeCount: 120,
      annualRevenue: '1500000.50',
      accountStatus: 'Customer',
    });
    expect(createOk.payload.companySize).toBeUndefined();
    expect(createOk.payload.intentScore).toBeUndefined();
    expect(createOk.payload.ownerId).toBeUndefined();

    const editCleared = buildCompanyFormPayload(
      {
        name: 'Raj Jewels',
        domain: '',
        industry: '',
        website: '',
        location: '',
        employeeCount: '',
        annualRevenue: '',
        accountStatus: 'Prospect',
      },
      { isCreate: false }
    );
    expect(editCleared.payload).toEqual({
      name: 'Raj Jewels',
      domain: null,
      industry: null,
      website: null,
      location: null,
      employeeCount: null,
      annualRevenue: null,
      accountStatus: 'Prospect',
    });

    expect(formatInrAmount('1500000.50')).toContain('15,00,000.50');
  });

  it('validates and builds Contact create/edit payloads without companyId or visitorId on edit and exposes delete API', () => {
    expect(typeof contactsApi.deleteContact).toBe('function');
    expect(normalizeContactPhone('+91 98765-43210')).toBe('+919876543210');
    expect(normalizeContactPhone('bad-phone')).toBeNull();

    const invalidCreate = buildContactFormPayload(
      { companyId: '', firstName: '', email: 'bad', phone: '123' },
      { isCreate: true }
    );
    expect(invalidCreate.payload).toBeNull();
    expect(invalidCreate.fieldErrors.companyId).toBeDefined();
    expect(invalidCreate.fieldErrors.firstName).toBeDefined();
    expect(invalidCreate.fieldErrors.email).toBeDefined();
    expect(invalidCreate.fieldErrors.phone).toBeDefined();

    const createOk = buildContactFormPayload(
      {
        companyId: '507f1f77bcf86cd799439011',
        firstName: '  Kavya ',
        lastName: ' Iyer ',
        email: ' KAVYA@ACME.IN ',
        phone: '+91 (22) 6000-1111',
        jobTitle: ' Buyer ',
      },
      { isCreate: true }
    );
    expect(createOk.payload).toEqual({
      companyId: '507f1f77bcf86cd799439011',
      firstName: 'Kavya',
      lastName: 'Iyer',
      email: 'kavya@acme.in',
      phone: '+912260001111',
      jobTitle: 'Buyer',
    });

    const editOk = buildContactFormPayload(
      {
        companyId: '507f1f77bcf86cd799439011',
        firstName: 'Kavya',
        lastName: '',
        email: '',
        phone: '',
        jobTitle: '',
      },
      { isCreate: false }
    );
    expect(editOk.payload).toEqual({
      firstName: 'Kavya',
      lastName: null,
      email: null,
      phone: null,
      jobTitle: null,
    });
    expect(editOk.payload.companyId).toBeUndefined();
    expect(editOk.payload.visitorId).toBeUndefined();
  });

  it('marks Companies and Contacts implemented while leaving other milestone placeholders unchanged', () => {
    const adminNav = getNavItemsForRole(ROLES.ADMIN);
    expect(adminNav.find((i) => i.to === '/app/companies')?.implemented).toBe(true);
    expect(adminNav.find((i) => i.to === '/app/contacts')?.implemented).toBe(true);
    expect(adminNav.find((i) => i.to === '/app/leads')?.implemented).toBe(true);
    expect(adminNav.find((i) => i.to === '/app/campaigns')?.implemented).toBe(true);
    expect(adminNav.find((i) => i.to === '/app/tasks')?.implemented).toBe(true);
    expect(adminNav.find((i) => i.to === '/app/analytics')?.implemented).toBe(true);
    expect(adminNav.find((i) => i.to === '/app/users')?.implemented).toBe(true);
  });

  it('builds role-safe company and contact list queries including companySize, ownership, and sort options', () => {
    expect(COMPANY_SIZES).toEqual(['Small', 'Medium', 'Large']);
    expect(COMPANY_SORT_OPTIONS.some((o) => o.value === 'intentScore:asc')).toBe(true);
    expect(CONTACT_SORT_OPTIONS.some((o) => o.value === 'firstName:desc')).toBe(true);

    expect(canFilterCompanyOwnership(ROLES.ADMIN)).toBe(true);
    expect(canFilterCompanyOwnership(ROLES.SALES_MANAGER)).toBe(true);
    expect(canFilterCompanyOwnership(ROLES.MARKETING_MANAGER)).toBe(true);
    expect(canFilterCompanyOwnership(ROLES.SALES_REP)).toBe(false);

    // Sales Rep omits ownership and archived query params even if passed in state
    expect(
      buildCompanyListQuery(
        {
          page: 2,
          q: '  acme ',
          companySize: 'Large',
          unassigned: 'true',
          ownerId: 'u1',
          archivedOnly: true,
        },
        ROLES.SALES_REP
      )
    ).toEqual({
      page: 2,
      pageSize: 20,
      sortBy: 'updatedAt',
      sortOrder: 'desc',
      q: 'acme',
      companySize: 'Large',
    });

    // Admin allows ownership & archived filters and omits ownerId when unassigned='true'
    expect(
      buildCompanyListQuery(
        {
          page: 1,
          companySize: 'Medium',
          unassigned: 'true',
          ownerId: 'u1',
          archivedOnly: true,
          intentTier: 'High',
        },
        ROLES.ADMIN
      )
    ).toEqual({
      page: 1,
      pageSize: 20,
      sortBy: 'updatedAt',
      sortOrder: 'desc',
      companySize: 'Medium',
      intentTier: 'High',
      archived: 'true',
      unassigned: 'true',
    });

    expect(
      buildContactListQuery({
        page: 1,
        q: '  asha ',
        companyId: 'c1',
        sortBy: 'firstName',
        sortOrder: 'desc',
      })
    ).toEqual({
      page: 1,
      pageSize: 20,
      sortBy: 'firstName',
      sortOrder: 'desc',
      q: 'asha',
      companyId: 'c1',
    });
  });
});
