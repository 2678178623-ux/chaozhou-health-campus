import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { basketballHoopPosition, basketballShotPosition, createBasketball } from '../src/basketball';

const player = new THREE.Vector3(...basketballShotPosition);

function advance(game: ReturnType<typeof createBasketball>, seconds: number, p: THREE.Vector3 | null = player) {
  let left = seconds;
  while (left > 1e-6) {
    const dt = Math.min(.02, left);
    game.update(dt, p);
    left -= dt;
  }
}

function finishShot(game: ReturnType<typeof createBasketball>) {
  let guard = 0;
  while (game.state.shooting && guard++ < 300) advance(game, .02);
}

describe('basketball challenge at the outdoor courts', () => {
  it('places a detailed ball, net, spot ring and trajectory guide below the west-court hoop', () => {
    const game = createBasketball(false);
    const ball = game.group.getObjectByName('basketball-ball')!;
    const sphere = ball.getObjectByName('basketball-shell') as THREE.Mesh<THREE.SphereGeometry>;
    expect(sphere.geometry.parameters.radius).toBeCloseTo(.23);
    expect(ball.position.toArray()).toEqual([basketballShotPosition[0], 1.45, basketballShotPosition[2] + .95]);
    expect(basketballHoopPosition).toEqual([-304.5, 3.3, -81.55]);
    expect(new THREE.Vector3(...basketballHoopPosition).distanceTo(player)).toBeGreaterThan(10);
    expect(ball.children.filter(child => child.name === 'basketball-seam')).toHaveLength(3);
    expect(ball.children.filter(child => child.name === 'basketball-curve-seam')).toHaveLength(2);
    expect(game.group.getObjectByName('basketball-net')).toBeTruthy();
    expect(game.group.getObjectByName('basketball-spot-ring')).toBeTruthy();
    expect((game.group.getObjectByName('basketball-guide') as THREE.InstancedMesh).count).toBe(12);
    expect(game.state.zone).toBe('short');
    expect(game.group.getObjectByName('basketball-guide')!.visible).toBe(false);
    game.dispose();
  });

  it('requires a player at the shot marker and makes a perfect swish with a live arc preview', () => {
    const game = createBasketball(false);
    const ball = game.group.getObjectByName('basketball-ball')!;
    const guide = game.group.getObjectByName('basketball-guide')!;
    game.update(.812, player);
    expect(game.state.power).toBeCloseTo(.56);
    expect(game.state.zone).toBe('perfect');
    expect(game.state.near).toBe(true);
    expect(guide.visible).toBe(true);
    expect(game.shoot()).toBe(true);
    expect(game.shoot()).toBe(false);
    expect(game.state).toMatchObject({ shots: 1, baskets: 0, shooting: true, message: '出手了！' });
    expect(guide.visible).toBe(false);
    game.update(.52, player);
    expect(ball.position.y).toBeGreaterThan(3.3);
    game.update(.53, player);
    expect(game.state).toMatchObject({ shots: 1, baskets: 1, perfect: 1, streak: 1, message: '完美出手！空心入网！' });
    expect(ball.position.z).toBeCloseTo(basketballHoopPosition[2]);
    expect(game.group.getObjectByName('basketball-swish-ring')!.visible).toBe(true);
    // Ball drops through the net, bounces on the court, then returns to the hands.
    advance(game, .27);
    expect(ball.position.y).toBeLessThan(3);
    advance(game, .3);
    expect(ball.position.y).toBeCloseTo(basketballShotPosition[1] + .23, 1);
    advance(game, .2);
    expect(ball.position.y).toBeGreaterThan(basketballShotPosition[1] + .23);
    finishShot(game);
    expect(game.state.shooting).toBe(false);
    expect(game.state.power).toBe(0);
    expect(ball.position.y).toBeCloseTo(1.45);
    expect(guide.visible).toBe(true);
    game.dispose();
  });

  it('distinguishes a high miss and reports a three-shot streak', () => {
    const game = createBasketball(false);
    game.update(1.45 * .9, player);
    expect(game.state.zone).toBe('long');
    expect(game.shoot()).toBe(true);
    advance(game, 1.05);
    expect(game.state.message).toContain('过了');
    expect(game.state.baskets).toBe(0);
    expect(game.state.streak).toBe(0);
    expect(game.group.getObjectByName('basketball-swish-ring')!.visible).toBe(false);

    // Reset clears score, combo, perfect count and message but keeps the timing control.
    game.reset();
    expect(game.state).toMatchObject({ shots: 0, baskets: 0, streak: 0, bestStreak: 0, perfect: 0, message: '', near: false });
    for (let attempt = 1; attempt <= 3; attempt++) {
      game.update(1.45 * .48, player);
      expect(game.state.zone).toBe('good');
      expect(game.shoot()).toBe(true);
      finishShot(game);
    }
    expect(game.state).toMatchObject({ shots: 3, baskets: 3, perfect: 0, streak: 3, bestStreak: 3, message: '连中三球！漂亮！' });
    game.dispose();
  });

  it('keeps reduced-motion power fixed, shows a static guide and releases each owned resource once', () => {
    const game = createBasketball(true);
    const ball = game.group.getObjectByName('basketball-ball')!;
    const sphere = ball.getObjectByName('basketball-shell') as THREE.Mesh;
    const geometry = sphere.geometry;
    const material = sphere.material as THREE.Material;
    const seamMaterial = (ball.children.find(child => child.name === 'basketball-seam') as THREE.Line).material as THREE.Material;
    let released = 0;
    let seamsReleased = 0;
    geometry.addEventListener('dispose', () => released++);
    material.addEventListener('dispose', () => released++);
    seamMaterial.addEventListener('dispose', () => seamsReleased++);
    game.update(10, player);
    expect(game.state.power).toBe(.56);
    expect(game.state.zone).toBe('perfect');
    expect(game.group.getObjectByName('basketball-guide')!.visible).toBe(true);
    expect(game.shoot()).toBe(true);
    advance(game, 1.05);
    expect(game.state.baskets).toBe(1);
    expect(ball.rotation.x).toBe(0);
    expect(ball.rotation.y).toBe(0);
    expect(ball.rotation.z).toBe(0);
    expect(game.group.getObjectByName('basketball-swish-ring')!.visible).toBe(false);
    expect(game.group.getObjectByName('basketball-net')!.scale.x).toBe(1);
    game.dispose();
    game.dispose();
    expect(released).toBe(2);
    expect(seamsReleased).toBe(1);
    expect(game.group.children.length).toBe(0);
  });
});
