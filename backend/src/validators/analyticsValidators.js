import { z } from 'zod';

const ISO_DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(val) {
  const trimmed = val.trim();
  if (!ISO_DATE_ONLY_REGEX.test(trimmed)) {
    return false;
  }
  const [y, m, d] = trimmed.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() + 1 === m &&
    dt.getUTCDate() === d
  );
}

const calendarDateSchema = z
  .string({ error: 'Date must be a valid YYYY-MM-DD calendar date.' })
  .trim()
  .refine(
    isValidCalendarDate,
    'Date must be a valid YYYY-MM-DD calendar date.'
  );

export const analyticsDateRangeQuerySchema = z
  .object({
    from: calendarDateSchema.optional(),
    to: calendarDateSchema.optional(),
  })
  .strict()
  .refine(
    (val) => {
      if (val.from && val.to) {
        return val.from <= val.to;
      }
      return true;
    },
    {
      message: 'from date must be on or before to date.',
      path: ['from'],
    }
  );
