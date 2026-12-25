// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';

it('keeps place photographs usable in aerial fallback without offering simulated weather', async () => {
  history.replaceState({}, '', '/?view=aerial&weather=snow');
  document.body.innerHTML = '<div id="app"></div>';
  await import('../src/main');
  await vi.waitFor(() => expect(document.querySelector('.experience')?.getAttribute('data-ready')).toBe('true'));
  expect(document.querySelector('.experience')?.getAttribute('data-render-mode')).toBe('aerial');
  expect(document.querySelector('.experience')?.getAttribute('data-weather')).toBe('clear');
  expect(document.querySelector('#snow-toggle')?.getAttribute('aria-pressed')).toBe('false');
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-environment]')) expect(button.disabled).toBe(true);
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-navigation-control]')) expect(button.disabled).toBe(true);
  document.querySelector<HTMLButtonElement>('#building-list [data-building="library"]')!.click();
  document.querySelector<HTMLButtonElement>('.detail-photo')!.click();
  expect(document.querySelector<HTMLDialogElement>('#photo-dialog')?.open).toBe(true);
  expect(document.querySelector('#photo-full')?.getAttribute('src')).toBe('/media/library-forecourt-real.webp');
});
