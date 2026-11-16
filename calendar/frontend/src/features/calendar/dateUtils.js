/**
 * Date helpers that work ONLY with "YYYY-MM-DD" strings.
 *
 * Why strings? JavaScript's Date silently converts between the browser's timezone and UTC,
 * which makes events jump to the neighbouring day. The server already tells us which
 * calendar day (in Asia/Dhaka) each event belongs to, so we never convert zones here.
 * Internally we use Date.UTC purely as a calendar calculator (UTC has no daylight saving).
 */
export const CALENDAR_TIME_ZONE = "Asia/Dhaka";
export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const pad = (n) => String(n).padStart(2, "0");

export function parseDay(str) {
  const [y, m, d] = str.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatDay(date) {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Today's date in the calendar's time zone (not the browser's). */
export function todayInCalendarZone(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: CALENDAR_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export const addDays = (str, n) => {
  const d = parseDay(str);
  d.setUTCDate(d.getUTCDate() + n);
  return formatDay(d);
};

export const startOfMonth = (str) => `${str.slice(0, 7)}-01`;

export const endOfMonth = (str) => {
  const d = parseDay(startOfMonth(str));
  return formatDay(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
};

export const addMonths = (str, n) => {
  const d = parseDay(startOfMonth(str));
  return formatDay(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)));
};

export const startOfWeek = (str) => addDays(str, -parseDay(str).getUTCDay()); // weeks start on Sunday
export const endOfWeek = (str) => addDays(startOfWeek(str), 6);

export function eachDay(start, end) {
  const days = [];
  for (let d = start; d <= end && days.length < 400; d = addDays(d, 1)) days.push(d);
  return days;
}

/** The date range the API must be asked for, for the current view. */
export function rangeFor(view, anchor) {
  return view === "week"
    ? { start: startOfWeek(anchor), end: endOfWeek(anchor) }
    : { start: startOfMonth(anchor), end: endOfMonth(anchor) };
}

export const shiftAnchor = (view, anchor, direction) =>
  view === "week" ? addDays(anchor, 7 * direction) : addMonths(anchor, direction);

/**
 * Month grid as weeks of 7 cells. Days outside the month are `null` (blank cells, as in the design).
 */
export function buildMonthWeeks(anchor) {
  const first = startOfMonth(anchor);
  const last = endOfMonth(anchor);
  const cells = [
    ...Array(parseDay(first).getUTCDay()).fill(null),
    ...eachDay(first, last),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** Map of "YYYY-MM-DD" -> events on that day. Multi-day events appear on every day they cover. */
export function groupEventsByDay(events) {
  const map = {};
  for (const event of events) {
    if (!event.start_date) continue; // undated events never go on the grid
    const last = event.end_date && event.end_date >= event.start_date ? event.end_date : event.start_date;
    for (const day of eachDay(event.start_date, last)) (map[day] ||= []).push(event);
  }
  return map;
}

const utcFormat = (options) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options });

export const monthLabel = (anchor) => utcFormat({ month: "long", year: "numeric" }).format(parseDay(anchor));
export const monthShort = (day) => utcFormat({ month: "short" }).format(parseDay(day)).toUpperCase();
export const dayOfMonth = (day) => String(parseDay(day).getUTCDate());
export const longDay = (day) => utcFormat({ weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(parseDay(day));

export function weekLabel(anchor) {
  const s = startOfWeek(anchor);
  const e = endOfWeek(anchor);
  const fmt = (d, withYear) => utcFormat({ month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}) }).format(parseDay(d));
  return `${fmt(s, false)} – ${fmt(e, true)}`;
}

/** "15:00" -> "3:00 PM" (pure string maths, no Date objects). */
export function formatClock(hhmm) {
  if (!hhmm) return "";
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "AM" : "PM"}`;
}

/** Human-readable "when" for an event, e.g. "Sat, 17 Oct · 3:00 PM – 5:00 PM" or "30 Oct – 3 Nov · All day". */
export function describeWhen(event) {
  if (!event.start_date) return "Date not set yet";
  const short = (d) => {
    const date = parseDay(d);
    return `${WEEKDAYS[date.getUTCDay()]}, ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`; // e.g. "Sat, 17 Oct"
  };
  const sameDay = !event.end_date || event.end_date === event.start_date;
  if (event.all_day) {
    return sameDay ? `${short(event.start_date)} · All day` : `${short(event.start_date)} – ${short(event.end_date)} · All day`;
  }
  const start = formatClock(event.start_time);
  const end = event.end_time ? formatClock(event.end_time) : "";
  if (sameDay) return `${short(event.start_date)} · ${start}${end ? ` – ${end}` : ""}`;
  return `${short(event.start_date)} ${start} – ${short(event.end_date)} ${end}`.trim();
}

/** Format a real instant (e.g. when an email was received) in the calendar zone, not the browser's. */
export function formatInstant(iso) {
  if (!iso) return "Unknown";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: CALENDAR_TIME_ZONE, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  }).format(new Date(iso));
}
