import http from 'node:http';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { startInMemoryReplSet, stopInMemoryReplSet } from './db.js';

describe('TASK-001 minimal backend test harness smoke check', () => {
  afterAll(async () => {
    await stopInMemoryReplSet();
  });

  it('executes a basic Vitest assertion', () => {
    expect(1 + 1).toBe(2);
  });

  it('executes a Supertest assertion against an ephemeral Node HTTP handler', async () => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });

    const response = await request(server).get('/health-probe');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true });
    server.close();
  });

  it('starts an in-memory MongoDB replica set and shuts down cleanly without Atlas', async () => {
    const { uri } = await startInMemoryReplSet();

    expect(uri).toMatch(/^mongodb:\/\/127\.0\.0\.1:/);
    expect(uri).not.toContain('mongodb+srv://');
    expect(mongoose.connection.readyState).toBe(1);

    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    expect(hello.setName).toBeTruthy();

    await stopInMemoryReplSet();
    expect(mongoose.connection.readyState).toBe(0);
  });
});
