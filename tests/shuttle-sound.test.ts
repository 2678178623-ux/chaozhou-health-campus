// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { playShuttleArrivalBell, playShuttleHorn, resetShuttleSoundCooldown } from '../src/shuttle-sound';

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  currentTime = 0;
  sampleRate = 44100;
  destination = {};
  oscillators = 0;
  closed = false;
  constructor() { FakeAudioContext.instances.push(this); }
  createGain() {
    return {
      gain: {
        value: 1,
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        cancelScheduledValues: vi.fn(),
      },
      connect: vi.fn(),
    };
  }
  createOscillator() {
    this.oscillators++;
    return {
      type: 'sine',
      frequency: { value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
  }
  createBiquadFilter() {
    return {
      type: 'lowpass',
      frequency: { value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
      Q: { value: 0 },
      connect: vi.fn(),
    };
  }
  createBuffer(_channels: number, length: number) {
    return { getChannelData: () => new Float32Array(length) };
  }
  createBufferSource() {
    return { buffer: null, connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
  }
  close() { this.closed = true; return Promise.resolve(); }
}

describe('shuttle horn and arrival bell', () => {
  let clock = 1000;
  beforeEach(() => {
    clock = 1000;
    FakeAudioContext.instances = [];
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    vi.stubGlobal('AudioContext', FakeAudioContext);
    resetShuttleSoundCooldown();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('plays a two-blip horn when the shuttle is close and skips distant traffic', () => {
    expect(FakeAudioContext.instances.length).toBe(0);
    expect(playShuttleHorn(60)).toBe(false);
    expect(FakeAudioContext.instances.length).toBe(0);
    expect(playShuttleHorn(4)).toBe(true);
    expect(FakeAudioContext.instances).toHaveLength(1);
    // 两声喇叭 × 三种声部
    expect(FakeAudioContext.instances[0].oscillators).toBe(6);
    // 节流避免连续帧重复按喇叭
    clock += 200;
    expect(playShuttleHorn(4)).toBe(false);
    clock += 1500;
    expect(playShuttleHorn(4)).toBe(true);
    expect(FakeAudioContext.instances).toHaveLength(2);
  });

  it('rings a ding-dong arrival chime only within earshot and throttles repeats', () => {
    expect(playShuttleArrivalBell(90)).toBe(false);
    expect(FakeAudioContext.instances.length).toBe(0);
    expect(playShuttleArrivalBell(0)).toBe(true);
    expect(FakeAudioContext.instances).toHaveLength(1);
    // 叮 + 咚（含低八度衬底）共 3 组 × 4 个金属泛音
    expect(FakeAudioContext.instances[0].oscillators).toBe(12);
    clock += 100;
    expect(playShuttleArrivalBell(0)).toBe(false);
    clock += 600;
    expect(playShuttleArrivalBell(20)).toBe(true);
    expect(FakeAudioContext.instances).toHaveLength(2);
  });
});
