// @vitest-environment happy-dom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { buildings } from '../src/data';

const { renderedWorld, navigation, worldCreation } = vi.hoisted(() => ({
  navigation: { change: (_mode: 'orbit' | 'walk' | 'fly', _orbiting: boolean) => {} },
  worldCreation: {
    playerCharacter: '',
    loading: undefined as undefined | ((progress: number, stage: string) => void),
  },
  renderedWorld: {
    setEnvironment: vi.fn(), focusBuilding: vi.fn(), setCategory: vi.fn(),
    setPlayerCharacter: vi.fn(),
    setLabels: vi.fn(), overview: vi.fn(), clearSelection: vi.fn(),
    freezeTransition: vi.fn(), stopTransition: vi.fn(), zoom: vi.fn(), dispose: vi.fn(),
    setFreeMode: vi.fn(), toggleOrbit: vi.fn(), pauseNavigation: vi.fn(),
  },
}));
// Keep the real DOM/event flow; GPU behavior has separate environment/geometry tests.
vi.mock('../src/world', () => ({ createWorld: (_host: HTMLElement, callbacks: {
  navigationChange: typeof navigation.change;
  loading?: (progress: number, stage: string) => void;
}, playerCharacter: string) => {
  worldCreation.playerCharacter = playerCharacter;
  worldCreation.loading = callbacks.loading;
  navigation.change = callbacks.navigationChange;
  renderedWorld.setFreeMode.mockImplementation(mode => navigation.change(mode ?? 'orbit',false));
  return renderedWorld;
} }));

const click = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!.click();
const search = (query: string) => {
  const input = document.querySelector<HTMLInputElement>('#building-search')!;
  input.value = query;
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

beforeAll(async () => {
  document.body.innerHTML = '<div id="app"></div>';
  await import('../src/main');
  document.querySelector<HTMLButtonElement>('[data-character="naiwa"]')!.click();
  click('[data-action="begin-experience"]');
  await vi.waitFor(() => expect(document.querySelector('.experience')?.getAttribute('data-ready')).toBe('true'), { timeout: 5000 });
  expect(worldCreation.playerCharacter).toBe('naiwa');
});

describe('campus page integration', () => {
  it('shows live campus loading progress and finishes at one hundred before opening', () => {
    const progress = document.querySelector<HTMLElement>('#loading-progress');
    expect(progress?.getAttribute('role')).toBe('progressbar');
    expect(progress?.getAttribute('aria-busy')).toBe('false');
    expect(progress?.getAttribute('aria-valuenow')).toBe('100');
    expect(document.querySelector('#loading-percent')?.textContent).toBe('100%');
    expect(document.querySelector('#loading-stage')?.textContent).toBe('正在打开校园');
    expect(document.querySelector('.loading-slogan')?.textContent).toContain('校园的故事');
  });

  it('eases the loading progress bar smoothly while waiting and always finishes at 100%', async () => {
    const progress = document.querySelector<HTMLElement>('#loading-progress')!;
    const fill = document.querySelector<HTMLElement>('#loading-progress-fill')!;
    const percent = document.querySelector<HTMLElement>('#loading-percent')!;
    try {
      worldCreation.loading?.(97.4, '正在预热光影');
      expect(fill.style.width).toBe('97.4%');
      expect(percent.textContent).toBe('97.4%');
      expect(progress.getAttribute('aria-valuenow')).toBe('97');
      expect(document.querySelector('#loading-stage')?.textContent).toBe('正在预热光影');
      // 目标不变时进度条会自己缓慢向前蠕进（不再钉死在一个数字上）。
      await vi.waitFor(() => expect(parseFloat(fill.style.width)).toBeGreaterThan(97.4), { timeout: 2000 });
      worldCreation.loading?.(98.6, '正在预热光影');
      // 新目标由 rAF 逐帧缓动追上，而不是瞬间跳过去。
      await vi.waitFor(() => expect(parseFloat(percent.textContent!)).toBeGreaterThan(98.4), { timeout: 2000 });
      expect(parseFloat(fill.style.width)).toBeLessThanOrEqual(99.2);
    } finally {
      worldCreation.loading?.(100, '正在打开校园');
    }
    expect(fill.style.width).toBe('100%');
    expect(percent.textContent).toBe('100%');
    expect(progress.getAttribute('aria-valuenow')).toBe('100');
  });

  it('opens the role switcher and applies a new character without restarting the scene', () => {
    click('#change-character');
    expect(document.querySelector('#character-start-title')?.textContent).toBe('切换校园伙伴');
    expect(document.querySelector<HTMLElement>('#character-start')?.hidden).toBe(false);
    document.querySelector<HTMLButtonElement>('[data-character="juzi"]')!.click();
    expect(renderedWorld.setPlayerCharacter).toHaveBeenCalledWith('juzi');
    expect(document.querySelector<HTMLElement>('#character-start')?.hidden).toBe(true);
  });

  it('enters first person and flight through visible controls, closes panels and exits with Escape', () => {
    click('#building-list [data-building="library"]');
    click('#walk-toggle');
    expect(renderedWorld.setFreeMode).toHaveBeenLastCalledWith('walk');
    expect(document.querySelector('.experience')?.getAttribute('data-navigation')).toBe('walk');
    expect(document.querySelector<HTMLElement>('#detail-panel')!.hidden).toBe(true);
    expect(document.querySelector<HTMLElement>('#free-controls')!.hidden).toBe(false);
    expect(document.querySelector<HTMLElement>('#elevation-pad')!.hidden).toBe(true);
    click('#fly-toggle');
    expect(document.querySelector<HTMLElement>('#elevation-pad')!.hidden).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    expect(renderedWorld.setFreeMode).toHaveBeenLastCalledWith(null);
    expect(document.querySelector<HTMLElement>('#free-controls')!.hidden).toBe(true);
    click('#walk-toggle');
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'/',bubbles:true}));
    expect(document.querySelector('.experience')?.getAttribute('data-navigation')).toBe('orbit');
    expect(document.activeElement?.id).toBe('building-search');
    document.activeElement?.dispatchEvent(new Event('blur'));
  });
  it('shows automatic orbit state and pauses movement before opening a dialog', () => {
    navigation.change('orbit',true);
    expect(document.querySelector('#orbit-toggle')?.textContent).toContain('暂停环绕');
    click('#orbit-toggle');
    expect(renderedWorld.toggleOrbit).toHaveBeenCalled();
    click('[data-action="about"]');
    expect(renderedWorld.pauseNavigation).toHaveBeenCalled();
    click('#about-dialog [data-action="close-dialog"]');
    navigation.change('orbit',false);
  });
  it('keeps plan numbers stable through category filters and ordinary-digit searches', () => {
    expect(document.title).not.toContain('全景');
    expect(document.querySelector('.brand strong')?.textContent).toBe('广东潮州卫生健康职业学院');
    expect(document.querySelector('[data-action="panorama"],[data-panorama],#panorama-tab')).toBeNull();
    click('[data-category="living"]');
    expect(document.querySelector('[data-building="dorm-4"] .building-number')?.textContent).toBe('14');
    search('学生宿舍 4');
    expect(document.querySelectorAll('.building-item')).toHaveLength(1);
    expect(document.querySelector('.building-number')?.textContent).toBe('14');
    click('[data-category="all"]');
    search('实训楼5');
    expect(document.querySelector('.building-item')?.getAttribute('data-building')).toBe('training-5');
    search('运动场');
    expect(document.querySelector('.building-item')?.getAttribute('data-building')).toBe('stadium');
    search('');
  });

  it('links the time bar with sunset and night presets while preserving rain', () => {
    const slider = document.querySelector<HTMLInputElement>('#campus-time');
    expect(slider).not.toBeNull();
    click('#rain-toggle');
    click('#sunset-toggle');
    expect(slider!.value).toBe('18');
    expect(renderedWorld.setEnvironment).toHaveBeenLastCalledWith(expect.objectContaining({ hour: 18, weather: 'rain' }));
    slider!.value = '21.25';
    slider!.dispatchEvent(new Event('input', { bubbles: true }));
    expect(document.querySelector('#time-value')?.textContent).toBe('21:15');
    expect(document.querySelector('#night-toggle')?.getAttribute('aria-pressed')).toBe('true');
    expect(renderedWorld.setEnvironment).toHaveBeenLastCalledWith(expect.objectContaining({ hour: 21.25, weather: 'rain' }));
    click('#rain-toggle');
    click('#day-toggle');
  });

  it('preserves rain when switching time and preserves night when clearing rain', () => {
    click('#rain-toggle');
    click('#night-toggle');
    expect(renderedWorld.setEnvironment).toHaveBeenLastCalledWith(expect.objectContaining({ hour: 22, weather: 'rain' }));
    expect(document.querySelector('#rain-toggle')?.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('#night-toggle')?.getAttribute('aria-pressed')).toBe('true');
    click('#rain-toggle');
    expect(renderedWorld.setEnvironment).toHaveBeenLastCalledWith(expect.objectContaining({ hour: 22, weather: 'clear' }));
    click('#day-toggle');
    expect(renderedWorld.setEnvironment).toHaveBeenLastCalledWith(expect.objectContaining({ hour: 12, weather: 'clear' }));
  });

  it('switches rain and snow exclusively, keeping snow through clock changes until toggled off', () => {
    const snow = document.querySelector<HTMLButtonElement>('#snow-toggle')!;
    const rain = document.querySelector<HTMLButtonElement>('#rain-toggle')!;
    expect(snow.getAttribute('aria-label')).toBe('下雪');
    expect(snow.disabled).toBe(false);
    rain.click();
    snow.click();
    expect(snow.getAttribute('aria-pressed')).toBe('true');
    expect(rain.getAttribute('aria-pressed')).toBe('false');
    expect(document.querySelector('#environment-status')?.textContent).toContain('雪');
    expect(new URLSearchParams(location.search).get('weather')).toBe('snow');
    click('#night-toggle');
    expect(renderedWorld.setEnvironment).toHaveBeenLastCalledWith(expect.objectContaining({ hour: 22, weather: 'snow' }));
    const slider = document.querySelector<HTMLInputElement>('#campus-time')!;
    slider.value = '9.25';
    slider.dispatchEvent(new Event('input'));
    expect(renderedWorld.setEnvironment).toHaveBeenLastCalledWith(expect.objectContaining({ hour: 9.25, weather: 'snow' }));
    rain.click();
    expect(renderedWorld.setEnvironment).toHaveBeenLastCalledWith(expect.objectContaining({ hour: 9.25, weather: 'rain' }));
    expect(snow.getAttribute('aria-pressed')).toBe('false');
    expect(rain.getAttribute('aria-pressed')).toBe('true');
    expect(new URLSearchParams(location.search).has('weather')).toBe(false);
    snow.click();
    snow.click();
    expect(renderedWorld.setEnvironment).toHaveBeenLastCalledWith(expect.objectContaining({ hour: 9.25, weather: 'clear' }));
    expect(snow.getAttribute('aria-pressed')).toBe('false');
    expect(rain.getAttribute('aria-pressed')).toBe('false');
    click('#day-toggle');
  });

  it('updates the clock and lighting while dragging a rotated timebar with a finger', () => {
    const root = document.querySelector<HTMLElement>('.experience')!;
    const slider = document.querySelector<HTMLInputElement>('#campus-time')!;
    root.dataset.forcedLandscape = 'true';
    const bounds = vi.spyOn(slider, 'getBoundingClientRect').mockReturnValue({ top: 200, left: 100, width: 44, height: 262 } as DOMRect);
    click('#rain-toggle');
    slider.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, button: 0, clientX: 122, clientY: 331, cancelable: true }));
    slider.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, clientX: 150, clientY: 391, cancelable: true }));
    expect(document.querySelector('#time-value')?.textContent).toBe('18:00');
    expect(renderedWorld.setEnvironment).toHaveBeenLastCalledWith(expect.objectContaining({ hour: 18, weather: 'rain' }));
    slider.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, clientX: 150, clientY: 451, cancelable: true }));
    expect(document.querySelector('#time-value')?.textContent).toBe('24:00');
    bounds.mockRestore(); root.dataset.forcedLandscape = 'false';
    click('#rain-toggle'); click('#day-toggle');
  });

  it('opens the corresponding captioned photograph for every selectable place', () => {
    for (const building of buildings) {
      click(`#building-list [data-building="${building.id}"]`);
      expect(document.querySelector('#detail-panel h2')?.textContent).toBe(building.name);
      expect(document.querySelector('.detail-photo img')?.getAttribute('src')).toBe(building.image);
      click('.detail-photo');
      expect(document.querySelector('#photo-full')?.getAttribute('src')).toBe(building.image);
      expect(document.querySelector('#photo-caption')?.textContent).toBe(building.photoCaption);
      expect(document.querySelector<HTMLDialogElement>('#photo-dialog')?.open).toBe(true);
      click('#photo-dialog [data-action="close-dialog"]');
    }
  });

  it('still pauses and resumes the tour, then stops it on a manual place selection', () => {
    click('#tour-button');
    expect(document.querySelector('.experience')?.getAttribute('data-tour-status')).toBe('playing');
    click('#tour-button');
    expect(document.querySelector('.experience')?.getAttribute('data-tour-status')).toBe('paused');
    expect(renderedWorld.freezeTransition).toHaveBeenCalled();
    click('#tour-button');
    expect(document.querySelector('.experience')?.getAttribute('data-tour-status')).toBe('playing');
    click('#building-list [data-building="library"]');
    expect(document.querySelector('.experience')?.getAttribute('data-tour-status')).toBe('idle');
  });
});
