import type { DailyWeather, Place } from '../types';
import { formatDay } from './dates';
import { formatDuration, estimateDrive } from './travel';
import { describeWeather, type WeatherKind } from './weather';

const SKY: Record<WeatherKind, number> = {
  clear: 10,
  'mostly-clear': 9.5,
  'partly-cloudy': 8.5,
  overcast: 6,
  fog: 5,
  drizzle: 3.5,
  snow: 3,
  rain: 1.5,
  storm: 0,
  unknown: 5,
};

/** 0-10: how nice a day is for getting out — sky, rain chance, and a comfortable high (18-27 °C). */
export function dayScore(d: DailyWeather): number {
  const sky = SKY[describeWeather(d.code).kind];
  const rain = (d.precipChance / 100) * 2.5;
  const tooCold = Math.max(0, 18 - d.maxC);
  const tooHot = Math.max(0, d.maxC - 27);
  const temp = Math.min(4, (tooCold + tooHot) * 0.25);
  return Math.max(0, Math.min(10, sky - rain - temp));
}

export interface Candidate {
  place: Place;
  days: DailyWeather[];
}

export interface Ranked {
  place: Place;
  score: number;
  weatherScore: number;
  days: DailyWeather[];
  drive?: { km: number; minutes: number };
  reason: string;
}

/**
 * Rank destinations for a weekend. Weather is worth up to 100 points; driving more than two hours
 * each way costs 10 points per extra hour (time you could spend there instead).
 */
export function rankDestinations(candidates: Candidate[], from?: { lat: number; lon: number } | null): Ranked[] {
  return candidates
    .map(({ place, days }) => {
      const weatherScore = days.length ? (days.reduce((s, d) => s + dayScore(d), 0) / days.length) * 10 : 50;
      const drive = from ? estimateDrive(from, place) : undefined;
      const penalty = drive ? Math.max(0, drive.minutes / 60 - 2) * 10 : 0;
      const best = [...days].sort((a, b) => dayScore(b) - dayScore(a))[0];
      const parts: string[] = [];
      if (best) parts.push(`${describeWeather(best.code).label} ${formatDay(best.date).weekday}`);
      if (days.some((d) => dayScore(d) < 3)) parts.push('one rough day');
      if (drive) parts.push(`${formatDuration(drive.minutes)} drive`);
      return {
        place,
        days,
        drive,
        weatherScore: Math.round(weatherScore),
        score: Math.max(0, Math.round(weatherScore - penalty)),
        reason: parts.join(' · '),
      };
    })
    .sort((a, b) => b.score - a.score);
}

/** A ready-made comparison for the demo: a southeast road trip from Atlanta. */
export const EXAMPLE_COMPARE: { from: Place; places: Place[] } = {
  from: { name: 'Atlanta', region: 'Georgia', country: 'United States', lat: 33.749, lon: -84.388 },
  places: [
    { name: 'Asheville', region: 'North Carolina', country: 'United States', lat: 35.6009, lon: -82.554 },
    { name: 'Savannah', region: 'Georgia', country: 'United States', lat: 32.0809, lon: -81.0912 },
    { name: 'Chattanooga', region: 'Tennessee', country: 'United States', lat: 35.0456, lon: -85.3097 },
    { name: 'Charleston', region: 'South Carolina', country: 'United States', lat: 32.7765, lon: -79.9311 },
  ],
};
