/**
 * A small parser for the common subset of OpenStreetMap `opening_hours`
 * (https://wiki.openstreetmap.org/wiki/Key:opening_hours), e.g.
 *   "Mo-Fr 09:00-17:00; Sa 10:00-14:00; Su off"
 *   "Tu-Su 11:30-14:30,17:00-22:00"   "24/7"   "Fr,Sa 18:00-02:00"
 *
 * Anything it doesn't understand (months, holidays-only rules, sunrise, week numbers, comments…)
 * makes the whole value "unknown" (null), so the app never shows a confident but wrong warning.
 */

/** Minutes-of-day intervals per weekday, Sunday = 0 (like Date#getDay). */
export type Schedule = [number, number][][];

const DAY_CODES = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const emptyWeek = (): Schedule => Array.from({ length: 7 }, () => []);

function parseDays(sel: string): number[] | null {
  const days = new Set<number>();
  for (const part of sel.split(',')) {
    const p = part.trim();
    if (p === 'PH' || p === 'SH') continue; // holidays: ignore for weekly planning
    const range = p.match(/^(Mo|Tu|We|Th|Fr|Sa|Su)(?:-(Mo|Tu|We|Th|Fr|Sa|Su))?$/);
    if (!range) return null;
    const from = DAY_CODES.indexOf(range[1]);
    const to = range[2] ? DAY_CODES.indexOf(range[2]) : from;
    for (let d = from; ; d = (d + 1) % 7) {
      days.add(d);
      if (d === to) break;
    }
  }
  return [...days];
}

const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

function parseTimes(sel: string): [number, number][] | null {
  const out: [number, number][] = [];
  for (const part of sel.split(',')) {
    const p = part.trim();
    const open = p.match(/^(\d{1,2}:\d{2})\+$/); // "18:00+" = open-ended
    if (open) {
      out.push([toMin(open[1]), 24 * 60]);
      continue;
    }
    const m = p.match(/^(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/);
    if (!m) return null;
    out.push([toMin(m[1]), toMin(m[2])]);
  }
  return out;
}

export function parseOpeningHours(value?: string): Schedule | null {
  const text = value?.trim();
  if (!text) return null;
  if (text === '24/7') return Array.from({ length: 7 }, () => [[0, 24 * 60]] as [number, number][]);

  const week = emptyWeek();
  let sawRule = false;
  for (const raw of text.split(/\s*(?:;|\|\|)\s*/)) {
    const rule = raw.trim();
    if (!rule) continue;
    const m = rule.match(/^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su|PH|SH)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?,?)+)?\s*(.*)$/);
    if (!m) return null;
    const daySel = m[1]?.replace(/,$/, '');
    const rest = m[2].trim();
    const days = daySel ? parseDays(daySel) : [0, 1, 2, 3, 4, 5, 6];
    if (!days) return null;
    if (days.length === 0) continue; // holiday-only rule

    if (/^(off|closed)$/i.test(rest)) {
      for (const d of days) week[d] = [];
      sawRule = true;
      continue;
    }
    if (rest === '24/7' || rest === '00:00-24:00') {
      for (const d of days) week[d] = [[0, 24 * 60]];
      sawRule = true;
      continue;
    }
    const times = parseTimes(rest);
    if (!times) return null;
    // A later rule replaces earlier ones for the same days (OSM semantics). Clear them all first
    // so one day's after-midnight spill-over isn't wiped when the next day is processed.
    for (const d of days) week[d] = [];
    for (const d of days) {
      for (const [start, end] of times) {
        if (end > start) week[d].push([start, end]);
        else {
          // Past midnight, e.g. 18:00-02:00: split across this day and the next.
          week[d].push([start, 24 * 60]);
          week[(d + 1) % 7].push([0, end]);
        }
      }
    }
    for (const d of week) d.sort((a, b) => a[0] - b[0]);
    sawRule = true;
  }
  return sawRule ? week : null;
}

/** ISO date (YYYY-MM-DD) to weekday, Sunday = 0, without timezone drift. */
export const weekdayOf = (isoDate: string) => {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
};

export type OpenStatus = 'open' | 'closed' | 'unknown';

/** Is the place open on `isoDate` at `time` ("HH:MM")? Without a time: open at all that day? */
export function openStatus(hours: string | undefined, isoDate: string, time?: string): OpenStatus {
  const week = parseOpeningHours(hours);
  if (!week) return 'unknown';
  const day = week[weekdayOf(isoDate)];
  if (!time) return day.length ? 'open' : 'closed';
  const t = toMin(time);
  return day.some(([s, e]) => t >= s && t < e) ? 'open' : 'closed';
}

const clock = (min: number) => {
  if (min >= 24 * 60) return 'midnight';
  const h = Math.floor(min / 60);
  const m = min % 60;
  const suffix = h < 12 ? 'AM' : 'PM';
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, '0')} ${suffix}` : `${h12} ${suffix}`;
};

/** Human summary for one date, e.g. "Open 9 AM–5 PM", "Closed Sundays", "Open 24 hours". */
export function describeHours(hours: string | undefined, isoDate: string): string | null {
  const week = parseOpeningHours(hours);
  if (!week) return null;
  const wd = weekdayOf(isoDate);
  const day = week[wd];
  if (day.length === 0) return `Closed ${DAY_NAMES[wd]}s`;
  if (day.length === 1 && day[0][0] === 0 && day[0][1] >= 24 * 60) return 'Open 24 hours';
  return `Open ${day.map(([s, e]) => `${clock(s)}–${clock(e)}`).join(', ')}`;
}

/** When does it next open on that day, after `time`? (For "opens at 11 AM" hints.) */
export function nextOpening(hours: string | undefined, isoDate: string, time: string): string | null {
  const week = parseOpeningHours(hours);
  if (!week) return null;
  const t = toMin(time);
  const later = week[weekdayOf(isoDate)].find(([s]) => s > t);
  return later ? clock(later[0]) : null;
}
