import { campusEffectsEnabled, campusEffectsVolume } from './campus-audio';

/**
 * 校园摆渡车音效：上车点喇叭提醒 + 到站「叮咚」响铃。
 * 与 life-street-sound.ts / cat-sound.ts 一致，全部由 WebAudio 即时合成，
 * 不新增音频文件；每次触发创建短命 AudioContext，播完自动关闭。
 * 音量按玩家与车辆的距离衰减，并有节流，避免多辆车同时到站时声音叠成一团。
 */

const HORN_MAX_DISTANCE = 56;
const BELL_MAX_DISTANCE = 68;
const HORN_MIN_GAP = 1100;
const BELL_MIN_GAP = 500;

let lastHornAt = -Infinity;
let lastBellAt = -Infinity;

/** 重进漫游或测试重置时清空节流计时。 */
export function resetShuttleSoundCooldown() {
  lastHornAt = -Infinity;
  lastBellAt = -Infinity;
}

function audioConstructor(): typeof AudioContext | undefined {
  if (typeof window === 'undefined') return undefined;
  const host = window as Window & { webkitAudioContext?: typeof AudioContext };
  return window.AudioContext ?? host.webkitAudioContext;
}

function distanceGain(distance: number, maxDistance: number) {
  if (!Number.isFinite(distance) || distance < 0) return 0;
  if (distance >= maxDistance) return 0;
  return Math.pow(1 - distance / maxDistance, 1.25);
}

function openContext(): AudioContext | null {
  if (!campusEffectsEnabled()) return null;
  const Audio = audioConstructor();
  if (!Audio) return null;
  try { return new Audio(); } catch { return null; }
}

/** 喇叭单响：双音气喇叭（降 E + G 大三度）+ 低频衬底 + 轻微气流噪声。 */
function hornBlip(
  context: AudioContext, output: AudioNode,
  start: number, duration: number, low: number, high: number, level: number,
) {
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(820, start);
  filter.frequency.linearRampToValueAtTime(1650, start + .05);
  filter.frequency.linearRampToValueAtTime(1150, start + duration);
  filter.Q.value = .8;
  const env = context.createGain();
  env.gain.setValueAtTime(.0001, start);
  env.gain.exponentialRampToValueAtTime(level, start + .028);
  env.gain.setValueAtTime(level, start + duration * .72);
  env.gain.exponentialRampToValueAtTime(.0001, start + duration);
  filter.connect(env); env.connect(output);

  for (const [frequency, type, mix] of [
    [low, 'sawtooth', .55], [high, 'sawtooth', .5], [low / 2, 'triangle', .24],
  ] as const) {
    const voice = context.createOscillator();
    voice.type = type;
    voice.frequency.setValueAtTime(frequency * .965, start);
    voice.frequency.exponentialRampToValueAtTime(frequency, start + .045);
    voice.frequency.exponentialRampToValueAtTime(frequency * .99, start + duration);
    const gain = context.createGain();
    gain.gain.value = mix;
    voice.connect(gain); gain.connect(filter);
    voice.start(start); voice.stop(start + duration + .03);
  }

  // 气喇叭起音的气流沙沙声。
  const length = Math.max(1, Math.floor(context.sampleRate * .12));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const noise = context.createBufferSource();
  noise.buffer = buffer;
  const band = context.createBiquadFilter();
  band.type = 'bandpass'; band.frequency.value = 1900; band.Q.value = .9;
  const air = context.createGain();
  air.gain.setValueAtTime(level * .18, start);
  air.gain.exponentialRampToValueAtTime(.0001, start + .12);
  noise.connect(band); band.connect(air); air.connect(output);
  noise.start(start); noise.stop(start + .14);
}

/** 车站响铃：金属泛音「叮—咚」，到站提示。 */
function bellTone(
  context: AudioContext, output: AudioNode,
  start: number, frequency: number, duration: number, level: number,
) {
  const env = context.createGain();
  env.gain.setValueAtTime(.0001, start);
  env.gain.exponentialRampToValueAtTime(level, start + .01);
  env.gain.exponentialRampToValueAtTime(.0001, start + duration);
  env.connect(output);
  for (const [multiple, mix] of [[1, 1], [2.01, .26], [3.02, .1], [4.2, .045]] as const) {
    const voice = context.createOscillator();
    voice.type = 'sine';
    voice.frequency.setValueAtTime(frequency * multiple, start);
    const gain = context.createGain();
    gain.gain.value = mix;
    voice.connect(gain); gain.connect(env);
    voice.start(start); voice.stop(start + duration + .03);
  }
}

/** 摆渡车喇叭提醒（「叭、叭」两短声）；玩家距车超过 56m 或静音时不响。 */
export function playShuttleHorn(distance = 0): boolean {
  const now = Date.now();
  if (now - lastHornAt < HORN_MIN_GAP) return false;
  const attenuation = distanceGain(distance, HORN_MAX_DISTANCE);
  if (attenuation <= .01) return false;
  const context = openContext();
  if (!context) return false;
  lastHornAt = now;
  const t = context.currentTime + .02;
  const output = context.createGain();
  output.gain.value = .95 * attenuation * campusEffectsVolume();
  output.connect(context.destination);
  hornBlip(context, output, t, .19, 311.13, 392, .34);
  hornBlip(context, output, t + .27, .25, 311.13, 392, .38);
  window.setTimeout(() => { void context.close().catch(() => undefined); }, 1400);
  return true;
}

/** 到站响铃（清脆「叮咚」）；玩家距站超过 68m 或静音时不响。 */
export function playShuttleArrivalBell(distance = 0): boolean {
  const now = Date.now();
  if (now - lastBellAt < BELL_MIN_GAP) return false;
  const attenuation = distanceGain(distance, BELL_MAX_DISTANCE);
  if (attenuation <= .01) return false;
  const context = openContext();
  if (!context) return false;
  lastBellAt = now;
  const t = context.currentTime + .02;
  const output = context.createGain();
  output.gain.value = .85 * attenuation * campusEffectsVolume();
  output.connect(context.destination);
  bellTone(context, output, t, 1318.51, .62, .25);        // 叮（E6）
  bellTone(context, output, t + .26, 987.77, .85, .24);   // 咚（B5）
  bellTone(context, output, t + .26, 493.88, .6, .06);    // 低八度衬底
  window.setTimeout(() => { void context.close().catch(() => undefined); }, 1600);
  return true;
}
