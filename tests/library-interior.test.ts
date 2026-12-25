// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  LIBRARY_ATRIUM_CEILING_Y, LIBRARY_FLOOR_Y, LIBRARY_MEZZANINE_Y, LIBRARY_PLAN, LIBRARY_ROOM_CEILING_Y,
  atriumHalfWidth, createLibraryInterior, insideLibraryAtrium, insideLibraryInterior, insideLibraryVoid,
  libraryInteriorCeilingAt, libraryZoneAt, libraryZoneLabel, shellHalfWidth, voidHalfWidth,
} from '../src/library-interior';
import { LIBRARY_HOURS, LIBRARY_POSTERS, LIBRARY_SLOGANS } from '../src/library-info';
import { pavingHeight } from '../src/walk-scene';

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

describe('图书馆室内平面与分区', () => {
  it('places the interior on the first floor, level with the forecourt', () => {
    expect(LIBRARY_FLOOR_Y).toBe(.58);
    expect(LIBRARY_MEZZANINE_Y).toBeGreaterThan(LIBRARY_FLOOR_Y + 3);
    expect(LIBRARY_ATRIUM_CEILING_Y).toBeGreaterThan(LIBRARY_MEZZANINE_Y + 3);
    expect(LIBRARY_ROOM_CEILING_Y).toBeGreaterThan(LIBRARY_MEZZANINE_Y - .2);
  });

  it('keeps the atrium inside the glazing ellipse and the two reading rooms on either side', () => {
    const { quiet, leisure, nook, westX, frontX } = LIBRARY_PLAN;
    // 内缘椭圆在最宽处（x = cx）达到短半轴 b，在两端收拢到 0。
    expect(shellHalfWidth(72.04)).toBeCloseTo(45.74, 2);
    expect(shellHalfWidth(72.04 + 46.43)).toBeCloseTo(0, 5);
    expect(shellHalfWidth(72.04 - 60)).toBe(0);
    // 中庭至少保留入口通道半宽（8.7m），不会窄于通道。
    for (let x = westX; x <= frontX; x += 1) expect(atriumHalfWidth(x)).toBeGreaterThanOrEqual(8.7 - 1e-9);
    expect(atriumHalfWidth(110)).toBeCloseTo(shellHalfWidth(110), 5);

    // 分区判定：中庭、安静自习区、休闲阅览区、书吧（休闲区内）。
    expect(libraryZoneAt(125, -125)).toBe('atrium');
    expect(libraryZoneAt(112, -130)).toBe('atrium');
    expect(libraryZoneAt(90, -140)).toBe('quiet');
    expect(libraryZoneAt(75, -150)).toBe('quiet');
    expect(libraryZoneAt(95, -105)).toBe('leisure');
    expect(libraryZoneAt(nook.maxX - 2, -103)).toBe('leisure');
    expect(libraryZoneLabel(125, -125)).toBe('一层中庭 · 总服务台');
    expect(libraryZoneLabel(90, -140)).toBe('安静自习区');
    expect(libraryZoneLabel(95, -105)).toBe('休闲阅览区 · 书吧');
    // 馆外：前广场、建筑背后、两室之间的西墙位置都不属于室内。
    expect(libraryZoneAt(145, -125)).toBeNull();
    expect(libraryZoneAt(125, -140)).toBeNull();
    expect(libraryZoneAt(90, -121.5)).toBeNull();
    expect(libraryZoneLabel(145, -125)).toBeNull();

    // 两间阅览室都完整落在椭圆内缘以内（角点不越过幕墙）。
    for (const r of [quiet, leisure]) {
      for (const [x, z] of [[r.minX, r.minZ], [r.maxX, r.minZ], [r.maxX, r.maxZ], [r.minX, r.maxZ]] as const) {
        const inside = ((x - 72.04) / 46.43) ** 2 + ((z + 125) / 45.74) ** 2;
        expect(inside, `${x},${z} 应在椭圆内`).toBeLessThan(1.01);
      }
    }
    // 自习区在北、休闲区在南，中间留出西墙厚度与门洞。
    expect(quiet.maxZ).toBeLessThan(leisure.minZ);
    expect(insideLibraryAtrium(112.6, -135.6)).toBe(true);
  });

  it('describes the two-storey void above the atrium and the ceiling at each point', () => {
    expect(voidHalfWidth(105)).toBe(-1);
    expect(voidHalfWidth(120)).toBe(7.6);
    expect(insideLibraryVoid(120, -125)).toBe(true);
    expect(insideLibraryVoid(120, -132)).toBe(true);
    expect(insideLibraryVoid(120, -133)).toBe(false);
    expect(insideLibraryVoid(134.4, -125)).toBe(true);
    expect(insideLibraryVoid(135, -125)).toBe(false);
    // 挑空始终在中庭范围之内。
    for (let x = LIBRARY_PLAN.voidMinX; x <= LIBRARY_PLAN.voidMaxX; x += 1) expect(voidHalfWidth(x)).toBeLessThan(atriumHalfWidth(x));
    expect(libraryInteriorCeilingAt(120, -125)).toBe(LIBRARY_ATRIUM_CEILING_Y);
    expect(libraryInteriorCeilingAt(120, -133)).toBe(LIBRARY_MEZZANINE_Y);
    expect(libraryInteriorCeilingAt(112, -128)).toBe(LIBRARY_ATRIUM_CEILING_Y);
    expect(libraryInteriorCeilingAt(90, -140)).toBe(LIBRARY_ROOM_CEILING_Y);
    expect(libraryInteriorCeilingAt(95, -105)).toBe(LIBRARY_ROOM_CEILING_Y);
    expect(libraryInteriorCeilingAt(145, -125)).toBeNull();
  });

  it('lifts the walking surface to 0.58m only inside the library zones', () => {
    expect(insideLibraryInterior(125, -125)).toBe(true);
    expect(insideLibraryInterior(90, -140)).toBe(true);
    expect(insideLibraryInterior(95, -105)).toBe(true);
    expect(pavingHeight(125, -125)).toBeCloseTo(LIBRARY_FLOOR_Y, 6);
    expect(pavingHeight(128, -133)).toBeCloseTo(LIBRARY_FLOOR_Y, 6);
    expect(pavingHeight(90, -140)).toBeCloseTo(LIBRARY_FLOOR_Y, 6);
    expect(pavingHeight(95, -105)).toBeCloseTo(LIBRARY_FLOOR_Y, 6);
    // 前广场桥面与室内齐平（无台阶）；离开馆内与桥头后恢复室外铺装高度。
    expect(pavingHeight(145, -125)).toBeCloseTo(LIBRARY_FLOOR_Y, 6);
    expect(pavingHeight(120, -140)).toBeCloseTo(.09, 6);
    expect(pavingHeight(125, -80)).toBeCloseTo(.09, 6);
  });
});

describe('图书馆室内三维场景', () => {
  let interior: ReturnType<typeof createLibraryInterior>;
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context() as any);
    interior = createLibraryInterior();
  });
  afterEach(() => { vi.restoreAllMocks(); });

  const all = (name: string) => {
    const found: THREE.Mesh[] = [];
    interior.group.traverse(o => { if (o.name === name) found.push(o as THREE.Mesh); });
    return found;
  };

  it('builds floors, ceilings, the mezzanine slab and the entrance slot corridor', () => {
    expect(interior.group.name).toBe('library-interior');
    for (const name of ['library-atrium-floor', 'library-atrium-ceiling', 'library-quiet-study-floor', 'library-leisure-floor', 'library-entrance-mat']) {
      expect(all(name), name).toHaveLength(1);
    }
    expect(all('library-atrium-floor')[0].position.y).toBeCloseTo(LIBRARY_FLOOR_Y + .012, 5);
    expect(all('library-atrium-ceiling')[0].position.y).toBe(LIBRARY_ATRIUM_CEILING_Y);
    const slab = all('library-mezzanine')[0];
    expect(slab.position.y).toBe(LIBRARY_MEZZANINE_Y);
    // 楼板带挑空：形状带有内孔，且内孔与 voidPoly 同量级。
    const geometry = slab.geometry as THREE.ExtrudeGeometry;
    const shapes = geometry.parameters.shapes as THREE.Shape | THREE.Shape[];
    const outline = Array.isArray(shapes) ? shapes[0] : shapes;
    expect(outline.holes.length).toBe(1);
  });

  it('hangs the entrance hallway signs where the player walks in', () => {
    expect(all('library-notice-board')).toHaveLength(1);
    const notice = all('library-notice-board')[0];
    expect(notice.userData.text).toBe('入馆须知');
    expect(notice.userData.signboard).toBe(true);
    expect(notice.position.x).toBeCloseTo(128, 5);
    expect(notice.position.z).toBeCloseTo(-125 - LIBRARY_PLAN.slotHalf + .02, 5);
    expect(notice.position.y).toBeCloseTo(LIBRARY_FLOOR_Y + 2.18, 5);

    const hours = all('library-open-hours')[0];
    expect(hours.userData.text).toBe(LIBRARY_HOURS.label);
    expect(hours.position.z).toBeCloseTo(-125 - LIBRARY_PLAN.slotHalf + .02, 5);
    // 开放时间牌挂在须知牌西侧，进馆方向先看到开放时间，再看到须知。
    expect(hours.position.x).toBeLessThan(notice.position.x);
    expect(all('library-exhibit-board')).toHaveLength(4);
    expect(all('library-exhibit-board').every(m => Math.abs(m.position.z - (-125 + LIBRARY_PLAN.slotHalf - .02)) < 1e-6)).toBe(true);
  });

  it('furnishes the atrium with the service desk, elevator/kiosk wall, LED screen and zone signs', () => {
    const desk = all('library-service-desk-sign')[0];
    expect(desk.userData.text).toContain('总服务台');
    const { serviceDesk } = LIBRARY_PLAN;
    expect(desk.position.x).toBeGreaterThan(serviceDesk.x);
    expect(Math.hypot(desk.position.x - serviceDesk.x, desk.position.z - serviceDesk.z)).toBeLessThan(5);
    expect(all('library-led-screen')[0].userData.text).toContain('书香潮卫');
    expect(all('library-service-scroll')[0].userData.text).toBe(LIBRARY_SLOGANS.scroll);
    expect(all('library-desk-return-sign')[0].userData.text).toBe('还书点');
    expect(all('library-quiet-room-sign')[0].userData.text).toBe(LIBRARY_SLOGANS.quietRoom);
    expect(all('library-leisure-room-sign')[0].userData.text).toBe(LIBRARY_SLOGANS.leisureRoom);
    // 总服务台在中庭西侧、通往安静自习区的门洞前（北半区）。
    expect(insideLibraryAtrium(serviceDesk.x, serviceDesk.z)).toBe(true);
    expect(serviceDesk.z).toBeLessThan(-125);
  });

  it('marks the quiet study room with posters on the columns and a motto', () => {
    const posters = all('library-value-poster');
    expect(posters).toHaveLength(4);
    expect(posters.map(p => p.userData.text).sort()).toEqual(LIBRARY_POSTERS.map(p => p.title).sort());
    for (const poster of posters) {
      const { x, z } = poster.position;
      expect(libraryZoneAt(x - .2, z)).toBe('quiet');
      expect(x).toBeLessThan(LIBRARY_PLAN.quiet.maxX);
    }
    expect(all('library-quiet-motto')[0].userData.text).toBe(LIBRARY_SLOGANS.study);
    expect(all('library-quiet-motto')[0].position.x).toBeLessThan(LIBRARY_PLAN.quiet.maxX);
    expect(all('library-reading-poster')).toHaveLength(1);
    expect(all('library-quiet-sign')[0].userData.text).toContain('保持安静');
    expect(all('library-quiet-rules')[0].userData.text).toBe('安静自习区公约');
  });

  it('signs the leisure room, book bar nook and new-books wall on the south side', () => {
    const plaque = all('library-nook-plaque')[0];
    expect(plaque.userData.text).toBe('书吧 · 休闲阅览');
    expect(plaque.position.x).toBeGreaterThan(LIBRARY_PLAN.partitionX);
    expect(plaque.position.x - LIBRARY_PLAN.partitionX).toBeLessThan(1.2);
    expect(libraryZoneAt(plaque.position.x + .5, plaque.position.z)).toBe('leisure');
    expect(all('library-leisure-motto')[0].userData.text).toBe('阅读是最美的姿态');
    expect(all('library-shelve-tip')[0].userData.text).toContain('还书点');
    const wall = all('library-new-books-wall')[0];
    expect(wall.userData.text).toBe('新书推荐');
    expect(wall.position.z).toBeGreaterThan(LIBRARY_PLAN.leisure.minZ);
    expect(all('library-return-box-sign')[0].userData.text).toBe('还书点');
    expect(libraryZoneAt(all('library-return-box-sign')[0].position.x, all('library-return-box-sign')[0].position.z)).toBe('leisure');
  });

  it('keeps every signboard inside the library footprint and disposes cleanly', () => {
    const boards: THREE.Mesh[] = [];
    interior.group.traverse(o => { if (o.userData.signboard) boards.push(o as THREE.Mesh); });
    expect(boards.length).toBeGreaterThanOrEqual(20);
    for (const b of boards) {
      expect(typeof b.userData.text, b.name).toBe('string');
      expect(b.position.x, b.name).toBeGreaterThan(60);
      expect(b.position.x, b.name).toBeLessThan(140);
      expect(b.position.z, b.name).toBeGreaterThan(-160);
      expect(b.position.z, b.name).toBeLessThan(-90);
      expect(b.position.y, b.name).toBeGreaterThan(LIBRARY_FLOOR_Y + .2);
      expect(b.position.y, b.name).toBeLessThan(LIBRARY_ATRIUM_CEILING_Y - .3);
    }
    expect(() => interior.dispose()).not.toThrow();
    expect(interior.group.children).toHaveLength(0);
  });
});
