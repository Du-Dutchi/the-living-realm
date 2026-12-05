import { describe, expect, it } from 'vitest';
import { TIME } from '../config/balance';
import { DAYS_PER_YEAR, formatCalendar, tickToCalendar } from './calendar';

describe('calendar', () => {
  it('starts on Year 1, Spring, Day 1', () => {
    expect(formatCalendar(tickToCalendar(0))).toBe('Year 1 · Spring · Day 1');
  });

  it('rolls over days, seasons and years', () => {
    const day = TIME.TICKS_PER_DAY;
    expect(tickToCalendar(day).day).toBe(2);
    expect(tickToCalendar(day * TIME.DAYS_PER_SEASON).season).toBe('Summer');
    expect(tickToCalendar(day * TIME.DAYS_PER_SEASON * 3).season).toBe('Winter');
    const nextYear = tickToCalendar(day * DAYS_PER_YEAR);
    expect(nextYear.year).toBe(2);
    expect(nextYear.season).toBe('Spring');
  });

  it('reports progress through the day', () => {
    expect(tickToCalendar(TIME.TICKS_PER_DAY / 2).dayProgress).toBeCloseTo(0.5);
  });

  it('advances one day every 40 seconds at normal speed', () => {
    const day = 40 * TIME.TICKS_PER_SECOND;
    expect(tickToCalendar(day - 1).day).toBe(1);
    expect(tickToCalendar(day)).toMatchObject({ day: 2, dayProgress: 0 });
    expect(tickToCalendar(day * 10 - 1).season).toBe('Spring');
    expect(tickToCalendar(day * 10)).toMatchObject({ season: 'Summer', day: 1 });
  });
});
