import { describe, expect, it } from 'vitest';
import { daysLeft } from './warrantedItemsService';

describe('daysLeft', () => {
  const today = new Date(2026, 11, 30, 18, 45);   // 30 Dec 2026, evening
  it('counts whole days to the last covered day, whatever the time of day', () => {
    expect(daysLeft('2027-01-30T00:00:00', today)).toBe(31);
    expect(daysLeft('2026-12-30T00:00:00', today)).toBe(0);
  });
  it('is negative once the warranty has ended', () => {
    expect(daysLeft('2026-12-29T00:00:00', today)).toBe(-1);
  });
});
