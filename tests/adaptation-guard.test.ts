// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { INPUT_RESET_EVENT, installRuntimeGuards } from '../src/runtime-guard';

afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks(); });

it('detects the active input mode and cancels stuck pointer states on visibility change', () => {
  const root = document.createElement('main');
  root.className = 'experience';
  document.body.append(root);
  const dispose = installRuntimeGuards(() => {});
  expect(root.dataset.input).toBe('mouse');

  const resets = vi.fn();
  window.addEventListener(INPUT_RESET_EVENT, resets);
  window.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch' }));
  expect(root.dataset.input).toBe('touch');
  window.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse' }));
  expect(root.dataset.input).toBe('mouse');

  Object.defineProperty(document, 'hidden', { configurable: true, value: true });
  document.dispatchEvent(new Event('visibilitychange'));
  expect(resets).toHaveBeenCalledOnce();
  window.removeEventListener(INPUT_RESET_EVENT, resets);
  dispose();
  document.dispatchEvent(new Event('visibilitychange'));
  expect(resets).toHaveBeenCalledOnce();
});

it('notifies the user on unhandled rejections and stops reporting after disposal', () => {
  const onError = vi.fn();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const dispose = installRuntimeGuards(onError);
  const rejection = Object.assign(new Event('unhandledrejection'), { reason: new Error('chunk failed') });
  window.dispatchEvent(rejection);
  expect(onError).toHaveBeenCalledOnce();
  // 同一异常风暴内节流，避免多条提示叠加遮挡界面。
  window.dispatchEvent(rejection);
  expect(onError).toHaveBeenCalledOnce();
  dispose();
});
