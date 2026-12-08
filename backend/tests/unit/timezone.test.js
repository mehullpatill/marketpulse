import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TIMEZONE,
  calendarDaysBetween,
  compareCalendarDates,
  endOfCalendarDay,
  getCalendarDateKey,
  getCalendarDateParts,
  isValidTimeZone,
  startOfCalendarDay,
} from '../../src/utils/timezone.js';

describe('timezone utility', () => {
  it('validates IANA timezones and exports Asia/Kolkata default', () => {
    expect(DEFAULT_TIMEZONE).toBe('Asia/Kolkata');
    expect(isValidTimeZone('Asia/Kolkata')).toBe(true);
    expect(isValidTimeZone('America/New_York')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('')).toBe(false);
    expect(isValidTimeZone('Invalid/Zone')).toBe(false);
  });

  it('computes Asia/Kolkata midnight boundary accurately around UTC 18:30', () => {
    const beforeIstMidnight = new Date('2026-12-06T18:29:59.999Z'); // 2026-12-06 23:59:59.999 IST
    const atIstMidnight = new Date('2026-12-06T18:30:00.000Z'); // 2026-12-07 00:00:00.000 IST

    expect(getCalendarDateKey(beforeIstMidnight, 'Asia/Kolkata')).toBe('2026-12-06');
    expect(getCalendarDateKey(atIstMidnight, 'Asia/Kolkata')).toBe('2026-12-07');
    expect(getCalendarDateParts(atIstMidnight, 'Asia/Kolkata')).toEqual({
      year: 2026,
      month: 12,
      day: 7,
    });
  });

  it('computes UTC startOfCalendarDay and endOfCalendarDay for Asia/Kolkata', () => {
    const start = startOfCalendarDay('2026-12-07', 'Asia/Kolkata');
    const end = endOfCalendarDay('2026-12-07', 'Asia/Kolkata');

    expect(start.toISOString()).toBe('2026-12-06T18:30:00.000Z');
    expect(end.toISOString()).toBe('2026-12-07T18:29:59.999Z');
    expect(getCalendarDateKey(start, 'Asia/Kolkata')).toBe('2026-12-07');
    expect(getCalendarDateKey(end, 'Asia/Kolkata')).toBe('2026-12-07');
  });

  it('handles DST transition days accurately for non-fixed offset zones', () => {
    // 2026-11-01 in America/New_York: 25-hour day (EDT UTC-4 -> EST UTC-5)
    const start = startOfCalendarDay('2026-11-01', 'America/New_York');
    const end = endOfCalendarDay('2026-11-01', 'America/New_York');

    expect(start.toISOString()).toBe('2026-11-01T04:00:00.000Z');
    expect(end.toISOString()).toBe('2026-11-02T04:59:59.999Z');
  });

  it('supports U-08 calendar-date comparisons and 3-day reminder window math', () => {
    // Task due at 09:00 IST on 2026-12-07; reminder check at 14:00 IST same day -> still due today (diff 0)
    const dueInstant = new Date('2026-12-07T03:30:00.000Z'); // 09:00 IST
    const laterSameDay = new Date('2026-12-07T08:30:00.000Z'); // 14:00 IST
    const threeDaysBefore = new Date('2026-12-04T03:30:00.000Z');
    const fourDaysBefore = new Date('2026-12-03T03:30:00.000Z');
    const nextDay = new Date('2026-12-08T03:30:00.000Z');

    expect(compareCalendarDates(dueInstant, laterSameDay, 'Asia/Kolkata')).toBe(0);
    expect(calendarDaysBetween(laterSameDay, dueInstant, 'Asia/Kolkata')).toBe(0);
    expect(calendarDaysBetween(threeDaysBefore, dueInstant, 'Asia/Kolkata')).toBe(3);
    expect(calendarDaysBetween(fourDaysBefore, dueInstant, 'Asia/Kolkata')).toBe(4);
    expect(compareCalendarDates(dueInstant, nextDay, 'Asia/Kolkata')).toBe(-1);
  });
});
