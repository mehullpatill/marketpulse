import { describe, expect, it } from 'vitest';
import { loadEnv, parseEnv, parseTrustProxy } from '../../src/config/env.js';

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
    expect(config.DEMO_ORIGIN).toBe('http://localhost:5500');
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

  it('requires CRM_ORIGIN and DEMO_ORIGIN in production and validates HTTP(S) URLs', () => {
    expect(() =>
      parseEnv({ ...BASE_VALID_ENV, NODE_ENV: 'production' })
    ).toThrow(/CRM_ORIGIN.*DEMO_ORIGIN/);

    expect(() =>
      parseEnv({ ...BASE_VALID_ENV, CRM_ORIGIN: 'ftp://invalid.example.com' })
    ).toThrow(/CRM_ORIGIN/);

    const prod = parseEnv({
      ...BASE_VALID_ENV,
      NODE_ENV: 'production',
      CRM_ORIGIN: 'https://crm.example.com/app',
      DEMO_ORIGIN: 'https://demo.example.com/',
    });
    expect(prod.CRM_ORIGIN).toBe('https://crm.example.com');
    expect(prod.DEMO_ORIGIN).toBe('https://demo.example.com');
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
});
