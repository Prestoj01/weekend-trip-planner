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
});
