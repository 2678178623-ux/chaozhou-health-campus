import { describe, expect, it } from 'vitest';
import { courierRoute, createCourierChallenge } from '../src/courier-challenge';

const riderAt = (index: number, riding = true) => ({
  ...courierRoute[index],
  riding,
  speedKmh: 18,
});

describe('campus scooter courier challenge', () => {
  it('tracks the canteen-to-main-gate route in order', () => {
    const challenge = createCourierChallenge();
    expect(challenge.state).toMatchObject({ phase: 'idle', checkpoint: 0, total: 4, timeLeft: 75 });
    expect(challenge.start(10)).toMatchObject({ phase: 'riding', checkpoint: 0 });

    challenge.update(11, riderAt(1));
    expect(challenge.state).toMatchObject({ phase: 'riding', checkpoint: 0 });
    challenge.update(12, riderAt(0));
    expect(challenge.state).toMatchObject({ phase: 'riding', checkpoint: 1 });
    challenge.update(13, riderAt(1));
    expect(challenge.state).toMatchObject({ phase: 'riding', checkpoint: 2 });
    challenge.update(14, riderAt(2));
    expect(challenge.state).toMatchObject({ phase: 'riding', checkpoint: 3 });
    challenge.update(15, riderAt(3));
    expect(challenge.state).toMatchObject({ phase: 'success', checkpoint: 4, timeLeft: 70 });
    expect(challenge.state.message).toContain('送达成功');
  });

  it('pauses elapsed time and progress while the player is off the scooter', () => {
    const challenge = createCourierChallenge();
    challenge.start(4);
    challenge.update(20, riderAt(0, false));
    expect(challenge.state).toMatchObject({ phase: 'riding', elapsed: 0, checkpoint: 0 });
    expect(challenge.state.message).toContain('骑上电动车');
    challenge.update(21, riderAt(0));
    expect(challenge.state).toMatchObject({ elapsed: 1, checkpoint: 1 });
  });

  it('fails at the time limit and supports replay', () => {
    const challenge = createCourierChallenge(4);
    challenge.start(0);
    challenge.update(1, riderAt(0));
    challenge.update(2, riderAt(1));
    challenge.update(3, riderAt(2));
    challenge.update(4, riderAt(3));
    expect(challenge.state).toMatchObject({ phase: 'failed', elapsed: 4, timeLeft: 0 });

    challenge.start(50);
    expect(challenge.state).toMatchObject({ phase: 'riding', elapsed: 0, checkpoint: 0 });
    challenge.update(50.5, riderAt(0));
    challenge.update(51, riderAt(1));
    challenge.update(51.5, riderAt(2));
    challenge.update(52, riderAt(3));
    expect(challenge.state).toMatchObject({ phase: 'success', record: 2 });
  });

  it('retains a faster record and ignores invalid timestamps', () => {
    const challenge = createCourierChallenge();
    challenge.start(0);
    challenge.update(0.4, riderAt(0));
    challenge.update(0.8, riderAt(1));
    challenge.update(1.2, riderAt(2));
    challenge.update(1.6, riderAt(3));
    expect(challenge.state.record).toBeCloseTo(1.6);

    challenge.start(10);
    challenge.update(Number.NaN, riderAt(0));
    challenge.update(9, riderAt(0));
    expect(challenge.state).toMatchObject({ phase: 'riding', elapsed: 0, checkpoint: 0 });
    challenge.cancel();
    expect(challenge.state).toMatchObject({ phase: 'idle', checkpoint: 0 });
    expect(challenge.state.record).toBeCloseTo(1.6);
  });
});
