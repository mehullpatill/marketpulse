import { Server } from 'socket.io';
import { User } from '../models/User.js';
import { AUTH_COOKIE_NAME, verifyAuthToken } from '../utils/authCookie.js';
import { ERROR_CODES } from '../utils/errors.js';
import { isValidObjectId } from '../utils/objectId.js';

export function getUserRoom(userId) {
  return `user:${String(userId)}`;
}

/**
 * Parse an HTTP `Cookie` header into a plain key-value object without relying on unlisted deps.
 */
export function parseCookieHeader(cookieHeader) {
  if (typeof cookieHeader !== 'string' || cookieHeader.trim().length === 0) {
    return {};
  }

  const cookies = {};
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    if (!key) {
      continue;
    }
    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }
  return cookies;
}

function createHandshakeError(code, message) {
  const err = new Error(message);
  err.data = { code, message };
  return err;
}

function isAllowedCrmOrigin(rawOrigin, expectedOrigin) {
  if (typeof rawOrigin !== 'string' || rawOrigin.trim().length === 0) {
    return false;
  }
  try {
    return new URL(rawOrigin.trim()).origin === expectedOrigin;
  } catch {
    return false;
  }
}

function extractTransportFromRequest(req) {
  try {
    const parsed = new URL(req?.url || '/', 'http://localhost');
    return parsed.searchParams.get('transport');
  } catch {
    return null;
  }
}

function isAllowedSameOriginPollingWithoutOrigin(headers, transport, expectedCrmUrl) {
  if (transport !== 'polling') {
    return false;
  }

  if (String(headers?.upgrade || '').toLowerCase() === 'websocket') {
    return false;
  }

  const secFetchSite = String(headers?.['sec-fetch-site'] || '')
    .trim()
    .toLowerCase();
  if (secFetchSite !== 'same-origin') {
    return false;
  }

  const host = String(headers?.host || '')
    .trim()
    .toLowerCase();
  if (!host || host !== expectedCrmUrl.host.toLowerCase()) {
    return false;
  }

  if (headers?.referer !== undefined) {
    if (!isAllowedCrmOrigin(headers.referer, expectedCrmUrl.origin)) {
      return false;
    }
  }

  return true;
}

function isAllowedSocketHandshake({ headers = {}, transport = null }, expectedCrmUrl) {
  if (Object.hasOwn(headers, 'origin') && headers.origin !== undefined) {
    return isAllowedCrmOrigin(headers.origin, expectedCrmUrl.origin);
  }

  return isAllowedSameOriginPollingWithoutOrigin(headers, transport, expectedCrmUrl);
}

/**
 * Attach Socket.IO to the Express HTTP server with cookie JWT auth, live Active-status checks,
 * strict `user:<userId>` room isolation, and post-commit notification emission helpers.
 */
export function createSocketServer(httpServer, config) {
  const expectedCrmUrl = new URL(config.CRM_ORIGIN);
  const expectedCrmOrigin = expectedCrmUrl.origin;

  const io = new Server(httpServer, {
    cors: {
      origin(origin, callback) {
        if (origin === undefined) {
          // Defer missing-Origin policy (polling-only + same-origin metadata) to allowRequest / io.use.
          return callback(null, false);
        }
        if (isAllowedCrmOrigin(origin, expectedCrmOrigin)) {
          return callback(null, true);
        }
        return callback(new Error('Origin not allowed'), false);
      },
      credentials: true,
    },
    allowRequest(req, callback) {
      const transport = extractTransportFromRequest(req);
      if (
        !isAllowedSocketHandshake(
          { headers: req.headers, transport },
          expectedCrmUrl
        )
      ) {
        return callback('Origin not allowed', false);
      }
      return callback(null, true);
    },
  });

  io.use(async (socket, next) => {
    try {
      const transport =
        socket.conn?.transport?.name ||
        extractTransportFromRequest(socket.request);
      if (
        !isAllowedSocketHandshake(
          { headers: socket.handshake.headers, transport },
          expectedCrmUrl
        )
      ) {
        return next(
          createHandshakeError(ERROR_CODES.CSRF_ORIGIN_REJECTED, 'Origin not allowed.')
        );
      }

      const cookies = parseCookieHeader(socket.handshake.headers.cookie);
      const token = cookies[AUTH_COOKIE_NAME];
      if (!token) {
        return next(
          createHandshakeError(ERROR_CODES.AUTHENTICATION_REQUIRED, 'Authentication required.')
        );
      }

      let payload;
      try {
        payload = verifyAuthToken(token, config);
      } catch {
        return next(
          createHandshakeError(ERROR_CODES.AUTHENTICATION_REQUIRED, 'Authentication required.')
        );
      }

      if (!payload?.sub || !isValidObjectId(String(payload.sub))) {
        return next(
          createHandshakeError(ERROR_CODES.AUTHENTICATION_REQUIRED, 'Authentication required.')
        );
      }

      const user = await User.findById(payload.sub).select('role status');
      if (!user) {
        return next(
          createHandshakeError(ERROR_CODES.AUTHENTICATION_REQUIRED, 'Authentication required.')
        );
      }

      if (user.status !== 'Active') {
        return next(
          createHandshakeError(ERROR_CODES.ACCOUNT_NOT_ACTIVE, 'Account is not active.')
        );
      }

      socket.data.user = {
        userId: user._id.toString(),
        role: user.role,
      };

      return next();
    } catch {
      return next(
        createHandshakeError(ERROR_CODES.INTERNAL_ERROR, 'Socket authentication failed.')
      );
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data?.user?.userId;
    if (!userId) {
      socket.disconnect(true);
      return;
    }

    socket.join(getUserRoom(userId));

    // Reject/ignore any unallowlisted client-to-server events; v1 uses CSRF-protected HTTP APIs.
    socket.onAny((_eventName, ...args) => {
      const maybeAck = args[args.length - 1];
      if (typeof maybeAck === 'function') {
        maybeAck({
          success: false,
          error: {
            code: ERROR_CODES.FORBIDDEN,
            message: 'Client socket events are not authorized.',
          },
        });
      }
    });
  });

  return {
    io,
    getUserRoom,

    /**
     * Emit persisted notification to `user:<recipientId>` only (call strictly after DB commit).
     */
    emitNotificationToUser(recipientId, notificationDto) {
      if (!recipientId) return;
      io.to(getUserRoom(recipientId)).emit('notification:new', notificationDto);
    },

    emitNotificationRead(userId, payload) {
      if (!userId) return;
      io.to(getUserRoom(userId)).emit('notification:read', payload);
    },

    emitNotificationsReadAll(userId, payload) {
      if (!userId) return;
      io.to(getUserRoom(userId)).emit('notifications:read-all', payload);
    },

    /**
     * Immediately disconnect all active sockets for a disabled, deleted, or role-revoked user.
     */
    async disconnectUserSockets(userId) {
      if (!userId) return 0;
      const room = getUserRoom(userId);
      const sockets = await io.in(room).fetchSockets();
      io.in(room).disconnectSockets(true);
      return sockets.length;
    },

    async close() {
      if (httpServer.listening) {
        await new Promise((resolve) => {
          io.close(() => resolve());
        });
      } else {
        io.disconnectSockets(true);
      }
    },
  };
}
