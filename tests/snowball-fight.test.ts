import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createSnowballFight, snowballCourt } from '../src/snowball-match';

const player = new THREE.Vector3(...snowballCourt);

describe('snowball fight on the outdoor basketball court', () => {
  it('starts a 2v2 snowball game with winter gear and a five-ball loadout', () => {
    const game = createSnowballFight(false);
    expect(game.group.visible).toBe(false);
    expect(game.start()).toMatchObject({ phase: 'playing', blue: 0, orange: 0, timeLeft: 90, ammo: 5, message: '瞄准对手，按 X 投雪球 · 按 R 补雪球' });
    expect(game.group.visible).toBe(true);
    expect(game.group.children.filter(child => child.name.startsWith('student-'))).toHaveLength(3);
    expect(game.group.getObjectByName('snowball-court-snow')).toBeDefined();
    expect(game.group.getObjectByName('snowball-winter-gear')).toBeDefined();
    expect(game.group.getObjectByName('pulse-cannon')).toBeUndefined();
    expect(game.group.getObjectByName('pulse-training-gate')).toBeUndefined();
    game.dispose();
  });

  it('throws snowballs toward the facing direction and reloads after a short pause', () => {
    const game = createSnowballFight(false);
    game.start();
    expect(game.throwSnowball(Math.PI, player)).toBe(true);
    expect(game.state.ammo).toBe(4);
    expect(game.throwSnowball(Math.PI, player)).toBe(true);
    expect(game.throwSnowball(Math.PI, player)).toBe(true);
    expect(game.throwSnowball(Math.PI, player)).toBe(true);
    expect(game.throwSnowball(Math.PI, player)).toBe(true);
    expect(game.throwSnowball(Math.PI, player)).toBe(false);
    expect(game.reload()).toBe(true);
    expect(game.state.reloading).toBe(true);
    for (let frame = 0; frame < 13; frame++) game.update(.1, frame * .1, player, Math.PI);
    expect(game.state).toMatchObject({ ammo: 5, reloading: false, message: '雪球补好了！' });
    expect(game.reload()).toBe(false);
    game.dispose();
  });

  it('changes the player character in place during a snowball match', () => {
    const game = createSnowballFight(false);
    game.start();
    const previous = game.group.getObjectByName('student-snowball-blue')!;
    const position = previous.position.clone();
    expect(game.setPlayerCharacter('naiwa')).toBe(true);
    const replacement = game.group.getObjectByName('student-snowball-blue')!;
    expect(replacement).not.toBe(previous);
    expect(replacement.position.toArray()).toEqual(position.toArray());
    expect(replacement.getObjectByName('snowball-winter-gear')).toBeDefined();
    expect(game.state.phase).toBe('playing');
    game.dispose();
  });

  it('scores a clean throw and resets the match when it is cancelled', () => {
    const game = createSnowballFight(true);
    game.start();
    expect(game.throwSnowball(Math.PI, player)).toBe(true);
    for (let frame = 0; frame < 15 && game.state.blue === 0; frame++) game.update(.05, frame * .05, player, Math.PI);
    expect(game.state.blue).toBe(1);
    expect(game.group.getObjectByName('snowball-impact-ring')).toBeDefined();
    game.cancel();
    expect(game.state).toMatchObject({ phase: 'idle', blue: 0, orange: 0, ammo: 5 });
    game.dispose();
  });

  it('shows a bright snow burst and brief ring on a hit', () => {
    const game = createSnowballFight(false);
    game.start();
    expect(game.throwSnowball(Math.PI, player)).toBe(true);
    for (let frame = 0; frame < 30 && game.state.blue === 0; frame++) game.update(.05, frame * .05, player, Math.PI);
    expect(game.state.blue).toBe(1);
    expect(game.group.getObjectByName('snowball-impact-flash')).toBeDefined();
    expect(game.group.children.filter(child => child.name === 'snowball-impact-flake')).toHaveLength(16);
    game.dispose();
  });

  it('clears active snowballs and ends in a draw when ninety seconds pass', () => {
    const game = createSnowballFight(true);
    game.start();
    for (let frame = 0; frame < 450; frame++) game.update(.2, frame * .2, null);
    expect(game.state).toMatchObject({ phase: 'draw', blue: 0, orange: 0, timeLeft: 0 });
    expect(game.group.children.some(child => child.name === 'snowball-projectile')).toBe(false);
    game.dispose();
  });

  it('releases each shared game material and geometry once', () => {
    const game = createSnowballFight(false);
    const ball = game.group.getObjectByName('snowball-projectile');
    game.start();
    game.throwSnowball(Math.PI, player);
    const projectile = game.group.getObjectByName('snowball-projectile')! as THREE.Mesh;
    const geometry = projectile.geometry;
    const material = projectile.material as THREE.Material;
    let disposed = 0;
    geometry.addEventListener('dispose', () => disposed++);
    material.addEventListener('dispose', () => disposed++);
    game.dispose();
    expect(ball).toBeUndefined();
    expect(disposed).toBe(2);
  });
});
