// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { bindTimeSlider } from '../src/time-slider';

function setup(rotated = true) {
  const root = document.createElement('main');
  root.dataset.forcedLandscape = String(rotated);
  const input = document.createElement('input');
  input.type = 'range'; input.min = '0'; input.max = '24'; input.step = '.25'; input.value = '12';
  root.append(input); document.body.append(root);
  input.getBoundingClientRect = () => ({ left: 100, top: 200, width: rotated ? 44 : 262, height: rotated ? 262 : 44 }) as DOMRect;
  input.setPointerCapture = vi.fn();
  input.hasPointerCapture = vi.fn(() => true);
  input.releasePointerCapture = vi.fn();
  const changed = vi.fn(); input.addEventListener('input', changed);
  const dispose = bindTimeSlider(input, root);
  const pointer = (type: string, x: number, y: number, id = 1) => {
    const event = new PointerEvent(type, { clientX: x, clientY: y, pointerId: id, button: 0, pointerType: 'touch', bubbles: true, cancelable: true });
    input.dispatchEvent(event); return event;
  };
  return { input, root, pointer, changed, dispose };
}

describe('time slider touch dragging', () => {
  it('follows the visible rotated track, captures the touch and reaches both endpoints', () => {
    const { input, pointer, changed, dispose } = setup();
    expect(pointer('pointerdown', 122, 211).defaultPrevented).toBe(true);
    expect(input.value).toBe('0');
    expect(input.setPointerCapture).toHaveBeenCalledWith(1);
    pointer('pointermove', 150, 331); expect(input.value).toBe('12');
    pointer('pointermove', 150, 391); expect(input.value).toBe('18');
    pointer('pointermove', 150, 500); expect(input.value).toBe('24');
    pointer('pointerup', 150, 451);
    expect(input.releasePointerCapture).toHaveBeenCalledWith(1);
    const count = changed.mock.calls.length;
    pointer('pointermove', 150, 211); expect(changed).toHaveBeenCalledTimes(count);
    dispose();
  });
  it('uses horizontal movement in ordinary landscape and ignores a second finger', () => {
    const { input, pointer, changed, dispose } = setup(false);
    pointer('pointerdown', 231, 222); expect(input.value).toBe('12');
    pointer('pointerdown', 351, 222, 2);
    pointer('pointermove', 351, 222, 2); expect(input.value).toBe('12');
    pointer('pointercancel', 351, 222, 2);
    pointer('pointermove', 291, 222); expect(input.value).toBe('18');
    const count = changed.mock.calls.length;
    pointer('pointermove', 291, 224); expect(changed).toHaveBeenCalledTimes(count);
    pointer('pointerup', 351, 222); expect(input.value).toBe('24');
    dispose();
  });
  it('clears a drag on cancellation, rotation and disposal, and leaves keyboard input available', () => {
    const { input, pointer, dispose } = setup();
    pointer('pointerdown', 122, 331);
    pointer('pointercancel', 122, 331);
    pointer('pointermove', 122, 451); expect(input.value).toBe('12');
    pointer('pointerdown', 122, 331);
    window.dispatchEvent(new Event('campus-layout'));
    pointer('pointermove', 122, 451); expect(input.value).toBe('12');
    expect(input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }))).toBe(true);
    dispose(); pointer('pointerdown', 122, 451); expect(input.value).toBe('12');
  });
});
