import http from 'node:http';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { User } from '../../src/models/User.js';
import { startServer, stopServer } from '../../src/server.js';
import { getUserRoom, parseCookieHeader } from '../../src/sockets/index.js';
import { AUTH_COOKIE_NAME } from '../../src/utils/authCookie.js';

const CRM_ORIGIN = 'http://localhost:5173';
const DEMO_ORIGIN = 'http://localhost:5500';
const JWT_SECRET = 'socket-integration-test-jwt-secret-1234';

function splitEnginePackets(payloadText) {
  return payloadText.split('\x1e').filter(Boolean);
}

function rawHttpRequest({ port, path, method = 'GET', headers = {} }) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path, method, headers },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => resolve({ status: res.statusCode, body }));
      }
    );
    req.on('upgrade', (_res, socket) => {
      socket.destroy();
      resolve({ status: 101, upgraded: true, body: '' });
    });
    req.on('error', reject);
    req.end();
  });
}

async function openSocketPollingSession(options) {
  const { port, cookie = '' } = options;
  const origin = Object.hasOwn(options, 'origin') ? options.origin : CRM_ORIGIN;
  const baseUrl = `http://127.0.0.1:${port}/socket.io/?EIO=4&transport=polling`;
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (origin !== undefined && origin !== null) headers.Origin = origin;
  if (options.extraHeaders) {
    Object.assign(headers, options.extraHeaders);
  }

  const openRes = await fetch(baseUrl, { method: 'GET', headers });
  const openText = await openRes.text();
  if (!openRes.ok || !openText.startsWith('0')) {
    return { ok: false, status: openRes.status, openText };
  }

  const { sid } = JSON.parse(openText.slice(1));

  // Send Socket.IO namespace CONNECT ('40')
  const connectPost = await fetch(`${baseUrl}&sid=${sid}`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'text/plain;charset=UTF-8' },
    body: '40',
  });
  await connectPost.text();

  // Read Socket.IO CONNECT ACK ('40{...}') or CONNECT_ERROR ('44{...}')
  const ackRes = await fetch(`${baseUrl}&sid=${sid}`, { method: 'GET', headers });
  const ackPackets = splitEnginePackets(await ackRes.text());

  return {
    ok: true,
    sid,
    baseUrl,
    headers,
    ackPackets,
    async pollNext(timeoutMs = 1500) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(`${baseUrl}&sid=${sid}`, {
          method: 'GET',
          headers,
          signal: controller.signal,
        });
        const text = await res.text();
        return { status: res.status, packets: splitEnginePackets(text) };
      } catch (err) {
        return { aborted: true, error: err?.name };
      } finally {
        clearTimeout(timer);
      }
    },
    async emitClientEvent(eventName, payload = {}) {
      const res = await fetch(`${baseUrl}&sid=${sid}`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'text/plain;charset=UTF-8' },
        body: `42${JSON.stringify([eventName, payload])}`,
      });
      return res.status;
    },
  };
}

describe('TASK-015 Socket.IO authentication, room isolation, and disconnect integration', () => {
  let replSet;
  let localUri;
  let port;
  let socketService;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    localUri = replSet.getUri();

    const started = await startServer({
      listen: true,
      port: 0,
      rawEnv: {
        NODE_ENV: 'test',
        MONGODB_URI: localUri,
        JWT_SECRET,
        JWT_EXPIRES_IN: '1h',
        CRM_ORIGIN,
        DEMO_ORIGIN,
        TRUST_PROXY: '0',
      },
    });

    port = started.httpServer.address().port;
    socketService = started.socketService;
  });

  afterAll(async () => {
    await stopServer();
    if (replSet) {
      await replSet.stop();
    }
  });

  beforeEach(async () => {
    socketService.io.disconnectSockets(true);
    await User.deleteMany({});
  });

  it('parses cookies safely without leaking malformed values', () => {
    expect(parseCookieHeader('')).toEqual({});
    expect(parseCookieHeader(`${AUTH_COOKIE_NAME}=abc.def.ghi; theme=dark`)).toEqual({
      [AUTH_COOKIE_NAME]: 'abc.def.ghi',
      theme: 'dark',
    });
  });

  it('rejects missing cookie, invalid JWT, disallowed Origin, and non-Active users on handshake', async () => {
    const passwordHash = await bcrypt.hash('Password123!', 10);
    const [pendingUser, disabledUser, activeUser] = await User.create([
      { name: 'Pending', email: 'p@example.com', passwordHash, status: 'Pending' },
      { name: 'Disabled', email: 'd@example.com', passwordHash, status: 'Disabled' },
      { name: 'Active', email: 'a@example.com', passwordHash, role: 'Admin', status: 'Active' },
    ]);

    const activeToken = jwt.sign({ sub: activeUser._id.toString(), role: 'Admin' }, JWT_SECRET, {
      expiresIn: '1h',
    });

    // Empty, whitespace-only, malformed, and foreign Origins rejected at Engine.IO allowRequest
    for (const invalidOrigin of [
      '',
      '   ',
      'not-a-valid-origin',
      'https://evil.example.com',
    ]) {
      const badOrigin = await openSocketPollingSession({
        port,
        cookie: `${AUTH_COOKIE_NAME}=${activeToken}`,
        origin: invalidOrigin,
      });
      expect(badOrigin.ok).toBe(false);
      expect(badOrigin.status).toBe(400);
    }

    // Missing Origin + missing/invalid same-origin metadata rejected (400)
    const missingMeta = await rawHttpRequest({
      port,
      path: '/socket.io/?EIO=4&transport=polling',
      headers: {
        Host: 'localhost:5173',
        Cookie: `${AUTH_COOKIE_NAME}=${activeToken}`,
      },
    });
    expect(missingMeta.status).toBe(403);

    const wrongHost = await rawHttpRequest({
      port,
      path: '/socket.io/?EIO=4&transport=polling',
      headers: {
        Host: 'evil.example.com',
        'Sec-Fetch-Site': 'same-origin',
        Cookie: `${AUTH_COOKIE_NAME}=${activeToken}`,
      },
    });
    expect(wrongHost.status).toBe(403);

    // Missing Origin + cross-site Fetch Metadata rejected (400)
    const crossSitePolling = await rawHttpRequest({
      port,
      path: '/socket.io/?EIO=4&transport=polling',
      headers: {
        Host: 'localhost:5173',
        'Sec-Fetch-Site': 'cross-site',
        Cookie: `${AUTH_COOKIE_NAME}=${activeToken}`,
      },
    });
    expect(crossSitePolling.status).toBe(403);

    // Missing Origin + WebSocket upgrade rejected even with same-origin metadata (400)
    const wsWithoutOrigin = await rawHttpRequest({
      port,
      path: '/socket.io/?EIO=4&transport=websocket',
      headers: {
        Host: 'localhost:5173',
        'Sec-Fetch-Site': 'same-origin',
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
        'Sec-WebSocket-Version': '13',
        Cookie: `${AUTH_COOKIE_NAME}=${activeToken}`,
      },
    });
    expect(wsWithoutOrigin.status).toBe(400);

    // Missing Origin + legitimate same-origin browser polling metadata connects (200)
    const sameOriginPolling = await rawHttpRequest({
      port,
      path: '/socket.io/?EIO=4&transport=polling',
      headers: {
        Host: 'localhost:5173',
        'Sec-Fetch-Site': 'same-origin',
        Cookie: `${AUTH_COOKIE_NAME}=${activeToken}`,
      },
    });
    expect(sameOriginPolling.status).toBe(200);
    expect(sameOriginPolling.body).toMatch(/^0\{/);

    // Exact configured CRM Origin + valid cookie: WebSocket connects (101)
    const wsWithOrigin = await rawHttpRequest({
      port,
      path: '/socket.io/?EIO=4&transport=websocket',
      headers: {
        Host: 'localhost:5173',
        Origin: CRM_ORIGIN,
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
        'Sec-WebSocket-Version': '13',
        Cookie: `${AUTH_COOKIE_NAME}=${activeToken}`,
      },
    });
    expect(wsWithOrigin.status).toBe(101);
    expect(wsWithOrigin.upgraded).toBe(true);

    // Exact configured CRM Origin + valid cookie: polling connects
    const validOriginSession = await openSocketPollingSession({
      port,
      cookie: `${AUTH_COOKIE_NAME}=${activeToken}`,
      origin: CRM_ORIGIN,
    });
    expect(validOriginSession.ok).toBe(true);
    expect(validOriginSession.ackPackets[0]).toMatch(/^40/);

    // Missing cookie -> Socket.IO CONNECT_ERROR (44...)
    const missingCookie = await openSocketPollingSession({ port });
    expect(missingCookie.ok).toBe(true);
    expect(missingCookie.ackPackets[0]).toMatch(/^44/);
    expect(JSON.parse(missingCookie.ackPackets[0].slice(2)).data.code).toBe(
      'AUTHENTICATION_REQUIRED'
    );

    // Invalid JWT -> CONNECT_ERROR
    const badJwt = await openSocketPollingSession({
      port,
      cookie: `${AUTH_COOKIE_NAME}=tampered.jwt.token`,
    });
    expect(badJwt.ackPackets[0]).toMatch(/^44/);
    expect(JSON.parse(badJwt.ackPackets[0].slice(2)).data.code).toBe('AUTHENTICATION_REQUIRED');

    // Pending / Disabled users -> ACCOUNT_NOT_ACTIVE
    for (const u of [pendingUser, disabledUser]) {
      const token = jwt.sign({ sub: u._id.toString(), role: u.role }, JWT_SECRET, {
        expiresIn: '1h',
      });
      const res = await openSocketPollingSession({
        port,
        cookie: `${AUTH_COOKIE_NAME}=${token}`,
      });
      expect(res.ackPackets[0]).toMatch(/^44/);
      expect(JSON.parse(res.ackPackets[0].slice(2)).data.code).toBe('ACCOUNT_NOT_ACTIVE');
    }
  });

  it('isolates rooms per userId, emits notification:new only to recipient, and disconnects disabled user', async () => {
    const passwordHash = await bcrypt.hash('Password123!', 10);
    const [userA, userB] = await User.create([
      { name: 'User A', email: 'usera@example.com', passwordHash, role: 'Admin', status: 'Active' },
      {
        name: 'User B',
        email: 'userb@example.com',
        passwordHash,
        role: 'Sales Representative',
        status: 'Active',
      },
    ]);

    const tokenA = jwt.sign({ sub: userA._id.toString(), role: userA.role }, JWT_SECRET, {
      expiresIn: '1h',
    });
    const tokenB = jwt.sign({ sub: userB._id.toString(), role: userB.role }, JWT_SECRET, {
      expiresIn: '1h',
    });

    const clientA = await openSocketPollingSession({
      port,
      cookie: `${AUTH_COOKIE_NAME}=${tokenA}`,
    });
    const clientB = await openSocketPollingSession({
      port,
      cookie: `${AUTH_COOKIE_NAME}=${tokenB}`,
    });

    expect(clientA.ackPackets[0]).toMatch(/^40\{/);
    expect(clientB.ackPackets[0]).toMatch(/^40\{/);

    const socketsA = await socketService.io.in(getUserRoom(userA._id)).fetchSockets();
    const socketsB = await socketService.io.in(getUserRoom(userB._id)).fetchSockets();
    expect(socketsA).toHaveLength(1);
    expect(socketsB).toHaveLength(1);

    // Client B attempting to emit an arbitrary join event cannot join User A's room
    await clientB.emitClientEvent('join', getUserRoom(userA._id));
    expect(await socketService.io.in(getUserRoom(userA._id)).fetchSockets()).toHaveLength(1);

    // Emit notification specifically to User A
    const pollAPromise = clientA.pollNext(1500);
    const pollBPromise = clientB.pollNext(300);

    const notificationDto = {
      id: '507f1f77bcf86cd799439099',
      type: 'lead_assigned',
      title: 'New Lead Assigned',
      message: 'Lead assigned to you.',
      entityType: 'Lead',
      entityId: '507f1f77bcf86cd799439088',
      readAt: null,
      createdAt: new Date().toISOString(),
    };
    socketService.emitNotificationToUser(userA._id.toString(), notificationDto);

    const pollA = await pollAPromise;
    const pollB = await pollBPromise;

    expect(pollA.packets.some((p) => p.includes('notification:new'))).toBe(true);
    const eventPacket = pollA.packets.find((p) => p.startsWith('42'));
    expect(JSON.parse(eventPacket.slice(2))).toEqual(['notification:new', notificationDto]);

    // User B did NOT receive User A's notification
    expect(pollB.aborted || !pollB.packets?.some((p) => p.includes('notification:new'))).toBe(true);

    // Disconnecting User A immediately terminates only User A's socket(s)
    const disconnectedCount = await socketService.disconnectUserSockets(userA._id.toString());
    expect(disconnectedCount).toBe(1);
    expect(await socketService.io.in(getUserRoom(userA._id)).fetchSockets()).toHaveLength(0);
    expect(await socketService.io.in(getUserRoom(userB._id)).fetchSockets()).toHaveLength(1);
  });
});
