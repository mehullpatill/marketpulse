export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

const MS_PER_DAY = 86_400_000;
const ISO_DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Verify that `timeZone` is a recognized non-empty IANA timezone identifier.
 */
export function isValidTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || timeZone.trim().length === 0) {
    return false;
  }

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timeZone.trim() });
    return true;
  } catch {
    return false;
  }
}

function getFormatter(timeZone) {
  if (!isValidTimeZone(timeZone)) {
    throw new Error(`Invalid IANA timezone: ${String(timeZone)}`);
  }

  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
}

function extractParts(date, timeZone) {
  const parsedDate = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(parsedDate.getTime())) {
    throw new Error('Invalid date input');
  }

  const parts = getFormatter(timeZone).formatToParts(parsedDate);
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));

  return {
    year: Number.parseInt(map.year, 10),
    month: Number.parseInt(map.month, 10),
    day: Number.parseInt(map.day, 10),
    hour: Number.parseInt(map.hour, 10),
    minute: Number.parseInt(map.minute, 10),
    second: Number.parseInt(map.second, 10),
  };
}

function resolveZonedDate(year, month, day, hour, minute, second, ms, timeZone) {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second, ms);

  const firstParts = extractParts(new Date(utcGuess), timeZone);
  const firstLocalAsUtc = Date.UTC(
    firstParts.year,
    firstParts.month - 1,
    firstParts.day,
    firstParts.hour,
    firstParts.minute,
    firstParts.second,
    ms
  );
  const adjusted = utcGuess - (firstLocalAsUtc - utcGuess);

  // Second pass ensures exact offset across DST transition boundaries.
  const secondParts = extractParts(new Date(adjusted), timeZone);
  const secondLocalAsUtc = Date.UTC(
    secondParts.year,
    secondParts.month - 1,
    secondParts.day,
    secondParts.hour,
    secondParts.minute,
    secondParts.second,
    ms
  );

  return new Date(adjusted - (secondLocalAsUtc - utcGuess));
}

function resolveCalendarYmd(dateInput, timeZone) {
  if (typeof dateInput === 'string') {
    const match = ISO_DATE_ONLY_REGEX.exec(dateInput.trim());
    if (match) {
      const year = Number.parseInt(match[1], 10);
      const month = Number.parseInt(match[2], 10);
      const day = Number.parseInt(match[3], 10);
      const check = new Date(Date.UTC(year, month - 1, day));
      if (
        check.getUTCFullYear() !== year ||
        check.getUTCMonth() + 1 !== month ||
        check.getUTCDate() !== day
      ) {
        throw new Error(`Invalid calendar date: ${dateInput}`);
      }
      return { year, month, day };
    }
  }

  const parts = extractParts(dateInput, timeZone);
  return { year: parts.year, month: parts.month, day: parts.day };
}

/**
 * Return local calendar date parts `{ year, month, day }` in `timeZone`.
 */
export function getCalendarDateParts(dateInput, timeZone = DEFAULT_TIMEZONE) {
  return resolveCalendarYmd(dateInput, timeZone);
}

/**
 * Return the local `YYYY-MM-DD` calendar key in `timeZone` (used for reminder deduplication).
 */
export function getCalendarDateKey(dateInput, timeZone = DEFAULT_TIMEZONE) {
  const { year, month, day } = resolveCalendarYmd(dateInput, timeZone);
  const yyyy = String(year).padStart(4, '0');
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Return UTC `Date` representing `00:00:00.000` of the calendar day in `timeZone`.
 */
export function startOfCalendarDay(dateInput, timeZone = DEFAULT_TIMEZONE) {
  const { year, month, day } = resolveCalendarYmd(dateInput, timeZone);
  return resolveZonedDate(year, month, day, 0, 0, 0, 0, timeZone);
}

/**
 * Return UTC `Date` representing `23:59:59.999` of the calendar day in `timeZone`.
 */
export function endOfCalendarDay(dateInput, timeZone = DEFAULT_TIMEZONE) {
  const { year, month, day } = resolveCalendarYmd(dateInput, timeZone);
  return resolveZonedDate(year, month, day, 23, 59, 59, 999, timeZone);
}

/**
 * Compare two instants/dates strictly by calendar date in `timeZone` (-1, 0, or 1).
 */
export function compareCalendarDates(leftInput, rightInput, timeZone = DEFAULT_TIMEZONE) {
  const leftKey = getCalendarDateKey(leftInput, timeZone);
  const rightKey = getCalendarDateKey(rightInput, timeZone);
  if (leftKey < rightKey) return -1;
  if (leftKey > rightKey) return 1;
  return 0;
}

/**
 * Return signed integer calendar days from `fromInput` to `toInput` in `timeZone`.
 * Positive when `toInput` is on a later calendar date than `fromInput`.
 */
export function calendarDaysBetween(fromInput, toInput, timeZone = DEFAULT_TIMEZONE) {
  const from = resolveCalendarYmd(fromInput, timeZone);
  const to = resolveCalendarYmd(toInput, timeZone);
  const fromEpochDay = Date.UTC(from.year, from.month - 1, from.day);
  const toEpochDay = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toEpochDay - fromEpochDay) / MS_PER_DAY);
}
