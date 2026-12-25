/** Play a short synthesized meow in response to an explicit cat interaction. */
export function playCatMeow() {
  if (typeof window === 'undefined') return false;
  const Audio = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Audio) return false;
  let context: AudioContext;
  try { context = new Audio(); } catch { return false; }
  const now = context.currentTime;
  const output = context.createGain();
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.setValueAtTime(1800, now); filter.Q.value = .65;
  output.gain.setValueAtTime(.0001, now);
  output.gain.exponentialRampToValueAtTime(.085, now + .035);
  output.gain.exponentialRampToValueAtTime(.0001, now + .52);
  filter.connect(output); output.connect(context.destination);
  for (const [multiple, volume] of [[1, 1], [2.02, .2]] as const) {
    const voice = context.createOscillator();
    const level = context.createGain();
    voice.type = 'triangle';
    voice.frequency.setValueAtTime(490 * multiple, now);
    voice.frequency.exponentialRampToValueAtTime(790 * multiple, now + .11);
    voice.frequency.exponentialRampToValueAtTime(410 * multiple, now + .43);
    level.gain.value = volume;
    voice.connect(level); level.connect(filter);
    voice.start(now); voice.stop(now + .54);
  }
  void context.resume().catch(() => undefined);
  window.setTimeout(() => { void context.close().catch(() => undefined); }, 750);
  return true;
}
