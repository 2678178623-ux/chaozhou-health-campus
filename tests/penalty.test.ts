import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createPenalty } from '../src/penalty';

const player = new THREE.Vector3(-325, .2, 1.65);

describe('football at the stadium', () => {
  it('models a closed football and places the net behind the northern posts', () => {
    const penalty = createPenalty(false);
    const ball = penalty.group.getObjectByName('penalty-ball') as THREE.Mesh;
    const { position, color } = ball.geometry.attributes;
    let dark = 0;
    for (let i = 0; i < position.count; i += 3) {
      const a = new THREE.Vector3().fromBufferAttribute(position, i);
      const b = new THREE.Vector3().fromBufferAttribute(position, i + 1);
      const c = new THREE.Vector3().fromBufferAttribute(position, i + 2);
      expect(a.length()).toBeCloseTo(.23);
      expect(b.sub(a).cross(c.sub(a)).dot(a)).toBeGreaterThan(0);
      if (color.getX(i) < .1) dark++;
    }
    expect(dark).toBe(12 * 5 * 2);
    expect(position.count / 3 - dark).toBe(20 * 6 * 2);
    expect(ball.position.x).toBe(-325);
    expect(ball.position.z).toBe(0);
    const net = new THREE.Box3().setFromObject(penalty.group.getObjectByName('penalty-net')!);
    expect(net.max.z).toBeCloseTo(-15.3);
    expect(net.min.z).toBeCloseTo(-17.4);
    expect(net.min.x).toBe(-329);
    expect(net.max.x).toBe(-321);
    penalty.dispose();
  });

  it('requires a player near the ball and locks the shot until it resets', () => {
    const p = createPenalty(false);
    p.update(1, null);
    p.kick();
    p.update(1, new THREE.Vector3(-325, .18, 4));
    p.kick();
    expect(p.state).toMatchObject({ near: false, shots: 0, goals: 0, power: 0 });
    p.update(.65, player);
    expect(p.state.power).toBeCloseTo(.5);
    p.kick();
    p.kick();
    p.update(.5, player);
    const ball = p.group.getObjectByName('penalty-ball')!;
    const shadow = p.group.getObjectByName('penalty-shadow')!;
    expect(ball.position.y).toBeGreaterThan(2);
    expect(shadow.position.z).toBe(ball.position.z);
    expect(shadow.position.y).toBeLessThan(.25);
    expect(p.state).toMatchObject({ near: true, shots: 1, goals: 0 });
    p.update(.5, player);
    expect(p.state.goals).toBe(1);
    p.update(1.2, player);
    expect(ball.position.z).toBe(0);
    expect(p.state.message).toContain('进');
    p.update(1.3, player);
    p.kick();
    p.update(4, player);
    expect(p.state).toMatchObject({ near: true, shots: 2, goals: 1 });
    expect(p.state.message).toContain('高');
    p.reset();
    expect(p.state).toEqual({ near: false, shots: 0, goals: 0, message: '', power: 0 });
    p.dispose();
  });

  it('scores exactly in the indicated 35–75% band independent of frame size', () => {
    const p = createPenalty(false);
    for (const power of [0, .21, .349, .35, .45, .75, .751, 1]) {
      p.reset();
      p.update(power * 1.3, player);
      p.kick();
      const expected = Number(power >= .35 && power <= .75);
      for (let i = 0; i < 165; i++) {
        p.update(1 / 60, player);
        const y = p.group.getObjectByName('penalty-ball')!.position.y;
        expect(y).toBeGreaterThanOrEqual(.41);
      }
      expect(p.state.goals).toBe(expected);
      expect(p.state.shots).toBe(1);
      p.reset();
      p.update((2 - power) * 1.3, player);
      p.kick();
      p.update(5, null);
      expect(p.state.goals).toBe(expected);
      expect(p.state.near).toBe(false);
    }
    p.dispose();
  });

  it('retains a scored ball inside the net and rebounds shots that hit the frame', () => {
    const p = createPenalty(false);
    const ball = p.group.getObjectByName('penalty-ball')!;
    p.update(.35 * 1.3, player);
    p.kick();
    p.update(1.34, player);
    expect(Math.abs(ball.position.x + 325)).toBeLessThan(3.7);
    expect(ball.position.z).toBeGreaterThan(-17.4);
    expect(ball.position.z).toBeLessThan(-15.3);
    p.reset();
    p.update(.33 * 1.3, player);
    p.kick();
    p.update(1.05, player);
    expect(p.state.message).toContain('门框');
    const contact = ball.position.z;
    p.update(.36, player);
    expect(ball.position.z).toBeGreaterThan(contact);
    expect(p.state.goals).toBe(0);
    p.dispose();
  });

  it('leaves the power meter stationary with reduced motion and disposes once', () => {
    const p = createPenalty(true);
    const ball = p.group.getObjectByName('penalty-ball') as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    let releases = 0;
    ball.geometry.addEventListener('dispose', () => releases++);
    ball.material.addEventListener('dispose', () => releases++);
    p.update(14, player);
    expect(p.state.power).toBe(.55);
    p.kick();
    p.update(.4, player);
    expect(ball.rotation.x).toBe(0);
    p.update(2, player);
    expect(p.state.goals).toBe(1);
    p.dispose();
    p.dispose();
    p.kick();
    p.update(5, null);
    expect(p.state.shots).toBe(1);
    expect(releases).toBe(2);
  });
});
