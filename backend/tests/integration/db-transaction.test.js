import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  connectDatabase,
  disconnectDatabase,
  getDatabaseStatus,
} from '../../src/config/db.js';
import { startServer, stopServer } from '../../src/server.js';
import { withTransaction } from '../../src/utils/transaction.js';

describe('database connection, server lifecycle, and replica-set transactions', () => {
  let replSet;
  let localUri;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: {
        count: 1,
        storageEngine: 'wiredTiger',
      },
    });
    localUri = replSet.getUri();
  });

  afterAll(async () => {
    await disconnectDatabase();
    if (replSet) {
      await replSet.stop();
    }
  });

  it('connects and disconnects cleanly using connectDatabase / disconnectDatabase', async () => {
    expect(localUri).toMatch(/^mongodb:\/\/127\.0\.0\.1:/);
    expect(getDatabaseStatus().isConnected).toBe(false);

    await connectDatabase(localUri);
    expect(getDatabaseStatus()).toEqual({ readyState: 1, isConnected: true });

    await disconnectDatabase();
    expect(getDatabaseStatus()).toEqual({ readyState: 0, isConnected: false });
  });

  it('rejects empty or invalid MongoDB URI without exposing raw URI', async () => {
    await expect(connectDatabase('')).rejects.toThrow(/non-empty string/);
    await expect(connectDatabase('http://secret-user:secret-pass@bad')).rejects.toThrow(
      /mongodb:\/\//
    );
  });

  it('commits multi-document writes and rolls back on error inside withTransaction', async () => {
    await connectDatabase(localUri);
    const colA = mongoose.connection.db.collection('tx_test_a');
    const colB = mongoose.connection.db.collection('tx_test_b');

    await withTransaction(async (session) => {
      await colA.insertOne({ marker: 'committed-a' }, { session });
      await colB.insertOne({ marker: 'committed-b' }, { session });
    });

    expect(await colA.countDocuments({ marker: 'committed-a' })).toBe(1);
    expect(await colB.countDocuments({ marker: 'committed-b' })).toBe(1);

    await expect(
      withTransaction(async (session) => {
        await colA.insertOne({ marker: 'rolled-back-a' }, { session });
        throw new Error('forced rollback');
      })
    ).rejects.toThrow('forced rollback');

    expect(await colA.countDocuments({ marker: 'rolled-back-a' })).toBe(0);
    await disconnectDatabase();
  });

  it('starts and stops server lifecycle cleanly against local replica-set URI', async () => {
    const { config } = await startServer({
      rawEnv: {
        NODE_ENV: 'test',
        MONGODB_URI: localUri,
        JWT_SECRET: 'integration-test-jwt-secret-1234',
        APP_TIMEZONE: 'Asia/Kolkata',
        TRUST_PROXY: '0',
      },
    });

    expect(config.APP_TIMEZONE).toBe('Asia/Kolkata');
    expect(getDatabaseStatus().isConnected).toBe(true);

    await stopServer();
    expect(getDatabaseStatus().isConnected).toBe(false);
  });
});
