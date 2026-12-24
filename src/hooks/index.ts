import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchForecast } from '../lib/api';
import { loadTrips, saveTrips } from '../lib/storage';
import type { DailyWeather, TempUnit, Trip } from '../types';

/**
 * Saved trips, kept in localStorage. `onSaveError` runs when a save fails (storage full or
 * blocked), once per run of failures, so the user learns their edits only live in this tab.
 */
export function useTrips(onSaveError?: () => void) {
  const [trips, setTrips] = useState<Trip[]>(loadTrips);
  const loaded = useRef(trips);
  const failing = useRef(false);
  const onError = useRef(onSaveError);
  useEffect(() => {
    onError.current = onSaveError;
  });

  useEffect(() => {
    // Nothing changed yet: writing back what was just read would only warn about blocked storage
    // on every page load.
    if (trips === loaded.current) return;
    const ok = saveTrips(trips);
    if (!ok && !failing.current) onError.current?.();
    failing.current = !ok;
  }, [trips]);

  // Keep multiple open tabs in sync.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key.startsWith('wtp:trips')) setTrips(loadTrips());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const upsert = useCallback((trip: Trip) => {
    const stamped = { ...trip, updatedAt: Date.now() };
    setTrips((prev) => {
      const i = prev.findIndex((t) => t.id === trip.id);
      if (i === -1) return [stamped, ...prev];
      const next = [...prev];
      next[i] = stamped;
      return next;
    });
  }, []);

  const remove = useCallback((id: string) => setTrips((prev) => prev.filter((t) => t.id !== id)), []);

  return { trips, upsert, remove };
}

export function useHashRoute(): string[] {
  const read = () => window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const onChange = () => {
      setRoute(read());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export const navigate = (path: string) => {
  window.location.hash = path;
};

type ForecastState =
  | { status: 'loading' }
  | { status: 'error'; message: string; retry: () => void }
  | { status: 'ready'; days: DailyWeather[]; elevation: number };

export function useForecast(lat: number, lon: number): ForecastState {
  // Bumped by `retry`; part of the key so a retry shows the loading state again.
  const [attempt, setAttempt] = useState(0);
  const key = `${lat},${lon}#${attempt}`;
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  // Results are tagged with the location they belong to, so a stale result reads as "loading".
  const [result, setResult] = useState<{ key: string; state: ForecastState } | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    fetchForecast(lat, lon, ctrl.signal)
      .then(({ days, elevation }) => setResult({ key, state: { status: 'ready', days, elevation } }))
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        const message = err instanceof Error ? err.message : 'Failed';
        setResult({ key, state: { status: 'error', message, retry } });
      });
    return () => ctrl.abort();
  }, [key, lat, lon, retry]);
  return result?.key === key ? result.state : { status: 'loading' };
}

const UNIT_KEY = 'wtp:unit';

/** Default to °F where that's the everyday unit (US, Liberia, Myanmar), °C elsewhere. */
export function defaultTempUnit(language: string): TempUnit {
  return ['US', 'LR', 'MM'].some((c) => language.endsWith(c)) ? 'F' : 'C';
}

export function useTempUnit(): [TempUnit, (u: TempUnit) => void] {
  const [unit, setUnit] = useState<TempUnit>(() => {
    try {
      const stored = localStorage.getItem(UNIT_KEY);
      if (stored === 'F' || stored === 'C') return stored;
    } catch {
      // Storage blocked (some private modes): fall back to the locale default.
    }
    return defaultTempUnit(navigator.language);
  });
  const update = useCallback((u: TempUnit) => {
    try {
      localStorage.setItem(UNIT_KEY, u);
    } catch {
      // Storage full or blocked: the choice still applies for this visit.
    }
    setUnit(u);
  }, []);
  return [unit, update];
}
