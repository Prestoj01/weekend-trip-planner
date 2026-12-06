import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchForecast, searchPlaces, withTimeout } from './api';

describe('withTimeout', () => {
  it('aborts with a TimeoutError once the time is up', async () => {
    const signal = withTimeout(undefined, 10);
    await new Promise((r) => setTimeout(r, 50));
    expect(signal.aborted).toBe(true);
    expect((signal.reason as DOMException).name).toBe('TimeoutError');
  });

  it('still follows the caller’s signal', () => {
    const ctrl = new AbortController();
    const signal = withTimeout(ctrl.signal, 60_000);
    expect(signal.aborted).toBe(false);
    ctrl.abort();
    expect(signal.aborted).toBe(true);
  });
});

describe('request timeouts', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A fetch that never answers on its own, only when its signal aborts. */
  const hangingFetch = () =>
    vi.fn(
      (_url: URL | string, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
        }),
    );

  it('place search passes a time-limited signal even without a caller signal', async () => {
    const fetch = hangingFetch();
    vi.stubGlobal('fetch', fetch);
    const ctrl = new AbortController();
    const pending = searchPlaces('Asheville', ctrl.signal);
    const signal = fetch.mock.calls[0][1]?.signal;
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal).not.toBe(ctrl.signal);
    ctrl.abort();
    await expect(pending).rejects.toBeDefined();
  });

  it('forecast passes a time-limited signal even without a caller signal', async () => {
    const fetch = hangingFetch();
    vi.stubGlobal('fetch', fetch);
    void fetchForecast(35.6, -82.55).catch(() => {});
    expect(fetch.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });
});

describe('suggestion source timeouts', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('Wikipedia and Photon requests carry a time-limited signal', async () => {
    const { fetchPhotonFood, fetchWikipediaPlaces } = await import('./api');
    const fetch = vi.fn((_url: URL | string, _init?: RequestInit) => Promise.reject(new Error('offline')));
    vi.stubGlobal('fetch', fetch);
    const origin = { lat: 35.6, lon: -82.55 };
    await expect(fetchWikipediaPlaces('sight', origin)).rejects.toThrow();
    await expect(fetchPhotonFood(origin)).rejects.toThrow();
    expect(fetch.mock.calls.length).toBeGreaterThan(1);
    for (const [, init] of fetch.mock.calls) expect(init?.signal).toBeInstanceOf(AbortSignal);
  });
});
