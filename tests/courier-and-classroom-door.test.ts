// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  COURIER_AUTO_DOOR_RADIUS, COURIER_STATION, GYM_AUTO_DOOR_RADIUS, GYM_CENTER, createGymInterior,
} from '../src/gym-interior';
import { P3_DOOR_CENTER, TEACHING_AUTO_DOOR_RADIUS, createTeachingInterior } from '../src/teaching-interior';

function context() {
  const gradient = { addColorStop: () => {} };
  const target: Record<string, unknown> = {};
  return new Proxy(target, {
    get(t, p) {
      if (typeof p === 'string' && p in t) return (t as Record<string, unknown>)[p];
      if (p === 'measureText') return () => ({ width: 12 });
      if (p === 'createLinearGradient' || p === 'createRadialGradient' || p === 'createPattern') return () => gradient;
      return () => {};
    },
    set(t, p, v) { return Reflect.set(t, p, v); },
  }) as unknown as CanvasRenderingContext2D;
}

/** 推进若干帧，每帧 dt=0.1s（小于内部 0.12s 的单帧上限）。 */
function advance(door: { updateEntrance(dt: number, px?: number | null, pz?: number | null): void }, frames: number, px?: number | null, pz?: number | null) {
  for (let i = 0; i < frames; i++) door.updateEntrance(0.1, px, pz);
}

describe('P3 中阶梯教室：常开 / 自动感应门', () => {
  beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context() as never); });
  afterEach(() => vi.restoreAllMocks());

  it('starts closed, slides both leaves apart when walking up the stairs, and closes again after leaving', () => {
    const interior = createTeachingInterior();
    const left = interior.group.getObjectByName('p3-auto-door-leaf-left') as THREE.Group;
    const right = interior.group.getObjectByName('p3-auto-door-leaf-right') as THREE.Group;
    expect(left).toBeTruthy();
    expect(right).toBeTruthy();
    expect(interior.entranceOpen).toBe(0);
    const closedLeftX = left.position.x, closedRightX = right.position.x;
    expect(closedLeftX).toBeCloseTo(-139.45, 5);
    expect(closedRightX).toBeCloseTo(-138.55, 5);
    expect(left.position.z).toBeCloseTo(P3_DOOR_CENTER.z, 5);
    expect(TEACHING_AUTO_DOOR_RADIUS).toBeGreaterThan(3);

    // 站在教学楼大厅（远处），门保持关闭。
    advance(interior, 12, -148, -120);
    expect(interior.entranceOpen).toBe(0);

    // 沿五级楼梯走到门洞前：门扇各自向两侧滑开 .92m，让出中央过道。
    advance(interior, 6, P3_DOOR_CENTER.x, P3_DOOR_CENTER.z + 2);
    expect(interior.entranceOpen).toBe(1);
    expect(left.position.x).toBeCloseTo(closedLeftX - .92, 5);
    expect(right.position.x).toBeCloseTo(closedRightX + .92, 5);
    expect(left.position.y).toBeCloseTo(right.position.y, 5);

    // 离开后自动关上。
    advance(interior, 12, -148, -120);
    expect(interior.entranceOpen).toBe(0);
    expect(left.position.x).toBeCloseTo(closedLeftX, 5);
    expect(right.position.x).toBeCloseTo(closedRightX, 5);
    interior.dispose();
  });

  it('mounts 自动门 signs on both sides of the door header and an infrared sensor', () => {
    const interior = createTeachingInterior();
    for (const name of ['p3-auto-door-sign', 'p3-auto-door-sign-in']) {
      const sign = interior.group.getObjectByName(name) as THREE.Mesh;
      expect(sign, name).toBeTruthy();
      expect(sign.userData.text).toContain('自动门');
      expect(Math.abs(sign.position.x - P3_DOOR_CENTER.x)).toBeLessThan(.2);
      expect(sign.position.y).toBeGreaterThan(3);
    }
    expect(interior.group.getObjectByName('p3-auto-door-sensor')).toBeTruthy();
    expect(interior.group.getObjectByName('p3-auto-door-sensor-led')).toBeTruthy();
    interior.dispose();
  });
});

describe('体育馆旁快递站：与正门同款自动门 + 快递站字样', () => {
  beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context() as never); });
  afterEach(() => vi.restoreAllMocks());

  it('uses the gym front door configuration and opens independently when the walker approaches', () => {
    const gym = createGymInterior();
    const left = gym.group.getObjectByName('courier-auto-door-leaf-left') as THREE.Group;
    const right = gym.group.getObjectByName('courier-auto-door-leaf-right') as THREE.Group;
    expect(left).toBeTruthy();
    expect(right).toBeTruthy();
    expect(COURIER_AUTO_DOOR_RADIUS).toBe(GYM_AUTO_DOOR_RADIUS);
    expect(gym.courierOpen).toBe(0);
    expect(left.position.x).toBeCloseTo(COURIER_STATION.x - .7, 5);
    expect(right.position.x).toBeCloseTo(COURIER_STATION.x + .7, 5);
    expect(COURIER_STATION.worldX).toBeCloseTo(GYM_CENTER.x + COURIER_STATION.x, 5);
    expect(COURIER_STATION.worldZ).toBeCloseTo(GYM_CENTER.z + COURIER_STATION.z, 5);

    // 站在门前广场（正门到达点附近）：两处门都关着。
    advance(gym, 10, GYM_CENTER.x - 2.5, GYM_CENTER.z - 9.5);
    expect(gym.entranceOpen).toBe(0);
    expect(gym.courierOpen).toBe(0);

    // 走到快递站门口：只有快递站门滑开，正门不受影响。
    advance(gym, 6, COURIER_STATION.worldX, COURIER_STATION.worldZ - 2);
    expect(gym.courierOpen).toBe(1);
    expect(gym.entranceOpen).toBe(0);
    expect(left.position.x).toBeCloseTo(COURIER_STATION.x - .7 - 1.42, 5);
    expect(right.position.x).toBeCloseTo(COURIER_STATION.x + .7 + 1.42, 5);

    // 走远后自动关上，配置与正门保持同款。
    advance(gym, 12, GYM_CENTER.x - 2.5, GYM_CENTER.z - 8);
    expect(gym.courierOpen).toBe(0);
    expect(left.position.x).toBeCloseTo(COURIER_STATION.x - .7, 5);
    expect(right.position.x).toBeCloseTo(COURIER_STATION.x + .7, 5);
    gym.dispose();
  });

  it('adds 快递站 lettering beside the door along with the same 自动门 signs and sensor', () => {
    const gym = createGymInterior();
    const sign = gym.group.getObjectByName('courier-station-sign') as THREE.Mesh;
    expect(sign).toBeTruthy();
    expect(sign.userData.text).toBe('快递站');
    expect(sign.userData.signboard).toBe(true);
    // 字牌挂在门旁（东侧）、玻璃格栅外侧，面向 −Z 来向。
    expect(sign.position.x).toBeGreaterThan(COURIER_STATION.x + COURIER_STATION.doorWidth / 2);
    expect(sign.position.z).toBeLessThan(COURIER_STATION.z);
    expect(sign.rotation.y).toBeCloseTo(Math.PI, 5);
    for (const name of ['courier-auto-door-sign', 'courier-auto-door-sign-in']) {
      const doorSign = gym.group.getObjectByName(name) as THREE.Mesh;
      expect(doorSign, name).toBeTruthy();
      expect(doorSign.userData.text).toContain('自动门');
    }
    expect(gym.group.getObjectByName('courier-auto-door-sensor')).toBeTruthy();
    expect(gym.group.getObjectByName('courier-auto-door-sensor-led')).toBeTruthy();
    gym.dispose();
  });
});
