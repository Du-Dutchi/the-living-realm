import { SEASONS, TIME, type Season } from '../config/balance';

export interface CalendarDate {
  /** 1-based year. */
  year: number;
  season: Season;
  /** 0 = Spring … 3 = Winter. */
  seasonIndex: number;
  /** 1-based day within the season. */
  day: number;
  /** 0..1 progress through the current day. */
  dayProgress: number;
  /** Whole days elapsed since the founding. */
  totalDays: number;
}

export const DAYS_PER_YEAR = TIME.DAYS_PER_SEASON * SEASONS.length;

export function tickToCalendar(tick: number): CalendarDate {
  const safeTick = Math.max(0, Math.floor(tick));
  const totalDays = Math.floor(safeTick / TIME.TICKS_PER_DAY);
  const dayOfYear = totalDays % DAYS_PER_YEAR;
  const seasonIndex = Math.floor(dayOfYear / TIME.DAYS_PER_SEASON);
  return {
    year: Math.floor(totalDays / DAYS_PER_YEAR) + 1,
    season: SEASONS[seasonIndex] ?? 'Spring',
    seasonIndex,
    day: (dayOfYear % TIME.DAYS_PER_SEASON) + 1,
    dayProgress: (safeTick % TIME.TICKS_PER_DAY) / TIME.TICKS_PER_DAY,
    totalDays,
  };
}

export function formatCalendar(date: CalendarDate): string {
  return `Year ${date.year} · ${date.season} · Day ${date.day}`;
}
