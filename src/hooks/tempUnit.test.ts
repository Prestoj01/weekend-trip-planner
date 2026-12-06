// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultTempUnit, useTempUnit } from './index';

describe('defaultTempUnit', () => {
  it('uses °F for the US, Liberia and Myanmar', () => {
    expect(defaultTempUnit('en-US')).toBe('F');
    expect(defaultTempUnit('en-LR')).toBe('F');
    expect(defaultTempUnit('my-MM')).toBe('F');
  });

  it('uses °C everywhere else', () => {
    expect(defaultTempUnit('en-GB')).toBe('C');
    expect(defaultTempUnit('de-DE')).toBe('C');
    expect(defaultTempUnit('en')).toBe('C');
  });
});

describe('useTempUnit', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('remembers the chosen unit', () => {
    const { result } = renderHook(() => useTempUnit());
    act(() => result.current[1]('F'));
    expect(result.current[0]).toBe('F');
    expect(localStorage.getItem('wtp:unit')).toBe('F');
  });

  it('still works when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    const { result } = renderHook(() => useTempUnit());
    expect(['C', 'F']).toContain(result.current[0]);
    act(() => result.current[1]('F'));
    expect(result.current[0]).toBe('F');
  });
});
