import * as THREE from 'three';

/**
 * 3D 羽毛球对战球员模型（卡通运动风）。
 * 结构保持与旧版方块人一致：{ root, body, armL, armR, legL, legR }，
 * 其中 root 脚底在 y=0；body 组位于 y=0.74（躯干/头/手臂的倾斜与摆动支点）；
 * legL/legR 以髋部 (y=0.78) 为轴；armL/armR 以肩部 (body 内 y=0.56) 为轴。
 */
export type BadmintonActor = {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
};

/** 每个球员实例的平滑姿态量（低位 / 下蹲由 0→1 过渡，避免瞬移）。 */
export type BadmintonActorPoseState = {
  lowK: number;
  crouchK: number;
};

export function createBadmintonActorPoseState(): BadmintonActorPoseState {
  return { lowK: 0, crouchK: 0 };
}

export type BadmintonSwingKind = 'normal' | 'low' | 'smash';

export type BadmintonActorPose = {
  moving: boolean;
  /** 跑动相位。 */
  phase: number;
  /** 跑动幅度 0..1。 */
  amt: number;
  /** 躯干前后倾（正值前倾）。 */
  tiltX: number;
  /** 躯干左右倾。 */
  tiltZ: number;
  /** 挥拍进度：0..1 为挥拍中，>=1 为未挥拍。 */
  swingT: number;
  /** 挥拍类型：上手高远/平抽、低位挑挡、跳起扣杀。 */
  swing?: BadmintonSwingKind;
  /** 是否处于低位球状态（压低拍面待机 / 低位挑球）。 */
  low: boolean;
  /** 下蹲程度目标值 0..1：0 站立、0.62 准备低位、1 低位挥拍 / 落地缓冲。 */
  crouch?: number;
  /** 起跳腾空权重 0..1（root 的抬升由调用方施加，这里只负责腾空姿态）。 */
  jump?: number;
};

function clamp01(v: number) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
function mix(a: number, b: number, t: number) { return a + (b - a) * t; }
function ease(t: number) { t = clamp01(t); return t * t * (3 - 2 * t); }
function dampTo(a: number, b: number, k: number, dt: number) { return a + (b - a) * (1 - Math.exp(-k * dt)); }

function keyframe(s: number, pts: Array<[number, number]>): number {
  for (let i = 1; i < pts.length; i++) {
    if (s <= pts[i][0]) {
      const t = clamp01((s - pts[i - 1][0]) / Math.max(1e-5, pts[i][0] - pts[i - 1][0]));
      return mix(pts[i - 1][1], pts[i][1], ease(t));
    }
  }
  return pts[pts.length - 1][1];
}

/**
 * 三种挥拍的关键帧（右臂 rx / rz、躯干附加前后倾 tilt 与转体 twist、左臂配合）。
 * - normal：侧身引拍把拍举到后上方（-2.12），再向前上方挥出收拍，用于高远 / 吊球 / 平抽。
 * - low：拍面沉到身后低位（+0.08）贴地向前上挑（-1.02），身体压低。
 * - smash：起跳把拍高举过顶（-2.62）并后仰，随后向前下方猛扣（-0.42）再压向左下。
 */
function racketSwing(kind: BadmintonSwingKind, s: number) {
  if (kind === 'low') {
    return {
      rx: keyframe(s, [[0, -0.45], [0.34, 0.08], [0.72, -1.02], [1, -0.58]]),
      rz: keyframe(s, [[0, 0.18], [0.34, 0.26], [0.72, -0.08], [1, -0.18]]),
      tilt: keyframe(s, [[0, 0], [0.34, -0.04], [0.72, 0.14], [1, 0.08]]),
      twist: keyframe(s, [[0, 0], [0.34, -0.14], [0.72, 0.12], [1, 0.06]]),
      armLX: keyframe(s, [[0, -0.22], [0.34, -0.35], [0.72, -0.05], [1, 0.05]]),
      armLZ: keyframe(s, [[0, -0.25], [0.34, -0.34], [0.72, -0.18], [1, -0.10]]),
    };
  }
  if (kind === 'smash') {
    return {
      rx: keyframe(s, [[0, -1.15], [0.36, -2.62], [0.62, -0.42], [1, -0.10]]),
      rz: keyframe(s, [[0, 0.12], [0.36, 0.52], [0.62, -0.18], [1, -0.45]]),
      tilt: keyframe(s, [[0, 0], [0.36, -0.18], [0.62, 0.34], [1, 0.28]]),
      twist: keyframe(s, [[0, 0], [0.36, -0.30], [0.62, 0.24], [1, 0.30]]),
      armLX: keyframe(s, [[0, -0.30], [0.36, -1.35], [0.62, -0.55], [1, -0.15]]),
      armLZ: keyframe(s, [[0, -0.15], [0.36, -0.42], [0.62, -0.20], [1, -0.08]]),
    };
  }
  return {
    rx: keyframe(s, [[0, -1.15], [0.40, -2.12], [0.72, -1.08], [1, -0.72]]),
    rz: keyframe(s, [[0, 0.10], [0.40, 0.46], [0.72, 0.08], [1, -0.24]]),
    tilt: keyframe(s, [[0, 0], [0.40, -0.08], [0.72, 0.10], [1, 0.12]]),
    twist: keyframe(s, [[0, 0], [0.40, -0.22], [0.72, 0.16], [1, 0.20]]),
    armLX: keyframe(s, [[0, -0.25], [0.40, -0.85], [0.72, -0.35], [1, -0.15]]),
    armLZ: keyframe(s, [[0, -0.12], [0.40, -0.35], [0.72, -0.15], [1, -0.08]]),
  };
}

/**
 * 球员姿态驱动（对战场与旁场 NPC 共用）。
 * 常规：跑动摆臂摆腿、上手位持拍、侧身引拍后向前上方挥出。
 * 低位球：自然弓步屈膝（一脚前一脚后，不劈叉、不压扁鞋）、前倾低头、
 *        拍面压低并由后下方向前上方“挑/挡”。
 * 扣杀：起跳腾空、后仰引拍高举过顶、向前下方猛扣并落地屈膝缓冲。
 */
export function animateBadmintonActor(A: BadmintonActor, st: BadmintonActorPose, pose: BadmintonActorPoseState, dt: number) {
  const lowTarget = st.low ? 1 : 0;
  pose.lowK = dampTo(pose.lowK, lowTarget, 11, dt);
  pose.crouchK = dampTo(pose.crouchK, clamp01(st.crouch ?? lowTarget), 10, dt);
  const ck = pose.crouchK;
  const lowK = pose.lowK;
  const jk = clamp01(st.jump ?? 0);
  const kind: BadmintonSwingKind = st.swing ?? (lowK > 0.5 ? 'low' : 'normal');

  // 腿部：跑动迈步；低位/落地时一脚前一脚后成弓步，外展收敛，脚底贴地
  const sw = Math.sin(st.phase) * 0.62 * st.amt * (1 - ck * 0.35);
  const legScale = 1 - 0.11 * ck - 0.05 * jk;
  const hipY = 0.784 * legScale + 0.004;
  A.legL.position.y = hipY; A.legR.position.y = hipY;
  A.legL.scale.y = legScale; A.legR.scale.y = legScale;
  A.legL.rotation.x = (st.moving ? -sw : 0) - 0.30 * ck - 0.22 * jk;
  A.legR.rotation.x = (st.moving ? sw : 0) + 0.20 * ck + 0.18 * jk;
  A.legL.rotation.z = dampTo(A.legL.rotation.z, -0.10 * ck, 12, dt);
  A.legR.rotation.z = dampTo(A.legR.rotation.z, 0.10 * ck, 12, dt);

  // 躯干与头：低位适度降重心前倾；引拍后仰、击球前压；转体带动挥拍
  A.body.position.y = 0.74 - 0.11 * ck;
  const swPose = st.swingT < 1 ? racketSwing(kind, st.swingT) : null;
  A.body.rotation.x = dampTo(A.body.rotation.x, st.tiltX + 0.20 * ck - 0.10 * jk + (swPose?.tilt ?? 0), 12, dt);
  A.body.rotation.z = dampTo(A.body.rotation.z, st.tiltZ, 9, dt);
  A.body.rotation.y = dampTo(A.body.rotation.y, swPose?.twist ?? 0, 14, dt);
  A.head.rotation.x = dampTo(A.head.rotation.x, 0.14 * ck + (swPose?.tilt ?? 0) * 0.35, 10, dt);
  A.head.rotation.z = dampTo(A.head.rotation.z, Math.max(-0.12, Math.min(0.12, -st.tiltZ * 0.4)), 8, dt);

  // 右臂持拍：待机 -1.15（上手位）/ -0.45（低位压拍），挥拍按关键帧
  A.armR.rotation.x = dampTo(A.armR.rotation.x, swPose ? swPose.rx : mix(-1.15, -0.45, lowK), 30, dt);
  A.armR.rotation.z = dampTo(A.armR.rotation.z, swPose ? swPose.rz : mix(0.10, 0.18, lowK), 16, dt);

  // 左臂：跑动摆臂；挥拍时配合平衡（扣杀高举指向来球），低位向侧前张开
  const armLX = st.moving ? Math.sin(st.phase + Math.PI) * 0.5 * st.amt
    : (swPose ? swPose.armLX : mix(0.15, -0.22, ck));
  const armLZ = swPose ? swPose.armLZ : 0.12 - 0.34 * ck - 0.12 * lowK;
  A.armL.rotation.x = dampTo(A.armL.rotation.x, armLX, st.moving ? 18 : 12, dt);
  A.armL.rotation.z = dampTo(A.armL.rotation.z, armLZ, 12, dt);
}

export type BadmintonActorStyle = {
  /** 球衣主色。 */
  shirt: number;
  /** 短裤颜色。 */
  shorts: number;
  /** 头发颜色。 */
  hair: number;
  /** 皮肤颜色。 */
  skin: number;
  /** 球鞋主色。 */
  shoe: number;
  /** 衣领 / 袖口 / 护腕 / 下摆 / 条纹的点缀色。 */
  trim: number;
  /** 瞳色。 */
  iris?: number;
  /** 球衣号码（背号与胸前小号）。 */
  number?: string;
  /** 背号上方的小字（队名）。 */
  label?: string;
  /** 发型：短发或带马尾。 */
  hairStyle?: 'short' | 'ponytail';
};

function material(color: number, roughness = 0.78) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
}

type Vec3 = [number, number, number];

function ellipsoid(parent: THREE.Object3D, mat: THREE.Material, radius: number, position: Vec3,
  scale: Vec3 = [1, 1, 1], segments = 24, shadow = true) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, segments, Math.max(10, Math.round(segments * 0.72))), mat);
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  parent.add(mesh);
  return mesh;
}

function capsule(parent: THREE.Object3D, mat: THREE.Material, radius: number, length: number,
  position: Vec3, scale: Vec3 = [1, 1, 1], radial = 16) {
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 5, radial), mat);
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cylinder(parent: THREE.Object3D, mat: THREE.Material, radiusTop: number, radiusBottom: number,
  height: number, position: Vec3, radial = 18) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radial), mat);
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** 球衣号码贴图：透明底 + 粗描边数字，可选上方小字队名。 */
function numberTexture(number: string, label: string | undefined, fill: string, outline: string) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 352;
    const g = canvas.getContext('2d');
    if (!g) return null;
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    if (label) {
      g.font = '800 44px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
      g.lineWidth = 6;
      g.strokeStyle = outline;
      g.strokeText(label, 160, 44);
      g.fillStyle = outline;
      g.fillText(label, 160, 44);
    }
    g.font = '900 196px "Arial Black", Impact, "Microsoft YaHei", sans-serif';
    g.lineWidth = 18;
    g.strokeStyle = outline;
    g.strokeText(number, 160, label ? 198 : 176);
    g.fillStyle = fill;
    g.fillText(number, 160, label ? 198 : 176);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    return texture;
  } catch { return null; }
}

function decalTexture(parent: THREE.Object3D, texture: THREE.CanvasTexture, width: number, height: number,
  position: Vec3, rotation: Vec3) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({
    map: texture, transparent: true, roughness: 0.8, metalness: 0, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  }));
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  parent.add(mesh);
  return mesh;
}

/** 圆头球拍：握把 + 拍杆 + 三通 + 椭圆拍框 + 拍线网格 + 半透明拍面。 */
function buildRacket(mat: { grip: THREE.Material; metal: THREE.Material; trim: THREE.Material }) {
  const racket = new THREE.Group();
  cylinder(racket, mat.grip, 0.017, 0.021, 0.2, [0, -0.035, 0], 12).name = 'racket-handle';
  cylinder(racket, mat.trim, 0.025, 0.022, 0.022, [0, 0.066, 0], 12);      // 握把底盖
  cylinder(racket, mat.trim, 0.0225, 0.0225, 0.012, [0, -0.1, 0], 12);     // 握把扎带
  cylinder(racket, mat.metal, 0.011, 0.011, 0.21, [0, -0.225, 0], 10);     // 拍杆
  ellipsoid(racket, mat.metal, 0.021, [0, -0.326, 0], [1.65, 0.8, 1], 12);  // 三通
  const frame = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.0155, 10, 44), mat.metal);
  frame.position.y = -0.472;
  frame.scale.set(1, 1.115, 1);
  frame.castShadow = true;
  racket.add(frame);
  // 拍线：横竖各若干条裁到椭圆内
  const rx = 0.1335, ry = 0.1495, cy = -0.472;
  const lines: number[] = [];
  for (let i = -3; i <= 3; i++) {
    const x = i * (rx / 4);
    const h = ry * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2));
    lines.push(x, cy + h, 0, x, cy - h, 0);
  }
  for (let j = -4; j <= 4; j++) {
    const dy = ry * (j / 4.6);
    const w = rx * Math.sqrt(Math.max(0, 1 - (dy / ry) ** 2));
    lines.push(-w, cy + dy, 0, w, cy + dy, 0);
  }
  const grid = new THREE.BufferGeometry();
  grid.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  racket.add(new THREE.LineSegments(grid, new THREE.LineBasicMaterial({ color: 0xf2fbff, transparent: true, opacity: 0.85 })));
  const membrane = new THREE.Mesh(new THREE.CircleGeometry(1, 32), new THREE.MeshBasicMaterial({
    color: 0xe6f4ff, transparent: true, opacity: 0.15, side: THREE.DoubleSide, depthWrite: false,
  }));
  membrane.position.y = cy;
  membrane.scale.set(rx, ry, 1);
  racket.add(membrane);
  return racket;
}

export function createBadmintonActor(style: BadmintonActorStyle): BadmintonActor {
  const { shirt, shorts, hair, skin, shoe, trim, iris = 0x3a2e2a, number = '7', label, hairStyle = 'short' } = style;
  const mats = {
    shirt: material(shirt, 0.74),
    shorts: material(shorts, 0.8),
    trim: material(trim, 0.72),
    skin: material(skin, 0.62),
    hair: material(hair, 0.86),
    shoe: material(shoe, 0.62),
    sole: material(0xf6f7f9, 0.78),
    sock: material(0xf8f9fb, 0.86),
    iris: material(iris, 0.35),
    white: material(0xffffff, 0.35),
    dark: material(0x1d222b, 0.45),
    lip: material(0x9b5148, 0.6),
    blush: new THREE.MeshStandardMaterial({ color: 0xff9c8f, roughness: 0.9, transparent: true, opacity: 0.5, depthWrite: false }),
    grip: material(0x1d2733, 0.7),
    metal: new THREE.MeshStandardMaterial({ color: 0xe2ecf5, roughness: 0.35, metalness: 0.25 }),
  };

  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.74;
  root.add(body);

  /* ---------- 腿：短裤裤腿 + 小腿 + 球袜 + 球鞋 ---------- */
  function leg(sign: number) {
    const g = new THREE.Group();
    g.position.set(sign * 0.13, 0.78, 0);
    capsule(g, mats.shorts, 0.098, 0.13, [0, -0.17, 0], [1, 1, 1.02]);
    cylinder(g, mats.trim, 0.101, 0.101, 0.022, [0, -0.324, 0], 20);   // 裤脚滚边
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.185, 0.04), mats.trim);
    stripe.position.set(sign * 0.098, -0.19, 0.0);                      // 外侧裤线
    stripe.castShadow = false;
    g.add(stripe);
    capsule(g, mats.skin, 0.071, 0.2, [0, -0.44, 0]);
    cylinder(g, mats.sock, 0.075, 0.073, 0.15, [0, -0.6, 0], 18);       // 球袜
    cylinder(g, mats.trim, 0.0775, 0.0775, 0.022, [0, -0.545, 0], 18);  // 袜口条纹
    // 球鞋：鞋面 + 白色厚底 + 鞋头 + 侧面条纹
    ellipsoid(g, mats.shoe, 1, [0, -0.712, 0.038], [0.084, 0.062, 0.14], 22);
    ellipsoid(g, mats.sole, 1, [0, -0.752, 0.045], [0.09, 0.032, 0.165], 22);
    ellipsoid(g, mats.sole, 1, [0, -0.718, 0.143], [0.07, 0.046, 0.052], 18);
    const flash = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.034, 0.11), mats.trim);
    flash.position.set(sign * 0.076, -0.714, 0.03);
    flash.rotation.x = -0.12;
    flash.castShadow = false;
    g.add(flash);
    root.add(g);
    return g;
  }
  const legL = leg(-1), legR = leg(1);

  /* ---------- 躯干：短裤腰 + 球衣（收腰 + 肩胸）+ 下摆 + 衣领 + 号码 ---------- */
  ellipsoid(body, mats.shorts, 0.195, [0, 0.02, 0], [1.08, 0.72, 0.8], 28);        // 骨盆/短裤腰
  capsule(body, mats.shirt, 0.195, 0.22, [0, 0.30, 0], [1.06, 1, 0.74], 22);       // 收腰躯干
  ellipsoid(body, mats.shirt, 0.228, [0, 0.52, 0], [1.06, 0.7, 0.72], 32);         // 肩胸
  const hem = cylinder(body, mats.trim, 0.213, 0.218, 0.045, [0, 0.078, 0], 30);   // 球衣下摆
  hem.scale.z = 0.74;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.023, 10, 30), mats.trim);
  collar.position.set(0, 0.672, 0.004);
  collar.rotation.x = Math.PI / 2;
  collar.scale.set(1, 0.82, 1);
  collar.castShadow = true;
  body.add(collar);
  cylinder(body, mats.skin, 0.068, 0.072, 0.15, [0, 0.695, 0], 16);                // 脖子
  // 胸前队徽
  const badgeRing = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 8, 24), mats.trim);
  badgeRing.position.set(0.098, 0.557, 0.132);
  badgeRing.rotation.set(0, 0.45, 0);
  body.add(badgeRing);
  const badgeDot = new THREE.Mesh(new THREE.CircleGeometry(0.027, 20), mats.white);
  badgeDot.position.set(0.099, 0.557, 0.1335);
  badgeDot.rotation.set(0, 0.45, 0);
  body.add(badgeDot);

  const backTex = numberTexture(number, label, '#ffffff', 'rgba(16,22,32,.86)');
  if (backTex) decalTexture(body, backTex, 0.30, 0.33, [0, 0.402, -0.162], [-0.05, Math.PI, 0]);
  const chestTex = numberTexture(number, undefined, '#ffffff', 'rgba(16,22,32,.86)');
  if (chestTex) decalTexture(body, chestTex, 0.14, 0.15, [0, 0.432, 0.152], [-0.08, 0, 0]);

  /* ---------- 手臂：肩袖 + 短袖 + 袖口 + 前臂 + 护腕 + 手（右手持拍） ---------- */
  function arm(sign: number, withRacket: boolean) {
    const g = new THREE.Group();
    g.position.set(sign * 0.31, 0.56, 0);
    ellipsoid(g, mats.shirt, 0.095, [-sign * 0.042, 0.004, 0], [0.95, 0.9, 0.95], 22);  // 肩袖
    capsule(g, mats.shirt, 0.076, 0.14, [0, -0.135, 0], [1, 1, 1], 18);
    cylinder(g, mats.trim, 0.0805, 0.0805, 0.028, [0, -0.262, 0], 18);               // 袖口
    capsule(g, mats.skin, 0.057, 0.16, [0, -0.365, 0], [1, 1, 1], 16);
    cylinder(g, mats.trim, 0.064, 0.064, 0.052, [0, -0.45, 0], 16);                  // 护腕
    ellipsoid(g, mats.skin, 0.062, [0, -0.545, 0], [0.94, 1.06, 0.98], 20);          // 手
    if (withRacket) {
      const racket = buildRacket(mats);
      racket.position.set(0, -0.6, 0);
      g.add(racket);
    }
    body.add(g);
    return g;
  }
  const armL = arm(-1, false);
  const armR = arm(1, true);
  armL.rotation.z = 0.12;
  armR.rotation.z = -0.12;
  armR.rotation.x = -1.05;

  /* ---------- 头：脸 + 五官 + 头发 ---------- */
  const head = new THREE.Group();
  head.position.set(0, 0.93, 0);
  body.add(head);
  ellipsoid(head, mats.skin, 0.19, [0, 0, 0], [0.98, 1.04, 0.97], 38);
  ellipsoid(head, mats.skin, 0.045, [-0.186, -0.012, 0.004], [0.55, 0.95, 0.72], 16);
  ellipsoid(head, mats.skin, 0.045, [0.186, -0.012, 0.004], [0.55, 0.95, 0.72], 16);

  for (const side of [-1, 1]) {
    const x = side * 0.074, y = 0.018;
    ellipsoid(head, mats.white, 0.05, [x, y, 0.163], [1, 1.18, 0.4], 20, false);     // 眼白
    ellipsoid(head, mats.iris, 0.03, [x + 0.002, y - 0.004, 0.186], [0.88, 1.05, 0.42], 16, false);
    ellipsoid(head, mats.dark, 0.017, [x + 0.002, y - 0.004, 0.197], [0.9, 1.05, 0.4], 14, false);
    ellipsoid(head, mats.white, 0.0095, [x - 0.011, y + 0.017, 0.2035], [1, 1, 0.5], 10, false);  // 高光
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.0105, 0.05, 4, 8), mats.hair);
    brow.rotation.z = Math.PI / 2 + side * 0.13;
    brow.position.set(x, 0.087, 0.166);
    head.add(brow);
    ellipsoid(head, mats.blush, 0.048, [side * 0.118, -0.046, 0.143], [1, 0.58, 0.3], 16, false); // 腮红
  }
  ellipsoid(head, mats.skin, 0.024, [0, -0.03, 0.187], [1, 0.92, 1.1], 16, false);  // 鼻子
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.033, 0.0062, 8, 18, Math.PI), mats.lip);
  mouth.position.set(0, -0.079, 0.1715);
  mouth.rotation.z = Math.PI;
  mouth.scale.set(1.06, 0.56, 1);
  head.add(mouth);

  // 头发：顶盖 + 后脑 + 刘海 + 鬓角
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.2, 44, 24, 0, Math.PI * 2, 0, Math.PI * 0.46), mats.hair);
  cap.position.set(0, 0.014, 0.002);
  cap.scale.set(1.03, 1.05, 1.04);
  cap.castShadow = true;
  head.add(cap);
  const backHair = new THREE.Mesh(new THREE.SphereGeometry(0.203, 40, 24, Math.PI * 0.9, Math.PI * 1.2, Math.PI * 0.3, Math.PI * 0.46), mats.hair);
  backHair.position.set(0, 0.008, 0.002);
  backHair.scale.set(1, 1.04, 1.02);
  backHair.castShadow = true;
  head.add(backHair);
  for (const side of [-1, 1]) ellipsoid(head, mats.hair, 0.06, [side * 0.182, 0.018, 0.026], [0.26, 0.82, 0.5], 16);
  type Tuft = [number, number, number, number, number, number, number];
  const bangs: Tuft[] = hairStyle === 'ponytail'
    ? [[-0.142, 0.076, 0.1, 0.8, 0.64, 0.5, 0.55], [-0.08, 0.104, 0.143, 1.1, 0.62, 0.5, 0.34],
       [0.0, 0.114, 0.157, 1.28, 0.6, 0.48, 0.16], [0.085, 0.098, 0.147, 1.05, 0.62, 0.5, -0.25],
       [0.146, 0.072, 0.102, 0.78, 0.66, 0.52, -0.55]]
    : [[-0.128, 0.082, 0.112, 0.8, 0.64, 0.48, 0.55], [-0.066, 0.108, 0.146, 1.1, 0.6, 0.48, 0.24],
       [0.008, 0.116, 0.158, 1.26, 0.62, 0.46, -0.12], [0.086, 0.102, 0.148, 1.05, 0.62, 0.48, -0.3],
       [0.142, 0.078, 0.11, 0.78, 0.64, 0.5, -0.55], [-0.02, 0.15, 0.128, 0.85, 0.55, 0.45, 0.18]];
  for (const [x, y, z, sx, sy, sz, rz] of bangs) {
    const tuft = ellipsoid(head, mats.hair, 0.066, [x, y, z], [sx, sy, sz], 18);
    tuft.rotation.z = rz;
  }
  // 后脑下缘的碎发，弱化“碗盖”边线
  ellipsoid(head, mats.hair, 0.055, [0, -0.148, -0.152], [1.5, 0.5, 0.62], 18);
  for (const side of [-1, 1]) ellipsoid(head, mats.hair, 0.05, [side * 0.105, -0.13, -0.118], [1.05, 0.52, 0.6], 16);
  if (hairStyle === 'ponytail') {
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.016, 10, 24), mats.trim);
    tie.position.set(0, 0.062, -0.196);
    tie.rotation.x = 0.35;
    tie.castShadow = true;
    head.add(tie);
    // 顺滑渐细的马尾：多节椭球强重叠，轮廓带一点外弧
    const tail: [number, number, number, number][] = [
      [0.0, -0.24, 0.0, 0.068], [-0.05, -0.256, 0.004, 0.066], [-0.098, -0.27, 0.012, 0.062],
      [-0.142, -0.28, 0.024, 0.056], [-0.183, -0.285, 0.04, 0.049], [-0.22, -0.285, 0.058, 0.042],
      [-0.253, -0.279, 0.076, 0.034], [-0.282, -0.267, 0.092, 0.026], [-0.305, -0.251, 0.104, 0.018],
    ];
    for (const [y, z, x, r] of tail) ellipsoid(head, mats.hair, r, [x, y, z], [0.92, 1.48, 0.86], 18);
  } else {
    const tuftA = ellipsoid(head, mats.hair, 0.05, [0.022, 0.192, 0.04], [0.8, 0.86, 0.62], 18);
    tuftA.rotation.z = -0.45;
    const tuftB = ellipsoid(head, mats.hair, 0.042, [-0.052, 0.186, 0.016], [0.8, 0.88, 0.62], 16);
    tuftB.rotation.z = 0.35;
  }

  return { root, body, head, armL, armR, legL, legR };
}
