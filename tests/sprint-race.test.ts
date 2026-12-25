import { describe, expect, it } from 'vitest';
import { createSprintRaceLogic } from '../src/sprint-race';

describe('100-metre sprint race', () => {
  it('holds the runners at the start during the countdown', () => {
    const race = createSprintRaceLogic();
    expect(race.start().phase).toBe('countdown');
    expect(race.update(2.5, false).distances).toEqual([0, 0, 0, 0, 0, 0]);
    expect(race.update(.6, false).phase).toBe('running');
    expect(race.state.distances[0]).toBeGreaterThan(0);
    expect(race.state.distances[0]).toBeLessThan(2);
  });

  it('rewards a burst of sprinting and recovers stamina when released', () => {
    const race = createSprintRaceLogic();
    race.start();
    race.update(3.1, false);
    const before = race.state;
    const boosted = race.update(1, true);
    expect(boosted.distances[0]).toBeGreaterThan(before.distances[0]);
    expect(boosted.stamina).toBeLessThan(before.stamina);
    expect(race.update(1, false).stamina).toBeGreaterThan(boosted.stamina);
  });

  it('records finish times and selects the fastest runner', () => {
    const race = createSprintRaceLogic();
    race.start();
    const final = race.update(30, false);
    expect(final.phase).toBe('finished');
    expect(final.distances).toEqual([100, 100, 100, 100, 100, 100]);
    expect(final.times.every((time) => time !== null)).toBe(true);
    expect(final.winner).toBe('runner-a');
  });

  it('cancels back to the starting state', () => {
    const race = createSprintRaceLogic();
    race.start();
    race.update(3.5, true);
    expect(race.cancel().phase).toBe('idle');
    expect(race.state.distances).toEqual([0, 0, 0, 0, 0, 0]);
  });
});
