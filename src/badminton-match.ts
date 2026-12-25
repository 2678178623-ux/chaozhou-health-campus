import * as THREE from 'three';
import {
  createBadmintonActor, animateBadmintonActor, createBadmintonActorPoseState,
  type BadmintonSwingKind,
} from './badminton-actor';
import { createBadmintonNpcs } from './badminton-npcs';
import './badminton-match.css';

/* ============================================================================
   3D 羽毛球对战 · 直接运行在潮州校园已建成的室外羽毛球场里
   ----------------------------------------------------------------------------
   - 场景 / 灯光 / 场地 / 球网 / 围网 / 建筑全部复用潮州校园 three 场景，不再自建环境。
   - 本模块只向场景添加：两名球员（见 badminton-actor.ts：球衣号码、五官、发型、球拍）、羽毛球、节奏圈、落点圈与地面阴影，
     并把相机锁定在已建球场（sports-courts.ts 3 号列 × z=11 行）的南侧底线后方。
   - 低位球：球员会屈膝弓步压低重心、压拍由下向上挑球（animateBadmintonActor 的 low/crouch 姿态 + 青色弧光）。
   - 扣球：高位来球在完美窗口挥拍自动起跳扣杀，也可按 K / Shift 或点「扣球」强制起跳下压；低位球不能扣杀。
   - 引导线：空中球路飘带（球当前位置 → 接球点实线 + 箭头，接球点 → 落点虚线）、地面琥珀色跑位引导线（你不在接球点上时
     从脚下指向该站的位置）、我方出球时的贴地「球路方向」虚线；颜色随球种变化（低位青 / 扣杀橙 / 来球黄 / 回球薄荷绿）。
   - 校队 AI：移动更快、覆盖更大、漏球更少；回球按来球类型决定（高点球爱起跳扣杀、快球对抽、低位/扣杀只能挡或挑），
     并结合你的站位优先打空档。
   - 左右相邻两片球场由 badminton-npcs.ts 的 NPC 对打热身，纯表演不计分。
   - 逻辑坐标沿用完整版（z=+ 为你方半场），渲染时映射到球场世界坐标。
   ========================================================================== */

export type BadmintonMatchOptions = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  canvas?: HTMLCanvasElement | null;
  onExit?: () => void;
};

export type BadmintonMatchHandle = {
  start(): void;
  stop(): void;
  update(dt: number): void;
  applyCamera(camera: THREE.PerspectiveCamera): void;
  readonly active: boolean;
  dispose(): void;
};

const CX = -207.2;          // 球场中心世界坐标（sports-courts: x = 10 + 2*11.4 = 32.8 → -240 + 32.8）
const CZ = -104;            // z = 11 → -115 + 11
const SX = 0.72;            // 逻辑 x → 米
const SZ = 0.878;           // 逻辑 z → 米
const COURT_Y = 0.2;        // 场地表面高度

const BAD_SWING_DUR = 0.34;
const BAD_CONTACT = 0.15;
const BAD_PZ = 6.6;
const BAD_PZ_MIN = 4.6;
const BAD_PZ_MAX = 8.8;
const BAD_AZ_MIN = -9.4;
const BAD_AZ_MAX = -4.6;
const P_MOVE_X = 5.4;
const P_MOVE_Z = 4.8;
const P_REACH_X = 1.55;
const P_REACH_Z = 1.05;
// 校队 AI 强度：比最初版本（5.6 / 1.05 / 1.15）更快、覆盖更大
export const AI_LEVEL = { spd: 6.6, reach: 1.15, reachZ: 1.25 } as const;
// 校队回球概率：完美球也有 76% 能救回，普通球几乎不漏（最初版本为 0.6 / 0.9 / 0.96 / 0.92）
export const AI_RETURN_CHANCE = { perfect: 0.76, good: 0.94, ok: 0.985, serve: 0.96 } as const;
const AI_SPD = AI_LEVEL.spd;
const AI_REACH = AI_LEVEL.reach;
const AI_REACH_Z = AI_LEVEL.reachZ;
const MATCH_POINT = 21;

type Who = 'you' | 'opp';
export type ShotType = 'clear' | 'low' | 'drop' | 'drive' | 'serve' | 'smash';
export type Quality = 'perfect' | 'good' | 'ok' | 'serve';
type Phase = 'ready' | 'toss' | 'flight' | 'point' | 'over';

type AiPlan = { willReturn: boolean; tx: number; tz: number };

type Flight = {
  x0: number; y0: number; z0: number; x1: number; z1: number;
  T: number; H: number; k: number; yHit: number; t: number;
  from: Who; type: ShotType; quality: Quality; ai: AiPlan | null;
  tHit: number; xHit: number; zHit: number;
};

type FlightParams = {
  x0: number; y0: number; z0: number; x1: number; z1: number;
  T: number; H: number; k?: number; from: Who; type?: ShotType; quality?: Quality; yHit?: number;
};

type State = {
  px: number; pz: number; ax: number; az: number; pvx: number; pvz: number; avx: number; avz: number;
  phase: Phase; timer: number; tossT: number; server: Who;
  you: number; opp: number; rally: number; maxRally: number; perfects: number;
  flight: Flight | null; aiPlan: AiPlan | null;
  pSwingT: number; aSwingT: number; pSwingDir: number; aSwingDir: number;
  pSwingLow: boolean; aSwingLow: boolean;
  pSwingKind: BadmintonSwingKind; aSwingKind: BadmintonSwingKind;
  pJump: number; aJump: number;
  pendingSwing: { t: number; smash: boolean } | null;
  shake: number; fovKick: number;
  overTimer: number; resultShown: boolean; lockServe: number;
  pPhase: number; aPhase: number;
  camYaw: number; camPitch: number; camZoom: number;
  paused: boolean;
};

function clamp(v: number, a: number, b: number) { return v < a ? a : (v > b ? b : v); }
function lerp(a: number, b: number, t: number) { return a + (b - a) * t; }
function rand(a: number, b: number) { return a + Math.random() * (b - a); }
function damp(a: number, b: number, k: number, dt: number) { return a + (b - a) * (1 - Math.exp(-k * dt)); }
function approach(a: number, b: number, step: number) { return a < b ? Math.min(b, a + step) : Math.max(b, a - step); }
function smooth(t: number) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
function pick<T>(arr: T[]): T { return arr[Math.floor(Math.random() * arr.length)]; }

function flightE(f: Flight, u: number) { return (1 - Math.exp(-f.k * u)) / (1 - Math.exp(-f.k)); }
function flightX(f: Flight, u: number) { return lerp(f.x0, f.x1, flightE(f, u)); }
function flightZ(f: Flight, u: number) { return lerp(f.z0, f.z1, flightE(f, u)); }
function flightY(f: Flight, u: number) { return f.y0 * (1 - u) + 0.05 * u + 4 * f.H * u * (1 - u); }
function flightPos(f: Flight, t: number, out: THREE.Vector3) {
  const u = clamp(t / f.T, 0, 1), e = flightE(f, u);
  out.set(lerp(f.x0, f.x1, e), flightY(f, u), lerp(f.z0, f.z1, e));
  return out;
}
/** 逻辑坐标的球路采样 → 世界坐标（引导线飘带直接在世界坐标里画） */
function flightWorld(f: Flight, t: number, out: THREE.Vector3) {
  flightPos(f, t, out);
  out.set(CX + out.x * SX, out.y, CZ + out.z * SZ);
  return out;
}
function worldX(x: number) { return CX + x * SX; }
function worldZ(z: number) { return CZ + z * SZ; }

/* ---------- 校队 AI：回球概率与出球决策（纯函数，便于单测） ---------- */

export function aiReturnChance(quality: Quality, serve: boolean): number {
  if (serve) return AI_RETURN_CHANCE.serve;
  return quality === 'perfect' ? AI_RETURN_CHANCE.perfect : quality === 'good' ? AI_RETURN_CHANCE.good : AI_RETURN_CHANCE.ok;
}

export type AiReturnShot = FlightParams & { type: ShotType };

/**
 * 校队回球决策：按来球类型决定回球方式（高点球可起跳扣杀，低位/扣杀/快球只能挡、挑或对抽），
 * 并结合玩家站位 playerX 优先打空档（约 58% 调离、22% 追身、20% 随机）。
 */
export function chooseAiReturn(incoming: ShotType, playerX: number, rnd: () => number = Math.random): AiReturnShot {
  const r = rnd();
  const rv = (a: number, b: number) => a + rnd() * (b - a);
  const away = playerX > 0 ? -1 : 1;          // 玩家偏右 → 空档在左（-1），反之在右（+1）
  const pickX = (lo: number, hi: number) => {
    const roll = rnd();
    if (roll < 0.58) return clamp(away * rv(lo, hi) + rv(-0.45, 0.45), -3.4, 3.4);
    if (roll < 0.80) return clamp(playerX + rv(-0.7, 0.7), -3.2, 3.2);
    return rv(-3.2, 3.2);
  };
  const base = { x0: 0, y0: 1.4, z0: 0, from: 'opp' as const };
  // 高点球（高远 / 发球）：扣杀 30% / 高远 26% / 吊球 26% / 平抽 18%
  if (incoming === 'clear' || incoming === 'serve') {
    if (r < 0.30) return { ...base, y0: 2.05, x1: pickX(1.5, 3.1), z1: rv(7.5, 8.8), T: rv(0.55, 0.68), H: rv(0.30, 0.58), k: 1.35, type: 'smash', yHit: 1.05 };
    if (r < 0.56) return { ...base, x1: pickX(1.6, 3.0), z1: rv(8.1, 9.1), T: rv(1.28, 1.44), H: rv(4.3, 5.2), k: 2.9, type: 'clear' };
    if (r < 0.82) return { ...base, x1: pickX(1.5, 3.0), z1: rv(5.3, 6.1), T: rv(0.94, 1.06), H: rv(1.8, 2.3), k: 2.6, type: 'drop' };
    return { ...base, x1: pickX(1.4, 2.8), z1: rv(7.0, 8.0), T: rv(0.76, 0.88), H: rv(0.9, 1.25), k: 2.0, type: 'drive' };
  }
  // 平抽快球：以快打快，平抽 42% / 吊网前 30% / 低位挡 28%
  if (incoming === 'drive') {
    if (r < 0.42) return { ...base, x1: pickX(1.3, 2.8), z1: rv(7.2, 8.2), T: rv(0.74, 0.86), H: rv(0.9, 1.25), k: 2.0, type: 'drive' };
    if (r < 0.72) return { ...base, x1: pickX(1.5, 3.0), z1: rv(5.4, 6.2), T: rv(0.94, 1.06), H: rv(1.8, 2.2), k: 2.6, type: 'drop' };
    return { ...base, x1: pickX(1.6, 3.0), z1: rv(6.9, 7.9), T: rv(1.02, 1.14), H: rv(0.62, 0.76), k: 1.8, type: 'low', yHit: 1.1 };
  }
  // 低位球 / 你的扣杀：只能挡起，低位挡 52% / 平抽 28% / 网前吊 20%（不能反扣）
  if (incoming === 'low' || incoming === 'smash') {
    if (r < 0.52) return { ...base, x1: pickX(1.6, 3.1), z1: rv(6.9, 8.0), T: rv(1.0, 1.1), H: rv(0.62, 0.76), k: 1.8, type: 'low', yHit: 1.1 };
    if (r < 0.80) return { ...base, x1: pickX(1.4, 2.8), z1: rv(7.2, 8.2), T: rv(0.78, 0.90), H: rv(0.95, 1.3), k: 2.0, type: 'drive' };
    return { ...base, x1: pickX(1.5, 3.0), z1: rv(5.3, 6.1), T: rv(0.96, 1.08), H: rv(1.75, 2.2), k: 2.6, type: 'drop' };
  }
  // 网前吊球（incoming === 'drop'）：低位挑后场 48% / 挑高远 30% / 平抽 22%
  if (r < 0.48) return { ...base, x1: pickX(1.7, 3.1), z1: rv(8.2, 9.0), T: rv(1.12, 1.24), H: rv(0.85, 1.0), k: 1.7, type: 'low', yHit: 1.1 };
  if (r < 0.78) return { ...base, x1: pickX(1.7, 3.1), z1: rv(8.2, 9.0), T: rv(1.3, 1.44), H: rv(4.2, 5.0), k: 2.9, type: 'clear' };
  return { ...base, x1: pickX(1.4, 2.8), z1: rv(7.1, 8.1), T: rv(0.78, 0.90), H: rv(0.95, 1.28), k: 2.0, type: 'drive' };
}

/* ---------- 引导线飘带：逐帧更新的带状网格（flat=贴地，否则朝向相机），端点渐变、可虚线 ---------- */

type Ribbon = {
  mesh: THREE.Mesh;
  draw(pts: THREE.Vector3[], n: number, w0: number, w1: number, c0: THREE.Color, c1: THREE.Color, opacity: number, camPos: THREE.Vector3 | null, flat: boolean, dash: boolean): void;
  hide(): void;
};

const RIBBON_UP = new THREE.Vector3(0, 1, 0);

function makeRibbon(scene: THREE.Scene, maxN: number, renderOrder: number): Ribbon {
  const pos = new Float32Array((maxN + 1) * 6);
  const col = new Float32Array((maxN + 1) * 6);
  const index: number[] = [];
  for (let i = 0; i < maxN; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3), colAttr = new THREE.BufferAttribute(col, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage); colAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('color', colAttr);
  geo.setIndex(index);
  geo.setDrawRange(0, 0);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  mesh.visible = false;
  scene.add(mesh);
  const tan = new THREE.Vector3(), side = new THREE.Vector3(), view = new THREE.Vector3();
  return {
    mesh,
    draw(pts, n, w0, w1, c0, c1, opacity, camPos, flat, dash) {
      if (n < 2) { mesh.visible = false; return; }
      mesh.visible = true;
      mat.opacity = opacity;
      for (let i = 0; i < n; i++) {
        const p = pts[i];
        tan.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]);
        if (tan.lengthSq() < 1e-10) tan.set(0, 0, 1); else tan.normalize();
        if (flat || !camPos) side.crossVectors(tan, RIBBON_UP);
        else { view.subVectors(camPos, p); side.crossVectors(tan, view); }
        if (side.lengthSq() < 1e-10) side.set(1, 0, 0); else side.normalize();
        const u = i / (n - 1);
        let hw = lerp(w0, w1, u) * 0.5;
        if (dash && i % 2 === 1) hw *= 0.18;
        const k = i * 6;
        pos[k] = p.x + side.x * hw; pos[k + 1] = p.y + side.y * hw; pos[k + 2] = p.z + side.z * hw;
        pos[k + 3] = p.x - side.x * hw; pos[k + 4] = p.y - side.y * hw; pos[k + 5] = p.z - side.z * hw;
        const cr = lerp(c0.r, c1.r, u), cg = lerp(c0.g, c1.g, u), cb = lerp(c0.b, c1.b, u);
        col[k] = cr; col[k + 1] = cg; col[k + 2] = cb;
        col[k + 3] = cr; col[k + 4] = cg; col[k + 5] = cb;
      }
      posAttr.needsUpdate = true; colAttr.needsUpdate = true;
      geo.setDrawRange(0, (n - 1) * 6);
    },
    hide() { mesh.visible = false; },
  };
}

/* ---------- 羽毛球 / 节奏圈 ---------- */

function makeShuttle() {
  const g = new THREE.Group();
  const cork = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf7f3e8, roughness: 0.7 }));
  cork.position.z = 0.075; g.add(cork);
  const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide }));
  skirt.rotation.x = Math.PI / 2; skirt.position.z = -0.045; skirt.castShadow = true; g.add(skirt);
  return g;
}

/* ---------- 音效：极简合成 ---------- */
function makeSfx() {
  let ac: AudioContext | null = null;
  let muted = false;
  function ctx() {
    if (ac) return ac;
    try {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      ac = new Ctor();
    } catch { ac = null; }
    return ac;
  }
  function tone(freq: number, dur: number, type: OscillatorType, gain: number, slideTo?: number) {
    if (muted) return;
    const c = ctx(); if (!c) return;
    try {
      if (c.state === 'suspended') void c.resume();
      const t0 = c.currentTime;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(Math.max(40, freq), t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(c.destination);
      o.start(t0); o.stop(t0 + dur + 0.03);
    } catch { /* 忽略音频失败 */ }
  }
  return {
    resume() { const c = ctx(); if (c && c.state === 'suspended') void c.resume(); },
    toggle() { muted = !muted; return !muted; },
    swing() { tone(520, 0.09, 'triangle', 0.03, 260); },
    hit(q: Quality) { if (q === 'perfect') { tone(880, 0.09, 'square', 0.05, 1320); tone(1320, 0.12, 'sine', 0.04, 1760); } else tone(680, 0.08, 'square', 0.04, 420); },
    smash() { tone(260, 0.13, 'sawtooth', 0.06, 95); tone(1350, 0.07, 'square', 0.045, 680); },
    point(you: boolean) { if (you) { tone(660, 0.1, 'sine', 0.05); tone(990, 0.16, 'sine', 0.05); } else tone(300, 0.18, 'sine', 0.05, 180); },
  };
}

/* ============================================================================ */
export function createBadmintonMatch(opts: BadmintonMatchOptions): BadmintonMatchHandle {
  const { scene, onExit } = opts;
  const canvas = opts.canvas ?? document.querySelector<HTMLCanvasElement>('.scene-host canvas');
  const sfx = makeSfx();

  /* ---------- 场景物体 ---------- */
  const you = createBadmintonActor({
    shirt: 0xffcf3f, shorts: 0x28303f, hair: 0x23262c, skin: 0xffd6ae, shoe: 0xf3f5f8,
    trim: 0xfff8ec, iris: 0x3b2c25, number: '7', label: '潮卫', hairStyle: 'short',
  });
  const opp = createBadmintonActor({
    shirt: 0xf4f6f9, shorts: 0x27405e, hair: 0xd8622c, skin: 0xffd6ae, shoe: 0x27405e,
    trim: 0x27405e, iris: 0x3f5f8a, number: '11', label: '校队', hairStyle: 'ponytail',
  });
  you.root.rotation.y = Math.PI;
  opp.root.rotation.y = 0;
  you.root.visible = false; opp.root.visible = false;
  scene.add(you.root, opp.root);
  const youPose = createBadmintonActorPoseState();
  const oppPose = createBadmintonActorPoseState();

  // 旁场（左右相邻球场）对打 NPC：仅比赛进行时显示
  const npcs = createBadmintonNpcs({ scene, centerX: CX, centerZ: CZ, courtY: COURT_Y, sx: SX, sz: SZ });

  const shuttle = makeShuttle();
  shuttle.visible = false;
  scene.add(shuttle);

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.12, 20), new THREE.MeshBasicMaterial({ color: 0x061018, transparent: true, opacity: 0.3, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = COURT_Y + 0.012; shadow.visible = false; scene.add(shadow);

  function flatRing(color: number, opacity: number) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = COURT_Y + 0.02; m.visible = false; m.renderOrder = 4; scene.add(m);
    return m;
  }
  const ringYou = flatRing(0x8decce, 0.95);
  const ringOpp = flatRing(0xffe27a, 0.92);
  const landRing = flatRing(0x8decce, 0.55);
  const landDot = new THREE.Mesh(new THREE.CircleGeometry(0.12, 20), new THREE.MeshBasicMaterial({ color: 0x8decce, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
  landDot.rotation.x = -Math.PI / 2; landDot.position.y = COURT_Y + 0.016; landDot.visible = false; landDot.renderOrder = 3; scene.add(landDot);

  // 低位球成功“挑/挡”时的青色贴地弧光（像拍面从地面把球兜起来）
  const lowArc = new THREE.Mesh(
    new THREE.RingGeometry(0.22, 0.56, 30, 1, 0, Math.PI * 0.95),
    new THREE.MeshBasicMaterial({ color: 0x7fe6ff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
  );
  lowArc.rotation.set(-Math.PI / 2, 0, 0);
  lowArc.position.y = COURT_Y + 0.045;
  lowArc.visible = false;
  lowArc.renderOrder = 5;
  scene.add(lowArc);
  let lowFxT = -1;
  function lowFxAt(x: number, z: number) {
    lowFxT = 0;
    place(lowArc, x, COURT_Y + 0.045, z);
    lowArc.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2);
    lowArc.scale.set(0.85, 0.85, 1);
    (lowArc.material as THREE.MeshBasicMaterial).opacity = 0.9;
    lowArc.visible = true;
  }

  // 扣杀瞬间的金白色冲击弧（拍面下压 + 速度线感）
  const smashArc = new THREE.Mesh(
    new THREE.RingGeometry(0.26, 0.72, 32, 1, 0, Math.PI * 1.15),
    new THREE.MeshBasicMaterial({ color: 0xfff0b8, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }),
  );
  smashArc.rotation.set(-Math.PI / 2, 0, 0);
  smashArc.position.y = COURT_Y + 0.06;
  smashArc.visible = false;
  smashArc.renderOrder = 6;
  scene.add(smashArc);
  let smashFxT = -1;
  function smashFxAt(x: number, z: number) {
    smashFxT = 0;
    place(smashArc, x, COURT_Y + 0.06, z);
    smashArc.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2);
    smashArc.scale.set(0.9, 0.9, 1);
    (smashArc.material as THREE.MeshBasicMaterial).opacity = 0.95;
    smashArc.visible = true;
  }

  /* ---------- 打球引导线：空中球路飘带 + 接球/落点箭头 + 贴地跑位 / 球路方向引导线 ---------- */
  const G_SAMPLES = 18;
  const gPts: THREE.Vector3[] = Array.from({ length: G_SAMPLES }, () => new THREE.Vector3());
  const guideMain = makeRibbon(scene, G_SAMPLES, 7);    // 球当前位置 → 接球点（实线）
  const guideTail = makeRibbon(scene, G_SAMPLES, 7);    // 接球点 → 落点（虚线）
  const guideGround = makeRibbon(scene, G_SAMPLES, 7);  // 贴地：跑位引导 / 我方球路方向（虚线）
  const guideArrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.12, 0.34, 16),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false }),
  );
  guideArrow.renderOrder = 8; guideArrow.visible = false; guideArrow.frustumCulled = false; scene.add(guideArrow);
  const groundArrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.17, 0.44, 18),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
  );
  groundArrow.renderOrder = 8; groundArrow.visible = false; groundArrow.frustumCulled = false; scene.add(groundArrow);
  const guideInfo = { on: false, color: 0, main: false, tail: false, ground: false, move: false, arrow: false, reach: true };
  const _gCam = new THREE.Vector3(), _gDir = new THREE.Vector3(), _gA = new THREE.Color(), _gB = new THREE.Color();
  const _gWhite = new THREE.Color(0xffffff), G_AMBER = new THREE.Color(0xffb347), G_AMBER_DIM = new THREE.Color(0x8a4f10);

  function hideGuides() {
    guideMain.hide(); guideTail.hide(); guideGround.hide();
    guideArrow.visible = false; groundArrow.visible = false;
    guideInfo.on = false;
    guideInfo.main = guideInfo.tail = guideInfo.ground = guideInfo.move = guideInfo.arrow = false;
  }

  /* ---------- HUD ---------- */
  const host = document.createElement('div');
  host.className = 'wk-bm';
  host.hidden = true;
  host.innerHTML = `
    <div class="wk-bm-score">
      <div><span class="wk-bm-you">你</span> <b data-bm="you">0</b> <span style="opacity:.6">:</span> <b data-bm="opp">0</b> <span class="wk-bm-opp">校队</span></div>
      <small>羽毛球 · 第 1 局 · 21 分制 · 潮州卫职院室外球场</small>
    </div>
    <div class="wk-bm-tip"><strong data-bm="tipTitle">准备发球</strong><span data-bm="tipSub">A/D 左右 · W/S 前后 · 空格挥拍 · K / Shift 扣球</span></div>
    <div class="wk-bm-host">
      <button type="button" class="wk-bm-primary" data-bm="close">返回校园</button>
      <button type="button" data-bm="restart">重新开始</button>
      <button type="button" data-bm="mute">音效 开</button>
    </div>
    <div class="wk-bm-toast" data-bm="toast"></div>
    <div class="wk-bm-pad">
      <button type="button" class="wk-bm-up" data-dir="up">W<small>上前</small></button>
      <button type="button" class="wk-bm-left" data-dir="left">A<small>左</small></button>
      <button type="button" class="wk-bm-down" data-dir="down">S<small>后退</small></button>
      <button type="button" class="wk-bm-right" data-dir="right">D<small>右</small></button>
    </div>
    <button type="button" class="wk-bm-swing" data-bm="swing">挥拍</button>
    <button type="button" class="wk-bm-smash" data-bm="smash">扣球<small>K / Shift</small></button>
    <div class="wk-bm-result" data-bm="result" hidden>
      <div class="wk-bm-card">
        <h2 data-bm="resultTitle">你赢了！</h2>
        <p data-bm="resultText"></p>
        <div class="wk-bm-actions">
          <button type="button" class="wk-bm-primary" data-bm="again">再来一局</button>
          <button type="button" data-bm="back">返回校园</button>
        </div>
      </div>
    </div>
    <div class="wk-bm-pause" data-bm="pause" hidden>
      <div class="wk-bm-card">
        <h2>已暂停</h2>
        <p>回来继续得分 · 拖动画面可环看四周</p>
        <div class="wk-bm-actions">
          <button type="button" class="wk-bm-primary" data-bm="resume">继续比赛</button>
          <button type="button" data-bm="resetview">视角回正</button>
          <button type="button" data-bm="quit">返回校园</button>
        </div>
      </div>
    </div>`;
  document.body.append(host);

  const $bm = <T extends HTMLElement>(name: string) => host.querySelector<T>(`[data-bm="${name}"]`)!;
  const elYou = $bm('you'), elOpp = $bm('opp'), elTip = host.querySelector<HTMLElement>('.wk-bm-tip')!;
  const elTipTitle = $bm('tipTitle'), elTipSub = $bm('tipSub');
  const elToast = $bm('toast'), elResult = $bm('result'), elPause = $bm('pause');
  const elResultTitle = $bm('resultTitle'), elResultText = $bm('resultText');
  const elSwing = host.querySelector<HTMLElement>('.wk-bm-swing')!;
  const elSmashButton = host.querySelector<HTMLElement>('.wk-bm-smash')!;
  let toastTimer = 0;
  function toast(text: string, kind: '' | 'bad' | 'warn' | 'plain' = '', ms = 1000) {
    elToast.textContent = text;
    elToast.className = 'wk-bm-toast show' + (kind ? ' ' + kind : '');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { elToast.classList.remove('show'); }, ms);
  }

  /* ---------- 状态 ---------- */
  const B: State = {
    px: 0, pz: BAD_PZ, ax: 0, az: -BAD_PZ, pvx: 0, pvz: 0, avx: 0, avz: 0,
    phase: 'ready', timer: 0, tossT: 0, server: 'you',
    you: 0, opp: 0, rally: 0, maxRally: 0, perfects: 0,
    flight: null, aiPlan: null,
    pSwingT: 9, aSwingT: 9, pSwingDir: 1, aSwingDir: 1, pSwingLow: false, aSwingLow: false,
    pSwingKind: 'normal', aSwingKind: 'normal', pJump: 0, aJump: 0,
    pendingSwing: null, shake: 0, fovKick: 0, overTimer: 0, resultShown: false, lockServe: 0.45,
    pPhase: 0, aPhase: 0, camYaw: 0, camPitch: 0, camZoom: 1, paused: false,
  };
  const keys: Record<string, boolean> = Object.create(null);
  const touch = { left: false, right: false, up: false, down: false };
  let running = false;
  let timeNow = 0;
  const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();

  function updateScoreUI(bump?: Who) {
    elYou.textContent = String(B.you);
    elOpp.textContent = String(B.opp);
    if (bump) {
      const el = bump === 'you' ? elYou : elOpp;
      el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
    }
  }

  function resetMatch(full: boolean) {
    B.you = 0; B.opp = 0; B.phase = 'ready'; B.timer = 0; B.tossT = 0; B.flight = null; B.aiPlan = null; B.server = 'you';
    B.pendingSwing = null; B.pSwingT = 9; B.aSwingT = 9; B.shake = 0; B.fovKick = 0; B.resultShown = false; B.overTimer = 0;
    B.pSwingLow = false; B.aSwingLow = false; B.pSwingKind = 'normal'; B.aSwingKind = 'normal'; B.pJump = 0; B.aJump = 0;
    lowFxT = -1; lowArc.visible = false; smashFxT = -1; smashArc.visible = false;
    B.px = 0; B.pz = BAD_PZ; B.ax = 0; B.az = -BAD_PZ; B.pvx = 0; B.pvz = 0; B.avx = 0; B.avz = 0;
    B.rally = 0; B.maxRally = 0; B.perfects = 0; B.lockServe = 0.45;
    if (full) { B.paused = false; B.camYaw = 0; B.camPitch = 0; B.camZoom = 1; }
    elResult.hidden = true; elPause.hidden = true;
    ringYou.visible = ringOpp.visible = landRing.visible = landDot.visible = shadow.visible = false;
    lowFxT = -1; lowArc.visible = false;
    hideGuides();
    shuttle.visible = true;
    updateScoreUI();
  }

  /* ---------- 飞行 ---------- */
  function spawnFlight(p: FlightParams): Flight {
    const f: Flight = {
      x0: p.x0, y0: p.y0, z0: p.z0, x1: p.x1, z1: p.z1, T: p.T, H: p.H, k: p.k || 2.9, yHit: p.yHit || 1.3,
      t: 0, from: p.from, type: p.type || 'clear', quality: p.quality || 'ok', ai: null, tHit: 0, xHit: 0, zHit: 0,
    };
    // 接球点：球在下落段穿过拍面高度的位置
    const steps = 240; let uHit = 1, prevU = 0, prevY = f.y0, above = f.y0 >= f.yHit;
    for (let i = 1; i <= steps; i++) {
      const u = i / steps, y = flightY(f, u);
      if (y > f.yHit) { above = true; prevU = u; prevY = y; }
      else if (above) { uHit = prevU + (u - prevU) * (prevY - f.yHit) / Math.max(1e-6, prevY - y); break; }
    }
    f.tHit = clamp(uHit, 0.04, 1) * f.T;
    f.xHit = flightX(f, f.tHit / f.T);
    f.zHit = flightZ(f, f.tHit / f.T);
    B.flight = f; B.rally++;
    if (B.rally > B.maxRally) B.maxRally = B.rally;
    return f;
  }

  function badReachAt(f: Flight, x: number, z: number) {
    const dx = Math.abs(f.xHit - x), dz = Math.abs(f.zHit - z);
    return { dx, dz, reach: dx <= P_REACH_X && dz <= P_REACH_Z };
  }
  function badReachHint(f: Flight, x: number, z: number, rr: { dx: number; dz: number }) {
    const parts: string[] = [];
    if (rr.dz > P_REACH_Z) parts.push(f.zHit < z ? '上前 W/↑' : '后退 S/↓');
    if (rr.dx > P_REACH_X) parts.push(f.xHit < x ? '左移 A/←' : '右移 D/→');
    return parts.join(' + ');
  }

  function planAI(f: Flight, serve: boolean): AiPlan {
    const plan: AiPlan = { willReturn: Math.random() < aiReturnChance(f.quality, serve), tx: clamp(f.xHit, -3.55, 3.55), tz: clamp(f.zHit, BAD_AZ_MIN + 0.1, BAD_AZ_MAX - 0.1) };
    const needX = Math.max(0, Math.abs(plan.tx - B.ax) - AI_REACH), needZ = Math.max(0, Math.abs(plan.tz - B.az) - AI_REACH_Z);
    if (Math.hypot(needX, needZ) / AI_SPD > f.tHit * 0.95) plan.willReturn = false;
    f.ai = plan; B.aiPlan = plan;
    return plan;
  }
  function aiChooseReturn(incoming: ShotType): FlightParams & { type: ShotType } {
    // 校队会看你的站位出球（见 chooseAiReturn：按来球类型 + 你的 x 位置挑空档）
    return chooseAiReturn(incoming, B.px);
  }
  function playerReturnParams(quality: Quality, fromLow: boolean, smash: boolean): FlightParams & { type: ShotType } {
    // 起跳扣杀：从高点向前下方快速压向对手空档
    if (smash) {
      const side = B.ax > 0 ? -1 : 1;
      return { x0: 0, y0: 2.2, z0: 0, x1: clamp(side * rand(1.8, 3.5), -3.7, 3.7), z1: rand(-9.6, -8.2), T: rand(0.56, 0.68), H: rand(0.30, 0.58), k: 1.35, from: 'you', type: 'smash', quality: 'perfect', yHit: 1.02 };
    }
    if (quality === 'perfect') {
      const side = B.ax > 0 ? -1 : 1;
      return { x0: 0, y0: 1.6, z0: 0, x1: clamp(side * rand(2.7, 3.7), -3.8, 3.8), z1: rand(-9.4, -8.4), T: rand(0.82, 0.94), H: rand(1.2, 1.6), k: 2.2, from: 'you', type: 'drive' };
    }
    if (quality === 'good') {
      if (fromLow) return { x0: 0, y0: 1.15, z0: 0, x1: rand(-2.6, 2.6), z1: rand(-7.0, -6.0), T: rand(1.06, 1.2), H: rand(0.86, 1.0), k: 1.7, from: 'you', type: 'low', yHit: 1.1 };
      if (Math.random() < 0.32) return { x0: 0, y0: 1.6, z0: 0, x1: rand(-2.5, 2.5), z1: rand(-6.5, -5.7), T: rand(0.96, 1.08), H: rand(1.7, 2.1), k: 2.5, from: 'you', type: 'drop' };
      return { x0: 0, y0: 1.6, z0: 0, x1: rand(-3.3, 3.3), z1: rand(-9.6, -8.2), T: rand(1.02, 1.14), H: rand(2.5, 3.1), k: 2.8, from: 'you', type: 'clear' };
    }
    if (fromLow) return { x0: 0, y0: 1.15, z0: 0, x1: rand(-2.6, 2.6), z1: rand(-7.2, -6.2), T: rand(1.1, 1.22), H: rand(0.88, 1.0), k: 1.7, from: 'you', type: 'low', yHit: 1.1 };
    return { x0: 0, y0: 1.6, z0: 0, x1: rand(-3.0, 3.0), z1: rand(-9.4, -8.0), T: rand(1.2, 1.32), H: rand(4.0, 4.7), k: 3.0, from: 'you', type: 'clear' };
  }

  function nextServe() {
    B.phase = 'ready'; B.flight = null; B.aiPlan = null; B.timer = 0; B.rally = 0; B.pSwingT = 9; B.aSwingT = 9;
    B.pendingSwing = null; B.lockServe = 0.4; B.pSwingLow = false; B.aSwingLow = false;
    B.pSwingKind = 'normal'; B.aSwingKind = 'normal'; B.pJump = 0; B.aJump = 0;
    ringYou.visible = ringOpp.visible = landRing.visible = landDot.visible = false;
    hideGuides();
    shuttle.visible = true;
  }
  function serveTossStart() {
    if (B.phase !== 'ready' || B.lockServe > 0 || B.server !== 'you') return;
    B.phase = 'toss'; B.tossT = 0; B.pSwingT = 0; sfx.swing();
  }
  function oppServeStart() {
    if (B.phase !== 'ready' || B.server !== 'opp') return;
    B.phase = 'toss'; B.tossT = 0; B.aSwingT = 0.02; B.aSwingDir = B.ax > 0 ? -1 : 1; B.aSwingLow = false; sfx.swing();
  }

  function pointTo(who: Who, reason: string) {
    B.phase = 'point'; B.timer = 1.05; B.server = who;
    if (who === 'you') { B.you++; updateScoreUI('you'); toast(reason || '漂亮！得分 +1', '', 1100); }
    else { B.opp++; updateScoreUI('opp'); toast(reason || '没接住… 校队 +1', 'bad', 1100); }
    sfx.point(who === 'you');
    if (B.you >= MATCH_POINT || B.opp >= MATCH_POINT) { B.phase = 'over'; B.overTimer = 0.85; B.resultShown = false; }
  }

  function doPlayerHit(quality: Quality, smash: boolean) {
    const f = B.flight; if (!f) return;
    const fromLow = f.type === 'low';
    const p = playerReturnParams(quality, fromLow, smash);
    if (smash) {
      smashFxAt(f.xHit, f.zHit);
      B.fovKick = 8; B.shake = 0.34; B.perfects++;
      toast('起跳扣杀！', '', 900);
      sfx.smash();
    } else {
      if (fromLow) lowFxAt(f.xHit, f.zHit);
      if (quality === 'perfect') { B.perfects++; B.fovKick = 4.5; toast(fromLow ? '完美低位挑球！' : '完美回球！', '', 900); }
      else if (fromLow) toast(quality === 'good' ? '低位压拍挑球！' : '低位回挡！', '', 750);
      else if (quality === 'good' && Math.random() < 0.45) toast(p.type === 'low' ? '低位回挡！' : '回球不错', '', 700);
      sfx.hit(quality);
      B.shake = quality === 'perfect' ? 0.22 : 0.1;
    }
    const nf = spawnFlight({ ...p, x0: B.px + 0.32, y0: smash ? 2.35 : (p.type === 'low' ? 1.15 : 1.6), z0: B.pz - 0.55, quality: smash ? 'perfect' : quality });
    planAI(nf, false);
  }
  function doAISwing() {
    const f = B.flight; if (!f) return;
    const p = aiChooseReturn(f.type);     // 先定球路，再按球路决定动作，避免「动作是扣杀、出球却是高远」的错位
    const smash = p.type === 'smash';
    const low = !smash && (p.type === 'low' || f.type === 'low' || f.type === 'smash');
    B.aSwingT = 0; B.aSwingDir = B.ax > 0 ? -1 : 1;
    B.aSwingLow = low; B.aSwingKind = smash ? 'smash' : (low ? 'low' : 'normal');
    if (low) lowFxAt(f.xHit, f.zHit);
    if (smash) { smashFxAt(f.xHit, f.zHit); B.fovKick = Math.max(B.fovKick, 6); B.shake = Math.max(B.shake, 0.28); toast('校队起跳扣杀！', 'warn', 900); sfx.smash(); }
    const cur = flightPos(f, f.t, tmpV);
    const sx = B.ax + clamp(cur.x - B.ax, -0.85, 0.85);
    spawnFlight({ ...p, x0: clamp(sx, -3.6, 3.6), y0: p.type === 'smash' ? 2.2 : (p.type === 'low' ? 1.42 : Math.max(1.1, cur.y)), z0: B.az + 0.55 });
    if (p.type === 'drive' || p.type === 'smash') B.shake = Math.max(B.shake, 0.14);
    sfx.swing(); if (!smash) sfx.hit('good');
  }

  function swingPress(forceSmash = false) {
    if (!running || B.paused || B.phase === 'over') return;
    sfx.resume();
    if (B.phase === 'ready') { serveTossStart(); return; }
    if (B.phase === 'toss') return;
    if (B.phase === 'flight' && B.flight && B.flight.from === 'opp' && !B.pendingSwing) {
      const ff = B.flight;
      const low = ff.type === 'low' || ff.type === 'smash';
      const est = ff.tHit - ff.t - BAD_CONTACT;
      const smash = !low && (forceSmash || est <= 0.18);
      B.pSwingT = 0; B.pSwingDir = 1; B.pSwingLow = low;
      B.pSwingKind = low ? 'low' : (smash ? 'smash' : 'normal');
      B.pendingSwing = { t: BAD_CONTACT, smash };
      if (forceSmash && low) toast('低位球压拍挑起，不能扣杀', 'warn', 850);
      sfx.swing();
      const activeBtn = forceSmash ? elSmashButton : elSwing;
      activeBtn.classList.add('on'); window.setTimeout(() => activeBtn.classList.remove('on'), 140);
    }
  }

  /* ---------- 世界坐标映射 ---------- */
  function place(obj: THREE.Object3D, x: number, y: number, z: number) {
    obj.position.set(CX + x * SX, y, CZ + z * SZ);
  }

  /* ---------- 每帧更新 ---------- */
  function update(dtRaw: number) {
    if (!running) return;
    const dt = Math.min(0.05, dtRaw);
    timeNow += dt;
    npcs.update(dt);            // 旁场 NPC 对打照常进行（暂停比赛时也不冷场）
    if (B.paused) return;
    if (B.lockServe > 0) B.lockServe -= dt;

    // 玩家移动
    const mvx = ((touch.left || keys.KeyA || keys.ArrowLeft) ? -1 : 0) + ((touch.right || keys.KeyD || keys.ArrowRight) ? 1 : 0);
    const mvz = ((touch.up || keys.KeyW || keys.ArrowUp) ? -1 : 0) + ((touch.down || keys.KeyS || keys.ArrowDown) ? 1 : 0);
    const nx = mvx && mvz ? mvx * 0.7071 : mvx, nz = mvx && mvz ? mvz * 0.7071 : mvz;
    const pPrevX = B.px, pPrevZ = B.pz;
    B.px = clamp(B.px + nx * P_MOVE_X * dt, -3.75, 3.75);
    B.pz = clamp(B.pz + nz * P_MOVE_Z * dt, BAD_PZ_MIN, BAD_PZ_MAX);
    if (!nz && (B.phase === 'ready' || B.phase === 'toss' || B.phase === 'point')) B.pz = approach(B.pz, BAD_PZ, 3.0 * dt);
    B.pvx = (B.px - pPrevX) / Math.max(dt, 1e-4);
    B.pvz = (B.pz - pPrevZ) / Math.max(dt, 1e-4);

    // AI 移动
    let aTx = 0, aTz = -BAD_PZ;
    if (B.flight && B.flight.from === 'you' && B.aiPlan) { aTx = clamp(B.aiPlan.tx, -3.6, 3.6); aTz = clamp(B.aiPlan.tz, BAD_AZ_MIN, BAD_AZ_MAX); }
    const aPrevX = B.ax, aPrevZ = B.az;
    const adx = aTx - B.ax, adz = aTz - B.az, adist = Math.hypot(adx, adz);
    if (adist > 1e-4) { const step = Math.min(adist, AI_SPD * dt); B.ax += adx / adist * step; B.az += adz / adist * step; }
    B.ax = clamp(B.ax, -3.7, 3.7);
    B.avx = (B.ax - aPrevX) / Math.max(dt, 1e-4);
    B.avz = (B.az - aPrevZ) / Math.max(dt, 1e-4);

    /* 状态机 */
    if (B.phase === 'ready') {
      B.timer += dt;
      shuttle.visible = true;
      if (B.server === 'opp') {
        place(shuttle, B.ax + 0.42, 1.2 + Math.sin(timeNow * 2.4) * 0.03, B.az + 0.45);
        shuttle.rotation.set(0.3, 0, -0.5);
        if (B.lockServe <= 0 && B.timer >= 0.75) oppServeStart();
      } else {
        place(shuttle, B.px + 0.42, 1.2 + Math.sin(timeNow * 2.4) * 0.03, B.pz - 0.45);
        shuttle.rotation.set(-0.3, 0, 0.5);
      }
      shadow.visible = false;
    } else if (B.phase === 'toss') {
      B.tossT += dt;
      const u = clamp(B.tossT / 0.42, 0, 1);
      if (B.server === 'opp') {
        place(shuttle, B.ax + 0.36, lerp(1.25, 2.75, smooth(u)), B.az + 0.4);
        shuttle.rotation.set(lerp(0.3, 1.2, u), 0, -0.4);
        if (u >= 1) {
          B.phase = 'flight';
          // 校队发球更有威胁：六成发向你的反手空档，落点更深、球速更快
          const away = B.px > 0 ? -1 : 1;
          const otx = Math.random() < 0.6 ? away * rand(1.4, 3.1) : rand(-3.1, 3.1);
          const otz = rand(8.0, 9.2);
          spawnFlight({ x0: B.ax + 0.34, y0: 2.55, z0: B.az + 0.4, x1: clamp(otx, -3.3, 3.3), z1: otz, T: rand(1.14, 1.28), H: rand(2.7, 3.3), k: 2.9, from: 'opp', type: 'serve', quality: 'serve' });
          sfx.hit('good');
        }
      } else {
        place(shuttle, B.px + 0.36, lerp(1.25, 2.75, smooth(u)), B.pz - 0.4);
        shuttle.rotation.set(lerp(-0.3, -1.2, u), 0, 0.4);
        if (u >= 1) {
          B.phase = 'flight';
          const tx = rand(-3.1, 3.1), tz = rand(-9.2, -7.6);
          const sf = spawnFlight({ x0: B.px + 0.34, y0: 2.55, z0: B.pz - 0.4, x1: tx, z1: tz, T: rand(1.22, 1.34), H: rand(2.6, 3.2), k: 2.9, from: 'you', type: 'serve', quality: 'serve' });
          planAI(sf, true);
          sfx.hit('good');
        }
      }
    } else if (B.phase === 'flight') {
      let f = B.flight;
      if (!f) nextServe();
      else {
        f.t += dt;
        if (f.from === 'you' && f.ai && f.ai.willReturn && f.t >= f.tHit - 0.06) { doAISwing(); f = B.flight; }
        if (f) {
          // 位置与朝向
          const p = flightPos(f, f.t, tmpV);
          place(shuttle, p.x, p.y, p.z);
          flightPos(f, Math.min(f.T, f.t + 0.03), tmpV2);
          if (Math.abs(tmpV2.x - p.x) + Math.abs(tmpV2.z - p.z) + Math.abs(tmpV2.y - p.y) > 1e-4) {
            shuttle.lookAt(CX + (p.x + (tmpV2.x - p.x)) * SX, p.y + (tmpV2.y - p.y), CZ + (p.z + (tmpV2.z - p.z)) * SZ);
          }
          // 地面阴影
          shadow.visible = true;
          place(shadow, p.x, COURT_Y + 0.012, p.z);
          const gs = clamp(1.15 - p.y * 0.075, 0.35, 1.15);
          shadow.scale.set(gs, gs, 1);
          (shadow.material as THREE.MeshBasicMaterial).opacity = clamp(0.32 - p.y * 0.022, 0.06, 0.32);

          // 落地
          if (f.t >= f.T) {
            const landX = f.x1, landZ = f.z1;
            if (f.from === 'you') pointTo('you', f.type === 'serve' ? '发球得分！' : f.quality === 'perfect' ? '完美落点，对手没碰到球！' : pick(['对手没接住！', '落点很刁！', '校队漏球了']));
            else pointTo('opp', pick(['没接住… 校队 +1', '球落在界内，校队 +1', '差了一点！']));
            landDot.visible = false; shadow.visible = false; shuttle.visible = false;
            B.flight = null; B.aiPlan = null; ringYou.visible = ringOpp.visible = landRing.visible = false;
          }
        }
      }
    } else if (B.phase === 'point') {
      B.timer -= dt;
      if (B.timer <= 0) nextServe();
    } else if (B.phase === 'over') {
      if (!B.resultShown) {
        B.overTimer -= dt;
        if (B.overTimer <= 0) {
          B.resultShown = true;
          elResultTitle.textContent = B.you > B.opp ? '你赢了！' : '校队赢了';
          elResultText.innerHTML = `最终比分 <strong>${B.you} : ${B.opp}</strong><br>最长回合 ${B.maxRally} 拍 · 完美回球 ${B.perfects} 次`;
          elResult.hidden = false;
        }
      }
    }

    /* 待判定挥拍 */
    if (B.pendingSwing) {
      const ps = B.pendingSwing; ps.t -= dt;
      if (ps.t <= 0) {
        B.pendingSwing = null;
        const ff = B.flight;
        if (B.phase === 'flight' && ff && ff.from === 'opp') {
          const dtHit = ff.tHit - ff.t;
          const pr = badReachAt(ff, B.px, B.pz);
          if (!pr.reach) toast('够不着！' + badReachHint(ff, B.px, B.pz, pr), 'warn', 1000);
          else if (dtHit > 0.62) { toast('挥早了！等绿圈亮起再挥拍', 'warn', 1000); B.pSwingT = 9; }
          else if (dtHit >= -0.1) {
            const q: Quality = dtHit <= 0.18 ? 'perfect' : (dtHit <= 0.34 ? 'good' : 'ok');
            doPlayerHit(q, ps.smash && dtHit <= 0.36);
          }
          else toast('晚了一步…', 'warn', 900);
        }
      }
    }

    /* 姿态 */
    const spdP = Math.hypot(B.pvx, B.pvz), spdA = Math.hypot(B.avx, B.avz);
    const movingP = spdP > 0.4, movingA = spdA > 0.4;
    // 起跳扣杀的腾空曲线：按下时起跳，触球前后到最高点，落地缓冲屈膝
    const jumpArc = (swingT: number, kind: BadmintonSwingKind) => {
      if (kind !== 'smash' || swingT >= 1) return 0;
      return Math.pow(Math.sin(clamp(swingT, 0, 1) * Math.PI), 0.8);
    };
    B.pJump = 0.46 * jumpArc(B.pSwingT, B.pSwingKind);
    B.aJump = 0.44 * jumpArc(B.aSwingT, B.aSwingKind);
    place(you.root, B.px, COURT_Y + B.pJump, B.pz);
    const aIdle = (movingA || B.phase === 'flight') ? 0 : Math.sin(timeNow * 2.6) * 0.12;
    place(opp.root, B.ax + aIdle, COURT_Y + B.aJump, B.az);
    B.pPhase += movingP ? dt * 11 * clamp(spdP / P_MOVE_X, 0.4, 1) : 0;
    B.aPhase += movingA ? dt * 11 * clamp(spdA / AI_SPD, 0.4, 1) : 0;
    // 低位球判定：来球为低位/扣杀且快到位时先弓步压低重心（0.62），挥拍时压到最低（1）
    const fl = B.flight;
    const lowIncomingP = B.phase === 'flight' && !!fl && fl.from === 'opp' && (fl.type === 'low' || fl.type === 'smash')
      && fl.tHit - fl.t > -0.3 && fl.tHit - fl.t < 0.95;
    const lowSwingP = B.pSwingLow && B.pSwingT < 1;
    const lowIncomingA = B.phase === 'flight' && !!fl && fl.from === 'you' && (fl.type === 'low' || fl.type === 'smash')
      && fl.tHit - fl.t > -0.3 && fl.tHit - fl.t < 0.95;
    const lowSwingA = B.aSwingLow && B.aSwingT < 1;
    const landC = (t: number) => t > 0.82 && t < 1 ? 0.35 * smooth((t - 0.82) / 0.18) : 0;
    animateBadmintonActor(you, {
      moving: movingP, phase: B.pPhase, amt: clamp(spdP / 4.8, 0, 1) || 0.6,
      tiltX: clamp(-B.pvz * 0.042, -0.2, 0.2), tiltZ: clamp(-B.pvx * 0.045, -0.16, 0.16),
      swingT: B.pSwingT, swing: B.pSwingKind,
      low: lowIncomingP || lowSwingP,
      crouch: Math.max(lowSwingP ? 1 : (lowIncomingP ? 0.62 : 0), landC(B.pSwingT)),
      jump: B.pJump / 0.46,
    }, youPose, dt);
    animateBadmintonActor(opp, {
      moving: movingA, phase: B.aPhase, amt: clamp(spdA / AI_SPD, 0, 1) || 0.6,
      tiltX: clamp(B.avz * 0.042, -0.2, 0.2), tiltZ: clamp(-B.avx * 0.045, -0.16, 0.16),
      swingT: B.aSwingT, swing: B.aSwingKind,
      low: lowIncomingA || lowSwingA,
      crouch: Math.max(lowSwingA ? 1 : (lowIncomingA ? 0.62 : 0), landC(B.aSwingT)),
      jump: B.aJump / 0.44,
    }, oppPose, dt);
    if (B.pSwingT < 1) B.pSwingT = Math.min(1, B.pSwingT + dt / BAD_SWING_DUR);
    if (B.aSwingT < 1) B.aSwingT = Math.min(1, B.aSwingT + dt / BAD_SWING_DUR);

    /* 低位挑球 / 扣杀弧光 */
    if (lowFxT >= 0) {
      lowFxT += dt;
      const k = lowFxT / 0.46;
      if (k >= 1) { lowFxT = -1; lowArc.visible = false; }
      else {
        const sc = 0.85 + k * 2.0;
        lowArc.scale.set(sc, sc, 1);
        lowArc.rotation.z += dt * 2.0;
        (lowArc.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.85;
      }
    }
    if (smashFxT >= 0) {
      smashFxT += dt;
      const k = smashFxT / 0.38;
      if (k >= 1) { smashFxT = -1; smashArc.visible = false; }
      else {
        const sc = 0.9 + k * 2.4;
        smashArc.scale.set(sc, sc, 1);
        smashArc.rotation.z -= dt * 3.0;
        (smashArc.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.9;
      }
    }

    /* 节奏圈 / 落点圈 */
    updateGuides();

    /* HUD */
    B.shake = Math.max(0, B.shake - dt * 2.4);
    B.fovKick = damp(B.fovKick, 0, 6, dt);
    updateTip();
  }

  function updateGuides() {
    ringYou.visible = ringOpp.visible = landRing.visible = landDot.visible = false;
    hideGuides();
    const f = B.flight;
    if (B.phase !== 'flight' || !f) return;
    const color = f.type === 'smash' ? 0xffa454
      : f.type === 'low' ? 0x7fe6ff
      : (f.from === 'opp' ? 0xffe27a : 0x8decce);
    guideInfo.on = true; guideInfo.color = color;
    _gCam.copy(opts.camera.position);
    _gA.set(color); _gB.copy(_gA).lerp(_gWhite, 0.6);

    /* 1) 空中球路引导线：球当前位置 → 接球点（实线 + 方向箭头）；接球点 → 落点（虚线延续） */
    const hitT = clamp(f.tHit, 0, f.T);
    if (f.t < hitT - 0.03) {
      const n = 12;
      for (let i = 0; i < n; i++) flightWorld(f, lerp(f.t, hitT, i / (n - 1)), gPts[i]);
      guideMain.draw(gPts, n, 0.13, 0.07, _gA, _gB, 0.95, _gCam, false, false);
      guideInfo.main = true;
      // 箭头贴在接球点，指向球飞来的方向（随节奏呼吸）
      flightWorld(f, Math.max(f.t, hitT - 0.05), gPts[G_SAMPLES - 1]);
      _gDir.subVectors(gPts[n - 1], gPts[G_SAMPLES - 1]);
      if (_gDir.lengthSq() > 1e-8) {
        _gDir.normalize();
        const pulse = 1 + 0.14 * Math.sin(timeNow * 16);
        guideArrow.visible = true; guideInfo.arrow = true;
        guideArrow.scale.setScalar(pulse);
        guideArrow.position.copy(gPts[n - 1]).addScaledVector(_gDir, -0.15);
        guideArrow.quaternion.setFromUnitVectors(RIBBON_UP, _gDir);
        (guideArrow.material as THREE.MeshBasicMaterial).color.set(color);
      }
      if (f.T - hitT > 0.08) {
        for (let i = 0; i < n; i++) flightWorld(f, lerp(hitT, f.T, i / (n - 1)), gPts[i]);
        guideTail.draw(gPts, n, 0.065, 0.035, _gB, _gB, 0.46, _gCam, false, true);
        guideInfo.tail = true;
      }
    } else if (f.T - f.t > 0.04) {
      // 已过接球点（漏球 / 对手不接）：引导线直接指向落点
      const n = 12;
      for (let i = 0; i < n; i++) flightWorld(f, lerp(f.t, f.T, i / (n - 1)), gPts[i]);
      guideMain.draw(gPts, n, 0.11, 0.06, _gA, _gB, 0.85, _gCam, false, false);
      guideInfo.main = true;
    }

    /* 2) 地面引导线 */
    if (f.from === 'opp') {
      const rr = badReachAt(f, B.px, B.pz);
      guideInfo.reach = rr.reach;
      if (!rr.reach && f.tHit - f.t > -0.06) {
        // 跑位引导线：脚下 → 接球点（琥珀色脉动 + 贴地箭头，越近越亮）
        const y = COURT_Y + 0.04, n = 6;
        const x0 = CX + B.px * SX, z0 = CZ + B.pz * SZ;
        const x1 = CX + f.xHit * SX, z1 = CZ + f.zHit * SZ;
        for (let i = 0; i < n; i++) { const u = i / (n - 1); gPts[i].set(lerp(x0, x1, u), y, lerp(z0, z1, u)); }
        const pulse = 0.5 + 0.28 * Math.sin(timeNow * 9);
        guideGround.draw(gPts, n, 0.05, 0.13, G_AMBER_DIM, G_AMBER, 0.42 + pulse * 0.55, null, true, false);
        guideInfo.ground = true; guideInfo.move = true;
        const wx = x1 - x0, wz = z1 - z0, len = Math.hypot(wx, wz);
        if (len > 0.25) {
          _gDir.set(wx / len, 0, wz / len);
          const sc = 1 + 0.1 * Math.sin(timeNow * 9);
          groundArrow.visible = true; guideInfo.arrow = true;
          groundArrow.scale.setScalar(sc);
          groundArrow.position.set(x1 - _gDir.x * 0.16, y + 0.01, z1 - _gDir.z * 0.16);
          groundArrow.quaternion.setFromUnitVectors(RIBBON_UP, _gDir);
          (groundArrow.material as THREE.MeshBasicMaterial).color.copy(G_AMBER);
        }
      }
    } else if (f.T - f.t > 0.05) {
      // 我方出球的「球路方向」引导线：击球点 → 落点（贴地虚线 + 落点箭头）
      const y = COURT_Y + 0.04, n = 10;
      const x0 = CX + clamp(f.x0, -3.75, 3.75) * SX, z0 = CZ + clamp(f.z0, BAD_AZ_MIN, BAD_PZ_MAX) * SZ;
      const x1 = CX + f.x1 * SX, z1 = CZ + f.z1 * SZ;
      for (let i = 0; i < n; i++) { const u = i / (n - 1); gPts[i].set(lerp(x0, x1, u), y, lerp(z0, z1, u)); }
      guideGround.draw(gPts, n, 0.07, 0.11, _gA, _gB, 0.58, null, true, true);
      guideInfo.ground = true;
      const wx = x1 - x0, wz = z1 - z0, len = Math.hypot(wx, wz);
      if (len > 0.25) {
        _gDir.set(wx / len, 0, wz / len);
        groundArrow.visible = true; guideInfo.arrow = true;
        groundArrow.scale.setScalar(1);
        groundArrow.position.set(x1 - _gDir.x * 0.18, y + 0.01, z1 - _gDir.z * 0.18);
        groundArrow.quaternion.setFromUnitVectors(RIBBON_UP, _gDir);
        (groundArrow.material as THREE.MeshBasicMaterial).color.set(color);
      }
    }

    // 落点提示圈（地面）
    if (f.t > f.T - 0.55) {
      landRing.visible = true;
      place(landRing, f.x1, COURT_Y + 0.02, f.z1);
      (landRing.material as THREE.MeshBasicMaterial).color.set(color);
      const s = 0.34 + 0.06 * Math.sin(timeNow * 14);
      landRing.scale.set(s, s, 1);
      landDot.visible = true;
      place(landDot, f.x1, COURT_Y + 0.016, f.z1);
      (landDot.material as THREE.MeshBasicMaterial).color.set(color);
    }
    // 节奏圈：来球（对手→你）显示薄荷绿圈；你回的球在对手接球点显示黄圈
    if (f.from === 'opp') {
      const dtHit = f.tHit - f.t;
      if (dtHit > -0.18 && dtHit < 0.95) {
        ringYou.visible = true;
        place(ringYou, f.xHit, COURT_Y + 0.03, f.zHit);
        const k = clamp(1 - dtHit / 0.9, 0.18, 1);
        const radius = lerp(0.5, 0.16, k);
        ringYou.scale.set(radius, radius, 1);
        const low = f.type === 'low';
        const smash = f.type === 'smash';
        const perfect = dtHit <= 0.18;
        (ringYou.material as THREE.MeshBasicMaterial).color.set(smash ? 0xffa454 : (low ? 0x7fe6ff : 0x8decce));
        (ringYou.material as THREE.MeshBasicMaterial).opacity = perfect ? 1 : 0.72;
      }
    } else if (f.ai && f.ai.willReturn) {
      const dtHit = f.tHit - f.t;
      if (dtHit > -0.18 && dtHit < 0.95) {
        ringOpp.visible = true;
        place(ringOpp, f.ai.tx, COURT_Y + 0.03, f.ai.tz);
        const k = clamp(1 - dtHit / 0.9, 0.18, 1);
        const radius = lerp(0.5, 0.16, k);
        ringOpp.scale.set(radius, radius, 1);
      }
    }
  }

  let lastTip = '';
  function updateTip() {
    let title = '', sub = '', cls = '';
    const f = B.flight;
    if (B.phase === 'ready') {
      if (B.server === 'you') { title = '轮到你了 · 按 空格 / 点「挥拍」发球'; sub = 'A/D 左右 · W 上前 · S 后退 · 拖动画面环看'; }
      else { title = '对手发球 · 准备接发球'; sub = '看准落点，绿圈收拢时挥拍'; cls = 'warn'; }
    } else if (B.phase === 'toss') {
      title = B.server === 'you' ? '发球 · 抛球…' : '对手正在发球…'; sub = ''; cls = 'good';
    } else if (B.phase === 'flight' && f) {
      if (f.from === 'opp') {
        const dtHit = f.tHit - f.t;
        const rr = badReachAt(f, B.px, B.pz);
        const low = f.type === 'low';
        const smash = f.type === 'smash';
        if (!rr.reach) { title = (smash ? '扣球来了 · ' : low ? '低位球 · ' : '') + '去接球'; sub = '沿金色引导线跑位 · ' + badReachHint(f, B.px, B.pz, rr); cls = 'warn'; }
        else if (dtHit > 0.34) { title = smash ? '扣球来了 · 压拍挡网准备' : low ? '低位球 · 压低拍面准备' : '到位了 · 等绿圈收拢'; sub = smash ? '看准青橙圈挡回' : '绿圈收拢到最小时挥拍'; cls = ''; }
        else if (dtHit > 0.18) { title = smash ? '扣球 · 低拍挡回去' : low ? '低位球 · 可以压拍挥击' : '好球窗口 · 可准备扣杀'; sub = smash ? '再等一拍就是挡网时机' : '再等一拍就是完美'; cls = 'good'; }
        else if (dtHit > -0.12) { title = smash ? '扣球 · 挡网挥拍！' : low ? '低位球 · 压拍绿圈挥击！' : '完美窗口 · 挥拍扣杀！'; sub = '空格 / 扣球 K'; cls = 'perfect'; }
        else { title = '慢了一点…'; sub = ''; cls = 'warn'; }
      } else {
        title = f.type === 'smash' ? '起跳扣杀！' : f.type === 'serve' ? '发球出手！' : (f.quality === 'perfect' ? '完美回球！' : '回球！');
        sub = '沿引导线看球路 · 盯住对手的跑位'; cls = f.type === 'smash' ? 'perfect' : 'good';
      }
    } else if (B.phase === 'point') {
      title = '得分！'; sub = '准备下一球'; cls = 'good';
    } else if (B.phase === 'over') { title = '比赛结束'; sub = ''; }
    const key = title + '|' + sub + '|' + cls;
    if (key === lastTip) return;
    lastTip = key;
    elTipTitle.textContent = title; elTipSub.textContent = sub;
    elTip.className = 'wk-bm-tip' + (cls ? ' ' + cls : '');
  }

  function applyCamera(camera: THREE.PerspectiveCamera) {
    const sh = B.shake;
    const jx = sh > 0 ? rand(-1, 1) * sh * 0.1 : 0, jy = sh > 0 ? rand(-1, 1) * sh * 0.08 : 0;
    // 默认机位：己方底线后上方，注视场地中央前方（随左右/前后跑位平滑跟随）。
    const tx = CX + (B.px * 0.2) * SX;
    const ty = 1.02;
    const tz = CZ + (-2.4 + (B.pz - BAD_PZ) * 0.28) * SZ;
    const bx = CX + (B.px * 0.44) * SX + jx;
    const by = 3.55 + jy;
    const bz = CZ + (13.6 + (B.pz - BAD_PZ) * 0.72) * SZ;
    // 以注视点为球心做环绕：拖动画面可 360° 环看校园，滚轮缩放，俯仰受限不钻进地面。
    const ox = bx - tx, oy = by - ty, oz = bz - tz;
    const horiz = Math.hypot(ox, oz) || 1;
    const rBase = Math.hypot(horiz, oy) || 1;
    const baseElev = Math.atan2(oy, horiz);
    const cy = Math.cos(B.camYaw), sy = Math.sin(B.camYaw);
    const dirX = (ox * cy - oz * sy) / horiz;
    const dirZ = (ox * sy + oz * cy) / horiz;
    const elev = clamp(baseElev + B.camPitch, 0.02, 1.22);
    const r = rBase * B.camZoom;
    camera.position.set(
      tx + dirX * r * Math.cos(elev),
      Math.max(COURT_Y + 0.3, ty + r * Math.sin(elev)),
      tz + dirZ * r * Math.cos(elev),
    );
    camera.lookAt(tx, ty, tz);
    camera.fov = 47 - B.fovKick;
    camera.updateProjectionMatrix();
  }

  /* ---------- 输入 ---------- */
  const isGameKey = (code: string) => ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyJ', 'KeyK', 'ShiftLeft', 'ShiftRight', 'KeyR', 'Enter', 'KeyP', 'KeyM'].includes(code);
  function onKeyDown(e: KeyboardEvent) {
    if (!running) return;
    if (e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.matches('input,textarea,select'))) return;
    const c = e.code;
    if (c === 'Escape') {
      e.preventDefault(); e.stopImmediatePropagation();
      if (!elResult.hidden) { exit(); return; }
      togglePause(true); return;
    }
    if (!isGameKey(c)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) { keys[c] = true; return; }
    keys[c] = true;
    if (c === 'Space' || c === 'KeyJ' || c === 'Enter') swingPress();
    else if (c === 'KeyK' || c === 'ShiftLeft' || c === 'ShiftRight') swingPress(true);
    else if (c === 'KeyR') resetView();
    else if (c === 'KeyP') togglePause();
    else if (c === 'KeyM') toggleMute();
  }
  function onKeyUp(e: KeyboardEvent) {
    if (!running) return;
    if (isGameKey(e.code) || e.code === 'Escape') { keys[e.code] = false; e.stopImmediatePropagation(); }
  }
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; touch.left = touch.right = touch.up = touch.down = false; });

  function holdDir(el: HTMLElement, dir: 'left' | 'right' | 'up' | 'down') {
    const on = (e: Event) => { e.preventDefault(); touch[dir] = true; el.classList.add('on'); sfx.resume(); };
    const off = () => { touch[dir] = false; el.classList.remove('on'); };
    el.addEventListener('pointerdown', on);
    el.addEventListener('pointerup', off);
    el.addEventListener('pointercancel', off);
    el.addEventListener('pointerleave', off);
  }
  host.querySelectorAll<HTMLElement>('[data-dir]').forEach(el => holdDir(el, el.dataset.dir as 'left' | 'right' | 'up' | 'down'));
  elSwing.addEventListener('pointerdown', e => { e.preventDefault(); swingPress(); });

  /* ---------- 视角：拖动画面环看四周 / 滚轮缩放 / 双击或 R 回正 ---------- */
  function resetView() {
    if (B.camYaw === 0 && B.camPitch === 0 && B.camZoom === 1) return;
    B.camYaw = 0; B.camPitch = 0; B.camZoom = 1;
    if (running) toast('视角已回正', 'plain', 700);
  }
  let dragId: number | null = null, lastX = 0, lastY = 0, dragDist = 0, lastTap = 0, lastTapX = 0, lastTapY = 0;
  function onViewPointerDown(e: PointerEvent) {
    if (e.target !== canvas || !running || B.paused || B.phase === 'over' || !elResult.hidden) return;
    e.preventDefault(); e.stopImmediatePropagation();
    dragId = e.pointerId; lastX = e.clientX; lastY = e.clientY; dragDist = 0;
    try { canvas?.setPointerCapture(e.pointerId); } catch { /* 指针捕获失败不影响拖动 */ }
  }
  function onViewPointerMove(e: PointerEvent) {
    if (dragId !== e.pointerId) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    dragDist += Math.abs(dx) + Math.abs(dy);
    B.camYaw += dx * 0.0055;
    B.camPitch = clamp(B.camPitch + dy * 0.0045, -0.34, 1.15);
  }
  function onViewPointerUp(e: PointerEvent) {
    if (dragId !== e.pointerId) return;
    e.preventDefault(); e.stopImmediatePropagation();
    dragId = null;
    try { canvas?.releasePointerCapture(e.pointerId); } catch { /* 忽略 */ }
    if (dragDist < 7) {
      // 轻点不拖：连续两次轻点视为「双击」，回正视角（手机端也可用）。
      const now = performance.now();
      if (now - lastTap < 340 && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 44) { lastTap = 0; resetView(); }
      else { lastTap = now; lastTapX = e.clientX; lastTapY = e.clientY; }
    } else lastTap = 0;
  }
  function onViewPointerCancel(e: PointerEvent) { if (dragId === e.pointerId) { dragId = null; lastTap = 0; } }
  function onViewWheel(e: WheelEvent) {
    if (e.target !== canvas || !running || B.paused || B.phase === 'over' || !elResult.hidden) return;
    e.preventDefault(); e.stopImmediatePropagation();
    B.camZoom = clamp(B.camZoom * (e.deltaY > 0 ? 1.07 : 0.93), 0.6, 1.5);
  }
  window.addEventListener('pointerdown', onViewPointerDown, true);
  window.addEventListener('pointermove', onViewPointerMove, true);
  window.addEventListener('pointerup', onViewPointerUp, true);
  window.addEventListener('pointercancel', onViewPointerCancel, true);
  window.addEventListener('wheel', onViewWheel, { capture: true, passive: false });

  let soundOn = true;
  function toggleMute() {
    soundOn = sfx.toggle();
    if (soundOn) sfx.resume();
    const btn = $bm('mute');
    btn.textContent = '音效 ' + (soundOn ? '开' : '关');
  }

  function togglePause(force?: boolean) {
    if (!running || B.phase === 'over') return;
    B.paused = force === undefined ? !B.paused : force;
    elPause.hidden = !B.paused;
    if (B.paused) { for (const k in keys) keys[k] = false; touch.left = touch.right = touch.up = touch.down = false; }
  }

  function exit() {
    // 交给外层（walk-ui）结束比赛：它会调用 world.stopBadmintonMatch() 停表并恢复相机焦距。
    if (onExit) onExit(); else stop();
  }

  host.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-bm]');
    if (!b) return;
    const a = b.dataset.bm;
    if (a === 'swing') swingPress();
    else if (a === 'smash') swingPress(true);
    else if (a === 'close' || a === 'quit' || a === 'back') exit();
    else if (a === 'restart' || a === 'again') { resetMatch(true); B.phase = 'ready'; toast('新的一局开始', 'plain', 800); }
    else if (a === 'resume') togglePause(false);
    else if (a === 'resetview') resetView();
    else if (a === 'mute') toggleMute();
  });

  /* ---------- 启停 ---------- */
  function start() {
    resetMatch(true);
    running = true;
    for (const k in keys) keys[k] = false;
    touch.left = touch.right = touch.up = touch.down = false;
    you.root.visible = true; opp.root.visible = true;
    npcs.setVisible(true);
    host.hidden = false;
    document.body.classList.add('wk-bm-on', 'wk-game-on');
    updateScoreUI();
    lastTip = '';
    updateTip();
    toast('空格挥拍 · K / Shift 扣球 · 拖动画面环看四周', 'plain', 1800);
  }
  function stop() {
    running = false;
    dragId = null; lastTap = 0; lastX = lastY = dragDist = 0;
    host.hidden = true;
    document.body.classList.remove('wk-bm-on', 'wk-game-on');
    elResult.hidden = true; elPause.hidden = true;
    you.root.visible = false; opp.root.visible = false; shuttle.visible = false; shadow.visible = false;
    ringYou.visible = ringOpp.visible = landRing.visible = landDot.visible = false;
    lowFxT = -1; lowArc.visible = false; smashFxT = -1; smashArc.visible = false;
    hideGuides();
    npcs.setVisible(false);
    for (const k in keys) keys[k] = false;
    touch.left = touch.right = touch.up = touch.down = false;
    window.clearTimeout(toastTimer);
  }
  function dispose() {
    stop();
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('keyup', onKeyUp, true);
    window.removeEventListener('pointerdown', onViewPointerDown, true);
    window.removeEventListener('pointermove', onViewPointerMove, true);
    window.removeEventListener('pointerup', onViewPointerUp, true);
    window.removeEventListener('pointercancel', onViewPointerCancel, true);
    window.removeEventListener('wheel', onViewWheel, true);
    scene.remove(you.root, opp.root, shuttle, shadow, ringYou, ringOpp, landRing, landDot, lowArc, smashArc,
      guideMain.mesh, guideTail.mesh, guideGround.mesh, guideArrow, groundArrow);
    npcs.dispose();
    host.remove();
  }

  /* 调试挂载（仅地址带 ?bmdebug=1 时）：给自动化检查强制喂低位球 / 高球、查看 NPC 状态用 */
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('bmdebug')) {
    (window as unknown as Record<string, unknown>).__czBadminton = {
      state: B,
      youPose, oppPose,
      forceLowIncoming() {
        if (!running) return null;
        B.pendingSwing = null; B.pSwingLow = false; B.pSwingKind = 'normal'; B.pSwingT = 9;
        const f = spawnFlight({
          x0: B.ax, y0: 1.4, z0: B.az,
          x1: clamp(B.px, -3.4, 3.4), z1: clamp(B.pz, 6.4, 8.2),
          T: 1.25, H: 0.62, k: 1.8, from: 'opp', type: 'low', quality: 'good', yHit: 1.1,
        });
        f.ai = null; B.aiPlan = null; B.phase = 'flight';
        // 送到拍面可及的接球点（球在下降段穿到拍高时会提前于落点）
        B.px = clamp(f.xHit, -3.75, 3.75);
        B.pz = clamp(f.zHit, BAD_PZ_MIN, BAD_PZ_MAX);
        return { tHit: f.tHit, T: f.T, type: f.type, xHit: f.xHit, zHit: f.zHit };
      },
      forceHighIncoming() {
        if (!running) return null;
        B.pendingSwing = null; B.pSwingLow = false; B.pSwingKind = 'normal'; B.pSwingT = 9;
        const f = spawnFlight({
          x0: B.ax, y0: 1.9, z0: B.az,
          x1: clamp(B.px, -3.4, 3.4), z1: clamp(B.pz, 6.4, 8.2),
          T: 1.35, H: 3.8, k: 2.9, from: 'opp', type: 'clear', quality: 'good', yHit: 1.55,
        });
        f.ai = null; B.aiPlan = null; B.phase = 'flight';
        B.px = clamp(f.xHit, -3.75, 3.75);
        B.pz = clamp(f.zHit, BAD_PZ_MIN, BAD_PZ_MAX);
        return { tHit: f.tHit, T: f.T, type: f.type, xHit: f.xHit, zHit: f.zHit };
      },
      /** 喂一个落点远离玩家站位的来球（不移动玩家），用于验证地面跑位引导线 */
      forceWideIncoming() {
        if (!running) return null;
        B.pendingSwing = null; B.pSwingLow = false; B.pSwingKind = 'normal'; B.pSwingT = 9;
        const side = B.px > 0 ? -1 : 1;
        const f = spawnFlight({
          x0: B.ax, y0: 1.9, z0: B.az,
          x1: clamp(side * 3.1, -3.4, 3.4), z1: 8.5,
          T: 1.7, H: 3.3, k: 2.6, from: 'opp', type: 'clear', quality: 'good', yHit: 1.5,
        });
        f.ai = null; B.aiPlan = null; B.phase = 'flight';
        return { tHit: f.tHit, T: f.T, type: f.type, xHit: f.xHit, zHit: f.zHit, px: B.px, pz: B.pz };
      },
      forceSmashReturn() {
        if (!running || !B.flight) return null;
        B.pendingSwing = null; B.pSwingLow = false; B.pSwingKind = 'smash'; B.pSwingT = 0.15;
        doPlayerHit('perfect', true);
        const f = B.flight;
        return { type: f?.type, from: f?.from, T: f?.T, H: f?.H, toast: elToast.textContent };
      },
      npcs: () => npcs.debugInfo(),
      /** 引导线状态：on=有引导线；main/tail=空中实线/虚线；ground=贴地线；move=跑位引导；arrow=有箭头；reach=已到位 */
      guides: () => ({ ...guideInfo }),
      /** 用指定站位（不改真实状态）立即重算一次引导线并返回状态，便于验证跑位引导 */
      probeGuides(px?: number, pz?: number) {
        const ox = B.px, oz = B.pz;
        if (typeof px === 'number') B.px = clamp(px, -3.75, 3.75);
        if (typeof pz === 'number') B.pz = clamp(pz, BAD_PZ_MIN, BAD_PZ_MAX);
        updateGuides();
        const out = { ...guideInfo };
        B.px = ox; B.pz = oz;
        return out;
      },
    };
  }

  return {
    start, stop, update, applyCamera,
    get active() { return running; },
    dispose,
  };
}
