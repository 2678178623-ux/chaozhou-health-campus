/**
 * 潮卫校园生活街的近场音效：全部由 WebAudio 即时合成，不新增音频文件。
 * 与 cat-sound.ts / basketball-sound.ts 同一写法：每次触发创建短命 AudioContext，播完自动关闭。
 */
export type LifeCue = 'order' | 'shake' | 'pour' | 'serve' | 'fruit' | 'sizzle' | 'applause' | 'cheer';

export function playLifeCue(cue: LifeCue): boolean {
  if (typeof window === 'undefined') return false;
  const Audio = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Audio) return false;
  let context: AudioContext;
  try { context = new Audio(); } catch { return false; }
  const now = context.currentTime;
  const output = context.createGain();
  output.gain.value = cue === 'applause' || cue === 'cheer' ? .9 : .7;
  output.connect(context.destination);

  const noise = (start: number, duration: number, frequency: number, q: number, volume: number, type: BiquadFilterType = 'bandpass') => {
    const length = Math.max(1, Math.floor(context.sampleRate * duration));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(frequency, now + start);
    filter.Q.value = q;
    const level = context.createGain();
    level.gain.setValueAtTime(.0001, now + start);
    level.gain.exponentialRampToValueAtTime(volume, now + start + .015);
    level.gain.exponentialRampToValueAtTime(.0001, now + start + duration);
    source.connect(filter); filter.connect(level); level.connect(output);
    source.start(now + start); source.stop(now + start + duration + .03);
  };
  const tone = (start: number, duration: number, from: number, to: number, type: OscillatorType, volume: number) => {
    const voice = context.createOscillator();
    const level = context.createGain();
    voice.type = type;
    voice.frequency.setValueAtTime(from, now + start);
    if (to !== from) voice.frequency.exponentialRampToValueAtTime(to, now + start + duration);
    level.gain.setValueAtTime(.0001, now + start);
    level.gain.exponentialRampToValueAtTime(volume, now + start + .016);
    level.gain.exponentialRampToValueAtTime(.0001, now + start + duration);
    voice.connect(level); level.connect(output);
    voice.start(now + start); voice.stop(now + start + duration + .04);
  };

  let close = 900;
  if (cue === 'order') {
    // 点单成功的柜台小铃：两枚清脆的金属泛音。
    tone(0, .5, 1174, 1174, 'sine', .22);
    tone(.01, .45, 2350, 2350, 'sine', .06);
    tone(.16, .8, 1568, 1568, 'sine', .2);
    tone(.17, .7, 3136, 3136, 'sine', .05);
    close = 1300;
  } else if (cue === 'shake') {
    // 雪克杯：冰块撞击的连续沙沙声。
    for (const [start, volume] of [[0, .2], [.16, .26], [.33, .22], [.52, .28], [.7, .2], [.88, .24], [1.02, .14]] as const) {
      noise(start, .13, 2600 + Math.random() * 900, 1.1, volume);
    }
    close = 1500;
  } else if (cue === 'pour') {
    // 茶汤入杯：由亮到闷的流水声。
    noise(0, 1.05, 780, .7, .16, 'lowpass');
    tone(0, .9, 420, 300, 'sine', .05);
    close = 1400;
  } else if (cue === 'serve') {
    // 出杯提示：三连上行。
    tone(0, .3, 784, 784, 'triangle', .2);
    tone(.11, .32, 988, 988, 'triangle', .2);
    tone(.22, .5, 1319, 1319, 'triangle', .22);
    close = 1100;
  } else if (cue === 'fruit') {
    // 甘草水果：切拌的清脆颗粒声。
    for (const [start, f, volume] of [[0, 1800, .16], [.1, 2400, .14], [.2, 2000, .17], [.31, 2800, .13], [.42, 2200, .15]] as const) {
      noise(start, .07, f, 2.2, volume);
    }
    tone(.5, .35, 1046, 1046, 'triangle', .14);
    close = 1300;
  } else if (cue === 'sizzle') {
    // 汤锅与油锅的滚沸感。
    noise(0, 1.25, 3400, .5, .1);
    noise(.2, .9, 900, 1.2, .06, 'lowpass');
    close = 1600;
  } else {
    // 掌声：随机错落的短促噪声；cheer 前再加一声上扬的欢呼。
    const clicks = cue === 'cheer' ? 34 : 22;
    for (let i = 0; i < clicks; i++) {
      const start = .05 + Math.random() * (cue === 'cheer' ? 2.3 : 1.5);
      noise(start, .045 + Math.random() * .03, 1500 + Math.random() * 1600, .9, .05 + Math.random() * .075);
    }
    if (cue === 'cheer') {
      tone(.02, .55, 320, 580, 'sawtooth', .045);
      tone(.08, .5, 480, 760, 'triangle', .05);
      tone(.3, .4, 392, 392, 'triangle', .08);
      tone(.42, .5, 523, 523, 'triangle', .08);
      tone(.54, .7, 659, 659, 'triangle', .09);
      close = 3200;
    } else close = 2100;
  }
  void context.resume().catch(() => undefined);
  window.setTimeout(() => { void context.close().catch(() => undefined); }, close);
  return true;
}
