import { describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import { loadEnv, parseEnv, parseTrustProxy } from '../../src/config/env.js';
import { parseJwtDurationMs, signAuthToken } from '../../src/utils/authCookie.js';

const BASE_VALID_ENV = {
  MONGODB_URI: 'mongodb://127.0.0.1:27017/marketpulse_test',
  JWT_SECRET: 'unit-test-jwt-secret-placeholder-1234',
};

describe('env configuration parser', () => {
  it('parses minimal valid environment variables with expected defaults', () => {
    const config = parseEnv(BASE_VALID_ENV);

    expect(config.NODE_ENV).toBe('development');
    expect(config.PORT).toBe(5000);
    expect(config.APP_TIMEZONE).toBe('Asia/Kolkata');
    expect(config.JWT_EXPIRES_IN).toBe('1h');
    expect(config.TRUST_PROXY).toBe(false);
    expect(config.CRM_ORIGIN).toBe('http://localhost:5173');
    expect(config.DEMO_ORIGIN).toBeUndefined();
    expect(Object.isFrozen(config)).toBe(true);
  });

  it('fails fast on missing or invalid MONGODB_URI without leaking secret URI', () => {
    expect(() => parseEnv({ JWT_SECRET: BASE_VALID_ENV.JWT_SECRET })).toThrow(/MONGODB_URI/);

    const badUri = 'http://user:supersecret@example.com/db';
    let caught;
    try {
      parseEnv({ ...BASE_VALID_ENV, MONGODB_URI: badUri });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(Error);
    expect(caught.message).toMatch(/MONGODB_URI/);
    expect(caught.message).not.toContain('supersecret');
  });

  it('fails fast on missing, short, or placeholder JWT_SECRET without echoing secret value', () => {
    expect(() => parseEnv({ MONGODB_URI: BASE_VALID_ENV.MONGODB_URI })).toThrow(/JWT_SECRET/);

    const shortSecret = 'too-short-secret';
    expect(shortSecret.length).toBe(16); // boundary valid
    expect(() => parseEnv({ ...BASE_VALID_ENV, JWT_SECRET: 'tinysecret123' })).toThrow(/JWT_SECRET/);
    expect(() =>
      parseEnv({ ...BASE_VALID_ENV, JWT_SECRET: '<replace-with-strong-random-secret>' })
    ).toThrow(/JWT_SECRET/);

    let caught;
    try {
      parseEnv({ ...BASE_VALID_ENV, JWT_SECRET: 'bad-secret' });
    } catch (err) {
      caught = err;
    }
    expect(caught.message).not.toContain('bad-secret');
  });

  it('fails fast on invalid APP_TIMEZONE or invalid PORT', () => {
    expect(() =>
      parseEnv({ ...BASE_VALID_ENV, APP_TIMEZONE: 'Mars/Olympus' })
    ).toThrow(/APP_TIMEZONE/);

    expect(() => parseEnv({ ...BASE_VALID_ENV, PORT: '70000' })).toThrow(/PORT/);
    expect(() => parseEnv({ ...BASE_VALID_ENV, PORT: 'abc' })).toThrow(/PORT/);
  });

  it('requires CRM_ORIGIN in production and validates HTTP(S) URLs', () => {
    expect(() =>
      parseEnv({ ...BASE_VALID_ENV, NODE_ENV: 'production' })
    ).toThrow(/CRM_ORIGIN/);

    expect(() =>
      parseEnv({ ...BASE_VALID_ENV, CRM_ORIGIN: 'ftp://invalid.example.com' })
    ).toThrow(/CRM_ORIGIN/);

    const prod = parseEnv({
      ...BASE_VALID_ENV,
      NODE_ENV: 'production',
      CRM_ORIGIN: 'https://crm.example.com/app',
    });
    expect(prod.CRM_ORIGIN).toBe('https://crm.example.com');
  });

  it('parses TRUST_PROXY cleanly for false, 0, hop counts, presets, and subnet lists', () => {
    expect(parseTrustProxy(undefined)).toBe(false);
    expect(parseTrustProxy('')).toBe(false);
    expect(parseTrustProxy('0')).toBe(false);
    expect(parseTrustProxy('false')).toBe(false);
    expect(parseTrustProxy('true')).toBe(true);
    expect(parseTrustProxy('1')).toBe(1);
    expect(parseTrustProxy('2')).toBe(2);
    expect(parseTrustProxy('LoopBack')).toBe('loopback');
    expect(parseTrustProxy('127.0.0.1, 10.0.0.0/8')).toBe('127.0.0.1, 10.0.0.0/8');

    expect(() => parseTrustProxy('-1')).toThrow(/TRUST_PROXY/);
    expect(() => parseTrustProxy('127.0.0.1,')).toThrow(/TRUST_PROXY/);
    expect(() => parseTrustProxy('invalid-proxy')).toThrow(/TRUST_PROXY/);
  });

  it('loadEnv accepts injected rawEnv without touching local env files', () => {
    const config = loadEnv({
      rawEnv: {
        ...BASE_VALID_ENV,
        NODE_ENV: 'test',
        APP_TIMEZONE: 'America/New_York',
        TRUST_PROXY: '1',
      },
    });
    expect(config.APP_TIMEZONE).toBe('America/New_York');
    expect(config.TRUST_PROXY).toBe(1);
  });

  it('enforces strict 1h JWT_EXPIRES_IN contract and keeps JWT expiry and cookie maxAge consistent', () => {
    const omitted = parseEnv(BASE_VALID_ENV);
    expect(omitted.JWT_EXPIRES_IN).toBe('1h');

    const empty = parseEnv({ ...BASE_VALID_ENV, JWT_EXPIRES_IN: '   ' });
    expect(empty.JWT_EXPIRES_IN).toBe('1h');

    const explicit = parseEnv({ ...BASE_VALID_ENV, JWT_EXPIRES_IN: ' 1h ' });
    expect(explicit.JWT_EXPIRES_IN).toBe('1h');

    for (const invalidValue of ['7d', '2h', '30m', '3600s', 'invalid', '1hour', '-1h']) {
      expect(() =>
        parseEnv({ ...BASE_VALID_ENV, JWT_EXPIRES_IN: invalidValue })
      ).toThrow(/JWT_EXPIRES_IN/);
    }

    const token = signAuthToken(
      { _id: '507f1f77bcf86cd799439011', role: 'Admin' },
      explicit
    );
    const decoded = jwt.verify(token, explicit.JWT_SECRET, { algorithms: ['HS256'] });
    expect(decoded.exp - decoded.iat).toBe(3600);
    expect(parseJwtDurationMs(explicit.JWT_EXPIRES_IN)).toBe(3600_000);
  });
});
