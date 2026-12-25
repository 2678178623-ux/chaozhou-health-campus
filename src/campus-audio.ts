import { mediaUrl } from './media';

declare const __CAMPUS_MUSIC__: string;
declare const __CAMPUS_SOUNDS__: Partial<Record<CampusEffect, string>>;

type CampusEffect = 'gatling' | 'rocket' | 'collapse' | 'hit' | 'defeat' | 'equip';
type AudioSettings = { musicVolume: number; effectsVolume: number; musicMuted: boolean };

const settingsKey = 'chaozhou-campus-audio';
const soundPaths: Record<CampusEffect, string> = {
  gatling: mediaUrl('/media/campus-gatling.wav'),
  rocket: mediaUrl('/media/campus-rocket.wav'),
  collapse: mediaUrl('/media/campus-collapse.wav'),
  hit: mediaUrl('/media/campus-hit.wav'),
  defeat: mediaUrl('/media/campus-defeat.wav'),
  equip: mediaUrl('/media/campus-equip.wav'),
};
const defaultSettings: AudioSettings = { musicVolume: .42, effectsVolume: .72, musicMuted: false };
let settings = readSettings();
let campusMusic: HTMLAudioElement | undefined;
const soundPools = new Map<CampusEffect, HTMLAudioElement[]>();
const soundPoolCursor = new Map<CampusEffect, number>();

function clampVolume(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
}

function readSettings(): AudioSettings {
  try {
    const stored = JSON.parse(localStorage.getItem(settingsKey) ?? '{}') as Partial<AudioSettings>;
    return {
      musicVolume: clampVolume(stored.musicVolume, defaultSettings.musicVolume),
      effectsVolume: clampVolume(stored.effectsVolume, defaultSettings.effectsVolume),
      musicMuted: stored.musicMuted === true,
    };
  } catch { return { ...defaultSettings }; }
}

function saveSettings() {
  try { localStorage.setItem(settingsKey, JSON.stringify(settings)); } catch { /* Controls still apply for this visit. */ }
}

function applyMusicVolume() {
  if (campusMusic) campusMusic.volume = settings.musicMuted ? 0 : settings.musicVolume;
}

/** Start the user's uploaded sandbox track after a browser gesture. */
export function startCampusMusic() {
  if (typeof window === 'undefined') return;
  if (!campusMusic) {
    campusMusic = new Audio(typeof __CAMPUS_MUSIC__ === 'undefined' ? mediaUrl('/media/campus-music.m4a') : __CAMPUS_MUSIC__);
    campusMusic.loop = true;
    campusMusic.preload = 'auto';
  }
  applyMusicVolume();
  void campusMusic.play().catch(() => undefined);
}

export function playCampusEffect(effect: CampusEffect) {
  if (typeof window === 'undefined' || settings.effectsVolume <= 0 || typeof Audio === 'undefined') return;
  let pool = soundPools.get(effect);
  if (!pool) {
    const source = typeof __CAMPUS_SOUNDS__ === 'undefined' ? soundPaths[effect] : __CAMPUS_SOUNDS__[effect] ?? soundPaths[effect];
    const count = effect === 'gatling' ? 5 : effect === 'hit' ? 5 : 2;
    pool = Array.from({ length: count }, () => {
      const audio = new Audio(source);
      audio.preload = 'auto';
      return audio;
    });
    soundPools.set(effect, pool);
    soundPoolCursor.set(effect, 0);
  }
  const index = soundPoolCursor.get(effect) ?? 0;
  const audio = pool[index];
  soundPoolCursor.set(effect, (index + 1) % pool.length);
  audio.pause();
  audio.currentTime = 0;
  audio.playbackRate = effect === 'hit' ? .95 + Math.random() * .12 : 1;
  audio.volume = (effect === 'hit' ? .78 : 1) * settings.effectsVolume;
  void audio.play().catch(() => undefined);
}

export function mountCampusAudioSettings(parent: HTMLElement) {
  const details = document.createElement('details');
  details.className = 'audio-settings';
  details.innerHTML = `
    <summary aria-label="打开音量设置" title="音量设置"><span aria-hidden="true">♫</span></summary>
    <section class="audio-settings-panel" aria-label="音量设置">
      <strong>音量设置</strong>
      <label class="audio-setting-row"><span>背景音乐 <output data-music-value></output></span>
        <input type="range" min="0" max="100" step="1" data-music-volume aria-label="背景音乐音量" />
      </label>
      <button class="audio-mute-button" type="button" data-music-mute aria-pressed="false">静音音乐</button>
      <label class="audio-setting-row"><span>武器与建筑音效 <output data-effects-value></output></span>
        <input type="range" min="0" max="100" step="1" data-effects-volume aria-label="武器与建筑音效音量" />
      </label>
    </section>`;
  parent.append(details);

  const music = details.querySelector<HTMLInputElement>('[data-music-volume]')!;
  const effects = details.querySelector<HTMLInputElement>('[data-effects-volume]')!;
  const musicValue = details.querySelector<HTMLOutputElement>('[data-music-value]')!;
  const effectsValue = details.querySelector<HTMLOutputElement>('[data-effects-value]')!;
  const mute = details.querySelector<HTMLButtonElement>('[data-music-mute]')!;

  function render() {
    music.value = String(Math.round(settings.musicVolume * 100));
    effects.value = String(Math.round(settings.effectsVolume * 100));
    musicValue.value = `${music.value}%`;
    effectsValue.value = `${effects.value}%`;
    mute.setAttribute('aria-pressed', String(settings.musicMuted));
    mute.textContent = settings.musicMuted ? '取消静音' : '静音音乐';
    applyMusicVolume();
  }

  music.addEventListener('input', () => {
    settings.musicVolume = Number(music.value) / 100;
    render();
    saveSettings();
  });
  effects.addEventListener('input', () => {
    settings.effectsVolume = Number(effects.value) / 100;
    render();
    saveSettings();
  });
  mute.addEventListener('click', () => {
    settings.musicMuted = !settings.musicMuted;
    render();
    saveSettings();
  });
  render();
}
