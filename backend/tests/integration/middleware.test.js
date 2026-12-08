import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from '../../src/app.js';
import { parseEnv } from '../../src/config/env.js';
import { validateRequest } from '../../src/middleware/validate.js';
import { objectIdSchema } from '../../src/utils/objectId.js';
import { sendSuccess } from '../../src/utils/response.js';

function buildTestApp(overrides = {}) {
  const config = parseEnv({
    NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/marketpulse_test',
    JWT_SECRET: 'test-jwt-secret-key-at-least-16-chars',
    CRM_ORIGIN: 'https://crm.example.com',
    TRUST_PROXY: overrides.trustProxy ?? '1',
  });

  return createApp(config, {
    jsonLimit: overrides.jsonLimit ?? '1kb',
    rateLimitOverrides: overrides.rateLimitOverrides ?? {
      login: { windowMs: 60_000, max: 2 },
      register: { windowMs: 60_000, max: 2 },
      trackingIp: { windowMs: 60_000, max: 4 },
      trackingVisitor: { windowMs: 60_000, max: 2 },
    },
    registerRoutes(app, { rateLimiters }) {
      const router = express.Router();

      router.get('/crm-probe', (_req, res) => sendSuccess(res, { data: { ok: true } }));

      router.post(
        '/crm-probe/:id',
        validateRequest({
          params: z.object({ id: objectIdSchema('id') }).strict(),
          body: z.object({ name: z.string().trim().min(1) }).strict(),
        }),
        (req, res) => sendSuccess(res, { statusCode: 201, data: { id: req.validated.params.id, name: req.validated.body.name } })
      );

      router.post('/crm-empty', (_req, res) => sendSuccess(res, { statusCode: 204 }));

      router.post('/login-probe', rateLimiters.login, (_req, res) =>
        sendSuccess(res, { data: { loggedIn: true } })
      );

      router.post(
        '/public/tracking/events',
        rateLimiters.trackingIp,
        rateLimiters.trackingVisitor,
        (req, res) => sendSuccess(res, { statusCode: 201, data: { visitorId: req.body.visitorId } })
      );

      router.get('/crash-probe', () => {
        throw new Error('sensitive internal db secret details');
      });

      router.get('/mongoose-validation-probe', (_req, _res, next) => {
        const err = new Error('Validation failed');
        err.name = 'ValidationError';
        err.errors = { email: { message: 'Invalid email.' } };
        next(err);
      });

      router.get('/mongoose-duplicate-probe', (_req, _res, next) => {
        const err = new Error('E11000 duplicate key');
        err.code = 11000;
        next(err);
      });

      app.use('/api', router);
    },
  });
}

const CRM_ORIGIN = 'https://crm.example.com';
const UNRELATED_ORIGIN = 'https://other.example.com';
const VALID_OBJECT_ID = '507f1f77bcf86cd799439011';

describe('TASK-003 Express middleware pipeline integration', () => {
  it('sets helmet headers, disables x-powered-by, and omits wildcard CRM CORS', async () => {
    const app = buildTestApp();
    const res = await request(app).get('/api/crm-probe').set('Origin', UNRELATED_ORIGIN);

    expect(res.status).toBe(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(res.body).toEqual({ success: true, data: { ok: true } });
  });

  it('enforces JSON Content-Type and Accept headers with 415 UNSUPPORTED_MEDIA_TYPE', async () => {
    const app = buildTestApp();

    const badAccept = await request(app).get('/api/crm-probe').set('Accept', 'application/xml');
    expect(badAccept.status).toBe(415);
    expect(badAccept.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');

    const badContentType = await request(app)
      .post(`/api/crm-probe/${VALID_OBJECT_ID}`)
      .set('Origin', CRM_ORIGIN)
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Content-Type', 'text/plain')
      .send('hello');
    expect(badContentType.status).toBe(415);
    expect(badContentType.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');

    // Empty body POST (such as logout) succeeds without Content-Type when CSRF headers pass
    const emptyBodyPost = await request(app)
      .post('/api/crm-empty')
      .set('Origin', CRM_ORIGIN)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(emptyBodyPost.status).toBe(204);
  });

  it('enforces Origin + X-Requested-With CSRF guard on state-changing CRM routes', async () => {
    const app = buildTestApp();

    const missingHeaders = await request(app)
      .post(`/api/crm-probe/${VALID_OBJECT_ID}`)
      .send({ name: 'Acme' });
    expect(missingHeaders.status).toBe(403);
    expect(missingHeaders.body.error.code).toBe('CSRF_ORIGIN_REJECTED');

    const wrongOrigin = await request(app)
      .post(`/api/crm-probe/${VALID_OBJECT_ID}`)
      .set('Origin', 'https://attacker.example.com')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ name: 'Acme' });
    expect(wrongOrigin.status).toBe(403);
    expect(wrongOrigin.body.error.code).toBe('CSRF_ORIGIN_REJECTED');

    const missingCustomHeader = await request(app)
      .post(`/api/crm-probe/${VALID_OBJECT_ID}`)
      .set('Origin', CRM_ORIGIN)
      .send({ name: 'Acme' });
    expect(missingCustomHeader.status).toBe(403);
    expect(missingCustomHeader.body.error.code).toBe('CSRF_ORIGIN_REJECTED');

    const validCsrf = await request(app)
      .post(`/api/crm-probe/${VALID_OBJECT_ID}`)
      .set('Origin', CRM_ORIGIN)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ name: '  Acme Corp  ' });
    expect(validCsrf.status).toBe(201);
    expect(validCsrf.body).toEqual({
      success: true,
      data: { id: VALID_OBJECT_ID, name: 'Acme Corp' },
    });
  });

  it('applies exact-origin CORS and CSRF exemption exclusively to public tracking', async () => {
    const app = buildTestApp();

    const preflightAllowed = await request(app)
      .options('/api/public/tracking/events')
      .set('Origin', CRM_ORIGIN)
      .set('Access-Control-Request-Method', 'POST');
    expect(preflightAllowed.status).toBe(204);
    expect(preflightAllowed.headers['access-control-allow-origin']).toBe(CRM_ORIGIN);
    expect(preflightAllowed.headers['access-control-allow-credentials']).toBeUndefined();

    const preflightDenied = await request(app)
      .options('/api/public/tracking/events')
      .set('Origin', 'https://evil.example.com')
      .set('Access-Control-Request-Method', 'POST');
    expect([200, 204]).toContain(preflightDenied.status);
    expect(preflightDenied.headers['access-control-allow-origin']).toBeUndefined();

    const trackingPost = await request(app)
      .post('/api/public/tracking/events')
      .set('Origin', CRM_ORIGIN)
      .send({ visitorId: 'vis-1' });
    expect(trackingPost.status).toBe(201);
    expect(trackingPost.headers['access-control-allow-origin']).toBe(CRM_ORIGIN);
    expect(trackingPost.headers['access-control-allow-credentials']).toBeUndefined();

    // Dot-segment or encoded path traversal under /api/public/tracking never bypasses CSRF guard
    const traversalAttempt = await request(app)
      .post(`/api/public/tracking/../crm-probe/${VALID_OBJECT_ID}`)
      .send({ name: 'Bypass' });
    expect(traversalAttempt.status).toBe(403);
    expect(traversalAttempt.body.error.code).toBe('CSRF_ORIGIN_REJECTED');

    const encodedTraversal = await request(app)
      .post(`/api/public/tracking/events%2f..%2f..%2fcrm-probe/${VALID_OBJECT_ID}`)
      .send({ name: 'Bypass' });
    expect(encodedTraversal.status).toBe(403);
    expect(encodedTraversal.body.error.code).toBe('CSRF_ORIGIN_REJECTED');
  });

  it('maps malformed JSON to 400, oversized body to 413, and validation/ObjectId/operator errors to 422', async () => {
    const app = buildTestApp();

    const malformedJson = await request(app)
      .post(`/api/crm-probe/${VALID_OBJECT_ID}`)
      .set('Origin', CRM_ORIGIN)
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Content-Type', 'application/json')
      .send('{bad-json');
    expect(malformedJson.status).toBe(400);
    expect(malformedJson.body.error.code).toBe('BAD_REQUEST');

    const tooLarge = await request(app)
      .post(`/api/crm-probe/${VALID_OBJECT_ID}`)
      .set('Origin', CRM_ORIGIN)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ name: 'x'.repeat(2048) });
    expect(tooLarge.status).toBe(413);
    expect(tooLarge.body.error.code).toBe('PAYLOAD_TOO_LARGE');

    const badObjectIdAndUnknownKey = await request(app)
      .post('/api/crm-probe/not-an-id')
      .set('Origin', CRM_ORIGIN)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ name: 'Acme', extraField: true });
    expect(badObjectIdAndUnknownKey.status).toBe(422);
    expect(badObjectIdAndUnknownKey.body.error.code).toBe('VALIDATION_ERROR');
    expect(badObjectIdAndUnknownKey.body.error.details.fieldErrors).toHaveProperty('id');

    const mongoOperator = await request(app)
      .post(`/api/crm-probe/${VALID_OBJECT_ID}`)
      .set('Origin', CRM_ORIGIN)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ name: 'Acme', $where: '1==1' });
    expect(mongoOperator.status).toBe(422);
    expect(mongoOperator.body.error.code).toBe('VALIDATION_ERROR');
    expect(mongoOperator.body.error.details.fieldErrors).toHaveProperty('$where');
  });

  it('enforces IP and visitorId rate limiters with 429 RATE_LIMITED under TRUST_PROXY', async () => {
    const app = buildTestApp({ trustProxy: '1' });

    const r1 = await request(app)
      .post('/api/login-probe')
      .set('Origin', CRM_ORIGIN)
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({});
    const r2 = await request(app)
      .post('/api/login-probe')
      .set('Origin', CRM_ORIGIN)
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({});
    const r3SameIp = await request(app)
      .post('/api/login-probe')
      .set('Origin', CRM_ORIGIN)
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({});
    const r4OtherIp = await request(app)
      .post('/api/login-probe')
      .set('Origin', CRM_ORIGIN)
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('X-Forwarded-For', '203.0.113.11')
      .send({});

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3SameIp.status).toBe(429);
    expect(r3SameIp.body).toEqual({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests. Please try again later.',
      },
    });
    expect(r4OtherIp.status).toBe(200);

    // Tracking visitor limiter isolates buckets per visitorId even from same IP
    const v1a = await request(app)
      .post('/api/public/tracking/events')
      .set('X-Forwarded-For', '198.51.100.5')
      .send({ visitorId: 'visitor-a' });
    const v1b = await request(app)
      .post('/api/public/tracking/events')
      .set('X-Forwarded-For', '198.51.100.5')
      .send({ visitorId: 'visitor-a' });
    const v1cBlocked = await request(app)
      .post('/api/public/tracking/events')
      .set('X-Forwarded-For', '198.51.100.5')
      .send({ visitorId: 'visitor-a' });
    const v2Allowed = await request(app)
      .post('/api/public/tracking/events')
      .set('X-Forwarded-For', '198.51.100.5')
      .send({ visitorId: 'visitor-b' });

    expect(v1a.status).toBe(201);
    expect(v1b.status).toBe(201);
    expect(v1cBlocked.status).toBe(429);
    expect(v2Allowed.status).toBe(201);
  });

  it('masks unexpected errors and maps 404, Mongoose validation, and 11000 conflict cleanly', async () => {
    const app = buildTestApp();

    const notFound = await request(app).get('/api/does-not-exist');
    expect(notFound.status).toBe(404);
    expect(notFound.body.error.code).toBe('NOT_FOUND');

    const crash = await request(app).get('/api/crash-probe');
    expect(crash.status).toBe(500);
    expect(crash.body).toEqual({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred.',
      },
    });
    expect(JSON.stringify(crash.body)).not.toContain('sensitive internal db secret');

    const validation = await request(app).get('/api/mongoose-validation-probe');
    expect(validation.status).toBe(422);
    expect(validation.body.error.code).toBe('VALIDATION_ERROR');

    const duplicate = await request(app).get('/api/mongoose-duplicate-probe');
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('CONFLICT');
  });
});
