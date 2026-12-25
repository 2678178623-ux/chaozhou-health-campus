// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GYM_CENTER, createGymInterior, GYM_AUTO_DOOR_RADIUS } from '../src/gym-interior';
import { LIBRARY_AUTO_DOOR_RADIUS, LIBRARY_FLOOR_Y, LIBRARY_PLAN, createLibraryInterior } from '../src/library-interior';
import { SECURITY_NOTICES, securityNoticeFor } from '../src/security-notice';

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

describe('安检提示文案', () => {
  it('gives the library and the gym the same four-part security notice with venue wording', () => {
    for (const venue of ['library', 'gym'] as const) {
      const notice = securityNoticeFor(venue);
      expect(notice.title).toBe('安检提示');
      expect(notice.rules).toHaveLength(4);
      expect(notice.rules.join(' ')).toContain('安全检查');
      expect(notice.rules.join(' ')).toContain('危险物品');
      expect(notice.rules.join(' ')).toContain('安检机');
      expect(notice.hint).toContain('安检');
      expect(notice.doorSign).toBe('自动门');
    }
    expect(SECURITY_NOTICES.library.rules.join(' ')).toContain('入馆');
    expect(SECURITY_NOTICES.library.rules.join(' ')).toContain('闸机');
    expect(SECURITY_NOTICES.gym.rules.join(' ')).toContain('入场');
    expect(SECURITY_NOTICES.gym.rules.join(' ')).toContain('文明健身');
  });
});

describe('图书馆正门：自动感应门 + 安检提示', () => {
  afterEach(() => vi.restoreAllMocks());

  it('starts closed, slides both leaves apart as the walker approaches, and closes again after leaving', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context() as never);
    const library = createLibraryInterior();
    const left = library.group.getObjectByName('library-auto-door-leaf-left') as THREE.Group;
    const right = library.group.getObjectByName('library-auto-door-leaf-right') as THREE.Group;
    expect(left).toBeTruthy();
    expect(right).toBeTruthy();
    expect(library.group.getObjectByName('library-auto-door-leaf-left-glass')).toBeTruthy();
    expect(library.entranceOpen).toBe(0);
    const closedLeftZ = left.position.z, closedRightZ = right.position.z;
    // 关门时两扇在中缝（z = -125）相接，各宽 2.38m。
    expect(closedLeftZ).toBeCloseTo(-125 - 1.19, 5);
    expect(closedRightZ).toBeCloseTo(-125 + 1.19, 5);
    expect(left.position.x).toBeGreaterThanOrEqual(LIBRARY_PLAN.frontX);

    // 停在远处（到达点 x=145）：门保持关闭。
    advance(library, 12, 145, -125);
    expect(library.entranceOpen).toBe(0);

    // 走到门口触发半径内：约 0.5 秒内完全滑开，两扇各向外滑 2.3m。
    expect(LIBRARY_AUTO_DOOR_RADIUS).toBeGreaterThan(3);
    advance(library, 6, LIBRARY_PLAN.frontX + 3, -125);
    expect(library.entranceOpen).toBe(1);
    expect(left.position.z).toBeCloseTo(closedLeftZ - 2.3, 5);
    expect(right.position.z).toBeCloseTo(closedRightZ + 2.3, 5);
    // 门扇只在门洞所在平面内沿 z 滑动，不改变高度与朝向。
    expect(left.position.y).toBeCloseTo(LIBRARY_FLOOR_Y + 0.08 + 1.45, 5);

    // 穿过门洞走进馆内仍保持开启；离开后自动关上。
    advance(library, 6, LIBRARY_PLAN.frontX - 2, -125);
    expect(library.entranceOpen).toBe(1);
    advance(library, 12, 120, -125);
    expect(library.entranceOpen).toBe(0);
    expect(left.position.z).toBeCloseTo(closedLeftZ, 5);
    expect(right.position.z).toBeCloseTo(closedRightZ, 5);
    library.dispose();
  });

  it('hangs a 安检提示 board on the entrance corridor wall and 自动门 signs on the door header', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context() as never);
    const library = createLibraryInterior();
    const notice = library.group.getObjectByName('library-security-notice') as THREE.Mesh;
    expect(notice).toBeTruthy();
    expect(notice.userData.signboard).toBe(true);
    expect(notice.userData.text).toContain('安检提示');
    expect(notice.userData.text).toContain('危险物品');
    // 挂在入口通道北墙（z = -125 - slotHalf + .02），位于入馆须知东侧、正对闸机方向。
    expect(notice.position.z).toBeCloseTo(-125 - LIBRARY_PLAN.slotHalf + .02, 5);
    expect(notice.position.x).toBeGreaterThan(129.2);
    expect(notice.position.x).toBeLessThanOrEqual(LIBRARY_PLAN.frontX);
    expect(notice.position.y).toBeCloseTo(LIBRARY_FLOOR_Y + 2.15, 5);
    for (const name of ['library-auto-door-sign', 'library-auto-door-sign-in']) {
      const sign = library.group.getObjectByName(name) as THREE.Mesh;
      expect(sign, name).toBeTruthy();
      expect(sign.userData.text).toContain('自动门');
      // 门外一侧略突出幕墙，门内一侧贴在门楣背面。
      expect(Math.abs(sign.position.x - LIBRARY_PLAN.frontX)).toBeLessThanOrEqual(.4);
    }
    library.dispose();
  });
});

describe('体育馆正门：自动感应门 + 安检提示', () => {
  beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context() as never); });
  afterEach(() => vi.restoreAllMocks());

  it('closes the 6.8m doorway with two sliding leaves and opens them when the walker walks up', () => {
    const gym = createGymInterior();
    const left = gym.group.getObjectByName('gym-auto-door-leaf-left') as THREE.Group;
    const right = gym.group.getObjectByName('gym-auto-door-leaf-right') as THREE.Group;
    expect(left).toBeTruthy();
    expect(right).toBeTruthy();
    expect(gym.entranceOpen).toBe(0);
    // 关门时两扇在中缝 x=-2.5 相接，各自居中在 -4.2 / -0.8（门洞 -5.9..0.9）。
    expect(left.position.x).toBeCloseTo(-4.2, 5);
    expect(right.position.x).toBeCloseTo(-0.8, 5);
    expect(left.position.z).toBeLessThan(-26);
    const worldX = (lx: number) => GYM_CENTER.x + lx, worldZ = (lz: number) => GYM_CENTER.z + lz;

    // 漫游到达点（门前 16m）保持关闭。
    advance(gym, 10, worldX(-2.5), worldZ(-9.5));
    expect(gym.entranceOpen).toBe(0);

    // 走到门口：滑开，两扇各向外移动 2.55m，停靠在固定玻璃侧窗前。
    advance(gym, 6, worldX(-2.5), worldZ(-24));
    expect(gym.entranceOpen).toBe(1);
    expect(left.position.x).toBeCloseTo(-4.2 - 2.55, 5);
    expect(right.position.x).toBeCloseTo(-0.8 + 2.55, 5);

    // 离馆走出触发半径后自动关上。
    advance(gym, 10, worldX(-2.5), worldZ(-8));
    expect(gym.entranceOpen).toBe(0);
    expect(left.position.x).toBeCloseTo(-4.2, 5);
    expect(right.position.x).toBeCloseTo(-0.8, 5);
    expect(GYM_AUTO_DOOR_RADIUS).toBeGreaterThan(3);
    gym.dispose();
  });

  it('mounts 安检提示 boards on both sides of the front wall and 自动门 signs on the transom', () => {
    const gym = createGymInterior();
    for (const name of ['gym-security-notice-left', 'gym-security-notice-right']) {
      const board = gym.group.getObjectByName(name) as THREE.Mesh;
      expect(board, name).toBeTruthy();
      expect(board.userData.text).toContain('安检提示');
      expect(board.userData.text).toContain('入场');
      expect(board.position.z).toBeLessThan(-26.88);
      expect(board.rotation.y).toBeCloseTo(Math.PI, 5);
    }
    const leftBoard = gym.group.getObjectByName('gym-security-notice-left') as THREE.Mesh;
    const rightBoard = gym.group.getObjectByName('gym-security-notice-right') as THREE.Mesh;
    // 两块牌分列门洞（-8.4..3.4）两侧，不挡正门。
    expect(leftBoard.position.x).toBeLessThan(-8.4);
    expect(rightBoard.position.x).toBeGreaterThan(3.4);
    for (const name of ['gym-auto-door-sign', 'gym-auto-door-sign-in']) {
      const sign = gym.group.getObjectByName(name) as THREE.Mesh;
      expect(sign, name).toBeTruthy();
      expect(sign.userData.text).toContain('自动门');
    }
    expect(gym.group.getObjectByName('gym-auto-door-sensor-led')).toBeTruthy();
    gym.dispose();
  });
});
