// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { CHRISTMAS_TREE_SPOTS } from '../src/christmas-tree';
import {
  createChristmasChimeLoop, createChristmasTreeChime, playChristmasTreeChime,
  type ChristmasChimeCue,
} from '../src/christmas-sound';

class FakeParam {
  value = 0;
  setValueAtTime(value: number) { this.value = value; return this; }
  exponentialRampToValueAtTime(value: number) { this.value = value; return this; }
  cancelScheduledValues() { return this; }
  cancelAndHoldAtTime() { return this; }
}
class FakeNode { connect() { return this; } disconnect() { return this; } }
class FakeAudioContext {
  static oscillators = 0;
  static instances = 0;
  get currentTime() { return Date.now() / 1000; }
  sampleRate = 8000;
  state: AudioContextState = 'running';
  destination = new FakeNode();
  constructor() { FakeAudioContext.instances++; }
  createGain() { return Object.assign(new FakeNode(), { gain: new FakeParam() }); }
  createOscillator() {
    FakeAudioContext.oscillators++;
    return Object.assign(new FakeNode(), { type: 'sine', frequency: new FakeParam(), start() {}, stop() {} });
  }
  createBuffer(_channels: number, length: number) {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
  createBufferSource() { return Object.assign(new FakeNode(), { buffer: null as unknown, start() {}, stop() {} }); }
  createBiquadFilter() {
    return Object.assign(new FakeNode(), { type: 'bandpass', frequency: new FakeParam(), Q: new FakeParam() });
  }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
}

describe('christmas tree exclusive chime', () => {
  it('fires once on approaching the library tree and re-arms only after leaving the hysteresis band', () => {
    const played: ChristmasChimeCue[] = [];
    const chime = createChristmasTreeChime(CHRISTMAS_TREE_SPOTS, cue => played.push(cue));
    const tree = CHRISTMAS_TREE_SPOTS[0];

    expect(chime.step(tree.x + 30, tree.z)).toBeNull();
    expect(chime.step(tree.x + 9, tree.z)).toBe('single');
    expect(chime.step(tree.x + 8, tree.z)).toBeNull();
    // 在 10.5m~14m 的滞回带里来回走不重复触发。
    expect(chime.step(tree.x + 13, tree.z)).toBeNull();
    expect(chime.step(tree.x + 9, tree.z)).toBeNull();
    expect(played).toEqual(['single']);

    // 走出 14m 之外重新武装，再次靠近才会再响一次。
    expect(chime.step(tree.x + 15, tree.z)).toBeNull();
    expect(chime.step(tree.x + 10, tree.z)).toBe('single');
    expect(played).toEqual(['single', 'single']);
  });

  it('keeps each tree independent and respects the smaller plaza scales', () => {
    const played: ChristmasChimeCue[] = [];
    const chime = createChristmasTreeChime(CHRISTMAS_TREE_SPOTS, cue => played.push(cue));
    const stone = CHRISTMAS_TREE_SPOTS.find(spot => spot.id === 'school-name-stone')!; // scale .85 → 8.925m
    const gate = CHRISTMAS_TREE_SPOTS.find(spot => spot.id === 'main-gate-plaza')!; // scale .9 → 9.45m

    expect(chime.step(stone.x + 9.4, stone.z)).toBeNull();
    expect(chime.step(stone.x + 8.6, stone.z)).toBe('single');
    // 校名石旁已激活不影响牌楼校门。
    expect(chime.step(gate.x + 9.8, gate.z)).toBeNull();
    expect(chime.step(gate.x + 9, gate.z)).toBe('single');
    expect(played).toEqual(['single', 'single']);
  });

  it('plays the duo arrangement automatically when two close trees overlap', () => {
    const played: ChristmasChimeCue[] = [];
    const chime = createChristmasTreeChime(
      [{ id: 'a', x: 0, z: 0, scale: 1 }, { id: 'b', x: 20, z: 0, scale: 1 }],
      cue => played.push(cue),
    );

    expect(chime.step(-12, 0)).toBeNull();
    // 先进入左边那棵的范围：单声部。
    expect(chime.step(-10.4, 0)).toBe('single');
    // 走到两棵树音效范围重叠处（距 a 9.6m、距 b 10.4m），且 a 仍在 14m 滞回带内：双声部。
    expect(chime.step(9.6, 0)).toBe('duo');
    expect(chime.step(9.5, 0)).toBeNull();
    expect(played).toEqual(['single', 'duo']);
  });

  it('reset re-arms every tree (used when leaving / re-entering walk mode)', () => {
    const played: ChristmasChimeCue[] = [];
    const chime = createChristmasTreeChime([{ id: 'a', x: 0, z: 0 }], cue => played.push(cue));

    expect(chime.step(0, 0)).toBe('single');
    expect(chime.step(0, 0)).toBeNull();
    chime.reset();
    expect(chime.step(0, 0)).toBe('single');
    expect(played).toEqual(['single', 'single']);
  });

  it('holds a continuous cue inside the hysteresis band, upgrades to duo and stops only after leaving', () => {
    const events: string[] = [];
    const controller = {
      start(cue: ChristmasChimeCue) { events.push('start:' + cue); },
      setCue(cue: ChristmasChimeCue) { events.push('cue:' + cue); },
      stop() { events.push('stop'); },
    };
    const chime = createChristmasTreeChime(
      [{ id: 'a', x: 0, z: 0, scale: 1 }, { id: 'b', x: 20, z: 0, scale: 1 }],
      controller,
    );

    expect(chime.step(-10, 0)).toBe('single');
    // 滞回带内来回走动：持续声保持不中断、不重复 start、也不 stop。
    expect(chime.step(-13, 0)).toBeNull();
    expect(chime.step(-9, 0)).toBeNull();
    expect(chime.step(9.6, 0)).toBe('duo');
    expect(chime.step(9.5, 0)).toBeNull();
    // 真正走出所有树的滞回带后才淡出停止。
    expect(chime.step(45, 0)).toBeNull();
    expect(events).toEqual(['start:single', 'start:duo', 'stop']);
  });

  it('synthesizes the chime with WebAudio when available (single < duo voices)', () => {
    const audio = window.AudioContext;
    window.AudioContext = FakeAudioContext as unknown as typeof AudioContext;
    try {
      FakeAudioContext.oscillators = 0;
      FakeAudioContext.instances = 0;
      expect(playChristmasTreeChime('single')).toBe(true);
      const single = FakeAudioContext.oscillators;
      FakeAudioContext.oscillators = 0;
      expect(playChristmasTreeChime('duo')).toBe(true);
      const duo = FakeAudioContext.oscillators;
      expect(single).toBeGreaterThanOrEqual(24);
      expect(duo).toBeGreaterThan(single);
      expect(FakeAudioContext.instances).toBe(2);
    } finally {
      window.AudioContext = audio;
    }
  });

  it('loops phrases continuously without restarting AudioContext, then stops on leaving', () => {
    vi.useFakeTimers();
    const audio = window.AudioContext;
    window.AudioContext = FakeAudioContext as unknown as typeof AudioContext;
    try {
      FakeAudioContext.oscillators = 0;
      FakeAudioContext.instances = 0;
      const loop = createChristmasChimeLoop();
      const chime = createChristmasTreeChime([{ id: 'a', x: 0, z: 0 }], loop);
      expect(chime.step(9, 0)).toBe('single');
      expect(loop.active).toBe(true);
      expect(FakeAudioContext.instances).toBe(1);
      const first = FakeAudioContext.oscillators;
      expect(first).toBeGreaterThan(0);

      // 推进 8 秒（超过两遍 3.525s 乐句）：持续排入新音符，不重建 AudioContext。
      vi.advanceTimersByTime(8000);
      expect(FakeAudioContext.oscillators).toBeGreaterThan(first * 2);
      expect(FakeAudioContext.instances).toBe(1);
      expect(chime.step(13, 0)).toBeNull();
      expect(loop.active).toBe(true);

      // 走远后停止调度；后续推进不再产生新音符。
      expect(chime.step(20, 0)).toBeNull();
      expect(loop.active).toBe(false);
      const stopped = FakeAudioContext.oscillators;
      vi.advanceTimersByTime(8000);
      expect(FakeAudioContext.oscillators).toBe(stopped);
      loop.dispose();
    } finally {
      window.AudioContext = audio;
      vi.useRealTimers();
    }
  });

  it('stays silent instead of throwing when WebAudio is unavailable', () => {
    const host = window as Window & { webkitAudioContext?: typeof AudioContext };
    const audio = window.AudioContext;
    const legacy = host.webkitAudioContext;
    window.AudioContext = undefined as unknown as typeof AudioContext;
    host.webkitAudioContext = undefined;
    try {
      expect(playChristmasTreeChime('single')).toBe(false);
      expect(playChristmasTreeChime('duo')).toBe(false);
    } finally {
      window.AudioContext = audio;
      host.webkitAudioContext = legacy;
    }
  });
});
