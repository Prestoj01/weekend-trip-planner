import { describe, expect, it } from 'vitest';
import type { DailyWeather, Place } from '../types';
import { dayScore, rankDestinations } from './compare';

const day = (code: number, maxC = 22, precipChance = 0, date = '2026-12-05'): DailyWeather => ({
  date,
  code,
  maxC,
  minC: maxC - 8,
  precipChance,
});
const city = (name: string, lat: number, lon = 0): Place => ({ name, lat, lon });

describe('dayScore', () => {
  it('rewards clear, mild days and penalises rain, storms and extreme temperatures', () => {
    expect(dayScore(day(0))).toBe(10);
    expect(dayScore(day(63, 22, 80))).toBeLessThan(2);
    expect(dayScore(day(95))).toBe(0);
    expect(dayScore(day(0, 2))).toBeLessThan(dayScore(day(0, 20)));
    expect(dayScore(day(0, 38))).toBeLessThan(dayScore(day(0, 25)));
  });
});

describe('rankDestinations', () => {
  it('ranks sunnier places first when there is no starting point', () => {
    const ranked = rankDestinations([
      { place: city('Rainy', 1), days: [day(63, 20, 80), day(61, 20, 60)] },
      { place: city('Sunny', 2), days: [day(0), day(1)] },
    ]);
    expect(ranked.map((r) => r.place.name)).toEqual(['Sunny', 'Rainy']);
    expect(ranked[0].drive).toBeUndefined();
    expect(ranked[0].reason).toContain('Clear');
  });

  it('trades a little weather for a much shorter drive', () => {
    const from = { lat: 0, lon: 0 };
    const ranked = rankDestinations(
      [
        { place: city('Far and perfect', 8), days: [day(0)] }, // ~1100 km away
        { place: city('Close and decent', 1), days: [day(2)] }, // ~140 km away
      ],
      from,
    );
    expect(ranked[0].place.name).toBe('Close and decent');
    expect(ranked[0].drive!.minutes).toBeLessThan(150);
    expect(ranked[1].reason).toMatch(/hr .*drive/);
  });

  it('flags a rough day in the reason', () => {
    const [r] = rankDestinations([{ place: city('Mixed', 1), days: [day(0, 22, 0, '2026-12-04'), day(95, 22, 90)] }]);
    expect(r.reason).toContain('one rough day');
  });
});

describe('estimateDrive (via rankDestinations)', () => {
  it('is in the right ballpark for real city pairs and never scores below zero', async () => {
    const { estimateDrive } = await import('./travel');
    const atlanta = { lat: 33.749, lon: -84.388 };
    // Real-world: Chattanooga ~1 h 50, Asheville ~3 h 20, Charleston ~4 h 50.
    expect(estimateDrive(atlanta, { lat: 35.0456, lon: -85.3097 }).minutes).toBeGreaterThan(100);
    expect(estimateDrive(atlanta, { lat: 35.0456, lon: -85.3097 }).minutes).toBeLessThan(150);
    expect(estimateDrive(atlanta, { lat: 35.6009, lon: -82.554 }).minutes).toBeLessThan(230);
    expect(estimateDrive(atlanta, { lat: 32.7765, lon: -79.9311 }).minutes).toBeLessThan(330);
    const [far] = rankDestinations([{ place: { name: 'Stormy and far', lat: 20, lon: 0 }, days: [day(95)] }], {
      lat: 0,
      lon: 0,
    });
    expect(far.score).toBe(0);
  });
});
