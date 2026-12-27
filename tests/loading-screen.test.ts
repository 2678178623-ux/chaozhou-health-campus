// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOADING_FINALE, LOADING_SLOGANS, mountLoadingSlogans } from '../src/loading-screen';

afterEach(() => {
  vi.useRealTimers();
});

describe('loading screen slogans', () => {
  it('starts on the school motto and rotates through flowing slogans', () => {
    vi.useFakeTimers();
    const element = document.createElement('small');
    const slogans = mountLoadingSlogans(element, 1000, 300);
    slogans.start();
    expect(element.textContent).toBe(LOADING_SLOGANS[0]);

    vi.advanceTimersByTime(1000);
    // 先淡出，再换句，避免文字在半透明时突然跳变。
    expect(element.classList.contains('is-switching')).toBe(true);
    expect(element.textContent).toBe(LOADING_SLOGANS[0]);

    vi.advanceTimersByTime(300);
    expect(element.textContent).toBe(LOADING_SLOGANS[1]);
    expect(element.classList.contains('is-switching')).toBe(false);

    vi.advanceTimersByTime(1000 + 300);
    expect(element.textContent).toBe(LOADING_SLOGANS[2]);
    slogans.dispose();
  });

  it('settles on the finale and stops rotating once loading finishes', () => {
    vi.useFakeTimers();
    const element = document.createElement('small');
    const slogans = mountLoadingSlogans(element, 1000, 300);
    slogans.start();
    slogans.finish();
    expect(element.textContent).toBe(LOADING_FINALE);
    expect(element.textContent).toContain('校园的故事');
    expect(element.classList.contains('is-finale')).toBe(true);

    vi.advanceTimersByTime(10000);
    expect(element.textContent).toBe(LOADING_FINALE);
  });
});
