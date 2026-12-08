import { pathToFileURL } from 'node:url';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { loadEnv } from '../config/env.js';
import { Activity } from '../models/Activity.js';
import { Campaign } from '../models/Campaign.js';
import { CampaignAccount } from '../models/CampaignAccount.js';
import { Company } from '../models/Company.js';
import { Contact } from '../models/Contact.js';
import { Lead } from '../models/Lead.js';
import { Notification } from '../models/Notification.js';
import { Task } from '../models/Task.js';
import { User } from '../models/User.js';

export const REGISTERED_MODELS = Object.freeze([
  User,
  Company,
  Contact,
  Lead,
  Activity,
  Campaign,
  CampaignAccount,
  Task,
  Notification,
]);

function sameKeySpec(a = {}, b = {}) {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k, idx) => keysB[idx] === k && a[k] === b[k]);
}

/**
 * Non-destructively create and verify all Mongoose schema indexes across all registered models.
 * Never calls destructive `Model.syncIndexes()`, so existing unrelated or custom indexes are preserved.
 */
export async function ensureAllModelIndexes(models = REGISTERED_MODELS) {
  const results = [];

  for (const Model of models) {
    await Model.createIndexes();
    const existingIndexes = await Model.collection.indexes();
    const declaredIndexes = Model.schema.indexes();

    for (const [declaredKey, declaredOpts] of declaredIndexes) {
      const match = existingIndexes.find((idx) => sameKeySpec(idx.key, declaredKey));
      if (!match) {
        throw new Error(
          `Missing expected index on ${Model.modelName}: ${JSON.stringify(declaredKey)}`
        );
      }
      if (Boolean(declaredOpts?.unique) && !match.unique) {
        throw new Error(
          `Expected unique index on ${Model.modelName}: ${JSON.stringify(declaredKey)}`
        );
      }
    }

    results.push({
      modelName: Model.modelName,
      collectionName: Model.collection.collectionName,
      declaredIndexCount: declaredIndexes.length,
      existingIndexCount: existingIndexes.length,
      indexNames: existingIndexes.map((idx) => idx.name),
    });
  }

  return results;
}

const isEntrypoint =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  (async () => {
    const config = loadEnv();
    await connectDatabase(config.MONGODB_URI);
    try {
      const summary = await ensureAllModelIndexes();
      console.log('Verified indexes (non-destructive):', JSON.stringify(summary, null, 2));
    } finally {
      await disconnectDatabase();
    }
  })().catch((err) => {
    console.error('Index sync failed:', err?.message || 'Unknown error');
    process.exit(1);
  });
}
