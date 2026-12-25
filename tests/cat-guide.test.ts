// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { campusCats, catZones } from '../src/cat-data';
import { mountCatGuide } from '../src/cat-guide';

describe('campus cat guide', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  function mount() {
    const root = document.createElement('main');
    document.body.append(root);
    const pause = vi.fn();
    const travel = vi.fn();
    const guide = mountCatGuide(root, pause, travel);
    vi.spyOn(HTMLDialogElement.prototype, 'showModal').mockImplementation(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    });
    return {root, pause, travel, guide};
  }

  it('groups all poster cats and searches names and aliases without losing zone context', () => {
    const {root} = mount();
    const dialog = root.querySelector<HTMLDialogElement>('#cat-guide')!;
    expect(dialog.querySelectorAll('.cg-card[data-cat-id]')).toHaveLength(25);
    expect(dialog.querySelectorAll('.cg-zone')).toHaveLength(Object.keys(catZones).length);
    const input = dialog.querySelector<HTMLInputElement>('.cg-search input')!;
    input.value = '麻雀女儿';
    input.dispatchEvent(new Event('input', {bubbles:true}));
    expect(dialog.querySelectorAll('.cg-card:not([hidden])')).toHaveLength(1);
    expect(dialog.querySelector('.cg-card:not([hidden]) h4')?.textContent).toBe('麻糍');
    expect(dialog.querySelector('.cg-zone:not([hidden]) h3')?.textContent).toContain('教学楼');
    input.value = 'not a campus cat';
    input.dispatchEvent(new Event('input', {bubbles:true}));
    expect(dialog.querySelector('.cg-empty')?.hasAttribute('hidden')).toBe(false);
  });

  it('opens on a named encounter, records only that cat, and routes travel using its cat id', () => {
    const {root, pause, travel, guide} = mount();
    const target = campusCats[0]!;
    guide.open(target.id);
    expect(pause).toHaveBeenCalledOnce();
    expect(root.querySelector('.cg-encounter')?.hasAttribute('hidden')).toBe(false);
    expect(root.querySelector('.cg-encounter-card h4')?.textContent).toBe(target.name);
    expect(root.querySelector('#cg-discovered')?.textContent).toContain('1 / 25');
    guide.markSeen(target.id);
    expect(root.querySelector('#cg-discovered')?.textContent).toContain('1 / 25');
    guide.close();
    root.querySelector<HTMLButtonElement>(`[data-cat-travel="${target.id}"]`)!.click();
    expect(travel).toHaveBeenCalledWith(`cat-${target.id}`);
  });
});
