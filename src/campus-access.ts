import * as T from 'three';
import type { Activity } from './walk-places';
import { createMascot, mascotIds, type MascotId } from './mascot';

export const securityGuardPosition: [number, number, number] = [345.5, .18, -120.5];
export const campusBarrierPosition: [number, number, number] = [342, .18, -125];
export const diningDoorPosition: [number, number, number] = [10, .18, -182.35];
export const stoneGateGuardPosition: [number, number, number] = [-280.5, .18, 328.1];
export const stoneGateBarrierPosition: [number, number, number] = [-276.5, .16, 325.4];
export const stoneGateDoorPosition: [number, number, number] = [-270.5, .16, 330.1];

const box = new T.BoxGeometry(1, 1, 1);
function block(parent: T.Object3D, name: string, colour: string, position: T.Vector3Tuple,
  size: T.Vector3Tuple, material?: Partial<T.MeshStandardMaterial>) {
  const mesh = new T.Mesh(box, new T.MeshStandardMaterial({ color: colour, roughness: .65, ...material }));
  mesh.name = name;
  mesh.position.set(...position);
  mesh.scale.set(...size);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeGuard(name: string, id: MascotId, position: T.Vector3Tuple, heading: number) {
  const root = new T.Group();
  root.name = `campus-security-guard-${name}`;
  const mascot = createMascot(id, `security-mascot-${name}`);
  mascot.group.scale.setScalar(1.16);
  root.add(mascot.group);
  const head = mascot.group.getObjectByName('head')!;
  head.name = 'guard-head';
  const jacket = mascot.group.getObjectByName('jacket')!;
  jacket.name = 'guard-uniform';
  const navy = new T.MeshStandardMaterial({ color: '#16334b', roughness: .76 });
  const blue = new T.MeshStandardMaterial({ color: '#1762a0', roughness: .72 });
  const gold = new T.MeshStandardMaterial({ color: '#f4c65d', metalness: .22, roughness: .48 });
  // Imported GLB mascots (小呆呆) have a much larger, deeper head than the
  // procedural sculpt, so the borrowed cap set carries its own fit numbers.
  const capFit = (head.userData.guardCapScale as number | undefined) ?? 1;
  const visorOffset = (head.userData.guardVisorZ as number | undefined) ?? 0;
  const cap = new T.Mesh(new T.CylinderGeometry(.25, .27, .12, 16), navy);
  cap.name = 'guard-cap'; cap.position.set(0, .34 * capFit, 0); cap.scale.setScalar(capFit); cap.castShadow = true; head.add(cap);
  const capTop = new T.Mesh(new T.SphereGeometry(.24, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), blue);
  capTop.scale.set(capFit, .42 * capFit, capFit); capTop.position.y = .39 * capFit; head.add(capTop);
  const visor = new T.Mesh(new T.BoxGeometry(.33, .035, .16), navy);
  visor.position.set(0, .29 * capFit, .19 * capFit + visorOffset); visor.scale.setScalar(capFit); visor.castShadow = true; head.add(visor);
  const badge = new T.Mesh(new T.CircleGeometry(.075, 12), gold);
  badge.name = 'guard-badge'; badge.position.fromArray((jacket.userData.badge as [number, number, number] | undefined) ?? [-.15, .76, .26]); jacket.add(badge);
  const shadow = new T.Mesh(new T.CircleGeometry(.46, 20), new T.MeshBasicMaterial({ color: '#192a25', transparent: true, opacity: .2, depthWrite: false }));
  shadow.name = 'guard-ground-shadow'; shadow.rotation.x = -Math.PI / 2; shadow.position.y = .015; root.add(shadow);
  root.position.fromArray(position);
  root.rotation.y = heading;
  return { root, mascot, arm: root.getObjectByName('right-arm') as T.Group, baseHeading: heading, greetingUntil: -Infinity };
}

function makeBooth(group: T.Group) {
  const booth = new T.Group();
  booth.name = 'campus-security-booth';
  booth.position.set(349.3, .18, -119.5);
  block(booth, 'booth-base', '#d4d2c8', [0, .15, 0], [4.4, .3, 4.3]);
  block(booth, 'booth-back', '#dce5e5', [0, 1.55, -.92], [3.8, 2.5, .16]);
  for (const x of [-1.83, 1.83]) block(booth, 'booth-side', '#c6dddd', [x, 1.55, -.12], [.14, 2.5, 1.75], { transparent: true, opacity: .76, roughness: .24 });
  block(booth, 'booth-counter', '#203d49', [0, .91, -.05], [3.76, .16, 2.12]);
  block(booth, 'booth-roof', '#164766', [0, 2.88, -.03], [4.45, .24, 4.5]);
  block(booth, 'booth-roof-edge', '#f0c765', [0, 2.73, 2.22], [4.46, .08, .1]);
  block(booth, 'booth-sign', '#f2e6c5', [0, 2.44, 2.27], [2.55, .45, .07]);
  booth.traverse(o => { if (o instanceof T.Mesh) o.castShadow = o.receiveShadow = true; });
  group.add(booth);
}

function makeBarrier(group: T.Group, name: string, position: T.Vector3Tuple, heading: number, length: number) {
  const base = new T.Group();
  base.name = `campus-entry-barrier-${name}`;
  base.position.fromArray(position);
  base.rotation.y = heading;
  const post = new T.Mesh(new T.CylinderGeometry(.27, .31, 1.13, 16), new T.MeshStandardMaterial({ color: '#244b59', metalness: .28, roughness: .45 }));
  post.name = 'barrier-post'; post.position.y = .565; post.castShadow = true; base.add(post);
  const beacon = new T.Mesh(new T.SphereGeometry(.12, 12, 10), new T.MeshStandardMaterial({ color: '#37d49a', emissive: '#0e8b65', emissiveIntensity: 1.5 }));
  beacon.name = 'barrier-status-light'; beacon.position.set(0, 1.2, 0); base.add(beacon);
  const pivot = new T.Group();
  pivot.name = 'barrier-arm-pivot'; pivot.position.set(0, 1.05, 0); base.add(pivot);
  block(pivot, 'barrier-arm', '#f3eee2', [0, 0, length / 2], [.15, .15, length]);
  for (let z = 1.1; z < length; z += 1.9) block(pivot, 'barrier-red-stripe', '#d8413d', [0, .003, z], [.16, .155, .46]);
  const tip = new T.Mesh(new T.BoxGeometry(.2, .2, .2), new T.MeshStandardMaterial({ color: '#fff1a6', emissive: '#e5a62b', emissiveIntensity: .45 }));
  tip.position.z = length + .05; pivot.add(tip);
  group.add(base);
  return { pivot, beacon };
}

function makeSensorDoor(group: T.Group, name: string, position: T.Vector3Tuple) {
  const root = new T.Group();
  root.name = `${name}-sensor-door`;
  root.position.fromArray(position);
  const frameMat = new T.MeshStandardMaterial({ color: '#566e70', metalness: .35, roughness: .44 });
  const glassMat = new T.MeshPhysicalMaterial({ color: '#a7d9dc', roughness: .12, metalness: .08, transparent: true, opacity: .42, transmission: .28, thickness: .05 });
  for (const x of [-1.28, 1.28]) {
    const jamb = new T.Mesh(new T.BoxGeometry(.14, 3.25, .2), frameMat);
    jamb.name = 'sensor-door-jamb'; jamb.position.set(x, 1.625, 0); root.add(jamb);
  }
  const lintel = new T.Mesh(new T.BoxGeometry(2.7, .17, .2), frameMat);
  lintel.name = 'sensor-door-lintel'; lintel.position.set(0, 3.17, 0); root.add(lintel);
  const left = new T.Group(), right = new T.Group();
  left.name = 'sensor-door-left-panel'; right.name = 'sensor-door-right-panel';
  left.position.set(-.62, 0, .04); right.position.set(.62, 0, .04);
  const panelL = new T.Mesh(new T.BoxGeometry(1.18, 2.92, .075), glassMat);
  const panelR = new T.Mesh(new T.BoxGeometry(1.18, 2.92, .075), glassMat);
  panelL.name = 'sensor-door-glass-left'; panelR.name = 'sensor-door-glass-right';
  panelL.position.y = panelR.position.y = 1.52;
  for (const mesh of [panelL, panelR]) { mesh.castShadow = mesh.receiveShadow = true; }
  left.add(panelL); right.add(panelR); root.add(left, right);
  const sensor = new T.Mesh(new T.BoxGeometry(.46, .22, .24), new T.MeshStandardMaterial({ color: '#334954', roughness: .5 }));
  sensor.name = 'sensor-door-motion-sensor'; sensor.position.set(0, 3.28, .05); root.add(sensor);
  const status = new T.Mesh(new T.SphereGeometry(.075, 12, 10), new T.MeshStandardMaterial({ color: '#30d795', emissive: '#098955', emissiveIntensity: 1.2 }));
  status.name = 'sensor-door-status-light'; status.position.set(0, 3.28, .18); root.add(status);
  for (const mesh of [lintel]) mesh.castShadow = true;
  group.add(root);
  return { root, left, right, status };
}

export function createCampusAccess(reducedMotion: boolean) {
  const group = new T.Group();
  group.name = 'campus-entry-interactions';
  const guards = [
    { id: 'main-gate', ...makeGuard('main-gate', mascotIds[5], securityGuardPosition, Math.PI / 2) },
    { id: 'stone-gate', ...makeGuard('stone-gate', mascotIds[2], stoneGateGuardPosition, 0) },
  ];
  group.add(...guards.map(guard => guard.root));
  makeBooth(group);
  const barrier = makeBarrier(group, 'main-gate', campusBarrierPosition, 0, 9.4);
  const stoneBarrier = makeBarrier(group, 'stone-gate', stoneGateBarrierPosition, Math.PI / 2, 12);
  const door = makeSensorDoor(group, 'canteen', diningDoorPosition);
  const stoneDoor = makeSensorDoor(group, 'stone-gate', stoneGateDoorPosition);
  let barrierOpen = 0, stoneBarrierOpen = 0, doorOpen = 0, stoneDoorOpen = 0, currentGuard: typeof guards[number] | undefined, currentTime = 0, disposed = false;
  function update(dt: number, time: number, player: T.Vector3 | null) {
    if (disposed) return;
    currentTime = time;
    const gateDistance = player ? Math.hypot(player.x - campusBarrierPosition[0], player.z - campusBarrierPosition[2]) : Infinity;
    const stoneGateDistance = player ? Math.hypot(player.x - stoneGateBarrierPosition[0], player.z - stoneGateBarrierPosition[2]) : Infinity;
    const doorDistance = player ? Math.hypot(player.x - diningDoorPosition[0], player.z - diningDoorPosition[2]) : Infinity;
    const stoneDoorDistance = player ? Math.hypot(player.x - stoneGateDoorPosition[0], player.z - stoneGateDoorPosition[2]) : Infinity;
    const gateTarget = gateDistance < 18 ? 1 : 0;
    const stoneGateTarget = stoneGateDistance < 18 ? 1 : 0;
    const doorTarget = doorDistance < 10.5 ? 1 : 0;
    const stoneDoorTarget = stoneDoorDistance < 11 ? 1 : 0;
    barrierOpen = reducedMotion ? gateTarget : T.MathUtils.damp(barrierOpen, gateTarget, 4.8, dt);
    stoneBarrierOpen = reducedMotion ? stoneGateTarget : T.MathUtils.damp(stoneBarrierOpen, stoneGateTarget, 4.8, dt);
    doorOpen = reducedMotion ? doorTarget : T.MathUtils.damp(doorOpen, doorTarget, 6.2, dt);
    stoneDoorOpen = reducedMotion ? stoneDoorTarget : T.MathUtils.damp(stoneDoorOpen, stoneDoorTarget, 6.2, dt);
    barrier.pivot.rotation.x = -barrierOpen * Math.PI / 2;
    stoneBarrier.pivot.rotation.x = -stoneBarrierOpen * Math.PI / 2;
    barrier.beacon.material.color.set(gateTarget ? '#4be5ad' : '#f1bd57');
    barrier.beacon.material.emissive.set(gateTarget ? '#118953' : '#a05b13');
    stoneBarrier.beacon.material.color.set(stoneGateTarget ? '#4be5ad' : '#f1bd57');
    stoneBarrier.beacon.material.emissive.set(stoneGateTarget ? '#118953' : '#a05b13');
    door.left.position.x = -.62 - doorOpen * .82;
    door.right.position.x = .62 + doorOpen * .82;
    door.status.material.color.set(doorTarget ? '#44e69d' : '#e9b65c');
    door.status.material.emissive.set(doorTarget ? '#0b8b59' : '#98521b');
    stoneDoor.left.position.x = -.62 - stoneDoorOpen * .82;
    stoneDoor.right.position.x = .62 + stoneDoorOpen * .82;
    stoneDoor.status.material.color.set(stoneDoorTarget ? '#44e69d' : '#e9b65c');
    stoneDoor.status.material.emissive.set(stoneDoorTarget ? '#0b8b59' : '#98521b');
    for (const guard of guards) {
      const { x, z } = guard.root.position;
      const wave = !reducedMotion && time < guard.greetingUntil ? Math.sin(time * 12) * .34 : 0;
      guard.mascot.animate(time, false);
      guard.arm.rotation.z = ((guard.arm.userData.restZ as number | undefined) ?? 0) + wave - (wave ? .5 : 0);
      guard.root.rotation.y = guard.baseHeading + (player ? T.MathUtils.clamp((player.x - x) * .04 + (player.z - z) * .025, -.36, .36) : 0);
    }
  }
  function activityAt(x: number, z: number): Activity {
    currentGuard = guards.map(guard => ({ guard, distance: Math.hypot(x - guard.root.position.x, z - guard.root.position.z) }))
      .filter(entry => entry.distance < 6.8).sort((a, b) => a.distance - b.distance)[0]?.guard;
    return currentGuard ? 'security' : null;
  }
  return {
    group,
    update,
    activityAt,
    greet() { if (currentGuard) { currentGuard.greetingUntil = currentTime + 2.6; currentGuard.arm.rotation.z = ((currentGuard.arm.userData.restZ as number | undefined) ?? 0) - .9; } },
    get barrierOpen() { return barrierOpen; },
    get stoneBarrierOpen() { return stoneBarrierOpen; },
    get doorOpen() { return doorOpen; },
    get stoneDoorOpen() { return stoneDoorOpen; },
    picked(ray: T.Raycaster) { return !!currentGuard && ray.intersectObject(currentGuard.root, true).length > 0; },
    dispose() {
      if (disposed) return;
      disposed = true;
      const geometries = new Set<T.BufferGeometry>(), materials = new Set<T.Material>();
      group.traverse(object => {
        if (object instanceof T.Mesh) {
          geometries.add(object.geometry);
          const meshMaterials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of meshMaterials) materials.add(material);
        }
      });
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      group.clear();
    },
  };
}
