import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import { LEAD_SOURCES, LEAD_STATUSES, Lead } from '../../src/models/Lead.js';
import {
  addLeadNoteBodySchema,
  assignLeadBodySchema,
  createLeadBodySchema,
  leadIdParamSchema,
  listLeadsQuerySchema,
  updateLeadBodySchema,
} from '../../src/validators/leadValidators.js';

describe('TASK-009 Lead model and validators unit tests', () => {
  it('validates Lead model fields, enums, defaults, and rejects invalid status/source/currency', () => {
    expect(LEAD_STATUSES).toEqual([
      'New',
      'Contacted',
      'Qualified',
      'Proposal',
      'Negotiation',
      'Converted',
      'Lost',
    ]);
    expect(LEAD_SOURCES).toEqual([
      'website_form',
      'campaign',
      'referral',
      'manual',
      'other',
    ]);

    const companyId = new mongoose.Types.ObjectId();
    const lead = new Lead({
      title: '  Enterprise Jewellery Suite  ',
      companyId,
    });
    expect(lead.validateSync()).toBeUndefined();
    expect(lead.title).toBe('Enterprise Jewellery Suite');
    expect(lead.status).toBe('New');
    expect(lead.estimatedValue.toString()).toBe('0.00');
    expect(lead.assignedTo).toBeUndefined();
    expect(lead.notes).toEqual([]);
    expect(lead.convertedAt).toBeNull();

    const badStatus = new Lead({ title: 'X', companyId, status: 'Invalid' });
    expect(badStatus.validateSync()?.errors?.status).toBeDefined();

    const badSource = new Lead({ title: 'X', companyId, source: 'cold_call' });
    expect(badSource.validateSync()?.errors?.source).toBeDefined();

    const badCurrency = new Lead({ title: 'X', companyId, currency: 'IN' });
    expect(badCurrency.validateSync()?.errors?.currency).toBeDefined();
  });

  it('rejects campaignId, server-controlled fields, website_form source on CRM create, and unknown keys', () => {
    const companyId = new mongoose.Types.ObjectId().toString();
    const validId = new mongoose.Types.ObjectId().toString();

    for (const extra of [
      { campaignId: validId },
      { createdBy: validId },
      { convertedAt: new Date().toISOString() },
      { notes: [{ body: 'injected' }] },
      { source: 'website_form' },
      { unknownKey: true },
    ]) {
      expect(
        createLeadBodySchema.safeParse({
          title: 'Lead A',
          companyId,
          ...extra,
        }).success
      ).toBe(false);
    }

    for (const extra of [
      { companyId },
      { campaignId: validId },
      { createdBy: validId },
      { assignedTo: validId },
      { convertedAt: new Date().toISOString() },
      { notes: [] },
      { unknownKey: true },
    ]) {
      expect(
        updateLeadBodySchema.safeParse({
          title: 'Lead Updated',
          ...extra,
        }).success
      ).toBe(false);
    }

    expect(updateLeadBodySchema.safeParse({}).success).toBe(false);
    expect(listLeadsQuerySchema.safeParse({ campaignId: validId }).success).toBe(true);
    expect(listLeadsQuerySchema.safeParse({ campaignId: 'bad-id' }).success).toBe(false);
    expect(
      listLeadsQuerySchema.safeParse({ unassigned: 'true', assignedTo: validId }).success
    ).toBe(false);
    expect(leadIdParamSchema.safeParse({ id: 'not-an-id' }).success).toBe(false);
    expect(assignLeadBodySchema.safeParse({ assignedTo: 'bad' }).success).toBe(false);
    expect(
      addLeadNoteBodySchema.safeParse({ body: 'Hi', authorId: validId }).success
    ).toBe(false);
    expect(
      addLeadNoteBodySchema.safeParse({ body: '   ' }).success
    ).toBe(false);
  });

  it('accepts valid create, update, assign, note, and list query payloads', () => {
    const companyId = new mongoose.Types.ObjectId().toString();
    const contactId = new mongoose.Types.ObjectId().toString();
    const assignedTo = new mongoose.Types.ObjectId().toString();

    const created = createLeadBodySchema.parse({
      title: '  Q4 Renewal  ',
      companyId,
      contactId,
      assignedTo,
      estimatedValue: 250000,
      currency: 'INR',
      expectedCloseDate: '2026-12-31',
      source: 'referral',
    });
    expect(created.title).toBe('Q4 Renewal');
    expect(created.estimatedValue).toBe('250000.00');
    expect(created.expectedCloseDate).toBeInstanceOf(Date);

    const updated = updateLeadBodySchema.parse({
      status: 'Proposal',
      contactId: null,
      estimatedValue: '0',
    });
    expect(updated.status).toBe('Proposal');
    expect(updated.contactId).toBeNull();
    expect(updated.estimatedValue).toBe('0');

    expect(assignLeadBodySchema.parse({ assignedTo: null })).toEqual({
      assignedTo: null,
    });
    expect(addLeadNoteBodySchema.parse({ body: '  Called buyer  ' })).toEqual({
      body: 'Called buyer',
    });
  });
});
