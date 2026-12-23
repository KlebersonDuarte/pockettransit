import type { Moment } from './answers';

const DAY_MILLIS = 86_400_000;
export const DAY_SECONDS = 86_400;

/** Date and time in the city, wherever the phone is. */
export function cityMoment(timeZone: string, now: Date): Moment {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(now);
  const part = (type: string) =>
    parts.find(other => other.type === type)?.value ?? '0';
  return {
    day: `${part('year')}-${part('month')}-${part('day')}`,
    second:
      (Number(part('hour')) % 24) * 3600 +
      Number(part('minute')) * 60 +
      Number(part('second')),
  };
}

function millisOf(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

export function plusDays(day: string, count: number): string {
  return new Date(millisOf(day) + count * DAY_MILLIS)
    .toISOString()
    .slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((millisOf(to) - millisOf(from)) / DAY_MILLIS);
}

/** 0 is Sunday. */
export function weekdayOf(day: string): number {
  return new Date(millisOf(day)).getUTCDay();
}

/** Seconds from one moment to another. */
export function secondsBetween(from: Moment, to: Moment): number {
  return daysBetween(from.day, to.day) * DAY_SECONDS + to.second - from.second;
}

/** Hours and minutes of a second that can belong to another day. */
export function clockTime(second: number): string {
  const inDay = ((second % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(inDay / 3600))}:${pad(Math.floor(inDay / 60) % 60)}`;
}
