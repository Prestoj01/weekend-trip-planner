import { describe, expect, it } from 'vitest';
import { describeHours, nextOpening, openStatus, parseOpeningHours } from './hours';

// 2026-12-04 is a Friday, 12-05 Saturday, 12-06 Sunday, 12-07 Monday.
const FRI = '2026-12-04';
const SAT = '2026-12-05';
const SUN = '2026-12-06';
const MON = '2026-12-07';

describe('parseOpeningHours', () => {
  it('handles day ranges, lists, off days and split shifts', () => {
    const week = parseOpeningHours('Mo-Fr 09:00-17:00; Sa 10:00-14:00; Su off')!;
    expect(week[1]).toEqual([[540, 1020]]);
    expect(week[6]).toEqual([[600, 840]]);
    expect(week[0]).toEqual([]);
    expect(parseOpeningHours('Tu-Su 11:30-14:30,17:00-22:00')![3]).toEqual([
      [690, 870],
      [1020, 1320],
    ]);
  });

  it('supports 24/7, open-ended and past-midnight hours', () => {
    expect(parseOpeningHours('24/7')![0]).toEqual([[0, 1440]]);
    expect(parseOpeningHours('Fr 18:00+')![5]).toEqual([[1080, 1440]]);
    const bar = parseOpeningHours('Fr,Sa 18:00-02:00')!;
    expect(bar[5]).toEqual([[1080, 1440]]);
    expect(bar[6]).toEqual([
      [0, 120],
      [1080, 1440],
    ]);
    expect(bar[0]).toEqual([[0, 120]]);
  });

  it('wraps ranges across the week and lets later rules override', () => {
    const week = parseOpeningHours('Fr-Mo 10:00-16:00; Su 12:00-16:00')!;
    expect(week[5]).toEqual([[600, 960]]);
    expect(week[0]).toEqual([[720, 960]]);
    expect(week[1]).toEqual([[600, 960]]);
    expect(week[3]).toEqual([]);
  });

  it('applies times without a day selector to every day, and ignores holiday-only rules', () => {
    expect(parseOpeningHours('08:00-20:00; PH off')![4]).toEqual([[480, 1200]]);
  });

  it('returns null for things it does not understand', () => {
    expect(parseOpeningHours('Jan-Mar Mo-Fr 09:00-17:00')).toBeNull();
    expect(parseOpeningHours('sunrise-sunset')).toBeNull();
    expect(parseOpeningHours('by appointment')).toBeNull();
    expect(parseOpeningHours('')).toBeNull();
    expect(parseOpeningHours(undefined)).toBeNull();
  });
});

describe('openStatus / describeHours / nextOpening', () => {
  const museum = 'We-Mo 11:00-17:00';
  it('checks a time on a date', () => {
    expect(openStatus(museum, FRI, '12:00')).toBe('open');
    expect(openStatus(museum, FRI, '09:30')).toBe('closed');
    expect(openStatus(museum, FRI, '17:00')).toBe('closed');
    expect(openStatus('Tu-Su 10:00-16:00', MON)).toBe('closed');
    expect(openStatus('Tu-Su 10:00-16:00', SAT)).toBe('open');
    expect(openStatus('sunrise-sunset', SAT, '12:00')).toBe('unknown');
  });

  it('describes a day in plain English', () => {
    expect(describeHours(museum, SUN)).toBe('Open 11 AM–5 PM');
    expect(describeHours('Mo-Sa 09:00-17:00; Su off', SUN)).toBe('Closed Sundays');
    expect(describeHours('24/7', SAT)).toBe('Open 24 hours');
    expect(describeHours('Fr 17:30-23:00', FRI)).toBe('Open 5:30 PM–11 PM');
    expect(describeHours('nonsense', FRI)).toBeNull();
  });

  it('finds the next opening later that day', () => {
    expect(nextOpening(museum, FRI, '09:30')).toBe('11 AM');
    expect(nextOpening('Fr 11:30-14:30,17:00-22:00', FRI, '15:00')).toBe('5 PM');
    expect(nextOpening(museum, FRI, '18:00')).toBeNull();
  });
});
