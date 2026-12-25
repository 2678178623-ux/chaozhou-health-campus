import * as THREE from 'three';
import {
  createBadmintonActor, animateBadmintonActor, createBadmintonActorPoseState,
  type BadmintonActor, type BadmintonActorPoseState, type BadmintonActorStyle,
  type BadmintonSwingKind,
} from './badminton-actor';

/**
 * 旁场 NPC 对打：在相邻的两片羽毛球场上各安排一对爱打球的同学，
 * 循环进行「高远 / 低位 / 吊球 / 平抽」的对拉，复用 badminton-actor 的球员模型与低位接球动画。
 * 纯表演性质：不参与玩家计分、不与玩家球权交互，只在比赛开始（start）时显示、结束（stop）时隐藏。
 */

export type BadmintonNpcsOptions = {
  scene: THREE.Scene;
  /** 玩家球场的世界中心（与 badminton-match 的 CX/CZ 一致）。 */
  centerX: number;
  centerZ: number;
  courtY: number;
  sx: number;
  sz: number;
};

export type BadmintonNpcsHandle = {
  update(dt: number): void;
  setVisible(visible: boolean): void;
  dispose(): void;
  debugInfo(): Array<{ court: number; side: number; x: number; z: number; swingT: number; swingKind: BadmintonSwingKind; low: boolean; crouch: number; jump: number }>;
};

type ShotKind = 'clear' | 'low' | 'drop' | 'drive' | 'smash';

type NpcStroke = {
  kind: ShotKind;
  swingKind: BadmintonSwingKind;
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  T: number; H: number; k: number;
  t: number;
  to: 0 | 1;
  swung: boolean;
};

type NpcPlayer = {
  actor: BadmintonActor;
  pose: BadmintonActorPoseState;
  side: 1 | -1;          // +1 南侧（z+，面向 -z）；-1 北侧（z-，面向 +z）
  baseZ: number;
  x: number; z: number;
  vx: number; vz: number;
  phase: number;
  swingT: number;        // 0..1 挥拍中，>=1 未挥拍
  swingKind: BadmintonSwingKind;
  swingLow: boolean;
  jump: number;
  low: boolean;          // 当前是否处于低位接球姿态（调试用）
  crouch: number;
  lowK: number;
};

const COURT_GAP = 11.4;       // sports-courts: 相邻球场列间距 11.4 m
const NPC_SPD = 5.1;          // 逻辑单位/秒（与玩家 P_MOVE 接近，略慢更松弛）
const NPC_SWING_DUR = 0.34;
const NPC_BAD_Z = 6.6;
const NPC_X_MIN = -3.1, NPC_X_MAX = 3.1;

function clamp(v: number, a: number, b: number) { return v < a ? a : (v > b ? b : v); }
function mix(a: number, b: number, t: number) { return a + (b - a) * t; }
function rand(a: number, b: number) { return a + Math.random() * (b - a); }
function dampTo(a: number, b: number, k: number, dt: number) { return a + (b - a) * (1 - Math.exp(-k * dt)); }
/** 羽毛球减速曲线：刚出手快、越靠近落点越慢。 */
function glide(u: number, k: number) { return (1 - Math.exp(-k * u)) / (1 - Math.exp(-k)); }

/** 用与对战相同的抛物线：起点高度 → 落点高度 + 中间过顶高度 H。 */
function strokePos(s: NpcStroke, t: number, out: THREE.Vector3) {
  const u = clamp(t / s.T, 0, 1), e = glide(u, s.k);
  out.set(mix(s.x0, s.x1, e), mix(s.y0, s.y1, u) + 4 * s.H * u * (1 - u), mix(s.z0, s.z1, e));
  return out;
}

function makeShuttle() {
  const g = new THREE.Group();
  const cork = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf7f3e8, roughness: 0.7 }));
  cork.position.z = 0.075; g.add(cork);
  const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide }));
  skirt.rotation.x = Math.PI / 2; skirt.position.z = -0.045; skirt.castShadow = true; g.add(skirt);
  return g;
}

const STYLES: Array<[BadmintonActorStyle, BadmintonActorStyle]> = [
  [ // 左场（外侧）
    { shirt: 0xff9a62, shorts: 0x2b3340, hair: 0x2a2622, skin: 0xffd6ae, shoe: 0x2b3340, trim: 0xfff4e6, iris: 0x3a2c26, number: '3', label: '羽协', hairStyle: 'short' },
    { shirt: 0x74d4ff, shorts: 0x243447, hair: 0x8a5a2f, skin: 0xffdcc0, shoe: 0x243447, trim: 0xf0fbff, iris: 0x37506e, number: '9', label: '体院', hairStyle: 'ponytail' },
  ],
  [ // 右场
    { shirt: 0xa8e070, shorts: 0x2f3a2a, hair: 0x23262c, skin: 0xffd6ae, shoe: 0x2f3a2a, trim: 0xf6ffec, iris: 0x2f3b28, number: '5', label: '新生', hairStyle: 'short' },
    { shirt: 0xff86b0, shorts: 0x3a2c38, hair: 0x3a2a2a, skin: 0xffd6ae, shoe: 0x3a2c38, trim: 0xfff0f6, iris: 0x4a2c3a, number: '8', label: '羽协', hairStyle: 'ponytail' },
  ],
];

export function createBadmintonNpcs(opts: BadmintonNpcsOptions): BadmintonNpcsHandle {
  const { scene, centerX, centerZ, courtY, sx, sz } = opts;
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
  let visible = false;

  type Pair = {
    courtX: number;
    courtZ: number;
    players: [NpcPlayer, NpcPlayer];
    stroke: NpcStroke;
    nextStroke: NpcStroke | null;
    shuttle: THREE.Group;
    styles: [BadmintonActorStyle, BadmintonActorStyle];
  };
  const pairs: Pair[] = [];

  function makeStroke(players: [NpcPlayer, NpcPlayer], fromIdx: 0 | 1, canSmash = true): NpcStroke {
    const from = players[fromIdx], to = players[fromIdx === 0 ? 1 : 0];
    const r = Math.random();
    // 扣杀 14%（仅接到高球时）/ 高远 30% / 低位 26% / 吊球 15% / 平抽 15%
    const kind: ShotKind = canSmash && r < 0.14 ? 'smash'
      : r < 0.44 ? 'clear'
      : r < 0.70 ? 'low'
      : r < 0.85 ? 'drop'
      : 'drive';
    const depth = kind === 'smash' ? rand(7.4, 8.7)
      : kind === 'low' ? rand(6.9, 8.2)
      : kind === 'drop' ? rand(5.2, 6.1)
      : kind === 'drive' ? rand(6.6, 7.9)
      : rand(7.0, 8.6);
    const y1 = kind === 'smash' ? 1.04 : kind === 'low' ? 1.08 : rand(1.38, 1.55);
    const y0 = kind === 'smash' ? 2.12 : kind === 'low' ? 1.1 : (kind === 'clear' ? rand(1.58, 1.68) : rand(1.48, 1.58));
    const T = kind === 'smash' ? rand(0.62, 0.76)
      : kind === 'low' ? rand(1.08, 1.22)
      : kind === 'clear' ? rand(1.36, 1.56)
      : kind === 'drop' ? rand(0.96, 1.1)
      : rand(0.8, 0.94);
    const H = kind === 'smash' ? rand(0.35, 0.60)
      : kind === 'low' ? rand(0.6, 0.8)
      : kind === 'clear' ? rand(4.0, 5.0)
      : kind === 'drop' ? rand(1.7, 2.2)
      : rand(1.0, 1.35);
    const swingKind: BadmintonSwingKind = kind === 'smash' ? 'smash' : (kind === 'low' ? 'low' : 'normal');
    return {
      kind,
      swingKind,
      x0: from.x + rand(-0.12, 0.22),
      y0,
      z0: from.z - from.side * 0.5,
      x1: clamp(to.x + rand(-2.5, 2.5), -2.8, 2.8),
      y1,
      z1: to.side * depth,
      T, H, k: kind === 'smash' ? 1.35 : (kind === 'low' ? 1.8 : 2.4),
      t: 0,
      to: fromIdx === 0 ? 1 : 0,
      swung: false,
    };
  }

  function buildPair(courtIndex: number, courtX: number, courtZ: number): Pair {
    const styles = STYLES[courtIndex % STYLES.length];
    const players = [0, 1].map((i) => {
      const side: 1 | -1 = i === 0 ? 1 : -1;
      const actor = createBadmintonActor(styles[i]);
      actor.root.rotation.y = side > 0 ? Math.PI : 0;
      actor.root.position.set(courtX, courtY, courtZ + side * NPC_BAD_Z * sz);
      actor.root.visible = false;
      scene.add(actor.root);
      const p: NpcPlayer = {
        actor, pose: createBadmintonActorPoseState(), side,
        baseZ: side * NPC_BAD_Z, x: 0, z: side * NPC_BAD_Z,
        vx: 0, vz: 0, phase: i * 1.7, swingT: 9, swingKind: 'normal', swingLow: false,
        jump: 0, low: false, crouch: 0, lowK: 0,
      };
      return p;
    }) as [NpcPlayer, NpcPlayer];
    const shuttle = makeShuttle();
    shuttle.visible = false;
    scene.add(shuttle);
    const stroke = makeStroke(players, 1);          // 北侧先“发球”
    stroke.t = rand(0.05, 0.35);                    // 两片场地错开节奏
    return { courtX, courtZ, players, stroke, nextStroke: null, shuttle, styles };
  }

  // 玩家场地左右相邻两片（sports-courts: 列 1 与列 3，同一行 z=11）
  pairs.push(buildPair(0, centerX - COURT_GAP, centerZ));
  pairs.push(buildPair(1, centerX + COURT_GAP, centerZ));

  function update(dt: number) {
    if (!visible) return;
    const step = Math.min(0.05, dt);
    for (const pair of pairs) {
      const { players, courtX, courtZ, shuttle } = pair;
      let stroke = pair.stroke;
      const recv = players[stroke.to];
      const recvTx = clamp(stroke.x1, NPC_X_MIN, NPC_X_MAX);
      const recvTz = recv.side * clamp(stroke.z1 * recv.side, 4.6, 8.6);

      // 接球方跑向落点
      for (const p of players) {
        const prevX = p.x, prevZ = p.z;
        if (p === recv) {
          const dx = recvTx - p.x, dz = recvTz - p.z, d = Math.hypot(dx, dz);
          if (d > 0.03) {
            const st = Math.min(d, NPC_SPD * step);
            p.x += dx / d * st; p.z += dz / d * st;
          }
        } else {
          // 发球方回中
          const dx = 0 - p.x, dz = p.baseZ - p.z, d = Math.hypot(dx, dz);
          if (d > 0.03) {
            const st = Math.min(d, NPC_SPD * 0.62 * step);
            p.x += dx / d * st; p.z += dz / d * st;
          }
        }
        p.vx = dampTo(p.vx, (p.x - prevX) / Math.max(step, 1e-4), 12, step);
        p.vz = dampTo(p.vz, (p.z - prevZ) / Math.max(step, 1e-4), 12, step);
        if (p.swingT < 1) p.swingT = Math.min(1, p.swingT + step / NPC_SWING_DUR);
      }

      // 球路推进：到位前 0.13s 预生成下一拍并起拍（动作与即将打出的球一致），触球瞬间换拍
      stroke.t += step;
      if (!stroke.swung && stroke.t >= stroke.T - 0.13) {
        const next = makeStroke(players, stroke.to, stroke.kind !== 'smash' && stroke.kind !== 'low');
        pair.nextStroke = next;
        recv.swingT = 0;
        recv.swingKind = stroke.kind === 'smash' ? 'low' : next.swingKind;  // 接扣杀时压拍挡网
        recv.swingLow = recv.swingKind === 'low';
        stroke.swung = true;
      }
      if (stroke.t >= stroke.T) {
        const next = pair.nextStroke ?? makeStroke(players, stroke.to);
        next.t = Math.max(0, stroke.t - stroke.T);
        pair.nextStroke = null;
        pair.stroke = next;
        stroke = next;
        const nextRecv = players[stroke.to];
        nextRecv.swingLow = false;
        nextRecv.swingKind = 'normal';
      }

      // 球员姿态
      for (let i = 0; i < 2; i++) {
        const p = players[i];
        const isRecv = stroke.to === i;
        const dtHitLeft = stroke.T - stroke.t;
        const lowIncoming = isRecv && (stroke.kind === 'low' || stroke.kind === 'smash') && dtHitLeft < 0.85 && dtHitLeft > -0.25;
        const lowSwing = p.swingLow && p.swingT < 1;
        const low = lowIncoming || lowSwing;
        const crouch = lowSwing ? 1 : (lowIncoming ? 0.62 : 0);
        const spd = Math.hypot(p.vx, p.vz);
        const moving = spd > 0.4;
        if (moving) p.phase += step * 11 * clamp(spd / NPC_SPD, 0.4, 1);
        const jump = p.swingKind === 'smash' && p.swingT < 1
          ? 0.44 * Math.pow(Math.sin(clamp(p.swingT, 0, 1) * Math.PI), 0.8) : 0;
        p.actor.root.position.set(courtX + p.x * sx, courtY + jump, courtZ + p.z * sz);
        animateBadmintonActor(p.actor, {
          moving, phase: p.phase, amt: clamp(spd / NPC_SPD, 0, 1) || 0.55,
          tiltX: clamp(-p.side * p.vz * 0.042, -0.2, 0.2),
          tiltZ: clamp(-p.vx * 0.045, -0.16, 0.16),
          swingT: p.swingT, swing: p.swingKind, low, crouch, jump: jump / 0.44,
        }, p.pose, step);
        p.low = low; p.crouch = crouch; p.lowK = p.pose.lowK; p.jump = jump;
      }
    }

    // 羽毛球位置与朝向（每片场地一个）
    for (const pair of pairs) {
      const s = pair.stroke;
      strokePos(s, s.t, tmpA);
      strokePos(s, Math.min(s.T, s.t + 0.035), tmpB);
      pair.shuttle.position.set(pair.courtX + tmpA.x * sx, tmpA.y, pair.courtZ + tmpA.z * sz);
      if (Math.abs(tmpB.x - tmpA.x) + Math.abs(tmpB.y - tmpA.y) + Math.abs(tmpB.z - tmpA.z) > 1e-4) {
        pair.shuttle.lookAt(pair.courtX + tmpB.x * sx, tmpB.y, pair.courtZ + tmpB.z * sz);
      }
    }
  }

  function setVisible(v: boolean) {
    visible = v;
    for (const pair of pairs) {
      pair.shuttle.visible = v;
      for (const p of pair.players) p.actor.root.visible = v;
    }
  }

  function disposeObject(obj: THREE.Object3D) {
    obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
  }

  function dispose() {
    visible = false;
    for (const pair of pairs) {
      for (const p of pair.players) { scene.remove(p.actor.root); disposeObject(p.actor.root); }
      scene.remove(pair.shuttle); disposeObject(pair.shuttle);
    }
    pairs.length = 0;
  }

  function debugInfo() {
    const out: Array<{ court: number; side: number; x: number; z: number; swingT: number; swingKind: BadmintonSwingKind; low: boolean; crouch: number; jump: number }> = [];
    pairs.forEach((pair, i) => {
      for (const p of pair.players) {
        out.push({
          court: i, side: p.side, x: +p.x.toFixed(2), z: +p.z.toFixed(2),
          swingT: +p.swingT.toFixed(2), swingKind: p.swingKind,
          low: p.low, crouch: +p.crouch.toFixed(2), jump: +p.jump.toFixed(2),
        });
      }
    });
    return out;
  }

  return { update, setVisible, dispose, debugInfo };
}
