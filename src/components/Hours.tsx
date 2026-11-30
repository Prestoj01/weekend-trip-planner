import { AlertTriangle, Clock } from 'lucide-react';
import { formatDay, formatTime } from '../lib/dates';
import { describeHours, nextOpening, openStatus } from '../lib/hours';
import { ICON_STROKE } from './icons';

/** "Open 9 AM–5 PM" / "Closed Sundays" for a place on a given day; nothing if hours are unknown. */
export function HoursLine({ hours, date }: { hours?: string; date: string }) {
  const text = describeHours(hours, date);
  if (!text) return null;
  const closed = openStatus(hours, date) === 'closed';
  return (
    <span className={`hours-line${closed ? ' closed' : ''}`}>
      <Clock size={12} strokeWidth={ICON_STROKE} aria-hidden />
      {text}
      {!closed && ` ${formatDay(date).weekday.slice(0, 3)}`}
    </span>
  );
}

/** Warning on an itinerary stop when the place is known to be closed at the planned time or day. */
export function ClosedWarning({ hours, date, time }: { hours?: string; date: string; time?: string }) {
  if (openStatus(hours, date, time) !== 'closed') return null;
  const opens = time ? nextOpening(hours, date, time) : null;
  const text = !time
    ? describeHours(hours, date)
    : opens
      ? `Closed at ${formatTime(time)} — opens ${opens}`
      : `Closed at ${formatTime(time)} (${describeHours(hours, date)?.replace(/^Open /, 'open ')})`;
  return (
    <p className="closed-warning" role="note">
      <AlertTriangle size={14} strokeWidth={ICON_STROKE} aria-hidden />
      {text}
    </p>
  );
}
