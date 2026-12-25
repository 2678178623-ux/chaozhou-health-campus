import * as T from 'three';

/**
 * 校门口 / 校名石校门 · 入校安检与闸机通道 + 门区路灯
 *
 * 两处校门各有一套「入校安检通道」：
 *   入口（本地 +X）→ 三联不锈钢翼闸（两条通道，靠近时自动开翼并亮绿灯）
 *   → 行李 X 光安检机（一条通道，含传送带、铅帘、托盘与操作员屏）
 *   → 通过式安检门（另一条通道，门楣「安全检查」）。
 * 通道两侧是不锈钢护栏，入口旁立「入校安检通道」须知牌。
 * 门区另设莲花球路灯，夜间自发光并在地面投出暖色光晕（不新增点光源）。
 *
 * 所有几何均为程序化 Box/Cylinder/Sphere + Canvas 贴图，不加载外部资源；
 * 仅依赖 Three 与 Canvas 2D（无 Canvas 时退化为纯色牌面），可在 Node 单测中构建。
 */

export type GateSecurityId = 'main-gate' | 'gate';

export interface GateCheckpointSpec {
  id: GateSecurityId;
  label: string;
  /** 通道中心（本地原点）在世界坐标中的位置。 */
  x: number;
  z: number;
  /** 绕 Y 轴朝向：本地 +X 为进校方向（入口在 +X 一侧）。 */
  yaw: number;
  ground: number;
}

export interface GateLampSpec {
  id: string;
  gate: GateSecurityId;
  label: string;
  x: number;
  z: number;
  ground: number;
  /** 灯臂朝向（绕 Y 轴）；默认灯臂沿本地 X 向两侧展开。 */
  yaw: number;
}

/**
 * 牌楼校门：门洞北侧前庭（门卫房以北、圣诞树与打卡牌以西、北侧门柱以东），
 * 进校人流自东侧前庭进入闸机、过安检后从门洞北侧步行道入校。
 * 校名石校门：校名石西南侧广场（车道与摆渡车停靠位以西、校名石绿化带以南），
 * 进校人流自南侧广场向北依次过闸机与安检后走向校门。
 */
export const GATE_CHECKPOINTS: readonly GateCheckpointSpec[] = [
  { id: 'main-gate', label: '牌楼校门', x: 346, z: -112.5, yaw: 0, ground: 0.19 },
  { id: 'gate', label: '校名石校门', x: -287.6, z: 333.6, yaw: -Math.PI / 2, ground: 0.21 },
];

/** 门区路灯：牌楼校门 4 盏（门洞南北次间各 1、安检通道入口两角各 1），校名石校门 4 盏。 */
export const GATE_LAMPS: readonly GateLampSpec[] = [
  { id: 'main-gate-south-bay', gate: 'main-gate', label: '牌楼校门 · 南次间', x: 342, z: -143.6, ground: 0.19, yaw: Math.PI / 2 },
  { id: 'main-gate-north-bay', gate: 'main-gate', label: '牌楼校门 · 北次间', x: 342, z: -105.3, ground: 0.19, yaw: Math.PI / 2 },
  { id: 'main-gate-checkpoint-south', gate: 'main-gate', label: '牌楼校门 · 安检通道南口', x: 350.7, z: -115.9, ground: 0.19, yaw: 0 },
  { id: 'main-gate-checkpoint-north', gate: 'main-gate', label: '牌楼校门 · 安检通道北口', x: 350.7, z: -108.4, ground: 0.19, yaw: 0 },
  { id: 'gate-checkpoint-south-east', gate: 'gate', label: '校名石校门 · 安检通道东南', x: -284.3, z: 338.2, ground: 0.21, yaw: 0 },
  { id: 'gate-checkpoint-south-west', gate: 'gate', label: '校名石校门 · 安检通道西南', x: -291, z: 338.2, ground: 0.21, yaw: 0 },
  { id: 'gate-checkpoint-north', gate: 'gate', label: '校名石校门 · 安检通道北口', x: -285, z: 328.2, ground: 0.21, yaw: Math.PI / 2 },
  { id: 'gate-plaza-east', gate: 'gate', label: '校名石校门 · 入口广场', x: -264.6, z: 341.6, ground: 0.16, yaw: 0 },
];

/** 通道尺寸（本地坐标：X 为进校方向，Z 为并排通道方向）。测试与布点共用。 */
export const CHECKPOINT_LAYOUT = {
  pad: { width: 5.7, depth: 4.9, top: 0.02 },
  /** 两条通道中心线的 Z 坐标（本地）。 */
  laneZ: 0.825,
  /** 三联闸机机箱的 Z 坐标：-1.65 / 0 / +1.65。 */
  cabinetZ: [-1.65, 0, 1.65],
  cabinet: { length: 1.42, width: 0.3, top: 1.06 },
  turnstileX: 1.35,
  securityX: -1.25,
  railZ: 1.9,
  arch: { width: 1.18, height: 2.93 },
  xray: { beltLength: 2.9, bodyLength: 1.95, beltTop: 0.8 },
} as const;

/** 玩家进入该半径（距闸机中线）时翼门打开、指示灯转绿。 */
export const GATE_OPEN_RADIUS = 7;

export const LAMP_HEIGHT = 7.6;
export const LAMP_GLOW_RADIUS = 5.4;

export function checkpointFootprint(spec: GateCheckpointSpec) {
  const c = Math.abs(Math.cos(spec.yaw)), s = Math.abs(Math.sin(spec.yaw));
  const halfX = CHECKPOINT_LAYOUT.pad.width / 2, halfZ = CHECKPOINT_LAYOUT.pad.depth / 2;
  const ex = halfX * c + halfZ * s, ez = halfX * s + halfZ * c;
  return { minX: spec.x - ex, maxX: spec.x + ex, minZ: spec.z - ez, maxZ: spec.z + ez };
}

function checkpointLocalToWorld(spec: GateCheckpointSpec, lx: number, lz: number): [number, number] {
  const c = Math.cos(spec.yaw), s = Math.sin(spec.yaw);
  return [spec.x + lx * c + lz * s, spec.z - lx * s + lz * c];
}

type Ctx = CanvasRenderingContext2D;

function canvasTexture(width: number, height: number, draw: (g: Ctx, w: number, h: number) => void): T.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  let g: Ctx | null = null;
  try { g = canvas.getContext('2d'); } catch { /* 结构测试没有 Canvas 2D */ }
  if (!g) return null;
  draw(g, width, height);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const FONT = '"Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif';

/** 深蓝底白字的金属牌面（门楣 / 机顶标牌）。 */
function drawPlate(g: Ctx, w: number, h: number, text: string, sub = '') {
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#1b4f7c');
  bg.addColorStop(1, '#123a5c');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#f2c14e';
  g.lineWidth = Math.max(4, h * 0.035);
  g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.font = `700 ${Math.round(h * (sub ? 0.5 : 0.58))}px ${FONT}`;
  g.fillText(text, w / 2, h * (sub ? 0.4 : 0.5));
  if (sub) {
    g.fillStyle = '#f5d27a';
    g.font = `700 ${Math.round(h * 0.2)}px ${FONT}`;
    g.fillText(sub, w / 2, h * 0.76);
  }
}

/** 入口须知牌：标题 + 盾牌 + 三条提示 + 底部警示。 */
function drawGuideBoard(g: Ctx, w: number, h: number) {
  g.fillStyle = '#f2f4f1';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#14395c';
  g.fillRect(0, 0, w, h * 0.29);
  g.fillStyle = '#f2c14e';
  g.fillRect(0, h * 0.29, w, 8);
  g.strokeStyle = '#14395c';
  g.lineWidth = 8;
  g.strokeRect(4, 4, w - 8, h - 8);

  // 盾牌徽记
  const sx = 78, sy = h * 0.145, r = 46;
  g.fillStyle = '#f2c14e';
  g.beginPath();
  g.moveTo(sx, sy - r);
  g.lineTo(sx + r * 0.86, sy - r * 0.62);
  g.lineTo(sx + r * 0.78, sy + r * 0.18);
  g.quadraticCurveTo(sx + r * 0.6, sy + r * 0.78, sx, sy + r * 1.04);
  g.quadraticCurveTo(sx - r * 0.6, sy + r * 0.78, sx - r * 0.78, sy + r * 0.18);
  g.lineTo(sx - r * 0.86, sy - r * 0.62);
  g.closePath();
  g.fill();
  g.strokeStyle = '#14395c';
  g.lineWidth = 10;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(sx - 20, sy);
  g.lineTo(sx - 5, sy + 16);
  g.lineTo(sx + 22, sy - 15);
  g.stroke();

  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#ffffff';
  g.font = `700 78px ${FONT}`;
  g.fillText('入校安检通道', 142, h * 0.145 + 26);
  g.fillStyle = '#f5d27a';
  g.font = `700 26px ${FONT}`;
  g.fillText('SECURITY CHECK · 请依次通过', 146, h * 0.225);

  const lines = ['请主动接受安全检查', '随身箱包请放入安检机', '请有序刷卡通过闸机'];
  lines.forEach((line, index) => {
    const y = h * 0.42 + index * h * 0.125;
    g.fillStyle = '#14395c';
    g.beginPath();
    g.arc(78, y - 15, 27, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.font = `700 32px ${FONT}`;
    g.fillText(String(index + 1), 78, y - 3);
    g.textAlign = 'left';
    g.fillStyle = '#1d2a33';
    g.font = `700 46px ${FONT}`;
    g.fillText(line, 124, y);
  });

  g.fillStyle = '#14395c';
  g.fillRect(24, h * 0.845, w - 48, h * 0.125);
  g.fillStyle = '#ffe9a8';
  g.textAlign = 'center';
  g.font = `700 30px ${FONT}`;
  g.fillText('严禁携带易燃易爆、管制刀具等危险品入校', w / 2, h * 0.915);
  g.textAlign = 'left';
}

/** 安检机操作台屏幕：深蓝底 + 橙色行李轮廓与绿色内衬线条。 */
function drawMonitor(g: Ctx, w: number, h: number) {
  g.fillStyle = '#071a2c';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#103752';
  g.lineWidth = 1;
  for (let x = 0; x < w; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  for (let y = 0; y < h; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  // 扫描线
  const scanX = w * 0.62;
  g.fillStyle = 'rgba(110,220,255,.22)';
  g.fillRect(scanX, 0, 10, h);
  // 行李箱轮廓
  g.strokeStyle = '#ffb347';
  g.lineWidth = 5;
  g.strokeRect(w * 0.2, h * 0.34, w * 0.5, h * 0.44);
  g.beginPath();
  g.arc(w * 0.45, h * 0.34, 16, Math.PI, 0);
  g.stroke();
  // 箱内物品
  g.strokeStyle = '#5fe0a6';
  g.lineWidth = 4;
  g.strokeRect(w * 0.26, h * 0.44, w * 0.16, h * 0.24);
  g.strokeStyle = '#61c9ff';
  g.beginPath();
  g.arc(w * 0.56, h * 0.54, 15, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = '#ffd166';
  g.strokeRect(w * 0.5, h * 0.62, w * 0.14, h * 0.1);
  // 状态条
  g.fillStyle = '#0e2c44';
  g.fillRect(0, 0, w, 22);
  g.fillStyle = '#5fe0a6';
  g.fillRect(8, 7, 46, 8);
  g.fillStyle = '#9fd8ee';
  g.font = `700 13px ${FONT}`;
  g.fillText('X-RAY · LIVE', 64, 16);
}

/** 取反/复用材质集合。 */
interface Palette {
  steel: T.MeshStandardMaterial;
  steelDark: T.MeshStandardMaterial;
  navy: T.MeshStandardMaterial;
  ivory: T.MeshStandardMaterial;
  slate: T.MeshStandardMaterial;
  rubber: T.MeshStandardMaterial;
  pad: T.MeshStandardMaterial;
  edge: T.MeshStandardMaterial;
  yellow: T.MeshStandardMaterial;
  accent: T.MeshStandardMaterial;
  glass: T.MeshPhysicalMaterial;
  tray: T.MeshStandardMaterial;
  screen: T.MeshStandardMaterial;
  nfc: T.MeshStandardMaterial;
  status: T.MeshStandardMaterial;
  archStatus: T.MeshStandardMaterial;
  scannerStatus: T.MeshStandardMaterial;
}

function makePalette(): Palette {
  return {
    steel: new T.MeshStandardMaterial({ color: '#b9c2c6', metalness: .55, roughness: .34 }),
    steelDark: new T.MeshStandardMaterial({ color: '#36434c', metalness: .45, roughness: .46 }),
    navy: new T.MeshStandardMaterial({ color: '#164766', metalness: .22, roughness: .5 }),
    ivory: new T.MeshStandardMaterial({ color: '#eceee8', roughness: .62 }),
    slate: new T.MeshStandardMaterial({ color: '#222c34', roughness: .56 }),
    rubber: new T.MeshStandardMaterial({ color: '#1a2025', roughness: .92 }),
    pad: new T.MeshStandardMaterial({ color: '#b7b5aa', roughness: .9 }),
    edge: new T.MeshStandardMaterial({ color: '#ece8d9', roughness: .74 }),
    yellow: new T.MeshStandardMaterial({ color: '#e8c14a', roughness: .68 }),
    accent: new T.MeshStandardMaterial({ color: '#e8b54a', metalness: .32, roughness: .42 }),
    glass: new T.MeshPhysicalMaterial({ color: '#bfe4ea', roughness: .1, metalness: .05, transparent: true, opacity: .42, depthWrite: false, side: T.DoubleSide }),
    tray: new T.MeshStandardMaterial({ color: '#58798a', roughness: .62 }),
    screen: new T.MeshStandardMaterial({ color: '#123853', emissive: '#1d6ea8', emissiveIntensity: .5, roughness: .3 }),
    nfc: new T.MeshStandardMaterial({ color: '#2e8fd6', emissive: '#1c6fb4', emissiveIntensity: .8, roughness: .35 }),
    status: new T.MeshStandardMaterial({ color: '#f2b84a', emissive: '#96590f', emissiveIntensity: 1, roughness: .4 }),
    archStatus: new T.MeshStandardMaterial({ color: '#f2b84a', emissive: '#96590f', emissiveIntensity: 1, roughness: .4 }),
    scannerStatus: new T.MeshStandardMaterial({ color: '#4be18b', emissive: '#0d8f58', emissiveIntensity: 1.1, roughness: .4 }),
  };
}

function setStatus(material: T.MeshStandardMaterial, open: boolean, pulse: number, idleColor: string, idleEmissive: string) {
  if (open) {
    material.color.set('#4be18b');
    material.emissive.set('#0c8b57');
    material.emissiveIntensity = 1.05 + pulse * .35;
  } else {
    material.color.set(idleColor);
    material.emissive.set(idleEmissive);
    material.emissiveIntensity = .95;
  }
}

interface Checkpoint {
  spec: GateCheckpointSpec;
  group: T.Group;
  palette: Palette;
  wings: { pivot: T.Group; sign: 1 | -1 }[];
  entry: { x: number; z: number };
  open: number;
}

function buildCheckpoint(spec: GateCheckpointSpec, reducedMotion: boolean, textures: Set<T.Texture>): Checkpoint {
  const L = CHECKPOINT_LAYOUT;
  const M = makePalette();
  const group = new T.Group();
  group.name = `gate-security-checkpoint-${spec.id}`;
  group.position.set(spec.x, spec.ground, spec.z);
  group.rotation.y = spec.yaw;

  const add = (geometry: T.BufferGeometry, material: T.Material, name: string, x: number, y: number, z: number,
    opts: { cast?: boolean; receive?: boolean; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number } = {}) => {
    const mesh = new T.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    if (opts.rx) mesh.rotation.x = opts.rx;
    if (opts.ry) mesh.rotation.y = opts.ry;
    if (opts.rz) mesh.rotation.z = opts.rz;
    if (opts.sx !== undefined || opts.sy !== undefined || opts.sz !== undefined) mesh.scale.set(opts.sx ?? 1, opts.sy ?? 1, opts.sz ?? 1);
    mesh.castShadow = opts.cast ?? true;
    mesh.receiveShadow = opts.receive ?? true;
    group.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number) => new T.BoxGeometry(w, h, d);
  const T0 = L.pad.top;

  // ---------- 通道地台 ----------
  add(box(L.pad.width, 0.24, L.pad.depth), M.pad, 'checkpoint-pad', 0, -0.10, 0, { cast: false });
  for (const side of [-1, 1]) {
    add(box(L.pad.width - 0.14, 0.016, 0.07), M.edge, 'checkpoint-pad-edge', 0, T0 + 0.008, side * (L.pad.depth / 2 - 0.11), { cast: false });
    add(box(0.07, 0.016, L.pad.depth - 0.14), M.edge, 'checkpoint-pad-edge', side * (L.pad.width / 2 - 0.11), T0 + 0.008, 0, { cast: false });
    // 每条通道入口的黄色等候线
    add(box(0.1, 0.014, 1.22), M.yellow, 'checkpoint-wait-line', 2.36, T0 + 0.007, side * L.laneZ, { cast: false });
  }

  // ---------- 三联翼闸 ----------
  const TX = L.turnstileX;
  L.cabinetZ.forEach((cz, index) => {
    add(box(L.cabinet.length + 0.04, 0.08, L.cabinet.width + 0.04), M.steelDark, `turnstile-kick-${index}`, TX, T0 + 0.04, cz);
    add(box(L.cabinet.length, 0.88, L.cabinet.width), M.steel, `turnstile-cabinet-${index}`, TX, T0 + 0.52, cz);
    add(box(L.cabinet.length + 0.02, 0.08, L.cabinet.width + 0.04), M.slate, `turnstile-cap-${index}`, TX, T0 + 1.0, cz);
    // 顶面状态灯条
    const strip = add(box(0.46, 0.026, 0.07), M.status, `turnstile-status-${index}`, TX - 0.2, T0 + 1.053, cz, { cast: false });
    strip.userData.role = 'status';
    // 刷卡区（进口一侧）
    add(box(0.34, 0.03, 0.24), M.slate, `turnstile-reader-${index}`, TX + 0.4, T0 + 1.052, cz);
    add(new T.CylinderGeometry(0.072, 0.072, 0.012, 18), M.nfc, `turnstile-nfc-${index}`, TX + 0.4, T0 + 1.072, cz, { cast: false });
    // 机箱侧面玻璃窗
    for (const side of [-1, 1]) {
      add(box(0.86, 0.34, 0.012), M.slate, `turnstile-panel-${index}`, TX, T0 + 0.62, cz + side * (L.cabinet.width / 2 + 0.002), { cast: false });
    }
  });

  // 翼门：每条通道两片，铰接在两侧机箱内侧（机箱内侧面 z=±0.15 / ±1.5）
  const wings: { pivot: T.Group; sign: 1 | -1 }[] = [];
  const wingGeometry = box(0.042, 0.54, 0.64);
  const wingCap = box(0.05, 0.05, 0.64);
  const hingeGeometry = new T.CylinderGeometry(0.045, 0.045, 0.66, 10);
  const wingHalf = L.laneZ - L.cabinet.width / 2; // 机箱内侧面到通道中心 0.675
  for (const lane of [-1, 1]) {
    const laneCenter = lane * L.laneZ;
    for (const side of [-1, 1]) {
      // side=+1：铰接在靠外侧（|z| 较大）机箱的内侧面，翼片朝通道中心（-side）伸出
      const hingeZ = laneCenter + side * wingHalf;
      const pivot = new T.Group();
      pivot.name = `turnstile-wing-${lane > 0 ? 'pos' : 'neg'}-${side > 0 ? 'outer' : 'inner'}`;
      pivot.position.set(TX - 0.52, T0 + 0.76, hingeZ);
      const extend = -side as 1 | -1;
      const glass = new T.Mesh(wingGeometry, M.glass);
      glass.name = 'wing-glass';
      glass.position.set(0, 0, extend * 0.325);
      glass.castShadow = false;
      const cap = new T.Mesh(wingCap, M.steel);
      cap.name = 'wing-cap';
      cap.position.set(0, 0.29, extend * 0.325);
      const hinge = new T.Mesh(hingeGeometry, M.steel);
      hinge.name = 'wing-hinge';
      hinge.castShadow = true;
      pivot.add(glass, cap, hinge);
      group.add(pivot);
      wings.push({ pivot, sign: extend });
    }
  }

  // ---------- 不锈钢护栏 ----------
  for (const side of [-1, 1]) {
    const rail = new T.Group();
    rail.name = side > 0 ? 'checkpoint-rail-pos-z' : 'checkpoint-rail-neg-z';
    const z = side * L.railZ;
    for (const x of [-2.45, -0.85, 0.75, 2.35]) {
      const post = new T.Mesh(new T.CylinderGeometry(0.036, 0.04, 0.96, 10), M.steel);
      post.name = 'checkpoint-rail-post';
      post.position.set(x, T0 + 0.48, z);
      post.castShadow = true;
      const cap = new T.Mesh(new T.SphereGeometry(0.052, 10, 8), M.steel);
      cap.position.set(x, T0 + 0.99, z);
      rail.add(post, cap);
    }
    for (const y of [0.98, 0.58, 0.18]) {
      const bar = new T.Mesh(box(4.8, 0.055, 0.055), M.steel);
      bar.name = 'checkpoint-rail-bar';
      bar.position.set(-0.05, T0 + y, z);
      bar.castShadow = true;
      rail.add(bar);
    }
    group.add(rail);
  }

  // ---------- 通过式安检门（+Z 通道） ----------
  const SX = L.securityX;
  const archZ = L.laneZ;
  const arch = new T.Group();
  arch.name = 'metal-detector';
  const uprightH = 2.56;
  const archPart = (geometry: T.BufferGeometry, material: T.Material, name: string, x: number, y: number, z: number, cast = true) => {
    const mesh = new T.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    arch.add(mesh);
    return mesh;
  };
  archPart(box(0.5, 0.05, 1.24), M.steelDark, 'metal-detector-base', SX, T0 + 0.025, archZ);
  for (const side of [-1, 1]) {
    archPart(box(0.44, uprightH, 0.17), M.navy, 'metal-detector-upright', SX, T0 + 0.05 + uprightH / 2, archZ + side * 0.505);
    archPart(box(0.02, 2.2, 0.1), M.accent, 'metal-detector-trim', SX + 0.228, T0 + 1.33, archZ + side * 0.505, false);
    archPart(box(0.08, 1.9, 0.022), M.archStatus, 'metal-detector-led', SX, T0 + 1.33, archZ + side * 0.412, false);
    archPart(box(0.44, 0.1, 0.19), M.steelDark, 'metal-detector-foot', SX, T0 + 0.07, archZ + side * 0.505);
  }
  archPart(box(0.47, 0.28, 1.26), M.navy, 'metal-detector-lintel', SX, T0 + 0.05 + uprightH + 0.14, archZ);
  archPart(box(0.49, 0.04, 1.28), M.accent, 'metal-detector-lintel-trim', SX, T0 + 0.05 + uprightH + 0.3, archZ);
  archPart(new T.CylinderGeometry(0.085, 0.1, 0.07, 14), M.steelDark, 'metal-detector-beacon-base', SX, T0 + 0.05 + uprightH + 0.355, archZ);
  archPart(new T.SphereGeometry(0.08, 14, 10), M.archStatus, 'metal-detector-beacon', SX, T0 + 0.05 + uprightH + 0.43, archZ, false);
  archPart(box(0.34, 0.02, 0.98), M.rubber, 'metal-detector-threshold', SX, T0 + 0.012, archZ, false);

  const lintelY = T0 + 0.05 + uprightH + 0.14;
  const lintelTexture = canvasTexture(512, 144, (g, w, h) => drawPlate(g, w, h, '安全检查', 'SECURITY CHECK'));
  if (lintelTexture) textures.add(lintelTexture);
  const lintelMat = new T.MeshStandardMaterial({ color: lintelTexture ? '#ffffff' : '#164766', roughness: .5, ...(lintelTexture ? { map: lintelTexture } : {}) });
  group.userData.extraMaterials = [...(group.userData.extraMaterials ?? []), lintelMat];
  for (const side of [-1, 1]) {
    const sign = archPart(new T.PlaneGeometry(0.7, 0.195), lintelMat, side > 0 ? 'metal-detector-sign-front' : 'metal-detector-sign-back', SX + side * 0.237, lintelY, archZ, false);
    sign.rotation.y = side * Math.PI / 2;
    sign.castShadow = false;
  }
  group.add(arch);

  // ---------- 行李 X 光安检机（-Z 通道） ----------
  const xrayZ = -L.laneZ;
  const xray = new T.Group();
  xray.name = 'xray-scanner';
  const xrayPart = (geometry: T.BufferGeometry, material: T.Material, name: string, x: number, y: number, z: number, cast = true, rx = 0) => {
    const mesh = new T.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    if (rx) mesh.rotation.x = rx;
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    xray.add(mesh);
    return mesh;
  };
  xrayPart(box(2.34, 0.12, 0.88), M.steelDark, 'xray-frame', SX, T0 + 0.06, xrayZ);
  xrayPart(box(1.95, 1.2, 0.84), M.ivory, 'xray-housing', SX, T0 + 0.72, xrayZ);
  xrayPart(box(1.99, 0.13, 0.88), M.navy, 'xray-top-cover', SX, T0 + 1.385, xrayZ);
  xrayPart(box(1.97, 0.045, 0.86), M.accent, 'xray-top-trim', SX, T0 + 1.3, xrayZ, false);
  // 机内通道口与铅帘
  for (const side of [-1, 1]) {
    xrayPart(box(0.035, 0.52, 0.58), M.rubber, 'xray-tunnel', SX + side * 0.985, T0 + 1.04, xrayZ, false);
    for (let i = 0; i < 5; i++) {
      xrayPart(box(0.02, 0.5, 0.104), i % 2 ? M.slate : M.rubber, 'xray-lead-curtain', SX + side * 1.006, T0 + 1.04, xrayZ - 0.24 + i * 0.12, false);
    }
  }
  // 传送带、边梁、支腿与滚筒
  xrayPart(box(L.xray.beltLength, 0.06, 0.56), M.rubber, 'xray-belt', SX, T0 + 0.75, xrayZ);
  for (const side of [-1, 1]) {
    xrayPart(box(L.xray.beltLength + 0.02, 0.08, 0.04), M.steel, 'xray-belt-rail', SX, T0 + 0.755, xrayZ + side * 0.3);
    for (const dx of [-1.34, 1.34]) xrayPart(box(0.07, 0.7, 0.07), M.steelDark, 'xray-leg', SX + dx, T0 + 0.35, xrayZ + side * 0.24);
  }
  for (const dx of [-1.41, 1.41]) xrayPart(new T.CylinderGeometry(0.07, 0.07, 0.56, 14), M.steel, 'xray-roller', SX + dx, T0 + 0.75, xrayZ, true, Math.PI / 2);
  // 机顶「行李安检」牌（进出双面）
  const xrayTexture = canvasTexture(512, 128, (g, w, h) => drawPlate(g, w, h, '行李安检', 'X-RAY BAGGAGE CHECK'));
  if (xrayTexture) textures.add(xrayTexture);
  const xrayMat = new T.MeshStandardMaterial({ color: xrayTexture ? '#ffffff' : '#164766', roughness: .5, ...(xrayTexture ? { map: xrayTexture } : {}) });
  group.userData.extraMaterials = [...(group.userData.extraMaterials ?? []), xrayMat];
  for (const side of [-1, 1]) {
    const sign = xrayPart(new T.PlaneGeometry(0.6, 0.11), xrayMat, side > 0 ? 'xray-sign-front' : 'xray-sign-back', SX + side * 0.998, T0 + 1.385, xrayZ, false);
    sign.rotation.y = side * Math.PI / 2;
  }
  // 电离辐射警示牌（黄色小方牌）
  xrayPart(box(0.016, 0.14, 0.14), M.yellow, 'xray-radiation-label', SX + 0.985, T0 + 1.2, xrayZ + 0.33, false);
  xrayPart(box(0.02, 0.075, 0.075), M.slate, 'xray-radiation-glyph', SX + 0.992, T0 + 1.2, xrayZ + 0.33, false);
  // 机顶运行灯
  xrayPart(new T.CylinderGeometry(0.07, 0.08, 0.11, 12), M.steelDark, 'xray-beacon-base', SX - 0.55, T0 + 1.505, xrayZ);
  xrayPart(new T.SphereGeometry(0.075, 12, 10), M.scannerStatus, 'xray-beacon', SX - 0.55, T0 + 1.585, xrayZ, false);
  // 入口传送带上的置物筐
  xrayPart(box(0.42, 0.09, 0.34), M.tray, 'xray-tray', SX + 1.2, T0 + 0.825, xrayZ);
  xrayPart(box(0.35, 0.022, 0.26), M.rubber, 'xray-tray-inset', SX + 1.2, T0 + 0.878, xrayZ, false);
  // 操作员屏（挂在通道外侧立柱上，屏幕朝入口）
  xrayPart(new T.CylinderGeometry(0.035, 0.04, 1.34, 10), M.steelDark, 'xray-monitor-post', SX - 0.35, T0 + 0.67, xrayZ - 0.65);
  xrayPart(box(0.06, 0.32, 0.46), M.slate, 'xray-monitor', SX - 0.35, T0 + 1.48, xrayZ - 0.65);
  const screenTexture = canvasTexture(256, 192, drawMonitor);
  if (screenTexture) textures.add(screenTexture);
  const screenMat = new T.MeshStandardMaterial({
    color: screenTexture ? '#ffffff' : '#123853', emissive: '#2a7fb8', emissiveIntensity: .45, roughness: .32,
    ...(screenTexture ? { map: screenTexture } : {}),
  });
  group.userData.extraMaterials = [...(group.userData.extraMaterials ?? []), screenMat];
  const screenPlane = xrayPart(new T.PlaneGeometry(0.42, 0.28), screenMat, 'xray-monitor-screen', SX - 0.35 + 0.032, T0 + 1.48, xrayZ - 0.65, false);
  screenPlane.rotation.y = Math.PI / 2;
  group.add(xray);

  // ---------- 入口须知牌 ----------
  const guide = new T.Group();
  guide.name = 'guide-board';
  guide.position.set(2.28, T0, 2.02);
  const guideTexture = canvasTexture(512, 688, drawGuideBoard);
  if (guideTexture) textures.add(guideTexture);
  const guideMat = new T.MeshStandardMaterial({ color: guideTexture ? '#ffffff' : '#14395c', roughness: .56, ...(guideTexture ? { map: guideTexture } : {}) });
  group.userData.extraMaterials = [...(group.userData.extraMaterials ?? []), guideMat];
  const gPart = (geometry: T.BufferGeometry, material: T.Material, name: string, x: number, y: number, z: number, ry = 0) => {
    const mesh = new T.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    guide.add(mesh);
    return mesh;
  };
  gPart(box(0.6, 0.05, 0.1), M.steelDark, 'guide-foot', 0, 0.025, 0.24);
  gPart(box(0.6, 0.05, 0.1), M.steelDark, 'guide-foot', 0, 0.025, -0.24);
  for (const side of [-1, 1]) gPart(box(0.06, 1.62, 0.06), M.steelDark, 'guide-post', 0.02, 0.83, side * 0.36);
  gPart(box(0.07, 1.04, 0.78), M.steelDark, 'guide-panel', 0.045, 1.07, 0);
  const guideFace = gPart(new T.PlaneGeometry(0.72, 0.98), guideMat, 'guide-board-face', 0.083, 1.07, 0, Math.PI / 2);
  guideFace.castShadow = false;
  gPart(box(0.05, 0.05, 0.8), M.accent, 'guide-top-trim', 0.045, 1.61, 0);
  group.add(guide);

  const [ex, ez] = checkpointLocalToWorld(spec, L.turnstileX, 0);
  return { spec, group, palette: M, wings, entry: { x: ex, z: ez }, open: 0 };
}

/** 更新单套通道的翼门 / 指示灯。 */
function updateCheckpoint(cp: Checkpoint, player: { x: number; z: number } | null, dt: number, time: number, reducedMotion: boolean) {
  const dx = (player?.x ?? 1e9) - cp.entry.x, dz = (player?.z ?? 1e9) - cp.entry.z;
  const near = !!player && dx * dx + dz * dz < GATE_OPEN_RADIUS * GATE_OPEN_RADIUS;
  const target = near ? 1 : 0;
  cp.open = reducedMotion ? target : T.MathUtils.damp(cp.open, target, near ? 7 : 5.2, dt);
  if (Math.abs(cp.open - target) < 0.002) cp.open = target;
  const angle = cp.open * 1.34;
  for (const wing of cp.wings) wing.pivot.rotation.y = -wing.sign * angle;
  const pulse = .5 + .5 * Math.sin(time * 3.4);
  setStatus(cp.palette.status, near, pulse, '#f2b84a', '#96590f');
  setStatus(cp.palette.archStatus, near, pulse, '#f2b84a', '#96590f');
  cp.palette.scannerStatus.emissiveIntensity = .85 + pulse * .5;
}

interface StreetLamp {
  spec: GateLampSpec;
  group: T.Group;
  glow: T.Mesh;
}

interface LampKit {
  baseGeometry: T.CylinderGeometry;
  collarGeometry: T.CylinderGeometry;
  poleGeometry: T.CylinderGeometry;
  armGeometry: T.BoxGeometry;
  socketGeometry: T.CylinderGeometry;
  globeGeometry: T.SphereGeometry;
  glowGeometry: T.CircleGeometry;
  pole: T.MeshStandardMaterial;
  trim: T.MeshStandardMaterial;
  globe: T.MeshStandardMaterial;
  glow: T.MeshBasicMaterial;
}

function makeLampKit(): LampKit {
  const glowGeometry = new T.CircleGeometry(1, 30);
  glowGeometry.rotateX(-Math.PI / 2);
  return {
    baseGeometry: new T.CylinderGeometry(0.3, 0.36, 0.58, 12),
    collarGeometry: new T.CylinderGeometry(0.19, 0.27, 0.34, 12),
    poleGeometry: new T.CylinderGeometry(0.075, 0.12, LAMP_HEIGHT - 0.62, 10),
    armGeometry: new T.BoxGeometry(2.62, 0.07, 0.07),
    socketGeometry: new T.CylinderGeometry(0.1, 0.13, 0.14, 10),
    globeGeometry: new T.SphereGeometry(1, 16, 12),
    glowGeometry,
    pole: new T.MeshStandardMaterial({ color: '#6d7c76', metalness: .3, roughness: .55 }),
    trim: new T.MeshStandardMaterial({ color: '#37474c', metalness: .35, roughness: .5 }),
    globe: new T.MeshStandardMaterial({ color: '#e0a34a', emissive: '#ffb347', emissiveIntensity: 0.08, roughness: .46 }),
    glow: new T.MeshBasicMaterial({ color: '#ffb04a', transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }),
  };
}

function buildLamp(spec: GateLampSpec, kit: LampKit): StreetLamp {
  const group = new T.Group();
  group.name = `gate-security-lamp-${spec.id}`;
  group.position.set(spec.x, spec.ground, spec.z);
  group.rotation.y = spec.yaw;
  const H = LAMP_HEIGHT;
  const mesh = (geometry: T.BufferGeometry, material: T.Material, name: string, x: number, y: number, z: number,
    sx = 1, sy = 1, sz = 1) => {
    const m = new T.Mesh(geometry, material);
    m.name = name;
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = material !== kit.globe;
    m.receiveShadow = false;
    group.add(m);
    return m;
  };
  mesh(kit.baseGeometry, kit.trim, 'lamp-base', 0, 0.12, 0);
  mesh(kit.collarGeometry, kit.trim, 'lamp-collar', 0, 0.52, 0);
  mesh(kit.poleGeometry, kit.pole, 'lamp-pole', 0, 0.62 + (H - 0.62) / 2, 0);
  mesh(new T.CylinderGeometry(0.13, 0.13, 0.09, 10), kit.trim, 'lamp-pole-ring', 0, 0.82, 0);
  // 灯臂与三只莲花球（与校园既有路灯同款：顶心一大、两侧各一小）
  mesh(kit.armGeometry, kit.pole, 'lamp-arm', 0, H - 0.5, 0);
  for (const side of [-1, 1]) {
    mesh(kit.socketGeometry, kit.trim, 'lamp-socket', side * 1.12, H - 0.46, 0);
    mesh(kit.globeGeometry, kit.globe, 'lamp-globe-side', side * 1.12, H - 0.2, 0, 0.235, 0.27, 0.235);
  }
  mesh(kit.socketGeometry, kit.trim, 'lamp-centre-socket', 0, H - 0.02, 0);
  mesh(kit.globeGeometry, kit.globe, 'lamp-globe-center', 0, H + 0.3, 0, 0.36, 0.4, 0.36);
  const glow = new T.Mesh(kit.glowGeometry, kit.glow);
  glow.name = 'lamp-glow';
  glow.position.y = 0.035;
  glow.scale.set(LAMP_GLOW_RADIUS, 1, LAMP_GLOW_RADIUS);
  glow.castShadow = false;
  glow.receiveShadow = false;
  glow.raycast = () => {};
  glow.visible = false;
  group.add(glow);
  return { spec, group, glow };
}

export interface GateSecurity {
  group: T.Group;
  checkpoints: GateCheckpointSpec[];
  lamps: GateLampSpec[];
  update(dt: number, time: number, player: { x: number; z: number } | null, night?: number): void;
  /** 当前通道开合度（0~1），测试与调试用。 */
  gateOpen(id: GateSecurityId): number;
  dispose(): void;
}

export function createGateSecurity(reducedMotion: boolean): GateSecurity {
  const group = new T.Group();
  group.name = 'gate-security';
  const textures = new Set<T.Texture>();
  const checkpoints = GATE_CHECKPOINTS.map(spec => buildCheckpoint(spec, reducedMotion, textures));
  const kit = makeLampKit();
  const lamps = GATE_LAMPS.map(spec => buildLamp(spec, kit));
  for (const cp of checkpoints) group.add(cp.group);
  for (const lamp of lamps) group.add(lamp.group);
  let disposed = false;

  function update(dt: number, time: number, player: { x: number; z: number } | null, night = 0) {
    if (disposed) return;
    const step = Math.min(Math.max(dt, 0), .1);
    for (const cp of checkpoints) updateCheckpoint(cp, player, step, time, reducedMotion);
    const strength = T.MathUtils.clamp(night, 0, 1);
    kit.globe.emissiveIntensity = .08 + strength * 2.6;
    kit.globe.color.set(strength > .05 ? '#f4b24f' : '#e0a34a');
    kit.glow.opacity = strength * .4;
    const lit = strength > .02;
    for (const lamp of lamps) lamp.glow.visible = lit;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    const geometries = new Set<T.BufferGeometry>();
    const materials = new Set<T.Material>();
    group.traverse(object => {
      if (!(object instanceof T.Mesh)) return;
      geometries.add(object.geometry);
      const list = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of list) materials.add(material);
    });
    for (const extra of [...(group.userData.extraMaterials ?? [])] as T.Material[]) materials.add(extra);
    for (const cp of checkpoints) {
      for (const extra of [...(cp.group.userData.extraMaterials ?? [])] as T.Material[]) materials.add(extra);
    }
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    for (const texture of textures) texture.dispose();
    textures.clear();
    group.clear();
  }

  return {
    group,
    checkpoints: [...GATE_CHECKPOINTS],
    lamps: [...GATE_LAMPS],
    update,
    gateOpen(id) { return checkpoints.find(cp => cp.spec.id === id)?.open ?? 0; },
    dispose,
  };
}
