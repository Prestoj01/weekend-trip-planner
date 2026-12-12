// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ComparePage } from './ComparePage';

describe('ComparePage', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders when browser storage is blocked', () => {
    const denied = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied);
    render(<ComparePage onCreate={() => {}} />);
    expect(screen.getAllByRole('heading').length).toBeGreaterThan(0);
  });

  it('skips malformed places in the saved comparison instead of crashing', () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
    localStorage.setItem(
      'wtp:compare:v1',
      JSON.stringify({
        from: 'nowhere',
        places: [null, { name: 'No coords' }, { name: 'Asheville', lat: 35.6, lon: -82.55 }, 42],
      }),
    );
    try {
      render(<ComparePage onCreate={() => {}} />);
      expect(screen.getByRole('button', { name: 'Remove Asheville' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Remove No coords' })).toBeNull();
    } finally {
      localStorage.clear();
      vi.unstubAllGlobals();
    }
  });
});
