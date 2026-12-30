import { LocateFixed, MapPin, Trophy, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { navigate, useTempUnit } from '../hooks';
import { fetchForecast } from '../lib/api';
import { EXAMPLE_COMPARE, rankDestinations, type Ranked } from '../lib/compare';
import { eachDay, formatDay, formatRange, nextWeekend } from '../lib/dates';
import { formatDistance } from '../lib/geo';
import { placeLabel } from '../lib/labels';
import { defaultPacking } from '../lib/packing';
import { newId } from '../lib/storage';
import { describeWeather, formatTemp } from '../lib/weather';
import type { DailyWeather, Place, Trip } from '../types';
import { ICON_STROKE, WeatherIcon } from './icons';
import { PlaceSearch } from './PlaceSearch';

const MAX_PLACES = 5;
const STORE_KEY = 'wtp:compare:v1';

interface Saved {
  from: Place | null;
  places: Place[];
}

/** Saved data is hand-editable and may come from an older version, so check each place's shape. */
function isPlace(v: unknown): v is Place {
  if (typeof v !== 'object' || v === null) return false;
  const p = v as Record<string, unknown>;
  return typeof p.name === 'string' && Number.isFinite(p.lat) && Number.isFinite(p.lon);
}

function loadSaved(): Saved {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const s: unknown = JSON.parse(raw);
      if (typeof s === 'object' && s !== null && Array.isArray((s as Saved).places)) {
        const { from, places } = s as { from?: unknown; places: unknown[] };
        return { from: isPlace(from) ? from : null, places: places.filter(isPlace).slice(0, MAX_PLACES) };
      }
    }
  } catch {
    // ignore corrupt saved comparisons
  }
  return { from: null, places: [] };
}

type Results = { status: 'idle' } | { status: 'loading' } | { status: 'error' } | { status: 'ready'; ranked: Ranked[] };

/** "Where should I go this weekend?" — rank a few candidate cities by forecast and drive time. */
export function ComparePage({ onCreate }: { onCreate: (trip: Trip) => void }) {
  const weekend = nextWeekend();
  const days = eachDay(weekend.start, weekend.end);
  const [unit] = useTempUnit();
  const [{ from, places }, setSaved] = useState<Saved>(loadSaved);
  const [adding, setAdding] = useState<Place | null>(null);
  const [addKey, setAddKey] = useState(0);
  const [fromKey, setFromKey] = useState(0);
  const [locating, setLocating] = useState<'idle' | 'busy' | 'denied'>('idle');
  // Why the last pick wasn't added (already on the list). Cleared by the next change to the list.
  const [addNote, setAddNote] = useState('');
  const [results, setResults] = useState<Results>({ status: 'idle' });
  // Bumped by "Try again" to re-run the forecast fetches.
  const [attempt, setAttempt] = useState(0);

  // What's already in storage, so opening the page doesn't write back the list it just read.
  const savedJson = useRef<string | null>(null);
  useEffect(() => {
    const json = JSON.stringify({ from, places });
    if (savedJson.current === null) {
      savedJson.current = json;
      return;
    }
    if (json === savedJson.current) return;
    try {
      localStorage.setItem(STORE_KEY, json);
      savedJson.current = json;
    } catch {
      // Storage full or blocked: the comparison still works for this visit.
    }
  }, [from, places]);

  // Re-rank whenever the list or starting point changes. Forecasts are fetched per city in parallel
  // (and cached by the service worker), then scored by the pure ranking function.
  const placesKey = JSON.stringify(places.map((p) => [p.lat, p.lon]));
  useEffect(() => {
    if (places.length === 0) return;
    const ctrl = new AbortController();
    setResults({ status: 'loading' });
    Promise.allSettled(places.map((p) => fetchForecast(p.lat, p.lon, ctrl.signal)))
      .then((settled) => {
        if (ctrl.signal.aborted) return;
        const candidates = places.map((place, i) => {
          const r = settled[i];
          const forecastDays: DailyWeather[] =
            r.status === 'fulfilled' ? r.value.days.filter((d) => days.includes(d.date)) : [];
          return { place, days: forecastDays };
        });
        if (candidates.every((c) => c.days.length === 0)) setResults({ status: 'error' });
        else setResults({ status: 'ready', ranked: rankDestinations(candidates, from) });
      })
      .catch(() => !ctrl.signal.aborted && setResults({ status: 'error' }));
    return () => ctrl.abort();
    // `days` is derived from today's date; placesKey captures the list contents.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placesKey, from, attempt]);

  const update = (next: Partial<Saved>) => setSaved((s) => ({ ...s, ...next }));

  const addPlace = (p: Place | null) => {
    setAdding(p);
    if (!p) return;
    const duplicate = places.find((x) => Math.abs(x.lat - p.lat) < 0.01 && Math.abs(x.lon - p.lon) < 0.01);
    if (duplicate) {
      setAddNote(`${duplicate.name} is already on the list.`);
    } else if (places.length < MAX_PLACES) {
      update({ places: [...places, p] });
      setAddNote('');
    }
    setAdding(null);
    setAddKey((k) => k + 1); // reset the search box
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) return setLocating('denied');
    setLocating('busy');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        update({ from: { name: 'My location', lat: pos.coords.latitude, lon: pos.coords.longitude } });
        setFromKey((k) => k + 1);
        setLocating('idle');
      },
      () => setLocating('denied'),
      { timeout: 10_000, maximumAge: 10 * 60_000 },
    );
  };

  const planTrip = (place: Place) => {
    const trip: Trip = {
      id: newId(),
      name: `Weekend in ${place.name}`,
      destination: place,
      startDate: weekend.start,
      endDate: weekend.end,
      travelers: 2,
      activities: [],
      packing: defaultPacking(days.length),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    onCreate(trip);
    navigate(`/trip/${trip.id}`);
  };

  return (
    <main className="compare">
      <header className="compare-head">
        <p className="kicker">{formatRange(weekend.start, weekend.end)}</p>
        <h1>Where should I go this weekend?</h1>
        <p className="lede">
          Add a few places you're considering. They're ranked by this weekend's forecast and, if you set a starting
          point, how long the drive is.
        </p>
      </header>

      <section className="card compare-form">
        <div className="field">
          <label htmlFor="compare-from">Starting from (optional)</label>
          <div className="row tight">
            <PlaceSearch key={`from-${fromKey}`} id="compare-from" value={from} onChange={(p) => update({ from: p })} />
            <button type="button" className="btn ghost small" onClick={useMyLocation} disabled={locating === 'busy'}>
              <LocateFixed size={15} strokeWidth={ICON_STROKE} aria-hidden />
              {locating === 'busy' ? 'Locating…' : 'Use my location'}
            </button>
          </div>
          {locating === 'denied' && (
            <p className="field-error" role="alert">
              Couldn't get your location — type a city instead.
            </p>
          )}
        </div>

        <div className="field">
          <label htmlFor="compare-add">
            Places to compare{' '}
            <span className="muted">
              ({places.length}/{MAX_PLACES})
            </span>
          </label>
          {places.length < MAX_PLACES ? (
            <PlaceSearch key={`add-${addKey}`} id="compare-add" value={adding} onChange={addPlace} />
          ) : (
            <p className="muted small field-note">
              That's the most you can compare at once. Remove a place to add another.
            </p>
          )}
          <p className="muted small field-note" role="status">
            {addNote}
          </p>
          {places.length > 0 && (
            <ul className="chips compare-chips">
              {places.map((p) => (
                <li key={`${p.lat},${p.lon}`} className="chip">
                  <MapPin size={13} strokeWidth={ICON_STROKE} aria-hidden />
                  {p.name}
                  <button
                    className="chip-x"
                    aria-label={`Remove ${p.name}`}
                    onClick={() => {
                      update({ places: places.filter((x) => x !== p) });
                      setAddNote('');
                    }}
                  >
                    <X size={13} strokeWidth={ICON_STROKE} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {places.length === 0 && (
          <button
            className="link-btn try-example"
            onClick={() =>
              (() => {
                update({ from: EXAMPLE_COMPARE.from, places: EXAMPLE_COMPARE.places });
                setFromKey((k) => k + 1);
              })()
            }
          >
            Try an example: a weekend road trip from Atlanta
          </button>
        )}
      </section>

      <section className="compare-results">
        {/* One short announcement instead of a live region over every ranked card. */}
        <p className="sr-only" role="status">
          {places.length === 0
            ? ''
            : results.status === 'error'
              ? "Couldn't load forecasts."
              : results.status === 'ready' && results.ranked[0]
                ? `Ranked ${results.ranked.length} ${results.ranked.length === 1 ? 'place' : 'places'}. Best bet: ${results.ranked[0].place.name}.`
                : ''}
        </p>
        {results.status === 'loading' && places.length > 0 && (
          <ol className="ranked">
            {places.map((p) => (
              <li key={`${p.lat},${p.lon}`} className="skeleton ranked-skeleton" />
            ))}
          </ol>
        )}
        {results.status === 'error' && places.length > 0 && (
          <div className="empty">
            <p className="muted">Couldn't load forecasts right now.</p>
            <button className="btn ghost small" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
          </div>
        )}
        {results.status === 'ready' && places.length > 0 && (
          <ol className="ranked">
            {results.ranked.map((r, i) => (
              <li key={`${r.place.lat},${r.place.lon}`} className={`card ranked-card${i === 0 ? ' winner' : ''}`}>
                <div className="rank">
                  <span className="sr-only">Rank {i + 1}</span>
                  {i === 0 ? <Trophy size={22} strokeWidth={2} aria-hidden /> : <span aria-hidden>{i + 1}</span>}
                </div>
                <div className="ranked-body">
                  <h2>{r.place.name}</h2>
                  <p className="muted small">{placeLabel(r.place).split(', ').slice(1).join(', ')}</p>
                  <p className="ranked-reason">{r.reason}</p>
                  <ul className="mini-forecast">
                    {r.days.map((d) => (
                      <li key={d.date} title={describeWeather(d.code).label}>
                        <span className="muted small">{formatDay(d.date).weekday.slice(0, 3)}</span>
                        <WeatherIcon kind={describeWeather(d.code).kind} size={20} />
                        <span className="small num">
                          {formatTemp(d.maxC, unit)} <span className="muted">{formatTemp(d.minC, unit)}</span>
                        </span>
                      </li>
                    ))}
                    {r.days.length === 0 && <li className="muted small">No forecast</li>}
                  </ul>
                </div>
                <div className="ranked-side">
                  <p className="score num">
                    <span className="sr-only">Score </span>
                    {r.score}
                    <span className="muted small">/100</span>
                  </p>
                  {r.drive && <p className="muted small num">{formatDistance(r.drive.km)} away</p>}
                  <button
                    className={i === 0 ? 'btn primary small' : 'btn ghost small'}
                    onClick={() => planTrip(r.place)}
                  >
                    Plan this trip
                  </button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}
