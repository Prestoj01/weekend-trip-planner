/**
 * Clients for free, keyless public APIs:
 *  - Open-Meteo geocoding + forecast  (https://open-meteo.com)
 *  - OpenStreetMap Overpass           (https://wiki.openstreetmap.org/wiki/Overpass_API)
 */
import type { ActivityCategory, Forecast, Place, Suggestion } from '../types';
import { haversineKm } from './geo';

/** Per-request time limits, so a hung connection ends in an error state instead of a spinner forever. */
export const SEARCH_TIMEOUT_MS = 10_000;
export const FORECAST_TIMEOUT_MS = 15_000;
/** Wikipedia and Photon, the "fast" suggestion sources. */
export const FAST_SOURCE_TIMEOUT_MS = 12_000;

/** The caller's signal (if any) combined with a timeout. */
export function withTimeout(signal: AbortSignal | undefined, ms: number): AbortSignal {
  const timeout = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.search = new URLSearchParams({ name: q, count: '6', language: 'en', format: 'json' }).toString();
  const res = await fetch(url, { signal: withTimeout(signal, SEARCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Place search failed (${res.status})`);
  const data = (await res.json()) as {
    results?: { name: string; latitude: number; longitude: number; admin1?: string; country?: string }[];
  };
  return (data.results ?? []).map((r) => ({
    name: r.name,
    lat: r.latitude,
    lon: r.longitude,
    region: r.admin1,
    country: r.country,
  }));
}

/** Up to 16 days of daily forecast in the destination's local timezone. */
export async function fetchForecast(lat: number, lon: number, signal?: AbortSignal): Promise<Forecast> {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',
    timezone: 'auto',
    forecast_days: '16',
  }).toString();
  const res = await fetch(url, { signal: withTimeout(signal, FORECAST_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Forecast failed (${res.status})`);
  const { daily, elevation } = (await res.json()) as {
    elevation?: number;
    daily: {
      time: string[];
      weather_code: number[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_probability_max: (number | null)[];
      sunrise?: string[];
      sunset?: string[];
    };
  };
  const clock = (iso?: string) => iso?.split('T')[1]?.slice(0, 5);
  return {
    elevation: elevation ?? 0,
    days: daily.time.map((date, i) => ({
      date,
      code: daily.weather_code[i],
      maxC: daily.temperature_2m_max[i],
      minC: daily.temperature_2m_min[i],
      precipChance: daily.precipitation_probability_max[i] ?? 0,
      sunrise: clock(daily.sunrise?.[i]),
      sunset: clock(daily.sunset?.[i]),
    })),
  };
}

// Public Overpass servers are volunteer-run and often overloaded (16-40 s responses were
// measured from a browser in Nov 2026), so they're tried one at a time with generous timeouts
// while faster sources answer first (see loadSuggestions).
const OVERPASS_ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
/** Give up on a slow mirror and try the next one. */
const OVERPASS_TIMEOUT_MS = 30_000;

const CATEGORY_QUERIES: Record<Exclude<ActivityCategory, 'other'>, { radiusM: number; filters: string[] }> = {
  sight: {
    radiusM: 12_000,
    filters: [
      '["tourism"~"^(attraction|museum|gallery|viewpoint|zoo|aquarium|theme_park)$"]',
      '["historic"~"^(monument|castle|memorial|ruins|fort)$"]',
    ],
  },
  outdoors: {
    radiusM: 20_000,
    filters: ['["leisure"~"^(park|nature_reserve|garden)$"]', '["natural"~"^(beach|peak|waterfall)$"]'],
  },
  food: {
    radiusM: 3_000,
    filters: ['["amenity"~"^(restaurant|cafe|bar|pub|ice_cream)$"]'],
  },
};

interface OverpassElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export function buildOverpassQuery(category: keyof typeof CATEGORY_QUERIES, lat: number, lon: number): string {
  const { radiusM, filters } = CATEGORY_QUERIES[category];
  const around = `(around:${radiusM},${lat.toFixed(5)},${lon.toFixed(5)})`;
  const parts = filters.map((f) => `nwr${f}["name"]${around};`).join('');
  return `[out:json][timeout:25];(${parts});out center tags 150;`;
}

/** Normalize raw Overpass elements: dedupe by name, rank notable places first, then by distance. */
export function toSuggestions(
  elements: OverpassElement[],
  category: ActivityCategory,
  origin: { lat: number; lon: number },
  limit = 30,
): Suggestion[] {
  const seen = new Set<string>();
  const out: Suggestion[] = [];
  for (const el of elements) {
    const name = el.tags?.name?.trim();
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (!name || lat === undefined || lon === undefined) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const tags = el.tags ?? {};
    const kind = tags.tourism ?? tags.historic ?? tags.leisure ?? tags.natural ?? tags.cuisine ?? tags.amenity ?? '';
    out.push({
      id: `${el.type}/${el.id}`,
      name,
      kind: kind.replace(/_/g, ' ').split(';')[0],
      category,
      lat,
      lon,
      distanceKm: haversineKm(origin.lat, origin.lon, lat, lon),
      notable: Boolean(tags.wikidata || tags.wikipedia),
      hours: tags.opening_hours,
    });
  }
  out.sort((a, b) => Number(b.notable) - Number(a.notable) || a.distanceKm - b.distanceKm);
  return out.slice(0, limit);
}

export type SuggestionCategory = keyof typeof CATEGORY_QUERIES;

export async function fetchSuggestions(
  category: SuggestionCategory,
  origin: { lat: number; lon: number },
  signal?: AbortSignal,
): Promise<Suggestion[]> {
  const body = new URLSearchParams({ data: buildOverpassQuery(category, origin.lat, origin.lon) });
  let lastError: unknown;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        body,
        signal: withTimeout(signal, OVERPASS_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`Overpass responded ${res.status}`);
      const data = (await res.json()) as { elements: OverpassElement[] };
      return toSuggestions(data.elements, category, origin);
    } catch (err) {
      if (signal?.aborted) throw err;
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Could not load suggestions');
}

const CACHE_PREFIX = 'wtp:places:v1:';
export const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const cacheKey = (category: SuggestionCategory, o: { lat: number; lon: number }) =>
  `${CACHE_PREFIX}${category}:${o.lat.toFixed(3)},${o.lon.toFixed(3)}`;

function readCache(key: string, now: number): Suggestion[] | null {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
    if (!raw) return null;
    const { at, items } = JSON.parse(raw) as { at: number; items: Suggestion[] };
    return now - at < CACHE_TTL_MS && Array.isArray(items) ? items : null;
  } catch {
    return null;
  }
}

/**
 * Most place lists kept in localStorage (one per city and category). Older lists stay as an
 * offline fallback until this is reached; the cap stops them from filling the storage quota,
 * which saved trips share.
 */
export const MAX_CACHED_PLACE_LISTS = 60;

/** Cached place-list keys, oldest first. */
function cachedKeysOldestFirst(): string[] {
  const entries: { key: string; at: number }[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(CACHE_PREFIX)) continue;
    let at = 0;
    try {
      const parsed = JSON.parse(localStorage.getItem(key) ?? '') as { at?: unknown };
      if (typeof parsed.at === 'number') at = parsed.at;
    } catch {
      // Unreadable entry: treat it as the oldest so it goes first.
    }
    entries.push({ key, at });
  }
  return entries.sort((a, b) => a.at - b.at).map((e) => e.key);
}

function writeCache(key: string, items: Suggestion[], now: number) {
  const value = JSON.stringify({ at: now, items });
  try {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Probably full: drop the older half of the cached place lists and try once more.
      const old = cachedKeysOldestFirst().filter((k) => k !== key);
      for (const k of old.slice(0, Math.ceil(old.length / 2))) localStorage.removeItem(k);
      localStorage.setItem(key, value);
    }
  } catch {
    // Storage full or unavailable: caching is best-effort.
    return;
  }
  try {
    const keys = cachedKeysOldestFirst();
    for (const k of keys.slice(0, Math.max(0, keys.length - MAX_CACHED_PLACE_LISTS))) localStorage.removeItem(k);
  } catch {
    // Pruning is best-effort too.
  }
}

// ---------- Fast sources ----------

const OUTDOOR_WORDS =
  /\b(park|garden|gardens|trail|mountain|peak|lake|river|falls|waterfall|forest|beach|nature|reserve|canyon|island|arboretum|botanical|viewpoint|overlook|hill|creek|bay|wilderness|greenway)\b/i;
const SIGHT_WORDS =
  /\b(museum|gallery|church|cathedral|basilica|chapel|temple|mosque|synagogue|theat(?:re|er)|historic|monument|memorial|landmark|bridge|castle|fort|zoo|aquarium|library|market|plaza|statue|tower|lighthouse|attraction|opera|concert hall|amphitheat(?:re|er)|district|mansion|estate|observatory|planetarium|cemetery)\b/i;
const NOT_A_SIGHT =
  /\b(office|courthouse|court|company|corporation|school|university|college|hospital|station|airport|highway|interstate|road|street|apartment|condominium|hotel|bank|headquarters|skyscraper|neighborhood|census|county|city|town|village|unincorporated|radio|television|newspaper|sports team|band)\b/i;

interface WikiPage {
  pageid: number;
  title: string;
  description?: string;
  coordinates?: { lat: number; lon: number }[];
  thumbnail?: { source: string };
}

/** Classify a Wikipedia place by its short description; null if it isn't something to visit. */
export function classifyWikiPlace(
  title: string,
  description = '',
): { category: 'sight' | 'outdoors'; kind: string } | null {
  const text = `${title} ${description}`;
  const outdoor = text.match(OUTDOOR_WORDS);
  if (outdoor) return { category: 'outdoors', kind: outdoor[1].toLowerCase() };
  const sight = text.match(SIGHT_WORDS);
  if (!sight) return null;
  // "Historic building" is worth a look; a plain office tower or courthouse isn't.
  if (NOT_A_SIGHT.test(description) && !/historic/i.test(description)) return null;
  return { category: 'sight', kind: sight[1].toLowerCase() };
}

/** Notable sights and outdoor spots near a point, via Wikipedia's geosearch (fast, keyless, CORS-enabled). */
export async function fetchWikipediaPlaces(
  category: 'sight' | 'outdoors',
  origin: { lat: number; lon: number },
  signal?: AbortSignal,
): Promise<Suggestion[]> {
  const url = new URL('https://en.wikipedia.org/w/api.php');
  url.search = new URLSearchParams({
    action: 'query',
    format: 'json',
    origin: '*',
    generator: 'geosearch',
    ggscoord: `${origin.lat}|${origin.lon}`,
    ggsradius: '10000',
    ggslimit: '100',
    prop: 'coordinates|description|pageimages',
    piprop: 'thumbnail',
    pithumbsize: '240',
  }).toString();
  const res = await fetch(url, { signal: withTimeout(signal, FAST_SOURCE_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Wikipedia responded ${res.status}`);
  const data = (await res.json()) as { query?: { pages?: Record<string, WikiPage> } };
  const out: Suggestion[] = [];
  for (const page of Object.values(data.query?.pages ?? {})) {
    const c = page.coordinates?.[0];
    const cls = classifyWikiPlace(page.title, page.description);
    if (!c || !cls || cls.category !== category) continue;
    out.push({
      id: `wiki/${page.pageid}`,
      name: page.title.replace(/ \(.*\)$/, ''),
      kind: cls.kind,
      category,
      lat: c.lat,
      lon: c.lon,
      distanceKm: haversineKm(origin.lat, origin.lon, c.lat, c.lon),
      notable: true,
      photo: page.thumbnail?.source,
    });
  }
  return out.sort((a, b) => a.distanceKm - b.distanceKm).slice(0, 30);
}

const PHOTON_FOOD: [query: string, tag: string][] = [
  ['restaurant', 'amenity:restaurant'],
  ['cafe', 'amenity:cafe'],
  ['bar', 'amenity:bar'],
  ['pub', 'amenity:pub'],
];

/** Restaurants, cafés and bars near a point via Photon (komoot's free OSM search). */
export async function fetchPhotonFood(
  origin: { lat: number; lon: number },
  signal?: AbortSignal,
): Promise<Suggestion[]> {
  const d = 0.03; // ~3 km box
  const bbox = [origin.lon - d, origin.lat - d, origin.lon + d, origin.lat + d].map((n) => n.toFixed(4)).join(',');
  const results = await Promise.allSettled(
    PHOTON_FOOD.map(async ([q, tag]) => {
      const url = new URL('https://photon.komoot.io/api/');
      url.search = new URLSearchParams({
        q,
        lat: String(origin.lat),
        lon: String(origin.lon),
        limit: '15',
        osm_tag: tag,
        bbox,
      }).toString();
      const res = await fetch(url, { signal: withTimeout(signal, FAST_SOURCE_TIMEOUT_MS) });
      if (!res.ok) throw new Error(`Photon responded ${res.status}`);
      return ((await res.json()) as { features: PhotonFeature[] }).features;
    }),
  );
  if (results.every((r) => r.status === 'rejected')) throw new Error('Photon unavailable');
  const out: Suggestion[] = [];
  for (const r of results) {
    if (r.status !== 'fulfilled') continue;
    for (const f of r.value) {
      const [lon, lat] = f.geometry.coordinates;
      if (!f.properties.name) continue;
      out.push({
        id: `photon/${f.properties.osm_type}${f.properties.osm_id}`,
        name: f.properties.name,
        kind: f.properties.osm_value.replace(/_/g, ' '),
        category: 'food',
        lat,
        lon,
        distanceKm: haversineKm(origin.lat, origin.lon, lat, lon),
        notable: false,
      });
    }
  }
  return out;
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: { name?: string; osm_type: string; osm_id: number; osm_value: string };
}

/** Combine sources: dedupe by name or by being within ~60 m, keep photos, notable first then nearest. */
export function mergeSuggestions(...lists: Suggestion[][]): Suggestion[] {
  const out: Suggestion[] = [];
  for (const s of lists.flat()) {
    const dupe = out.find(
      (o) => o.name.toLowerCase() === s.name.toLowerCase() || haversineKm(o.lat, o.lon, s.lat, s.lon) < 0.06,
    );
    if (dupe) {
      dupe.notable ||= s.notable;
      dupe.photo ??= s.photo;
      dupe.hours ??= s.hours;
      continue;
    }
    out.push({ ...s });
  }
  out.sort((a, b) => Number(b.notable) - Number(a.notable) || a.distanceKm - b.distanceKm);
  return out.slice(0, 30);
}

type Settled = { ok: true; items: Suggestion[] } | { ok: false; error: unknown };
const settle = (p: Promise<Suggestion[]>): Promise<Settled> =>
  p.then(
    (items) => ({ ok: true as const, items }),
    (error: unknown) => ({ ok: false as const, error }),
  );
const sleep = (ms: number) => new Promise<null>((r) => setTimeout(r, ms));

/** How long to wait for Overpass before showing the fast source's results. */
export const OVERPASS_GRACE_MS = 4000;

/**
 * Suggestions with resilience and speed:
 * 1. fresh cache;
 * 2. Overpass (the richest data) if it answers within OVERPASS_GRACE_MS, merged with the fast source;
 * 3. otherwise the fast source now (Wikipedia for sights/outdoors, Photon for food), while Overpass
 *    keeps going in the background and upgrades the cache for next time;
 * 4. `fallback` (bundled sample places), then stale cache, then an error.
 */
export async function loadSuggestions(
  category: SuggestionCategory,
  origin: { lat: number; lon: number },
  {
    signal,
    fallback,
    now = Date.now(),
    graceMs = OVERPASS_GRACE_MS,
  }: { signal?: AbortSignal; fallback?: Suggestion[]; now?: number; graceMs?: number } = {},
): Promise<Suggestion[]> {
  const key = cacheKey(category, origin);
  const cached = readCache(key, now);
  if (cached) return cached;

  const slow = settle(fetchSuggestions(category, origin));
  const fast = settle(
    category === 'food' ? fetchPhotonFood(origin, signal) : fetchWikipediaPlaces(category, origin, signal),
  );

  const early = await Promise.race([slow, sleep(graceMs)]);
  if (early?.ok) {
    const f = await Promise.race([fast, sleep(1500)]);
    const items = mergeSuggestions(early.items, f?.ok ? f.items : []);
    if (items.length) writeCache(key, items, now);
    return items;
  }

  const f = await fast;
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  if (f.ok && f.items.length) {
    writeCache(key, f.items, now);
    void slow.then((s) => {
      if (s.ok && s.items.length) writeCache(key, mergeSuggestions(s.items, f.items), Date.now());
    });
    return f.items;
  }

  const s = early ?? (await slow);
  if (s.ok && s.items.length) {
    writeCache(key, s.items, now);
    return s.items;
  }
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  if (fallback?.length) return fallback;
  const stale = readCache(key, 0);
  if (stale) return stale;
  throw s.ok ? new Error('No places found nearby') : s.error;
}
