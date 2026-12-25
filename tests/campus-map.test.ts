// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountCampusMap } from '../src/campus-map';
import { catSpots } from '../src/cat-spots';
import { walkPlaces } from '../src/walk-places';

function context() {
  const noop = () => {};
  return {
    clearRect: noop, fillRect: noop, beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop,
    ellipse: noop, arc: noop, fill: noop, stroke: noop, save: noop, restore: noop, translate: noop,
    rotate: noop, scale: noop, strokeRect: noop, setTransform: noop, fillText: noop, measureText: () => ({ width: 0 }),
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'round', lineJoin: 'round', font: '', textAlign: 'left', textBaseline: 'alphabetic',
  } as unknown as CanvasRenderingContext2D;
}

afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); });

describe('campus map dialog', () => {
  it('renders every walk destination and all 25 named cats with direct mapping', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context() as any);
    const root = document.createElement('main');
    document.body.append(root);
    const travel = vi.fn();
    const pause = vi.fn(), resume = vi.fn();
    const map = mountCampusMap(root, [], travel, pause, resume);
    map.open();
    expect(root.querySelectorAll('.cm-marker[data-cm-place]')).toHaveLength(walkPlaces.length);
    expect(root.querySelectorAll('.cm-marker[data-cm-cat]')).toHaveLength(catSpots.length);
    expect(root.querySelectorAll('.cm-group:not([hidden])')).toHaveLength(5);
    root.querySelector<HTMLElement>('.cm-group[data-cm-group="sports"]')!.click();
    expect(root.querySelectorAll('.cm-cat:not([hidden])')).toHaveLength(6);
    const cat = root.querySelector<HTMLElement>('.cm-marker[data-cm-cat="xiao-bao"]:not([hidden])')!;
    cat.click();
    expect(root.querySelector('.cm-selected-name')?.textContent).toBe('小豹');
    expect(root.querySelector<HTMLButtonElement>('[data-cm-direct]')?.disabled).toBe(false);
    root.querySelector<HTMLButtonElement>('[data-cm-direct]')!.click();
    expect(travel).toHaveBeenCalledWith('cat-xiao-bao');
    expect(travel).toHaveBeenCalledTimes(1);
    expect(root.querySelector('dialog[open]')).toBeNull();
    map.dispose();
  });

  it('shows a current-position marker, pauses while open, and resumes after close', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context() as any);
    const root = document.createElement('main');
    document.body.append(root);
    const pause = vi.fn(), resume = vi.fn();
    const map = mountCampusMap(root, [], vi.fn(), pause, resume);
    map.update({ x: 151, z: -119 });
    expect(root.querySelector('.cm-current-label')?.textContent).toBe('图书馆');
    map.open();
    expect(pause).toHaveBeenCalledTimes(1);
    const dialog = root.querySelector<HTMLDialogElement>('.cm-dialog')!;
    expect(dialog.open).toBe(true);
    map.close();
    expect(dialog.open).toBe(false);
    await vi.waitFor(()=>expect(resume).toHaveBeenCalledTimes(1));
    map.dispose();
    expect(root.querySelector('.cm-dialog')).toBeNull();
  });

  it('routes every named cat to its authored spot id and every site to its campus destination', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context() as any);
    const root=document.createElement('main');
    document.body.append(root);
    const travel=vi.fn();
    const map=mountCampusMap(root,[],travel);
    for(const zone of ['library','canteen','dorm','sports','teaching'] as const){
      map.open();
      root.querySelector<HTMLElement>(`.cm-marker[data-cm-group="${zone}"]`)!.click();
      for(const spot of catSpots.filter(item=>item.cat.zone===zone)){
        root.querySelector<HTMLElement>(`.cm-marker[data-cm-cat="${spot.cat.id}"]`)!.click();
        root.querySelector<HTMLButtonElement>('[data-cm-direct]')!.click();
        expect(travel).toHaveBeenLastCalledWith(`cat-${spot.cat.id}`);
        map.open();
      }
      map.close();
    }
    map.open();
    for(const place of walkPlaces){
      root.querySelector<HTMLButtonElement>('.cm-tabs [data-cm-tab=places]')!.click();
      root.querySelector<HTMLButtonElement>(`.cm-place-list [data-cm-place="${place.id}"]`)!.click();
      expect(travel).toHaveBeenLastCalledWith(place.id);
      map.open();
    }
    expect(travel).toHaveBeenCalledTimes(catSpots.length+walkPlaces.length);
    map.dispose();
  });
});
