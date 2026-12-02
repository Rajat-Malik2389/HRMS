import { describe, expect, it } from 'vitest';
import { formatDate, formatMinutes, initials, inr, monthLabel } from './format';

describe('format helpers', () => {
  it('formats rupees with Indian grouping', () => {
    expect(inr(1234567)).toBe('₹12,34,567');
  });

  it('formats calendar days without time-zone shifts', () => {
    expect(formatDate('2026-12-03')).toBe('3 Dec 2026');
    expect(monthLabel('2026-11')).toBe('November 2026');
  });

  it('formats worked minutes', () => {
    expect(formatMinutes(505)).toBe('8h 25m');
    expect(formatMinutes(45)).toBe('0h 45m');
  });

  it('builds initials from a name', () => {
    expect(initials('Priya Singh')).toBe('PS');
    expect(initials('Rajat')).toBe('R');
  });
});
