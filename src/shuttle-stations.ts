import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { shuttleStationCount, shuttleStopGeometry, type ShuttleFleet, type ShuttleStopGeometry } from './shuttle';
import { campusCollisionWorld } from './campus-colliders';
import { trafficLoops } from './road-traffic';
import { removeSolidCircle, upsertSolidCircle } from './actor-collision';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { createMascot, mascotAppearanceOf, studentCharacterId, type PlayerCharacterId } from './mascot';
import { hasImportedMascot } from './mascot-assets';
import { applyShuttleStepPose } from './shuttle-pose';

/**
 * Shuttle stations: a numbered sign, painted boarding / waiting bays and a
 * queue of students at every timetable stop. When a bus dwells with its doors
 * open, the passenger inside steps out first and the queue then boards in
 * order; fresh arrivals walk back in to the tail so the stand is never empty.
 *
 * Station coordinates are expressed in the bus's own frame: `s` is metres
 * along the forward tangent from the bus centre, `lat` is metres along the
 * outward door normal from the bus centre. `shuttleStopGeometry()` gives both
 * vectors, so signs, markings, queues and the real bus door always agree.
 */

const QUEUE_LAT = 3.15;
const QUEUE_FRONT = .85;
const QUEUE_SPACING = 1.08;
const QUEUE_SIZE = 3;
const NPC_RADIUS = .34;
const DOOR_S = 1.55;
const ALIGHT_STEP = .46;
const BOARD_START = .62;
const BOARD_GAP = .55;
const TOTAL_STATIONS = shuttleStationCount;

type Point = { x: number; z: number };
type StationGeometry = ShuttleStopGeometry;

export type ShuttleStationPhase = 'idle' | 'alighting' | 'boarding' | 'refresh';
export type ShuttleStationNpc = {
  id: string;
  activity: string;
  x: number; z: number; y: number;
  visible: boolean;
  slot: number;
};
export type ShuttleStation = {
  index: number;
  name: string;
  place: string;
  x: number; z: number; heading: number;
  door: { x: number; z: number; nx: number; nz: number };
  sign: Point;
  queue: Point[];
  group: THREE.Group;
  event: () => {
    active: boolean; phase: ShuttleStationPhase; elapsed: number;
    alighted: number; boarded: number; queued: number;
  };
  npcs: () => ShuttleStationNpc[];
};

function local(g: StationGeometry, lat: number, s: number): Point {
  return {
    x: g.x + g.door.nx * lat + g.forward.x * s,
    z: g.z + g.door.nz * lat + g.forward.z * s,
  };
}

function wrapAngle(a: number) { return Math.atan2(Math.sin(a), Math.cos(a)); }
function smooth(t: number) { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); }

/** Sampled car / scooter / bicycle lanes, used to keep station furniture off
 *  the traffic loops (a sign pole must not push a vehicle out of its lane). */
let laneSamples: Point[] | null = null;
function trafficLaneSamples() {
  if (laneSamples) return laneSamples;
  const out: Point[] = [];
  for (const loop of Object.values(trafficLoops())) {
    for (let i = 0; i <= 600; i++) {
      const p = loop.curve.getPointAt(i / 600), t = loop.curve.getTangentAt(i / 600);
      const l = Math.hypot(t.x, t.z) || 1, tx = t.x / l, tz = t.z / l;
      for (const lane of [-3.55, -3.05, -2.5, 2.5, 3.05, 3.55]) {
        out.push({ x: p.x - tz * lane, z: p.z + tx * lane });
      }
    }
  }
  laneSamples = out;
  return out;
}
function laneClear(x: number, z: number, radius = 1.02) {
  for (const p of trafficLaneSamples()) if (Math.hypot(p.x - x, p.z - z) < radius) return false;
  return true;
}

type StationModel = {
  root: THREE.Group;
  body: THREE.Object3D;
  arms: THREE.Object3D[];
  legs: THREE.Object3D[];
};

/**
 * 排队候车乘客统一使用玩家当前选中的角色形象（校服学生 / 吉祥物）。
 * - GLB 吉祥物：只建一份原型（克隆前摘掉 userData 里对 Object3D 的引用，避免
 *   SkeletonUtils.clone 的 JSON 深拷贝把整张蒙皮网格序列化），再共享几何与材质，
 *   每名乘客仅 1 个 SkinnedMesh，120 名乘客的克隆只要毫秒级。
 * - 校服学生 / 无 GLB 的吉祥物：使用与玩家配色一致的轻量程序化模型，
 *   共享几何与材质，保持原有 draw call 预算。
 */
function createPlayerLook(character: PlayerCharacterId) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const geo = <G extends THREE.BufferGeometry>(g: G) => { geometries.add(g); return g; };
  const mat = (color: string, roughness = .82) => {
    const key = `${color}/${roughness}`;
    let m = materials.get(key);
    if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness }); materials.set(key, m); }
    return m;
  };

  let prototype: THREE.Group | null = null;
  if (character !== studentCharacterId && hasImportedMascot(character)) {
    prototype = createMascot(character, 'station-player-prototype').group;
    prototype.traverse(object => {
      if (object instanceof THREE.SkinnedMesh) {
        object.frustumCulled = true;
        if (!object.geometry.boundingSphere) object.geometry.computeBoundingSphere();
        if (object.geometry.boundingSphere) object.geometry.boundingSphere.radius += .65;
        geometries.add(object.geometry);
        const list = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of list) materials.set(material.uuid, material as THREE.MeshStandardMaterial);
      }
    });
    // SkeletonUtils.clone 内部用 JSON.parse(JSON.stringify(userData)) 深拷贝 userData，
    // 而 GLB 角色的 userData.bodyMesh 挂着一个活的 SkinnedMesh（牵着整份几何与父节点链）。
    // 每克隆一名乘客都会把整张网格序列化成 ~0.6 MB 字符串（约 13 ms + 大量临时垃圾）；
    // 30 个候车亭 × 4 名乘客 = 120 次克隆，启动或切换角色时会卡住约 20 秒、JS 堆涨到 1.4 GB。
    // 候车乘客用不到 bodyMesh（只有玩家本体在贴脸时隐藏身体才用），克隆前把 userData 里的
    // Object3D 引用摘掉后，同样 120 次克隆只要 ~9 ms、堆增约 7 MB。
    prototype.traverse(object => {
      for (const key of Object.keys(object.userData)) {
        const value = object.userData[key] as { isObject3D?: boolean } | null;
        if (value && typeof value === 'object' && value.isObject3D) delete object.userData[key];
      }
    });
  }

  const shared = {
    torso: geo(new THREE.CapsuleGeometry(.24, .42, 4, 10)),
    head: geo(new THREE.SphereGeometry(.19, 12, 10)),
    hair: geo(new THREE.SphereGeometry(.2, 12, 8)),
    eye: geo(new THREE.SphereGeometry(.024, 6, 5)),
    arm: geo(new THREE.CapsuleGeometry(.075, .34, 3, 8).translate(0, -.24, 0)),
    leg: geo(new THREE.CapsuleGeometry(.095, .52, 3, 8).translate(0, -.31, 0)),
    shoe: geo(new RoundedBoxGeometry(.19, .1, .3, 2, .04)),
    collar: geo(new THREE.TorusGeometry(.185, .045, 6, 14)),
    mascotHead: geo(new THREE.SphereGeometry(.36, 14, 12)),
    mascotBody: geo(new THREE.SphereGeometry(.42, 14, 12)),
    mascotBelly: geo(new THREE.SphereGeometry(.29, 12, 10)),
    mascotEye: geo(new THREE.SphereGeometry(.055, 8, 6)),
    mascotIris: geo(new THREE.SphereGeometry(.032, 8, 6)),
    mascotArm: geo(new THREE.CapsuleGeometry(.1, .34, 3, 8).translate(0, -.22, 0)),
    mascotLeg: geo(new THREE.CapsuleGeometry(.125, .3, 3, 8).translate(0, -.18, 0)),
    mascotFoot: geo(new RoundedBoxGeometry(.24, .1, .28, 2, .04)),
  };

  const appearance = character === studentCharacterId ? null : mascotAppearanceOf(character);
  const skin = mat(appearance?.skin ?? '#f4bb91', .8);
  const coat = mat(appearance?.body ?? '#0b6c58');
  const belly = mat(appearance?.belly ?? '#fffcf2', .83);
  const dark = mat(appearance?.hair ?? '#29424a', .78);
  const pants = mat(appearance?.body ?? '#33495a');
  const trim = mat('#fffcf2', .88);
  const eyeWhite = mat(appearance?.eye ?? '#fcf4eb', .45);
  const iris = mat(appearance?.iris ?? '#4b2b23', .42);
  const extremity = mat(appearance?.extremity ?? appearance?.body ?? '#0b6c58', .78);
  const scarf = mat(appearance?.scarf ?? '#a92c37', .78);

  function person(id: string): StationModel {
    const root = new THREE.Group();
    root.name = id;
    if (prototype) {
      const copy = cloneSkeleton(prototype);
      copy.scale.setScalar(1.16);
      copy.position.y = .18;
      root.add(copy);
      return {
        root,
        body: copy.getObjectByName('jacket') ?? copy,
        arms: ['left-arm', 'right-arm'].map(name => copy.getObjectByName(name)).filter((o): o is THREE.Object3D => !!o),
        legs: ['left-thigh', 'right-thigh'].map(name => copy.getObjectByName(name)).filter((o): o is THREE.Object3D => !!o),
      };
    }

    const body = new THREE.Group();
    body.name = 'jacket';
    root.add(body);
    if (appearance) {
      // 无 GLB 的吉祥物：大头圆身的轻量程序化剪影，配色与玩家一致。
      const torso = new THREE.Mesh(shared.mascotBody, coat);
      torso.position.y = .88; torso.scale.set(1.05, 1.08, .92); torso.castShadow = true;
      body.add(torso);
      const patch = new THREE.Mesh(shared.mascotBelly, belly);
      patch.position.set(0, .78, .22); patch.scale.set(1, 1.05, .55);
      body.add(patch);
      const head = new THREE.Mesh(shared.mascotHead, skin);
      head.position.y = 1.5; head.castShadow = true;
      body.add(head);
      if (appearance.scarf) {
        const scarfRing = new THREE.Mesh(shared.collar, scarf);
        scarfRing.rotation.x = Math.PI / 2;
        scarfRing.position.set(0, 1.18, .02); scarfRing.scale.setScalar(1.12);
        body.add(scarfRing);
      }
      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(shared.mascotEye, eyeWhite);
        eye.position.set(side * .14, 1.55, .31);
        body.add(eye);
        const pupil = new THREE.Mesh(shared.mascotIris, iris);
        pupil.position.set(side * .14, 1.55, .355);
        body.add(pupil);
      }
      const arms: THREE.Object3D[] = [], legs: THREE.Object3D[] = [];
      for (const side of [-1, 1]) {
        const label = side < 0 ? 'left' : 'right';
        const arm = new THREE.Group();
        arm.name = `${label}-arm`;
        arm.position.set(side * .43, 1.14, 0);
        const limb = new THREE.Mesh(shared.mascotArm, extremity);
        limb.castShadow = true;
        arm.add(limb); body.add(arm); arms.push(arm);
        const leg = new THREE.Group();
        leg.name = `${label}-thigh`;
        leg.position.set(side * .18, .42, 0);
        const limb2 = new THREE.Mesh(shared.mascotLeg, extremity);
        limb2.castShadow = true;
        leg.add(limb2);
        const foot = new THREE.Mesh(shared.mascotFoot, extremity);
        foot.position.set(0, -.36, .05);
        leg.add(foot);
        body.add(leg); legs.push(leg);
      }
      return { root, body, arms, legs };
    }

    // 校服学生：与玩家角色相同的绿白校服。
    const torso = new THREE.Mesh(shared.torso, coat);
    torso.position.y = 1.03; torso.castShadow = true;
    body.add(torso);
    const collar = new THREE.Mesh(shared.collar, trim);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 1.33, 0);
    body.add(collar);
    const head = new THREE.Mesh(shared.head, skin);
    head.position.y = 1.68; head.castShadow = true;
    body.add(head);
    const hair = new THREE.Mesh(shared.hair, dark);
    hair.position.set(0, 1.79, -.015); hair.scale.set(1.04, .62, 1.04);
    body.add(hair);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(shared.eye, dark);
      eye.position.set(side * .075, 1.69, .178);
      body.add(eye);
    }
    const arms: THREE.Object3D[] = [], legs: THREE.Object3D[] = [];
    for (const side of [-1, 1]) {
      const label = side < 0 ? 'left' : 'right';
      const arm = new THREE.Group();
      arm.name = `${label}-arm`;
      arm.position.set(side * .29, 1.32, 0);
      const limb = new THREE.Mesh(shared.arm, coat);
      limb.castShadow = true;
      arm.add(limb); body.add(arm); arms.push(arm);
      const leg = new THREE.Group();
      leg.name = `${label}-thigh`;
      leg.position.set(side * .13, .68, 0);
      const limb2 = new THREE.Mesh(shared.leg, pants);
      limb2.castShadow = true;
      leg.add(limb2);
      const shoe = new THREE.Mesh(shared.shoe, dark);
      shoe.position.set(0, -.63, .065);
      leg.add(shoe);
      body.add(leg); legs.push(leg);
    }
    return { root, body, arms, legs };
  }

  return {
    person,
    get geometries() { return geometries; },
    get materials() { return materials; },
    dispose() {
      geometries.forEach(g => g.dispose());
      materials.forEach(m => m.dispose());
    },
  };
}

function canvasTexture(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  let g: CanvasRenderingContext2D | null = null;
  try { g = canvas.getContext('2d'); } catch { /* headless geometry tests have no 2D surface */ }
  if (!g) return null;
  draw(g);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

/** The double-sided station plate: route, station number, name and queue hint. */
function plateTexture(name: string, index: number) {
  return canvasTexture(1024, 320, g => {
    g.fillStyle = '#fff6dd'; g.fillRect(0, 0, 1024, 320);
    g.strokeStyle = '#14533e'; g.lineWidth = 14; g.strokeRect(12, 12, 1000, 296);
    g.fillStyle = '#087766'; g.fillRect(28, 28, 250, 264);
    g.fillStyle = '#fff6dd'; g.font = 'bold 150px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(index + 1).padStart(2, '0'), 153, 148);
    g.font = 'bold 34px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
    g.fillText('站', 153, 255);
    g.fillStyle = '#14533e';
    g.font = 'bold 78px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
    g.textAlign = 'left';
    g.fillText(name, 310, 106, 690);
    g.fillStyle = '#087766';
    g.font = '36px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
    g.fillText(`校园摆渡车 · 第 ${index + 1} 站 / 共 ${TOTAL_STATIONS} 站`, 312, 200, 690);
    g.fillStyle = '#8a6b3d';
    g.font = '32px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
    g.fillText('候车区 · 请在标线内排队，先下后上', 312, 260, 690);
  });
}

/** Ground paint for the boarding apron and the queuing lane. */
function paintTexture(label: string, arrow: boolean) {
  return canvasTexture(512, 256, g => {
    g.clearRect(0, 0, 512, 256);
    g.strokeStyle = 'rgba(255, 226, 138, .92)'; g.lineWidth = 9;
    g.setLineDash([30, 20]);
    g.strokeRect(16, 16, 480, 224);
    g.setLineDash([]);
    g.fillStyle = 'rgba(255, 240, 190, .96)';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 68px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
    g.fillText(label, 256, arrow ? 156 : 128, 470);
    if (arrow) {
      g.fillStyle = 'rgba(255, 226, 138, .92)';
      g.beginPath(); g.moveTo(256, 30); g.lineTo(216, 82); g.lineTo(296, 82); g.closePath(); g.fill();
    }
  });
}

type Mode = 'idle' | 'walk' | 'climb' | 'stepOut' | 'inside';
type Npc = {
  id: string;
  model: StationModel;
  mode: Mode;
  activity: string;
  visible: boolean;
  x: number; z: number; heading: number; lift: number;
  path: Point[];
  speed: number;
  moving: boolean;
  walkPhase: number;
  slot: number;
  walkIn: boolean;
  onDone: (() => void) | null;
  climbT: number;
  climbFrom: Point;
  climbTo: Point;
  climbLift: number;
  stepT: number;
};

/**
 * Build all station props and their queuing cast. `update` must be called after
 * the fleet's own update so its phase / door state is the current frame's.
 */
export function createShuttleStations(
  ground: (x: number, z: number) => number,
  reducedMotion = false,
  playerCharacter: PlayerCharacterId = studentCharacterId,
) {
  const group = new THREE.Group();
  group.name = 'shuttle-stations';
  const world = campusCollisionWorld();
  const geometry = shuttleStopGeometry();
  let currentCharacter = playerCharacter;
  let look = createPlayerLook(playerCharacter);
  const plateMaps: (THREE.CanvasTexture | null)[] = [];
  const boardingPaint = paintTexture('上下车区', true);
  const queuePaint = paintTexture('候车区', false);
  const paintMaterials: THREE.MeshBasicMaterial[] = [];
  const plane = new THREE.PlaneGeometry(1, 1);
  const stations: ShuttleStation[] = [];
  const allNpcs: Npc[] = [];

  function paint(parent: THREE.Object3D, map: THREE.CanvasTexture | null, width: number, depth: number, label: string) {
    const material = new THREE.MeshBasicMaterial({
      color: map ? '#ffffff' : (label === '上下车区' ? '#f4d483' : '#e9dcb6'),
      map, transparent: true, depthWrite: false, toneMapped: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    paintMaterials.push(material);
    const mesh = new THREE.Mesh(plane, material);
    mesh.name = label === '上下车区' ? 'shuttle-station-boarding-paint' : 'shuttle-station-queue-paint';
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.set(width, depth, 1);
    mesh.position.y = .028;
    mesh.raycast = () => {};
    parent.add(mesh);
    return mesh;
  }
  /** Frame whose local X is the bus forward tangent and Z is the door normal. */
  function oriented(parent: THREE.Object3D, g: StationGeometry, s: number, lat: number, name: string) {
    const p = local(g, lat, s);
    const frame = new THREE.Group();
    frame.name = name;
    frame.position.set(p.x, ground(p.x, p.z), p.z);
    frame.rotation.y = g.heading - Math.PI / 2;
    parent.add(frame);
    return { frame, p };
  }

  function addSign(parent: THREE.Object3D, g: StationGeometry, s: number, lat: number, index: number, name: string, solid: boolean) {
    const { frame, p } = oriented(parent, g, s, lat, `shuttle-station-sign-${index}`);
    const jade = new THREE.MeshStandardMaterial({ color: '#14533e', roughness: .62, metalness: .12 });
    const cream = new THREE.MeshStandardMaterial({ color: '#fff6dd', roughness: .78 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.065, .08, 2.58, 12), jade);
    pole.position.y = 1.29; pole.castShadow = true;
    frame.add(pole);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(.22, .24, .09, 14), cream);
    base.position.y = .045; base.castShadow = true;
    frame.add(base);
    const board = new THREE.Mesh(new RoundedBoxGeometry(2.16, .78, .12, 2, .06), jade);
    board.name = 'shuttle-station-plate';
    board.position.y = 2.48; board.castShadow = true;
    frame.add(board);
    const map = plateTexture(name, index);
    plateMaps.push(map);
    const plateMaterial = new THREE.MeshStandardMaterial({
      color: map ? '#ffffff' : '#fff6dd', map,
      emissive: '#17483c', emissiveIntensity: .18,
      roughness: .72, toneMapped: false, side: THREE.DoubleSide,
    });
    plateMaterial.userData.stationName = name;
    plateMaterial.userData.stationIndex = index;
    const front = new THREE.Mesh(new THREE.PlaneGeometry(2.02, .64), plateMaterial);
    front.name = 'shuttle-station-plate-face';
    front.position.set(0, 2.48, .066);
    front.raycast = () => {};
    frame.add(front);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(2.02, .64), plateMaterial);
    back.name = 'shuttle-station-plate-back';
    back.position.set(0, 2.48, -.066);
    back.rotation.y = Math.PI;
    back.raycast = () => {};
    frame.add(back);
    // A solid pole: the player, crowd and vehicles cannot walk through it.
    // Where the stand sits right on a traffic lane the pole stays decorative
    // so a passing car is never nudged out of its lane.
    if (solid) world.addRect(`shuttle-station-sign-${index}`, 'prop', p.x, p.z, .34, .34, g.heading - Math.PI / 2, { group: 'shuttle-stations' });
    return plateMaterial;
  }

  function addStanchions(parent: THREE.Object3D, g: StationGeometry, index: number) {
    const { frame } = oriented(parent, g, -.23, 4.05, `shuttle-station-queue-rail-${index}`);
    const metal = new THREE.MeshStandardMaterial({ color: '#b9c8c2', roughness: .38, metalness: .55 });
    const belt = new THREE.MeshStandardMaterial({ color: '#087766', roughness: .72 });
    const poleGeometry = new THREE.CylinderGeometry(.045, .05, .88, 10);
    const footGeometry = new THREE.CylinderGeometry(.115, .125, .06, 12);
    for (const s of [-1.08, 1.08]) {
      const pole = new THREE.Mesh(poleGeometry, metal);
      pole.position.set(s, .44, 0); pole.castShadow = true;
      frame.add(pole);
      const foot = new THREE.Mesh(footGeometry, metal);
      foot.position.set(s, .03, 0);
      frame.add(foot);
      const p = local(g, 4.05, -.23 + s);
      if (laneClear(p.x, p.z, 1.35)) {
        world.addRect(`shuttle-station-post-${index}-${s < 0 ? 'b' : 'a'}`, 'prop', p.x, p.z, .18, .18, g.heading - Math.PI / 2, { group: 'shuttle-stations' });
      }
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(2.16, .045, .045), belt);
    rail.position.y = .82;
    frame.add(rail);
  }

  function makeNpc(stationIndex: number, slot: number): Npc {
    const id = `station-${stationIndex}-npc-${slot}`;
    const model = look.person(id);
    group.add(model.root);
    const npc: Npc = {
      id, model, mode: 'inside', activity: 'inside', visible: false,
      x: 0, z: 0, heading: 0, lift: 0, path: [], speed: 1.4, moving: false,
      walkPhase: slot * 1.7 + stationIndex * .8, slot: -1, walkIn: false, onDone: null,
      climbT: 0, climbFrom: { x: 0, z: 0 }, climbTo: { x: 0, z: 0 }, climbLift: 1.02, stepT: 0,
    };
    model.root.visible = false;
    allNpcs.push(npc);
    return npc;
  }

  function buildStation(index: number, g: StationGeometry) {
    const stationGroup = new THREE.Group();
    stationGroup.name = `shuttle-station-${index}`;
    group.add(stationGroup);
    const slotPoint = (slot: number) => local(g, QUEUE_LAT, QUEUE_FRONT - slot * QUEUE_SPACING);
    const slots = Array.from({ length: QUEUE_SIZE }, (_, i) => slotPoint(i));
    const kerb = local(g, 2.35, DOOR_S);
    const insideDoor = local(g, 1.15, DOOR_S);
    const stepLanding = local(g, 2.5, DOOR_S);
    const exitMid = local(g, 3.35, 2.3);
    const exitPoint = local(g, 3.4, 4.9);

    const sideClear = (side: number) => {
      const pts = side < 0
        ? [[3.65, -5], [3.5, -2.3]]
        : [[3.7, 5.4], [3.55, 2.2], [3.5, -.5]];
      return pts.every(([lat, s]) => {
        const p = local(g, lat, s);
        return !world.overlaps(p.x, p.z, .34).length;
      });
    };
    const entrySide = sideClear(-1) ? -1 : 1;
    const entryLane = local(g, entrySide === -1 ? 3.5 : 3.55, entrySide === -1 ? -2.3 : 2.2);

    // Pick a sign spot that is clear of buildings, the exit corridor and the
    // incoming queue lane. Most stands get a wide 4.75 m pole; the four stands
    // tight against a facade pull it in to ~4.15 m.
    let signS = 2.7, signLat = 4.75, signSolid = true, found = false;
    let fallbackS = 2.7, fallbackLat = 4.75, fallbackSet = false;
    outer: for (const s of [2.7, 3.6, -.4, 1.4, 4.4, -1.6]) for (const lat of [4.75, 4.6, 4.45, 4.3, 4.15, 4, 3.9]) {
      const p = local(g, lat, s);
      if (world.overlaps(p.x, p.z, .36).length) continue;
      if (Math.hypot(p.x - exitMid.x, p.z - exitMid.z) < .7) continue;
      if (Math.hypot(p.x - entryLane.x, p.z - entryLane.z) < .7) continue;
      if (!fallbackSet) { fallbackS = s; fallbackLat = lat; fallbackSet = true; }
      if (!laneClear(p.x, p.z, 1.58)) continue;
      signS = s; signLat = lat; found = true; break outer;
    }
    if (!found) {
      signS = fallbackS; signLat = fallbackLat; signSolid = false;
    }
    const sign = local(g, signLat, signS);
    const plateMaterial = addSign(stationGroup, g, signS, signLat, index, g.name, signSolid);
    addStanchions(stationGroup, g, index);
    const apron = oriented(stationGroup, g, DOOR_S, 2.4, `shuttle-station-apron-${index}`);
    paint(apron.frame, boardingPaint, 2.3, 1, '上下车区');
    const lane = oriented(stationGroup, g, (QUEUE_FRONT + QUEUE_FRONT - (QUEUE_SIZE - 1) * QUEUE_SPACING) / 2, QUEUE_LAT, `shuttle-station-lane-${index}`);
    paint(lane.frame, queuePaint, (QUEUE_SIZE - 1) * QUEUE_SPACING + 1.1, .9, '候车区');

    const npcs = Array.from({ length: QUEUE_SIZE + 1 }, (_, i) => makeNpc(index, i));
    const queue: Npc[] = [];

    let engaged = false, eventT = 0, alighted = 0, boarded = 0, boardCount = 0;
    let eventPhase: ShuttleStationPhase = 'idle';
    let boardPlan: Npc[] = [];
    let floorLift = 1.02;
    let refillTimer = 0;
    let bellPulse = 0;

    function hide(n: Npc) {
      n.visible = false; n.mode = 'inside'; n.activity = 'inside';
      n.path = []; n.moving = false; n.walkIn = false; n.onDone = null; n.lift = 0;
      n.model.root.visible = false;
      removeSolidCircle(n.id);
    }
    function show(n: Npc, p: Point, lift: number) {
      n.visible = true; n.x = p.x; n.z = p.z; n.lift = lift; n.model.root.visible = true;
    }
    function headingTo(from: Point, to: Point) { return Math.atan2(to.x - from.x, to.z - from.z); }
    function walkTo(n: Npc, path: Point[], speed: number, onDone: (() => void) | null = null) {
      n.mode = 'walk'; n.activity = n.walkIn ? 'walking-in' : n.activity;
      n.path = [...path]; n.speed = speed; n.moving = true; n.onDone = onDone;
      if (n.path.length) n.heading = headingTo(n, n.path[0]);
    }
    function alignToSlot(n: Npc) {
      const slot = queue.indexOf(n);
      if (slot < 0) return;
      n.slot = slot;
      const p = slotPoint(slot);
      if (Math.hypot(n.x - p.x, n.z - p.z) < .06) { n.mode = 'idle'; n.moving = false; n.activity = 'waiting'; return; }
      n.walkIn = false;
      n.activity = 'shuffling';
      walkTo(n, [p], 1.15, () => { n.activity = 'waiting'; });
    }
    function pickHidden() { return npcs.find(n => n.mode === 'inside') ?? null; }
    function startClimb(n: Npc) {
      n.mode = 'climb'; n.activity = 'boarding'; n.climbT = 0; n.moving = true;
      n.climbFrom = { x: n.x, z: n.z };
      n.climbTo = insideDoor;
      n.climbLift = floorLift;
      // 面向车门踏步上车，扶手与抬腿动作才不会歪向一侧。
      n.heading = Math.atan2(insideDoor.x - n.x, insideDoor.z - n.z);
      n.onDone = () => { hide(n); boarded++; };
    }
    function startBoarding(n: Npc) {
      const at = queue.indexOf(n);
      if (at >= 0) queue.splice(at, 1);
      n.slot = -1; n.walkIn = false;
      n.activity = 'boarding';
      walkTo(n, [local(g, 2.9, 1.15), kerb], 1.9, () => startClimb(n));
      for (const other of queue) if (!other.walkIn && other.mode !== 'climb') alignToSlot(other);
    }
    function startAlighting(n: Npc) {
      n.activity = 'alighting';
      show(n, insideDoor, floorLift);
      n.mode = 'stepOut'; n.moving = true; n.stepT = 0;
      n.heading = Math.atan2(g.door.nx, g.door.nz);
      n.onDone = () => {
        alighted++;
        n.activity = 'walking-off';
        n.lift = 0;
        walkTo(n, [exitMid, exitPoint], 1.8, () => { hide(n); });
      };
    }
    function spawnRefill() {
      const n = pickHidden();
      if (!n) return; // wait for a passenger to finish boarding / walking off
      n.activity = 'walking-in'; n.walkIn = true;
      const lane = entrySide === -1
        ? [local(g, 3.65, -5), local(g, 3.5, -2.3)]
        : [local(g, 3.7, 5.4), local(g, 3.55, 2.2), local(g, 3.5, -.5)];
      show(n, lane[0], 0);
      queue.push(n);
      n.slot = queue.length - 1;
      const path = [...lane.slice(1), slotPoint(n.slot)];
      n.onDone = () => { n.walkIn = false; alignToSlot(n); };
      walkTo(n, path, 1.45, n.onDone);
      refillTimer = .42;
    }
    function endEvent() {
      engaged = false; eventT = 0; eventPhase = 'idle'; boardPlan = [];
      for (const n of npcs) {
        if (n.mode === 'climb' || n.mode === 'stepOut' || n.activity === 'boarding' || n.activity === 'alighting' || n.activity === 'walking-off') {
          const at = queue.indexOf(n);
          if (at >= 0) queue.splice(at, 1);
          hide(n);
        }
      }
      for (const other of queue) alignToSlot(other);
    }
    function startEvent(unit: ReturnType<ShuttleFleet['nearest']>) {
      engaged = true; eventT = 0; alighted = 0; boarded = 0; boardCount = 0;
      bellPulse = 1;
      eventPhase = 'alighting';
      const door = unit ? unit.door() : null;
      floorLift = Math.max(.65, (door?.floor ?? ground(g.x, g.z)) + 1.02 - ground(kerb.x, kerb.z));
      const alighter = pickHidden();
      if (alighter) startAlighting(alighter);
      else eventPhase = 'boarding';
      boardPlan = queue.filter(n => !n.walkIn).slice(0, QUEUE_SIZE);
    }

    // The bus's return to the gate is timetable stop 30 but the same physical
    // stand as stop 0; parked service buses keep their queue waiting.
    const stationIndex = index;
    const atStationUnit = () => {
      for (const unit of fleetUnits()) {
        if (unit.isStatic) continue;
        const phase = unit.phase;
        if (phase !== 'dwelling' && phase !== 'alighting' && phase !== 'boarding') continue;
        const si = unit.stopIndex === shuttleStationCount ? 0 : unit.stopIndex;
        if (si !== stationIndex) continue;
        if (unit.doorAmount > .4) return unit;
      }
      return null;
    };

    function applyPose(n: Npc, dt: number, time: number) {
      if (!n.visible) return;
      const swing = n.moving && !reducedMotion ? Math.sin(n.walkPhase) : 0;
      n.model.root.position.set(n.x, ground(n.x, n.z) + n.lift, n.z);
      n.model.root.rotation.y = n.heading;
      const bob = reducedMotion ? 0 : (n.moving ? Math.abs(Math.sin(n.walkPhase)) * .028 : Math.sin(time * 1.6 + n.walkPhase) * .006);
      n.model.body.position.y = bob;
      n.model.body.rotation.x = 0;
      for (let i = 0; i < n.model.arms.length; i++) {
        n.model.arms[i].rotation.x = swing * (i ? -.42 : .42);
        n.model.legs[i].rotation.x = swing * (i ? .46 : -.46);
      }
      if (!reducedMotion && (n.mode === 'climb' || n.mode === 'stepOut')) {
        applyShuttleStepPose(
          n.model.body, n.model.arms, n.model.legs,
          n.mode === 'climb' ? 'climb' : 'alight',
          n.mode === 'climb' ? n.climbT : n.stepT,
          bob,
        );
      }
      // Passengers inside the door opening are not solid: keep the boarding
      // sill clear for the player and other road users.
      if (n.mode === 'climb' || n.mode === 'stepOut') removeSolidCircle(n.id);
      else upsertSolidCircle({ id: n.id, owner: 'shuttle-station-npc', x: n.x, z: n.z, radius: NPC_RADIUS });
    }
    function updateNpc(n: Npc, dt: number, time: number) {
      if (!n.visible) return;
      switch (n.mode) {
        case 'idle':
          n.moving = false;
          n.walkPhase += dt * 1.1;
          break;
        case 'walk': {
          const target = n.path[0];
          if (!target) { n.mode = 'idle'; n.moving = false; break; }
          const dx = target.x - n.x, dz = target.z - n.z;
          const d = Math.hypot(dx, dz);
          const step = Math.min(d, n.speed * dt);
          if (d > 1e-6) {
            n.x += dx / d * step; n.z += dz / d * step;
            const want = Math.atan2(dx, dz);
            n.heading += wrapAngle(want - n.heading) * (1 - Math.exp(-11 * dt));
          }
          n.moving = true; n.walkPhase += step * 7.6;
          if (d <= step + 1e-4) {
            n.x = target.x; n.z = target.z;
            n.path.shift();
            if (!n.path.length) {
              n.mode = 'idle'; n.moving = false;
              const done = n.onDone; n.onDone = null; done?.();
            }
          }
          break;
        }
        case 'climb': {
          n.climbT += dt / .38;
          const k = smooth(n.climbT);
          n.x = n.climbFrom.x + (n.climbTo.x - n.climbFrom.x) * k;
          n.z = n.climbFrom.z + (n.climbTo.z - n.climbFrom.z) * k;
          n.lift = n.climbLift * k;
          n.walkPhase += dt * 9;
          if (n.climbT >= 1) {
            const done = n.onDone; n.onDone = null; done?.();
          }
          break;
        }
        case 'stepOut': {
          n.stepT += dt / ALIGHT_STEP;
          const k = smooth(n.stepT);
          n.x = insideDoor.x + (stepLanding.x - insideDoor.x) * k;
          n.z = insideDoor.z + (stepLanding.z - insideDoor.z) * k;
          n.lift = floorLift * (1 - k);
          n.walkPhase += dt * 8;
          if (n.stepT >= 1) {
            const done = n.onDone; n.onDone = null; done?.();
          }
          break;
        }
        case 'inside': hide(n); break;
      }
      applyPose(n, dt, time);
    }

    // Initial waiting line: three students queue, the fourth is inside a bus.
    npcs.forEach((n, i) => {
      if (i < QUEUE_SIZE) {
        const p = slots[i];
        show(n, p, 0);
        n.mode = 'idle'; n.activity = 'waiting';         n.slot = i;
        n.heading = Math.atan2(-g.door.nx, -g.door.nz);
        queue.push(n);
        applyPose(n, 0, 0);
      }
    });

    function update(fleet: ShuttleFleet, dt: number, time: number, night: number) {
      const unit = atStationUnit();
      if (!engaged && unit) startEvent(unit);
      if (engaged) {
        eventT += dt;
        if (eventPhase === 'alighting' && eventT >= ALIGHT_STEP) eventPhase = 'boarding';
        if (eventPhase === 'boarding') {
          while (boardPlan.length && eventT >= BOARD_START + boardCount * BOARD_GAP) {
            startBoarding(boardPlan.shift()!);
            boardCount++;
          }
          if (!boardPlan.length && boarded >= boardCount && boardCount > 0) eventPhase = 'refresh';
        }
        if (!unit || unit.doorAmount < .18) endEvent();
      }
      refillTimer -= dt;
      if (queue.length < QUEUE_SIZE && refillTimer <= 0) spawnRefill();
      for (const n of npcs) updateNpc(n, dt, time);
      // 到站响铃时站牌闪亮两下，与「叮咚」铃声同步。
      bellPulse = Math.max(0, bellPulse - dt * 1.15);
      const ring = bellPulse > 0 ? bellPulse * (.65 + .35 * Math.sin(eventT * 20)) : 0;
      plateMaterial.emissiveIntensity = .16 + night * .5 + ring;
    }

    const station: ShuttleStation = {
      index, name: g.name, place: g.place, x: g.x, z: g.z, heading: g.heading,
      door: { ...g.door }, sign, queue: slots, group: stationGroup,
      event: () => ({ active: engaged, phase: eventPhase, elapsed: eventT, alighted, boarded, queued: queue.length }),
      npcs: () => npcs.map(n => ({
        id: n.id, activity: n.activity, x: n.x, z: n.z,
        y: ground(n.x, n.z) + n.lift, visible: n.visible, slot: n.slot,
      })),
    };
    stations.push(station);
    return { update, station };
  }

  // Fleet units are read lazily so tests can replace the fleet between ticks.
  let fleetRef: ShuttleFleet | null = null;
  function fleetUnits() { return fleetRef?.units ?? []; }
  const built = geometry.slice(0, -1).map((g, i) => buildStation(i, g));

  let disposed = false;
  return {
    group,
    stations,
    /** Station stand data for the HUD / guide map (no live state inside). */
    get count() { return stations.length; },
    get playerCharacter() { return currentCharacter; },
    /** 玩家切换角色时，所有候车乘客同步换成新角色，排队与碰撞状态不变。 */
    setPlayerCharacter(next: PlayerCharacterId) {
      if (disposed || next === currentCharacter) return;
      const oldLook = look;
      const nextLook = createPlayerLook(next);
      for (const npc of allNpcs) {
        const previous = npc.model.root;
        const replacement = nextLook.person(npc.id);
        replacement.root.position.copy(previous.position);
        replacement.root.rotation.copy(previous.rotation);
        replacement.root.visible = previous.visible;
        previous.removeFromParent();
        group.add(replacement.root);
        npc.model = replacement;
      }
      look = nextLook;
      currentCharacter = next;
      oldLook.dispose();
    },
    update(fleet: ShuttleFleet, dt: number, time: number, night = 0) {
      if (disposed) return;
      fleetRef = fleet;
      const step = Math.min(.06, Math.max(0, Number.isFinite(dt) ? dt : 0));
      for (const item of built) item.update(fleet, step, time, night);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const npc of allNpcs) removeSolidCircle(npc.id);
      const geometries = new Set<THREE.BufferGeometry>(look.geometries);
      const materials = new Set<THREE.Material>(look.materials.values());
      const textures = new Set<THREE.Texture>();
      group.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        geometries.add(object.geometry);
        const list = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of list) {
          materials.add(material);
          const map = (material as THREE.MeshBasicMaterial).map;
          if (map) textures.add(map);
        }
      });
      for (const map of plateMaps) if (map) textures.add(map);
      if (boardingPaint) textures.add(boardingPaint);
      if (queuePaint) textures.add(queuePaint);
      for (const material of paintMaterials) materials.add(material);
      geometries.forEach(g => g.dispose());
      materials.forEach(m => m.dispose());
      textures.forEach(t => t.dispose());
      group.clear();
      fleetRef = null;
    },
  };
}
export type ShuttleStations = ReturnType<typeof createShuttleStations>;
