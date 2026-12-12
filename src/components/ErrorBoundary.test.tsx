// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from './ErrorBoundary';

let shouldThrow = true;
function Flaky() {
  if (shouldThrow) throw new Error('Kaboom');
  return <p>All good</p>;
}

describe('ErrorBoundary', () => {
  afterEach(() => {
    cleanup();
    shouldThrow = true;
    vi.restoreAllMocks();
  });

  it('shows a friendly screen instead of a blank page, and recovers on retry', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <Flaky />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert').textContent).toContain('Well, that went off the rails.');
    expect(screen.getByText('Kaboom')).toBeTruthy();

    shouldThrow = false;
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Try again' })));
    expect(screen.getByText('All good')).toBeTruthy();
  });

  it('can send the visitor home', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onHome = vi.fn();
    render(
      <ErrorBoundary onHome={onHome}>
        <Flaky />
      </ErrorBoundary>,
    );
    shouldThrow = false;
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Back to my trips' })));
    expect(onHome).toHaveBeenCalled();
    expect(screen.getByText('All good')).toBeTruthy();
  });

  it('downloads a backup of the saved trips', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const create = vi.fn((_b: Blob) => 'blob:backup');
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    localStorage.setItem('wtp:trips:v1', '[]');
    render(
      <ErrorBoundary>
        <Flaky />
      </ErrorBoundary>,
    );
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Download a backup of my trips' })));
    expect(click).toHaveBeenCalledOnce();
    expect(create.mock.calls[0][0].type).toBe('application/json');
    expect(screen.queryByText(/Couldn't read your saved trips/)).toBeNull();
  });

  it('says so when storage is blocked instead of doing nothing', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    render(
      <ErrorBoundary>
        <Flaky />
      </ErrorBoundary>,
    );
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Download a backup of my trips' })));
    expect(screen.getByText(/Couldn't read your saved trips/)).toBeTruthy();
  });
});
