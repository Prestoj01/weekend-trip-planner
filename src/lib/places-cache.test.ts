import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CACHE_TTL_MS, classifyWikiPlace, loadSuggestions, MAX_CACHED_PLACE_LISTS, mergeSuggestions } from './api';
import { sampleSuggestions } from './sample';
import type { Suggestion } from '../types';

const origin = { lat: 35.6009, lon: -82.554 };
const overpass = {
  elements: [{ type: 'node', id: 1, lat: 35.6, lon: -82.55, tags: { name: 'Museum', tourism: 'museum' } }],
};
const wiki = {
  query: {
    pages: {
      '1': {
        pageid: 1,
        title: 'Art Museum (Asheville)',
        description: 'Art museum in North Carolina',
        coordinates: [{ lat: 35.59, lon: -82.55 }],
        thumbnail: { source: 'https://img/a.jpg' },
      },
      '2': {
        pageid: 2,
        title: 'BB&T Building',
        description: 'Office skyscraper in Asheville',
        coordinates: [{ lat: 35.6, lon: -82.55 }],
      },
      '3': {
        pageid: 3,
        title: 'Pack Square Park',
        description: 'Park in Asheville',
        coordinates: [{ lat: 35.594, lon: -82.551 }],
      },
    },
  },
};
const photon = {
  features: [
    {
      geometry: { coordinates: [-82.551, 35.593] },
      properties: { name: 'Curate', osm_type: 'N', osm_id: 5, osm_value: 'restaurant' },
    },
  ],
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** Route fetches by host, like the browser would hit three different services. */
function router(handlers: {
  overpass?: () => Promise<Response>;
  wiki?: () => Promise<Response>;
  photon?: () => Promise<Response>;
}) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('wikipedia')) return (handlers.wiki ?? (async () => json(wiki)))();
    if (url.includes('photon')) return (handlers.photon ?? (async () => json(photon)))();
    return (handlers.overpass ?? (async () => json(overpass)))();
  });
}

function memoryStorage(quotaChars = Infinity) {
  const m = new Map<string, string>();
  const used = () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (used() - (m.get(k)?.length ?? 0) + v.length + k.length > quotaChars) {
        throw new DOMException('full', 'QuotaExceededError');
      }
      m.set(k, v);
    },
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

describe('loadSuggestions', () => {
  beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
  afterEach(() => vi.unstubAllGlobals());

  it('merges Overpass with Wikipedia when Overpass is quick, and caches until the TTL expires', async () => {
    const fetchMock = router({});
    vi.stubGlobal('fetch', fetchMock);
    const first = await loadSuggestions('sight', origin, { now: 1000 });
    expect(first.map((s) => s.name).sort()).toEqual(['Art Museum', 'Museum']);
    expect(first.find((s) => s.name === 'Art Museum')?.photo).toBe('https://img/a.jpg');
    const calls = fetchMock.mock.calls.length;
    await loadSuggestions('sight', origin, { now: 2000 });
    expect(fetchMock).toHaveBeenCalledTimes(calls);
    await loadSuggestions('sight', origin, { now: 1000 + CACHE_TTL_MS + 1 });
    expect(fetchMock.mock.calls.length).toBeGreaterThan(calls);
  });

  it('shows the fast source when Overpass is slow, then upgrades the cache in the background', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    vi.stubGlobal('fetch', router({ overpass: async () => (await gate, json(overpass)) }));
    const quick = await loadSuggestions('outdoors', origin, { graceMs: 20, now: 1000 });
    expect(quick.map((s) => s.name)).toEqual(['Pack Square Park']);

    release();
    await new Promise((r) => setTimeout(r, 20));
    const later = await loadSuggestions('outdoors', origin, { now: 2000 });
    expect(later.map((s) => s.name).sort()).toEqual(['Museum', 'Pack Square Park']);
  });

  it('uses Photon for food when Overpass is slow', async () => {
    vi.stubGlobal('fetch', router({ overpass: () => new Promise(() => {}) }));
    const food = await loadSuggestions('food', origin, { graceMs: 20 });
    expect(food[0]).toMatchObject({ name: 'Curate', category: 'food', kind: 'restaurant' });
  });

  it('fails over between Overpass mirrors', async () => {
    const overpassMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('busy', { status: 429 }))
      .mockResolvedValueOnce(json(overpass));
    vi.stubGlobal('fetch', router({ overpass: overpassMock, photon: async () => json({ features: [] }) }));
    const items = await loadSuggestions('food', origin);
    expect(items.map((s) => s.name)).toContain('Museum');
    expect(overpassMock).toHaveBeenCalledTimes(2);
  });

  it('falls back to bundled places, then stale cache, when every source is down', async () => {
    const down = async () => json('down', 503);
    vi.stubGlobal('fetch', router({ overpass: down, wiki: down, photon: down }));
    const fallback = sampleSuggestions('outdoors', origin)!;
    expect(await loadSuggestions('outdoors', origin, { fallback })).toBe(fallback);
    await expect(loadSuggestions('outdoors', { lat: 0, lon: 0 })).rejects.toThrow();

    localStorage.setItem('wtp:places:v1:sight:35.601,-82.554', JSON.stringify({ at: 0, items: [{ name: 'Old' }] }));
    const stale = await loadSuggestions('sight', origin, { now: CACHE_TTL_MS * 10 });
    expect(stale[0].name).toBe('Old');
  });

  it('keeps at most MAX_CACHED_PLACE_LISTS place lists, dropping the oldest', async () => {
    vi.stubGlobal('fetch', router({}));
    localStorage.setItem('wtp:trips:v1', '[]');
    for (let i = 0; i < MAX_CACHED_PLACE_LISTS + 5; i++) {
      await loadSuggestions('outdoors', { lat: i, lon: 0 }, { now: 1000 + i });
    }
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!);
    const cached = keys.filter((k) => k.startsWith('wtp:places:v1:'));
    expect(cached).toHaveLength(MAX_CACHED_PLACE_LISTS);
    expect(cached).not.toContain('wtp:places:v1:outdoors:0.000,0.000');
    expect(cached).toContain(`wtp:places:v1:outdoors:${MAX_CACHED_PLACE_LISTS + 4}.000,0.000`);
    expect(localStorage.getItem('wtp:trips:v1')).toBe('[]');
  });

  it('makes room by dropping old place lists when storage is full', async () => {
    vi.stubGlobal('localStorage', memoryStorage(900));
    vi.stubGlobal('fetch', router({}));
    localStorage.setItem('wtp:trips:v1', '[]');
    for (let i = 0; i < 6; i++) await loadSuggestions('outdoors', { lat: i, lon: 0 }, { now: 1000 + i });
    expect(localStorage.getItem('wtp:places:v1:outdoors:5.000,0.000')).not.toBeNull();
    expect(localStorage.getItem('wtp:places:v1:outdoors:0.000,0.000')).toBeNull();
    expect(localStorage.getItem('wtp:trips:v1')).toBe('[]');
  });

  it('only offers sample places near the sample destination', () => {
    expect(sampleSuggestions('food', origin)?.length).toBeGreaterThan(0);
    expect(sampleSuggestions('food', { lat: 40.7, lon: -74 })).toBeUndefined();
  });
});

describe('classifyWikiPlace', () => {
  it('keeps places worth visiting and drops offices, courts and towns', () => {
    expect(classifyWikiPlace('Biltmore Estate', 'Historic house museum in North Carolina')).toMatchObject({
      category: 'sight',
    });
    expect(classifyWikiPlace('Portland Building', 'Historic building in Portland, Oregon')).toMatchObject({ category: 'sight' });
    expect(classifyWikiPlace('Pittock Mansion', 'Historic mansion in Portland')).toMatchObject({ kind: 'mansion' });
    expect(classifyWikiPlace('Forest Park', 'Urban park in Portland')).toMatchObject({
      category: 'outdoors',
    });
    expect(classifyWikiPlace('Wells Fargo Center', 'Office building in Portland, Oregon')).toBeNull();
    expect(classifyWikiPlace('US District Court', 'Federal district court of Oregon')).toBeNull();
    expect(classifyWikiPlace('Asheville', 'City in North Carolina')).toBeNull();
  });
});

describe('mergeSuggestions', () => {
  const s = (name: string, lat: number, extra: Partial<Suggestion> = {}): Suggestion => ({
    id: name,
    name,
    kind: 'museum',
    category: 'sight',
    lat,
    lon: 0,
    distanceKm: lat * 100,
    notable: false,
    ...extra,
  });
  it('dedupes by name or proximity, keeping notability and photos', () => {
    const merged = mergeSuggestions(
      [s('Museum', 0.01), s('Far Park', 0.2)],
      [s('museum', 0.05, { notable: true, photo: 'p.jpg' }), s('Nearby Twin', 0.0102)],
    );
    expect(merged.map((m) => m.name)).toEqual(['Museum', 'Far Park']);
    expect(merged[0]).toMatchObject({ notable: true, photo: 'p.jpg' });
  });
});
