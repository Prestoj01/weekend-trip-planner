// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sampleTrip } from '../lib/sample';
import { useTrips } from './index';

describe('useTrips', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('saves added trips', () => {
    const { result } = renderHook(() => useTrips());
    const trip = sampleTrip();
    act(() => result.current.upsert(trip));
    expect(localStorage.getItem('wtp:trips:v1')).toContain(trip.id);
  });

  it('reports a failed save once per run of failures, and not on page load', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const onSaveError = vi.fn();
    const { result } = renderHook(() => useTrips(onSaveError));
    expect(onSaveError).not.toHaveBeenCalled();

    act(() => result.current.upsert(sampleTrip()));
    act(() => result.current.upsert(sampleTrip()));
    expect(onSaveError).toHaveBeenCalledTimes(1);
    expect(result.current.trips).toHaveLength(2);

    // Storage recovers, then fails again: that is a new failure worth reporting.
    setItem.mockRestore();
    act(() => result.current.upsert(sampleTrip()));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    act(() => result.current.upsert(sampleTrip()));
    expect(onSaveError).toHaveBeenCalledTimes(2);
  });
});
