import { describe, expect, it } from 'vitest';
import { TourMachine, interpolatePose } from '../src/experience';
import type { CameraPose } from '../src/types';

describe('automatic campus tour', () => {
  it('pauses at the current stop and resumes the remaining time', () => {
    const tour = new TourMachine(['gate', 'stadium', 'library'], 8);
    tour.start();
    tour.tick(5);
    tour.pause();
    tour.tick(40);
    expect(tour.currentId).toBe('gate');
    expect(tour.progress).toBeCloseTo(5 / 8);
    tour.resume();
    expect(tour.tick(3)).toBe(true);
    expect(tour.currentId).toBe('stadium');
  });
  it('stops advancing after the user moves the camera', () => {
    const tour = new TourMachine(['gate', 'library'], 8);
    tour.start();
    expect(tour.status).toBe('playing');
    tour.tick(4);
    tour.interrupt();
    tour.tick(60);
    expect(tour.status).toBe('idle');
    expect(tour.currentId).toBe('gate');
  });
  it('wraps a long animation frame safely across the route', () => {
    const tour = new TourMachine(['gate', 'stadium', 'library'], 8);
    tour.start();
    tour.tick(25);
    expect(tour.currentId).toBe('gate');
    expect(tour.progress).toBeCloseTo(1 / 8);
  });
});

it('camera interpolation has exact endpoints and clamps overshoot', () => {
  const a: CameraPose = { position: [0, 0, 0], target: [0, 0, 0] };
  const b: CameraPose = { position: [10, 20, 30], target: [4, 8, 12] };
  expect(interpolatePose(a, b, 0)).toEqual(a);
  expect(interpolatePose(a, b, 1.2)).toEqual(b);
  expect(interpolatePose(a, b, 0.5).position).toEqual([5, 10, 15]);
});
