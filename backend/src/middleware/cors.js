import cors from 'cors';

/**
 * Exact-origin CORS allowlist exclusively for unauthenticated public visitor tracking routes.
 * Never enables credentials or wildcard `*` origins (architecture.md §4).
 */
export function createTrackingCorsMiddleware(crmOrigin) {
  const allowedOrigin = new URL(crmOrigin).origin;

  return cors({
    origin(origin, callback) {
      if (!origin) {
        return callback(null, false);
      }
      if (origin === allowedOrigin) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: false,
    methods: ['POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Accept', 'Idempotency-Key'],
    maxAge: 600,
    optionsSuccessStatus: 204,
  });
}
