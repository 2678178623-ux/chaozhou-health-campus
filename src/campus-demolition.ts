import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { playCampusEffect } from './campus-audio';

export type DemolitionTarget = {
  id: string;
  name: string;
  group: THREE.Group;
  accent?: string;
  collapseGroups?: THREE.Group[];
};

export type DemolitionWeapon = 'rocket' | 'gatling';

export type DemolitionState = {
  /** 校园破坏模式（含建筑坍塌）是否启动；自由持械时为 false。 */
  active: boolean;
  /** 不进入破坏模式、直接把武器拿出来玩。 */
  freeCarry: boolean;
  /** 任意一种持械状态：武器可见、可切换、可开火。 */
  armed: boolean;
  weapon: DemolitionWeapon;
  fireInterval: number;
  hits: number;
  buildingsDamaged: number;
  buildingsDestroyed: number;
  destroyedBuildingIds: string[];
  shotsInFlight: number;
  lastTarget: string;
  message: string;
};

type TargetRecord = {
  target: DemolitionTarget;
  originalVisible: boolean;
  originalCollapseVisibility: boolean[];
  damage: number;
  /** 已进入的结构受损阶段：0 完好、1 受损、2 严重受损、3 濒临坍塌。 */
  stage: number;
  hits: number;
  materials: THREE.MeshStandardMaterial[];
  /** 命中处崩落的混凝土边缘材质。 */
  rimMaterial: THREE.MeshStandardMaterial;
  /** 损伤阶段累积在墙面上的破口 / 焦痕标记，按建造顺序保存，超出上限时移除最早的。 */
  markGroups: THREE.Group[];
  /** 持续冒烟 / 起火的取样点（命中点沿法线外推一点）。 */
  impactPoints: THREE.Vector3[];
  plumeTimer: number;
  /** 首次命中时替换为按楼栋克隆的材质，用于随结构损伤逐级熏黑；复原时换回原材质。 */
  tintEntries: { mesh: THREE.Mesh; original: THREE.Material | THREE.Material[] }[];
  tintClones: Map<THREE.Material, THREE.MeshStandardMaterial>;
  /** 坍塌后经过的秒数（未坍塌为 0）：达到时限后清走废墟并自动重建校舍。 */
  ruinAge: number;
  /** 本楼坍塌产生的废墟组（campus-demolition-rubble），重建时整组移出。 */
  rubble: THREE.Group | null;
  /** 本楼世界空间包围球（惰性计算、失效时清空）：开火时先用它粗筛，只对最近的候选楼栋做网格级射线检测。 */
  bounds: THREE.Sphere | null;
};
type Shot = {
  mesh: THREE.Object3D;
  from: THREE.Vector3;
  to: THREE.Vector3;
  normal: THREE.Vector3;
  target?: TargetRecord;
  elapsed: number;
  duration: number;
  trailAt: number;
  weapon: DemolitionWeapon;
};
type Effect = {
  mesh: THREE.Object3D;
  material: THREE.Material;
  life: number;
  duration: number;
  kind: 'smoke' | 'fire' | 'flash' | 'spark' | 'ring' | 'trail';
  velocity: THREE.Vector3;
  endScale: number;
  /** 短命特效材质的复用池标识：有池则归还复用，没有池则按原逻辑 dispose。 */
  pool?: string;
};
type Debris = {
  mesh: THREE.Mesh;
  body: CANNON.Body | null;
  age: number;
  persistent: boolean;
  /** 坍塌楼体的持久碎块所属的楼栋记录，用于自动重建时精确回收。 */
  owner?: TargetRecord;
};

const fireIntervals: Record<DemolitionWeapon, number> = { rocket: .48, gatling: .115 };

const zAxis = new THREE.Vector3(0, 0, 1);
const gravity = new THREE.Vector3(0, -20, 0);
const rocketSpeed = 112;
/** 建筑结构耐久（点）。火箭每发 14 点（约 8 发），加特林每发 1 点（约 100 发持续扫射）才坍塌。 */
export const structureDurability = 100;
export const weaponDamage: Record<DemolitionWeapon, number> = { rocket: 14, gatling: 1 };
/** 结构受损阶段阈值（占耐久比例）：受损 / 严重受损；到达耐久即坍塌。 */
const stageThresholds = [.45, .75] as const;
const stageLabels = ['', '受损', '严重受损', '濒临坍塌'] as const;
const maxMarkGroups = 26;
/** 连射 / 坍塌时特效与碎块的硬上限，避免主线程、draw call 与显存无上限增长。 */
const maxLiveEffects = 320;
const maxLiveDebris = 320;
/** 每种短命特效材质最多保留的复用实例数（超出则按原逻辑释放）。 */
const maxPooledPerKind = 16;
/**
 * 短命特效材质的「配方」：池化复用（effectMaterial）与启动预热（createWarmupGroup）共用同一份，
 * 避免「预热用一套参数、真用另一套」导致程序缓存命中不了。
 * key 与各处取材质的键一一对应（impact-smoke-0..3 / plume-smoke-0..2 / stage-dust-0..2 …）。
 */
const effectRecipes: Record<string, { color: string; opacity: number; additive?: boolean; doubleSide?: boolean }> = {
  'muzzle-flash': { color: '#fff2bd', opacity: .98, additive: true },
  'stage-ring': { color: '#d8c6a6', opacity: .62 },
  'stage-dust-0': { color: '#8a7f70', opacity: .6 },
  'stage-dust-1': { color: '#a39785', opacity: .6 },
  'stage-dust-2': { color: '#6f675c', opacity: .6 },
  'plume-smoke-0': { color: '#2a2c2c', opacity: .5 },
  'plume-smoke-1': { color: '#3a3a38', opacity: .5 },
  'plume-smoke-2': { color: '#4b4741', opacity: .5 },
  'plume-ember': { color: '#ff9a3d', opacity: .85, additive: true },
  'impact-flash': { color: '#fff9d8', opacity: .95, additive: true },
  'impact-fire': { color: '#ff7b27', opacity: .94, additive: true },
  'impact-ring': { color: '#ffcf75', opacity: .88 },
  'impact-smoke-0': { color: '#202526', opacity: .68 },
  'impact-smoke-1': { color: '#303536', opacity: .68 },
  'impact-smoke-2': { color: '#474746', opacity: .68 },
  'impact-smoke-3': { color: '#5b5a55', opacity: .68 },
  'impact-spark-0': { color: '#ff5c20', opacity: 1, additive: true },
  'impact-spark-1': { color: '#ffe08a', opacity: 1, additive: true },
  'ground-scorch': { color: '#342b24', opacity: .58, doubleSide: true },
  'trail-gatling': { color: '#7fe8f4', opacity: .7, additive: true },
  'trail-rocket': { color: '#ffad55', opacity: .52, additive: true },
};
/** 冲击光的寿命 / 强度（火箭一发约 0.32s、加特林一发 0.1s；连射间隔 0.48 / 0.115s，1–2 盏常驻灯足够轮换）。 */
const blastLightPoolSize = 2;
const sootTint = new THREE.Color('#3f3a35');
/** 每帧弹道朝向复用，避免逐发子弹分配 Vector3。 */
const headingScratch = new THREE.Vector3();
/** aim() 在持械时每帧调用，用到的四元数 / 向量全部复用，避免逐帧分配造成的 GC 抖动。 */
const aimWorldRotation = new THREE.Quaternion();
const aimAnchorRotation = new THREE.Quaternion();
const aimKickRotation = new THREE.Quaternion();
const aimRotation = new THREE.Quaternion();
const aimXAxis = new THREE.Vector3(1, 0, 0);
const aimGrip = new THREE.Vector3();
const aimPosition = new THREE.Vector3();
const aimOffset = new THREE.Vector3();

export type ShotCallback = (origin: THREE.Vector3, direction: THREE.Vector3, weapon: DemolitionWeapon, maxDistance: number) => number | void;

/** Rocket-and-collapse sandbox. Original campus models are restored by cancel() / holster().
 *  arm()/holster() let the two weapons be taken out in ordinary roaming without selecting a mode,
 *  and they hit and collapse campus buildings exactly like the demolition mode does. */
export function createCampusDemolition(
  targets: DemolitionTarget[],
  reducedMotion: boolean,
  groundHeight: (x: number, z: number) => number = () => 0,
  weaponAnchor?: THREE.Object3D,
  onShot?: ShotCallback,
) {
  const group = new THREE.Group();
  group.name = 'campus-demolition-effects';
  group.visible = false;

  const effectsGroup = new THREE.Group();
  effectsGroup.name = 'campus-demolition-fx';
  /**
   * 冲击光常驻池（不随命中新建/删除）。
   * three.js 的着色器程序按「场景里可见灯光数量」分键：此前每次命中都 new 一个 PointLight 再销毁，
   * 第一次命中时全场景所有带灯材质都要为「多 1 盏点光」重新编译 → 主线程被卡住数秒（实测首次开火 6 秒无帧）。
   * 现在预建 1–2 盏 0 强度点光并全程挂在场景里，命中只改强度 / 位置，灯光数量恒定 → 不再重编译。
   */
  const blastLights = Array.from({ length: blastLightPoolSize }, () => {
    const light = new THREE.PointLight('#ff732b', 0, 88, 1.8);
    light.name = 'campus-demolition-blast-light';
    return { light, life: 0, duration: 1, peak: 0 };
  });
  const lightRig = new THREE.Group();
  lightRig.name = 'campus-demolition-lights';
  for (const slot of blastLights) lightRig.add(slot.light);
  /** 让某一格常驻冲击光在命中点闪一下：优先占用剩余寿命最短的一格，连射时在几盏灯之间轮换。 */
  function flashBlastLight(point: THREE.Vector3, peak: number, distance: number, duration: number) {
    let slot = blastLights[0];
    for (const candidate of blastLights) if (candidate.life < slot.life) slot = candidate;
    slot.life = slot.duration = duration;
    slot.peak = peak;
    slot.light.distance = distance;
    slot.light.intensity = peak;
    slot.light.position.copy(point);
  }
  function resetBlastLights() {
    for (const slot of blastLights) { slot.life = 0; slot.light.intensity = 0; }
  }
  const sphereGeometry = new THREE.SphereGeometry(1, 10, 8);
  const smallSphereGeometry = new THREE.SphereGeometry(1, 7, 5);
  const debrisGeometry = new THREE.BoxGeometry(1, 1, 1);
  const fractureGeometries = new Set<THREE.BufferGeometry>();
  const scorchGeometry = new THREE.CircleGeometry(1, 18);
  const ringGeometry = new THREE.TorusGeometry(1, .075, 7, 28);
  const rocketBodyGeometry = new THREE.CylinderGeometry(.105, .15, .86, 10);
  rocketBodyGeometry.rotateX(Math.PI / 2);
  const rocketNoseGeometry = new THREE.ConeGeometry(.15, .32, 10);
  rocketNoseGeometry.rotateX(Math.PI / 2);
  const rocketTailGeometry = new THREE.ConeGeometry(.1, .24, 8);
  rocketTailGeometry.rotateX(-Math.PI / 2);
  const rocketBodyMaterial = new THREE.MeshStandardMaterial({ color: '#26394c', metalness: .74, roughness: .28 });
  const rocketNoseMaterial = new THREE.MeshStandardMaterial({ color: '#e7ae49', metalness: .54, roughness: .32, emissive: '#6d260f', emissiveIntensity: .35 });
  const launcherMaterial = new THREE.MeshStandardMaterial({ color: '#213346', metalness: .76, roughness: .3 });
  const launcherTrimMaterial = new THREE.MeshStandardMaterial({ color: '#31b5ca', metalness: .48, roughness: .28, emissive: '#126378', emissiveIntensity: .44 });
  const gatlingMaterial = new THREE.MeshStandardMaterial({ color: '#455d70', metalness: .74, roughness: .28 });
  const gatlingTrimMaterial = new THREE.MeshStandardMaterial({ color: '#e1b34f', metalness: .58, roughness: .29, emissive: '#68490f', emissiveIntensity: .28 });
  const gatlingGlowMaterial = new THREE.MeshStandardMaterial({ color: '#4bd5df', emissive: '#178594', emissiveIntensity: 1.2, metalness: .35, roughness: .25 });
  const gatlingRoundMaterial = new THREE.MeshBasicMaterial({ color: '#ffe28d', transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false });
  // 建筑破损贴花：柔边烟熏 + 锯齿状破口（混凝土崩边 + 深色内腔 + 放射裂纹），全部共享几何与材质，命中时只新增网格引用。
  const sootTexture = createSootTexture();
  const sootGeometry = new THREE.CircleGeometry(1, 20);
  const sootMaterial = new THREE.MeshBasicMaterial({ map: sootTexture, transparent: true, opacity: .92, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const breachHoleMaterial = new THREE.MeshBasicMaterial({ color: '#171310', transparent: true, opacity: .97, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const breachRimGeometries = [0, 1, 2].map(createJaggedDiscGeometry);
  const crackGeometries = [0, 1].map(createCrackGeometry);
  const crackMaterial = new THREE.LineBasicMaterial({ color: '#26211d', transparent: true, opacity: .82, depthWrite: false });
  const weapon = new THREE.Group();
  weapon.name = 'campus-demolition-weapon';
  const launcher = createLauncher();
  const gatlingModel = createGatling();
  const gatlingRotor = gatlingModel.rotor;
  weapon.add(launcher, gatlingModel.group);
  gatlingModel.group.visible = false;
  weapon.visible = false;
  if (weaponAnchor) weaponAnchor.add(weapon);
  const debrisMaterials = new Map<string, THREE.MeshStandardMaterial[]>();
  const records: TargetRecord[] = targets.map(target => {
    const base = new THREE.Color(target.accent ?? '#c3ac86');
    const materials = [
      new THREE.MeshStandardMaterial({ color: base.clone().multiplyScalar(.78), roughness: .94 }),
      new THREE.MeshStandardMaterial({ color: base.clone().multiplyScalar(1.12), roughness: .91 }),
      new THREE.MeshStandardMaterial({ color: '#777a78', roughness: 1 }),
      new THREE.MeshStandardMaterial({ color: '#aaa69b', roughness: .98 }),
    ];
    debrisMaterials.set(target.id, materials);
    return { target, originalVisible: target.group.visible,
      originalCollapseVisibility: target.collapseGroups?.map(item => item.visible) ?? [], damage: 0, stage: 0, hits: 0, materials,
      rimMaterial: new THREE.MeshStandardMaterial({ color: base.clone().multiplyScalar(.92), roughness: .96, side: THREE.DoubleSide, transparent: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
      markGroups: [], impactPoints: [], plumeTimer: 0, tintEntries: [], tintClones: new Map(), ruinAge: 0, rubble: null, bounds: null };
  });
  const recordByGroup = new Map(records.map(record => [record.target.group, record] as const));
  const physics = new CANNON.World({ gravity: new CANNON.Vec3(0, -18, 0) });
  physics.allowSleep = true;
  const solver = new CANNON.GSSolver();
  solver.iterations = 10;
  physics.solver = solver;
  physics.broadphase = new CANNON.SAPBroadphase(physics);
  physics.defaultContactMaterial.friction = .72;
  physics.defaultContactMaterial.restitution = .12;
  const rubblePhysicsMaterial = new CANNON.Material('campus-rubble');
  const groundPhysicsMaterial = new CANNON.Material('campus-ground');
  physics.addContactMaterial(new CANNON.ContactMaterial(rubblePhysicsMaterial, groundPhysicsMaterial,
    { friction: .78, restitution: .11, contactEquationStiffness: 1e7, contactEquationRelaxation: 4 }));
  const groundBodies = new Map<string, CANNON.Body>();
  const raycaster = new THREE.Raycaster();
  const shots: Shot[] = [];
  const effects: Effect[] = [];
  const debris: Debris[] = [];
  /** 短命特效材质按「种类 + 颜色」分池复用：连射时不再每秒创建 / 销毁上百个材质。 */
  const materialPools = new Map<string, THREE.MeshBasicMaterial[]>();
  /** 预热组里新建的材质（池化配方各一份），dispose 时统一释放。 */
  const warmupMaterials: THREE.Material[] = [];
  /** 烟幕材质按池共享：每帧记录每个池键里离相机最近的烟球系数（1=正常，0=贴脸完全淡出）。 */
  const smokeNearFade = new Map<string, number>();
  function acquireMaterial(key: string, create: () => THREE.MeshBasicMaterial) {
    const material = materialPools.get(key)?.pop();
    if (material) {
      // 复用的材质恢复到「刚创建时」的透明度，保证与原本每次新建材质的首帧表现一致。
      material.opacity = (material.userData.baseOpacity as number) ?? 1;
      return material;
    }
    const created = create();
    created.userData.baseOpacity = created.opacity;
    return created;
  }
  function releaseMaterial(key: string | undefined, material: THREE.Material) {
    if (!key || !(material instanceof THREE.MeshBasicMaterial)) { material.dispose(); return; }
    let pool = materialPools.get(key);
    if (!pool) { pool = []; materialPools.set(key, pool); }
    if (pool.length >= maxPooledPerKind) { material.dispose(); return; }
    pool.push(material);
  }
  function createEffectMaterial(key: string) {
    const recipe = effectRecipes[key];
    return new THREE.MeshBasicMaterial({
      color: recipe.color,
      transparent: true,
      opacity: recipe.opacity,
      blending: recipe.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
      side: recipe.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
  }
  /** 取一个短命特效材质：池里有就复用（acquireMaterial 会还原 baseOpacity），没有就按配方新建。 */
  const effectMaterial = (key: string) => acquireMaterial(key, () => createEffectMaterial(key));
  /** 命中检测的目标列表：只在建筑耐久 / 可见性变化时重建，避免每次开火 filter + map。 */
  const hittable: THREE.Group[] = [];
  let hittableDirty = true;
  function refreshHittable() {
    if (!hittableDirty) return;
    hittable.length = 0;
    for (const record of records) {
      if (record.damage < structureDurability && record.target.group.visible) hittable.push(record.target.group);
    }
    hittableDirty = false;
  }
  /** 开火时的建筑命中：先用每栋楼的包围球粗筛，按「射线进入包围球的距离」排序，
   *  只对最近的候选楼栋做网格级射线检测（直到下一栋的入口距离已经超过已命中的距离）。
   *  原先每发加特林（每秒约 9 发）都要对全部 30 多栋楼的 InstancedMesh 做三角形求交，
   *  连射时单帧就会飙到几十毫秒，主线程被拖到「页面没有响应」。 */
  const pickCandidates: { record: TargetRecord; distance: number }[] = [];
  const pickOffset = new THREE.Vector3();
  function buildingBounds(record: TargetRecord) {
    if (!record.bounds) {
      const sphere = new THREE.Sphere();
      record.target.group.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(record.target.group);
      if (box.isEmpty()) { record.target.group.getWorldPosition(sphere.center); sphere.radius = 0; }
      else box.getBoundingSphere(sphere);
      record.bounds = sphere;
    }
    return record.bounds;
  }
  function pickBuildingCollision(origin: THREE.Vector3, forward: THREE.Vector3, far: number) {
    refreshHittable();
    pickCandidates.length = 0;
    for (const group of hittable) {
      const record = recordByGroup.get(group);
      if (!record) continue;
      const sphere = buildingBounds(record);
      pickOffset.copy(origin).sub(sphere.center);
      const along = pickOffset.dot(forward);
      const c = pickOffset.lengthSq() - sphere.radius * sphere.radius;
      const disc = along * along - c;
      if (disc < 0) continue;
      const root = Math.sqrt(disc);
      const entry = along + root < 0 ? 0 : along - root;   // 起点在球内时从 0 算起
      if (entry > far) continue;
      pickCandidates.push({ record, distance: entry });
    }
    if (!pickCandidates.length) return undefined;
    pickCandidates.sort((a, b) => a.distance - b.distance);
    let best: THREE.Intersection | undefined;
    let limit = far;
    for (const candidate of pickCandidates) {
      if (candidate.distance > limit) break;   // 后面的楼比已命中的还远，不可能更近
      raycaster.set(origin, forward);
      raycaster.near = 0;
      raycaster.far = limit;
      const hit = raycaster.intersectObject(candidate.record.target.group, true)[0];
      if (hit) { best = hit; limit = hit.distance; }
    }
    return best;
  }
  let active = false;
  let freeCarry = false;
  const armed = () => active || freeCarry;
  let selectedWeapon: DemolitionWeapon = 'rocket';
  let cooldown = 0;
  let hits = 0;
  let lastTarget = '';
  let message = '瞄准校园建筑，按住鼠标左键或 J 持续开火';
  let aimedDirection = new THREE.Vector3(0, 0, -1);
  let muzzle = new THREE.Vector3();
  let weaponKick = 0;
  let weaponSpinTime = 0;

  const state = (): DemolitionState => {
    // 每帧都会被 HUD / walk-scene 读取：一次遍历得出全部统计，避免 4 次 filter/map 的重复遍历与临时数组。
    let buildingsDamaged = 0;
    let buildingsDestroyed = 0;
    const destroyedBuildingIds: string[] = [];
    for (const record of records) {
      if (record.damage > 0) buildingsDamaged++;
      if (record.damage >= structureDurability) {
        buildingsDestroyed++;
        destroyedBuildingIds.push(record.target.id);
      }
    }
    return {
      active,
      freeCarry,
      armed: armed(),
      weapon: selectedWeapon,
      fireInterval: fireIntervals[selectedWeapon],
      hits,
      buildingsDamaged,
      buildingsDestroyed,
      destroyedBuildingIds,
      shotsInFlight: shots.length,
      lastTarget,
      message,
    };
  };

  /** 特效 / 碎块的统一回收：池化材质归还复用池，其余按原逻辑释放。 */
  function retireEffect(index: number) {
    const effect = effects[index];
    effect.mesh.removeFromParent();
    releaseMaterial(effect.pool, effect.material);
    effects.splice(index, 1);
  }
  function retireDebris(index: number) {
    const piece = debris[index];
    piece.mesh.removeFromParent();
    if (piece.body) physics.removeBody(piece.body);
    debris.splice(index, 1);
  }
  function clearEffects() {
    hittableDirty = true;
    resetBlastLights();
    for (const shot of shots) shot.mesh.removeFromParent();
    shots.length = 0;
    for (const effect of effects) {
      effect.mesh.removeFromParent();
      releaseMaterial(effect.pool, effect.material);
    }
    effects.length = 0;
    for (const piece of debris) {
      piece.mesh.removeFromParent();
      if (piece.body) physics.removeBody(piece.body);
    }
    debris.length = 0;
    for (const body of groundBodies.values()) physics.removeBody(body);
    groundBodies.clear();
    effectsGroup.clear();
    for (const record of records) {
      record.markGroups.length = 0;
      record.impactPoints.length = 0;
      record.plumeTimer = 0;
      record.ruinAge = 0;
      record.rubble = null;
    }
    for (const geometry of fractureGeometries) geometry.dispose();
    fractureGeometries.clear();
  }

  function restoreTargets() {
    hittableDirty = true;
    for (const record of records) {
      record.target.group.visible = record.originalVisible;
      record.target.collapseGroups?.forEach((item, index) => { item.visible = record.originalCollapseVisibility[index] ?? true; });
      restoreDamageTint(record);
      record.damage = 0;
      record.stage = 0;
      record.hits = 0;
      record.plumeTimer = 0;
      record.ruinAge = 0;
      record.rubble = null;
    }
  }

  /** 坍塌多少秒后自动清走废墟并重建校舍。 */
  const ruinSeconds = 12;
  /**
   * 被毁楼栋的自动重建：回收本楼的碎块（刚体 + 网格 + 独立碎裂几何体）、移走废墟组与残余焦痕，
   * 恢复楼体与室内组的显隐并清空损伤。没有这一步，每次坍塌都会留下 48–112 块永久碎块，
   * 既让校园里堆满灰色方块废墟，也让刚体 / draw call 随着连续破坏越积越多。
   */
  function rebuildTarget(record: TargetRecord) {
    for (let i = debris.length - 1; i >= 0; i--) {
      const piece = debris[i];
      if (piece.owner !== record) continue;
      piece.mesh.removeFromParent();
      if (piece.body) physics.removeBody(piece.body);
      if (piece.mesh.geometry !== debrisGeometry) {
        fractureGeometries.delete(piece.mesh.geometry);
        piece.mesh.geometry.dispose();
      }
      debris.splice(i, 1);
    }
    record.rubble?.removeFromParent();
    record.rubble = null;
    for (const mark of record.markGroups) mark.removeFromParent();
    record.markGroups.length = 0;
    record.impactPoints.length = 0;
    record.plumeTimer = 0;
    record.ruinAge = 0;
    record.target.group.visible = record.originalVisible;
    record.target.collapseGroups?.forEach((item, index) => { item.visible = record.originalCollapseVisibility[index] ?? true; });
    restoreDamageTint(record);
    record.damage = 0;
    record.stage = 0;
    record.hits = 0;
    hittableDirty = true;
    message = `${record.target.name}废墟已清理 · 校舍已重建`;
  }

  /** 武器与特效层的显隐收敛到一处：破坏模式与自由持械共用同一把视模。 */
  function showWeapon() {
    if (!weaponAnchor && weapon.parent !== group) group.add(weapon);
    if (effectsGroup.parent !== group) group.add(effectsGroup);
    weapon.visible = true;
    group.visible = true;
  }

  function start() {
    clearEffects();
    restoreTargets();
    hits = 0;
    cooldown = 0;
    weaponKick = weaponSpinTime = 0;
    selectedWeapon = 'rocket';
    launcher.visible = true;
    gatlingModel.group.visible = false;
    lastTarget = '';
    message = '瞄准校园建筑，按住鼠标左键或 J 持续开火';
    active = true;
    freeCarry = false;
    showWeapon();
    return state();
  }

  /** 不进入校园破坏模式，直接在普通漫游里拔出两把武器之一；瞄准建筑开火即可造成损伤并让它坍塌。 */
  function arm(next?: DemolitionWeapon) {
    if (active) { if (next) setWeapon(next); return state(); }
    freeCarry = true;
    clearEffects();
    cooldown = 0;
    weaponKick = weaponSpinTime = 0;
    hits = 0;
    lastTarget = '';
    if (next) selectedWeapon = next;
    launcher.visible = selectedWeapon === 'rocket';
    gatlingModel.group.visible = selectedWeapon === 'gatling';
    showWeapon();
    playCampusEffect('equip');
    message = selectedWeapon === 'rocket'
      ? '自由持械 · 火箭发射器已拔出 · 按住鼠标左键或 J 连射 · 约 8 发摧毁建筑'
      : '自由持械 · 加特林已拔出 · 按住鼠标左键或 J 连射 · 持续扫射摧毁建筑';
    return state();
  }

  /** 收起自由持械的武器；若正在破坏模式则由 cancel() 统一处理。 */
  function holster() {
    if (active) return cancel();
    if (!freeCarry) return state();
    clearEffects();
    restoreTargets();
    freeCarry = false;
    cooldown = 0;
    weaponSpinTime = 0;
    weapon.visible = false;
    if (!weaponAnchor) weapon.removeFromParent();
    effectsGroup.removeFromParent();
    group.visible = false;
    message = '';
    return state();
  }

  function cancel() {
    clearEffects();
    restoreTargets();
    active = false;
    cooldown = 0;
    weaponSpinTime = 0;
    hits = 0;
    lastTarget = '';
    message = '';
    // 结束破坏模式时，若玩家此前是自由持械，则武器继续留在手上而不是被一起收走。
    if (freeCarry) {
      arm();
      return state();
    }
    weapon.visible = false;
    if (!weaponAnchor) weapon.removeFromParent();
    effectsGroup.removeFromParent();
    group.visible = false;
    return state();
  }

  function aim(position: THREE.Vector3, direction: THREE.Vector3) {
    aimedDirection.copy(direction).normalize();
    const worldRotation = aimWorldRotation.setFromUnitVectors(zAxis, aimedDirection);
    if (weaponAnchor) {
      weaponAnchor.updateWorldMatrix(true, false);
      const localRotation = weaponAnchor.getWorldQuaternion(aimAnchorRotation).invert().multiply(worldRotation);
      if (weaponKick > 0 && !reducedMotion) {
        localRotation.multiply(aimKickRotation.setFromAxisAngle(aimXAxis, -.09 * weaponKick));
      }
      const grip = aimGrip.set(0, selectedWeapon === 'gatling' ? -.31 : -.25, selectedWeapon === 'gatling' ? -.22 : -.2);
      weapon.quaternion.copy(localRotation);
      weapon.position.copy(grip.applyQuaternion(localRotation).negate());
    } else {
      weapon.position.copy(position);
      weapon.quaternion.copy(worldRotation);
      if (weaponKick > 0 && !reducedMotion) {
        weapon.quaternion.multiply(aimKickRotation.setFromAxisAngle(aimXAxis, -.09 * weaponKick));
      }
    }
    weapon.updateWorldMatrix(true, false);
    weapon.getWorldPosition(aimPosition);
    weapon.getWorldQuaternion(aimRotation);
    muzzle.copy(aimPosition).add(aimOffset.set(0, 0, selectedWeapon === 'gatling' ? .715 : .94).applyQuaternion(aimRotation));
  }

  function setWeapon(next: DemolitionWeapon) {
    if (!armed()) return state();
    const changed = next !== selectedWeapon;
    selectedWeapon = next;
    launcher.visible = next === 'rocket';
    gatlingModel.group.visible = next === 'gatling';
    cooldown = 0;
    weaponSpinTime = 0;
    if (changed) playCampusEffect('equip');
    message = freeCarry && !active
      ? (next === 'rocket' ? '自由持械 · 火箭发射器 · 按住开火 · 约 8 发摧毁建筑' : '自由持械 · 加特林 · 按住连射 · 持续扫射摧毁建筑')
      : next === 'rocket' ? '火箭发射器 · 按住连射 · 约 8 发使建筑坍塌' : '加特林 · 按住连射 · 持续命中使建筑坍塌';
    return state();
  }

  function fire(origin = muzzle, direction = aimedDirection) {
    if (!armed() || cooldown > 0) return false;
    const shotWeapon = selectedWeapon;
    cooldown = fireIntervals[shotWeapon];
    playCampusEffect(shotWeapon);
    weaponKick = 1;
    if (shotWeapon === 'gatling') weaponSpinTime = .24;
    const forward = direction.clone().normalize();
    const collision = pickBuildingCollision(origin, forward, 220);
    const buildingTarget = collision ? resolveTarget(collision.object) : undefined;
    const buildingDistance = collision?.distance ?? 220;
    const groundHit = findGroundIntersection(origin, forward, Math.min(220, buildingDistance));
    const actorDistance = onShot?.(origin.clone(), forward.clone(), shotWeapon, Math.min(buildingDistance, groundHit?.distance ?? 220));
    const actorWins = typeof actorDistance === 'number' && Number.isFinite(actorDistance) && actorDistance > 0 && actorDistance < buildingDistance && (!groundHit || actorDistance < groundHit.distance);
    const groundWins = !actorWins && !!groundHit && groundHit.distance < buildingDistance;
    const target = !actorWins && !groundWins ? buildingTarget : undefined;
    const destination = actorWins
      ? origin.clone().addScaledVector(forward, actorDistance!)
      : groundWins ? groundHit!.point : collision?.point.clone() ?? origin.clone().addScaledVector(forward, 112);
    let normal = collision?.face?.normal.clone()
      .applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(collision.object.matrixWorld)).normalize()
      ?? forward.clone().negate();
    if (groundWins) normal.set(0, 1, 0);
    if (actorWins) normal.copy(forward).negate();
    const projectile = shotWeapon === 'rocket'
      ? createRocket(rocketBodyGeometry, rocketNoseGeometry, rocketTailGeometry, rocketBodyMaterial, rocketNoseMaterial)
      : createGatlingRound();
    projectile.position.copy(origin);
    projectile.quaternion.setFromUnitVectors(zAxis, destination.clone().sub(origin).normalize());
    effectsGroup.add(projectile);
    const muzzleMaterial = effectMaterial('muzzle-flash');
    const muzzleFlash = new THREE.Mesh(sphereGeometry, muzzleMaterial);
    muzzleFlash.name = 'campus-demolition-muzzle-flash';
    muzzleFlash.position.copy(origin).addScaledVector(forward, .52);
    muzzleFlash.scale.set(.18, .18, .46);
    muzzleFlash.quaternion.copy(projectile.quaternion);
    addEffect(muzzleFlash, muzzleMaterial, 'flash', shotWeapon === 'gatling' ? .075 : .14, new THREE.Vector3(), shotWeapon === 'gatling' ? 1.5 : 2.8, 'muzzle-flash');
    const distance = origin.distanceTo(destination);
    // 自由持械与破坏模式用同一套命中判定：火箭 14 点 / 加特林 1 点结构损伤，累计 100 点坍塌；
    // 每次有效命中都会给楼体叠加焦痕、破口、崩块与逐级熏黑，而不是只留几个黑印。
    shots.push({ mesh: projectile, from: origin.clone(), to: destination, normal,
      target, elapsed: 0,
      duration: Math.max(.04, distance / (shotWeapon === 'gatling' ? 185 : rocketSpeed)), trailAt: 0, weapon: shotWeapon });
    const prefix = freeCarry && !active ? '自由持械 · ' : '';
    message = target
      ? `${prefix}${shotWeapon === 'gatling' ? '加特林命中' : '火箭命中'} · ${target.target.name}`
      : `${prefix}${shotWeapon === 'gatling' ? '加特林开火' : '火箭已发射'}`;
    return true;
  }

  function addEffect(mesh: THREE.Object3D, material: THREE.Material, kind: Effect['kind'], duration: number,
    velocity = new THREE.Vector3(), endScale = 1, pool?: string) {
    // 极端连射下淘汰最老的特效，保证 draw call 与材质数量始终有上界。
    if (effects.length >= maxLiveEffects) retireEffect(0);
    effectsGroup.add(mesh);
    effects.push({ mesh, material, kind, life: duration, duration, velocity, endScale, pool });
  }

  function findGroundIntersection(origin: THREE.Vector3, direction: THREE.Vector3, far: number) {
    if (direction.y >= -.001 || far <= 0) return null;
    const heightDifference = (distance: number) => {
      const x = origin.x + direction.x * distance;
      const y = origin.y + direction.y * distance;
      const z = origin.z + direction.z * distance;
      return y - groundHeight(x, z);
    };
    let previousDistance = 0;
    let previousDifference = heightDifference(0);
    if (previousDifference <= 0) return { distance: 0, point: origin.clone() };
    // 粗采样步长由 112 收敛到 40，跨越区间仍由二分精确定位；
    // 地面高度是每发子弹最贵的同步调用（含地形射线），减少重复采样可直接降低开火时的主线程尖刺。
    // 近距命中（楼前几米 / 脚下）时再按射程缩短采样数：320 单位才用满 40 步，5 单位只要 4 步。
    const steps = Math.max(4, Math.min(40, Math.ceil(far / 8)));
    for (let step = 1; step <= steps; step++) {
      const distance = far * step / steps;
      const difference = heightDifference(distance);
      if (difference <= 0 && previousDifference > 0) {
        let low = previousDistance, high = distance;
        for (let iteration = 0; iteration < 12; iteration++) {
          const mid = (low + high) * .5;
          if (heightDifference(mid) > 0) low = mid;
          else high = mid;
        }
        const hitDistance = (low + high) * .5;
        return { distance: hitDistance, point: origin.clone().addScaledVector(direction, hitDistance) };
      }
      previousDistance = distance;
      previousDifference = difference;
    }
    return null;
  }

  function ensureGroundBody(x: number, z: number) {
    const cellSize = 18;
    const ix = Math.floor(x / cellSize), iz = Math.floor(z / cellSize);
    const key = `${ix}:${iz}`;
    let body = groundBodies.get(key);
    if (!body) {
      const centerX = (ix + .5) * cellSize, centerZ = (iz + .5) * cellSize;
      const top = groundHeight(centerX, centerZ);
      body = new CANNON.Body({ mass: 0, material: groundPhysicsMaterial });
      body.addShape(new CANNON.Box(new CANNON.Vec3(cellSize * .5, .4, cellSize * .5)));
      body.position.set(centerX, top - .4, centerZ);
      physics.addBody(body);
      groundBodies.set(key, body);
    }
  }

  function addPhysicsDebris(mesh: THREE.Mesh, velocity: THREE.Vector3, spin: THREE.Vector3, persistent: boolean, owner?: TargetRecord) {
    ensureGroundBody(mesh.position.x, mesh.position.z);
    const sx = Math.max(.06, mesh.scale.x), sy = Math.max(.06, mesh.scale.y), sz = Math.max(.06, mesh.scale.z);
    const volume = sx * sy * sz;
    const body = new CANNON.Body({ mass: THREE.MathUtils.clamp(volume * .22, .25, 48), material: rubblePhysicsMaterial });
    body.addShape(new CANNON.Box(new CANNON.Vec3(sx * .5, sy * .5, sz * .5)));
    body.position.set(mesh.position.x, mesh.position.y, mesh.position.z);
    body.quaternion.setFromEuler(mesh.rotation.x, mesh.rotation.y, mesh.rotation.z, 'XYZ');
    body.velocity.set(velocity.x, velocity.y, velocity.z);
    body.angularVelocity.set(spin.x, spin.y, spin.z);
    body.linearDamping = .16;
    body.angularDamping = .24;
    body.allowSleep = true;
    body.sleepSpeedLimit = .12;
    body.sleepTimeLimit = .65;
    physics.addBody(body);
    if (debris.length >= maxLiveDebris) {
      // 优先淘汰最老的非持久碎块；没有则淘汰最早的一块，避免刚体与网格无上限累积。
      const index = debris.findIndex(piece => !piece.persistent);
      retireDebris(index >= 0 ? index : 0);
    }
    debris.push({ mesh, body, age: 0, persistent, owner });
  }

  function addDebris(position: THREE.Vector3, target: TargetRecord, count: number, spread: number, upward: number,
    parent: THREE.Object3D = effectsGroup) {
    for (let i = 0; i < count; i++) {
      // 崩落的小碎石：约为人物身高的 1/15 ~ 1/4，避免爆出半人高的大石块。
      const size = .11 + Math.random() * .3;
      const mesh = new THREE.Mesh(debrisGeometry, target.materials[Math.floor(Math.random() * target.materials.length)]);
      mesh.name = 'campus-demolition-debris';
      mesh.scale.set(size * (.7 + Math.random() * .75), size * (.5 + Math.random() * .8), size * (.6 + Math.random() * .9));
      mesh.position.copy(position).add(new THREE.Vector3((Math.random() - .5) * spread, Math.random() * spread * .45, (Math.random() - .5) * spread));
      mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      const direction = new THREE.Vector3(Math.random() - .5, .5 + Math.random(), Math.random() - .5).normalize();
      addPhysicsDebris(mesh,
        direction.multiplyScalar(spread * (.7 + Math.random() * 1.05)).add(new THREE.Vector3(0, upward, 0)),
        new THREE.Vector3((Math.random() - .5) * 8, (Math.random() - .5) * 8, (Math.random() - .5) * 8), false);
    }
  }

  /** 命中对象向上回溯到所属楼栋：无论建筑模型嵌套多少层（InstancedMesh / 子 Group）都能正确记到对应建筑。 */
  function resolveTarget(object: THREE.Object3D) {
    for (let node: THREE.Object3D | null = object; node; node = node.parent) {
      const record = records.find(item => item.target.group === node);
      if (record) return record;
    }
    return undefined;
  }

  /** 首次受损时按楼栋克隆外壳材质，随后按结构损伤比例把颜色往烟熏灰黑上拉；未受损楼栋不受影响。 */
  function applyDamageTint(record: TargetRecord) {
    if (!record.tintEntries.length && !record.tintClones.size) {
      record.target.group.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        const source = object.material;
        if (Array.isArray(source) || !(source instanceof THREE.MeshStandardMaterial)) return;
        if (source.transparent) return;
        // 随昼夜变化的自发光材质（全校园共享的窗户玻璃 glass、泳池 pool：campus.setEnvironment 每帧按
        // lampStrength 改写 emissiveIntensity）不能按楼栋克隆：克隆体拿不到后续的昼夜更新，也丢失
        // 了 surfaces 赋予的自定义 program cache key —— 被打坏的楼会整面墙套上「窗户」着色器，
        // 夜里灯全亮 / 白天发灰。这类材质保持共享原样，只熏黑不透明的墙体外壳。
        // 注意：MeshStandardMaterial 的 emissiveIntensity 默认就是 1，只有 emissive 颜色非黑才说明它真在自发光。
        if (source.emissive.getHex() !== 0) return;
        let clone = record.tintClones.get(source);
        if (!clone) {
          clone = source.clone();
          // 保留建筑表面原有的颗粒 / 积雪着色钩子，受损楼栋只变暗、不丢材质细节；
          // 同时沿用源材质的着色器缓存键（surface 的 window/stone/turf… 变体），直接复用已预热的
          // program，既不重新编译也不和别的表面串用同一个着色器程序。
          clone.onBeforeCompile = source.onBeforeCompile;
          clone.customProgramCacheKey = () => source.customProgramCacheKey();
          clone.userData.campusBaseColor = source.color.clone();
          record.tintClones.set(source, clone);
        }
        record.tintEntries.push({ mesh: object, original: source });
        object.material = clone;
      });
    }
    const amount = Math.min(1, record.damage / structureDurability) * .5;
    for (const clone of record.tintClones.values()) {
      const base = clone.userData.campusBaseColor as THREE.Color | undefined;
      if (base) clone.color.copy(base).lerp(sootTint, amount);
    }
  }

  function restoreDamageTint(record: TargetRecord) {
    if (!record.tintEntries.length) return;
    for (const entry of record.tintEntries) entry.mesh.material = entry.original;
    record.tintEntries.length = 0;
    for (const clone of record.tintClones.values()) clone.dispose();
    record.tintClones.clear();
  }

  /** 在命中点留下持久破损：柔边烟熏底 + （火箭或每 4 发加特林）锯齿破口、深色内腔、放射裂纹与崩边混凝土碎块。 */
  function addDamageMark(point: THREE.Vector3, normal: THREE.Vector3, weaponType: DemolitionWeapon, target: TargetRecord, ratio: number) {
    const rocket = weaponType === 'rocket';
    const breach = rocket || target.hits % 4 === 0;
    const radius = rocket ? 1.0 + ratio * .7 + Math.random() * .25 : .2 + Math.random() * .1 + (breach ? .08 : 0);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(zAxis, normal);
    const mark = new THREE.Group();
    mark.name = 'campus-building-damage';
    effectsGroup.add(mark);

    const soot = new THREE.Mesh(sootGeometry, sootMaterial);
    soot.name = 'campus-damage-scorch';
    soot.position.copy(point).addScaledVector(normal, .03 + radius * .006);
    soot.quaternion.copy(quaternion);
    soot.rotateZ(Math.random() * Math.PI * 2);
    const sootSize = rocket ? radius * (1.5 + Math.random() * .35) : radius * (1.7 + Math.random() * .6);
    soot.scale.set(sootSize, sootSize, 1);
    soot.renderOrder = 2;
    mark.add(soot);

    if (breach) {
      const rim = new THREE.Mesh(breachRimGeometries[Math.floor(Math.random() * breachRimGeometries.length)], target.rimMaterial);
      rim.name = 'campus-damage-breach-rim';
      rim.position.copy(point).addScaledVector(normal, .05 + radius * .008);
      rim.quaternion.copy(quaternion);
      rim.rotateZ(Math.random() * Math.PI * 2);
      rim.scale.set(radius * (1 + Math.random() * .14), radius * (1 + Math.random() * .14), 1);
      rim.renderOrder = 3;
      mark.add(rim);

      const hole = new THREE.Mesh(breachRimGeometries[Math.floor(Math.random() * breachRimGeometries.length)], breachHoleMaterial);
      hole.name = 'campus-damage-breach';
      hole.position.copy(point).addScaledVector(normal, .062 + radius * .01);
      hole.quaternion.copy(quaternion);
      hole.rotateZ(Math.random() * Math.PI * 2);
      const holeSize = radius * (rocket ? .68 : .58);
      hole.scale.set(holeSize, holeSize, 1);
      hole.renderOrder = 4;
      mark.add(hole);

      const cracks = new THREE.LineSegments(crackGeometries[Math.floor(Math.random() * crackGeometries.length)], crackMaterial);
      cracks.name = 'campus-damage-cracks';
      cracks.position.copy(point).addScaledVector(normal, .04 + radius * .008);
      cracks.quaternion.copy(quaternion);
      cracks.rotateZ(Math.random() * Math.PI * 2);
      const crackSize = radius * (rocket ? 1.6 : 1.35);
      cracks.scale.set(crackSize, crackSize, 1);
      cracks.renderOrder = 2;
      mark.add(cracks);

      const tangent = new THREE.Vector3().crossVectors(normal, Math.abs(normal.y) > .9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
      const bitangent = new THREE.Vector3().crossVectors(normal, tangent).normalize();
      const chunks = rocket ? (reducedMotion ? 2 : 4) : 2;
      for (let i = 0; i < chunks; i++) {
        const angle = Math.random() * Math.PI * 2;
        const distance = radius * (.55 + Math.random() * .35);
        const spall = new THREE.Mesh(debrisGeometry, target.materials[2 + (i % 2)]);
        spall.name = 'campus-damage-spall';
        spall.position.copy(point)
          .addScaledVector(tangent, Math.cos(angle) * distance)
          .addScaledVector(bitangent, Math.sin(angle) * distance)
          .addScaledVector(normal, radius * (.05 + Math.random() * .07));
        spall.scale.setScalar(Math.max(.12, radius * (.16 + Math.random() * .16)));
        spall.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
        spall.castShadow = true;
        mark.add(spall);
      }
    }

    target.markGroups.push(mark);
    while (target.markGroups.length > maxMarkGroups) target.markGroups.shift()?.removeFromParent();
  }

  function rememberImpact(record: TargetRecord, point: THREE.Vector3, normal: THREE.Vector3) {
    record.impactPoints.push(point.clone().addScaledVector(normal, .35));
    if (record.impactPoints.length > 8) record.impactPoints.shift();
  }

  /** 受损阶段跃升时从命中处崩出一圈尘土与冲击环，明确提示建筑进入新的受损阶段。 */
  function addDustBurst(point: THREE.Vector3, normal: THREE.Vector3, stage: number) {
    const ringKey = 'stage-ring';
    const ringMaterial = effectMaterial(ringKey);
    const ring = new THREE.Mesh(ringGeometry, ringMaterial);
    ring.name = 'campus-damage-stage-ring';
    ring.position.copy(point).addScaledVector(normal, .07);
    ring.quaternion.setFromUnitVectors(zAxis, normal);
    ring.scale.setScalar(.3 + stage * .18);
    addEffect(ring, ringMaterial, 'ring', .5, new THREE.Vector3(), 4 + stage * 2.2, ringKey);
    const count = reducedMotion ? 3 : 5 + stage * 3;
    for (let i = 0; i < count; i++) {
      const dustKey = `stage-dust-${i % 3}`;
      const material = effectMaterial(dustKey);
      material.opacity = .6 + Math.random() * .2;
      const dust = new THREE.Mesh(sphereGeometry, material);
      dust.name = 'campus-damage-dust';
      dust.position.copy(point).addScaledVector(normal, .4 + Math.random() * 1.2);
      dust.position.x += (Math.random() - .5) * 1.6;
      dust.position.y += (Math.random() - .5) * 1.6;
      dust.position.z += (Math.random() - .5) * 1.6;
      dust.scale.setScalar(.4 + Math.random() * .45);
      addEffect(dust, material, 'smoke', 1.2 + Math.random() * 1.3,
        normal.clone().multiplyScalar(1.4 + Math.random() * 1.8).add(new THREE.Vector3((Math.random() - .5) * 1.2, .8 + Math.random() * 1.8, (Math.random() - .5) * 1.2)),
        4.2 + Math.random() * 3 + stage, dustKey);
    }
  }

  /** 受损楼体持续从破口冒出烟尘（严重受损及以上夹带火星），让"正在受损"在两次命中的间隙也看得见。 */
  function spawnDamagePlume(source: THREE.Vector3, stage: number, calm: boolean) {
    const puffs = stage >= 2 ? (calm ? 1 : 2) : 1;
    for (let i = 0; i < puffs; i++) {
      const shade = Math.floor(Math.random() * 3);
      const smokeKey = `plume-smoke-${shade}`;
      const material = effectMaterial(smokeKey);
      material.opacity = .5 + Math.random() * .2;
      const smoke = new THREE.Mesh(smallSphereGeometry, material);
      smoke.name = 'campus-damage-smoke';
      smoke.position.copy(source).add(new THREE.Vector3((Math.random() - .5) * 1.1, (Math.random() - .5) * .9, (Math.random() - .5) * 1.1));
      smoke.scale.setScalar(.35 + Math.random() * .3);
      addEffect(smoke, material, 'smoke', 1.4 + Math.random() * 1.2 + stage * .3,
        new THREE.Vector3((Math.random() - .5) * .7, 1.3 + Math.random() * 1.2 + stage * .35, (Math.random() - .5) * .7), 2.4 + Math.random() * 1.6 + stage * .6, smokeKey);
    }
    if (stage >= 2 && Math.random() < .45) {
      const emberKey = 'plume-ember';
      const material = effectMaterial(emberKey);
      const ember = new THREE.Mesh(smallSphereGeometry, material);
      ember.name = 'campus-damage-ember';
      ember.position.copy(source);
      ember.scale.setScalar(.14 + Math.random() * .12);
      addEffect(ember, material, 'fire', .3 + Math.random() * .25, new THREE.Vector3(), 1.1, emberKey);
    }
  }

  function impact(point: THREE.Vector3, normal: THREE.Vector3, target?: TargetRecord, weaponType: DemolitionWeapon = 'rocket') {
    const gatlingHit = weaponType === 'gatling';
    const flashKey = 'impact-flash';
    const flashMaterial = effectMaterial(flashKey);
    const flash = new THREE.Mesh(sphereGeometry, flashMaterial);
    flash.name = gatlingHit ? 'campus-gatling-impact-flash' : 'campus-demolition-flash';
    flash.position.copy(point);
    flash.scale.setScalar(gatlingHit ? .16 : .55);
    addEffect(flash, flashMaterial, 'flash', gatlingHit ? .075 : .2, new THREE.Vector3(), gatlingHit ? 2.2 : 11, flashKey);

    const fireKey = 'impact-fire';
    const fireMaterial = effectMaterial(fireKey);
    const fire = new THREE.Mesh(sphereGeometry, fireMaterial);
    fire.name = gatlingHit ? 'campus-gatling-impact-puff' : 'campus-demolition-fireball';
    fire.position.copy(point);
    fire.scale.setScalar(gatlingHit ? .12 : .36);
    addEffect(fire, fireMaterial, 'fire', gatlingHit ? .14 : .62, new THREE.Vector3(), gatlingHit ? 1.2 : 7, fireKey);

    // 冲击光走常驻灯池：不再每次命中 new PointLight / 新建材质（那会让全场景着色器重编译）。
    flashBlastLight(point, gatlingHit ? 8 : 48, gatlingHit ? 18 : 88, gatlingHit ? .1 : .32);

    const ringKey = 'impact-ring';
    const ringMaterial = effectMaterial(ringKey);
    const ring = new THREE.Mesh(ringGeometry, ringMaterial);
    ring.name = gatlingHit ? 'campus-gatling-impact-ring' : 'campus-demolition-shockwave';
    ring.position.copy(point).addScaledVector(normal, .06);
    ring.quaternion.setFromUnitVectors(zAxis, normal);
    ring.scale.setScalar(gatlingHit ? .06 : .16);
    addEffect(ring, ringMaterial, 'ring', gatlingHit ? .16 : .42, new THREE.Vector3(), gatlingHit ? 2.4 : 10, ringKey);

    // 加特林每秒 8~9 发，如果每发都炸出一团深色大烟球，持续按住开火时烟会堆在枪口前把画面糊死：
    // 单发只留 1~2 团、更小更淡、寿命更短的烟；火箭保持原来的大烟团。
    const smokeCount = gatlingHit ? (reducedMotion ? 1 : 2) : reducedMotion ? 7 : 19;
    for (let i = 0; i < smokeCount; i++) {
      const smokeKey = `impact-smoke-${i % 4}`;
      const material = effectMaterial(smokeKey);
      material.opacity = gatlingHit ? .34 + Math.random() * .14 : .68 + Math.random() * .2;
      const smoke = new THREE.Mesh(sphereGeometry, material);
      smoke.name = gatlingHit ? 'campus-gatling-impact-smoke' : 'campus-demolition-smoke';
      smoke.position.copy(point).add(new THREE.Vector3((Math.random() - .5) * (gatlingHit ? 1.2 : 2.4), Math.random() * (gatlingHit ? 1.1 : 2.2), (Math.random() - .5) * (gatlingHit ? 1.2 : 2.4)));
      smoke.scale.setScalar(gatlingHit ? .28 + Math.random() * .2 : .42 + Math.random() * .4);
      addEffect(smoke, material, 'smoke', (gatlingHit ? .26 : 2.3) + Math.random() * (gatlingHit ? .2 : 1.5),
        new THREE.Vector3((Math.random() - .5) * 2.2, gatlingHit ? 1.2 + Math.random() * 2 : 3.5 + Math.random() * 4.2, (Math.random() - .5) * 2.2), gatlingHit ? 1.1 + Math.random() * .5 : 7 + Math.random() * 7, smokeKey);
    }

    const sparks = gatlingHit ? (reducedMotion ? 3 : 7) : reducedMotion ? 8 : 24;
    for (let i = 0; i < sparks; i++) {
      const sparkKey = `impact-spark-${i % 3 === 0 ? 0 : 1}`;
      const material = effectMaterial(sparkKey);
      const spark = new THREE.Mesh(smallSphereGeometry, material);
      spark.name = gatlingHit ? 'campus-gatling-impact-spark' : 'campus-demolition-spark';
      spark.position.copy(point);
      spark.scale.setScalar(.12 + Math.random() * .15);
      const angle = Math.random() * Math.PI * 2;
      const speed = gatlingHit ? 1.5 + Math.random() * 3 : 4 + Math.random() * 11;
      addEffect(spark, material, 'spark', (gatlingHit ? .12 : .38) + Math.random() * (gatlingHit ? .12 : .4),
        new THREE.Vector3(Math.cos(angle) * speed, gatlingHit ? 1 + Math.random() * 2 : 2 + Math.random() * 10, Math.sin(angle) * speed), .12, sparkKey);
    }

    if (!target) {
      if (normal.y > .6) {
        const scorchKey = 'ground-scorch';
        const scorchMaterial = effectMaterial(scorchKey);
        const scorch = new THREE.Mesh(scorchGeometry, scorchMaterial);
        scorch.name = 'campus-ground-impact-scorch';
        scorch.position.copy(point).addScaledVector(normal, .045);
        scorch.quaternion.setFromUnitVectors(zAxis, normal);
        scorch.scale.setScalar(weaponType === 'rocket' ? 1.25 : .48);
        addEffect(scorch, scorchMaterial, 'trail', weaponType === 'rocket' ? 16 : 5, new THREE.Vector3(), 1, scorchKey);
      }
      return;
    }
    // 建筑耐久 / 可见性即将变化，下一发重新构建命中目标列表。
    hittableDirty = true;
    const previousStage = target.stage;
    target.damage = Math.min(structureDurability, target.damage + weaponDamage[weaponType]);
    target.hits++;
    hits++;
    lastTarget = target.target.name;
    const destroyed = target.damage >= structureDurability;
    const ratio = target.damage / structureDurability;
    const nextStage = destroyed ? 3 : ratio >= stageThresholds[1] ? 2 : ratio >= stageThresholds[0] ? 1 : 0;
    target.stage = Math.max(target.stage, nextStage);

    if (destroyed) {
      playCampusEffect('collapse');
      target.target.group.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(target.target.group);
      target.target.group.visible = false;
      target.target.collapseGroups?.forEach(item => { item.visible = false; });
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      // 坍塌时把楼体切成更细的网格，碎块尺寸随之降到「小石头」量级。
      const rows = THREE.MathUtils.clamp(Math.ceil(size.y / 1.8), 3, 12);
      const columnsX = THREE.MathUtils.clamp(Math.ceil(size.x / 2.6), 3, 12);
      const columnsZ = THREE.MathUtils.clamp(Math.ceil(size.z / 2.6), 3, 12);
      const gridCount = rows * columnsX * columnsZ;
      const count = Math.min(112, Math.max(48, gridCount));
      const rubble = new THREE.Group();
      rubble.name = 'campus-demolition-rubble';
      effectsGroup.add(rubble);
      target.rubble = rubble;
      target.ruinAge = 0;
      for (let i = 0; i < count; i++) {
        const cell = Math.floor((i + .5) * gridCount / count);
        const ix = cell % columnsX;
        const iz = Math.floor(cell / columnsX) % columnsZ;
        const iy = Math.floor(cell / (columnsX * columnsZ));
        const sx = size.x / columnsX, sy = size.y / rows, sz = size.z / columnsZ;
        const position = new THREE.Vector3(bounds.min.x + (ix + .5) * sx, bounds.min.y + (iy + .5) * sy,
          bounds.min.z + (iz + .5) * sz);
        const fractureGeometry = createFractureGeometry();
        fractureGeometries.add(fractureGeometry);
        const chunk = new THREE.Mesh(fractureGeometry, target.materials[(ix + iz + iy) % target.materials.length]);
        chunk.name = 'campus-demolition-fracture';
        const shrink = .91 + Math.random() * .06;
        chunk.scale.set(Math.max(.18, sx * shrink), Math.max(.18, sy * (.86 + Math.random() * .1)), Math.max(.18, sz * shrink));
        chunk.position.copy(position);
        chunk.rotation.set((Math.random() - .5) * .13, (Math.random() - .5) * .18, (Math.random() - .5) * .13);
        chunk.castShadow = chunk.receiveShadow = true;
        rubble.add(chunk);
        const away = position.clone().sub(point);
        if (away.lengthSq() < .25) away.set(position.x - center.x, .2, position.z - center.z);
        away.y = Math.max(.2, away.y / Math.max(size.y, 1) + .4);
        away.normalize();
        const kick = 1.6 + Math.random() * 3.4;
        addPhysicsDebris(chunk, away.multiplyScalar(kick).add(new THREE.Vector3(0, 1.4 + Math.random() * 2, 0)),
          new THREE.Vector3((Math.random() - .5) * 2.2, (Math.random() - .5) * 2.2, (Math.random() - .5) * 2.2), true, target);
      }
      message = `${target.target.name}已坍塌`;
      return;
    }

    // 真实破损：楼体材质随损伤逐级熏黑，命中点留下焦痕、锯齿破口、放射裂纹与崩边碎块，并按节拍持续冒烟。
    applyDamageTint(target);
    addDamageMark(point, normal, weaponType, target, ratio);
    rememberImpact(target, point, normal);
    if (!gatlingHit) playCampusEffect('hit');
    const debrisCount = gatlingHit ? (target.hits % 3 === 0 ? 6 : 0) : Math.round(14 + ratio * 10);
    if (debrisCount > 0) addDebris(point, target, debrisCount, gatlingHit ? 1.3 : 4.2 + ratio * 4.5, gatlingHit ? 1 : 2.3 + ratio * 2);
    if (target.stage > previousStage) {
      // 跨入新的受损阶段：从命中处再崩落一层碎块并扬起尘土与冲击环，让阶段变化清晰可见。
      addDebris(point, target, (reducedMotion ? 8 : 12) + target.stage * 6, 5.5 + target.stage * 2.4, 3.2 + target.stage * 1.2);
      addDustBurst(point, normal, target.stage);
    }
    const percent = Math.round(ratio * 100);
    const label = stageLabels[target.stage];
    message = `${gatlingHit ? '加特林命中' : '命中'}${target.target.name} · 结构受损 ${percent}%${label ? ` · ${label}` : ''}`;
  }

  function update(delta: number, cameraPosition?: THREE.Vector3) {
    if (!Number.isFinite(delta) || delta <= 0 || !armed()) return state();
    const dt = Math.min(delta, .2);
    // 贴脸烟幕淡出：烟球离相机越近越透明（1.2m 内完全淡出，4.2m 外不受影响），
    // 材质按池共享所以取同一池键中离相机最近的那一刻；不传相机位置时（测试）保持原样。
    if (cameraPosition) {
      smokeNearFade.clear();
      for (const effect of effects) {
        if (effect.kind !== 'smoke' || !effect.pool) continue;
        const level = THREE.MathUtils.smoothstep(effect.mesh.position.distanceTo(cameraPosition), 1.2, 4.2);
        const known = smokeNearFade.get(effect.pool);
        if (known === undefined || level < known) smokeNearFade.set(effect.pool, level);
      }
    }
    cooldown = Math.max(0, cooldown - dt);
    weaponKick = Math.max(0, weaponKick - dt * 7.5);
    weaponSpinTime = Math.max(0, weaponSpinTime - dt);
    gatlingRotor.rotation.z += dt * (weaponSpinTime > 0 ? 78 : 0);
    // 常驻冲击光按寿命衰减到 0（灯光数量恒定，只改强度）。
    for (const slot of blastLights) {
      if (slot.life <= 0) continue;
      slot.life = Math.max(0, slot.life - dt);
      slot.light.intensity = slot.peak * (slot.life / slot.duration);
    }
    for (let i = shots.length - 1; i >= 0; i--) {
      const shot = shots[i];
      shot.elapsed += dt;
      const progress = Math.min(1, shot.elapsed / shot.duration);
      shot.mesh.position.lerpVectors(shot.from, shot.to, progress);
      const heading = headingScratch.subVectors(shot.to, shot.from).normalize();
      shot.mesh.quaternion.setFromUnitVectors(zAxis, heading);
      shot.trailAt -= dt;
      if (shot.trailAt <= 0 && progress < 1) {
        shot.trailAt = shot.weapon === 'gatling' ? .08 : .045;
        const poolKey = `trail-${shot.weapon}`;
        const material = effectMaterial(poolKey);
        const trail = new THREE.Mesh(smallSphereGeometry, material);
        trail.name = shot.weapon === 'gatling' ? 'campus-gatling-tracer' : 'campus-demolition-rocket-trail';
        trail.position.copy(shot.mesh.position).addScaledVector(heading, -.34);
        trail.scale.set(shot.weapon === 'gatling' ? .07 : .13, shot.weapon === 'gatling' ? .07 : .13, shot.weapon === 'gatling' ? .48 : .13 + Math.random() * .08);
        addEffect(trail, material, 'trail', shot.weapon === 'gatling' ? .13 : .24, new THREE.Vector3(0, .35, 0), .02, poolKey);
      }
      if (progress >= 1) {
        impact(shot.to, shot.normal, shot.target, shot.weapon);
        shot.mesh.removeFromParent();
        shots.splice(i, 1);
      }
    }

    for (let i = effects.length - 1; i >= 0; i--) {
      const effect = effects[i];
      if (!Number.isFinite(effect.life)) continue;
      effect.life -= dt;
      const progress = THREE.MathUtils.clamp(1 - effect.life / effect.duration, 0, 1);
      const fade = Math.max(0, 1 - progress);
      if (effect.kind === 'smoke') {
        effect.mesh.position.addScaledVector(effect.velocity, dt);
        effect.mesh.scale.setScalar(.55 + progress * effect.endScale);
        const near = effect.pool ? (smokeNearFade.get(effect.pool) ?? 1) : 1;
        (effect.material as THREE.MeshBasicMaterial).opacity = .72 * fade ** 1.25 * near;
      } else if (effect.kind === 'fire') {
        effect.mesh.scale.setScalar(.35 + Math.sin(progress * Math.PI) * effect.endScale);
        (effect.material as THREE.MeshBasicMaterial).opacity = .94 * fade;
      } else if (effect.kind === 'flash') {
        effect.mesh.scale.setScalar(.2 + progress * effect.endScale);
        if (effect.mesh instanceof THREE.PointLight) effect.mesh.intensity = effect.endScale * fade;
        else (effect.material as THREE.MeshBasicMaterial).opacity = .95 * fade;
      } else if (effect.kind === 'ring') {
        effect.mesh.scale.setScalar(.12 + progress * effect.endScale);
        (effect.material as THREE.MeshBasicMaterial).opacity = .88 * fade;
      } else if (effect.kind === 'spark' || effect.kind === 'trail') {
        effect.velocity.addScaledVector(gravity, dt * .38);
        effect.mesh.position.addScaledVector(effect.velocity, dt);
        effect.mesh.scale.multiplyScalar(effect.kind === 'trail' ? Math.exp(-dt * 4) : 1);
        (effect.material as THREE.MeshBasicMaterial).opacity = fade;
      }
      if (effect.life <= 0) retireEffect(i);
    }

    for (const record of records) {
      if (record.stage < 1 || record.damage <= 0 || record.damage >= structureDurability || !record.impactPoints.length) continue;
      record.plumeTimer -= dt;
      if (record.plumeTimer > 0) continue;
      record.plumeTimer = record.stage >= 2 ? .16 : .32;
      const source = record.impactPoints[Math.floor(Math.random() * record.impactPoints.length)];
      spawnDamagePlume(source, record.stage, reducedMotion);
    }

    // 没有动态刚体时跳过空转；子步上限收敛，避免低帧率下「越慢越算越多」的死亡螺旋。
    if (physics.bodies.length > groundBodies.size) physics.step(1 / 60, Math.min(dt, .1), 6);
    for (let i = debris.length - 1; i >= 0; i--) {
      const piece = debris[i];
      piece.age += dt;
      if (!piece.body) continue;
      piece.mesh.position.set(piece.body.position.x, piece.body.position.y, piece.body.position.z);
      piece.mesh.quaternion.set(piece.body.quaternion.x, piece.body.quaternion.y, piece.body.quaternion.z, piece.body.quaternion.w);
      if (piece.persistent && piece.age > 9 && piece.body.sleepState === CANNON.Body.SLEEPING) {
        physics.removeBody(piece.body);
        piece.body = null;
      } else if (!piece.persistent && (piece.age > 22 || (piece.age > 18 && piece.body.sleepState === CANNON.Body.SLEEPING))) {
        // 绝对超时兜底：刚体一直不休眠时也必须回收，否则长时间连射会无限累积。
        retireDebris(i);
      }
    }
    // 废墟限时：坍塌一段时间后自动清走废墟并重建校舍，避免灰色碎块长期占着场景与刚体。
    for (const record of records) {
      if (record.damage < structureDurability) continue;
      record.ruinAge += dt;
      if (record.ruinAge >= ruinSeconds) rebuildTarget(record);
    }
    return state();
  }

  function dispose() {
    cancel();
    for (const record of records) {
      record.materials.forEach(material => material.dispose());
      record.rimMaterial.dispose();
    }
    const launcherGeometries = new Set<THREE.BufferGeometry>();
    weapon.traverse(object => { if (object instanceof THREE.Mesh) launcherGeometries.add(object.geometry); });
    for (const geometry of [sphereGeometry, smallSphereGeometry, debrisGeometry, scorchGeometry, ringGeometry, rocketBodyGeometry, rocketNoseGeometry, rocketTailGeometry,
      sootGeometry, ...breachRimGeometries, ...crackGeometries, ...fractureGeometries, ...launcherGeometries]) geometry.dispose();
    for (const material of [rocketBodyMaterial, rocketNoseMaterial, launcherMaterial, launcherTrimMaterial,
      gatlingMaterial, gatlingTrimMaterial, gatlingGlowMaterial, gatlingRoundMaterial,
      sootMaterial, breachHoleMaterial, crackMaterial]) material.dispose();
    sootTexture.dispose();
    for (const materials of debrisMaterials.values()) materials.forEach(material => material.dispose());
    for (const pool of materialPools.values()) for (const material of pool) material.dispose();
    materialPools.clear();
    for (const material of warmupMaterials) material.dispose();
    warmupMaterials.length = 0;
    for (const slot of blastLights) { slot.life = 0; slot.light.intensity = 0; }
    group.clear();
  }

  const warmup = buildWarmupGroup();

  return { group, lightRig, warmup, start, cancel, arm, holster, aim, fire, setWeapon, update, dispose, get state() { return state(); } };

  /**
   * 预热组：把「第一次命中 / 第一次开火才会用到」的材质各建一个隐藏网格放进组里，
   * world.ts 的 renderer.compileAsync 会用真实场景的灯光状态把它们一起编译好，
   * 首次开火就不再现场编译着色器（配合常驻冲击光，灯光数量也从头到尾不变）。
   * 这些网格 visible=false，不进渲染；材质单独登记在 warmupMaterials 里以便 dispose 时释放。
   */
  function buildWarmupGroup() {
    const group = new THREE.Group();
    group.name = 'campus-demolition-warmup';
    group.visible = false;
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
      if (!warmupMaterials.includes(material)) warmupMaterials.push(material);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = 'campus-demolition-warmup-mesh';
      mesh.frustumCulled = false;
      group.add(mesh);
      return mesh;
    };
    // 短命特效材质：所有池化配方各来一个
    for (const key of Object.keys(effectRecipes)) add(smallSphereGeometry, createEffectMaterial(key));
    // 弹体 / 子弹 / 破损贴花 / 裂纹 / 碎块
    add(rocketBodyGeometry, rocketBodyMaterial);
    add(rocketNoseGeometry, rocketNoseMaterial);
    add(smallSphereGeometry, gatlingRoundMaterial);
    add(sootGeometry, sootMaterial);
    add(breachRimGeometries[0], breachHoleMaterial);
    const crack = new THREE.LineSegments(crackGeometries[0], crackMaterial);
    crack.name = 'campus-demolition-warmup-crack';
    group.add(crack);
    for (const record of records) {
      for (const material of record.materials) add(debrisGeometry, material);
      add(breachRimGeometries[0], record.rimMaterial);
    }
    // 坍塌时的随机断面（createFractureGeometry）与新命中的碎块共用 record.materials，上面已经覆盖。
    return group;
  }

  function createLauncher() {
    const launcher = new THREE.Group();
    launcher.name = 'campus-rocket-launcher';
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(.17, .2, 1.72, 12), launcherMaterial);
    tube.name = 'campus-rocket-launcher-tube';
    tube.rotation.x = Math.PI / 2;
    tube.position.z = .05;
    launcher.add(tube);
    for (const z of [-.74, .82]) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(.215, .215, .12, 12), launcherTrimMaterial);
      ring.rotation.x = Math.PI / 2;
      ring.position.z = z;
      launcher.add(ring);
    }
    const sight = new THREE.Mesh(new THREE.BoxGeometry(.12, .14, .28), launcherTrimMaterial);
    sight.position.set(0, .23, .12);
    launcher.add(sight);
    const optic = createScope();
    optic.position.set(0, .31, -.16);
    launcher.add(optic);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(.19, .4, .22), launcherMaterial);
    handle.position.set(0, -.25, -.2);
    launcher.add(handle);
    return launcher;
  }

  function createRocket(body: THREE.BufferGeometry, nose: THREE.BufferGeometry, tail: THREE.BufferGeometry,
    bodyMaterial: THREE.Material, noseMaterial: THREE.Material) {
    const rocket = new THREE.Group();
    rocket.name = 'campus-demolition-rocket';
    const shell = new THREE.Mesh(body, bodyMaterial);
    const tip = new THREE.Mesh(nose, noseMaterial);
    tip.position.z = .56;
    const exhaust = new THREE.Mesh(tail, noseMaterial);
    exhaust.position.z = -.52;
    rocket.add(shell, tip, exhaust);
    return rocket;
  }

  function createGatling() {
    const model = new THREE.Group();
    model.name = 'campus-gatling';
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(.38, .42, .64), gatlingMaterial);
    receiver.position.set(0, 0, -.24);
    model.add(receiver);
    const rotor = new THREE.Group();
    rotor.name = 'campus-gatling-barrel-rotor';
    const barrelGeometry = new THREE.CylinderGeometry(.052, .058, 1.43, 10);
    barrelGeometry.rotateX(Math.PI / 2);
    const frontGeometry = new THREE.CylinderGeometry(.3, .3, .13, 18);
    frontGeometry.rotateX(Math.PI / 2);
    const rearGeometry = new THREE.CylinderGeometry(.255, .255, .13, 18);
    rearGeometry.rotateX(Math.PI / 2);
    const frontRing = new THREE.Mesh(frontGeometry, gatlingTrimMaterial);
    frontRing.position.z = .52;
    rotor.add(frontRing);
    const rearRing = new THREE.Mesh(rearGeometry, gatlingMaterial);
    rearRing.position.z = -.54;
    rotor.add(rearRing);
    for (let i = 0; i < 6; i++) {
      const angle = i * Math.PI / 3;
      const barrel = new THREE.Mesh(barrelGeometry, gatlingMaterial);
      barrel.name = `campus-gatling-barrel-${i + 1}`;
      barrel.position.set(Math.cos(angle) * .185, Math.sin(angle) * .185, 0);
      rotor.add(barrel);
    }
    rotor.position.set(0, .015, .14);
    model.add(rotor);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(.2, .36, .23), launcherMaterial);
    grip.position.set(0, -.31, -.22);
    model.add(grip);
    const support = new THREE.Mesh(new THREE.BoxGeometry(.18, .27, .2), launcherTrimMaterial);
    support.position.set(.02, -.2, .42);
    model.add(support);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(.28, .28, .19, 16), gatlingMaterial);
    drum.rotation.z = Math.PI / 2;
    drum.position.set(-.3, -.025, -.27);
    model.add(drum);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(.17, .055, .16), gatlingGlowMaterial);
    glow.position.set(0, .225, -.25);
    model.add(glow);
    const optic = createScope();
    optic.position.set(0, .31, -.24);
    model.add(optic);
    return { group: model, rotor };
  }

  function createScope() {
    const scope = new THREE.Group();
    scope.name = 'campus-weapon-scope';
    const tubeGeometry = new THREE.CylinderGeometry(.09, .105, .48, 16);
    tubeGeometry.rotateX(Math.PI / 2);
    const tube = new THREE.Mesh(tubeGeometry, launcherMaterial);
    tube.name = 'campus-weapon-scope-tube';
    scope.add(tube);
    const front = new THREE.Mesh(new THREE.TorusGeometry(.106, .025, 8, 18), launcherTrimMaterial);
    front.name = 'campus-weapon-scope-front-ring';
    front.position.z = .235;
    scope.add(front);
    const rear = new THREE.Mesh(new THREE.TorusGeometry(.105, .022, 8, 18), launcherTrimMaterial);
    rear.name = 'campus-weapon-scope-rear-ring';
    rear.position.z = -.235;
    scope.add(rear);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(.075, 16), gatlingGlowMaterial);
    lens.name = 'campus-weapon-scope-lens';
    lens.position.z = .242;
    scope.add(lens);
    const eyecup = new THREE.Mesh(new THREE.TorusGeometry(.12, .018, 8, 18), launcherMaterial);
    eyecup.position.z = -.26;
    scope.add(eyecup);
    return scope;
  }

  function createFractureGeometry() {
    const corners: THREE.Vector3[] = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
      corners.push(new THREE.Vector3(
        x * (.5 + (Math.random() - .5) * .12),
        y * (.5 + (Math.random() - .5) * .12),
        z * (.5 + (Math.random() - .5) * .12),
      ));
    }
    const faces = [
      [4, 5, 7, 4, 7, 6], [0, 2, 3, 0, 3, 1],
      [2, 6, 7, 2, 7, 3], [0, 1, 5, 0, 5, 4],
      [1, 3, 7, 1, 7, 5], [0, 4, 6, 0, 6, 2],
    ];
    const positions: number[] = [];
    for (const face of faces) for (const index of face) positions.push(...corners[index].toArray());
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    return geometry;
  }

  function createGatlingRound() {
    const round = new THREE.Mesh(smallSphereGeometry, gatlingRoundMaterial);
    round.name = 'campus-gatling-round';
    round.scale.set(.075, .075, .42);
    return round;
  }
}

/** 用数据纹理生成柔边烟熏：中心积碳、边缘渐隐并带放射纹，避免贴片感很强的实心黑圆。 */
function createSootTexture() {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + .5) / size * 2 - 1;
      const dy = (y + .5) / size * 2 - 1;
      const radius = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      const edge = THREE.MathUtils.clamp(1 - radius, 0, 1);
      const streaks = .66 + .17 * Math.sin(angle * 5 + radius * 8);
      const alpha = Math.pow(edge, 1.5) * (0.55 + 0.45 * Math.min(1, streaks));
      const index = (y * size + x) * 4;
      const core = 1 - Math.min(1, radius);
      data[index] = 24 + core * 10;
      data[index + 1] = 21 + core * 8;
      data[index + 2] = 19 + core * 7;
      data[index + 3] = Math.round(Math.min(1, alpha) * 255);
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** 单位半径的锯齿圆片（XY 平面、朝 +Z），用于破口崩边与内腔。 */
function createJaggedDiscGeometry(variant: number) {
  const segments = 18;
  const positions: number[] = [0, 0, 0];
  const indices: number[] = [];
  let seed = 7.13 + variant * 19.7;
  const random = () => {
    seed = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return seed - Math.floor(seed);
  };
  for (let i = 0; i < segments; i++) {
    const angle = i / segments * Math.PI * 2;
    const radius = (i % 2 === 0 ? .96 : .66) + (random() - .5) * .26 + variant * .03;
    positions.push(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
  }
  for (let i = 0; i < segments; i++) indices.push(0, 1 + i, 1 + (i + 1) % segments);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** 从破口向外放射的折线裂纹（LineSegments 顶点对，XY 平面）。 */
function createCrackGeometry(variant: number) {
  let seed = 3.7 + variant * 11.3;
  const random = () => {
    seed = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return seed - Math.floor(seed);
  };
  const positions: number[] = [];
  const rays = 7;
  for (let i = 0; i < rays; i++) {
    let angle = (i + random() * .7) / rays * Math.PI * 2;
    let radius = .5 + random() * .14;
    let x = Math.cos(angle) * radius;
    let y = Math.sin(angle) * radius;
    for (let step = 0; step < 3; step++) {
      radius += .2 + random() * .2;
      angle += (random() - .5) * .34;
      const nx = Math.cos(angle) * radius;
      const ny = Math.sin(angle) * radius;
      positions.push(x, y, 0, nx, ny, 0);
      x = nx;
      y = ny;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}
