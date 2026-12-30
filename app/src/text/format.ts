import {
  DAY_SECONDS,
  clockTime,
  daysBetween,
  plusDays,
  weekdayOf,
} from '../core/clock';
import type { Language, Messages } from './messages';

function decimal(value: number, language: Language): string {
  const text = value.toFixed(1);
  return language === 'pt' ? text.replace('.', ',') : text;
}

export function formatDistance(meters: number, language: Language): string {
  const tens = Math.max(10, Math.round(meters / 10) * 10);
  return tens < 1000 ? `${tens} m` : `${decimal(meters / 1000, language)} km`;
}

export function formatSize(bytes: number, language: Language): string {
  const size = Math.max(0.1, bytes / 1024 / 1024);
  return `${decimal(size, language)} MB`;
}

export function wholeMinutes(seconds: number): number {
  return Math.max(1, Math.round(seconds / 60));
}

export function formatDuration(seconds: number, messages: Messages): string {
  const minutes = wholeMinutes(seconds);
  return minutes < 60
    ? messages.minutes(minutes)
    : messages.hours(Math.floor(minutes / 60), minutes % 60);
}

/** Such as 24/12, or 12/24 in English. */
export function formatDate(day: string, language: Language): string {
  const [year, month, date] = day.split('-');
  return language === 'pt'
    ? `${date}/${month}/${year}`
    : `${month}/${date}/${year}`;
}

export function formatDay(
  day: string,
  today: string,
  messages: Messages,
): string {
  const away = daysBetween(today, day);
  if (away === 0) return messages.today;
  if (away === 1) return messages.tomorrow;
  if (away === -1) return messages.yesterday;
  return `${messages.weekdays[weekdayOf(day)]} ${Number(day.slice(8))}`;
}

/** Day of a second counted from another day. */
export function dayOf(second: number, day: string): string {
  return plusDays(day, Math.floor(second / DAY_SECONDS));
}

/** A person who trusts an approximate time to the minute can miss the bus. */
export const marked = (time: string, isEstimated: boolean) =>
  isEstimated ? `~${time}` : time;

export const spoken = (
  time: string,
  isEstimated: boolean,
  messages: Messages,
) => (isEstimated ? messages.aboutTime(time) : time);

/** Names the day only when it is not the one that the person already sees. */
export function formatTime(
  second: number,
  day: string,
  today: string,
  messages: Messages,
  seen = today,
): string {
  const actual = dayOf(second, day);
  const time = clockTime(second);
  return actual === seen
    ? time
    : `${time} ${formatDay(actual, today, messages)}`;
}
