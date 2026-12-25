// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  AI_LEVEL, AI_RETURN_CHANCE, aiReturnChance, chooseAiReturn, createBadmintonMatch,
  type ShotType,
} from '../src/badminton-match';

/** 可复现的伪随机数（mulberry32），保证统计类断言稳定 */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('badminton AI strengthened', () => {
  it('moves faster, covers more court and returns more shots than the first version', () => {
    expect(AI_LEVEL.spd).toBeGreaterThan(5.6);
    expect(AI_LEVEL.reach).toBeGreaterThan(1.05);
    expect(AI_LEVEL.reachZ).toBeGreaterThan(1.15);
    // 最初版本：perfect 0.6 / good 0.9 / ok 0.96 / serve 0.92
    expect(aiReturnChance('perfect', false)).toBe(AI_RETURN_CHANCE.perfect);
    expect(aiReturnChance('perfect', false)).toBeGreaterThan(0.7);
    expect(aiReturnChance('good', false)).toBeGreaterThan(0.9);
    expect(aiReturnChance('ok', false)).toBeGreaterThan(0.96);
    expect(aiReturnChance('serve', false)).toBeGreaterThan(0.96);
    expect(aiReturnChance('perfect', true)).toBe(AI_RETURN_CHANCE.serve);
    expect(aiReturnChance('serve', true)).toBe(AI_RETURN_CHANCE.serve);
    expect(AI_RETURN_CHANCE.perfect).toBeLessThan(AI_RETURN_CHANCE.good);
    expect(AI_RETURN_CHANCE.good).toBeLessThan(AI_RETURN_CHANCE.ok);
  });

  it('picks returns by incoming shot type and never smashes low / smash / drive / drop balls', () => {
    const allowed: Record<ShotType, ShotType[]> = {
      clear: ['smash', 'clear', 'drop', 'drive'],
      serve: ['smash', 'clear', 'drop', 'drive'],
      drive: ['drive', 'drop', 'low'],
      low: ['low', 'drive', 'drop'],
      smash: ['low', 'drive', 'drop'],
      drop: ['low', 'clear', 'drive'],
    };
    for (const incoming of Object.keys(allowed) as ShotType[]) {
      const rnd = rng(1000 + incoming.length * 37);
      let smashCount = 0;
      const seen = new Set<ShotType>();
      for (let i = 0; i < 1200; i++) {
        const playerX = i % 3 === 0 ? -2.4 : i % 3 === 1 ? 0 : 2.4;
        const shot = chooseAiReturn(incoming, playerX, rnd);
        expect(allowed[incoming]).toContain(shot.type);
        seen.add(shot.type);
        if (shot.type === 'smash') smashCount++;
        expect(shot.from).toBe('opp');
        expect(shot.x1).toBeGreaterThanOrEqual(-3.4);
        expect(shot.x1).toBeLessThanOrEqual(3.4);
        expect(shot.z1).toBeGreaterThanOrEqual(5.2);
        expect(shot.z1).toBeLessThanOrEqual(9.2);
        expect(shot.T).toBeGreaterThanOrEqual(0.5);
        expect(shot.T).toBeLessThanOrEqual(1.5);
        expect(shot.H).toBeGreaterThan(0.25);
        expect(shot.k ?? 2.9).toBeGreaterThanOrEqual(1.3);
        if (shot.type === 'smash') {
          expect(shot.T).toBeLessThan(0.72);
          expect(shot.z1).toBeGreaterThan(7.2);
        }
      }
      // 每种来球的所有合法出球方式都应出现
      for (const t of allowed[incoming]) expect(seen.has(t)).toBe(true);
      if (incoming === 'clear' || incoming === 'serve') {
        // 高点球起跳扣杀约三成（最初版本 22%，且动作与出球不一致）
        const share = smashCount / 1200;
        expect(share).toBeGreaterThan(0.24);
        expect(share).toBeLessThan(0.36);
      } else {
        expect(smashCount).toBe(0);
      }
    }
  });

  it('aims most returns away from where the player is standing', () => {
    for (const playerX of [2.5, -2.5]) {
      const rnd = rng(77);
      let far = 0, near = 0;
      const n = 4000;
      for (let i = 0; i < n; i++) {
        const shot = chooseAiReturn('clear', playerX, rnd);
        const s = Math.sign(playerX);
        if (shot.x1 * s < -0.5) far++;
        else if (shot.x1 * s > 0.5) near++;
      }
      // 约 58% 调离 + 20% 随机里的一半 → 远侧约 66%，近侧约 30%
      expect(far / n).toBeGreaterThan(0.58);
      expect(near / n).toBeLessThan(0.38);
      expect(far).toBeGreaterThan(near * 1.7);
    }
  });
});

describe('badminton shot guide lines', () => {
  it('shows trajectory + ground guides during flight and hides/removes them cleanly', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 500);
    camera.position.set(-207.2, 4, -90);
    camera.lookAt(-207.2, 1, -104);
    const match = createBadmintonMatch({ scene, camera });
    match.start();
    // 3 条飘带（renderOrder 7：主线 / 延续虚线 / 贴地线）+ 2 个箭头（renderOrder 8）
    const ribbons = scene.children.filter(o => (o as THREE.Mesh).isMesh && o.renderOrder === 7) as THREE.Mesh[];
    const arrows = scene.children.filter(o => (o as THREE.Mesh).isMesh && o.renderOrder === 8) as THREE.Mesh[];
    expect(ribbons.length).toBe(3);
    expect(arrows.length).toBe(2);
    const step = (n: number) => { for (let i = 0; i < n; i++) match.update(1 / 60); };

    step(3);
    // 准备发球阶段不显示任何引导线
    expect(ribbons.every(r => !r.visible)).toBe(true);
    expect(arrows.every(a => !a.visible)).toBe(true);

    step(40); // 等发球锁定解除
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));

    let sawMain = false, sawTail = false, sawGround = false, sawArrow = false, mainWidth = 0, mainMid: number[] | null = null;
    for (let i = 0; i < 720; i++) {
      match.update(1 / 60);
      if (ribbons[0].visible) {
        sawMain = true;
        if (!mainMid) {
          const pos = (ribbons[0].geometry as THREE.BufferGeometry).getAttribute('position') as THREE.BufferAttribute;
          const v = pos.array as Float32Array;
          mainWidth = Math.hypot(v[0] - v[3], v[1] - v[4], v[2] - v[5]);
          mainMid = [(v[0] + v[3]) / 2, (v[1] + v[4]) / 2, (v[2] + v[5]) / 2];
        }
      }
      if (ribbons[1].visible) sawTail = true;
      if (ribbons[2].visible) sawGround = true;
      if (arrows.some(a => a.visible)) sawArrow = true;
    }
    expect(sawMain).toBe(true);
    expect(sawGround).toBe(true);
    expect(sawArrow).toBe(true);
    expect(sawTail).toBe(true);
    // 领口宽度合理，且起点在球场附近（世界坐标 x≈-207.2, z≈-104）
    expect(mainWidth).toBeGreaterThan(0.03);
    expect(mainWidth).toBeLessThan(0.2);
    expect(mainMid).not.toBeNull();
    expect(Math.abs(mainMid![0] + 207.2)).toBeLessThan(10);
    expect(Math.abs(mainMid![2] + 104)).toBeLessThan(16);
    expect(mainMid![1]).toBeGreaterThan(0.3);
    expect(mainMid![1]).toBeLessThan(6);

    match.stop();
    expect(ribbons.every(r => !r.visible)).toBe(true);
    expect(arrows.every(a => !a.visible)).toBe(true);
    match.dispose();
    expect(scene.children.length).toBe(0);
  });
});
