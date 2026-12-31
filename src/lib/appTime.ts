/**
 * EdgeIQ shows every time in Denver time, whatever the device is set to. Denver is on MST in
 * winter and MDT in summer, and this follows the switch.
 *
 * Import date helpers from here instead of "date-fns". Exception: calendar pickers, whose
 * dates belong to the device.
 */
import * as fns from "date-fns";
import type { Day, Interval } from "date-fns";

export * from "date-fns";

export const APP_TIME_ZONE = "America/Denver";

type DateInput = Date | string | number;
type WeekOptions = { weekStartsOn?: Day };

const parts = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIME_ZONE,
  hourCycle: "h23",
  year: "numeric", month: "numeric", day: "numeric",
  hour: "numeric", minute: "numeric", second: "numeric",
});

/** Denver's clock reading at an instant, as a UTC timestamp. */
function clockAt(instant: number): number {
  const p: Record<string, number> = {};
  for (const { type, value } of parts.formatToParts(instant)) p[type] = Number(value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

/** A date whose device-local fields read as Denver's clock. Only for the helpers below. */
function toWall(input: DateInput): Date {
  const instant = +new Date(input);
  if (Number.isNaN(instant)) return new Date(NaN);
  const c = new Date(clockAt(instant));
  return new Date(
    c.getUTCFullYear(), c.getUTCMonth(), c.getUTCDate(),
    c.getUTCHours(), c.getUTCMinutes(), c.getUTCSeconds(), ((instant % 1000) + 1000) % 1000,
  );
}

/** The instant when Denver's clock shows the fields of a toWall date. */
function fromWall(wall: Date): Date {
  const clock = Date.UTC(
    wall.getFullYear(), wall.getMonth(), wall.getDate(),
    wall.getHours(), wall.getMinutes(), wall.getSeconds(), 0,
  );
  let instant = clock;
  for (let i = 0; i < 2; i++) instant += clock - clockAt(instant);
  return new Date(instant + wall.getMilliseconds());
}

export const format = (date: DateInput, pattern: string, options?: Parameters<typeof fns.format>[2]) =>
  fns.format(toWall(date), pattern, options);

/** A date without a time ("2026-12-31") is that day in Denver. */
export const parseISO = (value: string): Date =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) ? fromWall(fns.parseISO(value)) : fns.parseISO(value);

export const startOfDay = (date: DateInput) => fromWall(fns.startOfDay(toWall(date)));
export const endOfDay = (date: DateInput) => fromWall(fns.endOfDay(toWall(date)));
export const startOfWeek = (date: DateInput, options?: WeekOptions) => fromWall(fns.startOfWeek(toWall(date), options));
export const endOfWeek = (date: DateInput, options?: WeekOptions) => fromWall(fns.endOfWeek(toWall(date), options));
export const addDays = (date: DateInput, amount: number) => fromWall(fns.addDays(toWall(date), amount));
export const subDays = (date: DateInput, amount: number) => addDays(date, -amount);
export const eachDayOfInterval = ({ start, end }: Interval) =>
  fns.eachDayOfInterval({ start: toWall(start), end: toWall(end) }).map(fromWall);

export const isSameDay = (a: DateInput, b: DateInput) => fns.isSameDay(toWall(a), toWall(b));
export const isToday = (date: DateInput) => isSameDay(date, Date.now());
export const isTomorrow = (date: DateInput) => isSameDay(date, addDays(Date.now(), 1));
export const isYesterday = (date: DateInput) => isSameDay(date, addDays(Date.now(), -1));
export const isThisWeek = (date: DateInput, options?: WeekOptions) =>
  fns.isSameWeek(toWall(date), toWall(Date.now()), options);

export const getHours = (date: DateInput) => toWall(date).getHours();
export const getDay = (date: DateInput) => toWall(date).getDay();

/** "7:15 PM MST" */
export const formatTimeWithZone = (date: DateInput) =>
  new Date(date).toLocaleTimeString("en-US", {
    timeZone: APP_TIME_ZONE, hour: "numeric", minute: "2-digit", timeZoneName: "short",
  });
