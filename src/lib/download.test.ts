// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadFile } from './ics';

describe('downloadFile', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('clicks a download link and revokes its URL only after a delay', () => {
    vi.useFakeTimers();
    const create = vi.fn((_b: Blob) => 'blob:test');
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    downloadFile('trip.ics', 'BEGIN:VCALENDAR', 'text/calendar');

    expect(click).toHaveBeenCalledOnce();
    expect(create.mock.calls[0][0].type).toBe('text/calendar');
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(revoke).toHaveBeenCalledWith('blob:test');
  });

  it('accepts a Blob as is', () => {
    const create = vi.fn((_b: Blob) => 'blob:png');
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const png = new Blob(['x'], { type: 'image/png' });
    downloadFile('ticket.png', png);
    expect(create.mock.calls[0][0]).toBe(png);
  });
});
