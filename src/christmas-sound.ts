import { CHRISTMAS_TREE_SPOTS, type ChristmasTreeSpot } from './christmas-tree';

/**
 * 圣诞树专属音效：靠近时**持续循环**「铃儿响叮当」，只要人还在树旁就不中断。
 * 全部由 WebAudio 即时合成，不新增音频文件；写法与 cat-sound.ts /
 * life-street-sound.ts 一致。
 *
 * - 单棵树：轻快的铃铛短句（E E E— · E E E— · E G C D E—）循环。
 * - 两棵圣诞树靠得足够近、音效范围重叠时：自动升为双声部版本（高八度叠加 +
 *   低音铺底 + 完整乐句），在下一乐句边界平滑切换，不切断当前音符。
 * - 持续铃床 + 提前 0.55s 的定时调度器保证乐句衔接与低帧率下都不断音；
 *   只有真正走远（超出滞回带）或离开漫游模式时才淡出停止。
 */
export type ChristmasChimeCue = 'single' | 'duo';

const CHIME_ENTER_RADIUS = 10.5;
const CHIME_LEAVE_MARGIN = 3.5;
const BEAT = .235;
const PHRASE_BEATS = 15;
const PHRASE_SECONDS = PHRASE_BEATS * BEAT;
const LOOKAHEAD = .55;
const TICK_MS = 70;
const MASTER_GAIN = .72;
const E5 = 659.25, G5 = 783.99, C5 = 523.25, D5 = 587.33;

/** 铃儿响叮当：每项为 [频率, 拍数, 起始拍]。 */
const PHRASE: readonly (readonly [number, number, number])[] = [
  [E5, 1, 0], [E5, 1, 1], [E5, 2, 2],
  [E5, 1, 4], [E5, 1, 5], [E5, 2, 6],
  [E5, 1, 8], [G5, 1, 9], [C5, 1, 10], [D5, 1, 11], [E5, 3, 12],
];

function audioConstructor(): typeof AudioContext | undefined {
  if (typeof window === 'undefined') return undefined;
  const host = window as Window & { webkitAudioContext?: typeof AudioContext };
  return window.AudioContext ?? host.webkitAudioContext;
}

/** 平滑改写增益包络，尽量保住自动化曲线当前值，避免淡入淡出时跳变。 */
function rampGain(param: AudioParam, now: number, target: number, seconds: number) {
  const hold = param as AudioParam & { cancelAndHoldAtTime?: (time: number) => AudioParam };
  if (typeof hold.cancelAndHoldAtTime === 'function') hold.cancelAndHoldAtTime(now);
  else {
    param.cancelScheduledValues?.(now);
    param.setValueAtTime(Math.max(param.value, .0001), now);
  }
  param.exponentialRampToValueAtTime(Math.max(target, .0001), now + seconds);
}

/** 铃铛音：基频 + 三个非谐泛音，短促起音后自然衰减。 */
function bell(context: AudioContext, output: AudioNode, when: number, frequency: number, duration: number, volume: number) {
  const env = context.createGain();
  env.gain.setValueAtTime(.0001, when);
  env.gain.exponentialRampToValueAtTime(volume, when + .012);
  env.gain.exponentialRampToValueAtTime(.0001, when + duration);
  env.connect(output);
  for (const [multiple, level] of [[1, 1], [2.01, .28], [3.02, .1], [4.2, .045]] as const) {
    const voice = context.createOscillator();
    voice.type = 'sine';
    voice.frequency.setValueAtTime(frequency * multiple, when);
    const mix = context.createGain();
    mix.gain.value = level;
    voice.connect(mix); mix.connect(env);
    voice.start(when); voice.stop(when + duration + .03);
  }
}

/** 雪橇铃：一拍一簇的高频沙沙声。 */
function sparkle(context: AudioContext, output: AudioNode, when: number, volume: number) {
  const duration = .085;
  const length = Math.max(1, Math.floor(context.sampleRate * duration));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 1.6);
  const source = context.createBufferSource();
  source.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(5600 + Math.random() * 1400, when);
  filter.Q.value = 1.1;
  const level = context.createGain();
  level.gain.setValueAtTime(volume, when);
  source.connect(filter); filter.connect(level); level.connect(output);
  source.start(when);
}

/** 柔和低音铺底（仅双声部版本）。 */
function pad(context: AudioContext, output: AudioNode, when: number, duration: number, frequency: number, volume: number) {
  const voice = context.createOscillator();
  voice.type = 'sine';
  voice.frequency.setValueAtTime(frequency, when);
  const level = context.createGain();
  level.gain.setValueAtTime(.0001, when);
  level.gain.exponentialRampToValueAtTime(volume, when + .18);
  level.gain.exponentialRampToValueAtTime(.0001, when + duration);
  voice.connect(level); level.connect(output);
  voice.start(when); voice.stop(when + duration + .04);
}

/** 在绝对时间 from 起排一整遍乐句；单/双声部共用同一节拍网格。 */
function schedulePhrase(context: AudioContext, output: AudioNode, cue: ChristmasChimeCue, from: number) {
  const duo = cue === 'duo';
  for (const [frequency, beats, offsetBeats] of PHRASE) {
    const start = from + offsetBeats * BEAT;
    const duration = Math.max(.3, beats * BEAT * .95);
    bell(context, output, start, frequency, duration, .15);
    if (duo) bell(context, output, start, frequency * 2, duration * .8, .045);
  }
  for (let beat = 0; beat < PHRASE_BEATS; beat++) {
    sparkle(context, output, from + beat * BEAT + (duo && beat % 2 ? BEAT * .5 : 0), beat % 2 === 0 ? .085 : .055);
  }
  if (duo) {
    for (const [frequency, volume] of [[261.63, .05], [329.63, .04], [392, .035]] as const) pad(context, output, from, 1.85, frequency, volume);
    for (const [frequency, volume] of [[261.63, .05], [329.63, .04], [392, .035], [523.25, .025]] as const) pad(context, output, from + 1.88, 1.7, frequency, volume);
  }
}

/** 一次性短句（兼容既有调用与单测；常驻播放请用 createChristmasChimeLoop）。 */
export function playChristmasTreeChime(cue: ChristmasChimeCue = 'single'): boolean {
  const Audio = audioConstructor();
  if (!Audio) return false;
  let context: AudioContext;
  try { context = new Audio(); } catch { return false; }
  const now = context.currentTime;
  const output = context.createGain();
  output.gain.value = MASTER_GAIN;
  output.connect(context.destination);
  schedulePhrase(context, output, cue, now + .02);
  void context.resume().catch(() => undefined);
  window.setTimeout(() => { void context.close().catch(() => undefined); }, cue === 'duo' ? 4400 : 2500);
  return true;
}

export type ChristmasChimeLoop = {
  start(cue: ChristmasChimeCue): boolean;
  setCue(cue: ChristmasChimeCue): void;
  stop(): void;
  readonly active: boolean;
  dispose(): void;
};

/**
 * 常驻循环播放器：进入时启动，只要 stay active 就按乐句连续排音；
 * 独立 setInterval 调度（不依赖渲染帧），即使软渲染掉帧也不会断音。
 */
export function createChristmasChimeLoop(): ChristmasChimeLoop {
  let context: AudioContext | null = null;
  let master: GainNode | null = null;
  let bed: OscillatorNode[] = [];
  let timer: ReturnType<typeof setInterval> | null = null;
  let nextPhrase = 0;
  let cue: ChristmasChimeCue = 'single';
  let active = false;

  function stopBed() {
    for (const osc of bed) { try { osc.stop(); } catch { /* already stopped */ } }
    bed = [];
  }

  function startBed(ctx: AudioContext, output: GainNode) {
    // 极轻的高音铃床，让乐句首尾相接处也始终有连续铃声。
    for (const [frequency, level] of [[1318.5, .008], [1975.5, .005]] as const) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(frequency, ctx.currentTime);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(level, ctx.currentTime);
      osc.connect(gain); gain.connect(output);
      osc.start(ctx.currentTime);
      bed.push(osc);
    }
  }

  function schedule() {
    if (!active || !context || !master || (typeof document !== 'undefined' && document.hidden)) return;
    if (context.state === 'suspended') void context.resume().catch(() => undefined);
    // 低帧率下可能已经落后很多，先对齐到当前时间，避免一次性补排大量历史音符。
    if (nextPhrase < context.currentTime - PHRASE_SECONDS) nextPhrase = context.currentTime + .02;
    while (nextPhrase < context.currentTime + LOOKAHEAD) {
      schedulePhrase(context, master, cue, nextPhrase);
      nextPhrase += PHRASE_SECONDS;
    }
  }

  function onVisibility() {
    if (!context) return;
    if (document.hidden) void context.suspend().catch(() => undefined);
    else if (active) { void context.resume().catch(() => undefined); schedule(); }
  }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);

  return {
    start(nextCue: ChristmasChimeCue) {
      const Audio = audioConstructor();
      if (!Audio) return false;
      if (!context || context.state === 'closed') {
        try { context = new Audio(); } catch { return false; }
        master = context.createGain();
        master.gain.setValueAtTime(.0001, context.currentTime);
        master.connect(context.destination);
      }
      const ctx = context, out = master!;
      if (active && cue === nextCue) return true;
      active = true;
      cue = nextCue;
      rampGain(out.gain, ctx.currentTime, MASTER_GAIN, .18);
      if (!bed.length) startBed(ctx, out);
      if (nextPhrase < ctx.currentTime) nextPhrase = ctx.currentTime + .02;
      if (timer === null) timer = setInterval(schedule, TICK_MS);
      schedule();
      void ctx.resume().catch(() => undefined);
      return true;
    },
    setCue(nextCue: ChristmasChimeCue) {
      if (cue === nextCue) return;
      cue = nextCue;
      // 已排队音符照常播完，从下一乐句边界无缝升级 / 降级声部，绝不中断。
    },
    stop() {
      active = false;
      if (timer !== null) { clearInterval(timer); timer = null; }
      if (!context || !master) return;
      rampGain(master.gain, context.currentTime, .0001, .28);
      const ctx = context, out = master;
      window.setTimeout(() => {
        if (active) return;
        stopBed();
        try { void out.disconnect(); } catch { /* already disconnected */ }
        void ctx.suspend().catch(() => undefined);
      }, 340);
    },
    get active() { return active; },
    dispose() {
      active = false;
      if (timer !== null) { clearInterval(timer); timer = null; }
      stopBed();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
      if (context) void context.close().catch(() => undefined);
      context = null; master = null; nextPhrase = 0;
    },
  };
}

let sharedLoop: ChristmasChimeLoop | undefined;
function defaultLoop(): ChristmasChimeLoop {
  if (!sharedLoop) sharedLoop = createChristmasChimeLoop();
  return sharedLoop;
}

interface ChimeZone {
  x: number;
  z: number;
  scale: number;
  inside: boolean;
}

export type ChristmasChimeController =
  | ((cue: ChristmasChimeCue) => unknown)
  | {
      start(cue: ChristmasChimeCue): unknown;
      setCue?(cue: ChristmasChimeCue): unknown;
      stop?(): unknown;
    };

/**
 * 靠近判定（滞回）：进入 `10.5m × scale` 半径开始**持续播放**；留在半径或
 * 外侧 `3.5m` 滞回带内都不中断，只有真正走远到带外才淡出停止。
 * 若同时进入两棵相邻树的音效范围，自动升为双声部版本（不重头播放）。
 */
export function createChristmasTreeChime(
  spots: readonly ChristmasTreeSpot[] = CHRISTMAS_TREE_SPOTS,
  controller: ChristmasChimeController = defaultLoop(),
) {
  const zones: ChimeZone[] = spots.map(spot => ({ x: spot.x, z: spot.z, scale: spot.scale ?? 1, inside: false }));
  const loop = typeof controller === 'function' ? undefined : controller;
  const trigger = typeof controller === 'function' ? controller : (cue: ChristmasChimeCue) => loop!.start(cue);
  let currentCue: ChristmasChimeCue | null = null;
  return {
    step(x: number, z: number): ChristmasChimeCue | null {
      let inside = 0;
      let entered = false;
      for (const zone of zones) {
        const enter = CHIME_ENTER_RADIUS * zone.scale;
        const leave = enter + CHIME_LEAVE_MARGIN;
        const dx = x - zone.x, dz = z - zone.z;
        const distanceSquared = dx * dx + dz * dz;
        if (!zone.inside) {
          if (distanceSquared <= enter * enter) { zone.inside = true; entered = true; }
        } else if (distanceSquared > leave * leave) {
          zone.inside = false;
        }
        if (zone.inside) inside++;
      }
      const cue: ChristmasChimeCue = inside >= 2 ? 'duo' : 'single';
      if (entered) {
        trigger(cue);
        currentCue = cue;
        return cue;
      }
      if (inside > 0) {
        // 仍在任意圣诞树附近：维持当前持续声，重叠时平滑升级声部。
        if (currentCue !== cue) { loop?.setCue?.(cue); currentCue = cue; }
        return null;
      }
      if (currentCue !== null) { loop?.stop?.(); currentCue = null; }
      return null;
    },
    reset() {
      for (const zone of zones) zone.inside = false;
      if (currentCue !== null) { loop?.stop?.(); currentCue = null; }
    },
  };
}

export type ChristmasTreeChime = ReturnType<typeof createChristmasTreeChime>;
