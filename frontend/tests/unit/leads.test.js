import { describe, expect, it, vi } from 'vitest';
import {
  buildLeadFormPayload,
  buildLeadListQuery,
  canAccessLeads,
  canAssignLeads,
  canEditLeadStatus,
  canFilterUnassignedOrAssignee,
  canReopenFinalLead,
  isFinalLeadStatus,
  LEAD_SORT_OPTIONS,
} from '../../src/features/leads/leadUtils.js';
import { apiClient } from '../../src/services/apiClient.js';
import { listLeads } from '../../src/services/leadsApi.js';
import { ROLES, getNavItemsForRole } from '../../src/utils/navigation.js';

describe('Frontend TASK-003 Leads unit tests', () => {
  it('enforces role permissions and navigation exclusions for Marketing Manager', () => {
    expect(canAccessLeads(ROLES.ADMIN)).toBe(true);
    expect(canAccessLeads(ROLES.SALES_MANAGER)).toBe(true);
    expect(canAccessLeads(ROLES.SALES_REP)).toBe(true);
    expect(canAccessLeads(ROLES.MARKETING_MANAGER)).toBe(false);

    expect(canAssignLeads(ROLES.ADMIN)).toBe(true);
    expect(canAssignLeads(ROLES.SALES_MANAGER)).toBe(true);
    expect(canAssignLeads(ROLES.SALES_REP)).toBe(false);

    expect(canFilterUnassignedOrAssignee(ROLES.ADMIN)).toBe(true);
    expect(canFilterUnassignedOrAssignee(ROLES.SALES_MANAGER)).toBe(true);
    expect(canFilterUnassignedOrAssignee(ROLES.SALES_REP)).toBe(false);

    const mmNav = getNavItemsForRole(ROLES.MARKETING_MANAGER);
    expect(mmNav.some((item) => item.to === '/app/leads')).toBe(false);

    const repNav = getNavItemsForRole(ROLES.SALES_REP);
    expect(repNav.find((item) => item.to === '/app/leads')?.implemented).toBe(true);
  });

  it('enforces final-status reopening rules for Sales Rep vs Admin and Sales Manager', () => {
    expect(isFinalLeadStatus('Converted')).toBe(true);
    expect(isFinalLeadStatus('Lost')).toBe(true);
    expect(isFinalLeadStatus('Proposal')).toBe(false);

    expect(canReopenFinalLead(ROLES.ADMIN)).toBe(true);
    expect(canReopenFinalLead(ROLES.SALES_MANAGER)).toBe(true);
    expect(canReopenFinalLead(ROLES.SALES_REP)).toBe(false);

    expect(canEditLeadStatus(ROLES.SALES_REP, 'Proposal')).toBe(true);
    expect(canEditLeadStatus(ROLES.SALES_REP, 'Converted')).toBe(false);
    expect(canEditLeadStatus(ROLES.SALES_REP, 'Lost')).toBe(false);
    expect(canEditLeadStatus(ROLES.SALES_MANAGER, 'Converted')).toBe(true);
    expect(canEditLeadStatus(ROLES.ADMIN, 'Lost')).toBe(true);
  });

  it('validates Lead create/edit payloads and never submits protected or immutable fields', () => {
    const missing = buildLeadFormPayload(
      { title: '  ', companyId: '' },
      { isCreate: true, callerRole: ROLES.ADMIN }
    );
    expect(missing.payload).toBeNull();
    expect(missing.fieldErrors.title).toBeDefined();
    expect(missing.fieldErrors.companyId).toBeDefined();

    const invalidNumbers = buildLeadFormPayload(
      {
        title: 'Deal',
        companyId: '507f1f77bcf86cd799439011',
        estimatedValue: '-10',
        currency: 'IN',
        expectedCloseDate: 'bad-date',
      },
      { isCreate: true, callerRole: ROLES.ADMIN }
    );
    expect(invalidNumbers.payload).toBeNull();
    expect(invalidNumbers.fieldErrors.estimatedValue).toBeDefined();
    expect(invalidNumbers.fieldErrors.currency).toBeDefined();
    expect(invalidNumbers.fieldErrors.expectedCloseDate).toBeDefined();

    // Sales Rep create omits assignedTo even if present in state, and never sends createdBy/campaignId/notes/convertedAt
    const repCreate = buildLeadFormPayload(
      {
        title: '  Gold Wholesale ',
        companyId: '507f1f77bcf86cd799439011',
        assignedTo: '507f1f77bcf86cd799439012',
        estimatedValue: '150000.00',
        currency: 'inr',
        source: 'referral',
      },
      { isCreate: true, callerRole: ROLES.SALES_REP }
    );
    expect(repCreate.payload).toEqual({
      title: 'Gold Wholesale',
      companyId: '507f1f77bcf86cd799439011',
      status: 'New',
      estimatedValue: '150000.00',
      currency: 'INR',
      source: 'referral',
    });
    expect(repCreate.payload.assignedTo).toBeUndefined();
    expect(repCreate.payload.campaignId).toBeUndefined();
    expect(repCreate.payload.createdBy).toBeUndefined();
    expect(repCreate.payload.convertedAt).toBeUndefined();
    expect(repCreate.payload.notes).toBeUndefined();

    // Edit on Converted lead as Sales Rep omits status and omits website_form source when unchanged
    const repEditFinal = buildLeadFormPayload(
      {
        title: 'Updated Title',
        companyId: '507f1f77bcf86cd799439011',
        status: 'Proposal',
        source: '',
      },
      {
        isCreate: false,
        callerRole: ROLES.SALES_REP,
        currentStatus: 'Converted',
        existingSource: 'website_form',
      }
    );
    expect(repEditFinal.payload).toEqual({
      title: 'Updated Title',
      contactId: null,
      estimatedValue: '0.00',
      currency: null,
      expectedCloseDate: null,
    });
    expect(repEditFinal.payload.status).toBeUndefined();
    expect(repEditFinal.payload.companyId).toBeUndefined();
    expect(repEditFinal.payload.campaignId).toBeUndefined();
  });

  it('supports campaignId query filtering in listLeads without client-side attribution', async () => {
    const spy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      data: { items: [] },
      meta: { pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 } },
    });

    await listLeads({
      page: 1,
      pageSize: 20,
      campaignId: '507f1f77bcf86cd799439099',
      q: '',
    });

    expect(spy).toHaveBeenCalledWith('/leads', {
      params: {
        page: 1,
        pageSize: 20,
        campaignId: '507f1f77bcf86cd799439099',
      },
    });
    spy.mockRestore();
  });

  it('builds role-safe lead list queries and omits unassigned/assignedTo for Sales Rep', () => {
    expect(LEAD_SORT_OPTIONS.some((o) => o.value === 'estimatedValue:asc')).toBe(true);

    expect(
      buildLeadListQuery(
        {
          page: 1,
          q: ' enterprise ',
          status: 'Qualified',
          unassigned: 'false',
          assignedTo: 'u2',
        },
        ROLES.SALES_REP
      )
    ).toEqual({
      page: 1,
      pageSize: 20,
      sortBy: 'createdAt',
      sortOrder: 'desc',
      q: 'enterprise',
      status: 'Qualified',
    });

    expect(
      buildLeadListQuery(
        {
          page: 1,
          unassigned: 'true',
          assignedTo: 'u2',
        },
        ROLES.SALES_MANAGER
      )
    ).toEqual({
      page: 1,
      pageSize: 20,
      sortBy: 'createdAt',
      sortOrder: 'desc',
      unassigned: 'true',
    });
  });
});
