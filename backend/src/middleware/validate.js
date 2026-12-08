import { AppError, ERROR_CODES } from '../utils/errors.js';

/**
 * Recursively reject MongoDB `$`-prefixed or dotted property keys in user input objects.
 */
export function findUnsafeObjectKey(value, prefix = '') {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const found = findUnsafeObjectKey(value[index], `${prefix}[${index}]`);
      if (found) return found;
    }
    return null;
  }

  if (value !== null && typeof value === 'object') {
    for (const [key, nested] of Object.entries(value)) {
      if (key.startsWith('$') || key.includes('.') || key.includes('\0')) {
        return prefix ? `${prefix}.${key}` : key;
      }
      const found = findUnsafeObjectKey(nested, prefix ? `${prefix}.${key}` : key);
      if (found) return found;
    }
  }

  return null;
}

function formatZodIssues(issues) {
  const fieldErrors = {};
  for (const issue of issues) {
    const fieldKey = issue.path.length > 0 ? issue.path.join('.') : '_root';
    if (!fieldErrors[fieldKey]) {
      fieldErrors[fieldKey] = [];
    }
    fieldErrors[fieldKey].push(issue.message);
  }
  return fieldErrors;
}

/**
 * Validate `params`, `query`, and/or `body` with Zod v4 schemas and store parsed values on `req.validated`.
 */
export function validateRequest({ params, query, body } = {}) {
  return function validationMiddleware(req, _res, next) {
    const fieldErrors = {};
    const validated = {};

    const targets = [
      ['params', params, req.params],
      ['query', query, req.query],
      ['body', body, req.body],
    ];

    for (const [partName, schema, rawInput] of targets) {
      if (!schema) {
        continue;
      }

      const unsafeKey = findUnsafeObjectKey(rawInput);
      if (unsafeKey) {
        fieldErrors[unsafeKey] = ['Unsupported key operator or path character.'];
        continue;
      }

      const result = schema.safeParse(rawInput ?? {});
      if (!result.success) {
        const partErrors = formatZodIssues(result.error.issues);
        for (const [key, messages] of Object.entries(partErrors)) {
          fieldErrors[key] = [...(fieldErrors[key] || []), ...messages];
        }
      } else {
        validated[partName] = result.data;
      }
    }

    if (Object.keys(fieldErrors).length > 0) {
      return next(new AppError(422, ERROR_CODES.VALIDATION_ERROR, 'Request validation failed.', { fieldErrors }));
    }

    req.validated = { ...(req.validated || {}), ...validated };
    if (validated.body !== undefined) {
      req.body = validated.body;
    }
    if (validated.params !== undefined) {
      req.params = validated.params;
    }

    return next();
  };
}
