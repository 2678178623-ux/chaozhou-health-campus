/** Short synthesized court sounds for the shooting challenge (no asset files needed). */
export type BasketballCue = 'release' | 'rim' | 'swish' | 'perfect';

export function playBasketballCue(cue: BasketballCue) {
  if (typeof window === 'undefined') return false;
  const Audio = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Audio) return false;
  let context: AudioContext;
  try { context = new Audio(); } catch { return false; }
  const now = context.currentTime;
  const output = context.createGain();
  output.gain.value = cue === 'release' ? .55 : .8;
  output.connect(context.destination);

  const noise = (start: number, duration: number, frequency: number, q: number, volume: number) => {
    const length = Math.max(1, Math.floor(context.sampleRate * duration));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(frequency, now + start);
    filter.Q.value = q;
    const level = context.createGain();
    level.gain.setValueAtTime(.0001, now + start);
    level.gain.exponentialRampToValueAtTime(volume, now + start + .012);
    level.gain.exponentialRampToValueAtTime(.0001, now + start + duration);
    source.connect(filter); filter.connect(level); level.connect(output);
    source.start(now + start); source.stop(now + start + duration + .02);
  };
  const tone = (start: number, duration: number, from: number, to: number, type: OscillatorType, volume: number) => {
    const voice = context.createOscillator();
    const level = context.createGain();
    voice.type = type;
    voice.frequency.setValueAtTime(from, now + start);
    voice.frequency.exponentialRampToValueAtTime(to, now + start + duration);
    level.gain.setValueAtTime(.0001, now + start);
    level.gain.exponentialRampToValueAtTime(volume, now + start + .014);
    level.gain.exponentialRampToValueAtTime(.0001, now + start + duration);
    voice.connect(level); level.connect(output);
    voice.start(now + start); voice.stop(now + start + duration + .02);
  };

  if (cue === 'release') {
    noise(0, .17, 1500, .8, .32);
  } else if (cue === 'rim') {
    tone(0, .13, 660, 390, 'triangle', .35);
    noise(0, .1, 2200, 2.2, .36);
  } else {
    noise(0, .3, 2600, .9, .42);
    if (cue === 'perfect') {
      tone(.03, .24, 1174, 1174, 'sine', .24);
      tone(.12, .35, 1568, 1568, 'sine', .19);
    } else {
      tone(.02, .18, 880, 880, 'sine', .1);
    }
  }
  void context.resume().catch(() => undefined);
  window.setTimeout(() => { void context.close().catch(() => undefined); }, cue === 'perfect' ? 750 : 560);
  return true;
}
