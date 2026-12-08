import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/db.js';
import { parseEnv } from '../../src/config/env.js';
import { AUTH_COOKIE_NAME } from '../../src/utils/authCookie.js';
import { User } from '../../src/models/User.js';
import { seedAdmin } from '../../src/scripts/seedAdmin.js';

const CRM_ORIGIN = 'http://localhost:5173';
const DEMO_ORIGIN = 'http://localhost:5500';
const JWT_SECRET = 'integration-test-jwt-secret-key-1234';

function buildAuthTestApp(overrides = {}) {
  const config = parseEnv({
    NODE_ENV: overrides.nodeEnv || 'test',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/marketpulse_test',
    JWT_SECRET,
    JWT_EXPIRES_IN: '1h',
    CRM_ORIGIN,
    DEMO_ORIGIN,
    TRUST_PROXY: '0',
  });

  return {
    config,
    app: createApp(config, {
      rateLimitOverrides: overrides.rateLimitOverrides || {
        register: { windowMs: 60_000, max: 50 },
        login: { windowMs: 60_000, max: 50 },
      },
    }),
  };
}

function csrfHeaders() {
  return {
    Origin: CRM_ORIGIN,
    'X-Requested-With': 'XMLHttpRequest',
  };
}

function extractAuthCookie(res) {
  const cookies = res.headers['set-cookie'] || [];
  return cookies.find((cookie) => cookie.startsWith(`${AUTH_COOKIE_NAME}=`));
}

describe('TASK-004 authentication, self-service endpoints, and seedAdmin integration', () => {
  let replSet;
  let localUri;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    localUri = replSet.getUri();
    await connectDatabase(localUri);
    await User.init();
  });

  afterAll(async () => {
    await disconnectDatabase();
    if (replSet) {
      await replSet.stop();
    }
  });

  beforeEach(async () => {
    await User.deleteMany({});
  });

  it('creates all required User indexes matching database-schema.md §2.1', async () => {
    const indexes = await User.collection.indexes();
    const indexKeys = indexes.map((idx) => ({ key: idx.key, unique: Boolean(idx.unique) }));

    expect(indexKeys).toContainEqual({ key: { email: 1 }, unique: true });
    expect(indexKeys).toContainEqual({ key: { role: 1, status: 1 }, unique: false });
    expect(indexKeys).toContainEqual({ key: { managerId: 1, status: 1 }, unique: false });
    expect(indexKeys).toContainEqual({ key: { status: 1, createdAt: -1 }, unique: false });
  });

  it('registers Pending Sales Representative, hashes password, rejects role injection and duplicate email', async () => {
    const { app } = buildAuthTestApp({
      rateLimitOverrides: { register: { windowMs: 60_000, max: 3 }, login: { windowMs: 60_000, max: 50 } },
    });

    const roleAttempt = await request(app)
      .post('/api/auth/register')
      .set(csrfHeaders())
      .send({
        name: 'Bad Actor',
        email: 'actor@example.com',
        password: 'Password123!',
        role: 'Admin',
      });
    expect(roleAttempt.status).toBe(422);
    expect(roleAttempt.body.error.code).toBe('VALIDATION_ERROR');

    const created = await request(app)
      .post('/api/auth/register')
      .set(csrfHeaders())
      .send({
        name: '  Jane Rep  ',
        email: '  Jane.Rep@Example.COM ',
        password: 'Password123!',
      });

    expect(created.status).toBe(201);
    expect(extractAuthCookie(created)).toBeUndefined();
    expect(created.body.success).toBe(true);
    expect(created.body.data.user).toMatchObject({
      name: 'Jane Rep',
      email: 'jane.rep@example.com',
      role: 'Sales Representative',
      status: 'Pending',
    });
    expect(created.body.data.user.passwordHash).toBeUndefined();

    const dbUser = await User.findOne({ email: 'jane.rep@example.com' }).select('+passwordHash');
    expect(dbUser).not.toBeNull();
    expect(dbUser.passwordHash).not.toBe('Password123!');
    expect(await bcrypt.compare('Password123!', dbUser.passwordHash)).toBe(true);

    const duplicate = await request(app)
      .post('/api/auth/register')
      .set(csrfHeaders())
      .send({
        name: 'Jane Again',
        email: 'jane.rep@example.com',
        password: 'Password123!',
      });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('CONFLICT');

    // Rate limit check on 3rd register request (note validation failures don't bypass limiter)
    const rateLimited = await request(app)
      .post('/api/auth/register')
      .set(csrfHeaders())
      .send({
        name: 'Another',
        email: 'another@example.com',
        password: 'Password123!',
      });
    expect(rateLimited.status).toBe(429);
    expect(rateLimited.body.error.code).toBe('RATE_LIMITED');
  });

  it('enforces credential check before account status check and issues sliding httpOnly JWT cookie', async () => {
    const { app } = buildAuthTestApp();
    const passwordHash = await bcrypt.hash('Password123!', 10);

    await User.create([
      { name: 'Pending Rep', email: 'pending@example.com', passwordHash, status: 'Pending' },
      { name: 'Rejected Rep', email: 'rejected@example.com', passwordHash, status: 'Rejected' },
      { name: 'Disabled Rep', email: 'disabled@example.com', passwordHash, status: 'Disabled' },
      {
        name: 'Active Rep',
        email: 'active@example.com',
        passwordHash,
        role: 'Sales Representative',
        status: 'Active',
      },
    ]);

    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .set(csrfHeaders())
      .send({ email: 'missing@example.com', password: 'Password123!' });
    const wrongPasswordActive = await request(app)
      .post('/api/auth/login')
      .set(csrfHeaders())
      .send({ email: 'active@example.com', password: 'WrongPassword!' });
    const wrongPasswordPending = await request(app)
      .post('/api/auth/login')
      .set(csrfHeaders())
      .send({ email: 'pending@example.com', password: 'WrongPassword!' });

    // Unknown email, wrong password (Active), and wrong password (Pending) must return identical 401 message
    expect(unknownEmail.status).toBe(401);
    expect(wrongPasswordActive.status).toBe(401);
    expect(wrongPasswordPending.status).toBe(401);
    expect(unknownEmail.body).toEqual(wrongPasswordActive.body);
    expect(unknownEmail.body).toEqual(wrongPasswordPending.body);

    for (const inactiveEmail of ['pending@example.com', 'rejected@example.com', 'disabled@example.com']) {
      const res = await request(app)
        .post('/api/auth/login')
        .set(csrfHeaders())
        .send({ email: inactiveEmail, password: 'Password123!' });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('ACCOUNT_NOT_ACTIVE');
      expect(extractAuthCookie(res)).toBeUndefined();
    }

    const activeLogin = await request(app)
      .post('/api/auth/login')
      .set(csrfHeaders())
      .send({ email: '  ACTIVE@Example.COM ', password: 'Password123!' });

    expect(activeLogin.status).toBe(200);
    expect(activeLogin.body.data.user).toMatchObject({
      name: 'Active Rep',
      email: 'active@example.com',
      role: 'Sales Representative',
      status: 'Active',
    });
    expect(activeLogin.body.data.user.passwordHash).toBeUndefined();

    const cookie = extractAuthCookie(activeLogin);
    expect(cookie).toBeDefined();
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/');

    const dbActive = await User.findOne({ email: 'active@example.com' });
    expect(dbActive.lastLoginAt).toBeInstanceOf(Date);
  });

  it('handles /api/auth/me sliding cookie, live status invalidation, and /api/auth/logout CSRF', async () => {
    const { app } = buildAuthTestApp();
    const passwordHash = await bcrypt.hash('Password123!', 10);
    const activeUser = await User.create({
      name: 'Active User',
      email: 'me@example.com',
      passwordHash,
      role: 'Admin',
      status: 'Active',
    });

    const unauth = await request(app).get('/api/auth/me');
    expect(unauth.status).toBe(401);
    expect(unauth.body.error.code).toBe('AUTHENTICATION_REQUIRED');

    const badToken = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `${AUTH_COOKIE_NAME}=not-a-jwt`);
    expect(badToken.status).toBe(401);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .set(csrfHeaders())
      .send({ email: 'me@example.com', password: 'Password123!' });
    const sessionCookie = extractAuthCookie(loginRes).split(';')[0];

    const meRes = await request(app).get('/api/auth/me').set('Cookie', sessionCookie);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user).toMatchObject({
      id: activeUser._id.toString(),
      name: 'Active User',
      email: 'me@example.com',
      role: 'Admin',
      status: 'Active',
      managerId: null,
    });
    expect(meRes.body.data.user.passwordHash).toBeUndefined();
    expect(meRes.body.data.user.approvedBy).toBeUndefined();
    expect(meRes.body.data.user.lastLoginAt).toBeUndefined();
    expect(extractAuthCookie(meRes)).toBeDefined();

    // Logout without CSRF headers must fail with 403 CSRF_ORIGIN_REJECTED
    const logoutNoCsrf = await request(app).post('/api/auth/logout').set('Cookie', sessionCookie);
    expect(logoutNoCsrf.status).toBe(403);
    expect(logoutNoCsrf.body.error.code).toBe('CSRF_ORIGIN_REJECTED');

    // Valid logout clears cookie and returns 204 without re-setting a fresh token
    const logoutOk = await request(app)
      .post('/api/auth/logout')
      .set(csrfHeaders())
      .set('Cookie', sessionCookie);
    expect(logoutOk.status).toBe(204);
    const clearedCookie = extractAuthCookie(logoutOk);
    expect(clearedCookie).toBeDefined();
    expect(clearedCookie).toContain(`${AUTH_COOKIE_NAME}=;`);
    expect(clearedCookie).toContain('HttpOnly');

    // Disabling user immediately blocks existing JWT cookie
    await User.updateOne({ _id: activeUser._id }, { $set: { status: 'Disabled' } });
    const disabledMe = await request(app).get('/api/auth/me').set('Cookie', sessionCookie);
    expect(disabledMe.status).toBe(403);
    expect(disabledMe.body.error.code).toBe('ACCOUNT_NOT_ACTIVE');
  });

  it('supports self-profile updates (with currentPassword for email) and password change', async () => {
    const { app } = buildAuthTestApp();
    const passwordHash = await bcrypt.hash('OldPass123!', 10);

    await User.create([
      { name: 'User One', email: 'one@example.com', passwordHash, status: 'Active' },
      { name: 'User Two', email: 'two@example.com', passwordHash, status: 'Active' },
    ]);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .set(csrfHeaders())
      .send({ email: 'one@example.com', password: 'OldPass123!' });
    const sessionCookie = extractAuthCookie(loginRes).split(';')[0];

    const nameUpdate = await request(app)
      .patch('/api/users/me')
      .set(csrfHeaders())
      .set('Cookie', sessionCookie)
      .send({ name: 'User One Updated' });
    expect(nameUpdate.status).toBe(200);
    expect(nameUpdate.body.data.user.name).toBe('User One Updated');

    const wrongPwdEmail = await request(app)
      .patch('/api/users/me')
      .set(csrfHeaders())
      .set('Cookie', sessionCookie)
      .send({ email: 'newone@example.com', currentPassword: 'WrongPassword' });
    expect(wrongPwdEmail.status).toBe(401);

    const dupEmail = await request(app)
      .patch('/api/users/me')
      .set(csrfHeaders())
      .set('Cookie', sessionCookie)
      .send({ email: 'two@example.com', currentPassword: 'OldPass123!' });
    expect(dupEmail.status).toBe(409);
    expect(dupEmail.body.error.code).toBe('CONFLICT');

    const emailUpdate = await request(app)
      .patch('/api/users/me')
      .set(csrfHeaders())
      .set('Cookie', sessionCookie)
      .send({ email: '  NewOne@Example.COM ', currentPassword: 'OldPass123!' });
    expect(emailUpdate.status).toBe(200);
    expect(emailUpdate.body.data.user.email).toBe('newone@example.com');

    const badPwdChange = await request(app)
      .patch('/api/auth/password')
      .set(csrfHeaders())
      .set('Cookie', sessionCookie)
      .send({ currentPassword: 'WrongPassword', newPassword: 'NewPass456!' });
    expect(badPwdChange.status).toBe(401);

    const okPwdChange = await request(app)
      .patch('/api/auth/password')
      .set(csrfHeaders())
      .set('Cookie', sessionCookie)
      .send({ currentPassword: 'OldPass123!', newPassword: 'NewPass456!' });
    expect(okPwdChange.status).toBe(204);

    const oldLogin = await request(app)
      .post('/api/auth/login')
      .set(csrfHeaders())
      .send({ email: 'newone@example.com', password: 'OldPass123!' });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app)
      .post('/api/auth/login')
      .set(csrfHeaders())
      .send({ email: 'newone@example.com', password: 'NewPass456!' });
    expect(newLogin.status).toBe(200);

    // Production cookie sets Secure flag
    const { app: prodApp } = buildAuthTestApp({ nodeEnv: 'production' });
    const prodLogin = await request(prodApp)
      .post('/api/auth/login')
      .set(csrfHeaders())
      .send({ email: 'newone@example.com', password: 'NewPass456!' });
    expect(extractAuthCookie(prodLogin)).toContain('Secure');
  });

  it('seeds initial Active Admin idempotently from environment variables and allows login', async () => {
    const seedEnv = {
      NODE_ENV: 'test',
      MONGODB_URI: localUri,
      JWT_SECRET,
      SEED_ADMIN_NAME: 'Platform Admin',
      SEED_ADMIN_EMAIL: 'Admin@MarketPulse.Local',
      SEED_ADMIN_PASSWORD: 'SeedAdminPassword123!',
    };

    const first = await seedAdmin({ rawEnv: seedEnv, connect: false });
    expect(first).toMatchObject({
      action: 'created',
      email: 'admin@marketpulse.local',
    });

    const second = await seedAdmin({ rawEnv: seedEnv, connect: false });
    expect(second).toMatchObject({
      action: 'unchanged',
      userId: first.userId,
    });

    // Must refuse to overwrite non-Admin user sharing seed email
    await User.updateOne({ _id: first.userId }, { $set: { role: 'Sales Representative' } });
    await expect(seedAdmin({ rawEnv: seedEnv, connect: false })).rejects.toThrow(/Cannot seed Admin/);

    // Restore Admin and verify login works and token embeds verified claims
    await User.updateOne({ _id: first.userId }, { $set: { role: 'Admin', status: 'Active' } });
    const { app } = buildAuthTestApp();
    const loginRes = await request(app)
      .post('/api/auth/login')
      .set(csrfHeaders())
      .send({ email: 'admin@marketpulse.local', password: 'SeedAdminPassword123!' });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.role).toBe('Admin');
    const tokenValue = extractAuthCookie(loginRes).split(';')[0].split('=')[1];
    const decoded = jwt.verify(tokenValue, JWT_SECRET);
    expect(decoded.sub).toBe(first.userId);
    expect(decoded.role).toBe('Admin');
  });
});
