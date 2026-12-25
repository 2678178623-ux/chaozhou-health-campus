// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  createBadmintonActor, animateBadmintonActor, createBadmintonActorPoseState,
  type BadmintonActorPose,
} from '../src/badminton-actor';
import { createBadmintonNpcs } from '../src/badminton-npcs';

const STYLE = {
  shirt: 0xffcf3f, shorts: 0x28303f, hair: 0x23262c, skin: 0xffd6ae, shoe: 0xf3f5f8,
  trim: 0xfff8ec, iris: 0x3b2c25, number: '7', label: '潮卫', hairStyle: 'short' as const,
};

function run(actor: ReturnType<typeof createBadmintonActor>, pose: ReturnType<typeof createBadmintonActorPoseState>, st: BadmintonActorPose, seconds: number) {
  const dt = 1 / 60;
  for (let i = 0; i < Math.round(seconds / dt); i++) animateBadmintonActor(actor, st, pose, dt);
}

const basePose = (over: Partial<BadmintonActorPose> = {}): BadmintonActorPose => ({
  moving: false, phase: 0, amt: 0.6, tiltX: 0, tiltZ: 0, swingT: 9, low: false, ...over,
});

describe('badminton low-ball receive & smash animation', () => {
  it('stands upright with an overhead ready racket when no low ball is coming', () => {
    const actor = createBadmintonActor(STYLE);
    const pose = createBadmintonActorPoseState();
    run(actor, pose, basePose(), 1.5);
    expect(pose.lowK).toBeLessThan(0.02);
    expect(pose.crouchK).toBeLessThan(0.02);
    expect(actor.body.position.y).toBeCloseTo(0.74, 2);
    expect(actor.legL.scale.y).toBeCloseTo(1, 3);
    expect(actor.legL.position.y).toBeCloseTo(0.788, 3);
    expect(actor.armR.rotation.x).toBeCloseTo(-1.15, 2);
    expect(actor.head.rotation.x).toBeCloseTo(0, 2);
    expect(actor.body.rotation.y).toBeCloseTo(0, 2);
  });

  it('uses a natural lunge squat (not frog legs) while preparing for a low ball', () => {
    const actor = createBadmintonActor(STYLE);
    const pose = createBadmintonActorPoseState();
    run(actor, pose, basePose({ low: true, crouch: 0.62 }), 1.6);
    expect(pose.lowK).toBeGreaterThan(0.95);
    expect(pose.crouchK).toBeGreaterThan(0.58);
    expect(pose.crouchK).toBeLessThan(0.65);
    // 适度降重心：躯干下移约 0.068，腿组压短约 7%，脚底仍贴地
    expect(actor.body.position.y).toBeCloseTo(0.74 - 0.11 * pose.crouchK, 3);
    const legScale = actor.legL.scale.y;
    expect(legScale).toBeGreaterThan(0.9);
    expect(legScale).toBeLessThan(0.96);
    expect(actor.legL.position.y).toBeCloseTo(0.784 * legScale + 0.004, 4);
    const footBottom = actor.legL.position.y - 0.784 * legScale;
    expect(footBottom).toBeGreaterThan(0);
    expect(footBottom).toBeLessThan(0.02);
    // 弓步一脚前一脚后，外展收敛
    expect(actor.legL.rotation.x).toBeLessThan(-0.12);
    expect(actor.legR.rotation.x).toBeGreaterThan(0.08);
    expect(Math.abs(actor.legL.rotation.z)).toBeLessThan(0.08);
    expect(Math.abs(actor.legR.rotation.z)).toBeLessThan(0.08);
    // 拍面压低 + 前倾低头 + 左手平衡张开
    expect(actor.armR.rotation.x).toBeCloseTo(-0.45, 1);
    expect(actor.body.rotation.x).toBeGreaterThan(0.10);
    expect(actor.head.rotation.x).toBeGreaterThan(0.06);
    expect(actor.armL.rotation.z).toBeLessThan(-0.15);
  });

  it('distinguishes overhead drive, low lift and jump-smash swing trajectories', () => {
    const low = createBadmintonActor(STYLE), high = createBadmintonActor(STYLE), smash = createBadmintonActor(STYLE);
    const lowPose = createBadmintonActorPoseState(), highPose = createBadmintonActorPoseState(), smashPose = createBadmintonActorPoseState();
    run(low, lowPose, basePose({ low: true, crouch: 1 }), 1.2);
    run(high, highPose, basePose(), 1.2);
    run(smash, smashPose, basePose(), 1.2);

    // 引拍：上手高远 -2.12，扣杀高举过顶 -2.62，低位球拍沉到身后低位 +0.08
    run(low, lowPose, basePose({ low: true, crouch: 1, swing: 'low', swingT: 0.34 }), 0.35);
    run(high, highPose, basePose({ swing: 'normal', swingT: 0.40 }), 0.35);
    run(smash, smashPose, basePose({ swing: 'smash', swingT: 0.36, jump: 0.95 }), 0.35);
    const lowBack = low.armR.rotation.x, highBack = high.armR.rotation.x, smashBack = smash.armR.rotation.x;
    expect(lowBack).toBeGreaterThan(-0.2);
    expect(lowBack).toBeLessThan(0.2);
    expect(highBack).toBeLessThan(-1.8);        // 真正的上手引拍，不再是“由下往上捞”
    expect(smashBack).toBeLessThan(highBack - 0.35);
    expect(smash.armR.rotation.z).toBeGreaterThan(0.35);  // 侧身抬肘打开
    expect(smash.body.rotation.x).toBeLessThan(-0.1);     // 起跳后仰
    expect(smash.armL.rotation.x).toBeLessThan(-0.9);     // 左手高举指向来球

    // 击球：低位贴地向前上挑（-1.02）；上手前上方挥出（-1.08）；扣杀向前下猛扣（-0.42）并身体前压
    run(low, lowPose, basePose({ low: true, crouch: 1, swing: 'low', swingT: 0.72 }), 0.5);
    run(high, highPose, basePose({ swing: 'normal', swingT: 0.72 }), 0.5);
    run(smash, smashPose, basePose({ swing: 'smash', swingT: 0.62, jump: 0.9 }), 0.5);
    expect(low.armR.rotation.x).toBeLessThan(lowBack - 0.7);
    expect(smash.armR.rotation.x).toBeGreaterThan(high.armR.rotation.x + 0.4);
    expect(smash.armR.rotation.x).toBeGreaterThan(-0.7);
    expect(smash.body.rotation.x).toBeGreaterThan(0.2);
    expect(lowPose.crouchK).toBeGreaterThan(0.97);
    expect(low.body.position.y).toBeLessThan(0.64);

    // 回到普通球后姿态复位
    run(low, lowPose, basePose(), 1.6);
    expect(lowPose.lowK).toBeLessThan(0.02);
    expect(lowPose.crouchK).toBeLessThan(0.02);
    expect(low.body.position.y).toBeCloseTo(0.74, 2);
    expect(low.armR.rotation.x).toBeCloseTo(-1.15, 1);
  });
});

describe('badminton adjacent-court NPCs', () => {
  it('puts two pairs of players on the neighbouring courts and keeps them rallying with smashes & low receives', () => {
    const scene = new THREE.Scene();
    const npcs = createBadmintonNpcs({ scene, centerX: -207.2, centerZ: -104, courtY: 0.2, sx: 0.72, sz: 0.878 });
    npcs.setVisible(true);
    const roots = scene.children.filter(c => c.type === 'Group');
    // 4 名球员（root 下挂 body + legL + legR）+ 2 个羽毛球（球头 + 球裙）
    expect(roots.filter(g => g.children.length === 3).length).toBe(4);
    expect(roots.filter(g => g.children.length === 2).length).toBe(2);
    let sawSwing = false, sawLow = false, sawCrouchHigh = false, sawSmash = false, sawJump = false, movedDist = 0;
    let prev = npcs.debugInfo();
    const start = JSON.stringify(prev);
    for (let i = 0; i < 1800; i++) {
      npcs.update(1 / 60);
      const now = npcs.debugInfo();
      if (now.length !== 4) throw new Error('expected 4 npc players');
      for (let k = 0; k < 4; k++) {
        if (now[k].swingT < 0.9) sawSwing = true;
        if (now[k].low) sawLow = true;
        if (now[k].crouch >= 0.6) sawCrouchHigh = true;
        if (now[k].swingKind === 'smash') sawSmash = true;
        if (now[k].jump > 0.15) sawJump = true;
        movedDist += Math.hypot(now[k].x - prev[k].x, now[k].z - prev[k].z);
      }
      prev = now;
    }
    expect(sawSwing).toBe(true);
    expect(sawLow).toBe(true);
    expect(sawCrouchHigh).toBe(true);
    expect(sawSmash).toBe(true);
    expect(sawJump).toBe(true);
    expect(movedDist).toBeGreaterThan(20);
    // 旁场不干扰玩家：相邻两片场地中心在 x=-218.6 / -195.8，且球员都在各自半场（|z| ≥ 4.5）
    const info = npcs.debugInfo();
    for (const p of info) expect(Math.abs(p.z)).toBeGreaterThan(4.4);
    expect(new Set(info.map(p => p.court)).size).toBe(2);
    expect(JSON.stringify(info)).not.toBe(start);

    npcs.setVisible(false);
    npcs.dispose();
    expect(scene.children.length).toBe(0);
  });
});
