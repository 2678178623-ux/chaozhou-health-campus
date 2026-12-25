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
  materials: THREE.MeshStandardMaterial[];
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
};
type Debris = {
  mesh: THREE.Mesh;
  body: CANNON.Body | null;
  age: number;
  persistent: boolean;
};

const fireIntervals: Record<DemolitionWeapon, number> = { rocket: .48, gatling: .115 };

const zAxis = new THREE.Vector3(0, 0, 1);
const gravity = new THREE.Vector3(0, -20, 0);
const rocketSpeed = 112;
const hitsToCollapse = 3;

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
      originalCollapseVisibility: target.collapseGroups?.map(item => item.visible) ?? [], damage: 0, materials };
  });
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
  let active = false;
  let freeCarry = false;
  const armed = () => active || freeCarry;
  let selectedWeapon: DemolitionWeapon = 'rocket';
  let cooldown = 0;
  let hits = 0;
  let lastTarget = '';
  let message = '瞄准校园建筑，按住鼠标或 J 发射火箭';
  let aimedDirection = new THREE.Vector3(0, 0, -1);
  let muzzle = new THREE.Vector3();
  let weaponKick = 0;
  let weaponSpinTime = 0;

  const state = (): DemolitionState => ({
    active,
    freeCarry,
    armed: armed(),
    weapon: selectedWeapon,
    fireInterval: fireIntervals[selectedWeapon],
    hits,
    buildingsDamaged: records.filter(record => record.damage > 0).length,
    buildingsDestroyed: records.filter(record => record.damage >= hitsToCollapse).length,
    destroyedBuildingIds: records.filter(record => record.damage >= hitsToCollapse).map(record => record.target.id),
    shotsInFlight: shots.length,
    lastTarget,
    message,
  });

  function clearEffects() {
    for (const shot of shots) shot.mesh.removeFromParent();
    shots.length = 0;
    for (const effect of effects) {
      effect.mesh.removeFromParent();
      effect.material.dispose();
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
    for (const geometry of fractureGeometries) geometry.dispose();
    fractureGeometries.clear();
  }

  function restoreTargets() {
    for (const record of records) {
      record.target.group.visible = record.originalVisible;
      record.target.collapseGroups?.forEach((item, index) => { item.visible = record.originalCollapseVisibility[index] ?? true; });
      record.damage = 0;
    }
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
    message = '瞄准校园建筑，按住鼠标或 J 发射火箭';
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
      ? '自由持械 · 火箭发射器已拔出 · 按 J 或点开火按钮'
      : '自由持械 · 加特林已拔出 · 按 J 连射';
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
    const worldRotation = new THREE.Quaternion().setFromUnitVectors(zAxis, aimedDirection);
    if (weaponAnchor) {
      weaponAnchor.updateWorldMatrix(true, false);
      const anchorRotation = weaponAnchor.getWorldQuaternion(new THREE.Quaternion());
      const localRotation = anchorRotation.invert().multiply(worldRotation);
      if (weaponKick > 0 && !reducedMotion) {
        localRotation.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -.09 * weaponKick));
      }
      const grip = selectedWeapon === 'gatling'
        ? new THREE.Vector3(0, -.31, -.22)
        : new THREE.Vector3(0, -.25, -.2);
      weapon.quaternion.copy(localRotation);
      weapon.position.copy(grip.applyQuaternion(localRotation).negate());
    } else {
      weapon.position.copy(position);
      weapon.quaternion.copy(worldRotation);
      if (weaponKick > 0 && !reducedMotion) {
        weapon.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -.09 * weaponKick));
      }
    }
    weapon.updateWorldMatrix(true, false);
    const weaponPosition = weapon.getWorldPosition(new THREE.Vector3());
    const weaponRotation = weapon.getWorldQuaternion(new THREE.Quaternion());
    muzzle.copy(weaponPosition).add(new THREE.Vector3(0, 0, selectedWeapon === 'gatling' ? .715 : .94).applyQuaternion(weaponRotation));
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
      ? (next === 'rocket' ? '自由持械 · 火箭发射器 · 按 J 发射 · 三次命中使建筑坍塌' : '自由持械 · 加特林 · 按 J 连射 · 持续命中摧毁建筑')
      : next === 'rocket' ? '火箭发射器 · 重型爆炸 · 三次命中使建筑坍塌' : '加特林 · 高速连射 · 持续命中摧毁建筑';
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
    raycaster.set(origin, forward);
    raycaster.near = 0;
    raycaster.far = 220;
    const hittable = records.filter(record => record.damage < hitsToCollapse && record.target.group.visible).map(record => record.target.group);
    const collision = raycaster.intersectObjects(hittable, true)[0];
    const buildingTarget = collision ? records.find(record => collision.object === record.target.group || collision.object.parent === record.target.group || record.target.group.getObjectById(collision.object.id)) : undefined;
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
    const muzzleMaterial = new THREE.MeshBasicMaterial({ color: '#fff2bd', transparent: true, opacity: .98, blending: THREE.AdditiveBlending, depthWrite: false });
    const muzzleFlash = new THREE.Mesh(sphereGeometry, muzzleMaterial);
    muzzleFlash.name = 'campus-demolition-muzzle-flash';
    muzzleFlash.position.copy(origin).addScaledVector(forward, .52);
    muzzleFlash.scale.set(.18, .18, .46);
    muzzleFlash.quaternion.copy(projectile.quaternion);
    addEffect(muzzleFlash, muzzleMaterial, 'flash', shotWeapon === 'gatling' ? .075 : .14, new THREE.Vector3(), shotWeapon === 'gatling' ? 1.5 : 2.8);
    const distance = origin.distanceTo(destination);
    // 自由持械与破坏模式用同一套命中判定：火箭 1 发 / 加特林 0.12 点结构损伤，累计 3 点坍塌。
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
    velocity = new THREE.Vector3(), endScale = 1) {
    effectsGroup.add(mesh);
    effects.push({ mesh, material, kind, life: duration, duration, velocity, endScale });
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
    const steps = 112;
    for (let step = 1; step <= steps; step++) {
      const distance = far * step / steps;
      const difference = heightDifference(distance);
      if (difference <= 0 && previousDifference > 0) {
        let low = previousDistance, high = distance;
        for (let iteration = 0; iteration < 15; iteration++) {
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

  function addPhysicsDebris(mesh: THREE.Mesh, velocity: THREE.Vector3, spin: THREE.Vector3, persistent: boolean) {
    ensureGroundBody(mesh.position.x, mesh.position.z);
    const sx = Math.max(.12, mesh.scale.x), sy = Math.max(.12, mesh.scale.y), sz = Math.max(.12, mesh.scale.z);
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
    debris.push({ mesh, body, age: 0, persistent });
  }

  function addDebris(position: THREE.Vector3, target: TargetRecord, count: number, spread: number, upward: number,
    parent: THREE.Object3D = effectsGroup) {
    for (let i = 0; i < count; i++) {
      const size = .28 + Math.random() * .92;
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
        direction.multiplyScalar(spread * (.9 + Math.random() * 1.45)).add(new THREE.Vector3(0, upward, 0)),
        new THREE.Vector3((Math.random() - .5) * 8, (Math.random() - .5) * 8, (Math.random() - .5) * 8), false);
    }
  }

  function impact(point: THREE.Vector3, normal: THREE.Vector3, target?: TargetRecord, weaponType: DemolitionWeapon = 'rocket') {
    const gatlingHit = weaponType === 'gatling';
    const flashMaterial = new THREE.MeshBasicMaterial({ color: '#fff9d8', transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false });
    const flash = new THREE.Mesh(sphereGeometry, flashMaterial);
    flash.name = gatlingHit ? 'campus-gatling-impact-flash' : 'campus-demolition-flash';
    flash.position.copy(point);
    flash.scale.setScalar(gatlingHit ? .16 : .55);
    addEffect(flash, flashMaterial, 'flash', gatlingHit ? .075 : .2, new THREE.Vector3(), gatlingHit ? 2.2 : 11);

    const fireMaterial = new THREE.MeshBasicMaterial({ color: '#ff7b27', transparent: true, opacity: .94, blending: THREE.AdditiveBlending, depthWrite: false });
    const fire = new THREE.Mesh(sphereGeometry, fireMaterial);
    fire.name = gatlingHit ? 'campus-gatling-impact-puff' : 'campus-demolition-fireball';
    fire.position.copy(point);
    fire.scale.setScalar(gatlingHit ? .12 : .36);
    addEffect(fire, fireMaterial, 'fire', gatlingHit ? .14 : .62, new THREE.Vector3(), gatlingHit ? 1.2 : 7);

    const light = new THREE.PointLight('#ff732b', gatlingHit ? 8 : 48, gatlingHit ? 18 : 88, 1.8);
    light.name = 'campus-demolition-blast-light';
    light.position.copy(point);
    effectsGroup.add(light);
    const lightMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 });
    addEffect(light, lightMaterial, 'flash', gatlingHit ? .1 : .32, new THREE.Vector3(), gatlingHit ? 8 : 48);

    const ringMaterial = new THREE.MeshBasicMaterial({ color: '#ffcf75', transparent: true, opacity: .88, depthWrite: false });
    const ring = new THREE.Mesh(ringGeometry, ringMaterial);
    ring.name = gatlingHit ? 'campus-gatling-impact-ring' : 'campus-demolition-shockwave';
    ring.position.copy(point).addScaledVector(normal, .06);
    ring.quaternion.setFromUnitVectors(zAxis, normal);
    ring.scale.setScalar(gatlingHit ? .06 : .16);
    addEffect(ring, ringMaterial, 'ring', gatlingHit ? .16 : .42, new THREE.Vector3(), gatlingHit ? 2.4 : 10);

    const smokeCount = gatlingHit ? (reducedMotion ? 2 : 4) : reducedMotion ? 7 : 19;
    for (let i = 0; i < smokeCount; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: ['#202526', '#303536', '#474746', '#5b5a55'][i % 4],
        transparent: true,
        opacity: .68 + Math.random() * .2,
        depthWrite: false,
      });
      const smoke = new THREE.Mesh(sphereGeometry, material);
      smoke.name = gatlingHit ? 'campus-gatling-impact-smoke' : 'campus-demolition-smoke';
      smoke.position.copy(point).add(new THREE.Vector3((Math.random() - .5) * 2.4, Math.random() * 2.2, (Math.random() - .5) * 2.4));
      smoke.scale.setScalar(.42 + Math.random() * .4);
      addEffect(smoke, material, 'smoke', (gatlingHit ? .38 : 2.3) + Math.random() * (gatlingHit ? .28 : 1.5),
        new THREE.Vector3((Math.random() - .5) * 2.2, gatlingHit ? 1.2 + Math.random() * 2 : 3.5 + Math.random() * 4.2, (Math.random() - .5) * 2.2), gatlingHit ? 1.4 + Math.random() : 7 + Math.random() * 7);
    }

    const sparks = gatlingHit ? (reducedMotion ? 3 : 7) : reducedMotion ? 8 : 24;
    for (let i = 0; i < sparks; i++) {
      const material = new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? '#ff5c20' : '#ffe08a', transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
      const spark = new THREE.Mesh(smallSphereGeometry, material);
      spark.name = gatlingHit ? 'campus-gatling-impact-spark' : 'campus-demolition-spark';
      spark.position.copy(point);
      spark.scale.setScalar(.12 + Math.random() * .15);
      const angle = Math.random() * Math.PI * 2;
      const speed = gatlingHit ? 1.5 + Math.random() * 3 : 4 + Math.random() * 11;
      addEffect(spark, material, 'spark', (gatlingHit ? .12 : .38) + Math.random() * (gatlingHit ? .12 : .4),
        new THREE.Vector3(Math.cos(angle) * speed, gatlingHit ? 1 + Math.random() * 2 : 2 + Math.random() * 10, Math.sin(angle) * speed), .12);
    }

    if (!target) {
      if (normal.y > .6) {
        const scorchMaterial = new THREE.MeshBasicMaterial({ color: '#342b24', transparent: true, opacity: .58, side: THREE.DoubleSide, depthWrite: false });
        const scorch = new THREE.Mesh(scorchGeometry, scorchMaterial);
        scorch.name = 'campus-ground-impact-scorch';
        scorch.position.copy(point).addScaledVector(normal, .045);
        scorch.quaternion.setFromUnitVectors(zAxis, normal);
        scorch.scale.setScalar(weaponType === 'rocket' ? 1.25 : .48);
        addEffect(scorch, scorchMaterial, 'trail', weaponType === 'rocket' ? 16 : 5, new THREE.Vector3(), 1);
      }
      return;
    }
    target.damage = Math.min(hitsToCollapse, target.damage + (gatlingHit ? .12 : 1));
    hits++;
    lastTarget = target.target.name;
    const scorchMaterial = new THREE.MeshBasicMaterial({ color: '#292522', transparent: true, opacity: .86, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const scorch = new THREE.Mesh(scorchGeometry, scorchMaterial);
    scorch.name = 'campus-demolition-scorch';
    scorch.position.copy(point).addScaledVector(normal, .035);
    scorch.quaternion.setFromUnitVectors(zAxis, normal);
    scorch.scale.set(1.2 + target.damage * .32, 1.2 + target.damage * .32, 1);
    addEffect(scorch, scorchMaterial, 'trail', Number.POSITIVE_INFINITY, new THREE.Vector3(), 1);

    if (target.damage >= hitsToCollapse) {
      playCampusEffect('collapse');
      target.target.group.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(target.target.group);
      target.target.group.visible = false;
      target.target.collapseGroups?.forEach(item => { item.visible = false; });
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const rows = THREE.MathUtils.clamp(Math.ceil(size.y / 3.1), 2, 8);
      const columnsX = THREE.MathUtils.clamp(Math.ceil(size.x / 5.5), 2, 9);
      const columnsZ = THREE.MathUtils.clamp(Math.ceil(size.z / 5.5), 2, 9);
      const gridCount = rows * columnsX * columnsZ;
      const count = Math.min(112, Math.max(36, gridCount));
      const rubble = new THREE.Group();
      rubble.name = 'campus-demolition-rubble';
      effectsGroup.add(rubble);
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
        chunk.scale.set(Math.max(.35, sx * shrink), Math.max(.34, sy * (.86 + Math.random() * .1)), Math.max(.35, sz * shrink));
        chunk.position.copy(position);
        chunk.rotation.set((Math.random() - .5) * .13, (Math.random() - .5) * .18, (Math.random() - .5) * .13);
        chunk.castShadow = chunk.receiveShadow = true;
        rubble.add(chunk);
        const away = position.clone().sub(point);
        if (away.lengthSq() < .25) away.set(position.x - center.x, .2, position.z - center.z);
        away.y = Math.max(.2, away.y / Math.max(size.y, 1) + .4);
        away.normalize();
        const kick = 2 + Math.random() * 4.8;
        addPhysicsDebris(chunk, away.multiplyScalar(kick).add(new THREE.Vector3(0, 1.4 + Math.random() * 2, 0)),
          new THREE.Vector3((Math.random() - .5) * 2.2, (Math.random() - .5) * 2.2, (Math.random() - .5) * 2.2), true);
      }
      message = `${target.target.name}已坍塌`;
    } else {
      if (!gatlingHit || hits % 4 === 0) addDebris(point, target, gatlingHit ? 4 : 12 + target.damage * 5, gatlingHit ? 1.6 : 5 + target.damage, gatlingHit ? 1.1 : 2.8);
      message = gatlingHit
        ? `加特林命中${target.target.name} · 结构损伤 ${Math.round(target.damage / hitsToCollapse * 100)}%`
        : `命中${target.target.name} · 结构损伤 ${target.damage}/${hitsToCollapse}`;
    }
  }

  function update(delta: number) {
    if (!Number.isFinite(delta) || delta <= 0 || !armed()) return state();
    const dt = Math.min(delta, .2);
    cooldown = Math.max(0, cooldown - dt);
    weaponKick = Math.max(0, weaponKick - dt * 7.5);
    weaponSpinTime = Math.max(0, weaponSpinTime - dt);
    gatlingRotor.rotation.z += dt * (weaponSpinTime > 0 ? 78 : 0);
    for (let i = shots.length - 1; i >= 0; i--) {
      const shot = shots[i];
      shot.elapsed += dt;
      const progress = Math.min(1, shot.elapsed / shot.duration);
      shot.mesh.position.lerpVectors(shot.from, shot.to, progress);
      const heading = shot.to.clone().sub(shot.from).normalize();
      shot.mesh.quaternion.setFromUnitVectors(zAxis, heading);
      shot.trailAt -= dt;
      if (shot.trailAt <= 0 && progress < 1) {
        shot.trailAt = shot.weapon === 'gatling' ? .08 : .045;
        const material = new THREE.MeshBasicMaterial({ color: shot.weapon === 'gatling' ? '#7fe8f4' : '#ffad55', transparent: true, opacity: shot.weapon === 'gatling' ? .7 : .52, blending: THREE.AdditiveBlending, depthWrite: false });
        const trail = new THREE.Mesh(smallSphereGeometry, material);
        trail.name = shot.weapon === 'gatling' ? 'campus-gatling-tracer' : 'campus-demolition-rocket-trail';
        trail.position.copy(shot.mesh.position).addScaledVector(heading, -.34);
        trail.scale.set(shot.weapon === 'gatling' ? .07 : .13, shot.weapon === 'gatling' ? .07 : .13, shot.weapon === 'gatling' ? .48 : .13 + Math.random() * .08);
        addEffect(trail, material, 'trail', shot.weapon === 'gatling' ? .13 : .24, new THREE.Vector3(0, .35, 0), .02);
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
        (effect.material as THREE.MeshBasicMaterial).opacity = .72 * fade ** 1.25;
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
      if (effect.life <= 0) {
        effect.mesh.removeFromParent();
        effect.material.dispose();
        effects.splice(i, 1);
      }
    }

    physics.step(1 / 60, Math.min(dt, .12), 8);
    for (let i = debris.length - 1; i >= 0; i--) {
      const piece = debris[i];
      piece.age += dt;
      if (!piece.body) continue;
      piece.mesh.position.set(piece.body.position.x, piece.body.position.y, piece.body.position.z);
      piece.mesh.quaternion.set(piece.body.quaternion.x, piece.body.quaternion.y, piece.body.quaternion.z, piece.body.quaternion.w);
      if (piece.persistent && piece.age > 9 && piece.body.sleepState === CANNON.Body.SLEEPING) {
        physics.removeBody(piece.body);
        piece.body = null;
      } else if (!piece.persistent && piece.age > 18 && piece.body.sleepState === CANNON.Body.SLEEPING) {
        piece.mesh.removeFromParent();
        physics.removeBody(piece.body);
        debris.splice(i, 1);
      }
    }
    return state();
  }

  function dispose() {
    cancel();
    for (const record of records) record.materials.forEach(material => material.dispose());
    const launcherGeometries = new Set<THREE.BufferGeometry>();
    weapon.traverse(object => { if (object instanceof THREE.Mesh) launcherGeometries.add(object.geometry); });
    for (const geometry of [sphereGeometry, smallSphereGeometry, debrisGeometry, scorchGeometry, ringGeometry, rocketBodyGeometry, rocketNoseGeometry, rocketTailGeometry, ...fractureGeometries, ...launcherGeometries]) geometry.dispose();
    for (const material of [rocketBodyMaterial, rocketNoseMaterial, launcherMaterial, launcherTrimMaterial,
      gatlingMaterial, gatlingTrimMaterial, gatlingGlowMaterial, gatlingRoundMaterial]) material.dispose();
    for (const materials of debrisMaterials.values()) materials.forEach(material => material.dispose());
    group.clear();
  }

  return { group, start, cancel, arm, holster, aim, fire, setWeapon, update, dispose, get state() { return state(); } };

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
