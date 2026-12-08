/**
 * Send a standardized API success envelope `{ success: true, data, meta }` (omitting `meta` when undefined).
 */
export function sendSuccess(res, { statusCode = 200, data = undefined, meta = undefined } = {}) {
  if (statusCode === 204) {
    return res.status(204).end();
  }

  const payload = { success: true };
  if (data !== undefined) {
    payload.data = data;
  }
  if (meta !== undefined) {
    payload.meta = meta;
  }

  return res.status(statusCode).json(payload);
}
