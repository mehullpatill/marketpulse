import { rateLimit } from 'express-rate-limit';
import { ERROR_CODES } from '../utils/errors.js';

export const RATE_LIMIT_DEFAULTS = Object.freeze({
  login: Object.freeze({ windowMs: 15 * 60 * 1000, max: 10 }),
  register: Object.freeze({ windowMs: 60 * 60 * 1000, max: 5 }),
  trackingIp: Object.freeze({ windowMs: 60 * 1000, max: 60 }),
  trackingVisitor: Object.freeze({ windowMs: 60 * 1000, max: 30 }),
});

function rateLimitedHandler(_req, res) {
  return res.status(429).json({
    success: false,
    error: {
      code: ERROR_CODES.RATE_LIMITED,
      message: 'Too many requests. Please try again later.',
    },
  });
}

function buildLimiter(options) {
  return rateLimit({
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: rateLimitedHandler,
    ...options,
  });
}

/**
 * Create isolated rate-limiter middleware instances matching api-contract.md §A2 limits.
 */
export function createRateLimiters(overrides = {}) {
  const login = buildLimiter({
    windowMs: overrides.login?.windowMs ?? RATE_LIMIT_DEFAULTS.login.windowMs,
    limit: overrides.login?.limit ?? overrides.login?.max ?? RATE_LIMIT_DEFAULTS.login.max,
  });

  const register = buildLimiter({
    windowMs: overrides.register?.windowMs ?? RATE_LIMIT_DEFAULTS.register.windowMs,
    limit: overrides.register?.limit ?? overrides.register?.max ?? RATE_LIMIT_DEFAULTS.register.max,
  });

  const trackingIp = buildLimiter({
    windowMs: overrides.trackingIp?.windowMs ?? RATE_LIMIT_DEFAULTS.trackingIp.windowMs,
    limit:
      overrides.trackingIp?.limit ??
      overrides.trackingIp?.max ??
      RATE_LIMIT_DEFAULTS.trackingIp.max,
  });

  const trackingVisitor = buildLimiter({
    windowMs: overrides.trackingVisitor?.windowMs ?? RATE_LIMIT_DEFAULTS.trackingVisitor.windowMs,
    limit:
      overrides.trackingVisitor?.limit ??
      overrides.trackingVisitor?.max ??
      RATE_LIMIT_DEFAULTS.trackingVisitor.max,
    keyGenerator(req) {
      const rawVisitorId = req.body?.visitorId;
      if (typeof rawVisitorId === 'string' && rawVisitorId.trim().length > 0) {
        return `visitor:${rawVisitorId.trim()}`;
      }
      return `ip:${req.ip || 'unknown'}`;
    },
  });

  return {
    login,
    register,
    trackingIp,
    trackingVisitor,
  };
}
