import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import xiaodaidaiUrl from './assets/characters/xiaodaidai.glb?url';
import jiaoziUrl from './assets/characters/jiaozi.glb?url';
import naiwaUrl from './assets/characters/naiwa.glb?url';
import doubaoUrl from './assets/characters/doubao.glb?url';
import juziUrl from './assets/characters/juzi.glb?url';
import type { MascotId } from './mascot';

/**
 * Imported GLB mascots（小呆呆 / 饺子 / 奶娃 / 豆包 / 噜噜）.
 *
 * 这些角色都是单网格静态模型（没有骨骼与动画），经过预处理：
 * - 从三视图建模稿里拆出正面角色，居中、脚底落在 y=0、身高归一到 1.92；
 * - 只保留必要的简化网格与 2K PBR 贴图，模型保持 +Z 朝前。
 *
 * 游戏其余部分通过 `mascot.ts` 里的节点契约驱动角色：`jacket`、`head`、
 * `left-arm` / `right-arm`、`left-arm-skin`、`left-hand`、`left-thigh`、
 * `left-leg-skin`、`rounded-foot`……这些节点会被行走循环、挥手、骑车、
 * 守门员和迷你游戏直接旋转、拉伸或隐藏。这里把每个顶点按身体部位解析地
 * 蒙皮到一组同名骨骼上：肩、髋、手、脚都有真实枢轴，骨骼名称与局部轴
 * 保持与程序化角色一致，因此无需改动玩法代码就能复用整套动画系统。
 */

type ImportedId = 'xiaodaidai' | 'jiaozi' | 'naiwa' | 'doubao' | 'juzi';
type LimbWeights = { arm: number; hand: number; leg: number; foot: number; head: number };
type Joint = readonly [number, number, number];

type GearFit = {
  /** 骑行头盔（挂在 head 局部坐标）。 */
  helmetScale: number; helmetY: number;
  /** 雪仗帽 / 围巾（sphere r=.27，torus 主半径 .21）。 */
  capScale: number; capY: number;
  scarfScale: number; scarfY: number;
  /** 门卫大檐帽与胸前徽章。 */
  guardCapScale: number; guardVisorZ: number;
  badge: [number, number, number];
};

type RigSpec = {
  url: string;
  /** 原始导出朝向与 +Z 朝前的夹角（弧度）；不填表示原生 +Z 朝前。 */
  yaw?: number;
  /** 可见身高与脚底在角色根节点中的 y；与程序化角色保持同一比例。 */
  height: number; bottom: number;
  /** 关节位置：横向 x（正为角色右侧）、高度 y、前后 z（+Z 朝前），单位同 1.92 原始身高。 */
  shoulder: Joint; hand: Joint; hip: Joint; foot: Joint; headCenter: Joint;
  /** 按 (横向, 高度, 前后) 计算各部位权重。 */
  weight: (x: number, y: number, z: number) => LimbWeights;
  gear: GearFit;
};

const UNIT_HEIGHT = 1.92;
const ss = T.MathUtils.smoothstep;
const clamp = T.MathUtils.clamp;
const SIDES = [-1, 1] as const;

/** 2D 胶囊链权重：靠近骨段中心为 1，到半径边缘平滑衰减到 0。 */
function chain(pts: readonly (readonly [number, number])[], radii: readonly number[], lat: number, y: number) {
  let best = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const dx = bx - ax, dy = by - ay;
    const t = clamp(((lat - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
    const d = Math.hypot(lat - (ax + dx * t), y - (ay + dy * t));
    const r = radii[i] + (radii[i + 1] - radii[i]) * t;
    best = Math.max(best, 1 - ss(d, r * .55, r));
  }
  return best;
}

/** 前后方向的收束，避免圆滚滚的肚子/后背被手臂、腿部骨骼带走。 */
function depthGate(z: number, center: number, full: number, zero: number) {
  return 1 - ss(Math.abs(z - center), full, zero);
}

/** 小呆呆（粉色小猪）：头大身圆、四肢短，手在体侧略向外张开。 */
function xiaodaidaiWeight(x: number, y: number, z: number): LimbWeights {
  const lat = Math.abs(x);
  const headGate = 1 - ss(lat, .37, .51) * (1 - ss(y, 1.035, 1.12));
  const head = ss(y, .955, 1.055) * headGate;

  let arm = chain(
    [[.33, .935], [.37, .82], [.44, .72], [.50, .62], [.525, .56], [.54, .51]],
    [.125, .115, .105, .095, .085, .12], lat, y);
  arm *= ss(lat, .24, .32) * (1 - ss(y, 1.0, 1.075)) * depthGate(z, -.03, .10, .23);
  const hand = arm * (1 - ss(Math.hypot(lat - .54, y - .51), .062, .135));

  let leg = chain([[.17, .365], [.19, .22], [.225, .08]], [.16, .14, .17], lat, y);
  leg *= ss(lat, .02, .075) * (1 - ss(y, .275, .405)) * depthGate(z, -.03, .16, .34);
  const foot = leg * (1 - ss(y, .10, .18));

  return { arm, hand, leg, foot, head };
}

/** 饺子（奶油色大眼娃娃）：几乎一个圆球脑袋，细胳膊细腿。 */
function jiaoziWeight(x: number, y: number, z: number): LimbWeights {
  const lat = Math.abs(x);
  const headGate = 1 - ss(lat, .37, .51) * (1 - ss(y, 1.025, 1.105));
  const head = ss(y, .95, 1.045) * headGate;

  let arm = chain(
    [[.325, .925], [.36, .82], [.405, .70], [.445, .59], [.475, .48], [.49, .42]],
    [.12, .11, .10, .092, .085, .115], lat, y);
  arm *= ss(lat, .235, .315) * (1 - ss(y, .995, 1.07)) * depthGate(z, -.01, .095, .21);
  const hand = arm * (1 - ss(Math.hypot(lat - .49, y - .42), .06, .125));

  let leg = chain([[.17, .36], [.185, .21], [.215, .075]], [.16, .14, .17], lat, y);
  leg *= ss(lat, .02, .075) * (1 - ss(y, .25, .385)) * depthGate(z, -.02, .16, .34);
  const foot = leg * (1 - ss(y, .09, .165));

  return { arm, hand, leg, foot, head };
}

/** 奶娃（黄色大眼小怪兽）：梨形身体、粗短四肢，身后一条拖地大尾巴。 */
function naiwaWeight(x: number, y: number, z: number): LimbWeights {
  const lat = Math.abs(x);
  // 头与身体连成一体，只把眼睛以上的"头部"分给 head 骨骼。
  const head = ss(y, 1.22, 1.42) * (1 - ss(lat, .42, .56) * (1 - ss(y, 1.44, 1.56)));

  let arm = chain(
    [[.385, .891], [.489, .647], [.559, .481], [.60, .43]],
    [.13, .145, .13, .105, .095], lat, y);
  arm *= ss(lat, .30, .40) * (1 - ss(y, .95, 1.05)) * depthGate(z, .02, .18, .35);
  const hand = arm * (1 - ss(Math.hypot(lat - .645, y - .455), .075, .145));

  let leg = chain([[.14, .33], [.20, .20], [.245, .07]], [.15, .15, .16], lat, y);
  leg *= ss(lat, .02, .09) * (1 - ss(y, .30, .40)) * depthGate(z, .10, .20, .36);
  const foot = leg * (1 - ss(y, .07, .15));

  return { arm, hand, leg, foot, head };
}

/** 豆包（黑色短发女孩）：大头、A 字垂臂、黑西装红围巾；头发整体跟随头部。 */
function doubaoWeight(x: number, y: number, z: number): LimbWeights {
  const lat = Math.abs(x);
  // 颈部以上整颗头 + 两侧垂到肩上的短发（横向超过肩膀宽度的部分都算头发）。
  const neck = ss(y, .97, 1.05) * (1 - ss(lat, .38, .52) * (1 - ss(y, 1.06, 1.14)));
  const hair = ss(y, .84, .92) * ss(lat, .30, .37);
  const head = clamp(Math.max(neck, hair), 0, 1);

  let arm = chain(
    [[.298, .893], [.394, .683], [.499, .490], [.573, .411]],
    [.095, .092, .085, .08, .075], lat, y);
  arm *= ss(lat, .21, .30) * (1 - ss(y, .92, .99)) * depthGate(z, 0, .14, .27);
  const hand = arm * (1 - ss(Math.hypot(lat - .545, y - .44), .06, .125));

  let leg = chain([[.131, .368], [.155, .21], [.149, .06]], [.125, .115, .12], lat, y);
  leg *= ss(lat, .015, .065) * (1 - ss(y, .35, .45)) * depthGate(z, .02, .14, .29);
  const foot = leg * (1 - ss(y, .06, .13));

  return { arm, hand, leg, foot, head };
}

/** 噜噜（头顶橘子的黄色小河马）：大脑袋、橙色大吻部、短裤与短粗四肢。 */
function juziWeight(x: number, y: number, z: number): LimbWeights {
  const lat = Math.abs(x);
  // 脑袋连同头顶的橘子一起跟随 head；颈部在 y≈0.78–0.88，两侧肩臂不并入头。
  const headGate = 1 - ss(lat, .34, .46) * (1 - ss(y, .86, .95));
  const head = ss(y, .76, .88) * headGate;

  // 垂在身侧的短鳍状手臂：肩 (≈.42,.80) → 手 (≈.54,.48)。
  let arm = chain(
    [[.40, .81], [.455, .72], [.505, .61], [.535, .52], [.53, .45]],
    [.115, .125, .125, .12, .13], lat, y);
  arm *= ss(lat, .32, .40) * (1 - ss(y, .84, .90)) * depthGate(z, -.06, .13, .26);
  const hand = arm * (1 - ss(Math.hypot(lat - .54, y - .47), .075, .16));

  // 短粗的腿从橙色短裤里伸出，宽脚掌跟随脚骨。
  let leg = chain([[.235, .33], [.245, .23], [.255, .11]], [.155, .16, .185], lat, y);
  leg *= ss(lat, .055, .13) * (1 - ss(y, .28, .385)) * depthGate(z, -.05, .19, .34);
  const foot = leg * (1 - ss(y, .095, .165));

  return { arm, hand, leg, foot, head };
}

/** 判断某个吉祥物 id 是否有对应的导入 GLB 规格。 */
function isImportedId(id: MascotId): id is ImportedId {
  return id === 'xiaodaidai' || id === 'jiaozi' || id === 'naiwa' || id === 'doubao' || id === 'juzi';
}

const SPECS: Record<ImportedId, RigSpec> = {
  xiaodaidai: {
    url: xiaodaidaiUrl,
    height: 1.85, bottom: -.087,
    shoulder: [.33, .935, -.03], hand: [.54, .51, .01],
    hip: [.17, .335, -.02], foot: [.225, .06, .01],
    headCenter: [0, 1.425, -.01],
    weight: xiaodaidaiWeight,
    gear: {
      helmetScale: 1.22, helmetY: .02,
      capScale: 1.48, capY: .1, scarfScale: 1.62, scarfY: -.43,
      guardCapScale: 1.22, guardVisorZ: .12, badge: [-.16, .645, .315],
    },
  },
  jiaozi: {
    url: jiaoziUrl,
    height: 1.85, bottom: -.087,
    shoulder: [.325, .925, -.01], hand: [.49, .42, .005],
    hip: [.17, .34, -.02], foot: [.215, .06, .03],
    headCenter: [0, 1.435, 0],
    weight: jiaoziWeight,
    gear: {
      helmetScale: 1.5, helmetY: .02,
      capScale: 1.72, capY: .07, scarfScale: 1.78, scarfY: -.43,
      guardCapScale: 1.26, guardVisorZ: .16, badge: [-.16, .65, .33],
    },
  },
  naiwa: {
    url: naiwaUrl, yaw: Math.PI / 2,
    height: 1.727, bottom: -.087,
    shoulder: [.385, .891, .01], hand: [.60, .43, .01],
    hip: [.14, .315, .02], foot: [.253, .061, .12],
    headCenter: [0, 1.503, .0],
    weight: naiwaWeight,
    gear: {
      helmetScale: 1.2, helmetY: .03,
      capScale: 1.42, capY: .12, scarfScale: 1.5, scarfY: -.44,
      guardCapScale: 1.2, guardVisorZ: .14, badge: [-.1, .64, .45],
    },
  },
  doubao: {
    url: doubaoUrl, yaw: Math.PI / 2,
    height: 1.868, bottom: -.087,
    shoulder: [.298, .893, 0], hand: [.573, .411, 0],
    hip: [.131, .368, .01], foot: [.149, .053, .04],
    headCenter: [0, 1.418, .0],
    weight: doubaoWeight,
    gear: {
      helmetScale: 1.1, helmetY: .02,
      capScale: 1.66, capY: .06, scarfScale: 1.78, scarfY: -.46,
      guardCapScale: 1.26, guardVisorZ: .15, badge: [-.1, .70, .272],
    },
  },
  juzi: {
    url: juziUrl,
    height: 1.85, bottom: -.087,
    shoulder: [.42, .80, -.055], hand: [.55, .47, -.055],
    hip: [.245, .335, -.05], foot: [.26, .065, -.055],
    headCenter: [0, 1.22, -.005],
    weight: juziWeight,
    gear: {
      helmetScale: 1.1, helmetY: .245,
      capScale: 1.45, capY: .32, scarfScale: 2.1, scarfY: -.42,
      guardCapScale: 1.32, guardVisorZ: .2, badge: [-.15, .66, .31],
    },
  },
};

/* ------------------------------------------------------------------ *
 * 模板加载与蒙皮                                                     *
 * ------------------------------------------------------------------ */

// 骨骼索引与顶点权重中的槽位对应：jacket、head、左臂/左手、右臂/右手、左腿/左脚、右腿/右脚。
const BONE_JACKET = 0, BONE_HEAD = 1;

type Template = {
  geometry: T.BufferGeometry;
  material: T.MeshStandardMaterial;
  spec: RigSpec;
};

const templates = new Map<ImportedId, Promise<Template | null>>();
const resolved: Partial<Record<ImportedId, Template | null>> = {};

function computeSkin(raw: T.BufferGeometry, weight: RigSpec['weight']) {
  const position = raw.getAttribute('position');
  const count = position.count;
  const skinIndex = new Uint16Array(count * 4);
  const skinWeight = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const w = weight(x, y, z);
    const side = x >= 0 ? 1 : -1;
    const arm = clamp(w.arm, 0, 1), leg = clamp(w.leg, 0, 1), head = clamp(w.head, 0, 1);
    const torso = Math.max(0, 1 - arm - leg - head);
    const armSkin = Math.max(0, arm - w.hand);
    const hand = arm - armSkin;
    const legSkin = Math.max(0, leg - w.foot);
    const foot = leg - legSkin;
    const armBase = side > 0 ? 4 : 2, legBase = side > 0 ? 8 : 6;
    const pairs: [number, number][] = [
      [BONE_JACKET, torso], [BONE_HEAD, head], [armBase, armSkin], [armBase + 1, hand],
      [legBase, legSkin], [legBase + 1, foot],
    ];
    pairs.sort((a, b) => b[1] - a[1]);
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += pairs[k][1];
    if (sum <= 1e-6) { skinIndex[i * 4] = BONE_JACKET; skinWeight[i * 4] = 1; continue; }
    for (let k = 0; k < 4; k++) {
      skinIndex[i * 4 + k] = pairs[k][0];
      skinWeight[i * 4 + k] = pairs[k][1] / sum;
    }
  }
  return { skinIndex, skinWeight };
}

/** 量化 GLB（KHR_mesh_quantization）里的归一化整数属性先还原成浮点：
 *  后续的几何变换与蒙皮权重都按设计坐标逐顶点读取，不能直接写回整数数组。 */
function toFloatAttribute(attribute: T.BufferAttribute | T.InterleavedBufferAttribute): T.BufferAttribute {
  if (attribute instanceof T.BufferAttribute && !attribute.normalized && attribute.array instanceof Float32Array) {
    return attribute;
  }
  const { count, itemSize } = attribute;
  const array = new Float32Array(count * itemSize);
  for (let i = 0; i < count; i++) {
    const offset = i * itemSize;
    array[offset] = attribute.getX(i);
    if (itemSize > 1) array[offset + 1] = attribute.getY(i);
    if (itemSize > 2) array[offset + 2] = attribute.getZ(i);
    if (itemSize > 3) array[offset + 3] = attribute.getW(i);
  }
  return new T.BufferAttribute(array, itemSize);
}

async function loadTemplate(id: ImportedId, onProgress?: (progress: number) => void): Promise<Template | null> {
  const spec = SPECS[id];
  try {
    const source = await new GLTFLoader().loadAsync(spec.url, event => {
      if (event.lengthComputable && event.total > 0) onProgress?.(event.loaded / event.total);
    });
    let mesh: T.Mesh | undefined;
    source.scene.traverse(object => { if (!mesh && object instanceof T.Mesh) mesh = object; });
    if (!mesh) return null;
    mesh.updateWorldMatrix(true, false);
    const raw = mesh.geometry.clone();
    for (const name of Object.keys(raw.attributes)) {
      const attribute = raw.getAttribute(name);
      if (attribute) raw.setAttribute(name, toFloatAttribute(attribute));
    }
    raw.applyMatrix4(mesh.matrixWorld);
    // 部分导出（Blender）以 -X 为正面：先转到 +Z 朝前，再居中与归一。
    if (spec.yaw) raw.applyMatrix4(new T.Matrix4().makeRotationY(spec.yaw));
    raw.computeBoundingBox();
    if (!raw.boundingBox) return null;
    // 重新归一到 1.92 的设计坐标，权重函数与具体导出尺寸解耦。
    const box = raw.boundingBox;
    const rawHeight = box.max.y - box.min.y;
    if (!Number.isFinite(rawHeight) || rawHeight <= 0) return null;
    const unit = UNIT_HEIGHT / rawHeight;
    raw.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
    raw.scale(unit, unit, unit);

    const { skinIndex, skinWeight } = computeSkin(raw, spec.weight);
    raw.setAttribute('skinIndex', new T.Uint16BufferAttribute(skinIndex, 4));
    raw.setAttribute('skinWeight', new T.Float32BufferAttribute(skinWeight, 4));

    const matrix = new T.Matrix4()
      .makeTranslation(0, spec.bottom, 0)
      .multiply(new T.Matrix4().makeScale(spec.height / UNIT_HEIGHT, spec.height / UNIT_HEIGHT, spec.height / UNIT_HEIGHT));
    raw.applyMatrix4(matrix);
    raw.computeBoundingBox();
    raw.computeBoundingSphere();

    const first = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const material = first.clone() as T.MeshStandardMaterial;
    // 贴图是哑光黏土/软胶材质：ORM 贴图的金属度通道为 0，直接关闭金属度采样避免高光噪点。
    material.metalness = 0;
    material.metalnessMap = null;
    material.roughness = 1;
    for (const key of ['map', 'normalMap', 'roughnessMap'] as const) {
      const texture = material[key];
      if (texture) texture.anisotropy = Math.max(texture.anisotropy, 8);
    }
    material.needsUpdate = true;
    return { geometry: raw, material, spec };
  } catch (error) {
    console.warn(`校园角色模型载入失败：${id}`, error);
    return null;
  }
}

const preloadIds = Object.keys(SPECS) as ImportedId[];
const preloadProgress = new Map<ImportedId, number>(preloadIds.map(id => [id, 0]));
const preloadListeners = new Set<(progress: number) => void>();
let preloadTask: Promise<boolean> | null = null;

function totalPreloadProgress() {
  let total = 0;
  for (const value of preloadProgress.values()) total += value;
  return total / preloadIds.length;
}

function reportPreloadProgress(id: ImportedId, progress: number) {
  preloadProgress.set(id, Math.max(preloadProgress.get(id) ?? 0, Math.min(1, progress)));
  const total = totalPreloadProgress();
  for (const listener of preloadListeners) listener(total);
}

/**
 * 预加载导入角色。需在创建世界之前 await，这样玩家、好友、门卫、
 * 迎新志愿者、行人、运动员都会直接生成 GLB 模型；任何一方失败时
 * `createMascot` 会自动回退到程序化模型，不影响游戏启动。
 *
 * 任务在模块内共享：开场页空闲时预热过、或关掉开场后再次调用，
 * 都会复用同一次下载，并持续向新的监听者回报当前真实进度。
 */
export function preloadMascotAssets(onProgress?: (progress: number) => void): Promise<boolean> {
  if (onProgress) {
    preloadListeners.add(onProgress);
    onProgress(totalPreloadProgress());
  }
  preloadTask ??= Promise.all(preloadIds.map(async id => {
    let task = templates.get(id);
    if (!task) { task = loadTemplate(id, progress => reportPreloadProgress(id, progress)); templates.set(id, task); }
    const template = await task;
    // Treat completed or failed assets as settled. Failed imports use the existing procedural stand-in.
    reportPreloadProgress(id, 1);
    resolved[id] = template;
    return !!template;
  })).then(results => results.every(Boolean));
  return onProgress
    ? preloadTask.finally(() => { preloadListeners.delete(onProgress); })
    : preloadTask;
}

/** 某个 id 的 GLB 模板是否已经就绪。 */
export function hasImportedMascot(id: MascotId): boolean {
  return isImportedId(id) && !!resolved[id];
}

/* ------------------------------------------------------------------ *
 * 实例工厂                                                           *
 * ------------------------------------------------------------------ */

export type ImportedMascot = {
  group: T.Group;
  animate(elapsed: number, moving: boolean): void;
  dispose(): void;
};

/**
 * 用已加载的 GLB 模板构建一个可动画角色；模板未就绪时返回 null，
 * 由 `createMascot` 回退到程序化模型。
 */
export function createImportedMascot(id: MascotId, name?: string): ImportedMascot | null {
  if (!isImportedId(id)) return null;
  const template = resolved[id];
  if (!template) return null;
  const { spec } = template;
  const k = spec.height / UNIT_HEIGHT;
  const at = (p: Joint, side = 1) => new T.Vector3(p[0] * side * k, p[1] * k + spec.bottom, p[2] * k);

  const group = new T.Group();
  group.name = name ?? `mascot-${id}`;
  const bone = (boneName: string) => { const b = new T.Bone(); b.name = boneName; return b; };

  /* 躯干与头 -------------------------------------------------------- */
  const jacket = bone('jacket');
  const head = bone('head');
  head.position.copy(at(spec.headCenter));
  jacket.add(head);
  group.add(jacket);

  /* 手臂：肩部骨骼沿真实肩→手连线设置静止倾角，A 字站姿自然。 -------- */
  const arms: T.Bone[] = [], armSkins: T.Bone[] = [], hands: T.Bone[] = [];
  const armRest: number[] = [];
  for (const side of SIDES) {
    const label = side < 0 ? 'left' : 'right';
    const shoulderP = at(spec.shoulder, side), handP = at(spec.hand, side);
    const arm = bone(`${label}-arm`);
    arm.position.copy(shoulderP);
    const dx = handP.x - shoulderP.x, dy = shoulderP.y - handP.y;
    const restZ = Math.atan2(dx, dy);
    arm.rotation.z = restZ;
    arm.userData.restZ = restZ;
    arm.userData.restY = shoulderP.y;
    arm.userData.restQuaternion = arm.quaternion.clone();

    const handLocal = handP.clone().sub(shoulderP).applyQuaternion(arm.quaternion.clone().invert());
    arm.userData.handY = handLocal.y;
    const skin = bone(`${label}-arm-skin`);
    skin.userData.span = shoulderP.distanceTo(handP);
    skin.userData.topOffset = .02;
    arm.add(skin);
    const hand = bone(`${label}-hand`);
    hand.position.copy(handLocal);
    arm.add(hand);
    group.add(arm);
    arms.push(arm); armSkins.push(skin); hands.push(hand); armRest.push(restZ);
  }

  /* 腿：髋部为枢轴，脚掌是独立骨骼，骑行时可以拉伸并保持脚底朝向。 */
  const legs: T.Bone[] = [], legSkins: T.Bone[] = [], feet: T.Bone[] = [];
  for (const side of SIDES) {
    const label = side < 0 ? 'left' : 'right';
    const hipP = at(spec.hip, side), footP = at(spec.foot, side);
    const leg = bone(`${label}-thigh`);
    leg.position.copy(hipP);
    const skin = bone(`${label}-leg-skin`);
    skin.userData.span = hipP.distanceTo(footP);
    skin.userData.topOffset = .02;
    leg.add(skin);
    const foot = bone('rounded-foot');
    foot.position.copy(footP).sub(hipP);
    leg.add(foot);
    group.add(leg);
    legs.push(leg); legSkins.push(skin); feet.push(foot);
  }

  /* 蒙皮网格 -------------------------------------------------------- */
  const geometry = template.geometry.clone();
  const material = template.material.clone();
  const mesh = new T.SkinnedMesh(geometry, material);
  mesh.name = `imported-${id}-skinned-mesh`;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  group.add(mesh);
  group.updateMatrixWorld(true);
  const skeleton = new T.Skeleton([
    jacket, head, armSkins[0], hands[0], armSkins[1], hands[1], legSkins[0], feet[0], legSkins[1], feet[1],
  ]);
  mesh.bind(skeleton, new T.Matrix4());

  /* 配饰尺寸：帽子、围巾、头盔与徽章按大头比例适配。 ------------------ */
  group.userData.importedMascot = id;
  group.userData.bodyMesh = mesh;
  head.userData.helmetScale = spec.gear.helmetScale;
  head.userData.helmetY = spec.gear.helmetY;
  /* 头盔贴合：用蒙皮权重挑出 head 主导的顶点，量出头部包围盒（相对 head 骨骼原点）。
     各 GLB 角色的头大小 / 高低并不一样，按固定倍数硬套头盔会让壳悬在头顶像飞碟；
     骑行时（mascot-riding）按这组尺寸把头盔扣到头上。 */
  {
    const position = geometry.getAttribute('position');
    const skinIndex = geometry.getAttribute('skinIndex');
    const skinWeight = geometry.getAttribute('skinWeight');
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    if (position && skinIndex && skinWeight) {
      for (let i = 0; i < position.count; i++) {
        let w = 0;
        for (let k = 0; k < 4; k++) if (skinIndex.getComponent(i, k) === BONE_HEAD) w += skinWeight.getComponent(i, k);
        if (w < .6) continue;
        const px = position.getX(i), py = position.getY(i), pz = position.getZ(i);
        if (px < minX) minX = px; if (px > maxX) maxX = px;
        if (py < minY) minY = py; if (py > maxY) maxY = py;
        if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
      }
    }
    if (minX < maxX && minY < maxY && minZ < maxZ) {
      head.userData.helmetFit = {
        cx: (minX + maxX) / 2 - head.position.x, cy: (minY + maxY) / 2 - head.position.y, cz: (minZ + maxZ) / 2 - head.position.z,
        rx: (maxX - minX) / 2, ry: (maxY - minY) / 2, rz: (maxZ - minZ) / 2,
      };
    }
  }
  head.userData.winterGear = {
    capScale: spec.gear.capScale, capY: spec.gear.capY,
    scarfScale: spec.gear.scarfScale, scarfY: spec.gear.scarfY,
  };
  head.userData.guardCapScale = spec.gear.guardCapScale;
  head.userData.guardVisorZ = spec.gear.guardVisorZ;
  jacket.userData.badge = spec.gear.badge;

  const phaseOffset = ({ xiaodaidai: 2, jiaozi: 3, naiwa: 4, doubao: 5, juzi: 6 })[id] * .43;
  let disposed = false;

  return {
    group,
    animate(elapsed: number, moving: boolean) {
      if (disposed) return;
      const phase = elapsed * 8.8 + phaseOffset;
      jacket.position.y = moving ? Math.abs(Math.sin(phase)) * .035 : 0;
      jacket.rotation.x = moving ? -.055 : 0;
      for (let index = 0; index < 2; index++) {
        arms[index].rotation.set(
          moving ? Math.sin(phase + index * Math.PI) * .48 : 0, 0,
          armRest[index] + (moving ? (index ? -.08 : .08) : 0),
        );
        legs[index].rotation.set(moving ? Math.sin(phase + index * Math.PI) * .52 : 0, 0, 0);
      }
      head.rotation.set(0, 0, moving ? Math.sin(phase * .5) * .014 : 0);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      skeleton.dispose();
      geometry.dispose();
      material.dispose();
      group.clear();
    },
  };
}

/** 测试与调试用：导出规格，便于单测检查枢轴与装备适配数据。 */
export const importedRigSpecs = SPECS;
