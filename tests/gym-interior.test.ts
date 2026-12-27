// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  GYM_CENTER, GYM_FLOOR_Y, GYM_HALL, createGymInterior, gymApronHeight, gymEnterPose, gymExitPose,
  gymInteriorHeight, gymNear, gymZoneAt, insideGymInterior, type GymInteriorHandle,
} from '../src/gym-interior';
import { nearbyActivity, pavingHeight } from '../src/walk-scene';

const wx = (lx: number) => GYM_CENTER.x + lx;
const wz = (lz: number) => GYM_CENTER.z + lz;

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

describe('体育馆室内平面与看台高度', () => {
  it('matches the outer shell: hall inside ±25.86m of the one-storey wall, floor level with the top step', () => {
    expect(GYM_FLOOR_Y).toBe(.7);
    // 一级台阶自外向内 0.45 → 0.575 → 0.7，顶级与室内楼面齐平。
    expect(gymApronHeight(wx(-2.5), wz(-31.2))).toBeCloseTo(.45, 5);
    expect(gymApronHeight(wx(-2.5), wz(-30.6))).toBeCloseTo(.575, 5);
    expect(gymApronHeight(wx(-2.5), wz(-29.5))).toBeCloseTo(.7, 5);
    // 台阶之外的台基顶面 0.3，再往外回到广场默认 0.09。
    expect(gymApronHeight(wx(-2.5), wz(-33))).toBe(.3);
    expect(gymApronHeight(wx(45), wz(0))).toBe(.3);
    expect(gymApronHeight(wx(-2.5), wz(-42))).toBeNull();
    expect(pavingHeight(wx(-2.5), wz(-29.5))).toBeCloseTo(.7, 5);
    expect(pavingHeight(wx(-2.5), wz(-33))).toBe(.3);
    expect(pavingHeight(wx(-2.5), wz(-42))).toBe(.09);
  });

  it('keeps the walkable interior within the ground-floor walls and away from the entrance porch', () => {
    expect(insideGymInterior(wx(-3), wz(0))).toBe(true);
    expect(insideGymInterior(wx(38), wz(24))).toBe(true);
    expect(insideGymInterior(wx(-3), wz(-26.4))).toBe(false); // 门廊（一层外墙之外）
    expect(insideGymInterior(wx(-3), wz(26.4))).toBe(false);
    expect(insideGymInterior(wx(41), wz(0))).toBe(false);
    expect(gymInteriorHeight(wx(-3), wz(0))).toBeCloseTo(GYM_FLOOR_Y, 5);
    expect(gymInteriorHeight(wx(-3), wz(-27))).toBeNull();
    expect(pavingHeight(wx(-3), wz(0))).toBeCloseTo(GYM_FLOOR_Y, 5);
  });

  it('raises the floor with the bleacher rows (6 lower + 7 upper) on three sides', () => {
    const { bleacherFrontZ: front, rowDepth: ROW, rowRise: RISE, lowerRows: LOW, upperRows: UP, upperDeckY: DECK } = GYM_HALL;
    const rise = (lz: number) => gymInteriorHeight(wx(0), wz(lz))! - GYM_FLOOR_Y;
    const riseX = (lx: number, lz: number) => gymInteriorHeight(wx(lx), wz(lz))! - GYM_FLOOR_Y;
    // 北墙（+z）：从看台前沿到末排后平台单调抬升，最高为上层 7 排。
    expect(rise(front)).toBeCloseTo(0, 5);
    for (let lz = front + .5; lz + .5 <= 25.7; lz += .5) expect(rise(lz + .5)).toBeGreaterThanOrEqual(rise(lz));
    expect(rise(front + ROW * 3)).toBeCloseTo(RISE * 3, 5);
    expect(rise(front + ROW * LOW - .01)).toBeGreaterThan(RISE * (LOW - 1));
    // 馆内最多能走到一层的长墙内皮（z=25.8），再往后的上排座椅在墙体之外不可达。
    expect(rise(25.5)).toBeGreaterThan(DECK + RISE * 4);
    expect(rise(25.5)).toBeLessThan(DECK + RISE * UP);
    // 正门一侧（−z）：门厅两侧有看台，中间 11.8m 门洞与通道保持平地。
    // 门厅两侧（|lx+2.5|>6.1）的 −z 看台与 +z 看台同高，门厅通道（|lx+2.5|<6.1）保持平地。
    expect(riseX(10, -(front + ROW * 3))).toBeCloseTo(RISE * 3, 5);
    expect(riseX(10, -20)).toBeCloseTo(rise(20), 5);
    expect(riseX(-2.5, -20)).toBe(0);
    expect(riseX(0, -20)).toBe(0);
    expect(riseX(10, -20)).toBeGreaterThan(RISE * 4);
    // 西端：上层通长、下层只在两端两块，中段门前平地。
    expect(riseX(-32.2, 0)).toBe(0);
    expect(riseX(-34, 0)).toBe(0);
    expect(riseX(-40, 0)).toBeGreaterThan(0);
    expect(riseX(-34, 12)).toBeGreaterThan(0);
    expect(riseX(-34, -5)).toBe(0);
    expect(riseX(-44, 0)).toBeCloseTo(DECK + RISE * UP, 5);
  });

  it('names each zone and offers enter / exit only at the front door', () => {
    expect(gymZoneAt(wx(-3), wz(0))).toBe('篮球场');
    expect(gymZoneAt(wx(-2.5), wz(-18.2))).toBe('正门门厅');
    expect(gymZoneAt(wx(0), wz(20))).toBe('观众看台');
    expect(gymZoneAt(wx(-38), wz(0))).toBe('观众看台');
    expect(gymZoneAt(wx(20), wz(5))).toBe('羽毛球场 · 综合活动区');
    expect(gymZoneAt(wx(-3), wz(-42))).toBeNull();

    expect(gymNear(wx(-2.5), wz(-31.4))).toBe('enter');
    expect(gymNear(wx(-2.5), wz(-18.2))).toBe('exit');
    expect(gymNear(wx(-2.5), wz(-10))).toBeNull();
    expect(gymNear(wx(-2.5), wz(-42))).toBeNull();
    expect(gymNear(wx(30), wz(-31.4))).toBeNull();
    expect(nearbyActivity(wx(-352.5 - GYM_CENTER.x), wz(203.6 - GYM_CENTER.z))).toBe('gym-enter');
    expect(nearbyActivity(wx(-2.5), wz(-18))).toBe('gym-exit');
    expect(nearbyActivity(wx(-3), wz(0))).toBeNull();
  });

  it('teleports into the entrance hall facing the court and back out onto the front apron', () => {
    const enter = gymEnterPose();
    expect(insideGymInterior(enter.position[0], enter.position[2])).toBe(true);
    expect(enter.position[1]).toBeCloseTo(GYM_FLOOR_Y + 2.2, 5);
    expect(gymZoneAt(enter.position[0], enter.position[2])).toBe('正门门厅');
    // 面向 +z（场馆纵深）：目标点在正前方。
    expect(enter.target[2]).toBeGreaterThan(enter.position[2] + 10);
    expect(Math.abs(enter.target[0] - enter.position[0])).toBeLessThan(.01);

    const exit = gymExitPose();
    expect(insideGymInterior(exit.position[0], exit.position[2])).toBe(false);
    expect(pavingHeight(exit.position[0], exit.position[2])).toBe(.3);
    expect(exit.position[1]).toBeCloseTo(.3 + 2.2, 5);
    // 出门后站在门前台阶下，可以再次按 E 进场。
    expect(gymNear(exit.position[0], exit.position[2])).toBe('enter');
  });
});

describe('体育馆室内模型', () => {
  let interior: GymInteriorHandle;

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context() as never);
    interior = createGymInterior();
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('is a self-contained group placed at the gym centre with bleachers, courts, banners and windows', () => {
    const { group } = interior;
    expect(group.name).toBe('gym-interior');
    expect(group.position.toArray()).toEqual([GYM_CENTER.x, 0, GYM_CENTER.z]);
    const stats = group.userData.stats as { items: number; seats: number; banners: number; windows: number; lights: number };
    expect(stats.items).toBeGreaterThan(8000);
    // 三面看台：下层 6 排 + 上层 7 排，每席两个实例（座面 + 靠背）。
    expect(stats.seats).toBeGreaterThan(3500);
    expect(stats.banners).toBe(20); // 8 面竖幅 + 3 幅标语 + 2 幅活动横幅 + 2 块正门自动门标牌 + 2 块安检提示牌 + 2 块快递站自动门标牌 + 1 块「快递站」字牌
    expect(stats.windows).toBe(144);
    expect(stats.lights).toBeGreaterThan(100); // LED 灯带分段
    // 室内不向场景添加额外灯光（改由实例色自发光补光，避免全校园标准材质多循环 6 盏点光源）。
    expect(group.children.some(child => (child as THREE.Light).isLight)).toBe(false);
    for (const name of [
      'gym-floor', 'gym-roof-deck', 'gym-interior-surfaces', 'gym-interior-seats', 'gym-interior-steel',
      'gym-interior-lights', 'gym-interior-glass', 'gym-interior-windows-upper', 'gym-interior-windows-lower',
      'gym-curling-stones', 'gym-curling-handles', 'gym-curling-lane',
      'gym-slogan-back', 'gym-slogan-front-left', 'gym-slogan-front-right', 'gym-event-banner-back', 'gym-event-banner-front',
    ]) expect(group.getObjectByName(name), name).toBeTruthy();
    for (let i = 0; i < GYM_HALL.banners.length; i++) {
      const banner = group.getObjectByName(`gym-banner-${i}`);
      expect(banner, `banner ${i}`).toBeTruthy();
      expect(banner!.userData.text).toBe(GYM_HALL.banners[i][0]);
    }
    for (const dir of [-1, 1]) {
      const rim = group.getObjectByName(`gym-hoop-rim-${dir}`);
      expect(rim, `rim ${dir}`).toBeTruthy();
      // 篮圈高 3.05m（相对楼面），悬在球场两端的底线内 1.575m。
      expect(rim!.position.y).toBeCloseTo(GYM_FLOOR_Y + 3.05, 5);
      expect(rim!.position.x).toBeCloseTo(GYM_HALL.centreX + dir * (14 - 1.575), 5);
      expect(group.getObjectByName(`gym-hoop-net-${dir}`)).toBeTruthy();
    }
    // 8 副羽毛球网（4 列 × 2 排）共用同一几何。
    expect(group.children.filter(child => child.name === 'gym-badminton-net')).toHaveLength(8);
    // 座椅、钢构、玻璃等均为实例化网格，控制 draw call。
    const seats = group.getObjectByName('gym-interior-seats') as THREE.InstancedMesh;
    expect(seats.count).toBe(stats.seats * 2);
    expect(seats.instanceColor).toBeTruthy();
  });

  it('keeps every mesh non-raycastable so picking / obstacle rays ignore the interior', () => {
    const targets: THREE.Object3D[] = [];
    interior.group.traverse(object => { if ((object as THREE.Mesh).isMesh) targets.push(object); });
    expect(targets.length).toBeGreaterThan(20);
    for (const mesh of targets) {
      const hits = new THREE.Raycaster(new THREE.Vector3(0, 50, 0), new THREE.Vector3(0, -1, 0)).intersectObject(mesh, false);
      expect(hits, mesh.name).toHaveLength(0);
    }
  });

  it('dims the window bands at night, restores them at noon, and disposes cleanly', () => {
    const upper = interior.group.getObjectByName('gym-interior-windows-upper') as THREE.InstancedMesh;
    const glass = interior.group.getObjectByName('gym-interior-glass') as THREE.InstancedMesh;
    const day = (upper.material as THREE.MeshBasicMaterial).color.r;
    const dayOpacity = (glass.material as THREE.MeshPhysicalMaterial).opacity;
    interior.setNight(1);
    expect((upper.material as THREE.MeshBasicMaterial).color.r).toBeLessThan(day - .4);
    expect((glass.material as THREE.MeshPhysicalMaterial).opacity).toBeGreaterThan(dayOpacity);
    interior.setNight(0);
    expect((upper.material as THREE.MeshBasicMaterial).color.r).toBeCloseTo(day, 5);
    expect((glass.material as THREE.MeshPhysicalMaterial).opacity).toBeCloseTo(dayOpacity, 5);
    // 超出 0..1 的强度被夹紧，不会把窗带压成负数。
    interior.setNight(4);
    expect((upper.material as THREE.MeshBasicMaterial).color.r).toBeGreaterThanOrEqual(0);
    expect(() => interior.dispose()).not.toThrow();
    expect(interior.group.children).toHaveLength(0);
    expect(() => interior.dispose()).not.toThrow();
  });
});
