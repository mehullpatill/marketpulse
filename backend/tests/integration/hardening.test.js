import fs from 'node:fs';
import path from 'node:path';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectDatabase, disconnectDatabase } from '../../src/config/db.js';
import { Company } from '../../src/models/Company.js';
import { Contact } from '../../src/models/Contact.js';
import { Notification } from '../../src/models/Notification.js';
import { CampaignAccount } from '../../src/models/CampaignAccount.js';
import {
  ensureAllModelIndexes,
  REGISTERED_MODELS,
} from '../../src/scripts/syncIndexes.js';

describe('TASK-018 Index audit, non-destructive syncIndexes, and hardening', () => {
  let replSet;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    await connectDatabase(replSet.getUri());
  });

  afterAll(async () => {
    await disconnectDatabase();
    if (replSet) {
      await replSet.stop();
    }
  });

  it('creates and verifies all documented indexes non-destructively without dropping unrelated indexes', async () => {
    // Create a custom unrelated index beforehand to prove syncIndexes.js does not drop it
    await Company.collection.createIndex({ name: 1, createdAt: -1 }, { name: 'custom_preserve_idx' });

    const summary = await ensureAllModelIndexes();
    expect(summary).toHaveLength(REGISTERED_MODELS.length);

    const companyIndexes = await Company.collection.indexes();
    expect(companyIndexes.some((idx) => idx.name === 'custom_preserve_idx')).toBe(true);
    const domainIdx = companyIndexes.find((idx) => idx.key?.domain === 1);
    expect(domainIdx).toBeDefined();
    expect(Boolean(domainIdx.unique)).toBe(false);

    const contactIndexes = await Contact.collection.indexes();
    const emailIdx = contactIndexes.find((idx) => idx.key?.email === 1);
    expect(emailIdx).toBeDefined();
    expect(Boolean(emailIdx.unique)).toBe(false);

    const visitorIdx = contactIndexes.find((idx) => idx.key?.visitorId === 1);
    expect(visitorIdx.unique).toBe(true);
    expect(visitorIdx.partialFilterExpression).toEqual({ visitorId: { $type: 'string' } });

    const caIndexes = await CampaignAccount.collection.indexes();
    const caActiveIdx = caIndexes.find(
      (idx) => idx.key?.campaignId === 1 && idx.key?.companyId === 1
    );
    expect(caActiveIdx.unique).toBe(true);
    expect(caActiveIdx.partialFilterExpression).toEqual({ leftAt: null });

    const notifIndexes = await Notification.collection.indexes();
    const dedupeIdx = notifIndexes.find((idx) => idx.key?.dedupeKey === 1);
    expect(dedupeIdx.unique).toBe(true);
    expect(dedupeIdx.partialFilterExpression).toEqual({ dedupeKey: { $type: 'string' } });
  });

  it('confirms @google/genai is absent from backend/package.json and .env.example has placeholders only', () => {
    const pkgRaw = fs.readFileSync(
      path.resolve(process.cwd(), 'package.json'),
      'utf8'
    );
    const pkg = JSON.parse(pkgRaw);
    expect(pkg.dependencies?.['@google/genai']).toBeUndefined();
    expect(pkg.devDependencies?.['@google/genai']).toBeUndefined();

    const envExample = fs.readFileSync(
      path.resolve(process.cwd(), '.env.example'),
      'utf8'
    );
    expect(envExample).toContain('<replace-with-strong-random-secret>');
    expect(envExample).toContain('<username>:<password>');
  });
});
