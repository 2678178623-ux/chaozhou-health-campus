import { describe, expect, it } from 'vitest';
import { createLunchTheftChallenge, lunchRackPosition } from '../src/lunch-theft';

describe('dorm lunch theft challenge', () => {
  it('lets the lunch arrive before the thief takes it and runs', () => {
    const challenge = createLunchTheftChallenge();
    expect(challenge.state.phase).toBe('idle');
    challenge.start(10);

    challenge.update(12);
    expect(challenge.state).toMatchObject({ phase: 'delivery', mealPlaced: false, foodTaken: false });
    challenge.update(12.5);
    expect(challenge.state).toMatchObject({ phase: 'waiting', mealPlaced: true, foodTaken: false });
    challenge.update(13);
    expect(challenge.state).toMatchObject({ phase: 'stealing', thiefAction: 'steal', foodTaken: false });
    challenge.update(14);
    expect(challenge.state).toMatchObject({ phase: 'chasing', thiefAction: 'run', foodTaken: true });

    const firstPosition = challenge.state.thief;
    challenge.update(16);
    expect(challenge.state.thief.z).toBeGreaterThan(firstPosition.z);
  });

  it('only catches the thief when the player is close enough', () => {
    const challenge = createLunchTheftChallenge();
    challenge.start(0);
    challenge.update(4);

    expect(challenge.capture(lunchRackPosition.x - 30, lunchRackPosition.z)).toMatchObject({
      phase: 'chasing', foodTaken: true,
    });
    const thief = challenge.state.thief;
    expect(challenge.capture(thief.x, thief.z)).toMatchObject({
      phase: 'caught', thiefAction: 'surrender', foodTaken: false, timeLeft: 0,
    });
    expect(challenge.state.message).toContain('找回');
  });

  it('pauses its timer while a dialog is open',()=>{
    const challenge=createLunchTheftChallenge();
    challenge.start(0);
    challenge.update(4.8);
    expect(challenge.state.timeLeft).toBeCloseTo(17.2);

    challenge.update(10,true);
    challenge.update(14,true);
    expect(challenge.state).toMatchObject({phase:'chasing',elapsed:4.8,timeLeft:17.2});
    challenge.update(15,false);
    expect(challenge.state.phase).toBe('chasing');
    expect(challenge.state.elapsed).toBeCloseTo(5.8);
    expect(challenge.state.timeLeft).toBeCloseTo(16.2);
  });

  it('lets the thief escape after the chase timer and supports replay', () => {
    const challenge = createLunchTheftChallenge();
    challenge.start(4);
    challenge.update(26.1);
    expect(challenge.state.phase).toBe('escaped');
    expect(challenge.state.timeLeft).toBe(0);

    challenge.start(50);
    expect(challenge.state).toMatchObject({ phase: 'delivery', foodTaken: false });
    challenge.cancel();
    expect(challenge.state.phase).toBe('idle');
  });
});

describe('merged lunch chase × thief-can-fly rule', () => {
  const chase = (c: ReturnType<typeof createLunchTheftChallenge>, now = 0) => {
    c.start(now, true);
    c.update(now + 4.05);
    for (let i = 0; i < 14; i++) c.update(now + 4.05 + (i + 1) * .05);
  };

  it('only grants flight when the merged rule is enabled', () => {
    const plain = createLunchTheftChallenge();
    plain.start(0);
    plain.update(6);
    expect(plain.state).toMatchObject({ flightEnabled: false, thiefFlight: 'grounded', thiefAltitude: 0, judgedThief: false });

    const merged = createLunchTheftChallenge();
    merged.start(0, true);
    expect(merged.state.flightEnabled).toBe(true);
    merged.update(4.1);
    expect(merged.state.thiefFlight).toBe('takeoff');
    for (let i = 0; i < 12; i++) merged.update(4.15 + i * .05);
    expect(merged.state).toMatchObject({ thiefFlight: 'flying', thiefAltitude: 2.6, judgedThief: true, thiefHp: 3, thiefDowned: false });
  });

  it('refuses to catch an airborne thief and forces a landing after weapon hits', () => {
    const c = createLunchTheftChallenge();
    chase(c);
    const thief = c.state.thief;
    expect(c.capture(thief.x, thief.z).phase).toBe('chasing');
    expect(c.state.message).toContain('空中');

    expect(c.hitByWeapon(1).thiefHp).toBe(2);
    expect(c.hitByWeapon(1).thiefHp).toBe(1);
    expect(c.hitByWeapon(1)).toMatchObject({ thiefHp: 0, thiefDowned: true, thiefFlight: 'landing' });
    expect(c.hitByWeapon(1).thiefHp).toBe(0);
    for (let i = 0; i < 12; i++) c.update(5.5 + (i + 1) * .05);
    expect(c.state).toMatchObject({ thiefFlight: 'grounded', thiefAltitude: 0 });
    expect(c.capture(thief.x, thief.z).phase).toBe('caught');
  });

  it('resets the flight rule on cancel and keeps paused time from advancing the takeoff', () => {
    const c = createLunchTheftChallenge();
    chase(c);
    c.update(10, true);
    expect(c.state.thiefAltitude).toBe(2.6);
    c.cancel();
    expect(c.state).toMatchObject({ phase: 'idle', flightEnabled: false, thiefFlight: 'grounded', thiefAltitude: 0, thiefHp: 3, thiefDowned: false });
  });
});
