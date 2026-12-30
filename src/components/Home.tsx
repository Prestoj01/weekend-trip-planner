import { Fragment, useState } from 'react';
import { navigate } from '../hooks';
import { useTilt } from '../hooks/useTilt';
import { addDays, dateRangeError, daysUntil, eachDay, formatRange, MAX_TRIP_DAYS, nextWeekend } from '../lib/dates';
import { defaultPacking } from '../lib/packing';
import { sampleTrip } from '../lib/sample';
import { newId } from '../lib/storage';
import { MapPin, X } from 'lucide-react';
import type { Place, Trip } from '../types';
import { ICON_STROKE } from './icons';
import { HeroScene } from './HeroScene';
import { Itinerary } from './Itinerary';
import { PlaceSearch } from './PlaceSearch';
import { TravelersInput } from './TravelersInput';

interface Props {
  trips: Trip[];
  onCreate: (trip: Trip) => void;
  onDelete: (id: string) => void;
}

export function Home({ trips, onCreate, onDelete }: Props) {
  const weekend = nextWeekend();
  const [place, setPlace] = useState<Place | null>(null);
  // Text typed in "Where to?"; a place only counts once it's picked from the suggestions.
  const [typed, setTyped] = useState('');
  const needsPick = !place && typed.trim().length >= 2;
  const [name, setName] = useState('');
  const [start, setStart] = useState(weekend.start);
  const [end, setEnd] = useState(weekend.end);
  const [travelers, setTravelers] = useState(2);
  const [preview] = useState(sampleTrip);
  const previewRef = useTilt<HTMLElement>(5);

  const dateError = dateRangeError(start, end);

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    if (!place || dateError) return;
    const trip: Trip = {
      id: newId(),
      name: name.trim() || `Weekend in ${place.name}`,
      destination: place,
      startDate: start,
      endDate: end,
      travelers,
      activities: [],
      packing: defaultPacking(eachDay(start, end).length),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    onCreate(trip);
    navigate(`/trip/${trip.id}`);
  };

  const openSample = () => {
    const trip = sampleTrip();
    onCreate(trip);
    navigate(`/trip/${trip.id}`);
  };

  const sorted = [...trips].sort((a, b) => a.startDate.localeCompare(b.startDate));

  return (
    <main className="home">
      <section className="hero">
        <HeroScene>
          <p className="kicker">Admit one · Fri → Sun</p>
          <h1>
            <span className="sr-only">Your next weekend, planned on one ticket</span>
            <span aria-hidden>
              {['Your', 'next', 'weekend,'].map((w, i) => (
                <Fragment key={w}>
                  <span className="word" style={{ animationDelay: `${0.15 + i * 0.09}s` }}>
                    {w}
                  </span>{' '}
                </Fragment>
              ))}
              <br />
              {['planned', 'on', 'one', 'ticket'].map((w, i) => (
                <Fragment key={w}>
                  <span className="word pop" style={{ animationDelay: `${0.45 + i * 0.09}s` }}>
                    {w}
                  </span>{' '}
                </Fragment>
              ))}
            </span>
          </h1>
        </HeroScene>
        <p className="lede">
          The forecast, things to do nearby, and a day-by-day plan on a map — plus a packing list and budget. Share it
          with one link. Free, no sign-up.
        </p>
      </section>

      <div className="home-grid">
        <form className="card new-trip" onSubmit={create}>
          <h2 className="num">
            {/* A cleared Leave date is '' and would format as "Invalid Date". */}
            {start ? `Plan a trip for ${formatRange(start, end > start ? end : start)}` : 'Plan a trip'}
          </h2>
          <div className="field">
            <label htmlFor="destination">Where to?</label>
            <PlaceSearch id="destination" value={place} onChange={setPlace} onQueryChange={setTyped} />
          </div>
          <div className="row">
            <div className="field">
              <label htmlFor="start">Leave</label>
              <input
                id="start"
                type="date"
                value={start}
                onChange={(e) => {
                  const v = e.target.value;
                  setStart(v);
                  if (v && (end < v || eachDay(v, end).length > MAX_TRIP_DAYS)) setEnd(addDays(v, 2));
                }}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="end">Return</label>
              <input
                id="end"
                type="date"
                min={start}
                max={start ? addDays(start, MAX_TRIP_DAYS - 1) : undefined}
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                required
              />
            </div>
            <div className="field narrow">
              <label htmlFor="travelers">Travelers</label>
              <TravelersInput id="travelers" value={travelers} onChange={setTravelers} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="trip-name">
              Trip name <span className="muted">(optional)</span>
            </label>
            <input
              id="trip-name"
              type="text"
              maxLength={60}
              placeholder={place ? `Weekend in ${place.name}` : 'e.g. Anniversary trip'}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          {dateError && (
            <p className="field-error" role="alert">
              {dateError}
            </p>
          )}
          <p id="destination-hint" className="muted small field-note" role="status">
            {needsPick ? 'Pick a place from the suggestions to start planning.' : ''}
          </p>
          <div className="actions">
            <button
              type="submit"
              className="btn primary large"
              disabled={!place || !!dateError}
              aria-describedby={needsPick ? 'destination-hint' : undefined}
            >
              Start planning
            </button>
            <button type="button" className="link-btn" onClick={openSample}>
              or explore a sample trip
            </button>
          </div>
          <p className="compare-cta">
            Not sure where to go? <a href="#/compare">Compare destinations by this weekend's weather</a>
          </p>
        </form>

        <figure className="preview tilt" ref={previewRef}>
          <Itinerary
            dayOffset={1}
            days={[addDays(preview.startDate, 1)]}
            activities={preview.activities}
            forecast={[]}
            unit="F"
          />
          <figcaption className="muted small">
            A Saturday from the sample trip, rendered by the real planner.
          </figcaption>
        </figure>
      </div>

      {sorted.length > 0 && (
        <section className="saved">
          <h2>Your trips</h2>
          <ul className="trip-grid">
            {sorted.map((t, i) => (
              <TripCard key={t.id} trip={t} index={i} onDelete={onDelete} />
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

function TripCard({ trip: t, index, onDelete }: { trip: Trip; index: number; onDelete: (id: string) => void }) {
  const ref = useTilt<HTMLLIElement>();
  const past = daysUntil(t.endDate) < 0;
  return (
    <li ref={ref} className={`card trip-card tilt${past ? ' past' : ''}`} style={{ animationDelay: `${index * 70}ms` }}>
      <a href={`#/trip/${t.id}`} className="trip-card-link">
        <h3>{t.name}</h3>
        <p className="with-icon">
          <MapPin size={15} strokeWidth={ICON_STROKE} aria-hidden /> {t.destination.name}
        </p>
        <p className="muted num">
          {formatRange(t.startDate, t.endDate)} · {t.activities.length} {t.activities.length === 1 ? 'plan' : 'plans'}
        </p>
      </a>
      <button className="icon-btn" aria-label={`Delete ${t.name}`} title="Delete trip" onClick={() => onDelete(t.id)}>
        <X size={16} strokeWidth={ICON_STROKE} aria-hidden />
      </button>
    </li>
  );
}
