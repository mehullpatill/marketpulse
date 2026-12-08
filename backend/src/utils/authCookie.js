import jwt from 'jsonwebtoken';

export const AUTH_COOKIE_NAME = 'mp_token';
const ONE_HOUR_MS = 60 * 60 * 1000;

/**
 * Parse compact duration strings such as `1h`, `30m`, `3600s` into milliseconds (default 1 hour).
 */
export function parseJwtDurationMs(expiresIn = '1h') {
  if (typeof expiresIn === 'number' && Number.isFinite(expiresIn) && expiresIn > 0) {
    return expiresIn * 1000;
  }

  const text = String(expiresIn).trim();
  const match = /^(\d+)(ms|s|m|h|d)?$/i.exec(text);
  if (!match) {
    return ONE_HOUR_MS;
  }

  const amount = Number.parseInt(match[1], 10);
  const unit = (match[2] || 's').toLowerCase();
  const multipliers = {
    ms: 1,
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };

  return amount * (multipliers[unit] || 1000);
}

/**
 * Sign a JWT for an Active authenticated user.
 */
export function signAuthToken(user, config) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
    },
    config.JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: config.JWT_EXPIRES_IN || '1h',
    }
  );
}

/**
 * Verify JWT signature and expiration using HS256.
 */
export function verifyAuthToken(token, config) {
  return jwt.verify(token, config.JWT_SECRET, {
    algorithms: ['HS256'],
  });
}

/**
 * Shared cookie attributes (host-only, HttpOnly, SameSite=Lax, Path=/, Secure in HTTPS/production).
 */
export function getAuthCookieBaseOptions(config) {
  return {
    httpOnly: true,
    secure: config.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  };
}

/**
 * Set or refresh the sliding-expiry authentication httpOnly cookie.
 */
export function setAuthCookie(res, token, config) {
  res.cookie(AUTH_COOKIE_NAME, token, {
    ...getAuthCookieBaseOptions(config),
    maxAge: parseJwtDurationMs(config.JWT_EXPIRES_IN),
  });
}

/**
 * Clear the authentication cookie using matching host-only attributes.
 */
export function clearAuthCookie(res, config) {
  res.clearCookie(AUTH_COOKIE_NAME, getAuthCookieBaseOptions(config));
}
