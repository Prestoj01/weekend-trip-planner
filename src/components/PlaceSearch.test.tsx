// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Place } from '../types';
import { PlaceSearch } from './PlaceSearch';

const searchPlaces = vi.fn<(q: string, signal?: AbortSignal) => Promise<Place[]>>();
vi.mock('../lib/api', () => ({ searchPlaces: (q: string, s?: AbortSignal) => searchPlaces(q, s) }));

/** A search that never answers, but rejects when aborted (like a real fetch). */
const pending = (_q: string, signal?: AbortSignal) =>
  new Promise<Place[]>((_, reject) => signal?.addEventListener('abort', () => reject(new Error('aborted'))));

const spinner = (c: HTMLElement) => c.querySelector('.combo-spinner');

describe('PlaceSearch', () => {
  afterEach(() => {
    cleanup();
    searchPlaces.mockReset();
  });

  it('hides the spinner when the query is cut below two letters mid-search', async () => {
    searchPlaces.mockImplementation(pending);
    const { container } = render(<PlaceSearch value={null} onChange={() => {}} />);
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'Pa' } });
    await waitFor(() => expect(spinner(container)).toBeTruthy());
    fireEvent.change(input, { target: { value: 'P' } });
    await waitFor(() => expect(spinner(container)).toBeNull());
  });

  it('hides the spinner when a result is chosen while a newer search is running', async () => {
    const paris: Place = { name: 'Paris', lat: 48.85, lon: 2.35, country: 'France' };
    searchPlaces.mockResolvedValueOnce([paris]).mockImplementation(pending);
    const onChange = vi.fn();
    const { container } = render(<PlaceSearch value={null} onChange={onChange} />);
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'Pa' } });
    const option = await screen.findByRole('option', { name: /Paris/ });
    fireEvent.change(input, { target: { value: 'Par' } });
    await waitFor(() => expect(spinner(container)).toBeTruthy());
    fireEvent.click(option);
    expect(onChange).toHaveBeenLastCalledWith(paris);
    await waitFor(() => expect(spinner(container)).toBeNull());
  });

  it('announces how many places were found', async () => {
    const paris: Place = { name: 'Paris', lat: 48.85, lon: 2.35, country: 'France' };
    const parisTx: Place = { name: 'Paris', lat: 33.66, lon: -95.55, region: 'Texas', country: 'United States' };
    searchPlaces.mockResolvedValueOnce([paris, parisTx]).mockResolvedValueOnce([]);
    render(<PlaceSearch value={null} onChange={() => {}} />);
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'Pa' } });
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('2 places found'));
    fireEvent.change(input, { target: { value: 'Pzz' } });
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('No places found'));
    const empty = screen.getByRole('option', { name: 'No places found' });
    expect(empty.getAttribute('aria-disabled')).toBe('true');
  });
});
