import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  addExactDecimals,
  computeWinRate,
  formatExactDecimal,
  parseExactDecimal,
  summarizeMonetaryBuckets,
} from '../../src/services/analyticsService.js';
import { analyticsDateRangeQuerySchema } from '../../src/validators/analyticsValidators.js';

describe('analyticsDateRangeQuerySchema', () => {
  it('accepts valid YYYY-MM-DD dates and optional bounds', () => {
    expect(analyticsDateRangeQuerySchema.safeParse({}).success).toBe(true);
    expect(
      analyticsDateRangeQuerySchema.safeParse({
        from: '2026-12-01',
        to: '2026-12-31',
      }).success
    ).toBe(true);
    expect(
      analyticsDateRangeQuerySchema.safeParse({
        from: '2028-02-29',
        to: '2028-02-29',
      }).success
    ).toBe(true);
  });

  it('rejects impossible calendar dates, from > to, and unknown keys', () => {
    expect(
      analyticsDateRangeQuerySchema.safeParse({ from: '2026-02-31' }).success
    ).toBe(false);
    expect(
      analyticsDateRangeQuerySchema.safeParse({
        from: '2026-12-15',
        to: '2026-12-01',
      }).success
    ).toBe(false);
    expect(
      analyticsDateRangeQuerySchema.safeParse({ extra: 'nope' }).success
    ).toBe(false);
  });
});

describe('analytics exact decimal arithmetic and winRate helpers', () => {
  it('performs exact decimal addition for 0.10 + 0.20 and 1.234 + 2.345 without truncation or float drift', () => {
    const sum1 = addExactDecimals(
      parseExactDecimal('0.10'),
      parseExactDecimal('0.20')
    );
    expect(formatExactDecimal(sum1)).toBe('0.30');

    const sum2 = addExactDecimals(
      parseExactDecimal('1.234'),
      parseExactDecimal('2.345')
    );
    expect(formatExactDecimal(sum2)).toBe('3.579');
  });

  it('handles zero, integer, one-decimal, four-decimal, scientific notation, and large Decimal128 values', () => {
    expect(formatExactDecimal(parseExactDecimal(null))).toBe('0.00');
    expect(formatExactDecimal(parseExactDecimal('500'))).toBe('500.00');
    expect(formatExactDecimal(parseExactDecimal('12.5'))).toBe('12.50');

    const aligned = addExactDecimals(
      parseExactDecimal('100'),
      parseExactDecimal('0.1234')
    );
    expect(formatExactDecimal(aligned)).toBe('100.1234');

    const large1 = mongoose.Types.Decimal128.fromString('9007199254740993.125');
    const large2 = mongoose.Types.Decimal128.fromString('0.875');
    const largeSum = addExactDecimals(
      parseExactDecimal(large1),
      parseExactDecimal(large2)
    );
    expect(formatExactDecimal(largeSum)).toBe('9007199254740994.000');

    expect(formatExactDecimal(parseExactDecimal('1.234e+2'))).toBe('123.40');
    expect(formatExactDecimal(parseExactDecimal('5E-3'))).toBe('0.005');
  });

  it('rejects malformed or negative monetary representations instead of silently truncating', () => {
    expect(() => parseExactDecimal('12.34abc')).toThrow();
    expect(() => parseExactDecimal('-10.00')).toThrow();
    expect(() => parseExactDecimal('')).toThrow();
    expect(() => parseExactDecimal(Number.NaN)).toThrow();
  });

  it('summarizes empty, single-currency, and mixed-currency (including null) buckets with exact precision', () => {
    expect(summarizeMonetaryBuckets(new Map())).toEqual({
      scalarAmount: '0.00',
      currency: null,
      byCurrency: [],
    });

    const single = new Map([['BHD', parseExactDecimal('1500.505')]]);
    expect(summarizeMonetaryBuckets(single)).toEqual({
      scalarAmount: '1500.505',
      currency: 'BHD',
      byCurrency: [{ currency: 'BHD', amount: '1500.505' }],
    });

    const mixedWithNull = new Map([
      [null, parseExactDecimal('500')],
      ['USD', parseExactDecimal('250.5')],
      ['KWD', parseExactDecimal('100.125')],
    ]);
    expect(summarizeMonetaryBuckets(mixedWithNull)).toEqual({
      scalarAmount: null,
      currency: null,
      byCurrency: [
        { currency: 'KWD', amount: '100.125' },
        { currency: 'USD', amount: '250.50' },
        { currency: null, amount: '500.00' },
      ],
    });
  });

  it('computes winRate as Converted / (Converted + Lost) * 100 and 0 when no closed leads', () => {
    expect(computeWinRate(0, 0)).toBe(0);
    expect(computeWinRate(1, 2)).toBe(33.33);
    expect(computeWinRate(3, 1)).toBe(75);
  });
});
