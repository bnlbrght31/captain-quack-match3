import { describe, expect, it } from 'vitest';
import { previousWeek, weekKey, weekProgress } from './week';

describe('group weeks', () => {
  it('uses ISO weeks in the group’s time zone', () => {
    expect(weekKey(new Date('2026-12-14T12:00:00Z'), 'America/New_York')).toBe('2026-W51'); // a Monday
    expect(weekKey(new Date('2026-12-20T23:00:00-05:00'), 'America/New_York')).toBe('2026-W51'); // Sunday night
    expect(weekKey(new Date('2026-12-21T05:30:00Z'), 'America/New_York')).toBe('2026-W52'); // Monday 00:30 there
    expect(weekKey(new Date('2026-12-21T03:00:00Z'), 'America/New_York')).toBe('2026-W51'); // still Sunday there
    expect(weekKey(new Date('2027-01-01T12:00:00Z'), 'UTC')).toBe('2026-W53');
    expect(weekKey(new Date('2026-12-14T12:00:00Z'), 'Not/AZone')).toBe('2026-W51');
  });

  it('steps back a week, across a year end', () => {
    expect(previousWeek('2026-W51')).toBe('2026-W50');
    expect(previousWeek('2027-W01')).toBe('2026-W53');
    expect(previousWeek('2026-W01')).toBe('2025-W52');
  });

  it('knows how far through the week it is', () => {
    expect(weekProgress(new Date('2026-12-14T00:30:00Z'), 'UTC')).toEqual({ weekday: 0, share: 0 });
    expect(weekProgress(new Date('2026-12-20T12:00:00Z'), 'UTC').weekday).toBe(6);
  });
});
