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
    // 新一句立刻换上并播放一次「淡入上浮」CSS 动画：不再先靠定时器把旧句淡出再换字，
    // 这样即使主线程被搭建 / 着色器预热卡住，标语也始终是可见的。
    expect(element.textContent).toBe(LOADING_SLOGANS[1]);
    expect(element.classList.contains('is-switching')).toBe(true);

    vi.advanceTimersByTime(300);
    expect(element.textContent).toBe(LOADING_SLOGANS[1]);
    expect(element.classList.contains('is-switching')).toBe(false);

    vi.advanceTimersByTime(1000);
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
