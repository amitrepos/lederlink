import { describe, expect, it } from 'vitest';
import { euros, longDate, readNumber, wholeEuros, wholeNumber } from '@/domain/format';

describe('numbers and dates', () => {
  it('writes them for readers', () => {
    expect(euros(123_456)).toBe('€1,234.56');
    expect(wholeEuros(119_700)).toBe('€1,197');
    expect(wholeNumber(1_000_000)).toBe('1,000,000');
    expect(longDate('2026-12-27')).toBe('27 December 2026');
  });

  it.each([
    ['12.5', 12.5],
    ['1', 1],
    ['100', 100],
    ['', undefined],
    [' ', undefined],
    ['abc', undefined],
    ['5abc', undefined],
    ['0.99', undefined],
    ['-4', undefined],
    ['100.01', undefined],
    ['Infinity', undefined],
  ])('reads "%s" as %s', (text, value) => {
    expect(readNumber(text, 1, 100)).toBe(value);
  });

  it('does not count an empty field as zero', () => {
    expect(readNumber('', 0, 100)).toBeUndefined();
    expect(readNumber(' ', 0, 100)).toBeUndefined();
    expect(readNumber('0', 0, 100)).toBe(0);
  });
});
