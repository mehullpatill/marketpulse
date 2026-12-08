const VISITOR_STORAGE_KEY = 'mp_visitor_id';
const PRIOR_VISIT_STORAGE_KEY = 'mp_has_prior_visit';
const SESSION_STORAGE_KEY = 'mp_session_id';
const FIRST_SESSION_STORAGE_KEY = 'mp_is_first_session';
const REPEAT_RECORDED_STORAGE_KEY = 'mp_repeat_recorded';

export const PUBLIC_EVENT_TYPES = Object.freeze([
  'homepage_visit',
  'product_page_visit',
  'pricing_page_visit',
  'brochure_download',
  'repeat_visit',
]);

export const EVENT_METADATA_ALLOWLIST = Object.freeze({
  homepage_visit: ['referrer', 'landingSection'],
  product_page_visit: ['referrer', 'productId', 'productName'],
  pricing_page_visit: ['referrer', 'pricingPlan', 'billingCycle'],
  brochure_download: ['referrer', 'brochureId', 'brochureTitle'],
  contact_form_submission: ['referrer', 'enquiryCategory', 'subject'],
  repeat_visit: ['referrer', 'targetEventType'],
});

const TRACKING_BASE_URL = '/api/public/tracking';
const STRICT_MODE_DEDUPE_WINDOW_MS = 1500;

let eventQueue = Promise.resolve();
const recentEventTimestamps = new Map();

let memoryVisitorId = null;
let usedMemoryVisitorFallback = false;
let memorySessionId = null;
let usedMemorySessionFallback = false;
let memoryHasPriorVisit = false;
let memoryIsFirstSession = false;
let memoryRepeatRecorded = false;
let inFlightRepeatPromise = null;
let inFlightRepeatSessionId = null;
let repeatAttemptIdempotencyKey = null;

export function createOpaqueId(prefix = 'mp') {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}_${globalThis.crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function getSafeStorage(kind) {
  try {
    return kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage;
  } catch {
    return null;
  }
}

function safeStorageGet(storage, key) {
  try {
    const val = storage?.getItem(key);
    return typeof val === 'string' && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

function safeStorageSet(storage, key, value) {
  if (!storage || typeof storage.setItem !== 'function') {
    return false;
  }
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function getOrCreateVisitorId() {
  const local = getSafeStorage('local');
  const stored = safeStorageGet(local, VISITOR_STORAGE_KEY);
  if (stored) {
    memoryVisitorId = stored;
    usedMemoryVisitorFallback = false;
    return stored;
  }
  if (usedMemoryVisitorFallback && memoryVisitorId) {
    return memoryVisitorId;
  }
  const created = createOpaqueId('vis');
  memoryVisitorId = created;
  const persisted = safeStorageSet(local, VISITOR_STORAGE_KEY, created);
  usedMemoryVisitorFallback = !persisted;
  return created;
}

export function getOrCreateSessionId() {
  const session = getSafeStorage('session');
  const local = getSafeStorage('local');
  const stored = safeStorageGet(session, SESSION_STORAGE_KEY);
  if (stored) {
    memorySessionId = stored;
    usedMemorySessionFallback = false;
    return stored;
  }
  if (usedMemorySessionFallback && memorySessionId) {
    return memorySessionId;
  }

  const created = createOpaqueId('sess');
  memorySessionId = created;
  const sessionPersisted = safeStorageSet(session, SESSION_STORAGE_KEY, created);
  usedMemorySessionFallback = !sessionPersisted;

  const hasPriorVisit =
    safeStorageGet(local, PRIOR_VISIT_STORAGE_KEY) === '1' ||
    (usedMemoryVisitorFallback && memoryHasPriorVisit);
  if (!hasPriorVisit) {
    memoryHasPriorVisit = true;
    memoryIsFirstSession = true;
    const priorPersisted = safeStorageSet(local, PRIOR_VISIT_STORAGE_KEY, '1');
    if (!priorPersisted) {
      usedMemoryVisitorFallback = true;
    }
    safeStorageSet(session, FIRST_SESSION_STORAGE_KEY, '1');
  }

  return created;
}

export function sanitizeTrackingMetadata(eventType, metadata) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return undefined;
  }
  const allowedKeys = EVENT_METADATA_ALLOWLIST[eventType];
  if (!allowedKeys) {
    return undefined;
  }

  const sanitized = {};
  for (const key of allowedKeys) {
    const raw = metadata[key];
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const maxLen = key === 'referrer' ? 500 : 200;
    sanitized[key] = trimmed.slice(0, maxLen);
  }

  return Object.keys(sanitized).length > 0 ? sanitized : undefined;
}

function getSafeReferrer() {
  if (typeof document === 'undefined' || !document.referrer) {
    return undefined;
  }
  try {
    const refUrl = new URL(document.referrer);
    if (refUrl.protocol === 'http:' || refUrl.protocol === 'https:') {
      return refUrl.origin + refUrl.pathname;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

async function postJsonWithoutCredentials(path, body, idempotencyKey) {
  const response = await globalThis.fetch(`${TRACKING_BASE_URL}${path}`, {
    method: 'POST',
    credentials: 'omit',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(body),
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok || payload?.success === false) {
    const error = new Error(payload?.error?.message || 'Request could not be completed.');
    error.status = response.status;
    error.code = payload?.error?.code || 'REQUEST_FAILED';
    error.fieldErrors = payload?.error?.details?.fieldErrors || {};
    throw error;
  }

  return payload;
}

export function resetTrackingDedupeForTests({ resetSessionMemory = false } = {}) {
  recentEventTimestamps.clear();
  eventQueue = Promise.resolve();
  inFlightRepeatPromise = null;
  inFlightRepeatSessionId = null;
  repeatAttemptIdempotencyKey = null;
  if (resetSessionMemory) {
    memoryVisitorId = null;
    usedMemoryVisitorFallback = false;
    memorySessionId = null;
    usedMemorySessionFallback = false;
    memoryHasPriorVisit = false;
    memoryIsFirstSession = false;
    memoryRepeatRecorded = false;
  }
}

/**
 * Queue and send an allowlisted public visitor tracking event without credentials.
 * Deduplicates rapid identical calls (such as React StrictMode double-effects) and
 * catches network errors so public navigation never breaks.
 */
export function trackPublicEvent({
  eventType,
  page,
  metadata,
  idempotencyKey = createOpaqueId('evt'),
  dedupeKey,
} = {}) {
  if (!PUBLIC_EVENT_TYPES.includes(eventType)) {
    return Promise.resolve({ ok: false, skipped: true });
  }

  const resolvedPage =
    page ||
    (typeof globalThis.location !== 'undefined' ? globalThis.location.pathname || '/' : '/');

  const now = Date.now();
  const effectiveDedupeKey = dedupeKey || `${eventType}:${resolvedPage}`;
  const lastSeen = recentEventTimestamps.get(effectiveDedupeKey);
  if (lastSeen && now - lastSeen < STRICT_MODE_DEDUPE_WINDOW_MS) {
    return Promise.resolve({ ok: true, deduplicated: true });
  }
  recentEventTimestamps.set(effectiveDedupeKey, now);

  const visitorId = getOrCreateVisitorId();
  const sessionId = getOrCreateSessionId();
  const mergedMetadata = sanitizeTrackingMetadata(eventType, {
    referrer: getSafeReferrer(),
    ...metadata,
  });

  const body = {
    visitorId,
    sessionId,
    eventType,
    page: resolvedPage,
    occurredAt: new Date(now).toISOString(),
    ...(mergedMetadata ? { metadata: mergedMetadata } : {}),
  };

  const task = eventQueue.then(async () => {
    try {
      await postJsonWithoutCredentials('/events', body, idempotencyKey);
      return { ok: true };
    } catch {
      recentEventTimestamps.delete(effectiveDedupeKey);
      return { ok: false };
    }
  });

  eventQueue = task.then(
    () => undefined,
    () => undefined
  );

  return task;
}

/**
 * Record `repeat_visit` once per returning browser session after backend acceptance.
 * Shares an in-flight promise for concurrent StrictMode calls and allows retry on failure.
 */
export function trackReturningSessionIfNeeded({ targetEventType, page } = {}) {
  const visitorId = getOrCreateVisitorId();
  const sessionId = getOrCreateSessionId();
  if (!visitorId || !sessionId) {
    return Promise.resolve({ ok: false, skipped: true });
  }

  const local = getSafeStorage('local');
  const session = getSafeStorage('session');
  const hasPriorVisit =
    safeStorageGet(local, PRIOR_VISIT_STORAGE_KEY) === '1' ||
    (usedMemoryVisitorFallback && memoryHasPriorVisit);
  const isFirstSession =
    safeStorageGet(session, FIRST_SESSION_STORAGE_KEY) === '1' ||
    (usedMemorySessionFallback && memoryIsFirstSession);
  const alreadyRecorded =
    safeStorageGet(session, REPEAT_RECORDED_STORAGE_KEY) === '1' ||
    (usedMemorySessionFallback && memoryRepeatRecorded);

  if (!hasPriorVisit || isFirstSession || alreadyRecorded) {
    return Promise.resolve({ ok: false, skipped: true });
  }

  if (inFlightRepeatPromise && inFlightRepeatSessionId === sessionId) {
    return inFlightRepeatPromise;
  }

  if (!repeatAttemptIdempotencyKey) {
    repeatAttemptIdempotencyKey = createOpaqueId('rep');
  }

  const attemptPromise = trackPublicEvent({
    eventType: 'repeat_visit',
    page,
    metadata: targetEventType ? { targetEventType } : undefined,
    idempotencyKey: repeatAttemptIdempotencyKey,
    dedupeKey: `repeat_visit:${sessionId}:${repeatAttemptIdempotencyKey}`,
  })
    .then((result) => {
      if (result?.ok) {
        memoryRepeatRecorded = true;
        safeStorageSet(session, REPEAT_RECORDED_STORAGE_KEY, '1');
      }
      return result;
    })
    .finally(() => {
      if (inFlightRepeatPromise === attemptPromise) {
        inFlightRepeatPromise = null;
        inFlightRepeatSessionId = null;
      }
    });

  inFlightRepeatPromise = attemptPromise;
  inFlightRepeatSessionId = sessionId;
  return attemptPromise;
}

/**
 * Submit the public contact/enquiry identification form with an explicit idempotencyKey
 * so retries of the identical payload do not create duplicate Activities.
 */
export async function submitPublicIdentify({
  firstName,
  lastName,
  email,
  phone,
  jobTitle,
  companyName,
  page = '/contact',
  metadata,
  idempotencyKey = createOpaqueId('idf'),
}) {
  const visitorId = getOrCreateVisitorId();
  const sessionId = getOrCreateSessionId();
  const sanitizedMetadata = sanitizeTrackingMetadata('contact_form_submission', {
    referrer: getSafeReferrer(),
    ...metadata,
  });

  const body = {
    visitorId,
    sessionId,
    page,
    occurredAt: new Date().toISOString(),
    firstName: firstName.trim(),
    email: email.trim(),
    ...(lastName?.trim() ? { lastName: lastName.trim() } : {}),
    ...(phone?.trim() ? { phone: phone.trim() } : {}),
    ...(jobTitle?.trim() ? { jobTitle: jobTitle.trim() } : {}),
    ...(companyName?.trim() ? { companyName: companyName.trim() } : {}),
    ...(sanitizedMetadata ? { metadata: sanitizedMetadata } : {}),
  };

  await postJsonWithoutCredentials('/identify', body, idempotencyKey);
  return { ok: true };
}
