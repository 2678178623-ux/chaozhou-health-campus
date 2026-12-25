import type { CameraPose, Point3 } from './types';

export class TourMachine {
  status: 'idle' | 'playing' | 'paused' = 'idle';
  private index = 0;
  private elapsed = 0;
  constructor(private stops: string[], private duration = 9) {
    if (stops.length === 0 || !Number.isFinite(duration) || duration <= 0) throw new Error('A tour needs stops and a positive duration');
  }
  get currentId() { return this.stops[this.index]; }
  get currentIndex() { return this.index; }
  get progress() { return this.elapsed / this.duration; }
  start() { this.index = 0; this.elapsed = 0; this.status = 'playing'; }
  pause() { if (this.status === 'playing') this.status = 'paused'; }
  resume() { if (this.status === 'paused') this.status = 'playing'; }
  interrupt() { this.status = 'idle'; }
  tick(delta: number): boolean {
    if (this.status !== 'playing' || !Number.isFinite(delta) || delta <= 0) return false;
    this.elapsed += delta;
    const steps = Math.floor(this.elapsed / this.duration);
    if (!steps) return false;
    this.index = (this.index + steps) % this.stops.length;
    this.elapsed %= this.duration;
    return true;
  }
}

export function interpolatePose(a: CameraPose, b: CameraPose, t: number): CameraPose {
  const s = Math.min(1, Math.max(0, t));
  const ease = s * s * (3 - 2 * s);
  const mix = (x: Point3, y: Point3): Point3 => x.map((v, i) => v + (y[i] - v) * ease) as Point3;
  return { position: mix(a.position, b.position), target: mix(a.target, b.target) };
}
