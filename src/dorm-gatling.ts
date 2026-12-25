import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import thiefModelUrl from './assets/characters/lunch-thief.glb?url';
import { playCampusEffect } from './campus-audio';
import type { CameraPose } from './types';

export type DormGatlingPhase = 'idle' | 'active' | 'defeated';

export type DormGatlingState = {
  active: boolean;
  phase: DormGatlingPhase;
  hp: number;
  maxHp: number;
  hits: number;
  combo: number;
  bestCombo: number;
  shots: number;
  elapsed: number;
  lastHit: number;
  message: string;
  modelReady: boolean;
  thief: { x: number; z: number; heading: number };
};

/** 偷外卖的角色守在学生宿舍④外卖架旁，玩家从西侧草坪上的射位扫射。 */
export const thiefHome = Object.freeze({ x: -51.5, z: -276.6 });
// 射位固定为第一人称机位：位置是眼位，目标点压到角色胸口高度，
// 这样开局准星就落在偷餐角色身上（第一人称下相机朝向即瞄准方向）。
export const dormGatlingPose: CameraPose = {
  position: [-58.3, 2.2, -273.6],
  target: [-21.69, -3.62, -289.75],
};

const FIRE_INTERVAL = .105;
const MAX_HP = 120;
const HIT_DAMAGE = 6;
const THIEF_SCALE = 1.8;
const zAxis = new THREE.Vector3(0, 0, 1);
const xAxis = new THREE.Vector3(1, 0, 0);
const up = new THREE.Vector3(0, 1, 0);
const gravity = new THREE.Vector3(0, -16, 0);

type FxKind = 'flash' | 'ring' | 'spark' | 'scrap' | 'puff' | 'trail';

type Effect = {
  object: THREE.Object3D;
  material?: THREE.Material;
  kind: FxKind;
  life: number;
  duration: number;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  startScale: number;
  endScale: number;
  opacity: number;
  gravity: number;
  rest: number;
  bounced: boolean;
  maxIntensity: number;
};

type Shot = {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  to: THREE.Vector3;
  dir: THREE.Vector3;
  normal: THREE.Vector3;
  hit: boolean;
  elapsed: number;
  duration: number;
  trailAt: number;
};

type Trace = { point: THREE.Vector3; normal: THREE.Vector3; t: number };

/**
 * 宿舍加特林挑战：偷外卖的角色 + 肩载加特林 + 命中特效 / 音效 / 受击动作 / 血条 / 屏幕震动。
 * 角色是单网格 GLB（没有骨骼），受击动作通过整组模型的击退、挤压、发光和倒地来表现。
 */
export function createDormGatlingFight(
  reducedMotion = false,
  groundHeight: (x: number, z: number) => number = () => 0,
  weaponAnchor?: THREE.Object3D,
) {
  const group = new THREE.Group();
  group.name = 'dorm-gatling-fight';
  group.visible = false;

  const effectsGroup = new THREE.Group();
  effectsGroup.name = 'dorm-gatling-fx';
  // 枪口点光源常驻场景，只改变强度做闪烁：每发都增删灯光会让 Three.js 重编译
  // 场景里全部受光材质，帧率会明显下跌。
  const muzzleLight = new THREE.PointLight('#ffc36b', 0, 11, 2);
  muzzleLight.name = 'dorm-gatling-muzzle-light';
  muzzleLight.position.set(thiefHome.x, 1.6, thiefHome.z);

  /* ---------------- 角色模型 ---------------- */
  const actor = new THREE.Group();
  actor.name = 'lunch-thief-actor';
  const tilt = new THREE.Group();
  tilt.name = 'lunch-thief-tilt';
  const modelPivot = new THREE.Group();
  modelPivot.name = 'lunch-thief-model-pivot';
  modelPivot.scale.setScalar(THIEF_SCALE);
  modelPivot.rotation.y = Math.PI / 2; // 原始 GLB 面朝 -X，转成 +Z 朝前
  modelPivot.position.set(0, .004, .1);
  tilt.add(modelPivot);
  actor.add(tilt);
  group.add(actor);

  const flashMaterials: THREE.MeshStandardMaterial[] = [];
  let modelReady = false;
  let disposed = false;

  function registerFlashMaterial(material: THREE.Material) {
    const standard = material as THREE.MeshStandardMaterial;
    if (!standard.emissive) return material;
    standard.emissive.set('#ffd27a');
    standard.emissiveIntensity = 0;
    flashMaterials.push(standard);
    return standard;
  }

  function createFallbackThief() {
    const root = new THREE.Group();
    root.name = 'lunch-thief-fallback';
    const paper = registerFlashMaterial(new THREE.MeshStandardMaterial({ color: '#c99a5e', roughness: .92 })) as THREE.MeshStandardMaterial;
    const paperDark = registerFlashMaterial(new THREE.MeshStandardMaterial({ color: '#a97a43', roughness: .94 })) as THREE.MeshStandardMaterial;
    const skin = registerFlashMaterial(new THREE.MeshStandardMaterial({ color: '#e5b18f', roughness: .82 })) as THREE.MeshStandardMaterial;
    const hair = registerFlashMaterial(new THREE.MeshStandardMaterial({ color: '#1d2944', roughness: .74 })) as THREE.MeshStandardMaterial;
    const bag = new THREE.Mesh(new THREE.CylinderGeometry(.2, .31, .56, 4, 1), paper);
    bag.rotation.y = Math.PI / 4;
    bag.position.y = .3;
    const fold = new THREE.Mesh(new THREE.CylinderGeometry(.235, .275, .045, 4, 1), paperDark);
    fold.rotation.y = Math.PI / 4;
    fold.position.y = .56;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(.065, .08, .24, 10), skin);
    neck.position.y = .72;
    const head = new THREE.Mesh(new THREE.SphereGeometry(.24, 18, 14), skin);
    head.position.y = .95;
    head.scale.set(.94, 1.06, .96);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(.252, 18, 12, 0, Math.PI * 2, 0, Math.PI * .56), hair);
    cap.position.y = .985;
    cap.scale.set(.97, 1.02, .99);
    root.add(bag, fold, neck, head, cap);
    root.traverse(object => { if (object instanceof THREE.Mesh) { object.castShadow = true; object.receiveShadow = true; } });
    return root;
  }

  const fallback = createFallbackThief();
  modelPivot.add(fallback);

  try {
    new GLTFLoader().load(thiefModelUrl, gltf => {
    if (disposed) {
      gltf.scene.traverse(object => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach(material => material.dispose());
        }
      });
      return;
    }
    const root = gltf.scene;
    root.name = 'lunch-thief-glb';
    root.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      object.castShadow = true;
      object.receiveShadow = true;
      const source = Array.isArray(object.material) ? object.material : [object.material];
      const cloned = source.map(material => registerFlashMaterial(material.clone()));
      object.material = Array.isArray(object.material) ? cloned : cloned[0];
    });
    fallback.visible = false;
    modelPivot.add(root);
    modelReady = true;
    }, undefined, () => { /* 加载失败时保留场景内的程序化替身，挑战仍可进行。 */ });
  } catch { /* 单元测试等非浏览器环境下没有可用的请求地址，直接使用替身。 */ }

  /* ---------------- 角色头顶名称与血条 ---------------- */
  const billboards = new THREE.Group();
  billboards.name = 'lunch-thief-billboard';
  billboards.visible = false;
  group.add(billboards);

  function createNameTag() {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 112;
    let context: CanvasRenderingContext2D | null = null;
    try { context = canvas.getContext('2d'); } catch { return null; }
    if (!context) return null;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = 'rgba(14, 25, 37, .86)';
    context.strokeStyle = '#ffd58f';
    context.lineWidth = 5;
    if (typeof context.roundRect === 'function') {
      context.beginPath(); context.roundRect(8, 10, 368, 92, 26); context.fill(); context.stroke();
    } else {
      context.fillRect(8, 10, 368, 92); context.strokeRect(8, 10, 368, 92);
    }
    context.font = '700 58px "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = '#fff1cf';
    context.fillText('偷外卖的', canvas.width / 2, 58);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.34, .39), material);
    mesh.name = 'lunch-thief-name-tag';
    mesh.position.y = .3;
    mesh.renderOrder = 34;
    mesh.raycast = () => {};
    return mesh;
  }

  const nameTag = createNameTag();
  if (nameTag) billboards.add(nameTag);

  const hpBar = new THREE.Group();
  hpBar.name = 'lunch-thief-health-bar';
  hpBar.visible = false;
  const barWidth = 1.08;
  const barGeometry = new THREE.PlaneGeometry(1.04, .1).translate(.52, 0, 0);
  const barBorder = new THREE.Mesh(new THREE.PlaneGeometry(1.16, .2), new THREE.MeshBasicMaterial({ color: '#ffd58f', transparent: true, opacity: .95, depthTest: false, depthWrite: false, toneMapped: false }));
  const barBack = new THREE.Mesh(new THREE.PlaneGeometry(barWidth, .14), new THREE.MeshBasicMaterial({ color: '#142332', transparent: true, opacity: .94, depthTest: false, depthWrite: false, toneMapped: false }));
  const hpLagMaterial = new THREE.MeshBasicMaterial({ color: '#ffe1a6', transparent: true, opacity: .95, depthTest: false, depthWrite: false, toneMapped: false });
  const hpFillMaterial = new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 1, depthTest: false, depthWrite: false, toneMapped: false });
  const hpLagBar = new THREE.Mesh(barGeometry, hpLagMaterial);
  const hpFillBar = new THREE.Mesh(barGeometry, hpFillMaterial);
  hpLagBar.name = 'lunch-thief-health-lag';
  hpFillBar.name = 'lunch-thief-health-fill';
  hpLagBar.position.set(-.52, 0, .001);
  hpFillBar.position.set(-.52, 0, .002);
  barBorder.renderOrder = 29; barBack.renderOrder = 30; hpLagBar.renderOrder = 31; hpFillBar.renderOrder = 32;
  for (const mesh of [barBorder, barBack, hpLagBar, hpFillBar]) { mesh.raycast = () => {}; }
  hpBar.add(barBorder, barBack, hpLagBar, hpFillBar);
  billboards.add(hpBar);

  /* ---------------- 命中体积 ---------------- */
  const hitProxy = new THREE.Mesh(
    new THREE.CylinderGeometry(.6, .6, 2.0, 10),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }),
  );
  hitProxy.name = 'lunch-thief-hit-volume';
  hitProxy.position.set(thiefHome.x, groundHeight(thiefHome.x, thiefHome.z) + 1, thiefHome.z);
  hitProxy.raycast = THREE.Mesh.prototype.raycast;
  hitProxy.renderOrder = -10;
  group.add(hitProxy);
  group.add(effectsGroup);
  group.add(muzzleLight);

  /* ---------------- 肩载加特林 ---------------- */
  const gatlingMaterial = new THREE.MeshStandardMaterial({ color: '#455d70', metalness: .74, roughness: .28 });
  const gatlingTrimMaterial = new THREE.MeshStandardMaterial({ color: '#e1b34f', metalness: .58, roughness: .29, emissive: '#68490f', emissiveIntensity: .28 });
  const gatlingGlowMaterial = new THREE.MeshStandardMaterial({ color: '#4bd5df', emissive: '#178594', emissiveIntensity: 1.2, metalness: .35, roughness: .25 });
  const launcherMaterial = new THREE.MeshStandardMaterial({ color: '#213346', metalness: .76, roughness: .3 });
  const weapon = new THREE.Group();
  weapon.name = 'dorm-gatling-weapon';
  weapon.visible = false;
  const gun = createGatling();
  weapon.add(gun.group);
  if (weaponAnchor) weaponAnchor.add(weapon);
  else group.add(weapon);

  function createGatling() {
    const model = new THREE.Group();
    model.name = 'dorm-gatling';
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(.38, .42, .64), gatlingMaterial);
    receiver.position.set(0, 0, -.24);
    model.add(receiver);
    const rotor = new THREE.Group();
    rotor.name = 'dorm-gatling-barrel-rotor';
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
      barrel.name = `dorm-gatling-barrel-${i + 1}`;
      barrel.position.set(Math.cos(angle) * .185, Math.sin(angle) * .185, 0);
      barrel.castShadow = true;
      rotor.add(barrel);
    }
    rotor.position.set(0, .015, .14);
    model.add(rotor);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(.2, .36, .23), launcherMaterial);
    grip.position.set(0, -.31, -.22);
    model.add(grip);
    const support = new THREE.Mesh(new THREE.BoxGeometry(.18, .27, .2), gatlingTrimMaterial);
    support.position.set(.02, -.2, .42);
    model.add(support);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(.28, .28, .19, 16), gatlingMaterial);
    drum.rotation.z = Math.PI / 2;
    drum.position.set(-.3, -.025, -.27);
    model.add(drum);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(.17, .055, .16), gatlingGlowMaterial);
    glow.position.set(0, .225, -.25);
    model.add(glow);
    for (const mesh of [receiver, drum, glow, frontRing, rearRing, grip, support]) mesh.castShadow = true;
    return { group: model, rotor };
  }
  const rotor = gun.rotor;

  /* ---------------- 特效资源 ---------------- */
  const fxSphere = new THREE.SphereGeometry(1, 10, 8);
  const fxSmall = new THREE.SphereGeometry(1, 6, 5);
  const fxRing = new THREE.TorusGeometry(1, .075, 7, 22);
  const fxBox = new THREE.BoxGeometry(1, 1, 1);
  const fxCylinder = new THREE.CylinderGeometry(.034, .034, .14, 7);
  const tracerMaterial = new THREE.MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: .96, blending: THREE.AdditiveBlending, depthWrite: false });

  const shots: Shot[] = [];
  const effects: Effect[] = [];
  const raycaster = new THREE.Raycaster();
  const aimedDirection = new THREE.Vector3(0, 0, 1);
  const shotOrigin = new THREE.Vector3(dormGatlingPose.position[0], dormGatlingPose.position[1] + 1.8, dormGatlingPose.position[2]);
  const aimPoint = new THREE.Vector3();
  const muzzle = new THREE.Vector3();
  const lastEye = new THREE.Vector3(dormGatlingPose.position[0], dormGatlingPose.position[1] + 1.8, dormGatlingPose.position[2]);
  let hasAim = false;
  let muzzleLightTime = 0;
  const MUZZLE_LIGHT_DURATION = .07;
  const MUZZLE_LIGHT_INTENSITY = 16;

  /* ---------------- 状态 ---------------- */
  let phase: DormGatlingPhase = 'idle';
  let presence = false;
  let hp = MAX_HP;
  let hpLag = MAX_HP;
  let hits = 0;
  let combo = 0;
  let bestCombo = 0;
  let shotsFired = 0;
  let elapsed = 0;
  let sinceHit = 0;
  let lastHit = 0;
  let message = '';
  let cooldown = 0;
  let weaponKick = 0;
  let weaponSpinTime = 0;
  let recoil = 0;
  let recoilSide = 0;
  let hitFlash = 0;
  let hpPulse = 0;
  let shake = 0;
  let shakePhase = 0;
  let appear = 0;
  let defeatTime = 0;
  let alert = 0;
  let animClock = 0;
  let actorHeading = -1.48;
  const knock = new THREE.Vector3();
  const knockVelocity = new THREE.Vector3();
  const tempA = new THREE.Vector3();
  const tempB = new THREE.Vector3();
  const tempC = new THREE.Vector3();
  const tempQ = new THREE.Quaternion();
  const tempQ2 = new THREE.Quaternion();

  function state(): DormGatlingState {
    const floor = groundHeight(thiefHome.x, thiefHome.z);
    return {
      active: phase !== 'idle',
      phase,
      hp,
      maxHp: MAX_HP,
      hits,
      combo,
      bestCombo,
      shots: shotsFired,
      elapsed,
      lastHit,
      message,
      modelReady,
      thief: { x: actor.position.x || thiefHome.x, z: actor.position.z || thiefHome.z, heading: actorHeading },
    };
  }

  /* ---------------- 射线检测 ---------------- */
  function visibleBillboard() {
    return phase === 'active' || (phase === 'idle' && presence);
  }

  function traceThief(origin: THREE.Vector3, direction: THREE.Vector3): Trace | null {
    if (phase !== 'active' || hp <= 0) return null;
    hitProxy.updateWorldMatrix(true, false);
    raycaster.set(origin, direction);
    raycaster.near = 0;
    raycaster.far = 90;
    const collision = raycaster.intersectObject(hitProxy, false)[0];
    if (collision) {
      return { point: collision.point.clone(), normal: direction.clone().negate(), t: collision.distance };
    }
    // 准星擦边辅助：落在角色躯干附近 0.78 米内也算命中，手感更跟手。
    const center = tempA.set(hitProxy.position.x, hitProxy.position.y - .04, hitProxy.position.z);
    const toCenter = tempB.copy(center).sub(origin);
    const along = toCenter.dot(direction);
    if (along <= .4) return null;
    const closest = tempC.copy(origin).addScaledVector(direction, along);
    if (closest.distanceTo(center) > .78) return null;
    const normal = closest.clone().sub(center);
    if (normal.lengthSq() < 1e-6) normal.copy(direction).negate();
    else normal.normalize().negate();
    return { point: closest.clone(), normal, t: along };
  }

  function updateAimPoint() {
    const trace = traceThief(shotOrigin, aimedDirection);
    if (trace) aimPoint.copy(trace.point);
    else aimPoint.copy(shotOrigin).addScaledVector(aimedDirection, 46);
  }

  const fpRight = new THREE.Vector3(), fpGrip = new THREE.Vector3(), fpOrigin = new THREE.Vector3(), fpPlace = new THREE.Vector3(), fpGripLocal = new THREE.Vector3();

  /* ---------------- 瞄准与加特林挂点 ---------------- */
  function aim(position: THREE.Vector3, direction: THREE.Vector3, rayOrigin?: THREE.Vector3, firstPerson = false) {
    aimedDirection.copy(direction);
    if (aimedDirection.lengthSq() < 1e-8) aimedDirection.set(1, 0, 0);
    aimedDirection.normalize();
    if (rayOrigin) shotOrigin.copy(rayOrigin);
    else shotOrigin.copy(position).addScaledVector(up, 1.7);
    if (!hasAim) {
      hasAim = true;
      muzzle.copy(shotOrigin);
      aimPoint.copy(shotOrigin).addScaledVector(aimedDirection, 30);
    }
    updateAimPoint();
    if (!weapon.visible) return;
    const grip = new THREE.Vector3(0, -.31, -.22);
    // 第一人称：持枪视模略缩小并摆到相机右下方，枪管仍从枪口指向准星落点。
    const viewScale = firstPerson ? .58 : 1;
    weapon.scale.setScalar(viewScale);
    if (firstPerson && rayOrigin) {
      fpRight.crossVectors(aimedDirection, up);
      if (fpRight.lengthSq() < 1e-6) fpRight.set(1, 0, 0);
      else fpRight.normalize();
      fpGrip.copy(rayOrigin).addScaledVector(aimedDirection, .5).addScaledVector(fpRight, .3).addScaledVector(up, -.5);
    }
    // 两遍求解：第一遍把枪口轴对准准星落点，第二遍用真实枪身位置修正，
    // 这样子弹曳光从枪口出发，落点仍然和画面中央准星一致。
    for (let pass = 0; pass < 2; pass++) {
      let originWorld: THREE.Vector3;
      if (firstPerson && rayOrigin) {
        if (pass === 0) {
          originWorld = fpOrigin.copy(fpGrip).addScaledVector(aimedDirection, .22 * viewScale).addScaledVector(up, .31 * viewScale);
        } else {
          weapon.updateWorldMatrix(true, false);
          originWorld = weapon.getWorldPosition(fpOrigin);
        }
      } else if (pass === 0 && weaponAnchor) {
        weaponAnchor.updateWorldMatrix(true, false);
        originWorld = weaponAnchor.getWorldPosition(tempA);
      } else if (pass === 0) {
        originWorld = tempA.copy(position);
      } else {
        weapon.updateWorldMatrix(true, false);
        originWorld = weapon.getWorldPosition(tempA);
      }
      const toAim = tempB.copy(aimPoint).sub(originWorld);
      if (toAim.lengthSq() < 1e-6) toAim.copy(aimedDirection);
      toAim.normalize();
      tempQ.setFromUnitVectors(zAxis, toAim);
      if (weaponAnchor) {
        weaponAnchor.updateWorldMatrix(true, false);
        weaponAnchor.getWorldQuaternion(tempQ2);
        tempQ2.invert().multiply(tempQ);
        if (weaponKick > 0 && !reducedMotion) tempQ2.multiply(tempQ.setFromAxisAngle(xAxis, -.085 * weaponKick));
        weapon.quaternion.copy(tempQ2);
        if (firstPerson && rayOrigin) {
          fpPlace.copy(fpGrip);
          weaponAnchor.worldToLocal(fpPlace);
          fpPlace.addScaledVector(fpGripLocal.copy(grip).multiplyScalar(viewScale).applyQuaternion(tempQ2), -1);
          weapon.position.copy(fpPlace);
        } else {
          weapon.position.copy(grip).applyQuaternion(tempQ2).negate();
        }
      } else {
        weapon.position.copy(originWorld);
        weapon.quaternion.copy(tempQ);
        if (weaponKick > 0 && !reducedMotion) weapon.quaternion.multiply(tempQ.setFromAxisAngle(xAxis, -.085 * weaponKick));
      }
      weapon.updateWorldMatrix(true, false);
    }
    weapon.getWorldPosition(tempA);
    weapon.getWorldQuaternion(tempQ);
    muzzle.copy(tempA).add(tempC.set(0, 0, .715 * weapon.scale.z).applyQuaternion(tempQ));
  }

  /* ---------------- 特效生成 ---------------- */
  function addEffect(
    object: THREE.Object3D,
    material: THREE.Material | undefined,
    kind: FxKind,
    duration: number,
    options: Partial<Pick<Effect, 'velocity' | 'spin' | 'startScale' | 'endScale' | 'opacity' | 'gravity' | 'rest' | 'maxIntensity'>> = {},
  ) {
    effectsGroup.add(object);
    effects.push({
      object,
      material,
      kind,
      life: duration,
      duration,
      velocity: options.velocity ?? new THREE.Vector3(),
      spin: options.spin ?? new THREE.Vector3(),
      startScale: options.startScale ?? 1,
      endScale: options.endScale ?? 1,
      opacity: options.opacity ?? 1,
      gravity: options.gravity ?? 16,
      rest: options.rest ?? .04,
      bounced: false,
      maxIntensity: options.maxIntensity ?? 0,
    });
  }

  function spawnTracerTrail(position: THREE.Vector3, direction: THREE.Vector3) {
    const material = new THREE.MeshBasicMaterial({ color: '#ffe7a8', transparent: true, opacity: .7, blending: THREE.AdditiveBlending, depthWrite: false });
    const puff = new THREE.Mesh(fxSmall, material);
    puff.name = 'dorm-gatling-tracer-trail';
    puff.position.copy(position);
    puff.quaternion.setFromUnitVectors(zAxis, direction);
    puff.scale.set(.055, .055, .3);
    addEffect(puff, material, 'trail', .11, { velocity: new THREE.Vector3(0, .2, 0), opacity: .7 });
  }

  function spawnMuzzleFx(origin: THREE.Vector3, direction: THREE.Vector3) {
    const flashMaterial = new THREE.MeshBasicMaterial({ color: '#fff0b4', transparent: true, opacity: .98, blending: THREE.AdditiveBlending, depthWrite: false });
    const flash = new THREE.Mesh(fxSphere, flashMaterial);
    flash.name = 'dorm-gatling-muzzle-flash';
    flash.position.copy(origin).addScaledVector(direction, .18);
    flash.quaternion.setFromUnitVectors(zAxis, direction);
    flash.scale.set(.11, .11, .42);
    addEffect(flash, flashMaterial, 'flash', .06, { startScale: 1, endScale: 1.8, opacity: .98 });
    const starMaterial = new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false });
    const star = new THREE.Mesh(fxBox, starMaterial);
    star.name = 'dorm-gatling-muzzle-star';
    star.position.copy(origin).addScaledVector(direction, .16);
    star.quaternion.setFromUnitVectors(zAxis, direction);
    star.rotateZ(Math.random() * Math.PI);
    star.scale.set(.24, .05, .05);
    addEffect(star, starMaterial, 'trail', .055, { opacity: .9 });

    muzzleLight.position.copy(origin).addScaledVector(direction, .3);
    muzzleLight.intensity = MUZZLE_LIGHT_INTENSITY;
    muzzleLightTime = MUZZLE_LIGHT_DURATION;
  }

  function spawnCasing(origin: THREE.Vector3, direction: THREE.Vector3) {
    const right = tempA.set(-direction.z, 0, direction.x);
    if (right.lengthSq() < 1e-6) right.set(0, 0, 1);
    right.normalize();
    const material = new THREE.MeshStandardMaterial({ color: '#e9b64d', metalness: .72, roughness: .34, emissive: '#5a3b0d', emissiveIntensity: .35, transparent: true });
    const casing = new THREE.Mesh(fxCylinder, material);
    casing.name = 'dorm-gatling-casing';
    casing.position.copy(origin).addScaledVector(right, -.12).addScaledVector(up, .02);
    casing.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    addEffect(casing, material, 'scrap', .72, {
      velocity: right.multiplyScalar(1.7 + Math.random() * 1.3).addScaledVector(up, 1.2 + Math.random() * 1.1).addScaledVector(direction, -.3 + Math.random() * .5),
      spin: new THREE.Vector3((Math.random() - .5) * 22, (Math.random() - .5) * 22, (Math.random() - .5) * 22),
      gravity: 15,
      rest: .05,
      opacity: 1,
    });
  }

  function spawnHitFx(point: THREE.Vector3, direction: THREE.Vector3, normal: THREE.Vector3) {
    const flashMaterial = new THREE.MeshBasicMaterial({ color: '#fff4c8', transparent: true, opacity: .96, blending: THREE.AdditiveBlending, depthWrite: false });
    const flash = new THREE.Mesh(fxSphere, flashMaterial);
    flash.name = 'dorm-gatling-hit-flash';
    flash.position.copy(point);
    flash.scale.setScalar(.15);
    addEffect(flash, flashMaterial, 'flash', .085, { startScale: .15, endScale: .5, opacity: .96 });

    const ringMaterial = new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: .9, depthWrite: false });
    const ring = new THREE.Mesh(fxRing, ringMaterial);
    ring.name = 'dorm-gatling-hit-ring';
    ring.position.copy(point).addScaledVector(normal, .05);
    ring.quaternion.setFromUnitVectors(zAxis, normal);
    ring.scale.setScalar(.06);
    addEffect(ring, ringMaterial, 'ring', .21, { startScale: .06, endScale: .58, opacity: .9 });

    const sparkCount = reducedMotion ? 3 : 7;
    for (let i = 0; i < sparkCount; i++) {
      const material = new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? '#ff8a3a' : '#ffe08a', transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
      const spark = new THREE.Mesh(fxSmall, material);
      spark.name = 'dorm-gatling-hit-spark';
      spark.position.copy(point);
      spark.scale.setScalar(.035 + Math.random() * .045);
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.3 + Math.random() * 2.8;
      const velocity = new THREE.Vector3(Math.cos(angle) * speed, .9 + Math.random() * 2.2, Math.sin(angle) * speed)
        .addScaledVector(direction, 1.2 + Math.random() * 1.6);
      addEffect(spark, material, 'spark', .2 + Math.random() * .18, { velocity, gravity: 9, opacity: 1 });
    }

    const scrapCount = reducedMotion ? 2 : 5;
    const scrapColors = ['#e7c38b', '#f6e5c4', '#d6ad72', '#5aa85e', '#fff4dc'];
    for (let i = 0; i < scrapCount; i++) {
      const material = new THREE.MeshStandardMaterial({ color: scrapColors[i % scrapColors.length], roughness: .9, metalness: 0, transparent: true });
      const scrap = new THREE.Mesh(fxBox, material);
      scrap.name = 'dorm-gatling-hit-scrap';
      scrap.position.copy(point).add(new THREE.Vector3((Math.random() - .5) * .22, (Math.random() - .5) * .22, (Math.random() - .5) * .22));
      const size = .05 + Math.random() * .05;
      scrap.scale.set(size * (1 + Math.random()), size * (.45 + Math.random() * .4), size);
      scrap.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      scrap.castShadow = true;
      const velocity = new THREE.Vector3((Math.random() - .5) * 2.6, 1.2 + Math.random() * 1.8, (Math.random() - .5) * 2.6)
        .addScaledVector(direction, .8 + Math.random() * 1.6);
      addEffect(scrap, material, 'scrap', .52 + Math.random() * .28, {
        velocity, spin: new THREE.Vector3((Math.random() - .5) * 15, (Math.random() - .5) * 15, (Math.random() - .5) * 15),
        gravity: 17, rest: Math.max(.03, size * .4), opacity: 1,
      });
    }

    const puffCount = reducedMotion ? 1 : 2;
    for (let i = 0; i < puffCount; i++) {
      const material = new THREE.MeshBasicMaterial({ color: '#eedcb8', transparent: true, opacity: .42, depthWrite: false });
      const puff = new THREE.Mesh(fxSphere, material);
      puff.name = 'dorm-gatling-hit-puff';
      puff.position.copy(point).add(new THREE.Vector3((Math.random() - .5) * .25, (Math.random() - .5) * .2, (Math.random() - .5) * .25));
      puff.scale.setScalar(.1);
      addEffect(puff, material, 'puff', .26 + Math.random() * .12, {
        velocity: direction.clone().multiplyScalar(.35).add(new THREE.Vector3((Math.random() - .5) * .4, .35 + Math.random() * .35, (Math.random() - .5) * .4)),
        startScale: .1, endScale: .36 + Math.random() * .16, opacity: .42,
      });
    }
  }

  function spawnDefeatFx() {
    const center = tempA.set(actor.position.x, groundHeight(actor.position.x, actor.position.z) + 1.05, actor.position.z);
    const towardCamera = tempB.copy(lastEye).sub(center).setY(0);
    if (towardCamera.lengthSq() < 1e-6) towardCamera.set(-1, 0, 0);
    towardCamera.normalize();
    const flashMaterial = new THREE.MeshBasicMaterial({ color: '#fff1b8', transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false });
    const flash = new THREE.Mesh(fxSphere, flashMaterial);
    flash.name = 'dorm-gatling-defeat-flash';
    flash.position.copy(center);
    flash.scale.setScalar(.3);
    addEffect(flash, flashMaterial, 'flash', .24, { startScale: .3, endScale: 1.25, opacity: .95 });

    for (let i = 0; i < 2; i++) {
      const ringMaterial = new THREE.MeshBasicMaterial({ color: i ? '#fff0c2' : '#ffc65c', transparent: true, opacity: .9, depthWrite: false });
      const ring = new THREE.Mesh(fxRing, ringMaterial);
      ring.name = 'dorm-gatling-defeat-ring';
      ring.position.copy(center).addScaledVector(towardCamera, .2 + i * .08);
      ring.quaternion.setFromUnitVectors(zAxis, towardCamera);
      ring.scale.setScalar(.12 + i * .1);
      addEffect(ring, ringMaterial, 'ring', .42 + i * .12, { startScale: .12 + i * .1, endScale: 1.7 + i * .6, opacity: .9 });
    }

    const colors = ['#e7c38b', '#f6e5c4', '#d6ad72', '#5aa85e', '#ffe08a', '#ffb347'];
    const scraps = reducedMotion ? 16 : 34;
    for (let i = 0; i < scraps; i++) {
      const material = new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: .88, metalness: 0, transparent: true });
      const scrap = new THREE.Mesh(fxBox, material);
      scrap.name = 'dorm-gatling-defeat-scrap';
      scrap.position.copy(center).add(new THREE.Vector3((Math.random() - .5) * .55, (Math.random() - .5) * .75, (Math.random() - .5) * .55));
      const size = .06 + Math.random() * .075;
      scrap.scale.set(size * (1 + Math.random() * 1.4), size * (.4 + Math.random() * .5), size);
      scrap.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      scrap.castShadow = true;
      const angle = i * 2.399963229728653;
      const speed = 1.2 + Math.random() * 3.4;
      addEffect(scrap, material, 'scrap', .8 + Math.random() * .6, {
        velocity: new THREE.Vector3(Math.cos(angle) * speed + towardCamera.x * 1.5, 2.4 + Math.random() * 3.4, Math.sin(angle) * speed + towardCamera.z * 1.5),
        spin: new THREE.Vector3((Math.random() - .5) * 16, (Math.random() - .5) * 16, (Math.random() - .5) * 16),
        gravity: 14, rest: Math.max(.035, size * .35), opacity: 1,
      });
    }
    const sparks = reducedMotion ? 8 : 20;
    for (let i = 0; i < sparks; i++) {
      const material = new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? '#ff8a3a' : '#ffe7a0', transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
      const spark = new THREE.Mesh(fxSmall, material);
      spark.name = 'dorm-gatling-defeat-spark';
      spark.position.copy(center);
      spark.scale.setScalar(.05 + Math.random() * .055);
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.8 + Math.random() * 3.8;
      addEffect(spark, material, 'spark', .32 + Math.random() * .32, {
        velocity: new THREE.Vector3(Math.cos(angle) * speed, 1.6 + Math.random() * 3.6, Math.sin(angle) * speed),
        gravity: 9, opacity: 1,
      });
    }
    for (let i = 0; i < (reducedMotion ? 2 : 5); i++) {
      const material = new THREE.MeshBasicMaterial({ color: '#f1dfbd', transparent: true, opacity: .45, depthWrite: false });
      const puff = new THREE.Mesh(fxSphere, material);
      puff.name = 'dorm-gatling-defeat-puff';
      puff.position.copy(center).add(new THREE.Vector3((Math.random() - .5) * .7, (Math.random() - .4) * .7, (Math.random() - .5) * .7));
      puff.scale.setScalar(.18);
      addEffect(puff, material, 'puff', .55 + Math.random() * .25, {
        velocity: new THREE.Vector3((Math.random() - .5) * .7, .5 + Math.random() * .6, (Math.random() - .5) * .7),
        startScale: .18, endScale: .85 + Math.random() * .35, opacity: .45,
      });
    }
  }

  /* ---------------- 命中结算 ---------------- */
  function updateHpBars() {
    const fill = Math.max(0, Math.min(1, hp / MAX_HP));
    const lag = Math.max(fill, Math.min(1, hpLag / MAX_HP));
    hpFillBar.scale.x = fill;
    hpLagBar.scale.x = lag;
    hpLagBar.visible = lag > fill + .002;
    hpFillMaterial.color.set(hp <= MAX_HP * .25 ? '#ff6a45' : hp <= MAX_HP * .5 ? '#ff9147' : '#ffb347');
  }

  function registerHit(point: THREE.Vector3, direction: THREE.Vector3, normal: THREE.Vector3) {
    if (phase !== 'active' || hp <= 0) return;
    const before = hp;
    hp = Math.max(0, hp - HIT_DAMAGE);
    hits++;
    combo++;
    bestCombo = Math.max(bestCombo, combo);
    sinceHit = 0;
    lastHit++;
    recoil = Math.min(1.3, recoil + .62);
    recoilSide = THREE.MathUtils.clamp(recoilSide + (Math.random() - .5) * .95, -.9, .9);
    hitFlash = 1;
    hpPulse = 1;
    hpLag = Math.max(hpLag, before);
    shake = Math.min(1.25, Math.max(shake, .55) + .28);
    const flat = tempA.copy(direction).setY(0);
    if (flat.lengthSq() > 1e-6) flat.normalize();
    knockVelocity.addScaledVector(flat, 1.35 + Math.random() * .35);
    knockVelocity.x += (Math.random() - .5) * .3;
    spawnHitFx(point, direction, normal);
    playCampusEffect('hit');
    updateHpBars();

    if (hp <= 0) {
      phase = 'defeated';
      defeatTime = 0;
      combo = 0;
      shake = 1.35;
      message = '已制服！被偷的外卖已追回';
      playCampusEffect('defeat');
      spawnDefeatFx();
    } else if (before > MAX_HP * .75 && hp <= MAX_HP * .75) {
      message = '打中了！继续扫射，别让他把外卖带走';
    } else if (before > MAX_HP * .5 && hp <= MAX_HP * .5) {
      message = '打掉一半血了，他在往旁边躲！';
    } else if (before > MAX_HP * .25 && hp <= MAX_HP * .25) {
      message = '他快撑不住了，再来几发！';
    } else {
      message = `命中！还剩 ${hp} 点生命`;
    }
  }

  /* ---------------- 开火 ---------------- */
  function fire(origin = shotOrigin, direction = aimedDirection) {
    if (phase !== 'active' || cooldown > 0) return false;
    cooldown = FIRE_INTERVAL;
    shotsFired++;
    weaponKick = 1;
    weaponSpinTime = .3;
    playCampusEffect('gatling');
    const forward = direction.clone();
    if (forward.lengthSq() < 1e-8) forward.copy(aimedDirection);
    forward.normalize();
    const trace = traceThief(origin, forward);
    const destination = trace ? trace.point.clone() : origin.clone().addScaledVector(forward, 48);
    const start = hasAim ? muzzle.clone() : origin.clone();
    const flight = destination.clone().sub(start);
    const distance = flight.length();
    const flightDir = distance > 1e-4 ? flight.clone().normalize() : forward.clone();

    const tracer = new THREE.Mesh(fxSmall, tracerMaterial);
    tracer.name = 'dorm-gatling-round';
    tracer.position.copy(start);
    tracer.quaternion.setFromUnitVectors(zAxis, flightDir);
    tracer.scale.set(.062, .062, .5);
    effectsGroup.add(tracer);
    shots.push({
      mesh: tracer,
      from: start,
      to: destination,
      dir: forward,
      normal: trace ? trace.normal.clone() : forward.clone().negate(),
      hit: !!trace,
      elapsed: 0,
      duration: Math.max(.035, distance / 155),
      trailAt: 0,
    });

    spawnMuzzleFx(start, flightDir);
    spawnCasing(start, forward);
    if (shotsFired === 1) message = '按住 J 或开火按钮扫射，拖动鼠标瞄准';
    return true;
  }

  /* ---------------- 清理与生命周期 ---------------- */
  function clearEffects() {
    for (const shot of shots) shot.mesh.removeFromParent();
    shots.length = 0;
    for (const effect of effects) {
      effect.object.removeFromParent();
      effect.material?.dispose();
    }
    effects.length = 0;
    effectsGroup.clear();
    muzzleLight.intensity = 0;
    muzzleLightTime = 0;
  }

  function resetActor() {
    const floor = groundHeight(thiefHome.x, thiefHome.z);
    actor.position.set(thiefHome.x, floor + .02, thiefHome.z);
    actor.rotation.set(0, actorHeading, 0);
    tilt.rotation.set(.055, 0, 0);
    tilt.scale.setScalar(1);
    modelPivot.scale.setScalar(THIEF_SCALE);
    hitProxy.position.set(thiefHome.x, floor + 1, thiefHome.z);
    knock.set(0, 0, 0);
    knockVelocity.set(0, 0, 0);
    recoil = 0; recoilSide = 0; hitFlash = 0; hpPulse = 1; appear = 0; defeatTime = 0; alert = 0;
    for (const material of flashMaterials) material.emissiveIntensity = 0;
  }

  function start() {
    clearEffects();
    phase = 'active';
    presence = true;
    hp = MAX_HP; hpLag = MAX_HP;
    hits = 0; combo = 0; bestCombo = 0; shotsFired = 0; elapsed = 0; sinceHit = 0; lastHit = 0;
    cooldown = 0; weaponKick = 0; weaponSpinTime = 0; shake = 0;
    message = '按住 J 或开火按钮扫射，拖动鼠标瞄准';
    hasAim = false;
    if (!weaponAnchor) {
      if (weapon.parent !== group) group.add(weapon);
    }
    weapon.visible = true;
    group.visible = true;
    actor.visible = true;
    hpBar.visible = true;
    if (nameTag) nameTag.visible = true;
    billboards.visible = false;
    lastEye.set(dormGatlingPose.position[0], dormGatlingPose.position[1] + 1.8, dormGatlingPose.position[2]);
    actorHeading = Math.atan2(lastEye.x - thiefHome.x, lastEye.z - thiefHome.z);
    resetActor();
    updateHpBars();
    weaponSpinTime = .35;
    return state();
  }

  function cancel() {
    clearEffects();
    phase = 'idle';
    presence = false;
    weapon.visible = false;
    hpBar.visible = false;
    if (nameTag) nameTag.visible = false;
    billboards.visible = false;
    message = '';
    hp = MAX_HP; hpLag = MAX_HP; combo = 0;
    cooldown = 0; weaponKick = 0; weaponSpinTime = 0; shake = 0;
    resetActor();
    group.visible = false;
    return state();
  }

  /** 是否把偷外卖的角色作为宿舍场景的一部分展示（待机时站在外卖架旁）。 */
  function setPresence(present: boolean) {
    presence = !!present;
    group.visible = phase !== 'idle' || presence;
    if (phase === 'idle') {
      actor.visible = presence;
      hpBar.visible = false;
      if (nameTag) nameTag.visible = presence;
      billboards.visible = presence;
    }
  }

  /* ---------------- 每帧更新 ---------------- */
  function easeOutCubic(value: number) {
    return 1 - Math.pow(1 - THREE.MathUtils.clamp(value, 0, 1), 3);
  }
  function easeOutBack(value: number) {
    const t = THREE.MathUtils.clamp(value, 0, 1);
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }
  function dampAngle(current: number, target: number, lambda: number, delta: number) {
    const difference = Math.atan2(Math.sin(target - current), Math.cos(target - current));
    return current + difference * (1 - Math.exp(-lambda * delta));
  }

  function update(delta: number, time: number, cameraEye?: THREE.Vector3) {
    const dt = Math.min(Math.max(Number.isFinite(delta) ? delta : 0, 0), .05);
    if (cameraEye) lastEye.copy(cameraEye);
    animClock += dt;

    if (phase === 'idle') {
      const floor = groundHeight(thiefHome.x, thiefHome.z);
      const wobble = Math.sin(time * .72) * .24 + Math.sin(time * 1.9 + .8) * .05;
      actorHeading = dampAngle(actorHeading, -1.15 + wobble, 2.2, dt || .016);
      actor.position.set(thiefHome.x, floor + .02 + Math.sin(time * 2.35 + .6) * .026, thiefHome.z);
      actor.rotation.set(0, actorHeading, 0);
      tilt.rotation.set(.06 + Math.sin(time * 2.05) * .028, 0, Math.sin(time * 1.65) * .042);
      tilt.scale.setScalar(1);
      modelPivot.scale.setScalar(THIEF_SCALE);
      hitProxy.position.set(thiefHome.x, floor + 1, thiefHome.z);
      const show = presence;
      billboards.visible = show;
      hpBar.visible = false;
      if (nameTag) nameTag.visible = show;
      if (show) {
        billboards.position.set(actor.position.x, floor + 2.02, actor.position.z);
        billboards.lookAt(lastEye.x, billboards.position.y, lastEye.z);
      }
      return state();
    }

    if (dt > 0) {
      cooldown = Math.max(0, cooldown - dt);
      weaponKick = Math.max(0, weaponKick - dt * 8.5);
      weaponSpinTime = Math.max(0, weaponSpinTime - dt);
      rotor.rotation.z += dt * (weaponSpinTime > 0 ? 86 : 0);
      if (muzzleLightTime > 0) {
        muzzleLightTime = Math.max(0, muzzleLightTime - dt);
        const lightK = muzzleLightTime / MUZZLE_LIGHT_DURATION;
        muzzleLight.intensity = MUZZLE_LIGHT_INTENSITY * lightK * lightK;
      }
      shake = Math.max(0, shake - dt * 5.1);
      shakePhase += dt * (71 + shake * 35);
      hitFlash = Math.max(0, hitFlash - dt * 9.5);
      hpPulse = Math.max(0, hpPulse - dt * 6.5);
      recoil = Math.max(0, recoil - dt * 7.2);
      recoilSide = Math.max(0, Math.abs(recoilSide) - dt * 3.2) * Math.sign(recoilSide);
      appear = Math.min(1, appear + dt * 5.6);
      if (phase === 'active') {
        elapsed += dt;
        sinceHit += dt;
        if (combo > 0 && sinceHit > .9) combo = 0;
        alert = THREE.MathUtils.damp(alert, hits > 0 ? 1 : 0, 3, dt);
        hpLag = Math.max(hp, hpLag - dt * 42);
        updateHpBars();
      } else {
        defeatTime += dt;
      }
      for (const material of flashMaterials) material.emissiveIntensity = hitFlash * 2.5;
    }

    // 子弹飞行与命中结算
    for (let i = shots.length - 1; i >= 0; i--) {
      const shot = shots[i];
      shot.elapsed += dt;
      const progress = Math.min(1, shot.elapsed / shot.duration);
      shot.mesh.position.lerpVectors(shot.from, shot.to, progress);
      const flightDir = tempA.copy(shot.to).sub(shot.from);
      if (flightDir.lengthSq() > 1e-6) shot.mesh.quaternion.setFromUnitVectors(zAxis, flightDir.normalize());
      shot.trailAt -= dt;
      if (shot.trailAt <= 0 && progress < .92) {
        shot.trailAt = .028;
        spawnTracerTrail(shot.mesh.position, flightDir.lengthSq() > 1e-6 ? flightDir : shot.dir);
      }
      if (progress >= 1) {
        shot.mesh.removeFromParent();
        shots.splice(i, 1);
        if (shot.hit) registerHit(shot.to, shot.dir, shot.normal);
      }
    }
    // 粒子、光圈、碎屑与弹壳
    for (let i = effects.length - 1; i >= 0; i--) {
      const effect = effects[i];
      effect.life -= dt;
      const progress = THREE.MathUtils.clamp(1 - effect.life / effect.duration, 0, 1);
      const object = effect.object;
      if (effect.kind === 'flash') {
        const scale = effect.startScale + (effect.endScale - effect.startScale) * easeOutCubic(progress);
        object.scale.setScalar(scale);
        (effect.material as THREE.MeshBasicMaterial).opacity = effect.opacity * Math.pow(1 - progress, 1.35);
      } else if (effect.kind === 'ring') {
        const scale = effect.startScale + (effect.endScale - effect.startScale) * easeOutCubic(progress);
        object.scale.setScalar(scale);
        (effect.material as THREE.MeshBasicMaterial).opacity = effect.opacity * (1 - progress);
      } else if (effect.kind === 'spark') {
        effect.velocity.y -= effect.gravity * dt;
        object.position.addScaledVector(effect.velocity, dt);
        object.scale.multiplyScalar(Math.exp(-dt * 2.6));
        (effect.material as THREE.MeshBasicMaterial).opacity = effect.opacity * (1 - progress * progress);
      } else if (effect.kind === 'scrap') {
        effect.velocity.y -= effect.gravity * dt;
        object.position.addScaledVector(effect.velocity, dt);
        object.rotation.x += effect.spin.x * dt;
        object.rotation.y += effect.spin.y * dt;
        object.rotation.z += effect.spin.z * dt;
        const restY = groundHeight(object.position.x, object.position.z) + effect.rest;
        if (object.position.y < restY) {
          object.position.y = restY;
          if (!effect.bounced) {
            effect.bounced = true;
            effect.velocity.y = Math.abs(effect.velocity.y) * .32;
            effect.velocity.x *= .6;
            effect.velocity.z *= .6;
            effect.spin.multiplyScalar(.55);
            const material = effect.material as THREE.MeshStandardMaterial;
            material.emissive?.set('#5a3b0d');
            if (material.emissive) material.emissiveIntensity = 0;
          } else {
            effect.velocity.y = 0;
            effect.velocity.x *= Math.exp(-dt * 9);
            effect.velocity.z *= Math.exp(-dt * 9);
            effect.spin.multiplyScalar(Math.exp(-dt * 8));
          }
        }
        if (effect.material instanceof THREE.MeshStandardMaterial) {
          effect.material.opacity = progress > .72 ? 1 - (progress - .72) / .28 : 1;
        }
      } else if (effect.kind === 'puff') {
        object.position.addScaledVector(effect.velocity, dt);
        effect.velocity.multiplyScalar(Math.exp(-dt * 1.8));
        const scale = effect.startScale + (effect.endScale - effect.startScale) * easeOutCubic(progress);
        object.scale.setScalar(scale);
        (effect.material as THREE.MeshBasicMaterial).opacity = effect.opacity * Math.pow(1 - progress, 1.25);
      } else if (effect.kind === 'trail') {
        object.position.addScaledVector(effect.velocity, dt);
        object.scale.multiplyScalar(Math.exp(-dt * 5));
        (effect.material as THREE.MeshBasicMaterial).opacity = effect.opacity * (1 - progress);
      }
      if (effect.life <= 0) {
        object.removeFromParent();
        effect.material?.dispose();
        effects.splice(i, 1);
      }
    }

    // 角色姿态：待机 → 被扫射时踉跄、挤压、泛光 → 倒地制服
    const floor = groundHeight(thiefHome.x, thiefHome.z);
    const facingTarget = Math.atan2(lastEye.x - actor.position.x, lastEye.z - actor.position.z);
    const springForceX = -78 * knock.x - 11.5 * knockVelocity.x;
    const springForceZ = -78 * knock.z - 11.5 * knockVelocity.z;
    knockVelocity.x += springForceX * dt;
    knockVelocity.z += springForceZ * dt;
    knock.x = THREE.MathUtils.clamp(knock.x + knockVelocity.x * dt, -.42, .32);
    knock.z = THREE.MathUtils.clamp(knock.z + knockVelocity.z * dt, -.5, .5);

    if (phase === 'active') {
      actorHeading = dampAngle(actorHeading, facingTarget, 7, dt);
      const strafeAmplitude = alert * (.25 + .16 * (1 - hp / MAX_HP));
      const strafe = Math.sin(animClock * 2.55) * strafeAmplitude;
      const rightX = -Math.cos(actorHeading), rightZ = Math.sin(actorHeading);
      const x = THREE.MathUtils.clamp(thiefHome.x + rightX * strafe + knock.x, thiefHome.x - .34, thiefHome.x + .26);
      const z = THREE.MathUtils.clamp(thiefHome.z + rightZ * strafe + knock.z, thiefHome.z - .5, thiefHome.z + .5);
      const bob = Math.sin(animClock * 5.4) * .016 * alert + Math.sin(time * 2.4 + .6) * .018 * (1 - alert);
      const hop = Math.sin(THREE.MathUtils.clamp(recoil, 0, 1) * Math.PI) * .085;
      actor.position.set(x, floor + .02 + bob + hop, z);
      actor.rotation.set(0, actorHeading, 0);
      tilt.rotation.set(.06 - recoil * .26 + Math.sin(animClock * 2.2) * .02 * alert, 0, -strafe * .24 - recoilSide * recoil * .13);
      const squash = recoil * .05;
      modelPivot.scale.set(THIEF_SCALE * (1 + squash), THIEF_SCALE * (1 - squash * 1.15), THIEF_SCALE * (1 + squash));
      tilt.scale.setScalar(Math.max(.02, easeOutBack(appear)));
      hitProxy.position.set(x, floor + 1, z);
      hpBar.visible = true;
      if (nameTag) nameTag.visible = true;
      hpBar.scale.setScalar(1 + hpPulse * .07);
      billboards.visible = true;
      billboards.position.set(x, floor + 2.1, z);
      billboards.lookAt(lastEye.x, billboards.position.y, lastEye.z);
    } else if (phase === 'defeated') {
      actorHeading = dampAngle(actorHeading, facingTarget, 4, dt);
      const fallU = THREE.MathUtils.clamp(defeatTime / .58, 0, 1);
      const fall = 1 - Math.pow(1 - fallU, 2.6);
      const settle = defeatTime > .58 ? Math.exp(-(defeatTime - .58) * 6) * Math.sin((defeatTime - .58) * 24) * .08 : 0;
      const hop = Math.sin(THREE.MathUtils.clamp(defeatTime / .34, 0, 1) * Math.PI) * .26;
      const x = THREE.MathUtils.clamp(thiefHome.x + knock.x, thiefHome.x - .34, thiefHome.x + .26);
      const z = THREE.MathUtils.clamp(thiefHome.z + knock.z, thiefHome.z - .5, thiefHome.z + .5);
      actor.position.set(x, floor + .02 + hop + fall * .13, z);
      actor.rotation.set(0, actorHeading, 0);
      // 向前扑倒在草坪上（朝镜头方向），倒地姿态完整可见、不被外卖架挡住。
      tilt.rotation.set(.06 + fall * 1.42 - settle, 0, recoilSide * .55 * (1 - fallU) + settle * .45);
      modelPivot.scale.setScalar(THIEF_SCALE * (1 - Math.min(.1, fallU * .08)));
      tilt.scale.setScalar(1);
      hitProxy.position.set(x, floor + 1, z);
      const barVisible = defeatTime < .55;
      hpBar.visible = barVisible;
      if (nameTag) nameTag.visible = false;
      billboards.visible = barVisible;
      if (barVisible) {
        hpBar.scale.setScalar(1 + hpPulse * .07);
        billboards.position.set(x, floor + 2.02, z);
        billboards.lookAt(lastEye.x, billboards.position.y, lastEye.z);
      }
    }
    return state();
  }

  /** 命中 / 制服时返回轻微镜头抖动的位移偏移；reducedMotion 下恒为 0。 */
  function cameraShake() {
    if (reducedMotion || shake <= .002) return null;
    const strength = Math.min(1, shake);
    const amplitude = .03 + .058 * strength;
    const x = (Math.sin(shakePhase * 1.9) + .45 * Math.sin(shakePhase * 4.3 + 1.2)) * amplitude;
    const y = (Math.sin(shakePhase * 2.6 + .7) + .35 * Math.sin(shakePhase * 5.1)) * amplitude * .62;
    return { x, y };
  }

  function dispose() {
    disposed = true;
    cancel();
    for (const material of [gatlingMaterial, gatlingTrimMaterial, gatlingGlowMaterial, launcherMaterial, tracerMaterial, hpFillMaterial, hpLagMaterial]) material.dispose();
    for (const material of flashMaterials) material.dispose();
    for (const geometry of [fxSphere, fxSmall, fxRing, fxBox, fxCylinder, barGeometry]) geometry.dispose();
    hitProxy.geometry.dispose();
    (hitProxy.material as THREE.Material).dispose();
    billboards.traverse(object => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const material = object.material as THREE.MeshBasicMaterial;
        material.map?.dispose();
        material.dispose();
      }
    });
    if (nameTag) nameTag.removeFromParent();
    hpBar.clear();
    group.clear();
    if (!weaponAnchor) weapon.removeFromParent();
  }

  return {
    group,
    start,
    cancel,
    aim,
    fire,
    update,
    setPresence,
    cameraShake,
    dispose,
    get home() { return thiefHome; },
    get state() { return state(); },
  };
}

export type DormGatlingFight = ReturnType<typeof createDormGatlingFight>;
