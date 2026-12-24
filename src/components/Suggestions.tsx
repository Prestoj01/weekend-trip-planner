import { useEffect, useId, useRef, useState } from 'react';
import { loadSuggestions } from '../lib/api';
import { sampleSuggestions } from '../lib/sample';
import { formatDay } from '../lib/dates';
import { formatDistance } from '../lib/geo';
import { Check, Plus, Star } from 'lucide-react';
import type { Place, Suggestion } from '../types';
import { CategoryIcon, ICON_STROKE } from './icons';
import { HoursLine } from './Hours';

type Category = 'sight' | 'outdoors' | 'food';
const TABS: { id: Category; label: string }[] = [
  { id: 'sight', label: 'Sights' },
  { id: 'outdoors', label: 'Outdoors' },
  { id: 'food', label: 'Food & drink' },
];

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; items: Suggestion[] };

interface Props {
  destination: Place;
  days: string[];
  addedTitles: Set<string>;
  targetDay: string;
  onTargetDayChange: (d: string) => void;
  onAdd: (s: Suggestion) => void;
  onLoaded: (items: Suggestion[]) => void;
  onFocus: (s: Suggestion) => void;
}

/** "Things to do nearby", powered by OpenStreetMap data via the Overpass API. */
export function Suggestions({
  destination,
  days,
  addedTitles,
  targetDay,
  onTargetDayChange,
  onAdd,
  onLoaded,
  onFocus,
}: Props) {
  const [tab, setTab] = useState<Category>('sight');
  const [cache, setCache] = useState<Partial<Record<Category, Load>>>({});
  const [attempt, setAttempt] = useState(0);
  const current = cache[tab];
  const baseId = useId();
  const tabRefs = useRef<Partial<Record<Category, HTMLButtonElement | null>>>({});

  // ARIA tabs pattern: arrow keys (and Home/End) move between tabs, and only the active tab is a tab stop.
  const onTabKeyDown = (e: React.KeyboardEvent) => {
    const i = TABS.findIndex((t) => t.id === tab);
    const next =
      e.key === 'ArrowRight'
        ? (i + 1) % TABS.length
        : e.key === 'ArrowLeft'
          ? (i - 1 + TABS.length) % TABS.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? TABS.length - 1
              : -1;
    if (next === -1) return;
    e.preventDefault();
    setTab(TABS[next].id);
    tabRefs.current[TABS[next].id]?.focus();
  };

  useEffect(() => {
    if (current?.status === 'ready' || current?.status === 'error') return;
    const ctrl = new AbortController();
    setCache((c) => ({ ...c, [tab]: { status: 'loading' } }));
    loadSuggestions(tab, destination, { signal: ctrl.signal, fallback: sampleSuggestions(tab, destination) })
      .then((items) => setCache((c) => ({ ...c, [tab]: { status: 'ready', items } })))
      .catch(() => !ctrl.signal.aborted && setCache((c) => ({ ...c, [tab]: { status: 'error' } })));
    return () => ctrl.abort();
    // `current` intentionally excluded: we only (re)fetch on tab change or explicit retry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, destination, attempt]);

  useEffect(() => {
    onLoaded(current?.status === 'ready' ? current.items : []);
  }, [current, onLoaded]);

  return (
    <section className="card suggestions">
      <header className="section-head">
        <h2>Things to do near {destination.name}</h2>
        <label className="inline-select">
          Add to
          <select value={targetDay} onChange={(e) => onTargetDayChange(e.target.value)}>
            {days.map((d) => (
              <option key={d} value={d}>
                {formatDay(d).weekday}
              </option>
            ))}
          </select>
        </label>
      </header>
      <div className="tabs" role="tablist" aria-label="Kinds of places">
        {TABS.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[t.id] = el;
            }}
            id={`${baseId}-tab-${t.id}`}
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`${baseId}-panel`}
            tabIndex={tab === t.id ? 0 : -1}
            className={tab === t.id ? 'tab active' : 'tab'}
            onClick={() => setTab(t.id)}
            onKeyDown={onTabKeyDown}
          >
            <CategoryIcon category={t.id} size={15} />
            {t.label}
          </button>
        ))}
      </div>

      <div
        id={`${baseId}-panel`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${tab}`}
        className="suggestion-panel"
      >
        {/* One short announcement instead of a live region over the whole list. */}
        <p className="sr-only" role="status">
          {current?.status === 'error'
            ? "Couldn't load nearby places."
            : current?.status === 'ready'
              ? current.items.length > 0
                ? `${current.items.length} ${current.items.length === 1 ? 'place' : 'places'} nearby.`
                : 'Nothing found nearby.'
              : ''}
        </p>
        {(!current || current.status === 'loading') && (
          <ul className="suggestion-list">
            {Array.from({ length: 5 }, (_, i) => (
              <li key={i} className="skeleton" />
            ))}
          </ul>
        )}
        {current?.status === 'error' && (
          <div className="empty">
            <p>OpenStreetMap is busy right now.</p>
            <button
              className="btn ghost small"
              onClick={() => {
                setCache((c) => ({ ...c, [tab]: undefined }));
                setAttempt((n) => n + 1);
              }}
            >
              Try again
            </button>
          </div>
        )}
        {current?.status === 'ready' && current.items.length === 0 && <p className="empty">Nothing found nearby.</p>}
        {current?.status === 'ready' && current.items.length > 0 && (
          <ul className="suggestion-list">
            {current.items.map((s) => {
              const added = addedTitles.has(s.name.toLowerCase());
              return (
                <li key={s.id}>
                  <button className="suggestion-name" onClick={() => onFocus(s)} title="Show on map">
                    <strong>
                      {s.name}
                      {s.notable && (
                        <Star size={13} strokeWidth={ICON_STROKE} className="star" aria-label="Notable place" />
                      )}
                    </strong>
                    <span className="muted">
                      {s.kind} · {formatDistance(s.distanceKm)}
                    </span>
                    <HoursLine hours={s.hours} date={targetDay} />
                  </button>
                  <button
                    className={added ? 'btn ghost small added' : 'btn ghost small'}
                    disabled={added}
                    onClick={() => onAdd(s)}
                    aria-label={added ? `${s.name} added` : `Add ${s.name}`}
                  >
                    {added ? (
                      <Check size={15} strokeWidth={ICON_STROKE} aria-hidden />
                    ) : (
                      <Plus size={15} strokeWidth={ICON_STROKE} aria-hidden />
                    )}
                    {added ? 'Added' : 'Add'}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="credit">Places from © OpenStreetMap contributors</p>
    </section>
  );
}
