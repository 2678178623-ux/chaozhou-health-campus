import * as T from 'three';
import { createCatAppearance, CAT_FEED_DURATION, CAT_PET_DURATION } from './cat-assets';
import { catSpots } from './cat-spots';
import { campusCollisionWorld } from './campus-colliders';

const catCollision = campusCollisionWorld();

const labelRange = 14;
const encounterRange = 4.7;
const liveRange = 36;

/* ---------- 互动动效参数 ---------- */
const HEART_LIFE = 1.45;        // 主爱心寿命（秒）
const HEART_RISE = .28;         // 爱心上浮高度
const FEED_HEART_DELAY = 1.92;  // 吃完开心蹦跳时冒爱心
const BOWL_POP = .28;           // 碗弹入时长
const CRUMB_COUNT = 12;
const CRUMB_LIFE = .62;
const CRUMB_GRAVITY = 2.6;

/* ---------- 猫条吸引参数 ---------- */
const TREAT_RANGE = 22;         // 能被猫条吸引的最远距离
const TREAT_DURATION = 16;      // 一根猫条的气味持续时间（秒）
const TREAT_SPEED = 2.35;       // 猫咪闻到猫条后小跑过来的最高速度
const TREAT_RETURN_SPEED = 2.1; // 气味散去后走回原地的速度

export type CatTreatState = { active: boolean; timeLeft: number; duration: number; lured: number; arrived: number };

type HeartSpec = { name: string; delay: number; life: number; size: number; dx: number; dy: number; z: number };
const HEART_SPECS: HeartSpec[] = [
  { name: 'cat-pet-heart', delay: 0, life: HEART_LIFE, size: .175, dx: 0, dy: 0, z: .17 },
  { name: 'cat-pet-heart-mini', delay: .14, life: 1.08, size: .115, dx: -.115, dy: -.035, z: .11 },
  { name: 'cat-pet-heart-mini', delay: .29, life: .96, size: .090, dx: .105, dy: .025, z: .13 },
];

const clamp = T.MathUtils.clamp;
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const easeOutBack = (k: number) => {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
};
const easeOutCubic = (k: number) => 1 - Math.pow(1 - k, 3);
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const heartPop = (t: number) => easeOutBack(clamp(t / .30, 0, 1));

/* ---------- 共享资源：爱心贴图、碎屑几何与材质 ---------- */
let heartMap: T.CanvasTexture | null | undefined;
function heartTexture() {
  if (heartMap !== undefined) return heartMap;
  heartMap = null;
  if (typeof document === 'undefined') return heartMap;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  let ctx: CanvasRenderingContext2D | null = null;
  try { ctx = canvas.getContext('2d'); } catch { return heartMap; }
  if (!ctx) return heartMap;
  const gradient = ctx.createLinearGradient(0, 20, 0, 112);
  gradient.addColorStop(0, '#ffb3c2');
  gradient.addColorStop(.5, '#ff6482');
  gradient.addColorStop(1, '#ef3d5e');
  ctx.beginPath();
  ctx.moveTo(64, 106);
  ctx.bezierCurveTo(20, 76, 12, 62, 12, 44);
  ctx.bezierCurveTo(12, 27, 25, 16, 40, 16);
  ctx.bezierCurveTo(51, 16, 60, 23, 64, 33);
  ctx.bezierCurveTo(68, 23, 77, 16, 88, 16);
  ctx.bezierCurveTo(103, 16, 116, 27, 116, 44);
  ctx.bezierCurveTo(116, 62, 108, 76, 64, 106);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#fff8f3';
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(41, 44, 10, 6, -.7, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,.8)';
  ctx.fill();
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  heartMap = map;
  return heartMap;
}

const crumbGeometry = new T.DodecahedronGeometry(1, 0);
const crumbMaterials = [
  new T.MeshStandardMaterial({ color: '#7a4a2a', roughness: .92 }),
  new T.MeshStandardMaterial({ color: '#a2683c', roughness: .9 }),
  new T.MeshStandardMaterial({ color: '#d9b27a', roughness: .88 }),
];
const crumbMaterialSet = new Set<T.Material>(crumbMaterials);

type HeartItem = { sprite: T.Sprite; material: T.SpriteMaterial; spec: HeartSpec };
type Crumb = { mesh: T.Mesh; active: boolean; x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; life: number; spin: number };
type Bowl = { group: T.Group; food: T.Group; fish: T.Group };
type LureState = 0 | 1 | 2 | 3; // 0 自由漫游 · 1 循着猫条小跑 · 2 围在脚边舔猫条 · 3 走回原处
type CatInstance = {
  cat: ReturnType<typeof createCatAppearance>;
  holder: T.Group;
  tag: ReturnType<typeof nameplate>;
  hearts: HeartItem[];
  heartStart: number;
  heartUntil: number;
  heartY: number;
  bowl: Bowl;
  crumbs: Crumb[];
  crumbTimer: number;
  feedUntil: number;
  petUntil: number;
  motionOffset: number;
  motionPausedAt: number | undefined;
  yawOffset: number;
  leanX: number;
  leanZ: number;
  size: number;
  seed: number;
  lastTime: number;
  /* 猫条吸引 */
  lureState: LureState;
  lureX: number;
  lureZ: number;
  lureHeading: number;
  lureSpeed: number;
  enjoySince: number;
  treatBlend: number;
  treatLeanX: number;
  treatLeanZ: number;
};

/**
 * 每只猫的自动散步：以猫站为圆心沿椭圆慢慢走一圈（18 秒），
 * 然后停下来东张西望、蹲伏歇一会儿（12 秒），再继续走。
 * 30 秒一个周期，所有猫（含 GLB 猫）都走同一套路线，不再限制活动范围。
 */
function roamingMotion(time: number, variant: number) {
  const cycle = 30, walkDuration = 18;
  const phase = ((time + variant * 4.37) % cycle + cycle) % cycle;
  const walking = phase < walkDuration;
  const startAngle = variant * .61;
  const angle = startAngle + (walking ? phase / walkDuration * Math.PI * 2 : 0);
  const radiusX = 1.2, radiusZ = .86, angularSpeed = Math.PI * 2 / walkDuration;
  const x = radiusX * Math.cos(angle), z = radiusZ * Math.sin(angle);
  const dx = -radiusX * Math.sin(angle) * angularSpeed, dz = radiusZ * Math.cos(angle) * angularSpeed;
  // 停下时保持在走完一圈的行进方向上，并轻轻左右张望，避免走完一圈突然转头。
  const restHeading = Math.atan2(-radiusX * Math.sin(startAngle), radiusZ * Math.cos(startAngle));
  const heading = walking
    ? Math.atan2(dx, dz)
    : restHeading + Math.sin(time * .42 + variant * 1.7) * .10;
  const crouching = smooth(20.6, 21.6, phase) * (1 - smooth(26.2, 27.2, phase));
  return { x, z, heading, walking: walking ? 1 : 0, crouching };
}

/**
 * 猫条周围的站位：第三人称时围在玩家两侧偏前的扇形里（避开正前方，免得被角色挡住）；
 * 第一人称时收拢到视野正前方的窄扇形里，让玩家一低头就能看到脚边的猫。
 */
function treatSlot(index: number, size: number, heading: number, centered: boolean) {
  const fan = ((index * .6180339887) % 1) * 2 - 1;
  const ring = (index * .381966) % 1;
  const angle = heading + (centered ? fan * .58 : (fan < 0 ? -1 : 1) * (.48 + Math.abs(fan) * 1.26));
  const radius = (centered ? 2.15 + .45 * ring : 1.08 + .34 * ring) * Math.max(.9, size);
  return { x: Math.sin(angle) * radius, z: Math.cos(angle) * radius };
}

function nameplate(name: string) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  let ctx: CanvasRenderingContext2D | null;
  try { ctx = canvas.getContext('2d'); } catch { return null; }
  if (!ctx) return null;
  const font = '600 37px "Microsoft YaHei", "PingFang SC", sans-serif';
  ctx.font = font;
  canvas.width = Math.ceil(Math.max(ctx.measureText(name).width + 91, 135));
  canvas.height = 78;
  const w = canvas.width;
  ctx.fillStyle = '#193b31'; ctx.strokeStyle = '#f2ebd5'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(2, 2, w - 4, 62, 30); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(w / 2 - 8, 63); ctx.lineTo(w / 2, 74); ctx.lineTo(w / 2 + 8, 63);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffcc83';
  for (const [x, y, rx, ry] of [[25, 26, 4, 5], [33, 22, 4, 5], [41, 25, 4, 5], [48, 30, 3.7, 4.7], [36, 37, 10, 7]]) {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.font = font; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff7e9';
  ctx.fillText(name, 61, 36);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const sprite = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, fog: false }));
  sprite.name = 'cat-nameplate';
  sprite.userData.name = name;
  sprite.scale.set(w / 78 * .31, .31, 1);
  return sprite;
}

export function createCampusCats(ground: (x: number, z: number) => number, reduced: boolean, contact: (parent: T.Object3D, x: number, y: number, z: number, width: number, depth: number) => void) {
  const group = new T.Group();
  group.name = 'campus-cats';
  const live = new Map<string, CatInstance>();
  const dimensions = new T.Box3();
  let nearby: string | undefined;
  let currentTime = 0;
  const treat = { active: false, start: -Infinity, until: -Infinity, x: 0, z: 0, heading: 0, centered: false };

  function makeHearts() {
    const map = heartTexture();
    return HEART_SPECS.map((spec): HeartItem => {
      const material = new T.SpriteMaterial({
        map,
        color: map ? '#ffffff' : '#ff5d7a',
        transparent: true, opacity: 0, depthWrite: false, depthTest: false, toneMapped: false, fog: false,
      });
      const sprite = new T.Sprite(material);
      sprite.name = spec.name;
      sprite.renderOrder = 12;
      sprite.visible = false;
      return { sprite, material, spec };
    });
  }

  /** 陶瓷猫碗：碗身 + 暖色碗沿 + 一层猫粮堆 + 小鱼干（单位尺寸，由外层 group.scale 缩放）。 */
  function makeBowl(): Bowl {
    const bowl = new T.Group();
    bowl.name = 'cat-feed-bowl';
    const ceramic = new T.MeshStandardMaterial({ color: '#f7eedc', roughness: .52, metalness: .02, side: T.DoubleSide });
    const profile = [[.002, .004], [.072, .004], [.102, .013], [.124, .045], [.133, .066], [.131, .078], [.121, .080], [.109, .059], [.072, .043], [.002, .041]]
      .map(([x, y]) => new T.Vector2(x, y));
    const shell = new T.Mesh(new T.LatheGeometry(profile, 26), ceramic);
    shell.castShadow = true; shell.receiveShadow = true;
    bowl.add(shell);
    const band = new T.Mesh(new T.TorusGeometry(.127, .0085, 8, 26), new T.MeshStandardMaterial({ color: '#e07a4b', roughness: .66 }));
    band.rotation.x = Math.PI / 2;
    band.position.y = .056;
    band.castShadow = true;
    bowl.add(band);

    const food = new T.Group();
    food.position.y = .046;
    bowl.add(food);
    const kibbleGeometry = new T.DodecahedronGeometry(1, 0);
    const kibbleColors = ['#7a4a2a', '#8f5a33', '#a86a3d', '#c99458', '#e3c48f'];
    const kibbleMaterials = kibbleColors.map(color => new T.MeshStandardMaterial({ color, roughness: .9 }));
    let seeded = 1;
    const rnd = () => { seeded = seeded * 16807 % 2147483647; return seeded / 2147483647; };
    for (let i = 0; i < 20; i++) {
      const a = i * 2.399 + .35 + (i % 3) * .2;
      const rr = Math.sqrt((i + 1) / 20.5) * .082;
      const layer = 1 - Math.min(1, rr / .084);
      const r = .0135 - .0032 * layer;
      const piece = new T.Mesh(kibbleGeometry, kibbleMaterials[i % 5 === 3 ? 3 : i % 5 === 4 ? 4 : i % 3]!);
      piece.position.set(Math.cos(a) * rr, .006 + layer * .024 + rnd() * .004, Math.sin(a) * rr);
      piece.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
      piece.scale.setScalar(r);
      piece.castShadow = true;
      food.add(piece);
    }

    const fish = new T.Group();
    const fishBody = new T.Mesh(new T.SphereGeometry(1, 10, 8), new T.MeshStandardMaterial({ color: '#dca25e', roughness: .62 }));
    fishBody.scale.set(.028, .0085, .012);
    fish.add(fishBody);
    const fishTail = new T.Mesh(new T.ConeGeometry(.011, .02, 4), new T.MeshStandardMaterial({ color: '#cf9250', roughness: .66 }));
    fishTail.rotation.z = -Math.PI / 2;
    fishTail.scale.set(1, 1, .45);
    fishTail.position.x = .034;
    fish.add(fishTail);
    const fishEye = new T.Mesh(new T.SphereGeometry(.0032, 6, 5), new T.MeshStandardMaterial({ color: '#3a2416', roughness: .4 }));
    fishEye.position.set(-.019, .003, .0075);
    fish.add(fishEye);
    fish.position.set(-.016, .036, .014);
    fish.rotation.set(0, .55, .1);
    fish.traverse(node => { if (node instanceof T.Mesh) node.castShadow = true; });
    food.add(fish);
    return { group: bowl, food, fish };
  }

  function spawnCrumb(inst: CatInstance) {
    const crumb = inst.crumbs.find(item => !item.active);
    if (!crumb) return;
    const size = inst.size;
    crumb.active = true;
    crumb.life = CRUMB_LIFE * (.75 + Math.random() * .4);
    crumb.r = (.009 + Math.random() * .008) * size;
    crumb.x = (Math.random() - .5) * .14 * size;
    crumb.y = .012 + .075 * size;
    crumb.z = (.42 + Math.random() * .08) * size;
    crumb.vx = (Math.random() - .5) * .24;
    crumb.vy = .26 + Math.random() * .3;
    crumb.vz = -(.10 + Math.random() * .3);
    crumb.spin = (Math.random() - .5) * 14;
    crumb.mesh.material = crumbMaterials[Math.floor(Math.random() * crumbMaterials.length)]!;
    crumb.mesh.visible = true;
    crumb.mesh.position.set(crumb.x, crumb.y, crumb.z);
    crumb.mesh.scale.setScalar(crumb.r);
  }

  function updateCrumbs(inst: CatInstance, dt: number) {
    for (const crumb of inst.crumbs) {
      if (!crumb.active) continue;
      crumb.life -= dt;
      if (crumb.life <= 0) { crumb.active = false; crumb.mesh.visible = false; continue; }
      crumb.vy -= CRUMB_GRAVITY * dt;
      crumb.x += crumb.vx * dt;
      crumb.y += crumb.vy * dt;
      crumb.z += crumb.vz * dt;
      const floor = .012 + crumb.r * .5;
      if (crumb.y < floor) {
        crumb.y = floor;
        crumb.vy = -crumb.vy * .32;
        crumb.vx *= .6; crumb.vz *= .6;
        if (Math.abs(crumb.vy) < .05) crumb.vy = 0;
      }
      crumb.mesh.position.set(crumb.x, crumb.y, crumb.z);
      crumb.mesh.rotation.x += crumb.spin * dt;
      crumb.mesh.rotation.z += crumb.spin * .7 * dt;
      crumb.mesh.scale.setScalar(crumb.r * (.6 + .4 * Math.min(1, crumb.life / .18)));
    }
  }

  /** 每帧刷新一个实例的互动表现：姿态时间线、爱心、猫碗、猫粮、碎屑、猫条舔食。 */
  function refresh(inst: CatInstance, time: number, dt: number) {
    const feedRemain = inst.feedUntil - time;
    const petRemain = inst.petUntil - time;
    const feeding = feedRemain > 0;
    const petting = petRemain > 0;
    const feedElapsed = feeding ? CAT_FEED_DURATION - feedRemain : 0;
    const petElapsed = petting ? CAT_PET_DURATION - petRemain : 0;
    const size = inst.size;

    inst.cat.setPetting(petting ? 1 : 0, petElapsed, inst.leanX, inst.leanZ);
    inst.cat.setFeeding(feeding ? 1 : 0, feedElapsed);
    inst.cat.setTreating(inst.treatBlend, time - inst.enjoySince, inst.treatLeanX, inst.treatLeanZ);

    /* 爱心：主心 + 两颗小跟班，弹出 → 上浮摇摆 → 淡出 */
    const heartHead = time - inst.heartStart;
    for (const heart of inst.hearts) {
      const t = heartHead - heart.spec.delay;
      const on = t >= 0 && t < heart.spec.life;
      heart.sprite.visible = on;
      if (!on) continue;
      const scale = size * heart.spec.size * Math.max(0, heartPop(t)) * (1 + .06 * Math.sin(t * 11 + heart.spec.delay * 17));
      const rise = easeOutCubic(Math.min(1, t / heart.spec.life));
      const drift = easeOutCubic(Math.min(1, t / .7));
      heart.sprite.scale.set(scale, scale, 1);
      heart.sprite.position.set(
        heart.spec.dx * drift + Math.sin(t * 5.2 + heart.spec.delay * 11) * .014,
        inst.heartY + HEART_RISE * rise + heart.spec.dy * drift,
        heart.spec.z);
      heart.material.opacity = Math.min(1, t / .09) * (1 - smooth(heart.spec.life - .42, heart.spec.life, t)) * .96;
      heart.material.rotation = Math.sin(t * 3.4 + heart.spec.delay * 9) * .18;
    }

    /* 猫碗：弹入、随咀嚼轻颤，猫粮堆被一口口吃空，小鱼干最先消失 */
    const bowl = inst.bowl;
    bowl.group.visible = feeding;
    if (feeding) {
      const pop = .35 + .65 * Math.max(0, easeOutBack(clamp(feedElapsed / BOWL_POP, 0, 1)));
      bowl.group.scale.setScalar(size * pop);
      const chew = smooth(.66, .80, feedElapsed) * (1 - smooth(1.60, 1.74, feedElapsed));
      const munch = Math.sin((feedElapsed - .70) * Math.PI * 2 * 4.4);
      bowl.group.position.y = .012 + Math.max(0, munch) * chew * .008;
      const eat = smooth(.70, 1.86, feedElapsed);
      bowl.food.scale.setScalar(Math.max(.08, 1 - .72 * eat));
      bowl.food.position.y = .046 - .014 * eat;
      bowl.food.rotation.y = eat * .35;
      bowl.fish.visible = eat < .40;
      inst.crumbTimer -= dt;
      if (inst.crumbTimer <= 0 && chew > .3 && feedElapsed < 1.55) {
        spawnCrumb(inst);
        inst.crumbTimer = .07 + Math.random() * .06;
      }
    } else {
      inst.crumbTimer = 0;
    }
    updateCrumbs(inst, dt);
    return { feeding, petting, heartOn: time < inst.heartUntil, treating: inst.treatBlend > 0 };
  }

  function step(feet: T.Vector3 | null, time: number, focus?: string) {
    currentTime = time;
    if (treat.active && time >= treat.until) treat.active = false;
    nearby = undefined;
    if (!feet) {
      let affectionVisible = false;
      for (const instance of live.values()) {
        const dt = Math.min(.06, Math.max(0, time - instance.lastTime));
        instance.lastTime = time;
        instance.treatBlend = 0;
        const state = refresh(instance, time, dt);
        instance.holder.visible = state.feeding || state.petting || state.heartOn;
        instance.cat.setWalking(0);
        instance.cat.setCrouching(0);
        instance.cat.update(time + instance.seed, reduced);
        if (instance.tag) instance.tag.visible = false;
        if (instance.holder.visible) affectionVisible = true;
      }
      group.visible = affectionVisible;
      return nearby;
    }
    group.visible = true;
    const focusSpot = focus && catSpots.find(spot => spot.cat.id === focus);
    const focusClose = !!focusSpot && (feet.x - focusSpot.x) ** 2 + (feet.z - focusSpot.z) ** 2 < 8 ** 2;
    const lureOn = treat.active;
    let nearest = encounterRange ** 2;
    let focusedNear = false;
    for (const [i, spot] of catSpots.entries()) {
      const { cat, x, z, heading } = spot;
      const spotD2 = (feet.x - x) ** 2 + (feet.z - z) ** 2;
      let instance = live.get(cat.id);
      if (focusClose && cat.id !== focus) {
        if (instance) { instance.holder.visible = false; if (instance.tag) instance.tag.visible = false; }
        continue;
      }
      if (spotD2 > liveRange ** 2) {
        if (instance) instance.holder.visible = false;
        continue;
      }
      if (!instance) {
        const holder = new T.Group();
        holder.name = 'campus-cat-' + cat.id;
        holder.userData.catId = cat.id;
        holder.userData.name = cat.name;
        holder.position.set(x, ground(x, z), z);
        holder.rotation.y = heading;
        const model = createCatAppearance(cat.id, cat.look);
        const size = cat.look.size;
        dimensions.setFromObject(model.group);
        contact(holder, 0, .013, -.09, 1.13 * size, 1.46 * size);
        holder.add(model.group);
        const heartY = Math.max(dimensions.max.y, 1.06 * size) + .10 * size;
        const tag = nameplate(cat.name);
        if (tag) {
          tag.position.set(0, heartY + .46 * size, .14);
          holder.add(tag);
        }
        const hearts = makeHearts();
        for (const heart of hearts) {
          heart.sprite.position.set(0, heartY, .16);
          holder.add(heart.sprite);
        }
        const bowl = makeBowl();
        bowl.group.position.set(0, .012, .50 * size);
        bowl.group.scale.setScalar(size);
        holder.add(bowl.group);
        const crumbs: Crumb[] = [];
        for (let c = 0; c < CRUMB_COUNT; c++) {
          const mesh = new T.Mesh(crumbGeometry, crumbMaterials[c % crumbMaterials.length]!);
          mesh.visible = false;
          holder.add(mesh);
          crumbs.push({ mesh, active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: .007, life: 0, spin: 0 });
        }
        group.add(holder);
        instance = {
          cat: model, holder, tag, hearts, heartStart: -Infinity, heartUntil: -Infinity, heartY,
          bowl, crumbs, crumbTimer: 0, feedUntil: -Infinity, petUntil: -Infinity,
          motionOffset: 0, motionPausedAt: undefined,
          yawOffset: 0, leanX: 0, leanZ: 1, size, seed: i * .619, lastTime: time,
          lureState: 0, lureX: 0, lureZ: 0, lureHeading: heading, lureSpeed: 0,
          enjoySince: -Infinity, treatBlend: 0, treatLeanX: 0, treatLeanZ: 1,
        };
        live.set(cat.id, instance);
      }
      instance.holder.visible = true;
      const dt = Math.min(.06, Math.max(0, time - instance.lastTime));
      instance.lastTime = time;
      const interactionUntil = Math.max(instance.feedUntil, instance.petUntil);
      const interacting = interactionUntil > time;

      /* 1. 时钟：互动或猫条吸引期间暂停原地的自动散步，结束后再从原相位接着走 */
      let state: LureState = instance.lureState;
      const pausedBefore = interacting || state !== 0;
      let motionTime: number;
      if (pausedBefore) {
        if (instance.motionPausedAt === undefined) instance.motionPausedAt = time;
        motionTime = instance.motionPausedAt - instance.motionOffset;
      } else {
        if (instance.motionPausedAt !== undefined) {
          const end = interactionUntil > instance.motionPausedAt ? Math.min(time, interactionUntil) : time;
          instance.motionOffset += Math.max(0, end - instance.motionPausedAt);
          instance.motionPausedAt = undefined;
        }
        motionTime = time - instance.motionOffset;
      }
      const motion = roamingMotion(motionTime, cat.look.variant);
      const homeX = x + motion.x, homeZ = z + motion.z;
      let baseYaw = wrapAngle(motion.heading);
      let catX = homeX, catZ = homeZ;
      let crouching = motion.crouching, walking = motion.walking;

      /* 2. 猫条状态切换：闻到猫条就跑过来，围到脚边开舔；猫条失效或离得太远就走回原处 */
      const curX = state === 0 ? homeX : instance.lureX;
      const curZ = state === 0 ? homeZ : instance.lureZ;
      const treatD2 = (curX - treat.x) ** 2 + (curZ - treat.z) ** 2;
      if (state === 0) {
        if (lureOn && !interacting && treatD2 <= TREAT_RANGE ** 2) {
          state = 1;
          instance.lureX = homeX; instance.lureZ = homeZ;
          instance.lureHeading = baseYaw; instance.lureSpeed = 0;
          instance.treatBlend = 0;
          instance.motionPausedAt ??= time;
        }
      } else if (state === 3) {
        if (lureOn && !interacting && treatD2 <= TREAT_RANGE ** 2) {
          state = 1; instance.lureSpeed = 0;
        }
      } else if (!lureOn || treatD2 > (TREAT_RANGE * 1.12) ** 2) {
        state = 3;
      }
      instance.lureState = state;

      /* 3. 位置与朝向：被猫条吸引时用显式坐标沿途小跑，其余时间沿用原地自动散步 */
      if (state !== 0) {
        crouching = 0;
        if (!interacting) {
          if (state === 1 || state === 2) {
            const slot = treatSlot(i, instance.size, treat.heading, treat.centered);
            const tx = treat.x + slot.x, tz = treat.z + slot.z;
            const dx = tx - instance.lureX, dz = tz - instance.lureZ, dist = Math.hypot(dx, dz);
            if (state === 2 && dist > .55) state = 1;
            if (state === 1) {
              if (dist <= .10 && instance.lureSpeed < 1.0) {
                state = 2; instance.enjoySince = time; instance.lureSpeed = 0;
              } else {
                const want = Math.min(TREAT_SPEED, dist * 2.4);
                instance.lureSpeed += (want - instance.lureSpeed) * (1 - Math.exp(-dt * 6.5));
                if (dist > 1e-4) {
                  const advance = Math.min(dist, instance.lureSpeed * dt);
                  instance.lureX += dx / dist * advance;
                  instance.lureZ += dz / dist * advance;
                  instance.lureHeading += wrapAngle(Math.atan2(dx, dz) - instance.lureHeading) * (1 - Math.exp(-dt * 9));
                }
              }
            }
            if (state === 2) {
              const dxp = treat.x - instance.lureX, dzp = treat.z - instance.lureZ;
              if (dxp * dxp + dzp * dzp > 1e-4) {
                instance.lureHeading += wrapAngle(Math.atan2(dxp, dzp) - instance.lureHeading) * (1 - Math.exp(-dt * 6));
              }
              instance.lureSpeed = 0;
            }
            walking = state === 1 ? clamp(instance.lureSpeed / .55, 0, 1) : 0;
          } else {
            const dx = homeX - instance.lureX, dz = homeZ - instance.lureZ, dist = Math.hypot(dx, dz);
            if (dist <= .07) {
              instance.lureX = homeX; instance.lureZ = homeZ;
              instance.lureSpeed = 0; walking = 0;
              state = 0;
              if (instance.motionPausedAt !== undefined) {
                instance.motionOffset += Math.max(0, time - instance.motionPausedAt);
                instance.motionPausedAt = undefined;
              }
            } else {
              const advance = Math.min(dist, TREAT_RETURN_SPEED * dt);
              instance.lureX += dx / dist * advance;
              instance.lureZ += dz / dist * advance;
              instance.lureHeading += wrapAngle(Math.atan2(dx, dz) - instance.lureHeading) * (1 - Math.exp(-dt * 9));
              walking = 1;
            }
          }
        } else {
          walking = 0;
        }
        instance.lureState = state;
        catX = instance.lureX; catZ = instance.lureZ;
        baseYaw = instance.lureHeading;
      }

      /* 4. 舔猫条动画权重：围到脚边后仰头舔食，抬起/收回都平滑过渡 */
      const treatingNow = state === 2 && !interacting;
      const treatTarget = treatingNow ? 1 : 0;
      instance.treatBlend += (treatTarget - instance.treatBlend) * (1 - Math.exp(-dt * (treatTarget ? 8 : 5.5)));
      if (!treatTarget && instance.treatBlend < .003) instance.treatBlend = 0;
      if (state === 2) instance.enjoySince = instance.enjoySince === -Infinity ? time : instance.enjoySince;

      /* 5. 互动时转身面向玩家；否则猫条舔食时自然面向猫条 */
      let yaw = baseYaw + instance.yawOffset;
      if (interacting) {
        const dx = feet.x - catX, dz = feet.z - catZ, dist = Math.hypot(dx, dz);
        if (dist > .02) {
          const target = Math.atan2(dx, dz);
          instance.yawOffset += wrapAngle(target - baseYaw - instance.yawOffset) * (1 - Math.exp(-dt * 10));
          yaw = baseYaw + instance.yawOffset;
          const ux = dx / dist, uz = dz / dist;
          const c = Math.cos(yaw), s = Math.sin(yaw);
          instance.leanX = ux * c - uz * s;
          instance.leanZ = ux * s + uz * c;
        }
      } else if (instance.yawOffset !== 0) {
        instance.yawOffset *= Math.exp(-dt * 2.6);
        if (Math.abs(instance.yawOffset) < .001) instance.yawOffset = 0;
        yaw = baseYaw + instance.yawOffset;
      }
      instance.holder.rotation.y = yaw;

      /* 猫条递来的方向换算到猫咪本地坐标，让头朝猫条偏过去 */
      instance.treatLeanX = 0; instance.treatLeanZ = 1;
      if (instance.treatBlend > 0) {
        const dx = treat.x - catX, dz = treat.z - catZ, dist = Math.hypot(dx, dz) || 1;
        const ux = dx / dist, uz = dz / dist, c = Math.cos(yaw), s = Math.sin(yaw);
        instance.treatLeanX = ux * c - uz * s;
        instance.treatLeanZ = ux * s + uz * c;
      }

      refresh(instance, time, dt);
      instance.cat.setWalking(interacting ? 0 : walking);
      instance.cat.setCrouching(crouching);
      instance.cat.update(time + instance.seed, reduced);
      const catSettled = catCollision.resolveCircle(catX, catZ, .3, undefined, 2);
      instance.holder.position.set(catSettled.x, ground(catSettled.x, catSettled.z), catSettled.z);
      const catD2 = (feet.x - catSettled.x) ** 2 + (feet.z - catSettled.z) ** 2;
      if (instance.tag) instance.tag.visible = catD2 < labelRange ** 2 && (!focus || focus === cat.id);
      if (focus === cat.id && catD2 <= encounterRange ** 2) focusedNear = true;
      if (catD2 < nearest) { nearest = catD2; nearby = cat.id; }
    }
    if (focusedNear) nearby = focus;
    return nearby;
  }

  function treatInfo(time: number): CatTreatState {
    let lured = 0, arrived = 0;
    for (const instance of live.values()) {
      if (!instance.holder.visible) continue;
      if (instance.lureState === 1 || instance.lureState === 2) {
        lured++;
        if (instance.lureState === 2) arrived++;
      }
    }
    return { active: treat.active && time < treat.until, timeLeft: treat.active ? Math.max(0, treat.until - time) : 0, duration: TREAT_DURATION, lured, arrived };
  }

  return {
    group, step, treatInfo,
    /** 在玩家所在位置打开一根猫条；闻到的猫咪会从 TREAT_RANGE 内跑过来围在脚边。centered 用于第一人称，把猫聚到视野正前方。 */
    lure(x: number, z: number, heading: number, centered = false) {
      if (treat.active && currentTime < treat.until) return false;
      treat.active = true;
      treat.start = currentTime;
      treat.until = currentTime + TREAT_DURATION;
      treat.x = x; treat.z = z; treat.heading = heading; treat.centered = centered;
      return true;
    },
    /** 玩家拿着猫条走动或转动视角时，持续把猫条的位置、朝向和视角模式同步给猫群。 */
    lureAt(x: number, z: number, heading: number, centered = false) {
      if (!treat.active) return;
      treat.x = x; treat.z = z; treat.heading = heading; treat.centered = centered;
    },
    cancelTreat() {
      treat.active = false;
      treat.until = -Infinity;
    },
    get treatActive() { return treat.active && currentTime < treat.until; },
    pet(id: string) {
      const instance = live.get(id);
      if (!instance || !instance.holder.visible) return false;
      if (instance.feedUntil > currentTime) return false; // 正埋头吃饭，先让它吃完
      instance.petUntil = currentTime + CAT_PET_DURATION;
      instance.heartStart = currentTime;
      instance.heartUntil = currentTime + HEART_LIFE;
      instance.hearts.forEach((heart, index) => { heart.sprite.visible = index === 0; });
      return true;
    },
    feed(id: string) {
      const instance = live.get(id);
      if (!instance || !instance.holder.visible) return false;
      instance.motionPausedAt ??= currentTime;
      instance.petUntil = -Infinity;
      instance.feedUntil = currentTime + CAT_FEED_DURATION;
      instance.heartStart = currentTime + FEED_HEART_DELAY;
      instance.heartUntil = instance.heartStart + HEART_LIFE;
      for (const heart of instance.hearts) heart.sprite.visible = false;
      instance.crumbTimer = 0;
      instance.bowl.food.scale.setScalar(1);
      instance.bowl.food.position.y = .046;
      instance.bowl.food.rotation.y = 0;
      instance.bowl.fish.visible = true;
      instance.bowl.group.position.y = .012;
      instance.bowl.group.scale.setScalar(instance.size * .35);
      instance.bowl.group.visible = true;
      for (const crumb of instance.crumbs) { crumb.active = false; crumb.mesh.visible = false; }
      return true;
    },
    picked(ray: T.Raycaster) {
      const instance = nearby && live.get(nearby);
      if (!instance || !instance.holder.visible) return false;
      return ray.intersectObject(instance.holder, true).some(({ object }) => object.visible);
    },
    dispose() {
      for (const { cat, tag, hearts, holder } of live.values()) {
        cat.dispose();
        tag?.material.map?.dispose();
        tag?.material.dispose();
        for (const heart of hearts) heart.material.dispose();
        holder.traverse(node => {
          if (!(node instanceof T.Mesh)) return;
          if (node.geometry !== crumbGeometry) node.geometry.dispose();
          if (Array.isArray(node.material)) {
            node.material.forEach(material => { if (!crumbMaterialSet.has(material)) material.dispose(); });
          } else if (node.material && !crumbMaterialSet.has(node.material)) {
            node.material.dispose();
          }
        });
        holder.clear();
      }
      live.clear();
      group.clear();
    },
  };
}
