import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createDormGatlingFight, dormGatlingPose, thiefHome } from '../src/dorm-gatling';

const origin = new THREE.Vector3(-65, 2.2, thiefHome.z);
const target = new THREE.Vector3(thiefHome.x, 1, thiefHome.z);
const towardThief = target.clone().sub(origin).normalize();
const player = new THREE.Vector3(...dormGatlingPose.position);

function shoot(game: ReturnType<typeof createDormGatlingFight>, time: number) {
  const before = game.state.hits;
  expect(game.fire(origin, towardThief)).toBe(true);
  let clock = time;
  for (let i = 0; i < 12 && game.state.hits === before && game.state.phase === 'active'; i++) {
    clock += .02;
    game.update(.02, clock, origin);
  }
  return clock;
}

describe('dorm gatling thief challenge', () => {
  it('stays inactive until started and can idle beside the dorm rack', () => {
    const game = createDormGatlingFight(false, () => .09);
    expect(game.group.visible).toBe(false);
    expect(game.state).toMatchObject({ active: false, phase: 'idle', hp: 120, maxHp: 120 });
    expect(game.fire(origin, towardThief)).toBe(false);

    game.setPresence(true);
    expect(game.group.visible).toBe(true);
    expect(game.group.getObjectByName('lunch-thief-actor')).toBeDefined();
    expect(game.group.getObjectByName('lunch-thief-health-bar')?.visible).toBe(false);
    game.setPresence(false);
    expect(game.group.visible).toBe(false);
    game.dispose();
  });

  it('aims the shoulder Gatling, fires tracers, and lands a hit with effects and shake', () => {
    const anchor = new THREE.Group();
    anchor.position.set(-60.5, 1.5, -274.2);
    anchor.updateWorldMatrix(true, true);
    const game = createDormGatlingFight(false, () => .09, anchor);
    game.start();
    game.aim(player, towardThief, origin);

    expect(anchor.getObjectByName('dorm-gatling-weapon')?.visible).toBe(true);
    expect(anchor.getObjectByName('dorm-gatling-barrel-rotor')).toBeDefined();
    expect(game.fire(origin, towardThief)).toBe(true);
    expect(game.fire(origin, towardThief)).toBe(false);
    expect(game.group.getObjectByName('dorm-gatling-round')).toBeDefined();
    expect(game.group.getObjectByName('dorm-gatling-muzzle-flash')).toBeDefined();
    expect(game.group.getObjectByName('dorm-gatling-casing')).toBeDefined();

    let clock = 1;
    for (let i = 0; i < 12 && game.state.hits === 0; i++) {
      clock += .02;
      game.update(.02, clock, origin);
    }
    expect(game.state).toMatchObject({ phase: 'active', hp: 114, hits: 1, combo: 1, lastHit: 1 });
    expect(game.state.message).toContain('命中');
    expect(game.group.getObjectByName('dorm-gatling-hit-flash')).toBeDefined();
    expect(game.group.getObjectByName('dorm-gatling-hit-ring')).toBeDefined();
    expect(game.group.getObjectByName('dorm-gatling-hit-spark')).toBeDefined();
    expect(game.group.getObjectByName('dorm-gatling-hit-scrap')).toBeDefined();

    const fill = game.group.getObjectByName('lunch-thief-health-fill') as THREE.Mesh;
    expect(fill.scale.x).toBeCloseTo(114 / 120, 4);
    expect(anchor.getObjectByName('dorm-gatling-barrel-rotor')!.rotation.z).not.toBe(0);
    const shake = game.cameraShake();
    expect(shake).not.toBeNull();
    expect(Math.abs(shake!.x)).toBeLessThan(.2);
    expect(Math.abs(shake!.y)).toBeLessThan(.2);

    for (let i = 0; i < 20; i++) game.update(.05, clock += .05, origin);
    expect(game.cameraShake()).toBeNull();
    game.dispose();
  });

  it('ignores misses without draining health or shaking the camera', () => {
    const game = createDormGatlingFight(false, () => .09);
    game.start();
    const missDir = new THREE.Vector3(0, 0, 1);
    game.aim(player, missDir, origin);
    expect(game.fire(origin, missDir)).toBe(true);
    for (let i = 0; i < 16; i++) game.update(.02, 1 + i * .02, origin);
    expect(game.state).toMatchObject({ hp: 120, hits: 0, shots: 1, phase: 'active' });
    expect(game.group.getObjectByName('dorm-gatling-hit-flash')).toBeUndefined();
    expect(game.cameraShake()).toBeNull();
    game.dispose();
  });

  it('defeats the thief after twenty hits, stops firing, and can be replayed', () => {
    const game = createDormGatlingFight(false, () => .09);
    game.start();
    game.aim(player, towardThief, origin);
    let clock = 1;
    for (let i = 0; i < 24 && game.state.phase === 'active'; i++) {
      clock = shoot(game, clock);
      clock += .1;
      game.update(.1, clock, origin);
      game.aim(player, towardThief, origin);
    }
    expect(game.state).toMatchObject({ phase: 'defeated', hp: 0, hits: 20, combo: 0, bestCombo: 20, lastHit: 20 });
    expect(game.state.message).toContain('追回');
    expect(game.group.getObjectByName('dorm-gatling-defeat-flash')).toBeDefined();
    expect(game.fire(origin, towardThief)).toBe(false);

    clock += 1;
    game.update(.05, clock, origin);
    game.update(.05, clock + .05, origin);
    const tilt = game.group.getObjectByName('lunch-thief-tilt')!;
    expect(tilt.rotation.x).toBeGreaterThan(.5);

    game.start();
    expect(game.state).toMatchObject({ phase: 'active', hp: 120, hits: 0, combo: 0, shots: 0 });
    expect(tilt.rotation.x).toBeGreaterThan(0);
    game.dispose();
  });

  it('cleans up the weapon and effects when the mode is cancelled', () => {
    const anchor = new THREE.Group();
    const game = createDormGatlingFight(false, () => .09, anchor);
    game.start();
    game.aim(player, towardThief, origin);
    game.fire(origin, towardThief);
    game.update(.05, 1, origin);
    expect(anchor.getObjectByName('dorm-gatling-weapon')?.visible).toBe(true);
    game.cancel();
    expect(game.state).toMatchObject({ active: false, phase: 'idle' });
    expect(game.group.visible).toBe(false);
    expect(anchor.getObjectByName('dorm-gatling-weapon')?.visible).toBe(false);
    expect(game.cameraShake()).toBeNull();
    game.dispose();
  });
});
