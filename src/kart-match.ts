import * as THREE from 'three';
import { createKartModel, type KartModel } from './kart-model';
import {
  createKartGatling, createKartLauncher, createKartRocket, createKartSnowball,
  createKartItemBox, createKartPitSet, disposeGroup, type KartGatling,
} from './kart-weapons';
import { playCampusEffect } from './campus-audio';
import { createKartTrafficLight, type KartLamp } from './kart-traffic-light';
import './kart-match.css';

/* ============================================================================
   3D 卡丁车 · 5 圈环场竞速（直接跑在潮州校园已建成的田径场上）
   ----------------------------------------------------------------------------
   - 场地复用 buildings.ts 的 stadium：中心 (-325, 50)，跑道外半径 52.65、内半径 41.65、
     直道 109.7，跑道面 y=0.10、内场草皮 y≈0.185。不再自建任何环境。
   - 本模块只向场景添加：6 辆卡丁车精模（kart-model.ts，移植自完整版 buildKart）、起终点
     格子线、雪糕筒与碰撞火花 / 尾焰 / 白烟 / 扬尘粒子。
   - 玩家物理移植自完整版 updateDrive：油门 / 刹车倒车 / 转向 / 手刹漂移 / 氮气加速，
     跑道、草皮、路肩分别有不同的抓地与极速；逆时针跑完 5 圈。
   - 5 名 NPC 对手沿椭圆中心线巡线行驶：各自有基础车速、弯道减速、出弯加速、变道避让与
     橡皮筋（领先放慢 / 落后追赶），起跑反应时间不同；与玩家发生真实碰撞（位置分离 +
     速度冲量 + 火花 + 车身闪光 + 镜头震动 + 音效）。
   - 名次：按绕场地中心的累计转角（与判圈同一套角度）实时排名；冲线后按完赛时间排出
     6 车名次表。最佳单圈存 localStorage。
   - 道具与 PIT：赛道上刷新 ? 道具箱，玩家按 E（或点道具槽）使用加特林 / 火箭炮 / 雪球 /
     侧推 / 美式拦截，均来自校园已做好的武器外观与音效；东直道内侧设 PIT 维修道，减速驶入
     PIT 格可清除减速、加满氮气并获得短暂加速。NPC 也会拾取并使用道具（威力 62%）。
   ========================================================================== */

export type KartMatchOptions = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  canvas?: HTMLCanvasElement | null;
  onExit?: () => void;
};

export type KartMatchHandle = {
  start(): void;
  stop(): void;
  update(dt: number): void;
  applyCamera(camera: THREE.PerspectiveCamera): void;
  readonly active: boolean;
  dispose(): void;
};

/* ---------- 田径场几何（与 buildings.ts / stadium-details.ts 保持一致） ---------- */
const CX = -325, CZ = 50;
const TRACK_OUT = 52.65, TRACK_IN = 41.65, TRACK_MID = (TRACK_OUT + TRACK_IN) / 2;
const STRAIGHT = 109.7;
const Y_TRACK = 0.10, Y_FIELD = 0.185, Y_WALK = 0.055, Y_GROUND = 0.03;
const TRACK_LIMIT = TRACK_OUT + 1.5;        // 外圈缓冲（外侧人行道 2 宽，留 0.5 余量）
const TOTAL_LAPS = 5;
const RACER_TOTAL = 6;                      // 玩家 + 5 名 NPC
const ARC = Math.PI * TRACK_MID;
const TRACK_LEN = STRAIGHT * 2 + ARC * 2;   // 中心线一圈周长 ≈ 515.7 m
const BEST_KEY = 'wk_kart_best_lap';
const START_Z = 34;                         // 玩家发车位（东直道 z = CZ + 34）
const START_LINE_S = 36.2;                  // 起终点线在中心线上的位置（发车格最前方）
const KART_RR = 2.25;                       // 两车中心碰撞距离
const PIT_X = CX + TRACK_IN - 2.2;          // 东直道内侧维修道（足球场与跑道之间）
const PIT_Z0 = CZ - 13, PIT_Z1 = CZ + 13;
const PIT_HALF_W = 1.6;
const PIT_Y = Y_FIELD + 0.025;
const ITEM_RESPAWN = 6.5;
const ITEM_SPAWN_S = [62, 132, 204, 276, 348, 420, 482];

/* 5 名 NPC：车号 / 车漆 / 赛车服颜色 / 基础车速 / 过弯系数（越大越稳越快）
   水平刻意拉得很接近（极速差 < 1%、过弯系数差 < 1%），名次主要靠走线、变道与碰撞拉开 */
const NPC_DEFS: Array<{ name: string; number: string; paint: number; suit: number; base: number; corner: number }> = [
  { name: '阿杰', number: '23', paint: 0xe6483c, suit: 0x3a2220, base: 17.00, corner: 0.962 },
  { name: '阿哲', number: '08', paint: 0x3f8cff, suit: 0x1c2636, base: 16.95, corner: 0.960 },
  { name: '小满', number: '11', paint: 0x35c172, suit: 0x1b2e24, base: 16.90, corner: 0.958 },
  { name: '晓彤', number: '66', paint: 0x9b5de5, suit: 0x272036, base: 16.85, corner: 0.956 },
  { name: '老周', number: '05', paint: 0xe8eef5, suit: 0x2c3138, base: 16.80, corner: 0.954 },
];
/* 发车格 [沿中心线位置, 车道偏移]：两排交错 + 一辆居中，玩家从最后一格起步 */
const NPC_GRID: Array<[number, number]> = [
  [START_LINE_S - 3.2, -2.0], [START_LINE_S - 3.2, 2.0],
  [START_LINE_S - 7.2, -2.0], [START_LINE_S - 7.2, 2.0],
  [START_LINE_S - 11.2, 0],
];

type Surface = { y: number; grip: number; power: number; drag: number; name: 'track' | 'grass' | 'kerb' | 'ground' };
type ItemKind = 'gatling' | 'rocket' | 'snowball' | 'shove' | 'tackle';
type ShotTarget = { kind: 'player' } | { kind: 'npc'; index: number } | null;
type Projectile = {
  kind: 'gatling' | 'rocket' | 'snowball';
  mesh: THREE.Object3D; shared: boolean;
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  life: number; target: ShotTarget; power: number; owner: 'player' | number;
};
type RingFx = { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; life: number; max: number; endScale: number };
type ItemBox = { s: number; lane: number; x: number; z: number; y: number; mesh: THREE.Group; alive: boolean; respawn: number };

const ITEM_INFO: Record<ItemKind, { name: string; icon: string; color: string }> = {
  gatling: { name: '加特林', icon: '加', color: '#ffd45c' },
  rocket: { name: '火箭炮', icon: '火', color: '#ff8a52' },
  snowball: { name: '雪球', icon: '雪', color: '#9fe9ff' },
  shove: { name: '侧推', icon: '推', color: '#7ef0c8' },
  tackle: { name: '美式拦截', icon: '拦', color: '#ff8fa3' },
};
const ITEM_POOL: ItemKind[] = ['gatling', 'gatling', 'rocket', 'rocket', 'snowball', 'snowball', 'shove', 'tackle'];
const randomItem = (): ItemKind => ITEM_POOL[Math.floor(Math.random() * ITEM_POOL.length)];
type Phase = 'ready' | 'run' | 'over';

type KartState = {
  x: number; z: number; heading: number; vx: number; vz: number; vf: number; vl: number; steer: number;
  nitro: number; boostT: number; shake: number; driftVis: number; pitch: number; wheelSpin: number; y: number;
  camYaw: number; camPitch: number; camDist: number; camHeading: number;
  phase: Phase; countdown: number; time: number; lapTimes: number[]; lapStart: number; angles: number;
  prevAngle: number; wrongWay: number; paused: boolean; resultShown: boolean; overT: number;
  driftT: number; drifting: boolean; touch: { left: boolean; right: boolean; gas: boolean; brake: boolean; drift: boolean; nitro: boolean };
  flash: number; hitMsgT: number; hits: number;
  slowT: number; slowFactor: number; item: ItemKind | null;
  pitT: number; pitCd: number; tackleT: number; tackleTarget: number | null;
  gatlingT: number; gatlingCd: number; gatlingTarget: number | null; gatlingHits: number;
};

type Npc = {
  model: KartModel; name: string; number: string; paint: number; base: number; corner: number;
  s: number; lane: number; laneTarget: number; laneTimer: number; prevLane: number; laneVel: number;
  speed: number; reaction: number;
  x: number; z: number; px: number; pz: number; vx: number; vz: number; heading: number; driftVis: number;
  knockX: number; knockZ: number; wheelSpin: number;
  prevAngle: number; angles: number;
  finished: boolean; finishTime: number | null;
  flash: number; hitCd: number;
  slowT: number; slowFactor: number; wobble: number;
  item: ItemKind | null; itemT: number; weaponT: number;
  gatling: KartGatling; launcher: THREE.Group;
};

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const mod = (v: number, m: number) => ((v % m) + m) % m;
function wrapAngle(a: number) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
function fmtTime(t: number) { return t.toFixed(2) + 's'; }
function fmtClock(t: number) { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`; }
function hexColor(c: number) { return '#' + c.toString(16).padStart(6, '0'); }

/** 到田径场「椭圆脊柱」的距离：直道段为横向距离，两端为到圆心的距离。 */
function ovalDist(x: number, z: number) {
  const dx = x - CX, dz = z - CZ;
  const dzc = Math.max(0, Math.abs(dz) - STRAIGHT / 2);
  return Math.hypot(dx, dzc);
}

const inPitLane = (x: number, z: number) => Math.abs(x - PIT_X) <= PIT_HALF_W && z >= PIT_Z0 && z <= PIT_Z1;
const inPitBox = (x: number, z: number) => Math.abs(x - PIT_X) <= 1.45 && z >= CZ - 2.5 && z <= CZ + 6.5;

function surfaceAt(x: number, z: number): Surface {
  if (inPitLane(x, z)) return { y: PIT_Y, grip: 8.2, power: 0.82, drag: 0.2, name: 'track' };
  const d = ovalDist(x, z);
  if (d < TRACK_IN) return { y: Y_FIELD, grip: 4.4, power: 0.74, drag: 1.5, name: 'grass' };
  if (d < TRACK_OUT) return { y: Y_TRACK, grip: 8.6, power: 1, drag: 0.15, name: 'track' };
  if (d < TRACK_OUT + 2) return { y: Y_WALK, grip: 5.6, power: 0.84, drag: 1.1, name: 'kerb' };
  return { y: Y_GROUND, grip: 4.2, power: 0.7, drag: 2.2, name: 'ground' };
}

/** 最近赛道中心线点与逆时针切线方向。 */
function nearestTrack(x: number, z: number) {
  const dx = x - CX, dz = z - CZ, half = STRAIGHT / 2;
  const sz = clamp(dz, -half, half);
  let ux = dx, uz = dz - sz;
  const len = Math.hypot(ux, uz);
  if (len < 1e-4) { ux = 1; uz = 0; } else { ux /= len; uz /= len; }
  const px = CX + ux * TRACK_MID, pz = CZ + sz + uz * TRACK_MID;
  const tx = uz, tz = -ux;       // 逆时针切线
  return { px, pz, tx, tz, heading: Math.atan2(-tx, -tz) };
}

/** 沿中心线的位置采样（s 为距东直道南端起点的路程，lane 为横向偏移：正 = 车身右侧 = 外圈）。 */
function trackSample(s: number, lane = 0) {
  const m = mod(s, TRACK_LEN);
  let px: number, pz: number, h: number, arc = false;
  const half = STRAIGHT / 2;
  if (m < STRAIGHT) {
    px = CX + TRACK_MID; pz = CZ + half - m; h = 0;
  } else if (m < STRAIGHT + ARC) {
    const th = (m - STRAIGHT) / TRACK_MID;
    px = CX + Math.cos(th) * TRACK_MID; pz = CZ - half - Math.sin(th) * TRACK_MID; h = th; arc = true;
  } else if (m < STRAIGHT * 2 + ARC) {
    const d = m - STRAIGHT - ARC;
    px = CX - TRACK_MID; pz = CZ - half + d; h = Math.PI;
  } else {
    const th = Math.PI + (m - STRAIGHT * 2 - ARC) / TRACK_MID;
    px = CX + Math.cos(th) * TRACK_MID; pz = CZ + half - Math.sin(th) * TRACK_MID; h = th; arc = true;
  }
  const rx = Math.cos(h), rz = -Math.sin(h);   // 右法向
  return { x: px + rx * lane, z: pz + rz * lane, heading: h, arc };
}

const angleAt = (x: number, z: number) => Math.atan2(z - CZ, x - CX);
const LINE_ANGLE = angleAt(CX + TRACK_MID, CZ + STRAIGHT / 2 - START_LINE_S);
/** 以起终点线为 0 的「圈进度」（单位：圈）。发车格在线后 → 初值为负，过线为 0，每圈 +1。 */
function initialLapProgress(x: number, z: number) {
  return wrapAngle(LINE_ANGLE - angleAt(x, z)) / (Math.PI * 2);
}

/* ---------- 起终点格子线 + 雪糕筒 ---------- */
function makeStartLine() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 32;
  const g = c.getContext('2d');
  if (g) {
    for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) {
      g.fillStyle = (i + j) % 2 ? '#f8f7f1' : '#151a20';
      g.fillRect(i * 16, j * 16, 16, 16);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(TRACK_OUT - TRACK_IN - 0.2, 1.1),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.94, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(CX + TRACK_MID, Y_TRACK + 0.07, CZ + STRAIGHT / 2 - START_LINE_S);
  mesh.renderOrder = 2;
  mesh.name = 'kart-start-line';
  return { mesh, tex };
}

function makeCone() {
  const g = new THREE.Group();
  const orange = new THREE.MeshStandardMaterial({ color: 0xff7a2f, roughness: 0.65 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf6f2e8, roughness: 0.7 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.5), new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.8 }));
  base.position.y = 0.025; g.add(base);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.6, 12), orange);
  cone.position.y = 0.35; cone.castShadow = true; g.add(cone);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.135, 0.13, 12), white);
  band.position.y = 0.35; g.add(band);
  return g;
}

/* ---------- 音效：极简合成 ---------- */
function makeSfx() {
  let ac: AudioContext | null = null;
  let muted = false;
  let noiseBuf: AudioBuffer | null = null;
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
  /** 白噪声短爆（带通滤波 + 指数衰减），用来合成碰撞的「砰 / 咔」质感 */
  function noise(dur: number, freq: number, q: number, gain: number, slideTo?: number) {
    if (muted) return;
    const c = ctx(); if (!c) return;
    try {
      if (c.state === 'suspended') void c.resume();
      if (!noiseBuf) {
        const len = Math.floor(c.sampleRate * 1.6);
        noiseBuf = c.createBuffer(1, len, c.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      const t0 = c.currentTime;
      const src = c.createBufferSource();
      src.buffer = noiseBuf;
      const f = c.createBiquadFilter();
      f.type = 'bandpass'; f.Q.value = q;
      f.frequency.setValueAtTime(Math.max(50, freq), t0);
      if (slideTo) f.frequency.exponentialRampToValueAtTime(Math.max(50, slideTo), t0 + dur);
      const g = c.createGain();
      const atk = Math.min(0.004, dur * 0.3);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain, t0 + atk);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f); f.connect(g); g.connect(c.destination);
      src.start(t0, Math.random() * 0.8); src.stop(t0 + dur + 0.02);
    } catch { /* 忽略音频失败 */ }
  }
  return {
    resume() { const c = ctx(); if (c && c.state === 'suspended') void c.resume(); },
    toggle() { muted = !muted; return !muted; },
    tick() { tone(520, 0.09, 'square', 0.04, 520); },
    go() { tone(880, 0.22, 'square', 0.055, 1320); },
    lap() { tone(760, 0.1, 'triangle', 0.05); tone(1140, 0.14, 'triangle', 0.05); },
    overtake() { tone(880, 0.08, 'triangle', 0.05, 1320); },
    finish() { tone(660, 0.12, 'triangle', 0.055); tone(990, 0.16, 'triangle', 0.055); tone(1320, 0.3, 'triangle', 0.055); },
    boost() { tone(180, 0.32, 'sawtooth', 0.035, 620); },
    bump(v: number) {
      // 真实卡丁车碰撞：低频「咚」（车壳空腔）+ 中频「咔」（玻璃钢/塑料车壳）+ 高频碎响 + 一小段金属余震
      const p = clamp(v, 0, 20);
      const k = clamp(0.035 + p * 0.008, 0.05, 0.14);
      noise(0.1 + p * 0.004, 150, 0.75, k * 1.15, 70);
      noise(0.075 + p * 0.004, 560 + p * 26, 1.1, k, 220);
      noise(0.032, 2500 + p * 40, 1.8, k * 0.42, 1300);
      tone(390 + p * 7, 0.085, 'triangle', clamp(0.011 + p * 0.003, 0.013, 0.045), 200);
    },
  };
}

/* ============================================================================ */
export function createKartMatch(opts: KartMatchOptions): KartMatchHandle {
  const { scene } = opts;
  const canvas = opts.canvas ?? document.querySelector<HTMLCanvasElement>('.scene-host canvas');
  const sfx = makeSfx();
  const model = createKartModel();
  model.root.visible = false;
  scene.add(model.root);

  // 玩家车上的武器挂架（复用校园加特林与火箭炮模型，朝向车头 -Z）
  const playerMount = new THREE.Group();
  playerMount.position.set(0.52, 0.92, -0.05);
  playerMount.rotation.y = Math.PI;
  model.roll.add(playerMount);
  const playerGatling = createKartGatling();
  playerGatling.group.scale.setScalar(0.56);
  playerGatling.group.visible = false;
  playerMount.add(playerGatling.group);
  const playerLauncher = createKartLauncher();
  playerLauncher.scale.setScalar(0.56);
  playerLauncher.visible = false;
  playerMount.add(playerLauncher);
  const playerSnowball = createKartSnowball();
  playerSnowball.visible = false;
  playerMount.add(playerSnowball);

  // 5 名 NPC 对手
  const npcs: Npc[] = NPC_DEFS.map((def) => {
    const m = createKartModel(def.paint, { number: def.number, suit: def.suit, stripe: def.paint });
    m.root.name = `campus-kart-${def.number}`;
    m.root.visible = false;
    scene.add(m.root);
    const mount = new THREE.Group();
    mount.position.set(0.52, 0.92, -0.05); mount.rotation.y = Math.PI;
    m.roll.add(mount);
    const gatling = createKartGatling();
    gatling.group.scale.setScalar(0.5); gatling.group.visible = false; mount.add(gatling.group);
    const launcher = createKartLauncher();
    launcher.scale.setScalar(0.5); launcher.visible = false; mount.add(launcher);
    return {
      model: m, name: def.name, number: def.number, paint: def.paint, base: def.base, corner: def.corner,
      s: 0, lane: 0, laneTarget: 0, laneTimer: 0, prevLane: 0, laneVel: 0,
      speed: 0, reaction: 0, x: 0, z: 0, px: 0, pz: 0, vx: 0, vz: 0, heading: 0, driftVis: 0,
      knockX: 0, knockZ: 0, wheelSpin: 0, prevAngle: 0, angles: 0,
      finished: false, finishTime: null, flash: 0, hitCd: 0,
      slowT: 0, slowFactor: 1, wobble: 0, item: null, itemT: 0, weaponT: 0,
      gatling, launcher,
    };
  });

  const startLine = makeStartLine();
  startLine.mesh.visible = false;
  scene.add(startLine.mesh);

  // 起终点线正上方的红绿灯龙门架（与 3-2-1 倒计时同步）
  const startLight = createKartTrafficLight();
  startLight.group.position.set(CX + TRACK_MID, Y_TRACK, CZ + STRAIGHT / 2 - START_LINE_S);
  startLight.group.visible = false;
  scene.add(startLight.group);

  // PIT 维修区（东直道内侧）
  const pitSet = createKartPitSet(PIT_X, PIT_Z0, PIT_Z1, PIT_HALF_W, PIT_Y);
  pitSet.visible = false;
  scene.add(pitSet);

  // 赛道道具箱
  const itemBoxes: ItemBox[] = ITEM_SPAWN_S.map((s, i) => {
    const lane = (i % 3 === 0 ? 0 : (i % 3 === 1 ? -2.1 : 2.1));
    const p = trackSample(s, lane);
    const mesh = createKartItemBox();
    mesh.position.set(p.x, Y_TRACK + 1.05, p.z);
    mesh.visible = false;
    scene.add(mesh);
    return { s, lane, x: p.x, z: p.z, y: Y_TRACK + 1.05, mesh, alive: true, respawn: 0 };
  });

  // 弹道与冲击波
  const projGroup = new THREE.Group(); projGroup.name = 'kart-projectiles'; scene.add(projGroup);
  const fxGroup = new THREE.Group(); fxGroup.name = 'kart-item-fx'; scene.add(fxGroup);
  const projectiles: Projectile[] = [];
  const rings: RingFx[] = [];
  const ringGeo = new THREE.TorusGeometry(1, .06, 7, 28);
  const roundGeo = new THREE.SphereGeometry(.11, 6, 5);
  roundGeo.scale(1, 1, 2.6);
  const roundMat = new THREE.MeshBasicMaterial({ color: 0xffe28d, transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false });
  const snowGeo = new THREE.IcosahedronGeometry(.17, 1);
  const snowMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#9eddf2', emissiveIntensity: .22, roughness: .86 });
  const zAxis = new THREE.Vector3(0, 0, 1);

  // 雪糕筒：摆在跑道外沿与内沿，撞飞后可撞倒（7.5 秒后复位）
  const coneCoords: Array<[number, number]> = [
    [TRACK_OUT - 1.2, 12], [TRACK_OUT - 1.2, -18], [TRACK_OUT - 1.2, -44],
    [-(TRACK_OUT - 1.2), -10], [-(TRACK_OUT - 1.2), 20], [-(TRACK_OUT - 1.2), 46],
    [TRACK_IN + 1.1, -30], [TRACK_IN + 1.1, 30],
  ];
  type Cone = { x: number; z: number; g: THREE.Group; alive: boolean; respawn: number; falling: boolean; fx: number; fy: number; fz: number; vx: number; vy: number; vz: number; rotX: number; rotZ: number };
  function coneWorld(off: number, z: number): [number, number] {
    // off 为相对椭圆脊柱的横向偏移（正 = 东侧 / 外圈）
    const half = STRAIGHT / 2;
    if (Math.abs(z) <= half) return [CX + off, CZ + z];
    const dz = Math.sign(z) * (Math.abs(z) - half);
    const len = Math.hypot(off, dz) || 1;
    const r = off > 0 ? TRACK_OUT - 1.2 : TRACK_IN + 1.1;
    return [CX + off / len * r, CZ + Math.sign(z) * half + dz / len * r];
  }
  const cones: Cone[] = coneCoords.map(([off, z]) => {
    const [wx, wz] = coneWorld(off, z);
    const g = makeCone();
    const surf = surfaceAt(wx, wz);
    g.position.set(wx, surf.y, wz);
    g.visible = false;
    scene.add(g);
    return { x: wx, z: wz, g, alive: true, respawn: 0, falling: false, fx: wx, fy: surf.y, fz: wz, vx: 0, vy: 0, vz: 0, rotX: 0, rotZ: 0 };
  });

  // 粒子（氮气尾焰 / 漂移白烟 / 草地扬尘 / 碰撞火花 / 道具爆炸与雪屑）：一次 Points 绘制
  const MAX_P = 260;
  const pPos = new Float32Array(MAX_P * 3), pCol = new Float32Array(MAX_P * 3);
  const parts: Array<{ x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; r: number; g: number; b: number }> = [];
  for (let i = 0; i < MAX_P; i++) { pPos[i * 3 + 1] = -999; parts.push({ x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, r: 0, g: 0, b: 0 }); }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const points = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.44, vertexColors: true, transparent: true, opacity: 0.66, depthWrite: false, sizeAttenuation: true }));
  points.frustumCulled = false;
  points.visible = false;
  scene.add(points);
  let pCursor = 0;
  function spawnPart(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, r: number, g: number, b: number) {
    const p = parts[pCursor]; pCursor = (pCursor + 1) % MAX_P;
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.life = life; p.max = life; p.r = r; p.g = g; p.b = b;
  }
  /** 碰撞火花：从接触点向两侧溅射的金色 / 橙色 / 白热碎屑 */
  function spawnSparks(x: number, y: number, z: number, nx: number, nz: number, power: number) {
    const count = Math.round(clamp(10 + power * 1.4, 10, 34));
    const tx = -nz, tz = nx;
    for (let i = 0; i < count; i++) {
      const a = rand(-1.15, 1.15), sp = rand(2.2, 4.2 + power * 0.55);
      const ca = Math.cos(a), sa = Math.sin(a);
      const dx = nx * ca + tx * sa, dz = nz * ca + tz * sa;
      const hot = Math.random();
      spawnPart(
        x + rand(-0.25, 0.25), y + rand(-0.05, 0.3), z + rand(-0.25, 0.25),
        dx * sp + rand(-1, 1), rand(1.4, 4.4), dz * sp + rand(-1, 1),
        rand(0.26, 0.62),
        1, hot < 0.4 ? 0.95 : hot < 0.75 ? 0.66 : 0.4,
        hot < 0.4 ? 0.72 : hot < 0.75 ? 0.2 : 0.1,
      );
    }
  }
  /** 道具命中 / 爆炸 / 雪崩的彩色粒子爆发 */
  function spawnBurst(x: number, y: number, z: number, count: number, palette: Array<[number, number, number]>, speed: number, life: number) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2), el = rand(-0.2, 1.0), sp = rand(speed * 0.35, speed);
      const c = palette[i % palette.length];
      spawnPart(x + rand(-0.2, 0.2), y + rand(-0.1, 0.25), z + rand(-0.2, 0.2),
        Math.cos(a) * sp * Math.cos(el), rand(0.6, 3.2) + Math.sin(el) * sp * 0.5, Math.sin(a) * sp * Math.cos(el),
        rand(life * 0.55, life), c[0], c[1], c[2]);
    }
  }
  function spawnRing(x: number, y: number, z: number, color: number, r0: number, r1: number, life: number) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .85, depthWrite: false, blending: THREE.AdditiveBlending });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(r0);
    fxGroup.add(mesh);
    rings.push({ mesh, mat, life, max: life, endScale: r1 });
  }
  function updateRings(dt: number) {
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.life -= dt;
      const k = clamp(1 - r.life / r.max, 0, 1);
      r.mesh.scale.setScalar(lerp(r.mesh.scale.x, r.endScale, clamp(dt * 7, 0, 1)));
      r.mat.opacity = .85 * (1 - k);
      if (r.life <= 0) { r.mesh.removeFromParent(); r.mat.dispose(); rings.splice(i, 1); }
    }
  }
  function updateParticles(dt: number) {
    for (let i = 0; i < MAX_P; i++) {
      const p = parts[i];
      if (p.life > 0) {
        p.life -= dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy -= 0.8 * dt;
        const k = clamp(p.life / p.max, 0, 1);
        pPos[i * 3] = p.x; pPos[i * 3 + 1] = p.life > 0 ? p.y : -999; pPos[i * 3 + 2] = p.z;
        pCol[i * 3] = p.r * k; pCol[i * 3 + 1] = p.g * k; pCol[i * 3 + 2] = p.b * k;
      } else if (pPos[i * 3 + 1] > -500) {
        pPos[i * 3 + 1] = -999; pCol[i * 3] = 0; pCol[i * 3 + 1] = 0; pCol[i * 3 + 2] = 0;
      }
    }
    pGeo.attributes.position.needsUpdate = true;
    pGeo.attributes.color.needsUpdate = true;
  }

  /* ---------- HUD ---------- */
  const host = document.createElement('div');
  host.className = 'wk-km';
  host.hidden = true;
  host.innerHTML = `
    <div class="wk-km-board">
      <div class="wk-km-stats">
        <span>圈数</span><b data-km="lap">1 / ${TOTAL_LAPS}</b>
        <i></i><span>名次</span><b data-km="rank">${RACER_TOTAL} / ${RACER_TOTAL}</b>
        <i></i><span>用时</span><b data-km="time">0.00</b>
        <i></i><span>最快圈</span><b data-km="best">--</b>
      </div>
      <small>卡丁车 · ${TOTAL_LAPS} 圈环场竞速 · ${RACER_TOTAL} 车同场 · 道具战 + PIT · 潮州卫职院田径场</small>
    </div>
    <div class="wk-km-tip"><strong data-km="tipTitle">准备出发</strong><span data-km="tipSub">W 油门 · A/D 转向 · 空格漂移 · Shift 氮气 · E 用道具 · ? 箱拾取 · 东直道内侧 PIT 维修</span></div>
    <div class="wk-km-host">
      <button type="button" data-km="restart">重新开始</button>
      <button type="button" data-km="mute">音效 开</button>
      <button type="button" data-km="reset">回到赛道</button>
      <button type="button" class="wk-km-primary" data-km="close">返回校园</button>
    </div>
    <div class="wk-km-light" data-km="light" data-light="off" hidden><i></i><i></i><i></i></div>
    <div class="wk-km-clock" data-km="clock" hidden>3</div>
    <div class="wk-km-speed">
      <div><b data-km="speed">0</b><small>km/h</small></div>
      <div class="wk-km-nitro"><span>氮气</span><i><b data-km="nitro"></b></i></div>
    </div>
    <div class="wk-km-pad">
      <button type="button" data-km-dir="left" aria-label="左转">◀<small>A</small></button>
      <button type="button" data-km-dir="right" aria-label="右转">▶<small>D</small></button>
    </div>
    <div class="wk-km-pedals">
      <button type="button" data-km-btn="drift" aria-label="手刹漂移">漂移<small>空格</small></button>
      <button type="button" data-km-btn="brake" aria-label="刹车 / 倒车">刹车<small>S</small></button>
      <button type="button" data-km-btn="gas" class="gas" aria-label="油门">油门<small>W</small></button>
      <button type="button" data-km-btn="nitro" class="nitro" aria-label="氮气加速">氮气<small>Shift</small></button>
    </div>
    <div class="wk-km-item empty" data-km="itemSlot">
      <button type="button" data-km="useItem">
        <b data-km="itemIcon">?</b>
        <span data-km="itemName">道具槽</span>
        <small data-km="itemKey">拾取 ? 箱</small>
      </button>
    </div>
    <div class="wk-km-pit" data-km="pitBar" hidden><span>PIT 维修中</span><i><b data-km="pitFill"></b></i></div>
    <div class="wk-km-toast" data-km="toast"></div>
    <div class="wk-km-result" data-km="result" hidden>
      <div class="wk-km-card">
        <h2 data-km="resultTitle">冲线完成！</h2>
        <p data-km="resultText"></p>
        <div class="wk-km-standings" data-km="standings"></div>
        <div class="wk-km-actions">
          <button type="button" class="wk-km-primary" data-km="again">再来一局</button>
          <button type="button" data-km="back">返回校园</button>
        </div>
      </div>
    </div>
    <div class="wk-km-pause" data-km="pause" hidden>
      <div class="wk-km-card">
        <h2>已暂停</h2>
        <p>回来继续刷圈速 · ${TOTAL_LAPS} 圈 ${RACER_TOTAL} 车竞速 · 拖动画面可环看赛道</p>
        <div class="wk-km-actions">
          <button type="button" class="wk-km-primary" data-km="resume">继续驾驶</button>
          <button type="button" data-km="reset">回到赛道</button>
          <button type="button" data-km="quit">返回校园</button>
        </div>
      </div>
    </div>`;
  document.body.append(host);

  const $km = <T extends HTMLElement>(name: string) => host.querySelector<T>(`[data-km="${name}"]`)!;
  const elLap = $km('lap'), elRank = $km('rank'), elTime = $km('time'), elBest = $km('best');
  const elTipTitle = $km('tipTitle'), elTipSub = $km('tipSub'), elClock = $km('clock');
  const elSpeed = $km('speed'), elNitro = $km('nitro'), elToast = $km('toast');
  const elResult = $km('result'), elPause = $km('pause');
  const elResultTitle = $km('resultTitle'), elResultText = $km('resultText'), elStandings = $km('standings');
  const elItemSlot = $km('itemSlot'), elItemIcon = $km('itemIcon'), elItemName = $km('itemName'), elItemKey = $km('itemKey');
  const elPitBar = $km('pitBar'), elPitFill = $km('pitFill');
  const elLight = $km('light');
  function updateItemHud() {
    if (K.item) {
      const info = ITEM_INFO[K.item];
      elItemIcon.textContent = info.icon;
      elItemName.textContent = info.name;
      elItemKey.textContent = 'E 使用';
      elItemSlot.classList.remove('empty');
      elItemSlot.style.setProperty('--item-color', info.color);
    } else {
      elItemIcon.textContent = '?';
      elItemName.textContent = '道具槽';
      elItemKey.textContent = '拾取 ? 箱';
      elItemSlot.classList.add('empty');
      elItemSlot.style.setProperty('--item-color', '#8fb4cc');
    }
  }
  const elTip = host.querySelector<HTMLElement>('.wk-km-tip')!;
  let toastTimer = 0;
  function toast(text: string, kind: '' | 'bad' | 'warn' | 'plain' = '', ms = 1000) {
    elToast.textContent = text;
    elToast.className = 'wk-km-toast show' + (kind ? ' ' + kind : '');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { elToast.classList.remove('show'); }, ms);
  }
  function setTip(title: string, sub: string, cls = '') {
    if (elTipTitle.textContent !== title) elTipTitle.textContent = title;
    if (elTipSub.textContent !== sub) elTipSub.textContent = sub;
    const next = 'wk-km-tip' + (cls ? ' ' + cls : '');
    if (elTip.className !== next) elTip.className = next;
  }

  /* ---------- 状态 ---------- */
  function freshKart(): KartState {
    const x = CX + TRACK_MID, z = CZ + START_Z;
    return {
      x, z, heading: 0, vx: 0, vz: 0, vf: 0, vl: 0, steer: 0,
      nitro: 100, boostT: 0, shake: 0, driftVis: 0, pitch: 0, wheelSpin: 0, y: Y_TRACK,
      camYaw: 0, camPitch: 0, camDist: 6.6, camHeading: 0,
      phase: 'ready', countdown: 3.1, time: 0, lapTimes: [], lapStart: 0,
      angles: initialLapProgress(x, z), prevAngle: angleAt(x, z),
      wrongWay: 0, paused: false, resultShown: false, overT: 0,
      driftT: 0, drifting: false, touch: { left: false, right: false, gas: false, brake: false, drift: false, nitro: false },
      flash: 0, hitMsgT: 0, hits: 0,
      slowT: 0, slowFactor: 1, item: null,
      pitT: 0, pitCd: 0, tackleT: 0, tackleTarget: null,
      gatlingT: 0, gatlingCd: 0, gatlingTarget: null, gatlingHits: 0,
    };
  }
  let K: KartState = freshKart();
  let running = false;
  let timeNow = 0;
  let npcClock = 0;                 // 与 K.time 同一起点的比赛时钟（玩家冲线后继续走，供 NPC 完赛计时）
  let playerFinish: number | null = null;
  let lastRank = RACER_TOTAL;
  let goLightT = 0;                     // 发车后绿灯保持时间
  let bestRecord: number | null = null;
  try { const raw = localStorage.getItem(BEST_KEY); if (raw) { const v = Number(raw); if (Number.isFinite(v) && v > 0) bestRecord = v; } } catch { /* 忽略 */ }
  const keys: Record<string, boolean> = Object.create(null);
  let lastTick = 4;

  function resetNpcs() {
    npcs.forEach((n, i) => {
      const [s, lane] = NPC_GRID[Math.min(i, NPC_GRID.length - 1)];
      n.s = s; n.lane = lane; n.laneTarget = lane; n.prevLane = lane; n.laneVel = 0;
      n.speed = 0; n.laneTimer = rand(1.4, 3.4); n.reaction = rand(0.08, 0.26);
      n.knockX = 0; n.knockZ = 0; n.wheelSpin = 0; n.flash = 0; n.hitCd = 0; n.driftVis = 0;
      n.finished = false; n.finishTime = null;
      n.slowT = 0; n.slowFactor = 1; n.wobble = 0;
      n.item = null; n.itemT = 0; n.weaponT = 0;
      n.gatling.group.visible = false; n.launcher.visible = false;
      const p = trackSample(n.s, n.lane);
      n.x = p.x; n.z = p.z; n.px = p.x; n.pz = p.z; n.vx = 0; n.vz = 0; n.heading = p.heading;
      n.prevAngle = angleAt(n.x, n.z);
      n.angles = initialLapProgress(n.x, n.z);
      const g = n.model.root;
      g.position.set(n.x, Y_TRACK, n.z);
      g.rotation.y = n.heading;
      n.model.roll.rotation.set(0, 0, 0);
      for (const w of n.model.wheels) { w.spin.rotation.x = 0; w.pivot.rotation.y = 0; }
      for (const m of n.model.paintMats) m.emissiveIntensity = 0;
    });
  }

  function resetKart(full: boolean) {
    const keepPaused = K.paused;
    K = freshKart();
    if (!full) K.paused = keepPaused;
    npcClock = 0; playerFinish = null;
    resetNpcs();
    lastRank = computeRank();
    elResult.hidden = true; elPause.hidden = true;
    elClock.hidden = false; elClock.textContent = '3'; lastTick = 4;
    elLap.textContent = `1 / ${TOTAL_LAPS}`; elRank.textContent = `${RACER_TOTAL} / ${RACER_TOTAL}`;
    elTime.textContent = '0.00'; elBest.textContent = bestRecord ? fmtTime(bestRecord) : '--';
    elSpeed.textContent = '0';
    elNitro.style.width = '100%';
    goLightT = 0;
    startLight.setLamp('off');
    elLight.hidden = true;
    elPitBar.hidden = true;
    playerGatling.group.visible = false; playerLauncher.visible = false; playerSnowball.visible = false;
    updateItemHud();
    for (const k in keys) keys[k] = false;
    for (const k of Object.keys(K.touch) as Array<keyof KartState['touch']>) K.touch[k] = false;
    host.querySelectorAll('.on').forEach((el) => el.classList.remove('on'));
    setTip('准备出发', `W 油门 · A/D 转向 · 空格漂移 · Shift 氮气 · E 用道具 · ? 箱拾取 · PIT 维修`, '');
    applyKartPose(0.016);
  }

  function respawnOnTrack(silent = false) {
    const n = nearestTrack(K.x, K.z);
    K.x = n.px; K.z = n.pz; K.heading = n.heading; K.camHeading = n.heading;
    K.vx = K.vz = K.vf = K.vl = 0; K.steer = 0; K.driftVis = 0;
    K.prevAngle = angleAt(K.x, K.z);
    if (!silent) toast('已回到赛道', 'plain', 800);
  }

  /* ---------- 驾驶物理（移植自完整版 updateDrive） ---------- */
  function updateDrive(dt: number) {
    const frozen = K.phase === 'ready' || K.paused;
    const t = K.touch;
    const gas = !frozen && (keys.KeyW || keys.ArrowUp || t.gas);
    const brk = !frozen && (keys.KeyS || keys.ArrowDown || t.brake);
    const hb = !frozen && (keys.Space || t.drift);
    const left = !frozen && (keys.KeyA || keys.ArrowLeft || t.left);
    const right = !frozen && (keys.KeyD || keys.ArrowRight || t.right);
    const wantBoostKey = !frozen && (keys.ShiftLeft || keys.ShiftRight || t.nitro) && gas;
    const targetSteer = frozen ? 0 : (left ? 1 : 0) - (right ? 1 : 0);
    K.steer = damp(K.steer, targetSteer, 10, dt);

    let h = K.heading;
    const fx = -Math.sin(h), fz = -Math.cos(h);
    const rx = -fz, rz = fx;
    let vf = K.vx * fx + K.vz * fz;
    let vl = K.vx * rx + K.vz * rz;
    const surf = surfaceAt(K.x, K.z);
    const wantBoost = wantBoostKey && K.nitro > 0.5;

    // 氮气：按住消耗，松开缓慢回充；漂移时额外回充
    if (wantBoost) {
      if (K.boostT <= 0) sfx.boost();
      K.boostT += dt;
      K.nitro = Math.max(0, K.nitro - 26 * dt);
    } else {
      K.boostT = 0;
      const driftRefill = hb && Math.abs(vf) > 4 && Math.abs(vl) > 1.4;
      K.nitro = Math.min(100, K.nitro + (driftRefill ? 20 : 6) * dt);
    }
    const boosting = wantBoost && K.nitro > 0;
    const slowMul = K.slowT > 0 ? K.slowFactor : 1;
    const tackleMul = K.tackleT > 0 ? 1.45 : 1;
    const vmax = 19 * surf.power * (boosting ? 1.36 : 1) * slowMul * tackleMul;

    // 纵向
    if (gas) {
      const acc = 13.5 * (boosting ? 1.85 : 1) * (0.45 + 0.55 * surf.power) * slowMul;
      vf += acc * dt * Math.max(0.08, 1 - Math.max(0, vf) / vmax);
    } else if (brk) {
      if (vf > 0.35) vf -= 27 * dt; else vf -= 9 * dt;
    } else {
      const dec = (2.0 + Math.abs(vf) * 0.22) * dt;
      if (Math.abs(vf) <= dec) vf = 0; else vf -= Math.sign(vf) * dec;
    }
    if (!gas && !brk) vf -= Math.sign(vf) * Math.min(Math.abs(vf), surf.drag * clamp(Math.abs(vf) / 5, 0, 1) * dt);
    if (hb) vf -= Math.sign(vf) * Math.min(Math.abs(vf), (4 + Math.abs(vf) * 0.55) * dt);
    vf = clamp(vf, -6.5, vmax);

    // 横向抓地（手刹时抓地骤降 → 漂移）
    const grip = hb ? 2.1 : surf.grip;
    vl *= Math.max(0, 1 - grip * dt);

    // 转向
    if (Math.abs(vf) > 0.2) {
      const sf = clamp(Math.abs(vf) / 16, 0, 1);
      let yawRate = K.steer * (1.5 + 0.95 * sf) * clamp(Math.abs(vf) / 3.2, 0, 1);
      if (vf < 0) yawRate = -yawRate;
      if (hb && Math.abs(vf) > 5) yawRate *= 1.5;
      h += yawRate * dt;
      K.heading = h;
    }
    K.pitch = damp(K.pitch, gas ? -0.035 : (brk && vf > 0.3 ? 0.055 : 0), 6, dt);

    // 合成速度、积分
    const fx2 = -Math.sin(h), fz2 = -Math.cos(h);
    const rx2 = -fz2, rz2 = fx2;
    K.vx = fx2 * vf + rx2 * vl;
    K.vz = fz2 * vf + rz2 * vl;
    K.x += K.vx * dt;
    K.z += K.vz * dt;

    // 外圈护栏：越过外侧人行道后推回并消掉向外的速度
    const dx = K.x - CX, dz = K.z - CZ, half = STRAIGHT / 2;
    const dzc = Math.max(0, Math.abs(dz) - half);
    const d = Math.hypot(dx, dzc);
    if (d > TRACK_LIMIT) {
      let nx: number, nz: number;
      if (d < 1e-5) { nx = 1; nz = 0; } else if (Math.abs(dz) > half) { nx = dx / d; nz = Math.sign(dz) * dzc / d; } else { nx = Math.sign(dx) || 1; nz = 0; }
      const push = d - TRACK_LIMIT;
      K.x -= nx * push; K.z -= nz * push;
      const vn = K.vx * nx + K.vz * nz;
      if (vn > 0) {
        K.vx -= 1.25 * vn * nx; K.vz -= 1.25 * vn * nz;
        if (vn > 2.2) { K.shake = Math.max(K.shake, clamp(vn * 0.05, 0.12, 0.55)); sfx.bump(vn); }
      }
      // 撞墙后把速度分解回车身坐标
      vf = K.vx * fx2 + K.vz * fz2; vl = K.vx * rx2 + K.vz * rz2;
    }
    K.vf = vf; K.vl = vl;

    // 雪糕筒
    const spd = Math.hypot(K.vx, K.vz);
    for (const c of cones) {
      if (c.alive) {
        if (spd > 2.6 && Math.hypot(K.x - c.x, K.z - c.z) < 1.5) {
          c.alive = false; c.respawn = 7.5; c.falling = true;
          const ddx = c.x - K.x, ddz = c.z - K.z, dl = Math.hypot(ddx, ddz) || 1;
          const kick = clamp(spd * 0.55, 3, 11);
          c.fx = c.x; c.fz = c.z; c.fy = c.g.position.y;
          c.vx = ddx / dl * kick + K.vx * 0.45; c.vz = ddz / dl * kick + K.vz * 0.45; c.vy = rand(3.2, 5.4);
          c.rotX = rand(4, 9); c.rotZ = rand(-5, 5);
          K.shake = Math.max(K.shake, 0.12);
          sfx.bump(4);
        }
      } else if (c.respawn > 0) {
        c.respawn -= dt;
        if (c.falling) {
          c.vy -= 16 * dt;
          c.fx += c.vx * dt; c.fz += c.vz * dt; c.fy += c.vy * dt;
          if (c.fy <= 0.08) { c.fy = 0.08; c.falling = false; c.vx = c.vz = c.vy = 0; }
          c.g.position.set(c.fx, c.fy, c.fz);
          c.g.rotation.x += c.rotX * dt; c.g.rotation.z += c.rotZ * dt;
        }
        if (c.respawn <= 0) {
          c.alive = true; c.respawn = 0; c.falling = false;
          const sy = surfaceAt(c.x, c.z).y;
          c.g.position.set(c.x, sy, c.z); c.g.rotation.set(0, 0, 0);
        }
      }
    }

    // 粒子
    if (spd > 0.5) points.visible = true;
    if (boosting && Math.random() < 0.7) {
      const ex = K.x - fx2 * 1.3, ez = K.z - fz2 * 1.3;
      const hot = Math.random() < 0.5;
      spawnPart(ex + rand(-0.18, 0.18), K.y + 0.5 + rand(-0.08, 0.08), ez + rand(-0.18, 0.18), -fx2 * 5 + rand(-0.8, 0.8), rand(0.2, 1.2), -fz2 * 5 + rand(-0.8, 0.8), 0.32, hot ? 0.5 : 0.85, hot ? 0.83 : 0.7, hot ? 1 : 0.28);
    }
    if (hb && Math.abs(vf) > 6 && Math.abs(vl) > 2.2 && Math.random() < 0.55) {
      spawnPart(K.x + rx2 * 0.7 - fx2 * 0.75, K.y + 0.25, K.z + rz2 * 0.7 - fz2 * 0.75, rand(-0.5, 0.5), rand(0.4, 1.1), rand(-0.5, 0.5), 0.55, 0.9, 0.89, 0.85);
    }
    if (surf.name === 'grass' && spd > 4 && Math.random() < 0.3) {
      spawnPart(K.x - fx2 * 0.8 + rand(-0.4, 0.4), K.y + 0.2, K.z - fz2 * 0.8 + rand(-0.4, 0.4), rand(-0.6, 0.6), rand(0.3, 0.9), rand(-0.6, 0.6), 0.45, 0.8, 0.77, 0.68);
    }

    // 漂移状态（用于 HUD 提示与回充）
    const drifting = hb && Math.abs(vf) > 5 && Math.abs(vl) > 1.6;
    if (drifting) { K.driftT += dt; } else { K.driftT = 0; }
    K.drifting = drifting;
  }

  /* ---------- NPC 巡线 AI ---------- */
  function laneBlocked(n: Npc, cand: number) {
    for (const ds of [-5.0, -1.6, 1.8, 5.2, 9.0, 13.5]) {
      const p = trackSample(n.s + ds, cand);
      for (const o of npcs) {
        if (o === n) continue;
        if (Math.hypot(p.x - o.x, p.z - o.z) < 2.35) return true;
      }
      if (K.phase !== 'ready' && Math.hypot(p.x - K.x, p.z - K.z) < 2.6) return true;
    }
    return false;
  }

  function updateNpcs(dt: number) {
    const racing = K.phase === 'run' || K.phase === 'over';
    for (const n of npcs) {
      if (racing) {
        // 变道决策：平时随机换线，尽量避开前方/侧方的车
        n.laneTimer -= dt;
        if (n.laneTimer <= 0) {
          n.laneTimer = rand(1.8, 4.8);
          let pick = n.laneTarget;
          for (let t = 0; t < 5; t++) {
            const cand = rand(-2.9, 2.9);
            if (!laneBlocked(n, cand)) { pick = cand; break; }
          }
          n.laneTarget = pick;
        }
      }
      n.lane = damp(n.lane, n.laneTarget, 1.5, dt);
      if (dt > 1e-4) n.laneVel = damp(n.laneVel, (n.lane - n.prevLane) / dt, 10, dt);
      n.prevLane = n.lane;

      if (racing) {
        const m = mod(n.s, TRACK_LEN);
        const onArc = (m >= STRAIGHT && m < STRAIGHT + ARC) || m >= STRAIGHT * 2 + ARC;
        let target = n.base * (onArc ? n.corner : 1);
        // 橡皮筋：领先玩家太多放慢，落后太多追赶（仍保留各自快慢差异）
        const gapMeters = (K.angles - n.angles) * TRACK_LEN;
        if (gapMeters > 20) target *= 0.94;
        else if (gapMeters < -24) target *= 1.07;
        if (n.slowT > 0) target *= n.slowFactor;
        if (n.finished) target = n.base * 0.55;
        else if (npcClock < n.reaction) target = 0;
        n.speed += clamp(target - n.speed, -10 * dt, 6.2 * dt);
        if (n.speed < 0) n.speed = 0;
        n.s += n.speed * dt;
      }

      // 减速 / 受击抖动 / 道具状态
      if (n.slowT > 0) {
        n.slowT = Math.max(0, n.slowT - dt);
        if (n.slowT <= 0) n.slowFactor = 1;
      }
      n.wobble = Math.max(0, n.wobble - dt * 1.4);
      if (n.weaponT > 0) {
        n.weaponT = Math.max(0, n.weaponT - dt);
        if (n.weaponT <= 0) { n.gatling.group.visible = false; n.launcher.visible = false; }
      }
      if (n.gatling.group.visible) n.gatling.rotor.rotation.z += dt * 26;
      if (racing && n.item) {
        n.itemT -= dt;
        if (n.itemT <= 0) useNpcItem(n, npcs.indexOf(n));
      }

      // 位置：中心线采样 + 车道偏移 + 被撞位移（弹簧回位）
      const p = trackSample(n.s, n.lane);
      n.knockX = damp(n.knockX, 0, 5.5, dt); n.knockZ = damp(n.knockZ, 0, 5.5, dt);
      const nx = p.x + n.knockX, nz = p.z + n.knockZ;
      if (dt > 1e-4) { n.vx = (nx - n.x) / dt; n.vz = (nz - n.z) / dt; }
      n.x = nx; n.z = nz; n.px = p.x; n.pz = p.z;

      const drift = clamp(Math.atan2(n.laneVel, Math.max(n.speed, 4)), -0.42, 0.42);
      n.driftVis = damp(n.driftVis, drift, 8, dt);
      n.heading = p.heading - n.driftVis;

      // 圈进度 & 冲线
      if (racing) {
        const ang = angleAt(n.x, n.z);
        let d = wrapAngle(ang - n.prevAngle);
        if (Math.abs(d) > 1.2) d = 0;
        n.prevAngle = ang;
        n.angles -= d / (Math.PI * 2);
        if (!n.finished && n.angles >= TOTAL_LAPS) {
          n.finished = true; n.finishTime = npcClock;
          if (K.phase === 'run') toast(`${n.name} 冲线！`, 'plain', 900);
        }
      }

      // 车模姿态
      const g = n.model.root;
      g.position.set(n.x, Y_TRACK, n.z);
      g.rotation.y = n.heading;
      n.wheelSpin += (racing ? n.speed : 0) / 0.3 * dt;
      for (const w of n.model.wheels) {
        w.spin.rotation.x = n.wheelSpin;
        if (w.front) w.pivot.rotation.y = clamp(n.laneVel * 0.16, -0.45, 0.45);
      }
      const spdK = n.speed / 17;
      n.model.roll.rotation.z = damp(n.model.roll.rotation.z, clamp(n.laneVel * 0.055 * spdK, -0.14, 0.14), 8, dt)
        + Math.sin(timeNow * 22 + n.s) * n.wobble * 0.11;
      n.model.roll.rotation.x = damp(n.model.roll.rotation.x, -0.022 * spdK, 6, dt);
      if (n.flash > 0) {
        n.flash = Math.max(0, n.flash - dt * 3.4);
        for (const mt of n.model.paintMats) { mt.emissive.setRGB(1, 0.8, 0.42); mt.emissiveIntensity = n.flash * 0.85; }
      }
    }
  }

  /* ---------- 碰撞 ---------- */
  function resolveCollisions(dt: number) {
    for (const n of npcs) {
      if (n.hitCd > 0) n.hitCd -= dt;
      const dx = n.x - K.x, dz = n.z - K.z;
      const d = Math.hypot(dx, dz);
      if (d >= KART_RR) continue;
      const inv = d < 1e-3 ? 0 : 1 / d;
      const nx = d < 1e-3 ? 1 : dx * inv, nz = d < 1e-3 ? 0 : dz * inv;
      const overlap = KART_RR - d;
      // 位置分离：玩家退 58%，NPC 用弹簧位移退 42%
      K.x -= nx * overlap * 0.58; K.z -= nz * overlap * 0.58;
      n.knockX += nx * overlap * 0.42; n.knockZ += nz * overlap * 0.42;
      // 法向速度冲量（等质量、恢复系数 0.46）
      const rvx = n.vx - K.vx, rvz = n.vz - K.vz;
      const vn = rvx * nx + rvz * nz;          // < 0 表示两车正在接近
      if (vn < -0.15) {
        const j = -(1 + 0.46) * vn * 0.5;
        K.vx -= j * nx; K.vz -= j * nz;
        const fx = -Math.sin(n.heading), fz = -Math.cos(n.heading);
        const along = j * (nx * fx + nz * fz);
        n.speed = clamp(n.speed + along * 0.9, 0, n.base * 1.2);
        // 横向让开：玩家在 NPC 的哪一侧就往反方向挪车道
        const lat = nx * Math.cos(n.heading) - nz * Math.sin(n.heading);
        n.laneTarget = clamp(n.laneTarget + clamp(lat * 0.7, -1.1, 1.1), -2.9, 2.9);
        n.knockX += nx * Math.min(0.7, j * 0.035); n.knockZ += nz * Math.min(0.7, j * 0.035);
        const impact = -vn;
        if (impact > 2.2 && n.hitCd <= 0) {
          n.hitCd = 0.28;
          const mx = (K.x + n.x) / 2, mz = (K.z + n.z) / 2;
          spawnSparks(mx - nx * 0.25, K.y + 0.42, mz - nz * 0.25, -nx, -nz, impact);
          K.shake = Math.max(K.shake, clamp(impact * 0.06, 0.16, 0.66));
          K.flash = 1; n.flash = 1; K.hitMsgT = 0.85; K.hits++;
          sfx.bump(impact + 4);
        }
      }
    }
  }

  function resolveNpcPairs(dt: number) {
    for (let i = 0; i < npcs.length; i++) {
      for (let j = i + 1; j < npcs.length; j++) {
        const a = npcs[i], b = npcs[j];
        const dx = b.x - a.x, dz = b.z - a.z;
        if (Math.abs(dx) > 2.4 || Math.abs(dz) > 2.4) continue;
        if (Math.hypot(dx, dz) >= 2.15) continue;
        const back = a.s < b.s ? a : b;          // 后车松油
        const front = back === a ? b : a;
        back.speed *= Math.max(0.9, 1 - 2.4 * dt);
        // 各自往远离对方的方向挪车道
        const push = (a.lane >= b.lane ? 1 : -1) * 2.6 * dt;
        a.laneTarget = clamp(a.laneTarget + push, -2.9, 2.9);
        b.laneTarget = clamp(b.laneTarget - push, -2.9, 2.9);
        if (front.lane === back.lane) front.laneTarget = clamp(front.laneTarget + (Math.random() < 0.5 ? 0.4 : -0.4), -2.9, 2.9);
      }
    }
  }

  /* ---------- 名次 ---------- */
  function computeRank(): number {
    if (K.phase === 'over') {
      const ft = playerFinish ?? K.time;
      let ahead = 0;
      for (const n of npcs) if (n.finished && (n.finishTime ?? 1e9) < ft) ahead++;
      return 1 + ahead;
    }
    let ahead = 0;
    for (const n of npcs) if (n.finished || n.angles > K.angles) ahead++;
    return 1 + ahead;
  }

  function updateLap(dt: number) {
    const ang = angleAt(K.x, K.z);
    let delta = wrapAngle(ang - K.prevAngle);
    // 过中心奇点或瞬移时丢弃跳变
    if (Math.abs(delta) > 1.2) delta = 0;
    K.prevAngle = ang;
    if (K.phase !== 'run') return;
    const before = K.angles;
    K.angles -= delta / (Math.PI * 2);
    // 倒着跑时提示
    if (delta > 0.002) K.wrongWay += dt; else K.wrongWay = Math.max(0, K.wrongWay - dt * 2);
    const done = Math.max(0, Math.floor(before + 1e-9));
    if (K.angles >= done + 1 && !K.paused) completeLap(K.time - K.lapStart);
  }

  function completeLap(lapTime: number) {
    K.lapStart = K.time;
    K.lapTimes.push(lapTime);
    // 先记最快圈（含最后一圈），再判断是否完赛
    const isNew = bestRecord == null || lapTime < bestRecord;
    if (isNew) {
      bestRecord = lapTime;
      try { localStorage.setItem(BEST_KEY, String(lapTime)); } catch { /* 忽略 */ }
    }
    elBest.textContent = bestRecord != null ? fmtTime(bestRecord) : '--';
    sfx.lap();
    if (K.lapTimes.length >= TOTAL_LAPS) { finishRace(); return; }
    if (isNew) toast(`最快单圈！${fmtTime(lapTime)}`, '', 1600);
    else toast(`第 ${K.lapTimes.length + 1} 圈 · 上一圈 ${fmtTime(lapTime)}`, '', 1300);
    elLap.textContent = `${Math.min(K.lapTimes.length + 1, TOTAL_LAPS)} / ${TOTAL_LAPS}`;
  }

  // 自动化测试钩子（仅用于验证，不参与玩法）
  const debug = {
    get state() {
      const rank = computeRank();
      return {
        phase: K.phase, lap: Math.min(K.lapTimes.length + 1, TOTAL_LAPS), rank, totalRacers: RACER_TOTAL,
        angles: K.angles, time: K.time, finish: playerFinish,
        speed: Math.hypot(K.vx, K.vz), kmh: Math.round(Math.hypot(K.vx, K.vz) * 3.6), x: K.x, z: K.z, y: K.y,
        heading: K.heading, nitro: K.nitro, boostT: K.boostT, drifting: K.drifting, paused: K.paused,
        resultShown: K.resultShown, lapTimes: K.lapTimes.slice(), best: bestRecord, over: !elResult.hidden,
        surface: surfaceAt(K.x, K.z).name, ovalDist: ovalDist(K.x, K.z), conesDown: cones.filter((c) => !c.alive).length,
        hits: K.hits, flash: K.flash,
        item: K.item, slowT: +K.slowT.toFixed(2), slowFactor: +K.slowFactor.toFixed(2),
        pitT: +K.pitT.toFixed(2), pitCd: +K.pitCd.toFixed(2), inPitLane: inPitLane(K.x, K.z), inPitBox: inPitBox(K.x, K.z),
        tackleT: +K.tackleT.toFixed(2), gatlingT: +K.gatlingT.toFixed(2),
        projectiles: projectiles.length, boxesAlive: itemBoxes.filter((b) => b.alive).length,
        lamp: currentLamp(), goLightT: +goLightT.toFixed(2),
        npcs: npcs.map((n) => ({
          name: n.name, s: +n.s.toFixed(2), lap: Math.min(TOTAL_LAPS, Math.max(1, Math.floor(n.angles) + 1)),
          angles: +n.angles.toFixed(4), kmh: Math.round(n.speed * 3.6), speed: +n.speed.toFixed(2),
          x: +n.x.toFixed(2), z: +n.z.toFixed(2), lane: +n.lane.toFixed(2), laneTarget: +n.laneTarget.toFixed(2),
          finished: n.finished, finishTime: n.finishTime, flash: n.flash,
          slowT: +n.slowT.toFixed(2), slowFactor: +n.slowFactor.toFixed(2), item: n.item,
        })),
      };
    },
    forceLap(seconds?: number) {
      if (K.phase !== 'run') return false;
      K.angles = Math.max(K.angles, K.lapTimes.length + 1);
      completeLap(seconds ?? Math.max(1, K.time - K.lapStart));
      return true;
    },
    /** 把玩家放到 NPC i 正后方 3m 并给足初速，便于自动化验证碰撞 */
    ramNpc(i: number) {
      if (K.phase !== 'run') return false;
      const n = npcs[clamp(Math.round(i), 0, npcs.length - 1)];
      const fx = -Math.sin(n.heading), fz = -Math.cos(n.heading);
      K.x = n.x - fx * 3.0; K.z = n.z - fz * 3.0;
      K.heading = n.heading; K.camHeading = n.heading;
      K.vx = fx * 19; K.vz = fz * 19; K.vf = 19; K.vl = 0;
      K.prevAngle = angleAt(K.x, K.z);
      return true;
    },
    /** 让 NPC i 立即以指定成绩冲线（验证名次表） */
    finishNpc(i: number, seconds = 10) {
      const n = npcs[clamp(Math.round(i), 0, npcs.length - 1)];
      n.finished = true; n.finishTime = seconds; n.angles = Math.max(n.angles, TOTAL_LAPS);
      return true;
    },
    setRemain(sec: number) { if (K.phase === 'ready') K.countdown = sec; return K.phase; },
    /** 给玩家发一件道具（不传则随机） */
    giveItem(kind?: ItemKind) { K.item = kind ?? randomItem(); updateItemHud(); return K.item; },
    useItem: () => usePlayerItem(),
    /** 把玩家送到 PIT 格内并降速，便于自动化验证维修服务 */
    teleportPit() {
      K.x = PIT_X; K.z = CZ + 2; K.heading = 0; K.camHeading = 0;
      K.vx = 0; K.vz = -3; K.vf = -3; K.vl = 0; K.pitCd = 0;
      K.prevAngle = angleAt(K.x, K.z);
      return { x: K.x, z: K.z, inPitBox: inPitBox(K.x, K.z) };
    },
    /** 直接改写玩家圈进度（验证名次升降，仅测试用） */
    setProgress(v: number) { if (K.phase !== 'run') return false; K.angles = v; return true; },
    respawn: () => respawnOnTrack(true),
  };

  function finishRace() {
    K.phase = 'over'; K.overT = 0.9; K.resultShown = false;
    playerFinish = K.time;
    sfx.finish();
    elClock.hidden = true;
  }

  function applyKartPose(dt: number) {
    const surf = surfaceAt(K.x, K.z);
    K.y = dt > 0 ? damp(K.y, surf.y, 20, dt) : surf.y;
    model.root.position.set(K.x, K.y, K.z);
    K.driftVis = damp(K.driftVis, clamp(K.vl * 0.055, -0.34, 0.34), 7, dt);
    model.root.rotation.y = K.heading + K.driftVis;
    const sf = clamp(Math.abs(K.vf) / 19, 0, 1);
    model.roll.rotation.z = damp(model.roll.rotation.z, clamp(-K.steer * sf * 0.1 - K.vl * 0.012, -0.2, 0.2), 8, dt);
    model.roll.rotation.x = damp(model.roll.rotation.x, clamp(K.pitch, -0.06, 0.08), 8, dt);
    K.wheelSpin += K.vf / 0.3 * dt;
    for (const w of model.wheels) {
      w.spin.rotation.x = K.wheelSpin;
      if (w.front) w.pivot.rotation.y = K.steer * 0.46;
    }
    if (K.flash > 0) {
      K.flash = Math.max(0, K.flash - dt * 3.4);
      for (const mt of model.paintMats) { mt.emissive.setRGB(1, 0.8, 0.42); mt.emissiveIntensity = K.flash * 0.85; }
    }
  }

  function updateHud() {
    elTime.textContent = fmtClock(K.time);
    elSpeed.textContent = String(Math.round(Math.hypot(K.vx, K.vz) * 3.6));
    elNitro.style.width = `${clamp(K.nitro, 0, 100).toFixed(0)}%`;
    const rank = computeRank();
    const lapNow = Math.min(K.lapTimes.length + 1, TOTAL_LAPS);
    elRank.textContent = `${rank} / ${RACER_TOTAL}`;
    if (K.phase === 'run') {
      if (rank < lastRank) { toast(`超车！升至第 ${rank} 名`, '', 1100); sfx.overtake(); }
      else if (rank > lastRank) toast(`被超车！第 ${rank} 名`, 'bad', 1100);
      lastRank = rank;
    } else if (K.phase === 'ready') lastRank = rank;

    if (K.phase === 'ready') {
      const n = Math.max(1, Math.ceil(K.countdown - 0.1));
      if (elClock.textContent !== String(n)) elClock.textContent = String(n);
      setTip(`准备出发 · ${n}`, `${TOTAL_LAPS} 圈 ${RACER_TOTAL} 车竞速 · W 油门 · A/D 转向 · 3 秒后起跑`, 'warn');
    } else if (K.phase === 'run') {
      if (K.pitT > 0) setTip('PIT 维修中…', '正在清除减速并加满氮气', 'good');
      else if (K.wrongWay > 1.1) setTip('逆行！请掉头沿逆时针跑', '看地面：直道在东侧向北出发', 'warn');
      else if (K.slowT > 0) setTip('被道具减速！', `当前动力 ${Math.round(K.slowFactor * 100)}% · ${K.pitCd <= 0 ? '驶入东侧 PIT 维修道可清除' : 'PIT 冷却中'}`, 'warn');
      else if (K.hitMsgT > 0) setTip('砰！撞车了，火花四溅', '擦碰会掉速 · 稳住方向继续追', 'warn');
      else if (inPitLane(K.x, K.z) && K.pitCd <= 0) setTip('PIT 维修道', '减速驶入黄色 PIT 格，清除减速并加满氮气', 'good');
      else if (K.item) setTip(`道具就绪：${ITEM_INFO[K.item].name}`, '按 E 或点击底部道具槽使用', 'good');
      else if (K.drifting) setTip('漂移中 · 氮气回充加快', `第 ${lapNow} / ${TOTAL_LAPS} 圈 · 第 ${rank} 名 · 空格手刹漂移`, 'good');
      else if (K.boostT > 0) setTip('氮气加速！', '松开 Shift 后缓慢回充', 'perfect');
      else setTip(`${TOTAL_LAPS} 圈环场竞速 · 第 ${lapNow} / ${TOTAL_LAPS} 圈`, `第 ${rank} 名 / ${RACER_TOTAL} 车 · E 用道具 · 空格漂移 · Shift 氮气 · 双击回正视角`, '');
    } else if (K.phase === 'over') {
      setTip('冲线完成！', K.resultShown ? `第 ${rank} 名 · 点击「再来一局」再战` : '正在计算名次…', 'good');
    }
  }


  /* ---------- 道具与 PIT ---------- */
  function laneOffsetAt(x: number, z: number) {
    const n = nearestTrack(x, z);
    const h = n.heading;
    return (x - n.px) * Math.cos(h) - (z - n.pz) * Math.sin(h);
  }
  function applySlowNpc(n: Npc, factor: number, duration: number, power: number) {
    const f = clamp(1 - (1 - factor) * power, 0.18, 1);
    n.slowT = Math.max(n.slowT, duration);
    n.slowFactor = Math.min(n.slowFactor, f);
  }
  function applySlowPlayer(factor: number, duration: number, power: number) {
    const f = clamp(1 - (1 - factor) * power, 0.18, 1);
    K.slowT = Math.max(K.slowT, duration);
    K.slowFactor = Math.min(K.slowFactor, f);
    K.hitMsgT = Math.max(K.hitMsgT, 0.7);
  }
  function pushNpcLateral(n: Npc, amount: number, dir: number) {
    const sign = dir || (Math.random() < 0.5 ? -1 : 1);
    n.laneTarget = clamp(n.laneTarget + sign * amount, -3.5, 3.5);
    const rx = Math.cos(n.heading), rz = -Math.sin(n.heading);
    n.knockX += rx * sign * amount * 0.34;
    n.knockZ += rz * sign * amount * 0.34;
  }
  function nearestNpcAhead(maxDist: number, includeBehind = false) {
    let best = -1, bd = maxDist;
    npcs.forEach((n, i) => {
      const d = Math.hypot(n.x - K.x, n.z - K.z);
      if (d < bd && (includeBehind || n.angles >= K.angles - 0.02)) { bd = d; best = i; }
    });
    if (best < 0 && !includeBehind) {
      npcs.forEach((n, i) => { const d = Math.hypot(n.x - K.x, n.z - K.z); if (d < bd) { bd = d; best = i; } });
    }
    return best >= 0 ? best : null;
  }
  function shooterMuzzle(owner: 'player' | number) {
    const isP = owner === 'player';
    const n = isP ? null : npcs[owner];
    const h = isP ? K.heading : n!.heading;
    const y = isP ? K.y : Y_TRACK;
    return { x: (isP ? K.x : n!.x) - Math.sin(h) * 1.4, y: y + 0.85, z: (isP ? K.z : n!.z) - Math.cos(h) * 1.4, heading: h };
  }
  function targetPosition(t: ShotTarget) {
    if (!t) return null;
    if (t.kind === 'player') return { x: K.x, y: K.y + 0.65, z: K.z };
    const n = npcs[t.index]; return n ? { x: n.x, y: Y_TRACK + 0.65, z: n.z } : null;
  }
  function fireProjectile(kind: Projectile['kind'], owner: 'player' | number, target: ShotTarget, power: number) {
    const m = shooterMuzzle(owner);
    const tp = targetPosition(target);
    let dx = tp ? tp.x - m.x : -Math.sin(m.heading) * 20;
    let dz = tp ? tp.z - m.z : -Math.cos(m.heading) * 20;
    if (tp && target && (kind === 'rocket' || kind === 'snowball') && target.kind === 'npc') {
      const lead = kind === 'rocket' ? 0.22 : 0.28;
      dx += npcs[target.index].vx * lead; dz += npcs[target.index].vz * lead;
    }
    const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    const speed = kind === 'gatling' ? 62 : (kind === 'rocket' ? 34 : 25);
    let mesh: THREE.Object3D;
    let shared = false;
    if (kind === 'gatling') { mesh = new THREE.Mesh(roundGeo, roundMat); shared = true; }
    else if (kind === 'snowball') { mesh = new THREE.Mesh(snowGeo, snowMat); shared = true; }
    else { mesh = createKartRocket(); mesh.scale.setScalar(0.62); }
    mesh.position.set(m.x, m.y, m.z);
    if (kind === 'rocket') mesh.quaternion.setFromUnitVectors(zAxis, new THREE.Vector3(dx, 0, dz).normalize());
    projGroup.add(mesh);
    const vy = kind === 'snowball' ? clamp(2.2 + d * 0.06, 2.2, 4.6) : (kind === 'rocket' ? 0.35 : 0);
    projectiles.push({
      kind, mesh, shared, x: m.x, y: m.y, z: m.z,
      vx: dx * speed, vy, vz: dz * speed,
      life: kind === 'gatling' ? 0.75 : (kind === 'rocket' ? 1.7 : 1.5),
      target, power, owner,
    });
  }
  function removeProjectile(i: number) {
    const p = projectiles[i];
    p.mesh.removeFromParent();
    if (!p.shared) disposeGroup(p.mesh);
    projectiles.splice(i, 1);
  }
  function impactProjectile(p: Projectile) {
    const power = p.power;
    if (p.target?.kind === 'npc') {
      const n = npcs[p.target.index];
      if (!n) return;
      if (p.kind === 'gatling') {
        applySlowNpc(n, 0.86, 0.9, power);
        n.wobble = Math.max(n.wobble, 0.35);
        n.flash = Math.max(n.flash, 0.4);
        pushNpcLateral(n, 0.14 * power, Math.random() < 0.5 ? -1 : 1);
        spawnBurst(p.x, p.y, p.z, 5, [[1, 0.9, 0.45], [1, 0.55, 0.2]], 3.5, 0.3);
        if (p.owner === 'player') {
          K.gatlingHits++;
          sfx.bump(3);
          if (K.gatlingHits % 4 === 0) toast(`加特林命中 ${n.name}！`, '', 750);
        }
      } else if (p.kind === 'snowball') {
        applySlowNpc(n, 0.52, 2.4, power);
        n.wobble = 1.15; n.flash = Math.max(n.flash, 0.5);
        spawnBurst(p.x, p.y, p.z, 24, [[1, 1, 1], [0.62, 0.9, 1], [0.9, 0.97, 1]], 5.5, 0.6);
        spawnRing(p.x, Y_TRACK + 0.4, p.z, 0x9fe9ff, 0.4, 2.8, 0.35);
        if (p.owner === 'player') toast(`雪球冻住 ${n.name}！`, '', 950);
      } else if (p.kind === 'rocket') {
        applySlowNpc(n, 0.28, 2.8, power);
        n.speed *= clamp(1 - 0.55 * power, 0.25, 1);
        const ownLane = p.owner === 'player' ? laneOffsetAt(K.x, K.z) : npcs[p.owner]?.lane ?? 0;
        pushNpcLateral(n, 2.4 * power, Math.sign(n.lane - ownLane) || (Math.random() < 0.5 ? -1 : 1));
        n.flash = 1; n.wobble = 1.0;
        spawnBurst(p.x, p.y, p.z, 38, [[1, 0.9, 0.45], [1, 0.4, 0.12], [1, 1, 1], [0.5, 0.5, 0.55]], 9, 0.78);
        spawnRing(p.x, Y_TRACK + 0.35, p.z, 0xff8a3c, 0.5, 5.5, 0.5);
        if (soundOn) playCampusEffect('collapse');
        K.shake = Math.max(K.shake, clamp(0.6 - Math.hypot(K.x - p.x, K.z - p.z) * 0.035, 0.06, 0.6));
        for (const o of npcs) if (o !== n && Math.hypot(o.x - p.x, o.z - p.z) < 6.5) applySlowNpc(o, 0.65, 1.5, power);
        if (p.owner === 'player') toast(`火箭炮轰中 ${n.name}！`, '', 1100);
      }
    } else if (p.target?.kind === 'player') {
      const src = typeof p.owner === 'number' ? npcs[p.owner]?.name ?? '对手' : '对手';
      applySlowPlayer(p.kind === 'rocket' ? 0.35 : (p.kind === 'snowball' ? 0.55 : 0.85), p.kind === 'rocket' ? 2.4 : 1.8, power);
      spawnBurst(p.x, p.y, p.z, p.kind === 'rocket' ? 28 : 14,
        p.kind === 'snowball' ? [[1, 1, 1], [0.62, 0.9, 1]] : [[1, 0.9, 0.45], [1, 0.4, 0.12]], 6, 0.6);
      spawnRing(p.x, K.y + 0.4, p.z, p.kind === 'snowball' ? 0x9fe9ff : 0xff8a3c, 0.4, 3.4, 0.4);
      K.shake = Math.max(K.shake, p.kind === 'rocket' ? 0.5 : 0.22);
      if (p.kind === 'rocket' && soundOn) playCampusEffect('collapse');
      toast(`被 ${src} 的 ${p.kind === 'rocket' ? '火箭炮' : p.kind === 'snowball' ? '雪球' : '加特林'} 击中！`, 'bad', 950);
    } else if (p.kind === 'rocket') {
      spawnBurst(p.x, p.y, p.z, 20, [[1, 0.9, 0.45], [1, 0.4, 0.12]], 6, 0.55);
      spawnRing(p.x, Y_TRACK + 0.3, p.z, 0xff8a3c, 0.4, 3.6, 0.4);
      if (soundOn) playCampusEffect('collapse');
    }
  }
  function updateProjectiles(dt: number) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.life -= dt;
      const tp = targetPosition(p.target);
      if (tp && p.kind !== 'gatling') {
        const dx = tp.x - p.x, dy = tp.y - p.y, dz = tp.z - p.z;
        const d = Math.hypot(dx, dy, dz) || 1;
        const spd = Math.hypot(p.vx, p.vy, p.vz) || 1;
        const k = (p.kind === 'rocket' ? 5.5 : 3.5) * dt;
        p.vx = lerp(p.vx, dx / d * spd, clamp(k, 0, 1));
        p.vy = lerp(p.vy, dy / d * spd, clamp(k, 0, 1));
        p.vz = lerp(p.vz, dz / d * spd, clamp(k, 0, 1));
      }
      if (p.kind === 'snowball') p.vy -= 7.5 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);
      if (p.kind === 'rocket') {
        const dir = new THREE.Vector3(p.vx, p.vy, p.vz).normalize();
        p.mesh.quaternion.setFromUnitVectors(zAxis, dir);
        if (Math.random() < 0.85) spawnPart(p.x + rand(-0.15, 0.15), p.y, p.z + rand(-0.15, 0.15), rand(-0.6, 0.6), rand(0.2, 0.9), rand(-0.6, 0.6), 0.34, 1, 0.65, 0.25);
      } else if (p.kind === 'snowball' && Math.random() < 0.45) {
        spawnPart(p.x, p.y, p.z, rand(-0.4, 0.4), rand(-0.2, 0.4), rand(-0.4, 0.4), 0.3, 0.9, 0.97, 1);
      }
      let hit = false;
      if (p.target?.kind === 'npc') {
        const n = npcs[p.target.index];
        if (n && Math.hypot(n.x - p.x, n.z - p.z) < 1.8) hit = true;
      } else if (p.target?.kind === 'player') {
        if (Math.hypot(K.x - p.x, K.z - p.z) < 1.85) hit = true;
      } else if (p.kind !== 'rocket') {
        for (let j = 0; j < npcs.length; j++) {
          if (Math.hypot(npcs[j].x - p.x, npcs[j].z - p.z) < 1.7) { p.target = { kind: 'npc', index: j }; hit = true; break; }
        }
      }
      if (hit) { impactProjectile(p); removeProjectile(i); }
      else if (p.life <= 0 || p.y < 0.05) {
        if (p.kind === 'rocket') impactProjectile(p);
        removeProjectile(i);
      }
    }
  }
  function doShove(owner: 'player' | number, power: number) {
    const px = owner === 'player' ? K.x : npcs[owner].x;
    const pz = owner === 'player' ? K.z : npcs[owner].z;
    const ownLane = owner === 'player' ? laneOffsetAt(K.x, K.z) : npcs[owner].lane;
    spawnRing(px, Y_TRACK + 0.5, pz, 0x7ef0c8, 0.5, 5.2, 0.45);
    spawnBurst(px, Y_TRACK + 0.55, pz, 22, [[0.5, 0.95, 0.8], [1, 1, 1]], 5.5, 0.45);
    let count = 0;
    for (let i = 0; i < npcs.length; i++) {
      if (owner !== 'player' && i === owner) continue;
      const n = npcs[i];
      if (Math.hypot(n.x - px, n.z - pz) > 7.5) continue;
      const dir = Math.sign(n.lane - ownLane) || (Math.random() < 0.5 ? -1 : 1);
      pushNpcLateral(n, 2.8 * power, dir);
      applySlowNpc(n, 0.72, 1.3, power);
      n.speed *= clamp(1 - 0.25 * power, 0.5, 1);
      n.flash = Math.max(n.flash, 0.45);
      count++;
    }
    if (owner !== 'player' && Math.hypot(K.x - px, K.z - pz) < 7.5) {
      const dir = Math.sign(laneOffsetAt(K.x, K.z) - ownLane) || 1;
      K.vx += Math.cos(K.heading) * dir * 4.5 * power;
      K.vz += -Math.sin(K.heading) * dir * 4.5 * power;
      applySlowPlayer(0.72, 1.2, power);
      toast(`被 ${npcs[owner].name} 侧推顶偏！`, 'bad', 900);
    } else if (owner === 'player') {
      toast(count ? `侧推！把 ${count} 辆对手顶到一边` : '侧推！附近没有对手', count ? '' : 'plain', 950);
      sfx.bump(8);
    }
  }
  function startTackle() {
    const idx = nearestNpcAhead(18, true);
    K.tackleT = 0.72; K.tackleTarget = idx;
    const spd = Math.max(23, Math.hypot(K.vx, K.vz) + 6);
    K.vx = -Math.sin(K.heading) * spd; K.vz = -Math.cos(K.heading) * spd;
    sfx.boost();
    toast(idx != null ? `美式拦截！冲向 ${npcs[idx].name}` : '美式拦截！冲刺加速', '', 900);
  }
  function updateTackle(dt: number) {
    if (K.tackleT <= 0) return;
    K.tackleT = Math.max(0, K.tackleT - dt);
    const idx = K.tackleTarget;
    if (idx != null && npcs[idx]) {
      const n = npcs[idx];
      const d = Math.hypot(n.x - K.x, n.z - K.z);
      if (d < 20) {
        const desired = Math.atan2(-(n.x - K.x), -(n.z - K.z));
        K.heading += wrapAngle(desired - K.heading) * clamp(3.2 * dt, 0, 0.35);
      }
      if (d < 2.9) {
        applySlowNpc(n, 0.22, 2.1, 1);
        n.speed *= 0.28; n.flash = 1; n.wobble = 1.25;
        pushNpcLateral(n, 3.0, Math.sign(n.lane - laneOffsetAt(K.x, K.z)) || (Math.random() < 0.5 ? -1 : 1));
        K.vx *= 0.76; K.vz *= 0.76; K.shake = 0.62;
        const mx = (K.x + n.x) / 2, mz = (K.z + n.z) / 2;
        spawnBurst(mx, K.y + 0.6, mz, 32, [[1, 0.9, 0.45], [1, 0.4, 0.12], [1, 1, 1]], 8, 0.65);
        spawnRing(mx, K.y + 0.4, mz, 0xff8fa3, 0.5, 4.6, 0.45);
        sfx.bump(14);
        toast(`美式拦截！放倒 ${n.name}`, '', 1200);
        K.tackleT = 0;
      }
    }
    if (K.tackleT <= 0) K.tackleTarget = null;
  }
  function usePlayerItem() {
    if (!running || K.paused || K.phase !== 'run' || !K.item) return;
    const it = K.item;
    K.item = null; updateItemHud();
    sfx.resume();
    if (it === 'gatling') {
      K.gatlingT = 1.15; K.gatlingCd = 0; K.gatlingHits = 0;
      K.gatlingTarget = nearestNpcAhead(32);
      if (soundOn) playCampusEffect('gatling');
      toast('加特林开火！', 'plain', 800);
    } else if (it === 'rocket') {
      const t = nearestNpcAhead(38); fireProjectile('rocket', 'player', t == null ? null : { kind: 'npc', index: t }, 1);
      if (soundOn) playCampusEffect('rocket');
      toast('火箭炮发射！', 'plain', 800);
    } else if (it === 'snowball') {
      const t = nearestNpcAhead(30); fireProjectile('snowball', 'player', t == null ? null : { kind: 'npc', index: t }, 1);
      sfx.overtake();
      toast('雪球出手！', 'plain', 800);
    } else if (it === 'shove') doShove('player', 1);
    else if (it === 'tackle') startTackle();
  }
  function useNpcItem(n: Npc, index: number) {
    const it = n.item; if (!it) return;
    n.item = null; n.itemT = 0; n.weaponT = 0.95;
    const power = 0.62;
    const distP = Math.hypot(K.x - n.x, K.z - n.z);
    let target: ShotTarget = null;
    if (K.phase === 'run' && distP < 26 && Math.random() < 0.62) target = { kind: 'player' };
    else {
      let best = -1, bd = 28;
      npcs.forEach((o, j) => { if (j === index) return; const d = Math.hypot(o.x - n.x, o.z - n.z); if (d < bd) { bd = d; best = j; } });
      if (best >= 0) target = { kind: 'npc', index: best };
      else if (K.phase === 'run') target = { kind: 'player' };
    }
    if (it === 'gatling') {
      n.gatling.group.visible = true;
      for (let k = 0; k < 3; k++) fireProjectile('gatling', index, target, power);
      if (soundOn) playCampusEffect('gatling');
    } else if (it === 'rocket') {
      n.launcher.visible = true;
      fireProjectile('rocket', index, target, power);
      if (soundOn) playCampusEffect('rocket');
    } else if (it === 'snowball') fireProjectile('snowball', index, target, power);
    else if (it === 'shove') doShove(index, power);
    else {
      n.speed = Math.min(n.base * 1.3, n.speed + 6);
      doShove(index, 0.75);
      if (target?.kind === 'player') toast(`${n.name} 使出美式拦截！`, 'bad', 800);
    }
  }
  function updatePlayerWeapons(dt: number) {
    playerGatling.group.visible = K.gatlingT > 0 || K.item === 'gatling';
    playerLauncher.visible = K.item === 'rocket';
    playerSnowball.visible = K.item === 'snowball';
    if (playerGatling.group.visible && K.gatlingT > 0) {
      playerGatling.rotor.rotation.z += dt * 28;
      K.gatlingCd -= dt;
      if (K.gatlingCd <= 0) {
        K.gatlingCd = 0.115;
        const t = K.gatlingTarget != null && npcs[K.gatlingTarget] ? K.gatlingTarget : nearestNpcAhead(32);
        if (t != null) K.gatlingTarget = t;
        fireProjectile('gatling', 'player', t == null ? null : { kind: 'npc', index: t }, 1);
        if (soundOn) playCampusEffect('gatling');
        K.shake = Math.max(K.shake, 0.07);
      }
      K.gatlingT -= dt;
      if (K.gatlingT <= 0) { K.gatlingT = 0; K.gatlingTarget = null; }
    }
  }
  function updateItemBoxes(dt: number) {
    for (const b of itemBoxes) {
      if (!b.alive) {
        b.respawn -= dt;
        if (b.respawn <= 0) { b.alive = true; b.mesh.visible = running; }
        continue;
      }
      b.mesh.rotation.y += dt * 1.4;
      b.mesh.position.y = b.y + Math.sin(timeNow * 2.4 + b.s) * 0.14;
      if (K.phase === 'run' && !K.item && Math.hypot(K.x - b.x, K.z - b.z) < 2.15) {
        K.item = randomItem();
        updateItemHud();
        b.alive = false; b.respawn = ITEM_RESPAWN; b.mesh.visible = false;
        toast(`获得道具：${ITEM_INFO[K.item].name} · 按 E 使用`, '', 1150);
        sfx.overtake();
      } else {
        for (const n of npcs) {
          if (!n.item && Math.hypot(n.x - b.x, n.z - b.z) < 1.9) {
            n.item = randomItem(); n.itemT = rand(1.6, 4.2);
            b.alive = false; b.respawn = ITEM_RESPAWN; b.mesh.visible = false;
            break;
          }
        }
      }
    }
  }
  function updatePit(dt: number) {
    if (K.pitCd > 0) K.pitCd = Math.max(0, K.pitCd - dt);
    if (K.phase !== 'run') { K.pitT = 0; elPitBar.hidden = true; return; }
    if (K.pitT > 0) {
      if (!inPitBox(K.x, K.z)) {
        K.pitT = 0; elPitBar.hidden = true;
        toast('驶离 PIT 格，维修中断', 'bad', 700);
        return;
      }
      K.pitT -= dt;
      K.vx *= Math.max(0, 1 - 2.4 * dt); K.vz *= Math.max(0, 1 - 2.4 * dt);
      elPitBar.hidden = false;
      elPitFill.style.width = `${clamp((1 - K.pitT / 1.25) * 100, 0, 100).toFixed(0)}%`;
      if (K.pitT <= 0) {
        K.pitT = 0; K.pitCd = 12;
        K.slowT = 0; K.slowFactor = 1; K.nitro = 100; K.boostT = 1.6;
        elPitBar.hidden = true;
        spawnBurst(K.x, K.y + 0.6, K.z, 28, [[0.55, 0.92, 1], [1, 0.85, 0.4], [1, 1, 1]], 5.5, 0.6);
        spawnRing(K.x, K.y + 0.4, K.z, 0x6de4ff, 0.5, 4.2, 0.5);
        sfx.finish();
        toast('PIT STOP 完成！减速已清除 · 氮气加满', '', 1500);
      }
    } else if (K.pitCd <= 0 && inPitBox(K.x, K.z) && Math.hypot(K.vx, K.vz) < 10.5) {
      K.pitT = 1.25;
      toast('PIT 维修中 · 清除减速并加满氮气', 'plain', 900);
    }
  }

  function currentLamp(): KartLamp {
    if (K.phase === 'ready') {
      const n = Math.max(1, Math.ceil(K.countdown - 0.1));
      return n <= 1 ? 'yellow' : 'red';
    }
    return goLightT > 0 ? 'green' : 'off';
  }
  function updateTrafficLight(dt: number) {
    if (goLightT > 0) goLightT = Math.max(0, goLightT - dt);
    const lamp = currentLamp();
    startLight.setLamp(lamp);
    if (elLight.dataset.light !== lamp) elLight.dataset.light = lamp;
    elLight.hidden = lamp === 'off';
  }

  /* ---------- 每帧 ---------- */
  function update(dtRaw: number) {
    if (!running) return;
    const dt = Math.min(0.05, dtRaw);
    timeNow += dt;
    if (K.paused) return;

    if (K.phase === 'ready') {
      K.countdown -= dt;
      const n = Math.max(1, Math.ceil(K.countdown - 0.1));
      if (K.countdown > 0.1 && n !== lastTick) { lastTick = n; sfx.tick(); }
      if (K.countdown <= 0.1) {
        K.phase = 'run'; K.time = 0; K.lapStart = 0; npcClock = 0;
        goLightT = 2.4;
        elClock.hidden = true;
        sfx.go();
        toast(`出发！${TOTAL_LAPS} 圈 ${RACER_TOTAL} 车竞速 · 逆时针跑`, 'plain', 1600);
      }
    }

    if (K.phase === 'run') K.time += dt;
    if (K.phase !== 'ready') npcClock += dt;
    updateDrive(dt);
    if (K.phase === 'run' || K.phase === 'over') {
      updateNpcs(dt);
      resolveCollisions(dt);
      resolveNpcPairs(dt);
    }
    if (K.phase !== 'ready') updateLap(dt);
    if (K.slowT > 0) {
      K.slowT = Math.max(0, K.slowT - dt);
      if (K.slowT <= 0) K.slowFactor = 1;
    }
    updateTackle(dt);
    updatePlayerWeapons(dt);
    updateItemBoxes(dt);
    updatePit(dt);
    updateProjectiles(dt);
    updateRings(dt);
    updateParticles(dt);
    applyKartPose(dt);

    if (K.hitMsgT > 0) K.hitMsgT = Math.max(0, K.hitMsgT - dt);

    // 镜头平滑 + 松开拖动后自动回正
    const targetH = K.heading;
    K.camHeading += wrapAngle(targetH - K.camHeading) * (1 - Math.exp(-6.5 * dt));
    if (dragId === null && Math.abs(K.vf) > 1) {
      K.camYaw = damp(K.camYaw, 0, 1.6, dt);
      K.camPitch = damp(K.camPitch, 0, 1.6, dt);
    }
    K.shake = Math.max(0, K.shake - dt * 2.4);

    if (K.phase === 'over' && !K.resultShown) {
      K.overT -= dt;
      if (K.overT <= 0) {
        K.resultShown = true;
        showResult();
      }
    }
    updateHud();
    updateTrafficLight(dt);
  }

  function showResult() {
    const total = K.lapTimes.reduce((a, b) => a + b, 0);
    const bestLap = Math.min(...K.lapTimes);
    const isNew = bestRecord != null && Math.abs(bestLap - bestRecord) < 1e-6;
    const rank = computeRank();
    elResultTitle.textContent = rank === 1 ? '冠军！冲线第一！' : rank === 2 ? '亚军 · 第 2 名' : rank === 3 ? '季军 · 第 3 名' : `第 ${rank} 名 · 完赛`;
    elResultText.innerHTML = `总用时 <strong>${fmtClock(total)}</strong> · 最快单圈 <strong>${fmtTime(bestLap)}</strong>${isNew ? ' · 新纪录！' : (bestRecord ? ` · 历史最佳 ${fmtTime(bestRecord)}` : '')}<br>单圈：${K.lapTimes.map((t) => fmtTime(t)).join(' / ')}`;
    type Row = { fin: boolean; time: number; name: string; num: string; color: number; you: boolean; note: string };
    const rows: Row[] = [{ fin: true, time: playerFinish ?? total, name: '你', num: '07', color: 0xffc93c, you: true, note: '' }];
    for (const n of npcs) {
      if (n.finished && n.finishTime != null) rows.push({ fin: true, time: n.finishTime, name: n.name, num: n.number, color: n.paint, you: false, note: '' });
      else rows.push({ fin: false, time: 1e9, name: n.name, num: n.number, color: n.paint, you: false, note: `第 ${clamp(Math.floor(n.angles) + 1, 1, TOTAL_LAPS)} 圈` });
    }
    rows.sort((a, b) => (a.fin === b.fin ? a.time - b.time : (a.fin ? -1 : 1)));
    const winTime = rows[0].time;
    elStandings.innerHTML = rows.map((r, i) => {
      const t = r.fin
        ? `${fmtClock(r.time)}${i === 0 ? '' : ` <small>+${(r.time - winTime).toFixed(2)}s</small>`}`
        : `<small>${r.note}</small>`;
      return `<div class="wk-km-row${r.you ? ' me' : ''}"><b>${i + 1}</b><i style="background:${hexColor(r.color)}"></i><span>${r.name}<small>#${r.num}</small></span><em>${t}</em></div>`;
    }).join('');
    elResult.hidden = false;
  }

  function applyCamera(camera: THREE.PerspectiveCamera) {
    const sh = K.shake;
    const jx = sh > 0 ? rand(-1, 1) * sh * 0.22 : 0, jy = sh > 0 ? rand(-1, 1) * sh * 0.18 : 0;
    const yaw = K.camHeading + K.camYaw;
    const dist = 3.2 + K.camDist * 0.78;
    const elev = clamp(0.3 + K.camPitch, 0.05, 1.15);
    const horiz = dist * Math.cos(elev);
    camera.position.set(
      K.x + Math.sin(yaw) * horiz + jx,
      Math.max(K.y + 0.5, K.y + 1.05 + dist * Math.sin(elev) + jy),
      K.z + Math.cos(yaw) * horiz,
    );
    const lookAhead = 3.6 + clamp(Math.abs(K.vf) * 0.14, 0, 3);
    camera.lookAt(
      K.x - Math.sin(K.camHeading) * lookAhead,
      K.y + 1.05,
      K.z - Math.cos(K.camHeading) * lookAhead,
    );
    const spdRatio = clamp(Math.abs(K.vf) / 19, 0, 1);
    camera.fov = 58 + spdRatio * 6 + (K.boostT > 0 ? 5 : 0);
    camera.updateProjectionMatrix();
  }

  /* ---------- 输入 ---------- */
  const isGameKey = (code: string) => ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyR', 'KeyP', 'KeyM', 'KeyE', 'KeyF', 'Enter', 'KeyJ'].includes(code);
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
    sfx.resume();
    if (c === 'KeyP') togglePause();
    else if (c === 'KeyM') toggleMute();
    else if (c === 'KeyE' || c === 'KeyF') usePlayerItem();
    else if (c === 'KeyR' || c === 'KeyJ') { if (K.phase !== 'over') respawnOnTrack(); }
  }
  function onKeyUp(e: KeyboardEvent) {
    if (!running) return;
    if (isGameKey(e.code) || e.code === 'Escape') { keys[e.code] = false; e.stopImmediatePropagation(); }
  }
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);

  // 触屏 / 鼠标按钮
  function holdButton(el: HTMLElement, on: () => void, off: () => void) {
    let active = false;
    const start = (e: Event) => { e.preventDefault(); active = true; el.classList.add('on'); sfx.resume(); on(); };
    const end = () => { if (!active) return; active = false; el.classList.remove('on'); off(); };
    el.addEventListener('pointerdown', start);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', end);
  }
  host.querySelectorAll<HTMLElement>('[data-km-dir]').forEach((el) => {
    const dir = el.dataset.kmDir === 'left' ? 'left' : 'right';
    holdButton(el, () => { K.touch[dir] = true; }, () => { K.touch[dir] = false; });
  });
  host.querySelectorAll<HTMLElement>('[data-km-btn]').forEach((el) => {
    const btn = el.dataset.kmBtn as 'gas' | 'brake' | 'drift' | 'nitro';
    holdButton(el, () => { K.touch[btn] = true; }, () => { K.touch[btn] = false; });
  });

  /* ---------- 视角：拖动画面环看四周 / 滚轮缩放 / 双击回正 ---------- */
  function resetView() {
    K.camYaw = 0; K.camPitch = 0; K.camDist = 6.6;
    if (running) toast('视角已回正', 'plain', 700);
  }
  let dragId: number | null = null, lastX = 0, lastY = 0, dragDist = 0, lastTap = 0, lastTapX = 0, lastTapY = 0;
  function onViewPointerDown(e: PointerEvent) {
    if (e.target !== canvas || !running || K.paused || !elResult.hidden) return;
    e.preventDefault(); e.stopImmediatePropagation();
    dragId = e.pointerId; lastX = e.clientX; lastY = e.clientY; dragDist = 0;
    try { canvas?.setPointerCapture(e.pointerId); } catch { /* 忽略 */ }
  }
  function onViewPointerMove(e: PointerEvent) {
    if (dragId !== e.pointerId) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    dragDist += Math.abs(dx) + Math.abs(dy);
    K.camYaw += dx * 0.0055;
    K.camPitch = clamp(K.camPitch + dy * 0.0042, -0.28, 1.05);
  }
  function onViewPointerUp(e: PointerEvent) {
    if (dragId !== e.pointerId) return;
    e.preventDefault(); e.stopImmediatePropagation();
    dragId = null;
    try { canvas?.releasePointerCapture(e.pointerId); } catch { /* 忽略 */ }
    if (dragDist < 7) {
      const now = performance.now();
      if (now - lastTap < 340 && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 44) { lastTap = 0; resetView(); }
      else { lastTap = now; lastTapX = e.clientX; lastTapY = e.clientY; }
    } else lastTap = 0;
  }
  function onViewPointerCancel(e: PointerEvent) { if (dragId === e.pointerId) { dragId = null; lastTap = 0; } }
  function onViewWheel(e: WheelEvent) {
    if (e.target !== canvas || !running || K.paused || !elResult.hidden) return;
    e.preventDefault(); e.stopImmediatePropagation();
    K.camDist = clamp(K.camDist * (e.deltaY > 0 ? 1.07 : 0.93), 3.4, 10);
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
    $km('mute').textContent = '音效 ' + (soundOn ? '开' : '关');
  }
  function togglePause(force?: boolean) {
    if (!running || K.phase === 'over') return;
    const next = force === undefined ? !K.paused : force;
    if (next === K.paused) return;
    K.paused = next;
    elPause.hidden = !K.paused;
    if (K.paused) {
      for (const k in keys) keys[k] = false;
      for (const k of Object.keys(K.touch) as Array<keyof KartState['touch']>) K.touch[k] = false;
      host.querySelectorAll('.on').forEach((el) => el.classList.remove('on'));
    }
  }
  function exit() {
    if (opts.onExit) opts.onExit(); else stop();
  }

  host.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-km]');
    if (!b) return;
    const a = b.dataset.km;
    if (a === 'close' || a === 'quit' || a === 'back') exit();
    else if (a === 'restart' || a === 'again') { resetKart(true); K.phase = 'ready'; K.countdown = 3.1; toast('新的一局开始', 'plain', 800); }
    else if (a === 'resume') togglePause(false);
    else if (a === 'reset') { togglePause(false); respawnOnTrack(); }
    else if (a === 'mute') toggleMute();
    else if (a === 'useItem') usePlayerItem();
  });

  /* ---------- 启停 ---------- */
  function start() {
    running = true;
    resetKart(true);
    model.root.visible = true;
    for (const n of npcs) n.model.root.visible = true;
    startLine.mesh.visible = true;
    startLight.group.visible = true;
    pitSet.visible = true;
    for (const b of itemBoxes) { b.alive = true; b.respawn = 0; b.mesh.visible = true; }
    points.visible = false;
    for (const c of cones) {
      c.alive = true; c.respawn = 0; c.falling = false;
      const sy = surfaceAt(c.x, c.z).y;
      c.g.position.set(c.x, sy, c.z); c.g.rotation.set(0, 0, 0); c.g.visible = true;
    }
    host.hidden = false;
    document.body.classList.add('wk-game-on');
    (window as unknown as Record<string, unknown>).__wkKartDebug = debug;
    toast('拖动画面环看赛道 · 双击回正视角 · R 回到赛道', 'plain', 2000);
  }
  function stop() {
    running = false;
    dragId = null; lastTap = 0; lastX = lastY = dragDist = 0;
    host.hidden = true;
    document.body.classList.remove('wk-game-on');
    delete (window as unknown as Record<string, unknown>).__wkKartDebug;
    elResult.hidden = true; elPause.hidden = true;
    model.root.visible = false;
    for (const n of npcs) n.model.root.visible = false;
    startLine.mesh.visible = false;
    startLight.group.visible = false;
    startLight.setLamp('off');
    elLight.hidden = true;
    pitSet.visible = false;
    for (const b of itemBoxes) b.mesh.visible = false;
    for (let i = projectiles.length - 1; i >= 0; i--) removeProjectile(i);
    for (const r of rings) { r.mesh.removeFromParent(); r.mat.dispose(); }
    rings.length = 0;
    elPitBar.hidden = true;
    points.visible = false;
    for (const c of cones) c.g.visible = false;
    for (const k in keys) keys[k] = false;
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
    model.dispose();
    for (const n of npcs) n.model.dispose();
    startLine.mesh.removeFromParent();
    startLine.mesh.geometry.dispose();
    (startLine.mesh.material as THREE.Material).dispose();
    startLine.tex.dispose();
    startLight.dispose();
    for (const c of cones) {
      c.g.removeFromParent();
      c.g.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
    }
    points.removeFromParent(); pGeo.dispose(); (points.material as THREE.Material).dispose();
    disposeGroup(pitSet);
    for (const b of itemBoxes) disposeGroup(b.mesh);
    projGroup.removeFromParent();
    fxGroup.removeFromParent();
    ringGeo.dispose(); roundGeo.dispose(); roundMat.dispose(); snowGeo.dispose(); snowMat.dispose();
    host.remove();
  }

  resetNpcs();
  return {
    start, stop, update, applyCamera,
    get active() { return running; },
    dispose,
  };
}
