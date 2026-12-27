/**
 * 体育馆 · 室内综合馆（可步入的篮球 / 羽毛球多功能场馆）。
 *
 * 依据用户提供的三张现场照片建模（同一场馆的白天 / 傍晚两场活动）：
 * - 地面：青绿色专业运动地胶，场心一片 28×15m 篮球场（黄色边线 / 中线 / 三分弧，
 *   玫红色三秒区、罚球圈与中圈），四周压着 8 片白色线羽毛球场（4 列 × 2 排）；
 * - 看台：两面长墙与西端墙是上下两层红色连排座椅看台（下层 6 排、上层 7 排），
 *   层间白色栏板挂红底白字横幅，上层前沿玻璃栏板 + 不锈钢扶手，下层顶排黑色烤漆护栏；
 * - 东端墙：通高白墙 + 4 樘深灰双开门，墙前悬吊 8 面彩色竖幅（向上向善 / 从严从实 /
 *   明德精业 / 守正创新 / 严慈互济 / 教学相长 / 理实结合 / 学以致用）；
 * - 墙面：白色涂料 + 白色壁柱与窗台线脚，窗带分上下两排（上排高窗、下排矮窗）；
 * - 屋顶：深色钢结构正放四角锥网架 + 压型钢板屋面，网架下吊装 15 排 LED 灯带与通风管；
 * - 器材：两片便携式液压篮球架（蓝色软包底座、白色悬臂、透明篮板、橙色篮圈、24 秒计时器）、
 *   8 副羽毛球网（黄色网柱 + 蓝色配重底座）、一张乒乓球台、东侧两条旱地冰壶道；
 * - 入口：建筑本地 −Z 一侧（面向足球场与漫游到达点）留出 11.8m 宽门洞，由本模块装
 *   钢框、玻璃侧窗、上亮、敞开的推拉门扇、地垫与两侧绿植。一层楼面 GYM_FLOOR_Y = 0.7，
 *   与外壳正门三级台阶（0.45 / 0.575 / 0.7）的顶级齐平；一层室内长向只到 z=±25.86
 *   （外壳一层外墙内皮），檐口以上才是四面通长的外墙内衬。地面高度由 gymInteriorHeight()
 *   / gymApronHeight() 提供给漫游系统：走上台阶、看台时按踏步连续抬升。
 * - 采光：不向场景添加点光源。selfLit() 把实例色按比例叠到自发光项，馆内常亮；setNight()
 *   只压暗窗带并略增玻璃不透明度，避免全校园标准材质为 6 盏点光源多跑逐像素循环。
 *
 * 坐标：全部用「建筑本地坐标」（与世界坐标差 GYM_CENTER = (−350, 235)），与 entrance-buildings.ts
 * 的 addGym 同源；地面 / 横幅 / 窗扇均为 Canvas 贴图，无外部资源；无 document 环境
 * （单元测试）下仍可安全创建。
 */
import * as THREE from 'three';
import type { CameraPose } from './types';
import { SECURITY_NOTICES, drawAutoDoorSign, drawCourierStationSign, drawSecurityNotice } from './security-notice';

/** 一层地胶场地面：与外壳正门三级台阶的顶级踏步（0.7）齐平。 */
export const GYM_FLOOR_Y = 0.7;
export const GYM_CENTER = { x: -350, z: 235 } as const;

/** 室内净空与看台布局（建筑本地坐标，单位与模型一致）。 */
export const GYM_HALL = {
  minX: -45.4, maxX: 39.4, minZ: -28.4, maxZ: 28.4,
  /** 一层内收后的长墙内表面（z = ±25.9）。 */
  groundMinZ: -25.9, groundMaxZ: 25.9,
  centreX: -3,
  /** 正门门洞（建筑本地 −Z 一侧的一层外墙）。 */
  portal: { minX: -8.4, maxX: 3.4, doorMinX: -5.9, doorMaxX: 0.9, top: 4.2 },
  /** 看台分界：长墙看台前檐、西端看台前檐。 */
  bleacherFrontZ: 16.05,
  bleacherFasciaZ: 21.15,
  westBleacherFrontX: -32.2,
  roofY: 25.2,
  trussBottomY: 19.55,
  trussTopY: 24.9,
  rowDepth: 0.85,
  rowRise: 0.42,
  lowerRows: 6,
  upperRows: 7,
  upperDeckY: 4.65,
  /** 东端墙前的 8 面彩色竖幅。 */
  banners: [
    ['向上向善', '#c5342e'], ['从严从实', '#1f65ac'], ['明德精业', '#dd8438'], ['守正创新', '#1d9350'],
    ['严慈互济', '#c5342e'], ['教学相长', '#1f65ac'], ['理实结合', '#dd8438'], ['学以致用', '#1d9350'],
  ] as const,
  sloganBack: '坚定不移听党话、跟党走，争做有理想、敢担当、能吃苦、肯奋斗的新时代好青年。',
  /** 正门一侧（−z 长墙）被 11.8m 门厅分成两段看台，横幅也分成左右两幅。 */
  sloganFrontLeft: '努力成长为堪当民族复兴重任的时代新人，',
  sloganFrontRight: '书写无愧于时代、无愧于人民、无愧于历史的青春篇章！',
  eventBanner: '广东潮州卫生健康职业学院教职工羽毛球赛',
} as const;

/** 建筑本地 → 世界坐标。 */
function worldX(lx: number) { return GYM_CENTER.x + lx; }
function worldZ(lz: number) { return GYM_CENTER.z + lz; }

/** 点 (px, pz)（世界坐标）是否位于体育馆一层室内。 */
export function insideGymInterior(px: number, pz: number): boolean {
  const lx = px - GYM_CENTER.x, lz = pz - GYM_CENTER.z;
  return lx >= GYM_HALL.minX + 0.1 && lx <= GYM_HALL.maxX - 0.1 && lz >= GYM_HALL.groundMinZ + 0.1 && lz <= GYM_HALL.groundMaxZ - 0.1;
}

/** 正门门洞中心（世界坐标，位于一层外墙面 z = 235 − 25.9）。 */
export const GYM_PORTAL = { x: worldX(-2.5), z: worldZ(-25.9) } as const;

/** 场内位置名称（漫游导览卡片用）；不在馆内返回 null。 */
export function gymZoneAt(px: number, pz: number): string | null {
  if (!insideGymInterior(px, pz)) return null;
  const lx = px - GYM_CENTER.x, lz = pz - GYM_CENTER.z;
  if (lz < -15.9 && Math.abs(lx + 2.5) < 5.9) return '正门门厅';
  if (Math.abs(lz) > GYM_HALL.bleacherFrontZ - 0.15 || lx < GYM_HALL.westBleacherFrontX + 0.15) return '观众看台';
  if (lx > -17.2 && lx < 11.2 && Math.abs(lz) < 7.7) return '篮球场';
  return '羽毛球场 · 综合活动区';
}

/** 入口 / 出口提示：在门口附近时返回 'enter'（馆外）或 'exit'（馆内）。 */
export function gymNear(px: number, pz: number): 'enter' | 'exit' | null {
  const lx = px - GYM_CENTER.x, lz = pz - GYM_CENTER.z;
  if (insideGymInterior(px, pz)) {
    return lz < -16.5 && Math.abs(lx + 2.5) < 5.4 ? 'exit' : null;
  }
  return lz <= -25.4 && lz > -33.5 && Math.abs(lx + 2.5) < 7.6 ? 'enter' : null;
}

/** 看台连续坡度（走上看台时脚底相对楼面的抬升）。 */
function bleacherRise(lx: number, lz: number): number {
  const { bleacherFrontZ: front, westBleacherFrontX: westFront, rowDepth: ROW, rowRise: RISE, lowerRows: LOW, upperRows: UP, upperDeckY: DECK } = GYM_HALL;
  const lowTop = RISE * LOW, lowDepth = ROW * LOW, deckDepth = ROW * UP;
  function profile(d: number): number {
    if (d <= 0) return 0;
    if (d <= lowDepth) return RISE * Math.min(LOW, d / ROW);
    if (d <= lowDepth + 0.3) return lowTop + (DECK - lowTop) * (d - lowDepth) / 0.3;
    if (d <= lowDepth + 0.3 + deckDepth) return DECK + RISE * Math.min(UP, (d - lowDepth - 0.3) / ROW);
    return DECK + RISE * UP;
  }
  let rise = 0;
  // 两面长墙：+z 墙通长；−z 墙在正门门厅处断开。
  const back = profile(Math.abs(lz) - front);
  if (lz > 0) rise = Math.max(rise, back);
  else if (lx < -8.6 || lx > 3.6) rise = Math.max(rise, back);
  // 西端墙：上层看台通长，下层看台只有两块坐席；门前留出平地。
  if (lx < westFront) {
    const inLowerBlock = lz > 8.0 || lz < -17.0;
    const d = westFront - lx;
    if (inLowerBlock || d > lowDepth + 0.3) rise = Math.max(rise, profile(d));
  }
  return Math.max(0, rise);
}

/** 室内地面高度（世界 y）：楼面 + 看台连续坡度；馆外返回 null。 */
export function gymInteriorHeight(px: number, pz: number): number | null {
  if (!insideGymInterior(px, pz)) return null;
  return GYM_FLOOR_Y + bleacherRise(px - GYM_CENTER.x, pz - GYM_CENTER.z);
}

/**
 * 馆外台基与正门台阶的高度（世界 y）；不在台基上返回 null。
 * 外壳 addGym 的 paving 盒是 100×75 的台基（顶面 0.3），正门（−z 侧 x −36..31）外沿
 * 三级台阶自外向内为 0.45 → 0.575 → 0.7（顶级与室内楼面齐平）。
 */
export function gymApronHeight(px: number, pz: number): number | null {
  const lx = px - GYM_CENTER.x, lz = pz - GYM_CENTER.z;
  if (lx >= -36 && lx <= 31 && lz <= -25.8 && lz > -31.7) {
    const d = -26.5 - lz;
    return GYM_FLOOR_Y - (d <= 3.7 ? 0 : d <= 4.45 ? 0.125 : 0.25);
  }
  if (Math.abs(lx) <= 49.8 && Math.abs(lz) <= 37.3) return 0.3;
  return null;
}

/** 「进入体育馆」传送机位：门厅内正对全场。 */
export function gymEnterPose(): CameraPose {
  return {
    position: [worldX(-2.5), GYM_FLOOR_Y + 2.2, worldZ(-18.2)],
    target: [worldX(-2.5), GYM_FLOOR_Y + 2.3, worldZ(8)],
  };
}

/** 「走出体育馆」传送机位：回到正门台阶前的台基广场上，回望正门与室内。 */
export function gymExitPose(): CameraPose {
  return {
    position: [worldX(-3.1), 0.3 + 2.2, worldZ(-33.4)],
    target: [worldX(-2.5), GYM_FLOOR_Y + 2.4, worldZ(-22)],
  };
}

// ---------------------------------------------------------------------------
// 贴图与材质
// ---------------------------------------------------------------------------
type Ctx = CanvasRenderingContext2D;
type Item = { matrix: THREE.Matrix4; color: THREE.Color };
const SANS = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Source Han Sans SC", sans-serif';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fitFont(ctx: Ctx, text: string, maxWidth: number, start: number, weight: number, family = SANS) {
  let size = start;
  do {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  } while (size > 10);
  return size;
}

export interface GymInteriorHandle {
  group: THREE.Group;
  dispose(): void;
  /** 夜晚 / 黄昏时窗扇透光减弱、室内灯光更亮。 */
  setNight(strength: number): void;
  /** 正门与快递站自动感应门：每帧传入漫游玩家位置（世界坐标；不在漫游传 null）。走近滑开、离开自动关上。 */
  updateEntrance(dt: number, px?: number | null, pz?: number | null): void;
  /** 正门自动门开启程度：0 关闭，1 全开。 */
  readonly entranceOpen: number;
  /** 快递站自动门开启程度：0 关闭，1 全开。 */
  readonly courierOpen: number;
}

/** 体育馆正门自动感应门的触发半径（以门洞中心为圆心，米）。 */
export const GYM_AUTO_DOOR_RADIUS = 5.4;

/**
 * 体育馆正门右侧玻璃前廊的「快递站」入口：按旁边正门自动感应门的同款配置建模
 * （门框、双扇玻璃推拉门、红外感应器、门楣「自动门」标牌），门旁另加「快递站」字样。
 * 坐标沿用体育馆建筑本地坐标（世界坐标 = GYM_CENTER + 本地坐标）。
 */
export const COURIER_STATION = {
  /** 门洞中心 x：正门门洞 -8.4..3.4 以东的第一跨玻璃（玫红竖梃在 x=3.4 与 x=16.4）。 */
  x: 11.5,
  /** 门洞宽度与门扇高度。 */
  doorWidth: 2.8,
  doorHeight: 2.6,
  /** 门扇所在 z：正门玻璃格栅外侧。 */
  z: -26.6,
  /** 门洞中心（世界坐标），也是感应触发圆心。 */
  worldX: GYM_CENTER.x + 11.5,
  worldZ: GYM_CENTER.z - 26.6,
} as const;

/** 快递站自动门触发半径：与旁边体育馆正门完全同款。 */
export const COURIER_AUTO_DOOR_RADIUS = GYM_AUTO_DOOR_RADIUS;

export function createGymInterior(): GymInteriorHandle {
  const group = new THREE.Group();
  group.name = 'gym-interior';
  group.position.set(GYM_CENTER.x, 0, GYM_CENTER.z);

  const y0 = GYM_FLOOR_Y;
  const { minX: X0, maxX: X1, minZ: Z0, maxZ: Z1, centreX: CX } = GYM_HALL;
  // 一层室内长向内表面：外壳一层外墙内皮在 z=±25.9，白色内衬再厚 0.07 → 可见面 ±25.86。
  const LOW_FACE_Z = 25.86, GROUND_Z = LOW_FACE_Z;
  const H = GYM_HALL;
  const ROW = H.rowDepth, RISE = H.rowRise, LOW = H.lowerRows, UP = H.upperRows, DECK = H.upperDeckY;
  const FZ = H.bleacherFasciaZ, FRONT = H.bleacherFrontZ, WEST_FRONT = H.westBleacherFrontX;
  const FASCIA_T = 0.3;

  const C = {
    wall: '#ebebe5', fascia: '#e6e6e0', concrete: '#c9c8c2', concreteAlt: '#bfbeb8',
    trim: '#f2f2ec', trussTop: '#353d46', trussBottom: '#242b32', trussWeb: '#414a54',
    frieze: '#373d44', rail: '#9aa3a9', black: '#1d2024', white: '#f5f6f3',
    bluePad: '#1a3f94', orange: '#e2571f', doorGrey: '#767c83', doorDark: '#3b4046',
    seatA: '#b92f28', seatB: '#c53a30', seatC: '#a82a24', seatD: '#bd332b',
    exitGreen: '#1fae5a',
  };

  const batch = {
    surf: [] as Item[], seat: [] as Item[], metal: [] as Item[], glow: [] as Item[], glass: [] as Item[],
  };
  const stoneSpecs: { x: number; z: number; color: string }[] = [];
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const upVec = new THREE.Vector3(0, 1, 0), seg = new THREE.Vector3();
  function push(list: Item[], color: THREE.ColorRepresentation, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0) {
    dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz, 'YXZ'); dummy.scale.set(sx, sy, sz); dummy.updateMatrix();
    list.push({ matrix: dummy.matrix.clone(), color: tint.set(color).clone() });
  }
  function beam(list: Item[], color: THREE.ColorRepresentation, ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, h = w) {
    seg.set(bx - ax, by - ay, bz - az); const len = seg.length(); if (len < 1e-4) return;
    dummy.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    dummy.quaternion.setFromUnitVectors(upVec, seg.normalize());
    dummy.scale.set(w, len, h); dummy.updateMatrix();
    list.push({ matrix: dummy.matrix.clone(), color: tint.set(color).clone() });
  }
  const sb = (c: THREE.ColorRepresentation, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => push(batch.surf, c, x, y, z, w, h, d, rx, ry, rz);
  const gb = (c: THREE.ColorRepresentation, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0) => push(batch.glow, c, x, y, z, w, h, d, 0, ry, 0);
  const cb = (c: THREE.ColorRepresentation, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0) => push(batch.glass, c, x, y, z, w, h, d, 0, ry, 0);
  const mb = (c: THREE.ColorRepresentation, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => push(batch.metal, c, x, y, z, w, h, d, rx, ry, rz);

  const textures: THREE.Texture[] = [];
  const materials = new Set<THREE.Material>();
  const geometries: THREE.BufferGeometry[] = [];

  function board(name: string, text: string | undefined, draw: (ctx: Ctx, w: number, h: number) => void, wpx: number, hpx: number,
    worldW: number, worldH: number, x: number, y: number, z: number, yaw: number, opts: { doubleSide?: boolean; bg?: string } = {}) {
    let texture: THREE.CanvasTexture | null = null;
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas'); canvas.width = wpx; canvas.height = hpx;
      let ctx: Ctx | null = null;
      try { ctx = canvas.getContext('2d'); } catch { /* headless geometry tests */ }
      if (ctx) {
        draw(ctx, wpx, hpx);
        texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
        textures.push(texture);
      }
    }
    const material = new THREE.MeshBasicMaterial({
      color: texture ? '#ffffff' : (opts.bg ?? '#c92c2a'), map: texture ?? undefined, toneMapped: false,
      side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
    materials.add(material);
    const geometry = new THREE.PlaneGeometry(worldW, worldH); geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name; mesh.position.set(x, y, z); mesh.rotation.y = yaw; mesh.raycast = () => {};
    if (text) mesh.userData.text = text;
    mesh.userData.signboard = true;
    group.add(mesh);
    return mesh;
  }

  // =========================================================================
  // 1. 地面：青绿色运动地胶 + 球场彩绘（一整张 Canvas 贴图）
  // =========================================================================
  const FLOOR_W = X1 - X0, FLOOR_D = Z1 - Z0;
  const BAD_COLS = [-22.5, -5.1, 12.3, 29.7], BAD_ROWS = [-9.1, 9.1];
  const FLOOR_PPM = 4096 / FLOOR_W;
  function paintFloor(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const CW = 4096, CH = Math.round(CW * FLOOR_D / FLOOR_W);
    const canvas = document.createElement('canvas'); canvas.width = CW; canvas.height = CH;
    let ctx: Ctx | null = null; try { ctx = canvas.getContext('2d'); } catch { return null; }
    if (!ctx) return null;
    const ppm = FLOOR_PPM;
    const PX = (x: number) => (x - X0) * ppm;
    const PZ = (z: number) => (z - Z0) * ppm;
    const M = (m: number) => m * ppm;
    const rng = mulberry32(20260623);
    // 基底
    const grad = ctx.createLinearGradient(0, 0, CW, CH);
    grad.addColorStop(0, '#3a9c8d'); grad.addColorStop(.5, '#339687'); grad.addColorStop(1, '#2e8e80');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, CW, CH);
    // 大面磨损 / 反光斑
    for (let i = 0; i < 520; i++) {
      const x = rng() * CW, y = rng() * CH, w = 60 + rng() * 420, h = 8 + rng() * 46;
      ctx.fillStyle = rng() > .5 ? `rgba(255,255,255,${(0.012 + rng() * 0.03).toFixed(3)})` : `rgba(6,58,52,${(0.02 + rng() * 0.05).toFixed(3)})`;
      ctx.save(); ctx.translate(x, y); ctx.rotate((rng() - .5) * .12); ctx.fillRect(-w / 2, -h / 2, w, h); ctx.restore();
    }
    // 地胶卷材拼缝
    ctx.strokeStyle = 'rgba(12,70,64,.16)'; ctx.lineWidth = Math.max(1, M(0.02));
    for (let x = X0 + 1.6; x < X1; x += 1.6) { ctx.beginPath(); ctx.moveTo(PX(x), 0); ctx.lineTo(PX(x), CH); ctx.stroke(); }
    for (let z = Z0 + 7.1; z < Z1; z += 7.1) { ctx.beginPath(); ctx.moveTo(0, PZ(z)); ctx.lineTo(CW, PZ(z)); ctx.stroke(); }
    // 场心柔光
    const light = ctx.createRadialGradient(PX(CX), PZ(0), M(4), PX(CX), PZ(0), M(46));
    light.addColorStop(0, 'rgba(210,255,244,.12)'); light.addColorStop(1, 'rgba(210,255,244,0)');
    ctx.fillStyle = light; ctx.fillRect(0, 0, CW, CH);

    const seg2 = (x1: number, z1: number, x2: number, z2: number, w: number, color: string) => {
      ctx!.strokeStyle = color; ctx!.lineWidth = M(w); ctx!.lineCap = 'butt';
      ctx!.beginPath(); ctx!.moveTo(PX(x1), PZ(z1)); ctx!.lineTo(PX(x2), PZ(z2)); ctx!.stroke();
    };
    const arc2 = (cx: number, cz: number, r: number, a0: number, a1: number, w: number, color: string) => {
      ctx!.strokeStyle = color; ctx!.lineWidth = M(w); ctx!.beginPath(); ctx!.arc(PX(cx), PZ(cz), M(r), a0, a1); ctx!.stroke();
    };
    const WHITE = '#f3f6f1', YELLOW = '#eccc3c', PINK = '#e87588';

    // ---- 羽毛球场地：4 列 × 2 排，共 8 片 ----
    for (const cz of BAD_ROWS) for (const cx of BAD_COLS) {
      const hl = 6.7, hw = 3.05;
      ctx.fillStyle = 'rgba(255,255,255,.05)'; ctx.fillRect(PX(cx - hl), PZ(cz - hw), M(hl * 2), M(hw * 2));
      const lw = 0.06;
      seg2(cx - hl, cz - hw, cx + hl, cz - hw, lw, WHITE); seg2(cx - hl, cz + hw, cx + hl, cz + hw, lw, WHITE);
      seg2(cx - hl, cz - hw, cx - hl, cz + hw, lw, WHITE); seg2(cx + hl, cz - hw, cx + hl, cz + hw, lw, WHITE);
      seg2(cx - hl, cz - 2.59, cx + hl, cz - 2.59, lw, WHITE); seg2(cx - hl, cz + 2.59, cx + hl, cz + 2.59, lw, WHITE);
      seg2(cx - 1.98, cz - hw, cx - 1.98, cz + hw, lw, WHITE); seg2(cx + 1.98, cz - hw, cx + 1.98, cz + hw, lw, WHITE);
      seg2(cx - 5.94, cz - hw, cx - 5.94, cz + hw, lw, WHITE); seg2(cx + 5.94, cz - hw, cx + 5.94, cz + hw, lw, WHITE);
      seg2(cx - hl, cz, cx - 1.98, cz, lw, WHITE); seg2(cx + 1.98, cz, cx + hl, cz, lw, WHITE);
    }

    // ---- 篮球场：28 × 15m，场心在 (CX, 0) ----
    const bx = CX, hl = 14, hw = 7.5;
    ctx.fillStyle = 'rgba(18,92,84,.12)'; ctx.fillRect(PX(bx - hl), PZ(-hw), M(hl * 2), M(hw * 2));
    for (const e of [-1, 1] as const) {
      const base = bx + e * hl, ft = base - e * 5.8;
      const xa = Math.min(base, ft), xb = Math.max(base, ft);
      ctx.fillStyle = PINK; ctx.fillRect(PX(xa), PZ(-2.45), M(4.9), M(4.9));
      arc2(ft, 0, 1.8, 0, Math.PI * 2, 0.07, WHITE);                       // 罚球圈
      const hoop = base - e * 1.575;
      ctx.strokeStyle = WHITE; ctx.lineWidth = M(0.07); ctx.beginPath();   // 限制区半圆
      if (e === 1) ctx.arc(PX(hoop), PZ(0), M(1.25), Math.PI / 2, Math.PI * 1.5);
      else ctx.arc(PX(hoop), PZ(0), M(1.25), -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
      ctx.strokeStyle = YELLOW; ctx.lineWidth = M(0.08); ctx.beginPath();  // 三分弧
      if (e === 1) ctx.arc(PX(hoop), PZ(0), M(6.75), Math.PI / 2, Math.PI * 1.5);
      else ctx.arc(PX(hoop), PZ(0), M(6.75), -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
      seg2(base, -6.6, hoop - e * 1.415, -6.6, 0.08, YELLOW);
      seg2(base, 6.6, hoop - e * 1.415, 6.6, 0.08, YELLOW);
      seg2(base, -2.45, ft, -2.45, 0.07, WHITE); seg2(base, 2.45, ft, 2.45, 0.07, WHITE);
      seg2(ft, -2.45, ft, 2.45, 0.07, WHITE);
    }
    ctx.fillStyle = PINK; ctx.beginPath(); ctx.arc(PX(bx), PZ(0), M(1.8), 0, Math.PI * 2); ctx.fill();
    arc2(bx, 0, 1.8, 0, Math.PI * 2, 0.07, WHITE);
    arc2(bx, 0, 0.62, 0, Math.PI * 2, 0.06, YELLOW);
    seg2(bx - hl, -hw, bx + hl, -hw, 0.08, YELLOW); seg2(bx - hl, hw, bx + hl, hw, 0.08, YELLOW);
    seg2(bx - hl, -hw, bx - hl, hw, 0.08, YELLOW); seg2(bx + hl, -hw, bx + hl, hw, 0.08, YELLOW);
    seg2(bx, -hw, bx, hw, 0.08, YELLOW);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
    textures.push(texture);
    return texture;
  }

  const floorTexture = paintFloor();
  const floorMaterial = new THREE.MeshStandardMaterial({
    color: '#ffffff', map: floorTexture ?? undefined, roughness: .58, metalness: 0,
    emissive: '#16302c', emissiveIntensity: .6,
  });
  materials.add(floorMaterial);
  // 地胶只铺一层室内（z ±25.86）；贴图按整幅 56.8m 绘制，这里裁掉两端门廊各 2.54m。
  const floorGeo = new THREE.PlaneGeometry(FLOOR_W, GROUND_Z * 2); geometries.push(floorGeo);
  if (floorTexture) {
    const crop = (FLOOR_D - GROUND_Z * 2) / 2 / FLOOR_D;
    floorTexture.repeat.set(1, (GROUND_Z * 2) / FLOOR_D);
    floorTexture.offset.set(0, crop);
  }
  const floor = new THREE.Mesh(floorGeo, floorMaterial);
  floor.name = 'gym-floor';
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(CX, y0 + 0.006, 0);
  floor.raycast = () => {};
  group.add(floor);

  // =========================================================================
  // 2. 墙体内衬（白色涂料）、窗带、壁柱与顶部深色檐带
  // =========================================================================
  const WALL_TOP = 18.8;
  const WALL_FACE_Z = Z1 - 0.07, WALL_FACE_Z0 = Z0 + 0.07, WALL_FACE_X1 = X1 - 0.07, WALL_FACE_X0 = X0 + 0.07;
  // 四面白色内衬（把外壳的玫红色墙体挡在背后）。
  // 长墙的一层外墙内收 2.4m（外壳 z=±26.5 的一层墙 + 门廊），所以 z 向分两段：
  // 上段（y≥4.2）贴外壳 z=±28.7 墙的内表面；下段（y0..4.5）贴一层墙内表面 z=±25.86，
  // 正门（−z）在一层内衬上留出 11.8m 宽门洞（x −8.4..3.4），门洞顶部由门楣与挑檐封住。
  const LOW_TOP = 4.5, UP_FACE_Z = WALL_FACE_Z - 0.035;
  /** −z 长墙上段内衬朝向场内的一面（窗扇、壁柱都以它为基准向外凸出）。 */
  const FRONT_UP_FACE = -(UP_FACE_Z - 0.035);
  sb(C.wall, FLOOR_W, WALL_TOP - 4.2, 0.07, CX, (4.2 + WALL_TOP) / 2, WALL_FACE_Z + 0.035);
  sb(C.wall, FLOOR_W, WALL_TOP - 4.2, 0.07, CX, (4.2 + WALL_TOP) / 2, -UP_FACE_Z);
  sb(C.wall, FLOOR_W, LOW_TOP - y0, 0.07, CX, (y0 + LOW_TOP) / 2, LOW_FACE_Z);
  sb(C.wall, H.portal.minX - X0, LOW_TOP - y0, 0.07, (X0 + H.portal.minX) / 2, (y0 + LOW_TOP) / 2, -LOW_FACE_Z);
  sb(C.wall, X1 - H.portal.maxX, LOW_TOP - y0, 0.07, (H.portal.maxX + X1) / 2, (y0 + LOW_TOP) / 2, -LOW_FACE_Z);
  // 正门门洞内侧（门楣底面与两侧门垛）白色封边
  sb(C.trim, H.portal.maxX - H.portal.minX, 0.3, 0.52, (H.portal.minX + H.portal.maxX) / 2, 4.35, -26.12);
  for (const jx of [H.portal.minX + 0.02, H.portal.maxX - 0.02]) sb(C.trim, 0.04, 4.2 - y0, 0.6, jx, (y0 + 4.2) / 2, -26.17);
  // 一层与上段内衬之间的门廊顶板（挑檐）上表面白色封边
  for (const s of [-1, 1]) sb(C.trim, FLOOR_W, 0.04, 2.0, CX, 4.52, s * 27.45);
  sb(C.wall, 0.07, WALL_TOP - y0, FLOOR_D, WALL_FACE_X1 + 0.035, (y0 + WALL_TOP) / 2, 0);
  sb(C.wall, 0.07, WALL_TOP - y0, FLOOR_D, WALL_FACE_X0 - 0.035, (y0 + WALL_TOP) / 2, 0);
  // 挑檐底面（z ±25.9..±28.4，y≈4.2）白色封板
  for (const s of [-1, 1]) sb(C.trim, FLOOR_W, 0.05, 2.5, CX, 4.17, s * 27.15);
  // 顶部深色檐带（网架区背景墙）
  for (const s of [-1, 1]) mb(C.frieze, FLOOR_W, H.roofY - WALL_TOP + 0.3, 0.06, CX, (WALL_TOP + H.roofY) / 2, s > 0 ? WALL_FACE_Z - 0.02 : FRONT_UP_FACE - 0.02);
  mb(C.frieze, 0.06, H.roofY - WALL_TOP + 0.3, FLOOR_D, WALL_FACE_X1 - 0.02, (WALL_TOP + H.roofY) / 2, 0);
  mb(C.frieze, 0.06, H.roofY - WALL_TOP + 0.3, FLOOR_D, WALL_FACE_X0 + 0.02, (WALL_TOP + H.roofY) / 2, 0);

  // 窗扇贴图：上排高窗（3 列 × 4 行）、下排矮窗（3 列 × 2 行）
  function windowTexture(cols: number, rows: number, tall: boolean): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const W = 256, Hh = tall ? 384 : 192;
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = Hh;
    let ctx: Ctx | null = null; try { ctx = canvas.getContext('2d'); } catch { return null; }
    if (!ctx) return null;
    const rng = mulberry32(tall ? 71 : 37);
    const g = ctx.createLinearGradient(0, 0, 0, Hh);
    g.addColorStop(0, '#f7fbfd'); g.addColorStop(.55, '#dbedf3'); g.addColorStop(1, '#c6dfe9');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, Hh);
    const cw = W / cols, ch = Hh / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const a = .05 + rng() * .16;
      ctx.fillStyle = rng() > .5 ? `rgba(255,255,255,${a.toFixed(3)})` : `rgba(120,160,185,${(a * .7).toFixed(3)})`;
      ctx.fillRect(c * cw, r * ch, cw, ch);
      ctx.fillStyle = 'rgba(255,255,255,.10)';
      ctx.beginPath(); ctx.moveTo(c * cw + cw * .1, r * ch); ctx.lineTo(c * cw + cw * .42, r * ch); ctx.lineTo(c * cw + cw * .1, r * ch + ch * .55); ctx.closePath(); ctx.fill();
    }
    const frame = '#4a5158', mull = tall ? 7 : 6;
    ctx.fillStyle = frame;
    ctx.fillRect(0, 0, W, mull); ctx.fillRect(0, Hh - mull, W, mull); ctx.fillRect(0, 0, mull, Hh); ctx.fillRect(W - mull, 0, mull, Hh);
    for (let c = 1; c < cols; c++) ctx.fillRect(c * cw - mull / 2, 0, mull, Hh);
    for (let r = 1; r < rows; r++) ctx.fillRect(0, r * ch - mull / 2, W, mull);
    ctx.fillStyle = 'rgba(60,72,84,.16)'; ctx.fillRect(0, Hh - mull - 9, W, 9);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
    textures.push(texture);
    return texture;
  }
  const winUpperTex = windowTexture(3, 4, true), winLowerTex = windowTexture(3, 2, false);
  const winUpperMat = new THREE.MeshBasicMaterial({ color: '#ffffff', map: winUpperTex ?? undefined, toneMapped: false });
  const winLowerMat = new THREE.MeshBasicMaterial({ color: winLowerTex ? '#ffffff' : '#dcebf1', toneMapped: false });
  materials.add(winUpperMat); materials.add(winLowerMat);
  const winGeo = new THREE.PlaneGeometry(1, 1); geometries.push(winGeo);
  const upperPanes: Item[] = [], lowerPanes: Item[] = [];
  function paneItem(list: Item[], x: number, y: number, z: number, w: number, h: number, yaw: number) {
    dummy.position.set(x, y, z); dummy.rotation.set(0, yaw, 0); dummy.scale.set(w, h, 1); dummy.updateMatrix();
    list.push({ matrix: dummy.matrix.clone(), color: tint.set('#ffffff').clone() });
  }

  const WIN_UP = [12.7, 16.5] as const, WIN_LOW = [9.95, 11.75] as const;
  /**
   * 一段带窗带的墙：side 表示墙面所在方位（长墙 ±z、端墙 ±x）。
   * u 为沿墙方向坐标（长墙 u=x、端墙 u=z）。pilasters=false 时只开窗不做壁柱（东端白墙）。
   */
  function windowedWall(kind: 'long-z' | 'west-x' | 'east-x', side: 1 | -1, uStart: number, uEnd: number, bays: number, pilasters = true) {
    const wallPos = kind === 'long-z' ? (side > 0 ? WALL_FACE_Z : FRONT_UP_FACE) : kind === 'west-x' ? WALL_FACE_X0 : WALL_FACE_X1;
    const inw: 1 | -1 = kind === 'long-z' ? (side > 0 ? -1 : 1) : kind === 'west-x' ? 1 : -1;
    const yaw = kind === 'long-z' ? (inw > 0 ? 0 : Math.PI) : (inw > 0 ? Math.PI / 2 : -Math.PI / 2);
    const at = (u: number, off: number): [number, number, number] => kind === 'long-z'
      ? [u, 0, wallPos + inw * off] : [wallPos + inw * off, 0, u];
    const bw = (uEnd - uStart) / bays;
    const pilY0 = pilasters ? y0 + 7.45 : y0 + 0.02, pilY1 = WALL_TOP + 0.02;
    if (pilasters) for (let i = 0; i <= bays; i++) {
      const u = uStart + bw * i;
      const [px, , pz] = at(u, 0.2);
      if (kind === 'long-z') sb(C.trim, 0.74, pilY1 - pilY0, 0.42, px, (pilY0 + pilY1) / 2, pz);
      else sb(C.trim, 0.42, pilY1 - pilY0, 0.74, px, (pilY0 + pilY1) / 2, pz);
    }
    const gw = Math.min(2.45, bw * 0.34);
    for (let i = 0; i < bays; i++) for (const t of [0.27, 0.73]) {
      const u = uStart + bw * (i + t);
      const [ux, , uz] = at(u, 0.03);
      paneItem(upperPanes, ux, (WIN_UP[0] + WIN_UP[1]) / 2, uz, gw, WIN_UP[1] - WIN_UP[0], yaw);
      paneItem(lowerPanes, ux, (WIN_LOW[0] + WIN_LOW[1]) / 2, uz, gw, WIN_LOW[1] - WIN_LOW[0], yaw);
    }
    // 窗台线脚（下窗台）与窗顶线脚
    const bandLen = uEnd - uStart, uc = (uStart + uEnd) / 2;
    const [sx, , sz] = at(uc, 0.1);
    if (kind === 'long-z') {
      sb(C.trim, bandLen + 0.6, 0.32, 0.22, sx, 9.64, sz);
      sb(C.trim, bandLen + 0.6, 0.28, 0.26, sx, 16.86, sz);
    } else {
      sb(C.trim, 0.22, 0.32, bandLen + 0.6, sx, 9.64, sz);
      sb(C.trim, 0.26, 0.28, bandLen + 0.6, sx, 16.86, sz);
    }
  }
  windowedWall('long-z', 1, X0, X1, 12);
  windowedWall('long-z', -1, X0, X1, 12);
  windowedWall('west-x', -1, -27.4, 27.4, 8);
  windowedWall('east-x', 1, -27.2, -13.6, 2, false);
  windowedWall('east-x', 1, 13.6, 27.2, 2, false);
  // 东端墙中段（无窗白墙）：两道横向线脚
  for (const y of [9.64, 16.86]) sb(C.trim, 0.2, 0.28, 27.4, WALL_FACE_X1 - 0.09, y, 0);

  // =========================================================================
  // 3. 屋顶：压型钢板 + 正放四角锥网架 + LED 灯带 + 风管
  // =========================================================================
  let deckTexture: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 64;
    let ctx: Ctx | null = null; try { ctx = canvas.getContext('2d'); } catch { ctx = null; }
    if (ctx) {
      ctx.fillStyle = '#6d757d'; ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = 'rgba(20,24,28,.42)'; ctx.fillRect(0, 30, 64, 8);
      ctx.fillStyle = 'rgba(255,255,255,.10)'; ctx.fillRect(0, 12, 64, 4);
      ctx.fillStyle = 'rgba(20,24,28,.2)'; ctx.fillRect(0, 0, 2, 64);
      deckTexture = new THREE.CanvasTexture(canvas);
      deckTexture.colorSpace = THREE.SRGBColorSpace;
      deckTexture.wrapS = deckTexture.wrapT = THREE.RepeatWrapping;
      deckTexture.repeat.set(34, 24);
      deckTexture.anisotropy = 4;
      textures.push(deckTexture);
    }
  }
  const deckGeo = new THREE.PlaneGeometry(FLOOR_W + 0.4, FLOOR_D + 0.4); geometries.push(deckGeo);
  const deckMat = new THREE.MeshStandardMaterial({ color: '#8a939b', map: deckTexture ?? undefined, roughness: .74, metalness: .25, emissive: '#20262b', emissiveIntensity: .5, side: THREE.DoubleSide });
  materials.add(deckMat);
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.name = 'gym-roof-deck'; deck.rotation.x = Math.PI / 2; deck.position.set(CX, H.roofY, 0); deck.raycast = () => {};
  group.add(deck);
  // 屋面檩条
  for (let z = -26.6; z <= 26.6; z += 2.66) mb(C.trussBottom, FLOOR_W - 0.2, 0.12, 0.1, CX, H.roofY - 0.16, z);

  // 正放四角锥网架：上弦网格（16×11 节点）+ 每格中心一个下弦节点 + 四根腹杆
  {
    const NX = 16, NZ = 11;
    const x0 = -44.9, x1 = 38.9, zA = -27.9, zB = 27.9;
    const dx = (x1 - x0) / (NX - 1), dz = (zB - zA) / (NZ - 1);
    const YT = H.trussTopY, YB = H.trussBottomY;
    for (let j = 0; j < NZ; j++) beam(batch.metal, C.trussTop, x0, YT, zA + dz * j, x1, YT, zA + dz * j, 0.15);
    for (let i = 0; i < NX; i++) beam(batch.metal, C.trussTop, x0 + dx * i, YT, zA, x0 + dx * i, YT, zB, 0.15);
    const cbx = (i: number) => x0 + dx * (i + 0.5), cbz = (j: number) => zA + dz * (j + 0.5);
    for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 2; i++) beam(batch.metal, C.trussBottom, cbx(i), YB, cbz(j), cbx(i + 1), YB, cbz(j), 0.17);
    for (let i = 0; i < NX - 1; i++) for (let j = 0; j < NZ - 2; j++) beam(batch.metal, C.trussBottom, cbx(i), YB, cbz(j), cbx(i), YB, cbz(j + 1), 0.17);
    for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) {
      const bx = cbx(i), bz = cbz(j);
      beam(batch.metal, C.trussWeb, bx, YB, bz, x0 + dx * i, YT, zA + dz * j, 0.085);
      beam(batch.metal, C.trussWeb, bx, YB, bz, x0 + dx * (i + 1), YT, zA + dz * j, 0.085);
      beam(batch.metal, C.trussWeb, bx, YB, bz, x0 + dx * i, YT, zA + dz * (j + 1), 0.085);
      beam(batch.metal, C.trussWeb, bx, YB, bz, x0 + dx * (i + 1), YT, zA + dz * (j + 1), 0.085);
    }
    for (let i = 0; i < NX; i++) for (const z of [zA, zB]) beam(batch.metal, C.trussTop, x0 + dx * i, YB, z, x0 + dx * i, YT, z, 0.12);
    for (let j = 1; j < NZ - 1; j++) for (const x of [x0, x1]) beam(batch.metal, C.trussTop, x, YB, zA + dz * j, x, YT, zA + dz * j, 0.12);
  }

  // LED 灯带：沿短向（z）成排，吊在网架下弦之下
  for (let i = 0; i < 15; i++) {
    const x = -42.1 + i * (78.8 / 14), YL = 18.42;
    for (let k = 0; k < 11; k++) {
      const z = -23 + k * 4.6;
      gb('#ffffff', 0.28, 0.09, 2.0, x, YL, z);
      mb('#7c848c', 0.36, 0.15, 2.16, x, YL + 0.11, z);
      beam(batch.metal, C.trussBottom, x, YL + 0.17, z - 0.7, x, H.trussBottomY, z - 0.7, 0.035);
      beam(batch.metal, C.trussBottom, x, YL + 0.17, z + 0.7, x, H.trussBottomY, z + 0.7, 0.035);
    }
  }
  // 通风管道（矩形镀锌风管）与吊杆
  function duct(ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, h: number) {
    beam(batch.metal, '#8e979e', ax, ay, az, bx, by, bz, w, h);
    const n = Math.max(2, Math.round(Math.hypot(bx - ax, bz - az) / 6));
    for (let i = 1; i < n; i++) {
      const t = i / n, px = ax + (bx - ax) * t, pz = az + (bz - az) * t, py = ay + (by - ay) * t;
      if (Math.abs(bx - ax) > Math.abs(bz - az)) mb('#79828a', 0.12, h + 0.12, w + 0.12, px, py, pz);
      else mb('#79828a', w + 0.12, h + 0.12, 0.12, px, py, pz);
      mb(C.trussBottom, 0.04, H.trussBottomY - py, 0.04, px, (H.trussBottomY + py) / 2, pz);
    }
  }
  duct(-24, 18.62, -22, -24, 18.62, 22, 1.45, 0.95);
  duct(17.6, 18.72, -22, 17.6, 18.72, 22, 1.35, 0.85);
  duct(-42, 18.15, 14.5, -27, 18.15, 14.5, 1.5, 0.9);
  // 电动分隔幕收纳箱（照片里悬在网架下的深色长箱）
  mb('#3c434a', 1.05, 0.85, 44, 17.6, 18.0, 0);
  mb('#2c3238', 1.15, 0.1, 44.3, 17.6, 17.6, 0);
  for (const z of [-21, -7, 7, 21]) mb(C.trussBottom, 0.05, 1.55, 0.05, 17.6, 18.62, z);

  // 座椅贴图：红色塑料桶形座椅，靠背后仰 8°，座面高 0.42m、排距 0.62m。
  const seatRand = mulberry32(88);
  const seatCols = [C.seatA, C.seatB, C.seatC, C.seatD];
  function seat(x: number, y: number, z: number, fx: number, fz: number) {
    const color = seatCols[Math.floor(seatRand() * seatCols.length)];
    const yaw = Math.atan2(fx, fz);
    push(batch.seat, color, x, y + 0.42, z, 0.46, 0.065, 0.4, 0, yaw, 0);
    push(batch.seat, color, x - fx * 0.2, y + 0.615, z - fz * 0.2, 0.46, 0.42, 0.065, -0.14, yaw, 0);
  }

  /** 一面长墙看台：side=+1 北墙（通长），side=−1 南墙（正门门厅处断开）。 */
  function longBleacher(side: 1 | -1) {
    const blocks: [number, number][] = side > 0 ? [[-44.8, 39.0]] : [[-44.8, -8.6], [3.6, 39.0]];
    const faceZ = side > 0 ? -1 : 1; // 座椅朝向场心
    const glassY0 = y0 + DECK + 0.03, glassH = 1.04;
    for (const [xa, xb] of blocks) {
      const w = xb - xa, cxb = (xa + xb) / 2;
      // 下层 6 排
      for (let k = 0; k < LOW; k++) {
        const near = FZ - ROW * (LOW - k);
        const tread = y0 + RISE * (k + 1), stepH = RISE * (k + 1);
        sb(k % 2 ? C.concrete : C.concreteAlt, w, stepH, ROW, cxb, y0 + stepH / 2, side * (near + ROW / 2));
        const n = Math.max(1, Math.floor((w - 0.3) / 0.62));
        const startX = cxb - (n - 1) * 0.31;
        for (let i = 0; i < n; i++) seat(startX + i * 0.62, tread, side * (near + 0.52), 0, faceZ);
      }
      // 层间栏板（fascia）
      sb(C.fascia, w, DECK + 0.1 - 2.5, FASCIA_T, cxb, y0 + (2.5 + DECK + 0.1) / 2, side * (FZ + FASCIA_T / 2));
      sb(C.wall, w, 0.1, FASCIA_T + 0.05, cxb, y0 + 2.45, side * (FZ + FASCIA_T / 2));
      // 上层 7 排
      for (let j = 0; j < UP; j++) {
        const near = FZ + FASCIA_T + ROW * j;
        const tread = y0 + DECK + RISE * j;
        const bottom = y0 + DECK - 0.3, h = tread - bottom;
        sb(j % 2 ? C.concrete : C.concreteAlt, w, h, ROW, cxb, bottom + h / 2, side * (near + ROW / 2));
        const n = Math.max(1, Math.floor((w - 0.3) / 0.62));
        const startX = cxb - (n - 1) * 0.31;
        for (let i = 0; i < n; i++) seat(startX + i * 0.62, tread, side * (near + 0.52), 0, faceZ);
      }
      // 最后一排到墙面的平台
      const backDepth = Z1 - (FZ + FASCIA_T + ROW * UP);
      const topY = y0 + DECK + RISE * UP;
      sb(C.concreteAlt, w, topY - (y0 + DECK - 0.3), backDepth, cxb, (topY + y0 + DECK - 0.3) / 2, side * (Z1 - backDepth / 2));
      // 上层前沿玻璃栏板 + 不锈钢扶手
      const railZ = side * (FZ + FASCIA_T - 0.12);
      const modules = Math.max(1, Math.round(w / 1.72)), mw = w / modules;
      for (let m = 0; m < modules; m++) {
        cb('#d9eef0', mw - 0.09, glassH, 0.03, xa + (m + 0.5) * mw, glassY0 + glassH / 2, railZ);
        mb(C.rail, 0.06, glassH + 0.14, 0.06, xa + m * mw + 0.03, glassY0 + glassH / 2 - 0.04, railZ);
      }
      mb(C.rail, 0.06, glassH + 0.14, 0.06, xb - 0.03, glassY0 + glassH / 2 - 0.04, railZ);
      mb(C.rail, w, 0.055, 0.075, cxb, glassY0 + glassH + 0.03, railZ);
      mb(C.rail, w, 0.09, 0.1, cxb, glassY0 - 0.03, railZ);
      // 下层顶排黑色护栏（立在最高一级踏步前沿）
      const rBase = y0 + RISE * LOW, rZ = side * (FZ - ROW - 0.05);
      const rMods = Math.max(1, Math.round(w / 2.3)), rMw = w / rMods;
      for (let m = 0; m < rMods; m++) {
        const x0m = xa + m * rMw;
        mb(C.black, 0.055, 1.04, 0.055, x0m, rBase + 0.52, rZ);
        mb(C.black, rMw, 0.05, 0.05, x0m + rMw / 2, rBase + 1.01, rZ);
        mb(C.black, rMw, 0.045, 0.04, x0m + rMw / 2, rBase + 0.12, rZ);
        const bars = Math.max(2, Math.round(rMw / 0.19));
        for (let b = 1; b < bars; b++) mb(C.black, 0.024, 0.88, 0.024, x0m + b * rMw / bars, rBase + 0.56, rZ);
      }
      mb(C.black, 0.055, 1.04, 0.055, xb, rBase + 0.52, rZ);
    }
  }
  longBleacher(1);
  longBleacher(-1);

  // 西端墙：上层通长看台 + 底座白墙 + 两块下层看台
  {
    const zA = -27.6, zB = 27.6, wz = zB - zA;
    const lowerBlocks: [number, number][] = [[8.0, 27.0], [-27.0, -17.0]];
    // 底座白墙（上层看台的基座，朝向场内一面 x = −37.3）
    sb(C.wall, 8.05, DECK - 0.3, wz + 0.3, -41.375, y0 + (DECK - 0.3) / 2, 0);
    // 层间栏板
    sb(C.fascia, FASCIA_T, DECK + 0.1 - 2.5, wz, -37.3 - FASCIA_T / 2, y0 + (2.5 + DECK + 0.1) / 2, 0);
    sb(C.wall, FASCIA_T + 0.05, 0.1, wz, -37.3 - FASCIA_T / 2, y0 + 2.45, 0);
    // 上层 7 排
    for (let j = 0; j < UP; j++) {
      const near = -37.6 - ROW * j;
      const tread = y0 + DECK + RISE * j;
      const bottom = y0 + DECK - 0.3, h = tread - bottom;
      sb(j % 2 ? C.concrete : C.concreteAlt, ROW, h, wz, near - ROW / 2, bottom + h / 2, 0);
      const n = Math.max(1, Math.floor((wz - 0.3) / 0.62));
      const startZ = -(n - 1) * 0.31;
      for (let i = 0; i < n; i++) seat(near - 0.52, tread, startZ + i * 0.62, 1, 0);
    }
    const backDepth = -37.6 - ROW * UP - (X0 + 0.1);
    const topY = y0 + DECK + RISE * UP;
    sb(C.concreteAlt, backDepth, topY - (y0 + DECK - 0.3), wz, X0 + 0.1 + backDepth / 2, (topY + y0 + DECK - 0.3) / 2, 0);
    // 上层前沿玻璃栏板
    const railX = -37.6 + 0.12, glassY0 = y0 + DECK + 0.03, glassH = 1.04;
    const modules = Math.round(wz / 1.72), mw = wz / modules;
    for (let m = 0; m < modules; m++) {
      cb('#d9eef0', 0.03, glassH, mw - 0.09, railX, glassY0 + glassH / 2, zA + (m + 0.5) * mw);
      mb(C.rail, 0.06, glassH + 0.14, 0.06, railX, glassY0 + glassH / 2 - 0.04, zA + m * mw + 0.03);
    }
    mb(C.rail, 0.06, glassH + 0.14, 0.06, railX, glassY0 + glassH / 2 - 0.04, zB - 0.03);
    mb(C.rail, 0.075, 0.055, wz, railX, glassY0 + glassH + 0.03, 0);
    mb(C.rail, 0.1, 0.09, wz, railX, glassY0 - 0.03, 0);
    // 下层看台（两块）+ 黑色护栏
    for (const [za, zb] of lowerBlocks) {
      const w = zb - za, c = (za + zb) / 2;
      for (let k = 0; k < LOW; k++) {
        const edge = -37.3 + ROW * (LOW - k);
        const tread = y0 + RISE * (k + 1), stepH = RISE * (k + 1);
        sb(k % 2 ? C.concrete : C.concreteAlt, ROW, stepH, w, edge - ROW / 2, y0 + stepH / 2, c);
        const n = Math.max(1, Math.floor((w - 0.3) / 0.62));
        const startZ = c - (n - 1) * 0.31;
        for (let i = 0; i < n; i++) seat(edge - 0.52, tread, startZ + i * 0.62, 1, 0);
      }
      const rBase = y0 + RISE * LOW, rX = -37.3 + ROW + 0.05;
      const rMods = Math.max(1, Math.round(w / 2.3)), rMw = w / rMods;
      for (let m = 0; m < rMods; m++) {
        const z0m = za + m * rMw;
        mb(C.black, 0.055, 1.04, 0.055, rX, rBase + 0.52, z0m);
        mb(C.black, 0.05, 0.05, rMw, rX, rBase + 1.01, z0m + rMw / 2);
        mb(C.black, 0.04, 0.045, rMw, rX, rBase + 0.12, z0m + rMw / 2);
        const bars = Math.max(2, Math.round(rMw / 0.19));
        for (let b = 1; b < bars; b++) mb(C.black, 0.024, 0.88, 0.024, rX, rBase + 0.56, z0m + b * rMw / bars);
      }
      mb(C.black, 0.055, 1.04, 0.055, rX, rBase + 0.52, zb);
    }
  }

  // =========================================================================
  // 4. 门、出口指示、墙面设备
  // =========================================================================
  function exitSign(x: number, y: number, z: number, yaw: number) {
    mb('#d8dcd8', 0.6, 0.25, 0.06, x, y, z, yaw);
    gb(C.exitGreen, 0.54, 0.2, 0.05, x + Math.sin(yaw) * 0.035, y, z + Math.cos(yaw) * 0.035, yaw);
  }
  // 东端墙：4 樘深灰双开门（中间留给篮球架）
  for (const z of [-9.4, -4.9, 4.9, 9.4]) {
    mb('#2e3338', 0.1, 2.74, 2.26, WALL_FACE_X1 - 0.06, y0 + 1.37, z);
    sb(Math.abs(z) > 6 ? C.doorDark : C.doorGrey, 0.08, 2.58, 2.04, WALL_FACE_X1 - 0.1, y0 + 1.3, z);
    mb('#1c2024', 0.03, 2.58, 0.03, WALL_FACE_X1 - 0.15, y0 + 1.3, z);
    for (const dz of [-0.12, 0.12]) mb('#b9c0c5', 0.05, 0.05, 0.22, WALL_FACE_X1 - 0.16, y0 + 1.05, z + dz);
    sb('#8d9499', 0.02, 0.28, 0.7, WALL_FACE_X1 - 0.145, y0 + 1.95, z);
  }
  exitSign(WALL_FACE_X1 - 0.12, y0 + 3.06, -11.9, -Math.PI / 2);
  exitSign(WALL_FACE_X1 - 0.12, y0 + 3.06, 11.9, -Math.PI / 2);
  exitSign(WALL_FACE_X1 - 0.12, y0 + 3.06, 0, -Math.PI / 2);
  // 西端墙基座上的两樘灰色双开门
  for (const z of [1.6, -10.5]) {
    mb('#2e3338', 0.1, 2.76, 2.76, -37.5, y0 + 1.38, z);
    sb(C.doorGrey, 0.08, 2.6, 2.5, -37.45, y0 + 1.3, z);
    mb('#1c2024', 0.03, 2.6, 0.03, -37.4, y0 + 1.3, z);
    for (const dz of [-0.12, 0.12]) mb('#b9c0c5', 0.05, 0.05, 0.22, -37.39, y0 + 1.05, z + dz);
    exitSign(-37.34, y0 + 3.16, z, Math.PI / 2);
  }
  // 墙面扬声器
  for (const [x, z, yaw] of [
    [-36, 28.1, Math.PI], [-15, 28.1, Math.PI], [8, 28.1, Math.PI], [30, 28.1, Math.PI],
    [-36, -28.1, 0], [-15, -28.1, 0], [8, -28.1, 0], [30, -28.1, 0], [39.15, -20, -Math.PI / 2], [39.15, 20, -Math.PI / 2],
  ] as const) mb('#2a2e33', 0.34, 0.46, 0.26, x + Math.sin(yaw) * 0.2, 17.4, z + Math.cos(yaw) * 0.2, yaw);
  // 红色灭火器箱
  for (const z of [22.6, -22.0]) sb('#b8292a', 0.24, 0.8, 0.52, -37.22, y0 + 0.85, z);
  sb('#b8292a', 0.5, 0.78, 0.22, 36.8, y0 + 0.78, 15.2);
  sb('#b8292a', 0.5, 0.78, 0.22, -30.8, y0 + 0.78, 15.2, Math.PI);

  // =========================================================================
  // 5. 羽毛球网贴图（羽毛球网与篮球网共用）
  // =========================================================================
  let netTexture: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 64;
    let ctx: Ctx | null = null; try { ctx = canvas.getContext('2d'); } catch { ctx = null; }
    if (ctx) {
      ctx.clearRect(0, 0, 64, 64);
      ctx.strokeStyle = 'rgba(244,248,246,.92)'; ctx.lineWidth = 3; ctx.strokeRect(0, 0, 64, 64);
      ctx.strokeStyle = 'rgba(244,248,246,.55)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(32, 0); ctx.lineTo(32, 64); ctx.moveTo(0, 32); ctx.lineTo(64, 32); ctx.stroke();
      netTexture = new THREE.CanvasTexture(canvas);
      netTexture.wrapS = netTexture.wrapT = THREE.RepeatWrapping;
      netTexture.colorSpace = THREE.SRGBColorSpace;
      textures.push(netTexture);
    }
  }
  const netMat = new THREE.MeshBasicMaterial({ color: '#f2f6f4', map: netTexture ?? undefined, transparent: !!netTexture, opacity: netTexture ? .95 : .35, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
  const rimGeo = new THREE.TorusGeometry(0.232, 0.021, 10, 28);
  const rimMat = new THREE.MeshStandardMaterial({ color: C.orange, roughness: .45, metalness: .35, emissive: '#3a1204', emissiveIntensity: .4 });
  const hoopNetGeo = new THREE.CylinderGeometry(0.232, 0.15, 0.42, 14, 2, true);
  { const uv = hoopNetGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 12, uv.getY(i) * 3); }
  for (const m of [netMat, rimMat]) materials.add(m);
  geometries.push(rimGeo, hoopNetGeo);
  const netPlaneGeo = new THREE.PlaneGeometry(1, 1); geometries.push(netPlaneGeo);

  // =========================================================================
  // 6. 篮球架（两片便携式液压篮球架）
  // =========================================================================
  function hoop(dir: 1 | -1) {
    // dir=+1：东半场（篮架在东侧、篮板朝 −x）；dir=−1：西半场（篮板朝 +x）。
    // toCourt 为「从篮架指向场内」的方向，dir 为「从场内指向底线外」的方向。
    const toCourt = -dir;
    const rimX = CX + dir * (14 - 1.575);        // 篮圈中心距底线 1.575m
    const boardX = rimX + dir * 0.375;           // 篮板面在篮圈后方 0.375m
    const bx = rimX + dir * 3.9;                 // 软包底座中心（篮架整体落在底线外）
    const px = bx - dir * 0.05;                  // 立柱
    const rimY = y0 + 3.05;
    // 蓝色软包底座（三段箱体，向场内逐级变矮）
    sb(C.bluePad, 0.95, 1.06, 1.34, bx, y0 + 0.53, 0);
    sb(C.bluePad, 2.1, 0.7, 1.16, bx + toCourt * 0.55, y0 + 0.35, 0);
    sb(C.bluePad, 2.9, 0.3, 0.92, bx + toCourt * 0.98, y0 + 0.15, 0);
    // 立柱（下段软包蓝、上段白）
    sb(C.bluePad, 0.46, 2.3, 0.56, px, y0 + 1.56, 0);
    sb(C.white, 0.34, 1.15, 0.44, px, y0 + 3.22, 0);
    // 白色悬臂：两根下斜撑 + 上主臂 + 腋下斜撑
    beam(batch.metal, C.white, px, y0 + 2.3, -0.22, boardX + dir * 0.12, rimY + 0.74, -0.42, 0.15, 0.1);
    beam(batch.metal, C.white, px, y0 + 2.3, 0.22, boardX + dir * 0.12, rimY + 0.74, 0.42, 0.15, 0.1);
    beam(batch.metal, C.white, px, y0 + 3.62, 0, boardX + dir * 0.08, rimY + 0.94, 0, 0.13, 0.13);
    beam(batch.metal, C.white, px, y0 + 1.2, 0, bx + toCourt * 1.6, y0 + 2.25, 0, 0.1, 0.1);
    beam(batch.metal, C.white, bx + toCourt * 1.6, y0 + 2.25, 0, bx + toCourt * 0.42, y0 + 3.62, 0, 0.1, 0.1);
    // 篮板：透明板 + 蓝色包边 + 白色瞄准框
    const bw = 1.82, bh = 1.06, by = rimY + 0.375;
    cb('#e9f2f4', 0.035, bh, bw, boardX, by, 0);
    mb(C.bluePad, 0.06, 0.07, bw, boardX, by - bh / 2, 0);
    mb(C.bluePad, 0.06, bh, 0.07, boardX, by, -bw / 2);
    mb(C.bluePad, 0.06, bh, 0.07, boardX, by, bw / 2);
    mb(C.bluePad, 0.06, 0.07, bw, boardX, by + bh / 2, 0);
    for (const dz of [-0.3, 0.3]) mb(C.white, 0.02, 0.46, 0.03, boardX + toCourt * 0.03, rimY + 0.24, dz);
    for (const dy of [0.03, 0.46]) mb(C.white, 0.02, 0.03, 0.62, boardX + toCourt * 0.03, rimY + dy, 0);
    // 24 秒计时器（黑色小箱架在篮板上沿）
    sb('#181b1e', 0.5, 0.4, 0.12, boardX + toCourt * 0.02, by + bh / 2 + 0.3, 0);
    mb('#2a2e33', 0.05, 0.2, 0.05, boardX + toCourt * 0.02, by + bh / 2 + 0.08, 0);
    // 篮圈与篮网（独立网格，便于单测按名称查找）
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.name = `gym-hoop-rim-${dir}`; rim.position.set(rimX, rimY, 0); rim.rotation.x = Math.PI / 2; rim.raycast = () => {};
    group.add(rim);
    const net = new THREE.Mesh(hoopNetGeo, netMat);
    net.name = `gym-hoop-net-${dir}`; net.position.set(rimX, rimY - 0.22, 0); net.raycast = () => {};
    group.add(net);
    // 底座后方的电源 / 配重盒
    sb('#2a2e33', 0.3, 0.34, 0.4, bx + dir * 0.7, y0 + 0.34, 0.42);
  }
  hoop(-1);
  hoop(1);

  // =========================================================================
  // 7. 羽毛球网（8 副）、乒乓球台、旱地冰壶道
  // =========================================================================
  function badmintonNet(cx: number, cz: number) {
    const hw = 3.05, postZ = hw + 0.22;
    for (const s of [-1, 1] as const) {
      sb('#1f49a0', 0.34, 0.16, 0.34, cx, y0 + 0.08, cz + s * postZ);
      sb('#e3c43a', 0.065, 1.62, 0.065, cx, y0 + 0.81, cz + s * postZ);
      mb('#c9ad2f', 0.1, 0.06, 0.1, cx, y0 + 1.63, cz + s * postZ);
    }
    const mesh = new THREE.Mesh(netPlaneGeo, netMat);
    mesh.name = 'gym-badminton-net'; mesh.position.set(cx, y0 + 1.15, cz); mesh.rotation.y = Math.PI / 2;
    mesh.scale.set(hw * 2, 0.68, 1); mesh.raycast = () => {};
    group.add(mesh);
    sb(C.white, 0.025, 0.06, hw * 2, cx, y0 + 1.52, cz);  // 白色网顶带
  }
  for (const cz of BAD_ROWS) for (const cx of BAD_COLS) badmintonNet(cx, cz);

  // 乒乓球台（西端墙灰门旁）
  {
    const tx = -34.2, tz = -4.3, topY = y0 + 0.76, tw = 1.525, tl = 2.74;
    sb('#1d4f9c', tw, 0.06, tl, tx, topY, tz);
    for (const s of [-1, 1]) {
      sb('#f1f3ef', tw, 0.012, 0.03, tx, topY + 0.036, tz + s * (tl / 2 - 0.04));
      sb('#f1f3ef', 0.03, 0.012, tl, tx + s * (tw / 2 - 0.04), topY + 0.036, tz);
      for (const q of [-1, 1]) mb('#23272b', 0.05, topY - y0, 0.05, tx + s * (tw / 2 - 0.12), y0 + (topY - y0) / 2, tz + q * (tl / 2 - 0.3));
      mb('#23272b', 0.05, 0.05, tl - 0.6, tx + s * (tw / 2 - 0.12), y0 + 0.08, tz);
    }
    sb('#f1f3ef', 0.025, 0.012, tl, tx, topY + 0.036, tz);
    sb('#2b3036', tw + 0.3, 0.15, 0.02, tx, topY + 0.115, tz);   // 球网
    sb('#eef2ef', tw + 0.3, 0.025, 0.03, tx, topY + 0.205, tz);
  }

  // 旱地冰壶道 ×2（东侧两排球场之间的中段）
  function curlingLane(cx: number, cz: number) {
    const L = 4.4, Wd = 1.55;
    let tex: THREE.CanvasTexture | null = null;
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 360;
      let ctx: Ctx | null = null; try { ctx = canvas.getContext('2d'); } catch { ctx = null; }
      if (ctx) {
        ctx.fillStyle = '#2f8bb0'; ctx.fillRect(0, 0, 128, 360);
        ctx.fillStyle = '#e9f2f5'; ctx.fillRect(6, 6, 116, 348);
        ctx.fillStyle = '#2f8bb0'; ctx.fillRect(12, 12, 104, 336);
        const cy = 96;
        for (const [r, col] of [[46, '#f4f7f8'], [34, '#d9433f'], [22, '#f4f7f8'], [10, '#2f6fb5']] as const) {
          ctx.fillStyle = col; ctx.beginPath(); ctx.arc(64, cy, r, 0, Math.PI * 2); ctx.fill();
        }
        ctx.save(); ctx.translate(64, 268); ctx.fillStyle = '#f4f7f8'; ctx.textAlign = 'center';
        ctx.font = `700 30px ${SANS}`; ctx.fillText('旱地冰壶', 0, 0);
        ctx.font = `600 15px ${SANS}`; ctx.fillText('FLOOR CURLING', 0, 24); ctx.restore();
        tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; textures.push(tex);
      }
    }
    const mat = new THREE.MeshBasicMaterial({ color: tex ? '#ffffff' : '#2f8bb0', map: tex ?? undefined, toneMapped: false });
    materials.add(mat);
    const geo = new THREE.PlaneGeometry(L, Wd); geometries.push(geo);
    const lane = new THREE.Mesh(geo, mat); lane.name = 'gym-curling-lane';
    lane.rotation.x = -Math.PI / 2; lane.position.set(cx, y0 + 0.012, cz); lane.raycast = () => {};
    group.add(lane);
    for (const [ox, oz, color] of [[0.9, 0.24, '#d9433f'], [0.6, -0.26, '#e3c43a'], [0.95, -0.02, '#2f7fd0'], [0.25, 0.12, '#d9433f']] as const) {
      stoneSpecs.push({ x: cx + ox, z: cz + oz, color });
    }
  }
  curlingLane(34.8, -1.6);
  curlingLane(34.8, 1.6);

  // =========================================================================
  // 8. 横幅与竖幅
  // =========================================================================
  function drawSlogan(text: string) {
    return (ctx: Ctx, w: number, h: number) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#d23330'); g.addColorStop(.5, '#cc2d2b'); g.addColorStop(1, '#bf2826');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fillRect(0, 0, w, 3); ctx.fillRect(0, h - 3, w, 3);
      ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      fitFont(ctx, text, w * 0.93, Math.round(h * 0.66), 800);
      ctx.fillText(text, w / 2, h * 0.54);
    };
  }
  function drawEventBanner(text: string) {
    return (ctx: Ctx, w: number, h: number) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#cf2c2c'); g.addColorStop(1, '#b82323');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(0, 0, 10, h); ctx.fillRect(w - 10, 0, 10, h);
      ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      fitFont(ctx, text, w * 0.84, Math.round(h * 0.6), 800);
      ctx.fillText(text, w / 2, h * 0.55);
    };
  }
  function drawVerticalBanner(color: string, chars: string) {
    return (ctx: Ctx, w: number, h: number) => {
      ctx.fillStyle = color; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(0,0,0,.07)' : 'rgba(255,255,255,.05)';
        ctx.fillRect((i + .3) * w / 7, 0, w / 22, h);
      }
      // 校徽（白色线描圆徽：双环 + 十字 + 书本）
      const cx = w / 2, cy = h * 0.115, r = w * 0.27;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = w * 0.035;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, r * 0.8, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = w * 0.05;
      ctx.beginPath(); ctx.moveTo(cx, cy - r * 0.52); ctx.lineTo(cx, cy + r * 0.1); ctx.moveTo(cx - r * 0.34, cy - r * 0.22); ctx.lineTo(cx + r * 0.34, cy - r * 0.22); ctx.stroke();
      ctx.lineWidth = w * 0.035;
      ctx.beginPath(); ctx.moveTo(cx - r * 0.42, cy + r * 0.34); ctx.quadraticCurveTo(cx, cy + r * 0.18, cx + r * 0.42, cy + r * 0.34); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const n = chars.length, top = h * 0.27, bottom = h * 0.9, step = (bottom - top) / Math.max(1, n - 1);
      ctx.font = `900 ${Math.round(w * 0.56)}px ${SANS}`;
      for (let i = 0; i < n; i++) ctx.fillText(chars[i], cx, top + step * i);
    };
  }
  // 8 面彩色竖幅：悬吊在东端墙前（x = 31，沿 z 等距 3.6m），面朝场心（−x），双面可见。
  H.banners.forEach(([text, color], i) => {
    const z = -12.6 + i * 3.6, top = 18.85, height = 7.05, width = 1.62;
    board(`gym-banner-${i}`, text, drawVerticalBanner(color, text), 150, 660, width, height, 31, top - height / 2, z, -Math.PI / 2, { doubleSide: true, bg: color });
    mb('#d7dbde', 0.035, 0.035, width + 0.12, 31, top + 0.02, z);
    mb('#d7dbde', 0.035, 0.035, width + 0.12, 31, top - height - 0.02, z);
    for (const dz of [-width / 2 + 0.1, width / 2 - 0.1]) beam(batch.metal, '#50575e', 31, top, z + dz, 31, H.trussBottomY + 0.3, z + dz - 0.55, 0.02);
  });
  // 两面长墙的大横幅（挂在层间栏板立面）与活动横幅（挂在顶排黑色护栏前）。
  // 正门一侧的栏板被门厅分为左右两块，标语也拆成两幅分别居中悬挂。
  board('gym-slogan-back', H.sloganBack, drawSlogan(H.sloganBack), 3940, 100, 52, 1.28, -6, y0 + 3.85, FZ - 0.015, Math.PI);
  board('gym-slogan-front-left', H.sloganFrontLeft, drawSlogan(H.sloganFrontLeft), 1850, 100, 33.2, 1.28, -26.4, y0 + 3.85, -(FZ - 0.015), 0);
  board('gym-slogan-front-right', H.sloganFrontRight, drawSlogan(H.sloganFrontRight), 2230, 100, 32.2, 1.28, 21.0, y0 + 3.85, -(FZ - 0.015), 0);
  board('gym-event-banner-back', H.eventBanner, drawEventBanner(H.eventBanner), 2424, 92, 19.5, 0.74, -13.5, y0 + 2.98, FZ - ROW - 0.12, Math.PI);
  board('gym-event-banner-front', H.eventBanner, drawEventBanner(H.eventBanner), 2424, 92, 19.5, 0.74, -13.0, y0 + 2.98, -(FZ - ROW - 0.12), 0);

  let gymDoorOpen = 0;
  let courierDoorOpen = 0;
  let gymDoorUpdate: (dt: number, px?: number | null, pz?: number | null) => void = () => {};
  let frontDoorUpdate: (dt: number, px?: number | null, pz?: number | null) => void = () => {};
  let courierDoorUpdate: (dt: number, px?: number | null, pz?: number | null) => void = () => {};

  // =========================================================================
  // 9. 正门入口：钢框 + 玻璃侧窗 + 自动感应推拉门（9b）+ 地垫 + 两侧绿植
  // =========================================================================
  {
    const p = H.portal, zf = -26.2, zOut = -26.44;
    mb('#2a2f35', 0.2, p.top - y0, 0.46, p.minX + 0.1, (y0 + p.top) / 2, zf);
    mb('#2a2f35', 0.2, p.top - y0, 0.46, p.maxX - 0.1, (y0 + p.top) / 2, zf);
    mb('#2a2f35', p.maxX - p.minX, 0.22, 0.46, (p.minX + p.maxX) / 2, p.top - 0.11, zf);
    for (const [a, b] of [[p.minX + 0.2, p.doorMinX], [p.doorMaxX, p.maxX - 0.2]] as const) {
      const c = (a + b) / 2, w = b - a;
      cb('#d8eef0', w, 3.5, 0.03, c, y0 + 2.08, zf);
      for (const y of [y0 + 1.08, y0 + 2.86]) mb('#b5bcc2', w, 0.05, 0.08, c, y, zf);
      mb('#b5bcc2', w, 0.06, 0.1, c, y0 + 0.04, zf);
    }
    cb('#d8eef0', p.doorMaxX - p.doorMinX, 0.6, 0.03, (p.doorMinX + p.doorMaxX) / 2, p.top - 0.6, zf);
    mb('#b5bcc2', p.doorMaxX - p.doorMinX, 0.07, 0.12, (p.doorMinX + p.doorMaxX) / 2, y0 + 3.3, zf);
    // 双扇自动感应推拉门见下方「9b. 正门自动感应门」：门扇要滑动，必须用独立网格而不是合批实例。
    sb('#3f454b', 3.2, 0.02, 1.6, -2.5, y0 + 0.014, -24.55);                 // 地垫
    mb('#c7b27a', p.doorMaxX - p.doorMinX, 0.025, 0.12, (p.doorMinX + p.doorMaxX) / 2, y0 + 0.012, zf); // 门槛铜条
    for (const px of [-7.9, 2.9]) {                                          // 门厅两侧绿植
      sb('#3a3f42', 0.52, 0.62, 0.52, px, y0 + 0.31, -24.2);
      sb('#4d5450', 0.56, 0.08, 0.56, px, y0 + 0.64, -24.2);
      push(batch.surf, '#3f7a4a', px, y0 + 1.08, -24.2, 0.62, 0.72, 0.62, 0.2, 0.4);
      push(batch.surf, '#4f8f56', px + 0.18, y0 + 1.42, -24.05, 0.42, 0.5, 0.42, 0.5, 0.1);
      push(batch.surf, '#356b42', px - 0.16, y0 + 1.34, -24.32, 0.4, 0.48, 0.4, -0.3, 0.7);
    }
    exitSign(-2.5, p.top + 0.36, zf + 0.32, 0);
  }

  // =========================================================================
  // 9b. 正门自动感应门 + 安检提示
  // 两扇玻璃推拉门（各 3.4×3.02）关门时在中缝合拢盖住 6.8m 门洞；漫游玩家走到门口
  // （< GYM_AUTO_DOOR_RADIUS）时向两侧滑开停靠在固定玻璃前，离开后自动关上。
  // 门洞两侧玫红色外墙挂「安检提示」牌，门楣内外各一块「自动门」标牌与红外感应器。
  // =========================================================================
  {
    const p = H.portal, zOut = -26.44;
    const leafW = 3.4, leafH = 3.02, travel = 2.55;
    const leafY = y0 + .04 + leafH / 2;
    const closed = { left: p.doorMinX + leafW / 2, right: p.doorMaxX - leafW / 2 };
    const frameMat = new THREE.MeshStandardMaterial({ color: '#b9c0c6', metalness: .62, roughness: .32 });
    const glassMat = new THREE.MeshPhysicalMaterial({ color: '#d8eef0', roughness: .08, metalness: .04, transparent: true, opacity: .32, depthWrite: false, side: THREE.DoubleSide });
    const bandMat = new THREE.MeshBasicMaterial({ color: '#f0c14a', toneMapped: false });
    const sensorMat = new THREE.MeshStandardMaterial({ color: '#15191d', metalness: .4, roughness: .5 });
    const ledMat = new THREE.MeshBasicMaterial({ color: '#5ff09a', toneMapped: false });
    for (const m of [frameMat, glassMat, bandMat, sensorMat, ledMat]) materials.add(m);

    const leafPart = (leaf: THREE.Group, name: string, w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const geo = new THREE.BoxGeometry(w, h, d); geometries.push(geo);
      const mesh = new THREE.Mesh(geo, mat); mesh.name = name; mesh.position.set(x, y, z); mesh.raycast = () => {};
      leaf.add(mesh);
    };
    /** side = -1 西门扇（负 x 一侧）、+1 东门扇；关门时两扇在中缝 x=-2.5 相接。 */
    const makeLeaf = (side: -1 | 1) => {
      const leaf = new THREE.Group();
      leaf.name = side < 0 ? 'gym-auto-door-leaf-left' : 'gym-auto-door-leaf-right';
      leafPart(leaf, `${leaf.name}-glass`, leafW - .14, leafH - .14, .025, 0, 0, 0, glassMat);
      leafPart(leaf, `${leaf.name}-top`, leafW, .07, .05, 0, leafH / 2 - .035, 0, frameMat);
      leafPart(leaf, `${leaf.name}-bottom`, leafW, .09, .05, 0, -leafH / 2 + .045, 0, frameMat);
      leafPart(leaf, `${leaf.name}-stile-a`, .07, leafH, .05, -leafW / 2 + .035, 0, 0, frameMat);
      leafPart(leaf, `${leaf.name}-stile-b`, .07, leafH, .05, leafW / 2 - .035, 0, 0, frameMat);
      // 防撞警示带（离地约 1.1m），关门时两扇拼成通长黄带
      leafPart(leaf, `${leaf.name}-band`, leafW - .14, .085, .012, 0, 1.1 - leafH / 2, 0, bandMat);
      // 拉手靠中缝一侧
      leafPart(leaf, `${leaf.name}-pull`, .035, .9, .07, -side * (leafW / 2 - .1), 1.22 - leafH / 2, -0.045, frameMat);
      leaf.position.set(side < 0 ? closed.left : closed.right, leafY, zOut);
      group.add(leaf);
      return leaf;
    };
    const left = makeLeaf(-1), right = makeLeaf(1);

    // 门楣红外感应器 + 指示灯（门外侧）
    const sensor = new THREE.Mesh(new THREE.BoxGeometry(.4, .1, .12), sensorMat);
    sensor.name = 'gym-auto-door-sensor'; sensor.position.set(-2.5, y0 + 3.2, zOut - .06); sensor.raycast = () => {};
    const ledGeo = new THREE.BoxGeometry(.1, .035, .02); geometries.push(ledGeo);
    const led = new THREE.Mesh(ledGeo, ledMat); led.name = 'gym-auto-door-sensor-led'; led.raycast = () => {};
    led.position.set(0, 0, -.062); sensor.add(led);
    group.add(sensor);

    // 门楣「自动门」标牌（内外双面）
    board('gym-auto-door-sign', '自动门 · 感应开启', (ctx, w, h) => drawAutoDoorSign(ctx, w, h, 'gym'), 720, 150, 2.0, .42, -2.5, 3.62, -26.24, Math.PI);
    board('gym-auto-door-sign-in', '自动门 · 感应开启', (ctx, w, h) => drawAutoDoorSign(ctx, w, h, 'gym'), 720, 150, 2.0, .42, -2.5, 3.62, -26.15, 0);

    // 安检提示牌：门洞两侧玫红色外墙（面向 −Z 来向），宽 2.7m × 高 1.98m
    const notice = SECURITY_NOTICES.gym;
    // 一层外墙外侧还有一层玻璃分格（玻璃竖梃最外到 z≈-26.88），牌示挂在玻璃格栅外侧 z=-26.92，避免被竖梃切开。
    for (const [key, cx] of [['gym-security-notice-left', -12.2], ['gym-security-notice-right', 7.2]] as const) {
      board(key, `${notice.title}：${notice.rules.join(' ')}`, (ctx, w, h) => drawSecurityNotice(ctx, w, h, 'gym'), 900, 660, 3.0, 2.2, cx, y0 + 2.15, -26.92, Math.PI);
    }

    const setOpen = (value: number) => {
      gymDoorOpen = Math.max(0, Math.min(1, value));
      const eased = gymDoorOpen * gymDoorOpen * (3 - 2 * gymDoorOpen);
      left.position.x = closed.left - travel * eased;
      right.position.x = closed.right + travel * eased;
    };
    setOpen(0);
    frontDoorUpdate = (dt: number, px?: number | null, pz?: number | null) => {
      const lx = typeof px === 'number' ? px - GYM_CENTER.x : NaN;
      const lz = typeof pz === 'number' ? pz - GYM_CENTER.z : NaN;
      const near = Number.isFinite(lx) && Number.isFinite(lz) && Math.hypot(lx + 2.5, lz + 26.4) < GYM_AUTO_DOOR_RADIUS;
      const d = Number.isFinite(dt) ? Math.max(0, Math.min(dt, .12)) : 0;
      const target = near ? 1 : 0;
      const speed = near ? 1 / .42 : 1 / .62;
      setOpen(target > gymDoorOpen ? Math.min(target, gymDoorOpen + d * speed) : Math.max(target, gymDoorOpen - d * speed));
    };
  }

  // =========================================================================
  // 9c. 快递站入口：与旁边正门自动感应门同款配置 + 门旁「快递站」字样
  // 体育馆正门（x -8.4..3.4）右侧第一跨玻璃前廊，按用户要求做成和旁边那扇门一样的
  // 自动门配置；门旁挂「快递站」字牌，从足球场 / 漫游到达点方向走来即可看到。
  // =========================================================================
  {
    const c = COURIER_STATION, cx = c.x, zOut = c.z;
    const baseY = y0;                       // 与正门同处三级台阶顶级（0.7）
    const leafW = c.doorWidth / 2, leafH = c.doorHeight, travel = leafW + .02;
    const frameMat = new THREE.MeshStandardMaterial({ color: '#b9c0c6', metalness: .62, roughness: .32 });
    const glassMat = new THREE.MeshPhysicalMaterial({ color: '#d8eef0', roughness: .08, metalness: .04, transparent: true, opacity: .32, depthWrite: false, side: THREE.DoubleSide });
    const bandMat = new THREE.MeshBasicMaterial({ color: '#f0c14a', toneMapped: false });
    const sensorMat = new THREE.MeshStandardMaterial({ color: '#15191d', metalness: .4, roughness: .5 });
    const ledMat = new THREE.MeshBasicMaterial({ color: '#5ff09a', toneMapped: false });
    for (const m of [frameMat, glassMat, bandMat, sensorMat, ledMat]) materials.add(m);

    // 门框、门楣与门槛（静态，进合批）
    mb('#2a2f35', .16, leafH + .34, .3, cx - leafW - .08, baseY + (leafH + .34) / 2, zOut - .02);
    mb('#2a2f35', .16, leafH + .34, .3, cx + leafW + .08, baseY + (leafH + .34) / 2, zOut - .02);
    mb('#2a2f35', c.doorWidth + .32, .18, .3, cx, baseY + leafH + .26, zOut - .02);
    mb('#c7b27a', c.doorWidth, .025, .12, cx, baseY + .012, zOut);

    const leafPart = (leaf: THREE.Group, name: string, w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const geo = new THREE.BoxGeometry(w, h, d); geometries.push(geo);
      const mesh = new THREE.Mesh(geo, mat); mesh.name = name; mesh.position.set(x, y, z); mesh.raycast = () => {};
      leaf.add(mesh);
    };
    /** 关门时两扇在中缝 cx 相接，开门时各向本侧滑开 travel 米。 */
    const makeLeaf = (side: -1 | 1) => {
      const leaf = new THREE.Group();
      leaf.name = side < 0 ? 'courier-auto-door-leaf-left' : 'courier-auto-door-leaf-right';
      leafPart(leaf, `${leaf.name}-glass`, leafW - .14, leafH - .14, .025, 0, 0, 0, glassMat);
      leafPart(leaf, `${leaf.name}-top`, leafW, .07, .05, 0, leafH / 2 - .035, 0, frameMat);
      leafPart(leaf, `${leaf.name}-bottom`, leafW, .09, .05, 0, -leafH / 2 + .045, 0, frameMat);
      leafPart(leaf, `${leaf.name}-stile-a`, .07, leafH, .05, -leafW / 2 + .035, 0, 0, frameMat);
      leafPart(leaf, `${leaf.name}-stile-b`, .07, leafH, .05, leafW / 2 - .035, 0, 0, frameMat);
      leafPart(leaf, `${leaf.name}-band`, leafW - .14, .085, .012, 0, 1.1 - leafH / 2, 0, bandMat);
      leafPart(leaf, `${leaf.name}-pull`, .035, .9, .07, -side * (leafW / 2 - .1), 1.22 - leafH / 2, -.045, frameMat);
      leaf.position.set(side < 0 ? cx - leafW / 2 : cx + leafW / 2, baseY + .04 + leafH / 2, zOut);
      group.add(leaf);
      return leaf;
    };
    const left = makeLeaf(-1), right = makeLeaf(1);

    // 门楣红外感应器 + 指示灯（门外侧，与正门同款）
    const sensor = new THREE.Mesh(new THREE.BoxGeometry(.4, .1, .12), sensorMat);
    geometries.push(sensor.geometry);
    sensor.name = 'courier-auto-door-sensor'; sensor.position.set(cx, baseY + leafH + .38, zOut - .06); sensor.raycast = () => {};
    const led = new THREE.Mesh(new THREE.BoxGeometry(.1, .035, .02), ledMat);
    geometries.push(led.geometry);
    led.name = 'courier-auto-door-sensor-led'; led.position.set(0, 0, -.062); led.raycast = () => {};
    sensor.add(led); group.add(sensor);

    // 门楣「自动门」标牌（内外双面，与正门同款文案）
    board('courier-auto-door-sign', '自动门 · 感应开启', (ctx, w, h) => drawAutoDoorSign(ctx, w, h, 'gym'), 720, 150, 1.8, .38, cx, baseY + leafH + .7, zOut - .14, Math.PI);
    board('courier-auto-door-sign-in', '自动门 · 感应开启', (ctx, w, h) => drawAutoDoorSign(ctx, w, h, 'gym'), 720, 150, 1.8, .38, cx, baseY + leafH + .7, zOut + .05, 0);
    // 门旁「快递站」字牌：面向 −Z 来向，挂在玻璃格栅外侧，避开 x=16.4 的玫红竖梃
    board('courier-station-sign', '快递站', (ctx, w, h) => drawCourierStationSign(ctx, w, h), 960, 300, 2.6, .82, cx + 2.6, baseY + 2.05, zOut - .18, Math.PI);

    const setOpen = (value: number) => {
      courierDoorOpen = Math.max(0, Math.min(1, value));
      const eased = courierDoorOpen * courierDoorOpen * (3 - 2 * courierDoorOpen);
      left.position.x = cx - leafW / 2 - travel * eased;
      right.position.x = cx + leafW / 2 + travel * eased;
    };
    setOpen(0);
    courierDoorUpdate = (dt: number, px?: number | null, pz?: number | null) => {
      const near = typeof px === 'number' && typeof pz === 'number' && Number.isFinite(px) && Number.isFinite(pz)
        && Math.hypot(px - c.worldX, pz - c.worldZ) < COURIER_AUTO_DOOR_RADIUS;
      const d = Number.isFinite(dt) ? Math.max(0, Math.min(dt, .12)) : 0;
      const target = near ? 1 : 0;
      const speed = near ? 1 / .42 : 1 / .62;
      setOpen(target > courierDoorOpen ? Math.min(target, courierDoorOpen + d * speed) : Math.max(target, courierDoorOpen - d * speed));
    };
  }

  // 正门与快递站两处自动门共用一次每帧更新，配置、开合速度与触发半径保持一致。
  gymDoorUpdate = (dt: number, px?: number | null, pz?: number | null) => {
    frontDoorUpdate(dt, px, pz);
    courierDoorUpdate(dt, px, pz);
  };

  // =========================================================================
  // 10. 合并为少量 InstancedMesh（自发光补光，不向场景添加额外灯光）
  // =========================================================================
  const boxGeo = new THREE.BoxGeometry(1, 1, 1); geometries.push(boxGeo);
  const stoneGeo = new THREE.CylinderGeometry(0.15, 0.16, 0.11, 16); geometries.push(stoneGeo);
  /**
   * 室内补光：把实例色（vColor）的一部分直接叠加到自发光项上，相当于烘焙环境光。
   * 这样馆内白天黑夜都保持通透明亮，又不必往场景里加 PointLight —— 少一盏灯，全校园
   * 所有标准材质就少一次逐像素循环，手机端与无头渲染都轻得多。
   */
  function selfLit(material: THREE.MeshStandardMaterial, factor: number) {
    material.onBeforeCompile = shader => {
      shader.fragmentShader = `uniform float uGymSelfLight;\n${shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += vColor.rgb * uGymSelfLight;`,
      )}`;
      shader.uniforms.uGymSelfLight = { value: factor };
    };
    material.customProgramCacheKey = () => `gym-self-lit-${factor}`;
    return material;
  }
  const surfMat = selfLit(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .88, metalness: 0 }), .42);
  const seatMat = selfLit(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .5, metalness: 0 }), .4);
  const metalMat = selfLit(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .46, metalness: .42 }), .3);
  const glowMat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: '#e4f3f4', roughness: .08, metalness: 0, transparent: true, opacity: .16, depthWrite: false, side: THREE.DoubleSide });
  for (const material of [surfMat, seatMat, metalMat, glowMat, glassMat]) materials.add(material);

  function instanced(name: string, geometry: THREE.BufferGeometry, material: THREE.Material, items: Item[], order = 0) {
    if (!items.length) return null;
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    mesh.name = name;
    for (let i = 0; i < items.length; i++) {
      mesh.setMatrixAt(i, items[i].matrix);
      mesh.setColorAt(i, items[i].color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.castShadow = false; mesh.receiveShadow = false; mesh.raycast = () => {};
    if (order) mesh.renderOrder = order;
    group.add(mesh);
    return mesh;
  }
  instanced('gym-interior-surfaces', boxGeo, surfMat, batch.surf);
  instanced('gym-interior-seats', boxGeo, seatMat, batch.seat);
  instanced('gym-interior-steel', boxGeo, metalMat, batch.metal);
  instanced('gym-interior-lights', boxGeo, glowMat, batch.glow);
  instanced('gym-interior-glass', boxGeo, glassMat, batch.glass, 3);
  instanced('gym-interior-windows-upper', winGeo, winUpperMat, upperPanes);
  instanced('gym-interior-windows-lower', winGeo, winLowerMat, lowerPanes);
  // 旱地冰壶：圆柱壶身 + 彩色手柄
  if (stoneSpecs.length) {
    const body = new THREE.InstancedMesh(stoneGeo, metalMat, stoneSpecs.length);
    body.name = 'gym-curling-stones';
    const handle = new THREE.InstancedMesh(boxGeo, surfMat, stoneSpecs.length);
    handle.name = 'gym-curling-handles';
    stoneSpecs.forEach((stone, i) => {
      dummy.position.set(stone.x, y0 + 0.075, stone.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      body.setMatrixAt(i, dummy.matrix); body.setColorAt(i, tint.set('#9a9ea3').clone());
      dummy.position.set(stone.x, y0 + 0.17, stone.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(0.12, 0.09, 0.12); dummy.updateMatrix();
      handle.setMatrixAt(i, dummy.matrix); handle.setColorAt(i, tint.set(stone.color).clone());
    });
    for (const mesh of [body, handle]) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; mesh.raycast = () => {}; group.add(mesh); }
  }

  // 室内照明：LED 灯带本身是自发光体（gym-interior-lights），墙面 / 座椅 / 钢构由
  // selfLit() 的实例色自发光提亮；夜间只压暗窗带，馆内亮度不变。
  group.userData.stats = {
    items: batch.surf.length + batch.seat.length + batch.metal.length + batch.glow.length + batch.glass.length,
    seats: batch.seat.length / 2,
    banners: group.children.filter(child => child.userData.signboard).length,
    windows: upperPanes.length + lowerPanes.length,
    lights: batch.glow.length,
  };

  return {
    group,
    updateEntrance(dt: number, px?: number | null, pz?: number | null) { gymDoorUpdate(dt, px, pz); },
    get entranceOpen() { return gymDoorOpen; },
    get courierOpen() { return courierDoorOpen; },
    setNight(strength: number) {
      const k = Math.max(0, Math.min(1, strength));
      winUpperMat.color.setScalar(1 - 0.62 * k);
      winLowerMat.color.setScalar(1 - 0.62 * k);
      glassMat.opacity = .16 + .08 * k;
    },
    dispose() {
      textures.forEach(texture => texture.dispose());
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(material => material.dispose());
      group.clear();
    },
  };
}
