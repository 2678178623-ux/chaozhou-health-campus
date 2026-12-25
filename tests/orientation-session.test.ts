// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLandscapeBrowsing } from '../src/orientation';

function setup() {
  const root = document.createElement('main');
  const button = document.createElement('button'); button.innerHTML = '<span>横屏浏览</span>';
  const guide = document.createElement('div'); root.append(button, guide);
  const controller = createLandscapeBrowsing(root, button, guide, () => {});
  return { root, button, controller };
}
afterEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); });

describe('landscape choice across page reloads', () => {
  it('restores the chosen landscape mode and remembers an explicit exit', () => {
    Object.defineProperties(window, { innerWidth: { configurable: true, value: 390 }, innerHeight: { configurable: true, value: 844 } });
    const first = setup(); first.controller.toggle(); first.controller.dispose();
    const restored = setup();
    expect(restored.root.dataset.forcedLandscape).toBe('true');
    expect(restored.button.getAttribute('aria-pressed')).toBe('true');
    restored.controller.exit(); restored.controller.dispose();
    const exited = setup();
    expect(exited.root.dataset.forcedLandscape).toBe('false');
    exited.controller.dispose();
  });
  it('continues switching when the browser blocks session storage', () => {
    vi.spyOn(sessionStorage, 'getItem').mockImplementation(() => { throw new Error('Storage blocked'); });
    vi.spyOn(sessionStorage, 'setItem').mockImplementation(() => { throw new Error('Storage blocked'); });
    const { root, controller } = setup();
    expect(() => controller.toggle()).not.toThrow();
    expect(root.dataset.landscapeBrowsing).toBe('true');
    expect(() => controller.exit()).not.toThrow();
    expect(root.dataset.landscapeBrowsing).toBe('false');
    controller.dispose();
  });
});
