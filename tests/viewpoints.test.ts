// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { frameViewpoint, viewpoints } from '../src/viewpoints';

describe('aerial camera framing', () => {
  it('preserves each authored wide shot and backs away along its sightline on phones', () => {
    expect(new Set(viewpoints.map(view => view.id)).size).toBe(viewpoints.length);
    for (const view of viewpoints) {
      const wide = frameViewpoint(view, 16 / 9);
      expect(wide).toEqual({ position: view.position, target: view.target });
      const portrait = frameViewpoint(view, 390 / 844);
      expect(portrait.target).toEqual(view.target);
      const target = new Vector3(...view.target);
      const offset = new Vector3(...wide.position).sub(target);
      const phoneOffset = new Vector3(...portrait.position).sub(target);
      expect(phoneOffset.length()).toBeGreaterThan(offset.length());
      expect(phoneOffset.length()).toBeLessThanOrEqual(offset.length() * 2.1 + 1e-8);
      expect(phoneOffset.normalize().dot(offset.normalize())).toBeCloseTo(1, 10);
    }
  });

  it('keeps the campus-wide stadium view and adds the low sunset sideline composition from the aerial reference', () => {
    const overview = viewpoints.find(view => view.id === 'stadium')!;
    const sideline = viewpoints.find(view => view.id === 'stadium-evening')!;
    expect(overview.title).toBe('田径场与看台');
    expect(overview.position[1]).toBeGreaterThan(100);
    expect(sideline.title).toBe('绿茵与看台·暮色');
    expect(sideline.position[1]).toBeLessThan(8);
    expect(sideline.hour).toBeGreaterThanOrEqual(18);
    expect(sideline.hour).toBeLessThan(20);
    expect(sideline.position[0]).toBeGreaterThan(sideline.target[0]);
    expect(frameViewpoint(sideline, 390 / 844).position[1]).toBeGreaterThan(-1);
  });

  it('offers a wider entrance-axis composition while preserving the close reference shot', () => {
    const close = viewpoints.find(view => view.id === 'gate')!;
    const context = viewpoints.find(view => view.id === 'gate-context')!;
    const distance = (view: typeof close) => new Vector3(...view.position).distanceTo(new Vector3(...view.target));
    expect(context.title).toBe('校名石入口·全轴线');
    expect(context.position[2]).toBeGreaterThan(close.position[2]);
    expect(distance(context)).toBeGreaterThan(distance(close));
    expect(context.hour).toBeGreaterThanOrEqual(16);
    expect(context.hour).toBeLessThan(18);
  });
});

const world = vi.hoisted(() => ({
  setEnvironment: vi.fn(), showShot: vi.fn(), setLabels: vi.fn(), clearSelection: vi.fn(),
  overview: vi.fn(), focusBuilding: vi.fn(), dispose: vi.fn(),
}));
let loseContext: () => void;
vi.mock('../src/world', () => ({
  createWorld: (_host: HTMLElement, callbacks: { contextLost: () => void }) => {
    loseContext = callbacks.contextLost;
    return world;
  },
}));

const click = (action: string) => document.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!.click();
const query = () => new URLSearchParams(location.search);

describe('aerial camera controls', () => {
  async function openCampus(url: string) {
    vi.resetModules();
    vi.useFakeTimers();
    // Each page registers its own document-level keyboard and click handlers.
    vi.stubGlobal('document', document.implementation.createHTMLDocument());
    history.replaceState({}, '', url);
    document.body.innerHTML = '<div id="app"></div>';
    await import('../src/main');
    const root = document.querySelector<HTMLElement>('.experience')!;
    if (!document.querySelector<HTMLElement>('#character-start')!.hidden) click('begin-experience');
    await vi.waitFor(() => expect(root.dataset.renderMode).toBe('3d'), { timeout: 5000 });
    return root;
  }

  afterEach(() => {
    window.dispatchEvent(new Event('pagehide'));
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('opens a shared night shot, wraps in both directions and keeps the picker and URL in sync', async () => {
    const root = await openCampus('/?v=demo&shot=night#campus');
    const picker = document.querySelector<HTMLSelectElement>('#shot-select')!;
    expect(root.classList.contains('shot-mode')).toBe(true);
    expect(root.dataset.time).toBe('night');
    expect(world.showShot).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'night' }));
    expect(world.setLabels).toHaveBeenLastCalledWith(false);
    click('shot-next');
    expect(query().get('shot')).toBe('library');
    expect(picker.value).toBe('0');
    click('shot-prev');
    expect(query().get('shot')).toBe('night');
    expect(picker.selectedIndex).toBe(viewpoints.length - 1);
    expect([...picker.options].map(option => option.textContent)).toEqual(viewpoints.map(view => view.title));
    for (const [index, view] of viewpoints.entries()) {
      picker.value = String(index);
      picker.dispatchEvent(new Event('change'));
      expect(world.showShot).toHaveBeenLastCalledWith(view);
      expect(world.setEnvironment).toHaveBeenLastCalledWith(expect.objectContaining({ hour: view.hour, weather: 'clear' }));
      expect(query().get('shot')).toBe(view.id);
    }
    click('shot-exit');
    expect(location.search + location.hash).toBe('?v=demo#campus');
    expect(world.showShot).toHaveBeenLastCalledWith(null);
    expect(world.setLabels).toHaveBeenLastCalledWith(true);
    expect(world.overview).toHaveBeenCalledOnce();
  });

  it('ignores stale links, stops touring and restores custom weather, time and hidden labels on Escape', async () => {
    const root = await openCampus('/?shot=unknown');
    expect(world.showShot).not.toHaveBeenCalled();
    click('labels');
    click('rain');
    const slider = document.querySelector<HTMLInputElement>('#campus-time')!;
    slider.value = '16.25';
    slider.dispatchEvent(new Event('input'));
    click('tour');
    expect(root.dataset.tourStatus).toBe('playing');
    click('shots');
    expect(root.dataset.tourStatus).toBe('idle');
    expect(root.dataset.selectedBuilding).toBeUndefined();
    expect(document.querySelector<HTMLElement>('#detail-panel')!.hidden).toBe(true);
    expect(root.dataset.weather).toBe('clear');
    for (const period of ['sunset', 'night', 'day']) {
      click('shot-time');
      expect(root.dataset.time).toBe(period);
    }
    click('shot-next');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(root.classList.contains('shot-mode')).toBe(false);
    expect(document.querySelector<HTMLElement>('.shot-controls')!.hidden).toBe(true);
    expect(query().has('shot')).toBe(false);
    expect(world.setLabels).toHaveBeenLastCalledWith(false);
    expect(world.setEnvironment).toHaveBeenLastCalledWith(expect.objectContaining({ hour: 16.25, weather: 'rain' }));
    expect(slider.value).toBe('16.25');
  });

  it.each(['library', 'night'])('opens a shared snowy %s shot and keeps snow through time and viewpoint changes', async id => {
    const root = await openCampus('/?shot=' + id + '&weather=snow&v=demo#campus');
    const view = viewpoints.find(v => v.id === id)!;
    expect(world.setEnvironment).toHaveBeenLastCalledWith(expect.objectContaining({ hour: view.hour, weather: 'snow' }));
    expect(world.showShot).toHaveBeenLastCalledWith(view);
    expect(document.querySelector('[data-action="shot-snow"]')?.getAttribute('aria-pressed')).toBe('true');
    click('shot-time');
    expect(root.dataset.weather).toBe('snow');
    click('shot-next');
    expect(root.dataset.weather).toBe('snow');
    expect(query().get('weather')).toBe('snow');
    click('shot-exit');
    expect(world.setEnvironment).toHaveBeenLastCalledWith(expect.objectContaining({ hour: 12, weather: 'snow' }));
    expect(location.search + location.hash).toBe('?weather=snow&v=demo#campus');
  });

  it('opens snowy overview links and restores the original weather after in-shot changes', async () => {
    const root = await openCampus('/?weather=snow');
    expect(root.dataset.weather).toBe('snow');
    expect(world.showShot).not.toHaveBeenCalled();
    click('sunset');
    click('shots');
    expect(root.dataset.weather).toBe('snow');
    click('shot-snow');
    expect(root.dataset.weather).toBe('clear');
    expect(query().has('weather')).toBe(false);
    click('shot-exit');
    expect(world.setEnvironment).toHaveBeenLastCalledWith(expect.objectContaining({ hour: 18, weather: 'snow' }));
    expect(query().get('weather')).toBe('snow');
    click('snow');
    click('shots');
    click('shot-snow');
    click('shot-prev');
    expect(world.setEnvironment).toHaveBeenLastCalledWith(expect.objectContaining({ hour: 21, weather: 'snow' }));
    expect(query().get('weather')).toBe('snow');
    click('shot-exit');
    expect(world.setEnvironment).toHaveBeenLastCalledWith(expect.objectContaining({ hour: 18, weather: 'clear' }));
    expect(location.search).toBe('');
  });

  it('releases the full-screen camera UI when WebGL is lost during a shot', async () => {
    const root = await openCampus('/?shot=library&weather=snow');
    expect(root.classList.contains('shot-mode')).toBe(true);
    loseContext();
    expect(world.dispose).toHaveBeenCalledOnce();
    expect(root.dataset.renderMode).toBe('aerial');
    expect(root.dataset.weather).toBe('clear');
    expect(document.querySelector<HTMLButtonElement>('#snow-toggle')!.disabled).toBe(true);
    expect(root.classList.contains('shot-mode')).toBe(false);
    expect(document.querySelector<HTMLElement>('#fallback-view')!.hidden).toBe(false);
    expect(query().has('shot')).toBe(false);
    expect(world.overview).not.toHaveBeenCalled();
  });
});
