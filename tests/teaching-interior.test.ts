// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  CLASSROOMS, CLASSROOM_ARRIVALS, CLASSROOM_IDS, HALL_ARRIVAL, HALL_EAST, HALL_MAIN, P1_GEOM, P1_RECT,
  P3_GEOM, P3_RECT, P3_TOP_FLOOR, P4_GEOM, P4_RECT, P4_TOP_FLOOR, TEACHING_CEILING_Y, TEACHING_FLOOR_Y,
  TEACHING_HALL_STOP, TOTAL_CLASSROOM_SEATS, classroomArrival, classroomAt, classroomForStop, classroomRect,
  hallPortalHeight, p3StairHeight, p3TierAt, p4EntryHeight, p4RowAt, p4Sag, teachingArrival,
  teachingCameraBlockers, teachingFloorHeightAt, teachingInteriorForStop, teachingZoneAt,
} from '../src/teaching-info';
import { createTeachingInterior } from '../src/teaching-interior';
import { arrival } from '../src/walk-places';
import { pavingHeight } from '../src/walk-scene';

function context() {
  const gradient = { addColorStop: () => {} };
  const target: Record<PropertyKey, unknown> = {};
  return new Proxy(target, {
    get(t, p) {
      if (p in t) return t[p];
      if (p === 'measureText') return () => ({ width: 12 });
      if (p === 'createLinearGradient' || p === 'createRadialGradient' || p === 'createPattern') return () => gradient;
      return () => {};
    },
    set(t, p, v) { t[p] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
}

const inRect = (r: { minX: number; maxX: number; minZ: number; maxZ: number }, x: number, z: number) =>
  x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;

describe('教学楼教室平面、座位与分区', () => {
  it('places all three rooms on the first floor inside the two teaching wings', () => {
    expect(TEACHING_FLOOR_Y).toBe(.32);
    expect(TEACHING_CEILING_Y).toBeGreaterThan(TEACHING_FLOOR_Y + 4);
    // 西翼 x −162.5..−134.21，东翼 x −75.79..−47.5，北 z −172，南 z −108。
    for (const r of [P1_RECT, P3_RECT]) {
      expect(r.minX).toBeGreaterThanOrEqual(-162.5);
      expect(r.maxX).toBeLessThanOrEqual(-134.21);
      expect(r.minZ).toBeGreaterThanOrEqual(-172);
      expect(r.maxZ).toBeLessThanOrEqual(-108);
    }
    expect(P4_RECT.minX).toBeGreaterThanOrEqual(-75.79);
    expect(P4_RECT.maxX).toBeLessThanOrEqual(-47.5);
    expect(P4_RECT.minZ).toBeGreaterThanOrEqual(-172);
    expect(P4_RECT.maxZ).toBeLessThanOrEqual(-108);
    // P3 在北、P1 居中、大厅在南，彼此不重叠；大厅与 P1 之间留出墙厚。
    expect(P3_RECT.maxZ).toBeLessThan(P1_RECT.minZ);
    expect(P1_RECT.maxZ).toBeLessThan(HALL_MAIN.minZ);
    expect(inRect(P3_RECT, -148.4, -141)).toBe(false);
    expect(inRect(P1_RECT, -148.4, -145)).toBe(false);
    expect(P4_RECT.minX).toBeGreaterThan(HALL_MAIN.maxX);
  });

  it('reports the room the walker is standing in', () => {
    expect(teachingZoneAt(-149.8, -136.5)).toBe('p1');
    expect(teachingZoneAt(P3_GEOM.centerX, -150)).toBe('p3');
    expect(teachingZoneAt(P4_GEOM.centerX, -126)).toBe('p4');
    expect(teachingZoneAt(-148.6, -120)).toBe('hall');
    expect(teachingZoneAt(-139.4, -136)).toBe('hall');
    expect(classroomAt(-149.8, -136.5)).toBe('p1');
    expect(classroomAt(P3_GEOM.centerX, -150)).toBe('p3');
    expect(classroomAt(P4_GEOM.centerX, -126)).toBe('p4');
    expect(classroomAt(-148.6, -120)).toBeNull();
    // 中庭、教学楼外、两翼之间的庭院都不属于室内。
    expect(teachingZoneAt(-105, -140)).toBeNull();
    expect(teachingZoneAt(-105, -80)).toBeNull();
    expect(classroomAt(-105, -140)).toBeNull();
  });

  it('derives the seat counts from the modelled rows and columns', () => {
    expect(P1_GEOM.rows * P1_GEOM.cols).toBe(CLASSROOMS.p1.seats);
    expect(CLASSROOMS.p1.seats).toBe(42);
    // P3：中央过道把每排分成左右两段，各 14 座。
    expect(P3_GEOM.rows * P3_GEOM.blockSeats * 2).toBe(CLASSROOMS.p3.seats);
    expect(CLASSROOMS.p3.seats).toBe(168);
    expect(P4_GEOM.rows * P4_GEOM.seatsPerRow).toBe(CLASSROOMS.p4.seats);
    expect(CLASSROOMS.p4.seats).toBe(364);
    expect(TOTAL_CLASSROOM_SEATS).toBe(574);
    // P3 中央过道确实留空：左右两段之间不重叠且有通行宽度。
    const leftEnd = P3_GEOM.blockLStart + (P3_GEOM.blockSeats - 1) * P3_GEOM.seatPitch;
    const aisle = P3_GEOM.blockRStart - leftEnd;
    expect(aisle).toBeGreaterThan(2);
    expect(Math.abs((leftEnd + P3_GEOM.blockRStart) / 2 - P3_GEOM.centerX)).toBeLessThan(1);
    // P4 扇形每排座位展开宽度不超出弧排半跨。
    expect((P4_GEOM.seatsPerRow - 1) * P4_GEOM.seatPitch / 2).toBeLessThan(P4_GEOM.halfSpan);
    for (const id of CLASSROOM_IDS) {
      const c = CLASSROOMS[id];
      expect(c.stopId).toBe(`teaching-${id}`);
      expect(c.tags.length).toBeGreaterThanOrEqual(3);
      expect(c.description.length).toBeGreaterThan(20);
      const rect = classroomRect(id);
      expect(rect.maxX - rect.minX).toBeGreaterThan(12);
      expect(rect.maxZ - rect.minZ).toBeGreaterThan(10);
      expect(classroomForStop(c.stopId)).toBe(id);
      expect(teachingInteriorForStop(c.stopId)).toBe(id);
    }
  });
});

describe('教学楼室内地面标高（含阶梯、楼梯与入口台阶）', () => {
  it('steps P3 up six tiers from front to back', () => {
    expect(p3TierAt(-156)).toBe(0);
    expect(p3TierAt(P3_GEOM.tierStart0 + .1)).toBe(0);
    expect(p3TierAt(-150.5)).toBe(1);
    expect(p3TierAt(-143)).toBe(5);
    // 后排越界收敛到最高一级。
    expect(p3TierAt(-141)).toBe(P3_GEOM.rows - 1);
    const heights = Array.from({ length: P3_GEOM.rows }, (_, i) => teachingFloorHeightAt(P3_GEOM.centerX, P3_GEOM.tierStart0 + i * P3_GEOM.step + .3)!);
    for (let i = 1; i < heights.length; i++) expect(heights[i] - heights[i - 1]).toBeCloseTo(P3_GEOM.rise, 6);
    expect(heights[0]).toBeCloseTo(TEACHING_FLOOR_Y, 6);
    expect(heights[heights.length - 1]).toBeCloseTo(P3_TOP_FLOOR, 6);
    expect(P3_TOP_FLOOR).toBeCloseTo(TEACHING_FLOOR_Y + 5 * .16, 6);
    // 讲台抬高一级踏步高度。
    expect(teachingFloorHeightAt(P3_GEOM.centerX, (P3_GEOM.stageMinZ + P3_GEOM.stageMaxZ) / 2)).toBeCloseTo(TEACHING_FLOOR_Y + P3_GEOM.stageHeight, 6);
  });

  it('steps P4 up thirteen fan-shaped tiers with edge sag', () => {
    expect(p4Sag(P4_GEOM.centerX)).toBe(0);
    expect(p4Sag(P4_GEOM.centerX + P4_GEOM.halfSpan)).toBeCloseTo(P4_GEOM.sag, 6);
    expect(p4Sag(P4_GEOM.centerX - P4_GEOM.halfSpan * 2)).toBeCloseTo(P4_GEOM.sag, 6);
    // 弧排两翼向后（+Z）退让，所以同一排两侧的 Z 更大。
    expect(p4RowAt(P4_GEOM.centerX, -133.0)).toBe(0);
    // 同一 Z 上，越靠两翼 arc 越向后（+Z）退让：中轴已在第 4 排时，+11m 处仍在第 3 排。
    const off = P4_GEOM.centerX + 11;
    const zTier4 = P4_GEOM.tierStart0 + 4 * P4_GEOM.step + .05;
    expect(p4RowAt(P4_GEOM.centerX, zTier4)).toBe(4);
    expect(p4RowAt(off, zTier4)).toBe(3);
    expect(p4RowAt(off, zTier4 + p4Sag(off) + .3)).toBe(4);
    expect(p4RowAt(P4_GEOM.centerX, -110)).toBe(P4_GEOM.rows - 1);
    const heights = Array.from({ length: P4_GEOM.rows }, (_, i) => teachingFloorHeightAt(P4_GEOM.centerX, P4_GEOM.tierStart0 + i * P4_GEOM.step + .3)!);
    for (let i = 1; i < heights.length; i++) expect(heights[i] - heights[i - 1]).toBeCloseTo(P4_GEOM.rise, 6);
    expect(heights[0]).toBeCloseTo(TEACHING_FLOOR_Y, 6);
    expect(heights[heights.length - 1]).toBeCloseTo(P4_TOP_FLOOR, 6);
    expect(P4_TOP_FLOOR).toBeCloseTo(TEACHING_FLOOR_Y + 12 * .13, 6);
    // 同一高度再往两翼走，仍落在同一级台阶面。
    expect(teachingFloorHeightAt(P4_GEOM.centerX + 8, P4_GEOM.tierStart0 + 2 * P4_GEOM.step + p4Sag(P4_GEOM.centerX + 8) + .3)).toBeCloseTo(TEACHING_FLOOR_Y + 2 * P4_GEOM.rise, 6);
  });

  it('connects the hall to the P3 rear platform through five steps', () => {
    const s = P3_GEOM.stair;
    const cx = (s.minX + s.maxX) / 2;
    expect(p3StairHeight(s.minX - .5, s.bottomZ - .5)).toBeNull();
    expect(p3StairHeight(cx, s.bottomZ + .2)).toBeNull();
    expect(p3StairHeight(cx, s.bottomZ)).toBeCloseTo(TEACHING_FLOOR_Y, 6);
    for (let k = 1; k <= s.steps; k++) {
      expect(p3StairHeight(cx, s.bottomZ - (k - .5) * s.tread)!, `step ${k}`).toBeCloseTo(TEACHING_FLOOR_Y + k * P3_GEOM.rise, 6);
    }
    expect(p3StairHeight(cx, s.bottomZ - (s.steps - .5) * s.tread)).toBeCloseTo(P3_TOP_FLOOR, 6);
    // 最后一级踏步之上到走廊顶端始终维持平台标高，不会掉回大厅地面。
    for (const z of [P3_RECT.maxZ + .05, P3_RECT.maxZ + .4, P3_RECT.maxZ + .9]) expect(p3StairHeight(cx, z)).toBeCloseTo(P3_TOP_FLOOR, 6);
    // 楼梯顶端与 P3 后区地面（第 5 级平台）无缝衔接。
    expect(p3StairHeight(cx, P3_RECT.maxZ + .02)).toBeCloseTo(P3_TOP_FLOOR, 6);
    expect(teachingFloorHeightAt(cx, P3_RECT.maxZ - .02)).toBeCloseTo(P3_TOP_FLOOR, 6);
  });

  it('matches the P4 entry steps and the hall east portal steps', () => {
    const l = P4_GEOM.landing, s = P4_GEOM.entrySteps;
    const sx = (s.minX + s.maxX) / 2;
    expect(teachingFloorHeightAt((l.minX + l.maxX) / 2, (l.minZ + l.maxZ) / 2)).toBeCloseTo(P4_TOP_FLOOR, 6);
    expect(teachingFloorHeightAt(sx, s.startZ - .02)).toBeCloseTo(P4_TOP_FLOOR, 6);
    // 从平台往南（+Z）走下九级台阶，高度单调下降且落回地面附近。
    const heights = Array.from({ length: s.count }, (_, m) => teachingFloorHeightAt(sx, s.startZ + (m + .5) * s.tread)!);
    for (let m = 1; m < heights.length; m++) expect(heights[m]).toBeLessThan(heights[m - 1]);
    expect(heights[0]).toBeLessThan(P4_TOP_FLOOR);
    expect(heights[heights.length - 1]).toBeGreaterThan(s.bottomY);
    expect(heights[heights.length - 1] - s.bottomY).toBeLessThanOrEqual((P4_TOP_FLOOR - s.bottomY) / 10 + 1e-6);
    expect(p4EntryHeight(sx, s.startZ + s.count * s.tread + 1)).toBeNull();
    // 东门两级台阶：大厅地面 → 0.22 → 0.15 → 中庭铺地。
    expect(hallPortalHeight(-134.6, -121)).toBeCloseTo(TEACHING_FLOOR_Y, 6);
    expect(hallPortalHeight(-133.9, -121)).toBeCloseTo(.22, 6);
    expect(hallPortalHeight(-133.2, -121)).toBeCloseTo(.15, 6);
    expect(hallPortalHeight(-132.5, -121)).toBeNull();
    expect(teachingFloorHeightAt(-133.9, -121.2)).toBeCloseTo(.22, 6);
    expect(teachingFloorHeightAt(-133.6, -115)).toBeNull();
  });

  it('routes walking ground heights for the rooms through pavingHeight', () => {
    expect(pavingHeight(-149.8, -136)).toBeCloseTo(TEACHING_FLOOR_Y, 6);
    expect(pavingHeight(P3_GEOM.centerX, -143.2)).toBeCloseTo(P3_TOP_FLOOR, 6);
    expect(pavingHeight(P4_GEOM.centerX, -114.0)).toBeCloseTo(P4_TOP_FLOOR, 6);
    expect(pavingHeight(-148.6, -120)).toBeCloseTo(TEACHING_FLOOR_Y, 6);
    // 两翼之间的中庭仍是室外铺地，而不是室内地面。
    expect(teachingFloorHeightAt(-105, -140)).toBeNull();
    expect(pavingHeight(-105, -140)).not.toBeCloseTo(TEACHING_FLOOR_Y, 2);
    // 大厅东侧走廊（P1 与 P3 之间）也是室内地面。
    expect(teachingFloorHeightAt(-140, -134)).toBeCloseTo(TEACHING_FLOOR_Y, 6);
    expect(inRect(HALL_EAST, -140, -134)).toBe(true);
  });
});

describe('教室到达机位与跟随镜头遮挡', () => {
  it('lands inside each room facing into it', () => {
    for (const id of CLASSROOM_IDS) {
      const pose = CLASSROOM_ARRIVALS[id];
      const rect = classroomRect(id);
      expect(inRect(rect, pose.position[0], pose.position[2]), `${id} position`).toBe(true);
      expect(inRect(rect, pose.target[0], pose.target[2]), `${id} target`).toBe(true);
      // 第一人称视高 2.2m（相对所在教室地面）。
      expect(pose.position[1] - (teachingFloorHeightAt(pose.position[0], pose.position[2]) ?? NaN)).toBeCloseTo(2.2, 5);
      expect(pose.target[1]).toBeLessThan(pose.position[1]);
      // 到达点与目标点、教室中心保持可见距离。
      expect(Math.hypot(pose.position[0] - pose.target[0], pose.position[2] - pose.target[2])).toBeGreaterThan(6);
    }
    // P3 到达点在最高一级后区，正对中央过道。
    expect(CLASSROOM_ARRIVALS.p3.position[0]).toBeCloseTo(P3_GEOM.centerX, 6);
    expect(CLASSROOM_ARRIVALS.p3.position[1]).toBeCloseTo(P3_TOP_FLOOR + 2.2, 6);
    // P4 到达点在后区、靠近东翼入口一侧（镜头朝讲台收拢）。
    expect(CLASSROOM_ARRIVALS.p4.position[0]).toBeGreaterThan(P4_GEOM.centerX);
    expect(CLASSROOM_ARRIVALS.p4.position[1]).toBeCloseTo(P4_TOP_FLOOR + 2.2, 6);
    expect(CLASSROOM_ARRIVALS.p4.target[2]).toBeLessThan(CLASSROOM_ARRIVALS.p4.position[2]);
    expect(inRect(P4_RECT, CLASSROOM_ARRIVALS.p4.target[0], CLASSROOM_ARRIVALS.p4.target[2])).toBe(true);
  });

  it('supports teaching-p1 / p3 / p4 and the hall as walk destinations', () => {
    for (const id of CLASSROOM_IDS) {
      const a = teachingArrival(`teaching-${id}`)!;
      const b = classroomArrival(`teaching-${id}`)!;
      expect(a.position).toEqual(b.position);
      expect(a.target).toEqual(b.target);
      // arrival() 不再要求 clear() 检查（机位在室内，室外避让逻辑不适用）。
      const r = arrival(`teaching-${id}`, () => false);
      expect(r.position).toEqual([...CLASSROOM_ARRIVALS[id].position]);
      expect(teachingInteriorForStop(`teaching-${id}`)).toBe(id);
    }
    expect(classroomForStop(TEACHING_HALL_STOP)).toBeNull();
    expect(teachingInteriorForStop(TEACHING_HALL_STOP)).toBe('hall');
    const hall = teachingArrival(TEACHING_HALL_STOP)!;
    expect(hall.position).toEqual([...HALL_ARRIVAL.position]);
    expect(inRect(HALL_MAIN, hall.position[0], hall.position[2])).toBe(true);
    expect(inRect(HALL_MAIN, hall.target[0], hall.target[2])).toBe(true);
    expect(hall.position[1]).toBeCloseTo(TEACHING_FLOOR_Y + 2.2, 6);
    expect(arrival(TEACHING_HALL_STOP, () => false).position).toEqual([...HALL_ARRIVAL.position]);
    expect(teachingArrival('library')).toBeNull();
    expect(teachingArrival('teaching')).toBeNull();
    expect(teachingInteriorForStop('teaching')).toBeNull();
    expect(classroomArrival('teaching')).toBeNull();
  });

  it('gives the follow camera closed wall, ceiling and hall blockers', () => {
    const boxes = teachingCameraBlockers();
    expect(boxes.length).toBe(5 * 3 + 8);
    for (const [x0, y0, z0, x1, y1, z1] of boxes) {
      expect(x0).toBeLessThan(x1);
      expect(y0).toBeLessThan(y1);
      expect(z0).toBeLessThan(z1);
    }
    // 每个房间的吊顶遮挡盒都覆盖房间平面并压在吊顶标高处。
    for (const rect of [P1_RECT, P3_RECT, P4_RECT]) {
      const ceiling = boxes.find(([x0, y0, z0, x1, y1, z1]) => x0 === rect.minX && x1 === rect.maxX && z0 === rect.minZ && z1 === rect.maxZ && y0 > TEACHING_FLOOR_Y + 3);
      expect(ceiling, JSON.stringify(rect)).toBeTruthy();
      expect(ceiling![1]).toBeLessThan(TEACHING_CEILING_Y);
      expect(ceiling![4]).toBeGreaterThan(TEACHING_CEILING_Y);
    }
    // 所有遮挡盒都落在教学楼组团附近，不会挡住中庭里的其他漫游路线。
    for (const [x0, , z0, x1, , z1] of boxes) {
      expect(x0).toBeGreaterThan(-163);
      expect(x1).toBeLessThan(-47);
      expect(z0).toBeGreaterThan(-173);
      expect(z1).toBeLessThan(-107);
    }
  });
});

describe('教学楼室内三维场景', () => {
  let interior: ReturnType<typeof createTeachingInterior>;
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context() as any);
    interior = createTeachingInterior();
  });
  afterEach(() => { vi.restoreAllMocks(); });

  const all = (name: string) => {
    const found: THREE.Mesh[] = [];
    interior.group.traverse(o => { if (o.name === name) found.push(o as THREE.Mesh); });
    return found;
  };

  it('builds the three rooms, hall, stair landings and exterior wayfinding', () => {
    expect(interior.group.name).toBe('teaching-interior');
    for (const name of [
      'p1-floor', 'p3-floor', 'p4-floor', 'hall-main-floor', 'hall-east-floor',
      'p3-stage-top', 'p4-stage-top', 'hall-p3-landing-top', 'p4-entry-landing-top', 'p4-portal-floor',
    ]) expect(all(name), name).toHaveLength(1);
    expect(all('p1-floor')[0].position.y).toBeCloseTo(TEACHING_FLOOR_Y + .012, 5);
    expect(all('p3-floor')[0].position.y).toBeCloseTo(TEACHING_FLOOR_Y + .012, 5);
    expect(all('p4-floor')[0].position.y).toBeCloseTo(TEACHING_FLOOR_Y + .012, 5);
    expect(all('p3-stage-top')[0].position.y).toBeCloseTo(TEACHING_FLOOR_Y + P3_GEOM.stageHeight + .008, 5);
    expect(all('p4-stage-top')[0].position.y).toBeCloseTo(TEACHING_FLOOR_Y + P4_GEOM.stageHeight + .008, 5);
    // P3：5 级后区平台；P4：12 级弧形平台（第 12 级为后区）。
    for (let i = 1; i < P3_GEOM.rows; i++) expect(all(`p3-tier-${i}`), `p3-tier-${i}`).toHaveLength(1);
    for (let i = 1; i < P4_GEOM.rows; i++) expect(all(`p4-tier-${i}`), `p4-tier-${i}`).toHaveLength(1);
    expect(all('p3-tier-5')[0].position.y).toBeCloseTo(P3_TOP_FLOOR + .007, 5);
    expect(all('p4-tier-12')[0].position.y).toBeCloseTo(P4_TOP_FLOOR + .008, 5);
  });

  it('hangs the reference boards, projection screens and room plaques in the right rooms', () => {
    // P1：推拉绿板 + 课程表 + 洗手指南 + 班牌；P3：投影幕 + 绿板 + 教师名牌；P4：双投影幕夹绿板 + 后墙校训。
    expect(all('p1-blackboard')).toHaveLength(1);
    expect(all('p1-timetable')).toHaveLength(1);
    expect(all('p1-entry-tag')).toHaveLength(1);
    expect(all('p3-screen')).toHaveLength(1);
    expect(all('p3-board')).toHaveLength(1);
    expect(all('p4-screen-left')).toHaveLength(1);
    expect(all('p4-screen-right')).toHaveLength(1);
    expect(all('p4-board')).toHaveLength(1);
    expect(all('hall-motto')).toHaveLength(1);
    expect(all('p4-rear-motto')).toHaveLength(1);
    expect(all('hall-poster')).toHaveLength(3);
    // 标牌都面向房间内部：P1 黑板在教室北端（讲台侧，最小 Z 一侧），朝南。
    const p1Board = all('p1-blackboard')[0];
    expect(p1Board.position.z).toBeCloseTo(P1_RECT.minZ + .05, 1);
    expect(Math.cos(p1Board.rotation.y)).toBeGreaterThan(.9);
    // P3 投影幕在讲台后方，比绿板更靠左（西）。
    expect(all('p3-screen')[0].position.x).toBeLessThan(all('p3-board')[0].position.x);
    expect(all('p3-screen')[0].position.z).toBeLessThan(P3_GEOM.tierStart0);
    // P4 双幕分列绿板两侧，且全部落在前墙前方。
    const screenL = all('p4-screen-left')[0], screenR = all('p4-screen-right')[0], board4 = all('p4-board')[0];
    expect(screenL.position.x).toBeLessThan(board4.position.x);
    expect(screenR.position.x).toBeGreaterThan(board4.position.x);
    expect(screenL.position.z).toBeCloseTo(screenR.position.z, 5);
    expect(screenL.position.z).toBeCloseTo(board4.position.z, 5);
    expect(screenL.position.y).toBeGreaterThan(P4_GEOM.stageHeight + 2);
    expect(screenR.position.y).toBeGreaterThan(P4_GEOM.stageHeight + 2);
    expect(board4.position.z).toBeLessThan(P4_GEOM.tierStart0);
  });

  it('adds hall signs, entry portals and the courtyard pylon inside the teaching site', () => {
    for (const name of ['teaching-portal-sign', 'p4-portal-sign', 'teaching-pylon', 'hall-directory']) expect(all(name), name).toHaveLength(1);
    for (const kind of ['p3', 'p4', 'p1']) {
      expect(all(`hall-lightbox-${kind}`), `hall-lightbox-${kind}`).toHaveLength(1);
    }
    expect(all('hall-p1-door-sign')).toHaveLength(1);
    expect(all('hall-p3-door-sign')).toHaveLength(1);
    // 东门门楣（面向中庭）、P4 入口门楣（朝西面向中庭）都在两翼外缘附近。
    const hallSign = all('teaching-portal-sign')[0];
    expect(hallSign.position.x).toBeGreaterThan(HALL_MAIN.maxX);
    expect(hallSign.position.x).toBeLessThan(-132.5);
    expect(hallSign.position.z).toBeCloseTo(-121, 5);
    const p4Sign = all('p4-portal-sign')[0];
    expect(p4Sign.position.x).toBeCloseTo(-76.255, 3);
    expect(p4Sign.position.z).toBeCloseTo(-114.7, 1);
    // 中庭导览立牌落在两翼之间的庭院里，位于 ?walk=teaching 到达点以北。
    const pylon = all('teaching-pylon')[0];
    expect(pylon.position.x).toBeGreaterThan(-134.21);
    expect(pylon.position.x).toBeLessThan(-75.79);
    expect(pylon.position.z).toBeLessThan(-108);
    expect(pylon.position.z).toBeGreaterThan(-125);
  });

  it('batches furniture and structure into instanced meshes and disposes cleanly', () => {
    const names = [
      'teaching-interior-surfaces', 'teaching-interior-props', 'teaching-interior-wood', 'teaching-interior-metal',
      'teaching-interior-lights', 'teaching-interior-glass', 'teaching-interior-columns', 'teaching-interior-steel-posts',
    ];
    for (const required of ['teaching-interior-surfaces', 'teaching-interior-wood', 'teaching-interior-metal', 'teaching-interior-lights']) {
      expect(all(required), required).toHaveLength(1);
    }
    const counts: Record<string, number> = {};
    for (const name of names) {
      const list = all(name) as THREE.InstancedMesh[];
      // 玻璃批处理在全部改用不透明高光件后可能为空：为空时不应生成 InstancedMesh。
      expect(list.length, name).toBeLessThanOrEqual(1);
      const mesh = list[0];
      counts[name] = mesh ? mesh.count : 0;
      if (!mesh) continue;
      expect(mesh.isInstancedMesh, name).toBe(true);
      expect(mesh.count, name).toBeGreaterThan(0);
      expect(mesh.instanceColor, name).toBeTruthy();
    }
    // 结构面（墙、地、吊顶、阶梯、踏步）与木作（课桌、椅背）数量最多。
    expect(counts['teaching-interior-surfaces']).toBeGreaterThan(400);
    expect(counts['teaching-interior-wood']).toBeGreaterThan(P4_GEOM.rows * P4_GEOM.seatsPerRow);
    // 三间教室 + 大厅 + 中庭的灯具合计不少于 60 组。
    expect(counts['teaching-interior-lights']).toBeGreaterThan(60);
    const stats = interior.group.userData.stats as { instances: number; signs: number };
    expect(stats.instances).toBe(Object.values(counts).reduce((a, b) => a + b, 0));
    expect(stats.signs).toBeGreaterThanOrEqual(30);
    expect(interior.group.children.length).toBeGreaterThan(40);
    expect(() => interior.dispose()).not.toThrow();
    expect(interior.group.children).toHaveLength(0);
  });
});
