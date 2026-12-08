import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { parseEnv } from '../../src/config/env.js';

describe('Batch 3 Production static serving & SPA fallback', () => {
  let tempDistDir;

  beforeAll(() => {
    tempDistDir = fs.mkdtempSync(path.join(os.tmpdir(), 'marketpulse-dist-'));
    fs.mkdirSync(path.join(tempDistDir, 'assets'), { recursive: true });
    fs.writeFileSync(
      path.join(tempDistDir, 'index.html'),
      '<!doctype html><html><body><div id="root">MarketPulse SPA</div></body></html>',
      'utf8'
    );
    fs.writeFileSync(
      path.join(tempDistDir, 'assets', 'app.js'),
      'console.log("asset loaded");',
      'utf8'
    );
    fs.writeFileSync(path.join(tempDistDir, '.env.secret'), 'SECRET=nope', 'utf8');
  });

  afterAll(() => {
    if (tempDistDir) {
      fs.rmSync(tempDistDir, { recursive: true, force: true });
    }
  });

  function buildConfiguredApp(nodeEnv) {
    const config = parseEnv({
      NODE_ENV: nodeEnv,
      MONGODB_URI: 'mongodb://127.0.0.1:27017/marketpulse_test',
      JWT_SECRET: 'prod-serving-test-jwt-secret-1234',
      CRM_ORIGIN: 'https://app.marketpulse.test',
      TRUST_PROXY: '0',
    });
    return createApp(config, { frontendDistPath: tempDistDir });
  }

  it('serves built assets and SPA fallback routes in production while keeping /api 404 JSON', async () => {
    const app = buildConfiguredApp('production');

    const rootRes = await request(app).get('/');
    expect(rootRes.status).toBe(200);
    expect(rootRes.text).toContain('MarketPulse SPA');

    const nestedCrmRes = await request(app).get('/app/dashboard');
    expect(nestedCrmRes.status).toBe(200);
    expect(nestedCrmRes.text).toContain('MarketPulse SPA');

    const publicPageRes = await request(app).get('/product');
    expect(publicPageRes.status).toBe(200);
    expect(publicPageRes.text).toContain('MarketPulse SPA');

    const unknownSpaRes = await request(app).get('/unknown-frontend-route');
    expect(unknownSpaRes.status).toBe(200);
    expect(unknownSpaRes.text).toContain('MarketPulse SPA');

    const assetRes = await request(app).get('/assets/app.js');
    expect(assetRes.status).toBe(200);
    expect(assetRes.text).toContain('asset loaded');

    // Missing asset does not silently return index.html
    const missingAssetRes = await request(app).get('/assets/missing.js');
    expect(missingAssetRes.status).toBe(404);
    expect(missingAssetRes.body.error.code).toBe('NOT_FOUND');

    // Unknown API routes return API JSON 404, not index.html
    const unknownApiRes = await request(app).get('/api/does-not-exist');
    expect(unknownApiRes.status).toBe(404);
    expect(unknownApiRes.body).toEqual({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: 'Resource not found.',
      },
    });

    // Dotfiles / backend files are never served
    const dotfileRes = await request(app).get('/.env.secret');
    expect(dotfileRes.text).not.toContain('SECRET=nope');
  });

  it('does not mount static frontend serving in development mode', async () => {
    const devApp = buildConfiguredApp('development');

    const rootRes = await request(devApp).get('/');
    expect(rootRes.status).toBe(404);
    expect(rootRes.body.error.code).toBe('NOT_FOUND');
  });
});
