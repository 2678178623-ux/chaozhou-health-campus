import * as THREE from 'three';
import { mediaUrl } from './media';

/**
 * 「我 ❤ 潮卫职」校园打卡牌。
 *
 * 依照用户提供的实拍照片建模：宝蓝色斜坡基座（上窄下宽的楔形台），
 * 台面上立着白色立体字「我 / 潮 / 卫 / 职」，中间一颗饱满的红色爱心
 * （底部有小托架），基座正面是白色书法校训「向上 向善」+ 圆形校徽 +
 * 「从严 从实」。整个牌子是纯三维对象：基座为真实楔形实体，立体字与
 * 爱心由字形轮廓挤出而成，正面牌面贴在斜坡上，底部还有混凝土垫层、
 * 地脚螺栓与后侧钢架斜撑等固定结构。所有贴图都是运行时用 Canvas 绘制
 * 的程序纹理，不依赖外部图片文件也能工作（校徽图可用时再替换成实拍校徽）。
 */

export interface SloganSignSpot {
  id: string;
  label: string;
  x: number;
  z: number;
  /** 牌面朝向（绕 Y 轴，0 表示面向 +Z）。 */
  yaw: number;
  /** 落位处的地面标高（实地探测的铺装 / 场地顶面）。 */
  ground: number;
}

/** 两处落位：西侧校名石校门的迎新广场旁、东侧牌楼校门的内侧前庭。 */
export const SLOGAN_SIGN_SPOTS: SloganSignSpot[] = [
  // 校名石校门：迎新帐篷东侧的铺装广场边，斜向西南面对步行入口，进场景即见。
  { id: 'gate', label: '校名石校门', x: -255, z: 328.05, yaw: -0.28, ground: 0.15 },
  // 牌楼校门：门内东侧前庭（校名横梁南侧、门卫房东侧），面向校外大道与进门人流。
  { id: 'main-gate', label: '牌楼校门', x: 349.6, z: -103.2, yaw: Math.PI / 2 + 0.12, ground: -0.14 },
];

export const SLOGAN_SIGN_SIZE = {
  width: 7.4,
  height: 0.68,
  bottomDepth: 1.3,
  topDepth: 0.42,
  padWidth: 8.3,
  padDepth: 1.8,
  letterHeight: 1.1,
  letterThickness: 0.11,
} as const;

/** 台面立体字的水平位置（以牌体中心为原点，单位与场景一致）。 */
export const SLOGAN_LETTER_LAYOUT: ReadonlyArray<{ char: string; x: number }> = [
  { char: '我', x: -2.42 },
  { char: '潮', x: 0.23 },
  { char: '卫', x: 1.21 },
  { char: '职', x: 2.26 },
];
export const SLOGAN_HEART_X = -1.13;

/** 基座正面书法字（「向上 向善」…校徽…「从严 从实」），x 为牌面宽度方向的比例。 */
const FACE_CALIGRAPHY: ReadonlyArray<{ char: string; x: number }> = [
  { char: '向', x: 0.17 }, { char: '上', x: 0.242 },
  { char: '向', x: 0.328 }, { char: '善', x: 0.4 },
  { char: '从', x: 0.632 }, { char: '严', x: 0.704 },
  { char: '从', x: 0.788 }, { char: '实', x: 0.86 },
];

const FONT_HEAVY = '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", "Source Han Sans SC", "SimHei", "Heiti SC", sans-serif';
const FONT_BRUSH = '"STXingkai", "华文行楷", "STXingkai SC", "STKaiti", "KaiTi", "楷体", "Microsoft YaHei", "Noto Serif CJK SC", serif';

type Vec2 = [number, number];

export interface GlyphShape {
  outline: Vec2[];
  holes: Vec2[][];
}

export interface TracedGlyph {
  shapes: GlyphShape[];
  /** 字形宽度 / 高度（高度归一为 1）。 */
  aspect: number;
}

const GLYPH_GRID = 200;
const tracedCache = new Map<string, TracedGlyph | null>();

function polygonArea(points: Vec2[]) {
  let area = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    area += points[j][0] * points[i][1] - points[i][0] * points[j][1];
  }
  return area / 2;
}

function pointInPolygon(point: Vec2, polygon: Vec2[]) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Ramer–Douglas–Peucker，闭合折线在离首点最远的顶点处切成两段分别简化。 */
function simplifyClosed(points: Vec2[], epsilon: number): Vec2[] {
  if (points.length <= 8) return points;
  let far = 0;
  let best = -1;
  for (let i = 1; i < points.length; i++) {
    const distance = (points[i][0] - points[0][0]) ** 2 + (points[i][1] - points[0][1]) ** 2;
    if (distance > best) { best = distance; far = i; }
  }
  const simplify = (list: Vec2[]): Vec2[] => {
    if (list.length <= 2) return list;
    const [ax, ay] = list[0];
    const [bx, by] = list[list.length - 1];
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.hypot(dx, dy) || 1;
    let index = -1;
    let max = epsilon;
    for (let i = 1; i < list.length - 1; i++) {
      const distance = Math.abs((list[i][0] - ax) * dy - (list[i][1] - ay) * dx) / length;
      if (distance > max) { max = distance; index = i; }
    }
    if (index < 0) return [list[0], list[list.length - 1]];
    return [...simplify(list.slice(0, index + 1)).slice(0, -1), ...simplify(list.slice(index))];
  };
  const first = simplify(points.slice(0, far + 1));
  const second = simplify([...points.slice(far), points[0]]);
  return [...first.slice(0, -1), ...second.slice(0, -1)];
}

/**
 * 把字符栅格化后，用 marching squares 提出等值线 → 闭合轮廓 → 简化成字形多边形，
 * 再按嵌套层数区分外轮廓与镂空（如「潮」的月字旁内孔），供 ExtrudeGeometry 挤出成真正的立体字。
 * 没有 Canvas 2D 的环境（Node 单测）返回 null，由调用方退回方块字形。
 */
export function traceGlyph(char: string, fontFamily = FONT_HEAVY): TracedGlyph | null {
  if (tracedCache.has(char)) return tracedCache.get(char) ?? null;
  let result: TracedGlyph | null = null;
  if (typeof document !== 'undefined') {
    const N = GLYPH_GRID;
    const canvas = document.createElement('canvas');
    canvas.width = N;
    canvas.height = N;
    let ctx: CanvasRenderingContext2D | null = null;
    try { ctx = canvas.getContext('2d', { willReadFrequently: true }); } catch { ctx = null; }
    if (ctx) {
      ctx.clearRect(0, 0, N, N);
      ctx.fillStyle = '#000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.round(N * 0.74)}px ${fontFamily}`;
      ctx.fillText(char, N / 2, N / 2 + N * 0.03);
      const pixels = ctx.getImageData(0, 0, N, N).data;
      const field = (i: number, j: number) => pixels[(j * N + i) * 4 + 3];
      const threshold = 128;
      const segments: [Vec2, Vec2][] = [];
      const edgePoint = (i: number, j: number, index: number): Vec2 => {
        const v0 = field(i, j), v1 = field(i + 1, j), v2 = field(i + 1, j + 1), v3 = field(i, j + 1);
        switch (index) {
          case 0: return [i + 0.5 + (threshold - v0) / (v1 - v0), j + 0.5];
          case 1: return [i + 1.5, j + 0.5 + (threshold - v1) / (v2 - v1)];
          case 2: return [i + 0.5 + (threshold - v3) / (v2 - v3), j + 1.5];
          default: return [i + 0.5, j + 0.5 + (threshold - v0) / (v3 - v0)];
        }
      };
      for (let j = 0; j < N - 1; j++) {
        for (let i = 0; i < N - 1; i++) {
          const v0 = field(i, j), v1 = field(i + 1, j), v2 = field(i + 1, j + 1), v3 = field(i, j + 1);
          const code = (v0 > threshold ? 1 : 0) | (v1 > threshold ? 2 : 0) | (v2 > threshold ? 4 : 0) | (v3 > threshold ? 8 : 0);
          if (code === 0 || code === 15) continue;
          const connect = (a: number, b: number) => segments.push([edgePoint(i, j, a), edgePoint(i, j, b)]);
          switch (code) {
            case 1: case 14: connect(3, 0); break;
            case 2: case 13: connect(0, 1); break;
            case 3: case 12: connect(3, 1); break;
            case 4: case 11: connect(1, 2); break;
            case 6: case 9: connect(0, 2); break;
            case 7: case 8: connect(2, 3); break;
            case 5: {
              const center = (v0 + v1 + v2 + v3) / 4;
              if (center > threshold) { connect(0, 1); connect(2, 3); } else { connect(3, 0); connect(1, 2); }
              break;
            }
            case 10: {
              const center = (v0 + v1 + v2 + v3) / 4;
              if (center > threshold) { connect(3, 0); connect(1, 2); } else { connect(0, 1); connect(2, 3); }
              break;
            }
            default: break;
          }
        }
      }
      const key = (p: Vec2) => `${Math.round(p[0] * 1000)}:${Math.round(p[1] * 1000)}`;
      if (segments.length >= 8) {
        const adjacency = new Map<string, number[]>();
        segments.forEach(([a, b], index) => {
          for (const p of [a, b]) {
            const k = key(p);
            const list = adjacency.get(k);
            if (list) list.push(index); else adjacency.set(k, [index]);
          }
        });
        const used = new Uint8Array(segments.length);
        const loops: Vec2[][] = [];
        for (let start = 0; start < segments.length; start++) {
          if (used[start]) continue;
          used[start] = 1;
          const loop: Vec2[] = [segments[start][0]];
          let current = segments[start][1];
          for (let guard = 0; guard <= segments.length; guard++) {
            loop.push(current);
            const next = (adjacency.get(key(current)) ?? []).find(index => !used[index]);
            if (next === undefined) break;
            used[next] = 1;
            const [a, b] = segments[next];
            current = key(a) === key(current) ? b : a;
          }
          if (loop.length > 3 && key(loop[0]) === key(loop[loop.length - 1])) loop.pop();
          if (loop.length >= 4) loops.push(loop);
        }
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const loop of loops) for (const [x, y] of loop) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
        const height = maxY - minY;
        if (height > 4 && loops.length) {
          const cx = (minX + maxX) / 2;
          const cy = (minY + maxY) / 2;
          const normalized = loops
            .map(loop => simplifyClosed(loop.map(([x, y]) => [(x - cx) / height, (cy - y) / height] as Vec2), 0.0032))
            .filter(loop => loop.length >= 3 && Math.abs(polygonArea(loop)) > 0.0006);
          const entries = normalized.map(points => ({ points, area: Math.abs(polygonArea(points)), depth: 0 }));
          for (let i = 0; i < entries.length; i++) {
            for (let j = 0; j < entries.length; j++) {
              if (i === j || entries[j].area <= entries[i].area) continue;
              if (pointInPolygon(entries[i].points[0], entries[j].points)) entries[i].depth++;
            }
          }
          const outers = entries
            .filter(entry => entry.depth % 2 === 0)
            .map(entry => ({ entry, shape: { outline: entry.points, holes: [] as Vec2[][] } as GlyphShape }));
          for (const entry of entries) {
            if (entry.depth % 2 === 0) continue;
            let parent: (typeof outers)[number] | null = null;
            for (const outer of outers) {
              if (outer.entry.area > entry.area && pointInPolygon(entry.points[0], outer.entry.points)
                && (!parent || outer.entry.area < parent.entry.area)) parent = outer;
            }
            parent?.shape.holes.push(entry.points);
          }
          if (outers.length) result = { shapes: outers.map(outer => outer.shape), aspect: (maxX - minX) / height };
        }
      }
    }
  }
  tracedCache.set(char, result);
  return result;
}

function glyphGeometry(traced: TracedGlyph, scale: number, thickness: number): THREE.BufferGeometry {
  const shapes = traced.shapes.map(({ outline, holes }) => {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const hole of holes) shape.holes.push(new THREE.Path(hole.map(([x, y]) => new THREE.Vector2(x, y))));
    return shape;
  });
  // 字形轮廓动辄数百个顶点，ExtrudeGeometry 的斜角偏移会在尖锐的笔画转角处爆开；
  // 这里直接做等截面挤出，保持笔画干净利落（与校园里其它低多边形体块一致）。
  const geometry = new THREE.ExtrudeGeometry(shapes, {
    depth: thickness, bevelEnabled: false, curveSegments: 1, steps: 1,
  });
  geometry.translate(0, 0, -thickness / 2);
  geometry.scale(scale, scale, 1);
  geometry.computeVertexNormals();
  return geometry;
}

/** 饱满的爱心轮廓：宽 1.0、高约 0.91（原点居中偏上，尖端在下方）。 */
export function heartShape() {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.44);
  shape.bezierCurveTo(-0.1, -0.34, -0.5, -0.06, -0.5, 0.18);
  shape.bezierCurveTo(-0.5, 0.38, -0.36, 0.47, -0.22, 0.47);
  shape.bezierCurveTo(-0.1, 0.47, -0.02, 0.4, 0, 0.28);
  shape.bezierCurveTo(0.02, 0.4, 0.1, 0.47, 0.22, 0.47);
  shape.bezierCurveTo(0.36, 0.47, 0.5, 0.38, 0.5, 0.18);
  shape.bezierCurveTo(0.5, -0.06, 0.1, -0.34, 0, -0.44);
  return shape;
}

function drawSeal(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, logo: HTMLImageElement | null) {
  ctx.save();
  ctx.shadowColor = 'rgba(4, 10, 44, .55)';
  ctx.shadowBlur = radius * 0.12;
  ctx.shadowOffsetY = radius * 0.07;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#f7faf4';
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  let painted = false;
  if (logo && logo.naturalWidth > 0) {
    try { ctx.drawImage(logo, cx - radius, cy - radius, radius * 2, radius * 2); painted = true; } catch { painted = false; }
  }
  if (!painted) {
    // 校徽图还没加载 / 加载失败时的程序回退：绿色双环 + 白色新芽。
    ctx.fillStyle = '#f7faf4';
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.strokeStyle = '#17915b';
    ctx.lineWidth = radius * 0.12;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.86, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#17915b';
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.66, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f7faf4';
    ctx.beginPath();
    ctx.moveTo(cx - radius * 0.4, cy + radius * 0.42);
    ctx.quadraticCurveTo(cx - radius * 0.5, cy - radius * 0.3, cx + radius * 0.32, cy - radius * 0.48);
    ctx.quadraticCurveTo(cx + radius * 0.44, cy + radius * 0.12, cx - radius * 0.4, cy + radius * 0.42);
    ctx.fill();
  }
  ctx.restore();
}

function paintFace(ctx: CanvasRenderingContext2D, w: number, h: number, logo: HTMLImageElement | null) {
  ctx.clearRect(0, 0, w, h);
  // 宝蓝色烤漆底板：上浅下沉的渐变 + 斜向高光。
  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, '#3357cf');
  base.addColorStop(0.5, '#2543b4');
  base.addColorStop(1, '#18309a');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  const sheen = ctx.createLinearGradient(0, 0, w, h * 0.5);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.4, 'rgba(190,214,255,.16)');
  sheen.addColorStop(0.58, 'rgba(190,214,255,0)');
  sheen.addColorStop(1, 'rgba(0,6,40,.16)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(160,186,255,.22)';
  ctx.fillRect(0, 0, w, Math.max(2, h * 0.028));
  ctx.fillStyle = 'rgba(9,18,70,.36)';
  ctx.fillRect(0, h - Math.max(3, h * 0.04), w, Math.max(3, h * 0.04));

  // 校训书法字
  ctx.font = `${Math.round(h * 0.62)}px ${FONT_BRUSH}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fbfaf0';
  ctx.shadowColor = 'rgba(5, 12, 48, .62)';
  ctx.shadowBlur = h * 0.025;
  ctx.shadowOffsetY = h * 0.02;
  for (const { char, x } of FACE_CALIGRAPHY) ctx.fillText(char, x * w, h * 0.52);
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // 圆形校徽
  drawSeal(ctx, w * 0.505, h * 0.5, h * 0.43, logo);
}

interface FaceTexture {
  texture: THREE.CanvasTexture;
  dispose(): void;
}

function createFaceTexture(aspect: number): FaceTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = Math.round(2048 / aspect);
  let ctx: CanvasRenderingContext2D | null = null;
  try { ctx = canvas.getContext('2d'); } catch { ctx = null; }
  if (!ctx) return null;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  let disposed = false;
  let logo: HTMLImageElement | null = null;
  const paint = () => {
    if (disposed) return;
    paintFace(ctx!, canvas.width, canvas.height, logo);
    texture.needsUpdate = true;
  };
  paint();
  if (typeof Image !== 'undefined') {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      if (disposed) return;
      logo = image;
      paint();
    };
    image.src = mediaUrl('/media/school-logo.png');
  }
  return {
    texture,
    dispose() { disposed = true; texture.dispose(); },
  };
}

export interface SloganSign {
  id: string;
  label: string;
  group: THREE.Group;
  x: number;
  y: number;
  z: number;
  yaw: number;
  dispose(): void;
}

export interface SloganSignOptions {
  id?: string;
  label?: string;
  x?: number;
  y?: number;
  z?: number;
  yaw?: number;
}

export function createSloganSign(options: SloganSignOptions = {}): SloganSign {
  const id = options.id ?? 'slogan-sign';
  const x = options.x ?? 0;
  const y = options.y ?? 0;
  const z = options.z ?? 0;
  const yaw = options.yaw ?? 0;
  const { width: W, height: H, bottomDepth: DB, topDepth: DT, padWidth: PW, padDepth: PD, letterHeight: LH, letterThickness: LT } = SLOGAN_SIGN_SIZE;
  /** 楔形基座底面（= 垫层顶面）的局部高度。 */
  const B = 0.02;

  const group = new THREE.Group();
  group.name = `campus-slogan-sign-${id}`;
  group.position.set(x, y, z);
  group.rotation.y = yaw;
  group.userData = { signId: id, slogan: '我❤潮卫职', motto: '向上 向善 从严 从实' };

  const materials: THREE.Material[] = [];
  const textures: FaceTexture[] = [];
  const own = <T extends THREE.Material>(material: T) => { materials.push(material); return material; };
  const blue = own(new THREE.MeshStandardMaterial({ color: '#223dae', roughness: 0.42, metalness: 0.08 }));
  const panelBlue = own(new THREE.MeshStandardMaterial({ color: '#2b4bc0', roughness: 0.4, metalness: 0.08 }));
  const lettering = own(new THREE.MeshStandardMaterial({ color: '#f5f6ef', roughness: 0.38, metalness: 0.02 }));
  const heartRed = own(new THREE.MeshStandardMaterial({ color: '#d1242b', roughness: 0.26, metalness: 0.05 }));
  const steel = own(new THREE.MeshStandardMaterial({ color: '#3b4964', roughness: 0.46, metalness: 0.55 }));
  const brightSteel = own(new THREE.MeshStandardMaterial({ color: '#c9d0d8', roughness: 0.34, metalness: 0.6 }));
  const concrete = own(new THREE.MeshStandardMaterial({ color: '#c9c5b7', roughness: 0.84 }));

  const add = (mesh: THREE.Mesh, name: string, parent: THREE.Object3D = group) => {
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // 1. 混凝土垫层：顶面略高于地面（+0.02），下方埋入 0.40 以贴合不同铺装标高。
  const padHeight = 0.42;
  const pad = add(new THREE.Mesh(new THREE.BoxGeometry(PW, padHeight, PD), concrete), 'slogan-foundation-pad');
  pad.position.set(0, 0.02 - padHeight / 2, 0);

  // 2. 宝蓝色楔形基座：侧面看是上窄下宽的斜坡梯形，挤出成实体。
  const profile = new THREE.Shape();
  profile.moveTo(DB / 2, 0);
  profile.lineTo(DT / 2, H);
  profile.lineTo(-DT / 2, H);
  profile.lineTo(-DB / 2, 0);
  profile.closePath();
  const bodyGeometry = new THREE.ExtrudeGeometry(profile, {
    depth: W - 0.05, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2, curveSegments: 1, steps: 2,
  });
  bodyGeometry.rotateY(-Math.PI / 2);
  bodyGeometry.translate((W - 0.05) / 2, B, 0);
  bodyGeometry.computeVertexNormals();
  const plinth = add(new THREE.Mesh(bodyGeometry, blue), 'slogan-sign-plinth');
  plinth.userData = { width: W, height: H, bottomDepth: DB, topDepth: DT };

  // 3. 正面斜坡上的牌面：带校训书法字与校徽的 Canvas 纹理，沿斜坡法线微微离开基座。
  const slant = Math.atan2((DB - DT) / 2, H);
  const slopeLength = Math.hypot((DB - DT) / 2, H);
  const panelWidth = W - 0.14;
  const panelHeight = slopeLength - 0.085;
  const face = createFaceTexture(panelWidth / panelHeight);
  let faceMesh: THREE.Mesh;
  if (face) {
    textures.push(face);
    const faceMaterial = own(new THREE.MeshStandardMaterial({ map: face.texture, roughness: 0.66, metalness: 0.0 }));
    faceMesh = new THREE.Mesh(new THREE.PlaneGeometry(panelWidth, panelHeight), faceMaterial);
    faceMesh.rotation.x = -slant;
    faceMesh.position.set(0, B + H / 2 + Math.sin(slant) * 0.035, (DB + DT) / 4 + Math.cos(slant) * 0.035);
    faceMesh.name = 'slogan-face-panel';
    faceMesh.receiveShadow = true;
    faceMesh.userData = { text: '向上 向善  ·  校徽  ·  从严 从实', panel: { width: panelWidth, height: panelHeight } };
  } else {
    // 无 Canvas 环境（单测）：仍保留同尺寸的牌面几何体，用浅一档的蓝漆材质。
    const fallback = new THREE.PlaneGeometry(panelWidth, panelHeight);
    fallback.rotateX(-slant);
    fallback.translate(0, B + H / 2 + Math.sin(slant) * 0.035, (DB + DT) / 4 + Math.cos(slant) * 0.035);
    faceMesh = add(new THREE.Mesh(fallback, panelBlue), 'slogan-face-panel');
    faceMesh.userData = { text: '向上 向善  ·  校徽  ·  从严 从实', panel: { width: panelWidth, height: panelHeight } };
  }
  group.add(faceMesh);

  // 4. 台面上的白色立体字：字形轮廓挤出（无 Canvas 时用方块字形占位，尺寸一致）。
  const letters = new THREE.Group();
  letters.name = 'slogan-letters';
  group.add(letters);
  /** 立体字与爱心在楔形台面上的前后位置（靠前但不越过台面前缘，底面完整露出不被正面牌面挡住）。 */
  const TOP_Z = 0.07;
  const letterTop = B + H - 0.004 + LH;
  for (const { char, x: lx } of SLOGAN_LETTER_LAYOUT) {
    const traced = traceGlyph(char);
    let geometry: THREE.BufferGeometry;
    if (traced && traced.shapes.length) geometry = glyphGeometry(traced, LH, LT);
    else geometry = new THREE.BoxGeometry(0.82, LH, LT * 1.2);
    const mesh = add(new THREE.Mesh(geometry, lettering), `slogan-letter-${char}`, letters);
    mesh.position.set(lx, B + H - 0.004 + LH / 2, TOP_Z);
    mesh.userData = { text: char, glyph: !!(traced && traced.shapes.length), aspect: traced?.aspect ?? 0.82 / LH };
    // 字背后的竖向小钢码（从背面看得到的固定件）
    const cleat = add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.05), steel), 'slogan-letter-cleat', letters);
    cleat.position.set(lx, B + H + 0.07, TOP_Z - LT * 0.6 - 0.03);
  }
  letters.userData.top = letterTop;

  // 5. 红色爱心：圆润的挤出造型 + 底部小托架与短立柱。
  const heartGeometry = new THREE.ExtrudeGeometry(heartShape(), {
    depth: 0.11, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.075, bevelSegments: 5, curveSegments: 28, steps: 1,
  });
  heartGeometry.translate(0, 0, -0.055);
  heartGeometry.scale(0.94, 0.94, 1);
  heartGeometry.computeVertexNormals();
  const heart = add(new THREE.Mesh(heartGeometry, heartRed), 'slogan-heart');
  heart.position.set(SLOGAN_HEART_X, B + H + 0.61, TOP_Z + 0.01);
  heart.userData = { text: '❤', span: 0.94 };
  const heartMount = add(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.36), brightSteel), 'slogan-heart-mount');
  heartMount.position.set(SLOGAN_HEART_X, B + H + 0.1, TOP_Z);
  const heartStem = add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.22, 12), steel), 'slogan-heart-stem');
  heartStem.position.set(SLOGAN_HEART_X, B + H + 0.24, TOP_Z - 0.01);

  // 6. 后侧钢架：两根立柱 + 上下横撑 + 两根斜撑 + 脚板，把牌体从背面拉住。
  const frame = new THREE.Group();
  frame.name = 'slogan-support-frame';
  group.add(frame);
  const postX = 2.72;
  const postTop = B + H + 0.06;
  const postHeight = postTop - B;
  for (const side of [-1, 1]) {
    const post = add(new THREE.Mesh(new THREE.BoxGeometry(0.1, postHeight, 0.1), steel), 'slogan-frame-post', frame);
    post.position.set(side * postX, B + postHeight / 2, -DB / 2 - 0.06);
    const foot = add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.035, 0.26), steel), 'slogan-frame-foot', frame);
    foot.position.set(side * postX, B + 0.0175, -DB / 2 - 0.12);
    // 斜撑：从立柱上端斜向脚板后缘
    const from = new THREE.Vector3(side * postX, B + H + 0.02, -DB / 2 - 0.07);
    const to = new THREE.Vector3(side * postX, B + 0.05, -DB / 2 - 0.19);
    const direction = to.clone().sub(from);
    const brace = add(new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, direction.length(), 8), steel), 'slogan-frame-brace', frame);
    brace.position.copy(from).addScaledVector(direction, 0.5);
    brace.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
    // 脚板上的地脚螺栓
    const footBolt = add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.055, 10), brightSteel), 'slogan-frame-foot-bolt', frame);
    footBolt.position.set(side * postX, B + 0.062, -DB / 2 - 0.17);
  }
  const topRail = add(new THREE.Mesh(new THREE.BoxGeometry(postX * 2 + 0.14, 0.09, 0.09), steel), 'slogan-frame-rail', frame);
  topRail.position.set(0, B + H - 0.1, -DB / 2 - 0.065);
  const midRail = add(new THREE.Mesh(new THREE.BoxGeometry(postX * 2 + 0.06, 0.07, 0.07), steel), 'slogan-frame-rail', frame);
  midRail.position.set(0, B + 0.36, -DB / 2 - 0.062);

  // 7. 垫层外露边上的地脚螺栓
  const boltGeometry = new THREE.CylinderGeometry(0.05, 0.05, 0.055, 6);
  const boltSpots: [number, number][] = [
    [-3.15, DB / 2 + 0.15], [-1.55, DB / 2 + 0.15], [1.55, DB / 2 + 0.15], [3.15, DB / 2 + 0.15],
    [-W / 2 - 0.22, 0.0], [W / 2 + 0.22, 0.0],
  ];
  boltSpots.forEach(([bx, bz], index) => {
    const bolt = add(new THREE.Mesh(boltGeometry, brightSteel), `slogan-anchor-bolt-${index}`, frame);
    bolt.position.set(bx, 0.048, bz);
  });

  let disposed = false;
  return {
    id, label: options.label ?? id, group, x, y, z, yaw,
    dispose() {
      if (disposed) return;
      disposed = true;
      const geometries = new Set<THREE.BufferGeometry>();
      group.traverse((object) => { if (object instanceof THREE.Mesh) geometries.add(object.geometry); });
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(material => material.dispose());
      textures.forEach(texture => texture.dispose());
      group.removeFromParent();
      group.clear();
    },
  };
}

/** 在校园两处门口各立一座「我❤潮卫职」打卡牌，地面标高按落位点实测值。 */
export function createCampusSloganSigns(groundAt?: (x: number, z: number) => number): SloganSign[] {
  return SLOGAN_SIGN_SPOTS.map((spot) => {
    const y = groundAt?.(spot.x, spot.z) ?? spot.ground;
    return createSloganSign({ id: spot.id, label: spot.label, x: spot.x, y, z: spot.z, yaw: spot.yaw });
  });
}
