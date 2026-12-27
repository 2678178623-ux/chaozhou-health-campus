import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { removeTrafficAgent, trafficAvoidanceSpeed, upsertTrafficAgent } from './traffic-awareness';

/** The campus shuttle parked at the monumental gate. It runs one long loop
 *  round the whole campus and calls at every walk place in turn. */
export type ShuttlePhase = 'parked' | 'boarding' | 'driving' | 'dwelling' | 'alighting';
export type ShuttleStatus = {
  aboard: boolean;
  /** Player is close enough to the open door to board. */
  near: boolean;
  phase: ShuttlePhase;
  /** Name of the stop the bus is heading for (or standing at). */
  nextStop: string;
  speedKmh: number;
  doorOpen: boolean;
  /** Set for one frame when the player should be teleported to a walk place. */
  dropAt?: string;
  /** Short ride announcement for the HUD. */
  message: string;
  /** A called shuttle is on its way to (or waiting at) the caller's stop. */
  called?: boolean;
  /** Shuttle is standing at a called stop with the doors open, waiting to be boarded. */
  waiting?: boolean;
  /** Seconds until the called shuttle arrives (or gives up waiting). */
  eta?: number;
  /** Fleet summary: how many shuttles are on duty and how many are cruising. */
  fleet?: { total: number; cruising: number; parked: number };
  /** The walker is mid boarding / alighting choreography (set by the walk scene). */
  animating?: boolean;
};
export type ShuttleRole = 'service' | 'cruise' | 'static';
export type ShuttleOptions = {
  /** service: parks at its bay when idle; cruise: keeps looping the campus; static: fixed display pose. */
  role?: ShuttleRole;
  /** Fraction of the loop a cruising shuttle starts from, so the fleet is staggered. */
  startAt?: number;
  /** Fixed pose for a static shuttle (the one stationed at the west name-stone gate). */
  pose?: { x: number; z: number; heading: number };
  /** Shuttles answer calls and can be boarded; static display shuttles cannot. */
  interactive?: boolean;
};
export type ShuttleView = { x: number; z: number; floor: number; heading: number };

/** Park on the plaza just inside the monumental gate, doors facing the arrivals. */
export const shuttlePark: ShuttleView = { x: 349, z: -148, floor: .09, heading: 0 };
const BOARD_RADIUS = 14;

/** Every walk place gets a call: the loop starts and ends at the gate, and the
 *  closing gate stop doubles as the terminus where the bus parks again. */
type Stop = { name: string; at: [number, number]; place: string; dwell: number };
const stops: Stop[] = [
  { name: '牌楼校门', place: 'main-gate', at: [349, -148], dwell: 4.0 },
  { name: '图书馆', place: 'library', at: [236, -127], dwell: 3.6 },
  { name: '实训楼③', place: 'training-3', at: [112.3, 142], dwell: 3.6 },
  { name: '景观山', place: 'hill', at: [-18, 122], dwell: 3.6 },
  { name: '实训楼②', place: 'training-2', at: [-29.5, 48.5], dwell: 3.6 },
  { name: '实训楼①', place: 'training-1', at: [-18, -10.8], dwell: 3.6 },
  { name: '培训中心', place: 'training-center', at: [-214, 306], dwell: 3.6 },
  { name: '校名石校门', place: 'gate', at: [-272.5, 305.8], dwell: 4.0 },
  { name: '羽毛球场', place: 'badminton-court', at: [-241.5, -45], dwell: 3.6 },
  { name: '室外球场', place: 'courts', at: [-240.5, -61], dwell: 3.6 },
  { name: '足球场', place: 'stadium', at: [-251.6, 56], dwell: 3.6 },
  { name: '体育馆', place: 'gym', at: [-354, 193], dwell: 3.6 },
  { name: '学生宿舍①', place: 'dorm-1', at: [-138, -312.4], dwell: 3.6 },
  { name: '学生宿舍④', place: 'dorm-4', at: [-12, -312.4], dwell: 3.6 },
  { name: '学生宿舍⑦', place: 'dorm-7', at: [71, -312.4], dwell: 3.6 },
  { name: '学生宿舍③', place: 'dorm-3', at: [-110, -457], dwell: 3.6 },
  { name: '学生宿舍⑥', place: 'dorm-6', at: [-30, -457], dwell: 3.6 },
  { name: '学生宿舍⑨', place: 'dorm-9', at: [50, -457], dwell: 3.6 },
  { name: '教师宿舍', place: 'staff-dorm', at: [128, -393.5], dwell: 3.6 },
  { name: '学生宿舍⑩', place: 'dorm-10', at: [120, -386.9], dwell: 3.6 },
  { name: '学生宿舍⑧', place: 'dorm-8', at: [50, -385.4], dwell: 3.6 },
  { name: '学生宿舍⑤', place: 'dorm-5', at: [-30, -385.4], dwell: 3.6 },
  { name: '学生宿舍②', place: 'dorm-2', at: [-112, -385.4], dwell: 3.6 },
  { name: '教学楼', place: 'teaching', at: [-134, -182], dwell: 3.6 },
  { name: '第一饭堂', place: 'canteen-1', at: [10, -225], dwell: 3.6 },
  { name: '实训楼⑥', place: 'training-6', at: [305.4, -180], dwell: 3.6 },
  { name: '实训楼⑤', place: 'training-5', at: [304.6, -62], dwell: 3.6 },
  { name: '实训楼④', place: 'training-4', at: [199.4, 38], dwell: 3.6 },
  { name: '第二饭堂', place: 'canteen-2', at: [307, -356], dwell: 3.6 },
  { name: '行政后勤楼', place: 'admin', at: [307, -272], dwell: 3.6 },
  { name: '牌楼校门', place: 'main-gate', at: [349, -148], dwell: 4.0 },
];
/** Public copy of the timetable for tests, the HUD and the guide map. */
export const shuttleStops: ReadonlyArray<Stop> = stops;
export const shuttleStationCount = stops.length - 1;

// One continuous loop: gate bay -> library axis -> training row along the west
// bank -> creek road to the training centre and the name-stone gate -> sports
// belt -> dormitory grid -> teaching building -> canteen -> east training row
// and the canal road -> gate bay. Lanes are hugged so the bus never clips a
// building; see tools/check_route.mjs for the clearance check.
const route: [number, number][] = [
  [349, -148], [349, -146.9], [350.6, -144.6], [353, -142.4], [356, -141.0], [359, -140.2],
  [360.6, -138.4], [360.8, -135.6], [360.2, -132.8], [358.6, -129.6], [355.2, -127.2], [350.4, -126.2],
  [344, -126.2], [336, -126.7], [322, -127.2], [296, -127.2],
  [270, -127.2], [252, -127.2], [236, -127], [218, -126.5], [196, -125.5], [176, -125], [163, -123],
  [154, -116], [150, -106], [150, -92], [149, -80], [145, -66], [139, -52], [129, -38],
  [120, -25], [114, -13], [112.3, -2], [112.2, 20], [112.2, 50], [112.2, 90], [112.2, 128],
  [112.3, 142], [112.3, 160], [112.4, 180], [112.4, 198], [111.8, 206], [108, 208.8], [100, 208.7],
  [74, 208.7], [44, 208.7], [14, 208.7], [-16, 208.7], [-48, 208.7], [-64, 209.2], [-69, 207],
  [-62, 201], [-52, 189], [-42, 178], [-32, 165], [-25, 151], [-21, 138], [-18, 122],
  [-16.3, 108], [-16.3, 94], [-17.3, 80], [-21.5, 68], [-29.5, 48.5], [-35, 38], [-41, 27],
  [-47, 20], [-53, 14], [-60, 8], [-68, 3], [-76, -4], [-84, -11], [-70, -10.8],
  [-45, -10.8], [-18, -10.8], [6, -10.8], [36, -10.8], [66, -10.8], [90, -11.4], [104, -12.2],
  [111, -12.4], [114.8, -10.2], [116.2, 2], [116.1, 30], [116.1, 70], [116.1, 110], [116.1, 150],
  [116.1, 180], [116.1, 198], [116.6, 207], [113.6, 212.6], [104, 213.4], [70, 213.4], [40, 213.4],
  [10, 213.4], [-20, 213.4], [-44, 213.4], [-60, 212.8], [-70, 211], [-88, 210.8], [-110, 210.6],
  [-132, 210.6], [-144, 211], [-146, 226], [-146, 252], [-146, 278], [-146, 296], [-147.5, 302.5],
  [-156, 305.6], [-172, 306], [-214, 306], [-240, 306], [-262, 305.8], [-272.5, 305.8],
  // 校名石校门：干道南侧的港湾式停靠点，过站后沿弧线转向南侧生活区，不进入校门安检通道。
  [-277.6, 305.2], [-281.8, 303], [-283.8, 298.6], [-284, 292], [-284, 286], [-284, 266], [-284, 240],
  [-284, 216], [-284, 201], [-279, 196.2],
  [-266, 194.8], [-254, 194.4], [-247.5, 193.2], [-244, 180], [-244, 150], [-244, 110], [-244, 70],
  [-244, 34], [-245.4, 10], [-245.6, -4], [-245.2, -16], [-244.2, -24], [-243.2, -32], [-242.2, -40],
  [-241.5, -45], [-240.8, -53], [-240.5, -61], [-240.6, -63.2], [-241.8, -64.8], [-244, -64.8], [-246.4, -62.6],
  [-246.2, -58], [-244.6, -53], [-244.4, -45], [-245.3, -37], [-246.3, -29], [-247.4, -21], [-248.6, -13],
  [-250.4, -4], [-251.3, 8], [-251.5, 20], [-251.6, 34], [-251.6, 44], [-251.6, 56], [-251.2, 86],
  [-250.4, 120], [-249.8, 155], [-248.6, 178], [-247.5, 189], [-258, 191.3], [-276, 191.3], [-296, 191.4],
  [-322, 192], [-354, 193], [-388, 193], [-416, 193], [-436, 193], [-448, 193.5], [-452, 199],
  [-452, 160], [-452, 110], [-452, 50], [-452, -10], [-452, -70], [-452, -130], [-452, -175],
  [-452, -190], [-450, -197], [-442, -198.6], [-400, -201.8], [-350, -206.6], [-300, -211.4], [-250, -216.2],
  [-206, -220.4], [-193, -222.5], [-186, -225.5], [-180.8, -230], [-178.7, -238], [-178.5, -258], [-178.5, -285],
  [-178.5, -303], [-176.5, -310.5], [-170, -312.5], [-150, -312.4], [-132, -312.4], [-112, -312.4], [-78, -312.4],
  [-56, -312.4], [-32, -312.4], [8, -312.4], [28, -312.4], [48, -312.4], [60, -312.4], [70, -312.5],
  [79, -313.2], [86.5, -317.2], [89.2, -322.6], [86.6, -328.4], [80, -330.8], [74.4, -330.4], [71.2, -327],
  [70.2, -322.2], [66.4, -317.4], [57, -317.2], [48, -317.3], [38, -317.3], [10, -317.4], [-20, -317.4],
  [-55, -317.4], [-90, -317.4], [-125, -317.4], [-152, -317.4], [-165, -317.2], [-173, -318], [-178.4, -324],
  [-178.5, -350], [-178.5, -374], [-178.5, -392], [-178.5, -415], [-178.5, -438], [-178.5, -452], [-179.5, -457.5],
  [-184, -458.6], [-170, -457], [-148, -457], [-130, -457], [-110, -457], [-72, -457], [-52, -457],
  [-30, -457], [8, -457], [28, -457], [50, -457], [70, -457], [84, -457.4], [90, -455.5],
  [93, -449], [93.5, -435], [93.5, -418], [94.5, -404], [98, -396], [104, -393.5], [114, -393.5],
  [128, -393.5], [140, -393.5], [149, -392.8], [156.5, -390.6], [161.5, -387], [162.6, -383.6], [158.5, -383.2],
  [152, -384.8], [144, -385.6], [136, -386.3], [120, -386.9], [108, -387], [100, -387.2], [93, -386.8], [82, -385.8],
  [70, -385.4], [50, -385.4], [12, -385.4], [-8, -385.4], [-30, -385.4], [-72, -385.4], [-92, -385.4],
  [-112, -385.4], [-146, -385.4], [-163, -385.4], [-173, -385.2], [-179.4, -384], [-182.4, -381], [-183.4, -376],
  [-183.5, -366], [-183.5, -340], [-183.5, -305], [-183.5, -275], [-183.5, -256], [-183.3, -245], [-181.5, -235],
  [-178.8, -226], [-176.6, -217], [-175.8, -207], [-176, -197], [-172, -187], [-162, -182.5], [-134, -182],
  [-112, -182], [-100, -185], [-96, -193], [-93, -205], [-90, -216], [-88, -225], [-78, -225],
  [-50, -225], [-20, -225], [10, -225], [44, -225], [80, -225], [115, -225], [150, -225],
  [180, -225], [192, -225], [199, -226], [220, -225], [250, -225], [278, -225], [296, -225.4],
  [301.5, -223], [304.8, -216], [305.2, -203], [305.4, -180], [305.2, -162], [304.8, -140], [304.6, -118],
  [304.6, -96], [304.6, -62], [304.6, -36], [304.6, -10], [304.6, 16], [304.6, 42], [304.6, 64],
  [303.6, 79], [299, 84.8], [293, 85.5], [280, 85.5], [262, 85.4], [240, 85.4], [220, 85.4],  [208, 85.2], [200.5, 84.5], [199.4, 76], [199.4, 62], [199.4, 50], [199.4, 38], [199.4, 22],
  [199.4, 6], [199.4, -6], [199, -13], [199, -30], [199, -52], [199, -82], [199.4, -102],
  [200.6, -113], [201, -126], [200.6, -142], [199.6, -162], [199, -178], [199, -200], [199, -225],
  [199, -250], [199, -280], [199, -310], [199, -340], [199, -366], [199, -386], [199, -398],
  [201.5, -411], [208, -424], [221, -434], [238, -440], [256, -441.5], [274, -438], [289, -429],
  [298, -416], [304, -403], [307, -393], [307, -386], [307, -372], [307, -356], [307, -332],
  [307, -308], [307, -288], [307, -272], [307, -252], [307, -236], [309.2, -219], [309.2, -200],
  [309.3, -172], [309.4, -152], [309.5, -141], [310.2, -132.4], [313, -126.2], [318, -124.6], [326, -124.4],
  [334, -124.4], [341, -124.4], [346.4, -125.6], [351.6, -128.4], [354.8, -132.8], [355.4, -138],
  [355.2, -142.2], [354.2, -145.2], [352.2, -147.2], [350.4, -147.9], [349, -148],
];

/** World-space station pose: bus centre at the stop, heading and open-door frame. */
export type ShuttleStopGeometry = {
  index: number; name: string; place: string; dwell: number;
  x: number; z: number; heading: number;
  /** Door centre and outward unit normal from the bus body. */
  door: { x: number; z: number; nx: number; nz: number };
  /** Forward unit vector of a bus standing at the stop. */
  forward: { x: number; z: number };
};

let stopGeometryCache: ShuttleStopGeometry[] | null = null;

/** Station poses for every timetable stop, sampled from the same spline the shuttles drive. */
export function shuttleStopGeometry(): ShuttleStopGeometry[] {
  if (stopGeometryCache) return stopGeometryCache;
  const curve = new THREE.CatmullRomCurve3(route.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal', .5);
  curve.arcLengthDivisions = 4000;
  const pts = curve.getSpacedPoints(2800);
  const nearestIndex = ([x, z]: [number, number]) => {
    let best = 1, d = Infinity;
    for (let i = 1; i < pts.length - 1; i++) {
      const dd = (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2;
      if (dd < d) { d = dd; best = i; }
    }
    return best;
  };
  const geometry: ShuttleStopGeometry[] = [];
  stops.forEach((stop, index) => {
    if (index === 0) {
      const [a, b] = [route[0], route[1]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
      const heading = Math.atan2(dx, dz);
      geometry.push({
        index, name: stop.name, place: stop.place, dwell: stop.dwell,
        x: stop.at[0], z: stop.at[1], heading,
        door: { x: stop.at[0] - 1.8 * Math.cos(heading) + 1.55 * dx, z: stop.at[1] + 1.8 * Math.sin(heading) + 1.55 * dz, nx: -Math.cos(heading), nz: Math.sin(heading) },
        forward: { x: dx, z: dz },
      });
      return;
    }
    if (index === stops.length - 1) {
      geometry.push({ ...geometry[0], index, name: stop.name, place: stop.place, dwell: stop.dwell });
      return;
    }
    const idx = nearestIndex(stop.at);
    const a = pts[Math.max(0, idx - 2)], b = pts[Math.min(pts.length - 1, idx + 2)];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
    const heading = Math.atan2(dx, dz);
    const px = pts[idx].x, pz = pts[idx].z;
    geometry.push({
      index, name: stop.name, place: stop.place, dwell: stop.dwell,
      x: px, z: pz, heading,
      door: { x: px - 1.8 * Math.cos(heading) + 1.55 * dx, z: pz + 1.8 * Math.sin(heading) + 1.55 * dz, nx: -Math.cos(heading), nz: Math.sin(heading) },
      forward: { x: dx, z: dz },
    });
  });
  stopGeometryCache = geometry;
  return stopGeometryCache;
}

function signTexture(text: string, background: string, foreground: string) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 160;
  let g: CanvasRenderingContext2D | null = null;
  try { g = canvas.getContext('2d'); } catch { /* geometry tests have no canvas */ }
  if (!g) return null;
  g.fillStyle = background; g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = foreground;
  g.font = 'bold 92px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, canvas.width / 2, canvas.height / 2 + 4, canvas.width - 48);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function contactTexture() {
  const alpha = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const r = Math.hypot((x - 31.5) / 32, (y - 31.5) / 32);
    alpha[(y * 64 + x) * 4 + 3] = Math.round(170 * Math.max(0, 1 - r * r) ** 2);
  }
  const map = new THREE.DataTexture(alpha, 64, 64);
  map.magFilter = THREE.LinearFilter; map.needsUpdate = true;
  return map;
}

/** A friendly low-poly seated figure for the driver and a couple of passengers. */
function seatedStudent(coat: string, cap: string, driver: boolean) {
  const group = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: '#f6d9bd', roughness: .82 });
  const cloth = new THREE.MeshStandardMaterial({ color: coat, roughness: .8 });
  const dark = new THREE.MeshStandardMaterial({ color: '#29424a', roughness: .78 });
  const hat = new THREE.MeshStandardMaterial({ color: cap, roughness: .72 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(.3, 16, 12), skin);
  head.position.set(0, 1.98, 0); head.castShadow = true; group.add(head);
  const brim = new THREE.Mesh(new THREE.SphereGeometry(.31, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), hat);
  brim.position.set(0, 2.1, 0); group.add(brim);
  const peak = new THREE.Mesh(new THREE.BoxGeometry(.52, .045, .3), hat);
  peak.position.set(0, 2.08, .3); group.add(peak);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.036, 8, 6), dark);
    eye.position.set(side * .115, 2.0, .265); group.add(eye);
  }
  const torso = new THREE.Mesh(new RoundedBoxGeometry(.72, .82, .42, 2, .16), cloth);
  torso.position.set(0, 1.45, 0); torso.castShadow = true; group.add(torso);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(.085, .42, 4, 8), cloth);
    arm.position.set(side * .4, 1.5, .26);
    arm.rotation.x = driver ? -1.05 : -.55;
    arm.rotation.z = side * .2;
    group.add(arm);
    const leg = new THREE.Mesh(new RoundedBoxGeometry(.25, .22, .5, 2, .08), dark);
    leg.position.set(side * .21, 1.08, .28); group.add(leg);
  }
  return group;
}

export function createShuttle(reducedMotion = false, ground: (x: number, z: number) => number = () => .09, options: ShuttleOptions = {}) {
  const role: ShuttleRole = options.role ?? 'service';
  const interactive = options.interactive ?? role !== 'static';
  const staticPose = role === 'static' ? (options.pose ?? { x: -257, z: 321.8, heading: -Math.PI / 2 }) : null;
  const group = new THREE.Group();
  group.name = 'campus-shuttle';
  const trafficId = `shuttle-${group.uuid}`;
  const white = new THREE.MeshStandardMaterial({ color: '#f7f7ef', roughness: .58, metalness: .06 });
  const cream = new THREE.MeshStandardMaterial({ color: '#fff2cd', roughness: .7 });
  const jade = new THREE.MeshStandardMaterial({ color: '#087766', roughness: .58 });
  const mint = new THREE.MeshStandardMaterial({ color: '#50d4b9', roughness: .62 });
  const ink = new THREE.MeshStandardMaterial({ color: '#263943', roughness: .72 });
  const glass = new THREE.MeshStandardMaterial({ color: '#9fd4dc', roughness: .16, metalness: .18, transparent: true, opacity: .58 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#c9d8d8', roughness: .3, metalness: .62 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#1d262c', roughness: .92 });
  const lamp = new THREE.MeshStandardMaterial({ color: '#fff4d2', emissive: '#ffd98a', emissiveIntensity: .85, roughness: .35 });
  const tail = new THREE.MeshStandardMaterial({ color: '#d8453f', emissive: '#8d1d18', emissiveIntensity: .6, roughness: .5 });
  const materials = [white, cream, jade, mint, ink, glass, chrome, rubber, lamp, tail];
  const geometries = new Set<THREE.BufferGeometry>();
  const track = <G extends THREE.BufferGeometry>(g: G) => { geometries.add(g); return g; };
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const part = new THREE.Mesh(track(g), m);
    part.position.set(x, y, z);
    part.castShadow = part.receiveShadow = true;
    group.add(part);
    return part;
  };
  const box = (m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, bevel = 0) =>
    mesh(bevel ? new RoundedBoxGeometry(w, h, d, 2, bevel) : new THREE.BoxGeometry(w, h, d), m, x, y, z);

  // Chassis and the jade belt that ties the livery to the campus palette.
  box(ink, 0, .62, 0, 3.42, .28, 10.2, .08);
  box(white, 0, 1.08, 0, 3.5, .72, 10.36, .16);
  for (const side of [-1, 1]) {
    box(jade, side * 1.765, 1.27, 0, .055, .22, 10.2);
    box(mint, side * 1.765, 1.44, 0, .05, .07, 10.2);
    box(chrome, side * 1.77, .83, 0, .06, .1, 9.9);
  }
  box(cream, 0, .98, 0, 3.16, .08, 9.9);
  // Low nose and rear bumper with a gentle rounded profile.
  box(white, 0, 1.16, 4.86, 3.3, .58, .78, .22);
  box(chrome, 0, .79, 5.28, 3.16, .16, .22, .06);
  box(chrome, 0, .79, -5.28, 3.16, .16, .22, .06);
  for (const side of [-1, 1]) {
    box(lamp, side * 1.32, 1.3, 5.23, .46, .3, .12, .06);
    box(tail, side * 1.32, 1.24, -5.23, .42, .22, .12, .05);
  }
  // Windscreen and its frame.
  box(glass, 0, 2.24, 4.36, 3.02, 1.26, .08);
  for (const side of [-1, 1]) box(chrome, side * 1.56, 2.26, 4.36, .1, 1.42, .14);
  box(chrome, 0, 2.94, 4.36, 3.24, .1, .16);
  box(white, 0, 1.68, 4.34, 3.3, .26, .16);
  // Roof canopy, pillars and handrails along both open sides.
  box(white, 0, 3.09, -.05, 3.72, .22, 10.1, .1);
  box(jade, 0, 3.23, -.05, 3.42, .07, 9.86);
  for (const side of [-1, 1]) {
    for (const z of [-4.62, -1.9, .9, 3.66]) {
      box(chrome, side * 1.72, 2.28, z, .12, 1.6, .12);
      box(mint, side * 1.72, 1.63, z, .16, .16, .16);
    }
    for (const y of [1.86, 2.42]) box(chrome, side * 1.72, y, -.4, .09, .09, 9.3);
  }
  // Four rows of two seats with a centre aisle.
  for (const z of [2.5, .7, -1.1, -2.9]) for (const side of [-1, 1]) {
    box(jade, side * 1.02, 1.44, z, 1.18, .18, .82, .07);
    box(mint, side * 1.02, 1.83, z - .36, 1.14, .68, .16, .06);
    box(chrome, side * 1.62, 1.6, z, .08, .42, .72);
    box(chrome, side * .43, 1.6, z, .08, .42, .72);
  }
  // Driver's area: dashboard, wheel and a seated driver.
  box(ink, -.95, 1.62, 3.72, 1.44, .24, .62, .06);
  const wheel = mesh(track(new THREE.TorusGeometry(.31, .045, 8, 20)), ink, -.95, 2.06, 3.42);
  wheel.rotation.x = -.5;
  const hub = mesh(track(new THREE.CylinderGeometry(.07, .07, .1, 10)), chrome, -.95, 2.06, 3.42);
  hub.rotation.x = Math.PI / 2 - .5;
  const driver = seatedStudent('#087766', '#087766', true);
  driver.position.set(-.95, .02, 2.95);
  group.add(driver);
  for (const [x, z, coat, cap] of [[1.02, -1.1, '#e89136', '#d82b38'], [-1.02, -2.9, '#3c7da8', '#29424a']] as const) {
    const rider = seatedStudent(coat, cap, false);
    rider.position.set(x, .02, z);
    group.add(rider);
  }
  // Roof destination board and side branding.
  const boardMap = signTexture('校园摆渡车 · 环校 30 站', '#087766', '#fff7df');
  const boardMat = new THREE.MeshStandardMaterial({ color: boardMap ? '#ffffff' : '#087766', map: boardMap, emissive: '#0a3b34', emissiveIntensity: .42, roughness: .7, toneMapped: false });
  materials.push(boardMat);
  const board = mesh(track(new THREE.PlaneGeometry(3.1, .48)), boardMat, 0, 2.73, 5.09);
  board.name = 'shuttle-destination-board';
  box(jade, 0, 2.73, 5.04, 3.24, .56, .06);
  const sideMap = signTexture('潮卫 · 校园摆渡', '#f7f7ef', '#087766');
  const sideMat = new THREE.MeshStandardMaterial({ color: sideMap ? '#ffffff' : '#f7f7ef', map: sideMap, roughness: .7, toneMapped: false, side: THREE.DoubleSide });
  materials.push(sideMat);
  for (const side of [-1, 1]) {
    const panel = mesh(track(new THREE.PlaneGeometry(2.9, .46)), sideMat, side * 1.79, 2.68, -1.5);
    panel.rotation.y = side * Math.PI / 2;
    panel.name = 'shuttle-side-sign';
  }
  // Sliding boarding door on the plaza-facing (-X) side.
  const door = new THREE.Group();
  door.name = 'shuttle-door';
  const doorPanels: THREE.Mesh[] = [];
  for (const offset of [-.42, .42]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(.07, 1.34, .82), glass);
    panel.position.set(-1.8, 2.16, 1.55 + offset);
    panel.castShadow = true;
    door.add(panel); doorPanels.push(panel);
    geometries.add(panel.geometry);
  }
  group.add(door);
  // Retractable low step that slides out under the open door for boarding.
  const stepPlate = box(chrome, -1.86, .5, 1.55, .4, .07, 1.56, .03);
  stepPlate.name = 'shuttle-step';
  const stepSupport = box(ink, -1.78, .62, 1.55, .1, .22, 1.3);
  stepSupport.name = 'shuttle-step-support';
  // Wheels: rounded rubber tyres with a lighter sidewall, a recessed alloy dish,
  // chrome rim lip, five radial spokes, lug nuts and a jade centre cap. The
  // spokes / nuts make rolling readable, and front axles keep a separate
  // steering pivot so the visible wheels turn before the body follows the bend.
  const WHEEL_RADIUS = .68;
  const wheelSteel = new THREE.MeshStandardMaterial({ color: '#d9e3e2', roughness: .32, metalness: .58 });
  const wheelDish = new THREE.MeshStandardMaterial({ color: '#3a484f', roughness: .62, metalness: .25 });
  const wheelSidewall = new THREE.MeshStandardMaterial({ color: '#2f3c43', roughness: .9, side: THREE.DoubleSide });
  materials.push(wheelSteel, wheelDish, wheelSidewall);
  const tyreGeometry = track(new THREE.LatheGeometry([
    new THREE.Vector2(.44, -.17), new THREE.Vector2(.6, -.18), new THREE.Vector2(.67, -.15),
    new THREE.Vector2(WHEEL_RADIUS, -.09), new THREE.Vector2(WHEEL_RADIUS, .09),
    new THREE.Vector2(.67, .15), new THREE.Vector2(.6, .18), new THREE.Vector2(.44, .17),
  ], 24));
  const sidewallGeometry = track(new THREE.RingGeometry(.41, .64, 28));
  const rimLipGeometry = track(new THREE.TorusGeometry(.405, .042, 9, 28));
  const dishGeometry = track(new THREE.CylinderGeometry(.4, .4, .33, 24));
  const spokeGeometry = track(new THREE.BoxGeometry(.03, .275, .082));
  spokeGeometry.translate(0, .24, 0);
  const nutGeometry = track(new THREE.CylinderGeometry(.033, .033, .034, 6));
  nutGeometry.rotateZ(Math.PI / 2);
  const hubGeometry = track(new THREE.CylinderGeometry(.105, .105, .4, 16));
  const hubBadgeGeometry = track(new THREE.CylinderGeometry(.052, .052, .414, 12));
  const wheels: THREE.Object3D[] = [];
  const steeringPivots: THREE.Object3D[] = [];
  for (const x of [-1.72, 1.72]) for (const z of [-3.42, 3.42]) {
    const wheelId = `${z > 0 ? 'front' : 'rear'}-${x < 0 ? 'left' : 'right'}`;
    const steerPivot = new THREE.Group();
    steerPivot.name = `shuttle-steer-${wheelId}`;
    steerPivot.position.set(x, .76, z);
    const wheelSpin = new THREE.Group();
    wheelSpin.name = `shuttle-wheel-spin-${wheelId}`;
    steerPivot.add(wheelSpin);
    const part = (geometry: THREE.BufferGeometry, material: THREE.Material, name: string, px = 0) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      mesh.position.x = px;
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      wheelSpin.add(mesh);
      return mesh;
    };
    part(tyreGeometry, rubber, 'shuttle-wheel-tyre').rotation.z = Math.PI / 2;
    part(dishGeometry, wheelDish, 'shuttle-wheel-dish').rotation.z = Math.PI / 2;
    const hub = part(hubGeometry, chrome, 'shuttle-wheel-hub');
    hub.rotation.z = Math.PI / 2;
    const badge = part(hubBadgeGeometry, jade, 'shuttle-wheel-hub-badge');
    badge.rotation.z = Math.PI / 2;
    for (const face of [-1, 1]) {
      const side = part(sidewallGeometry, wheelSidewall, 'shuttle-wheel-sidewall', face * .181);
      side.rotation.y = face * Math.PI / 2;
      part(rimLipGeometry, chrome, 'shuttle-wheel-rim-lip', face * .185).rotation.y = Math.PI / 2;
      for (let i = 0; i < 5; i++) {
        const angle = i * Math.PI * 2 / 5 + (face > 0 ? 0 : Math.PI / 5);
        const spoke = part(spokeGeometry, wheelSteel, 'shuttle-wheel-spoke', face * .19);
        spoke.rotation.x = angle;
        const nut = part(nutGeometry, chrome, 'shuttle-wheel-nut', face * .2);
        nut.position.y = Math.cos(angle + Math.PI / 5) * .21;
        nut.position.z = Math.sin(angle + Math.PI / 5) * .21;
      }
    }
    group.add(steerPivot);
    wheels.push(wheelSpin);
    if (z > 0) steeringPivots.push(steerPivot);
    box(ink, x * 1.02, 1.14, z, .12, .92, 1.68, .06);
  }
  // Soft contact shadow and a warm headlight pool for the night palette.
  const shadowMap = contactTexture();
  const shadow = new THREE.Mesh(track(new THREE.PlaneGeometry(5.2, 12.4)),
    new THREE.MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = .012;
  shadow.raycast = () => {};
  group.add(shadow);
  const headlight = new THREE.PointLight('#ffe6ac', 0, 18, 1.6);
  headlight.position.set(0, 1.5, 6.2);
  group.add(headlight);

  // Equal-arc-length samples make the stop distances and the heading tangent
  // trivial to evaluate at any point along the loop. The loop is over 7 km in
  // scene units, so it is sampled finely (about 2.5 units) to keep the tight
  // bay turn and the dormitory teardrops faithful.
  const curve = new THREE.CatmullRomCurve3(route.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal', .5);
  curve.arcLengthDivisions = 4000;
  const points = curve.getSpacedPoints(2800);
  const cumulative = [0];
  for (let i = 1; i < points.length; i++) cumulative.push(cumulative[i - 1] + points[i].distanceTo(points[i - 1]));
  const total = cumulative[cumulative.length - 1];
  const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
  // Smooth per-sample tangents (arc units per scene unit). Between samples the
  // tangent is interpolated cubically, so the heading turns continuously instead
  // of staying frozen for a whole ~2.5-unit sample and then snapping.
  const tangentAt = points.map((_, i) => {
    if (i === 0) {
      // Use the authored first leg so the parked pose and the departure tangent
      // agree exactly, instead of the chord to the first spaced sample (which
      // already leans into the bay's exit bend).
      const [a, b] = [route[0], route[1]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return { x: (b[0] - a[0]) / len, z: (b[1] - a[1]) / len };
    }
    if (i === points.length - 1) {
      const [a, b] = [route[route.length - 2], route[route.length - 1]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return { x: (b[0] - a[0]) / len, z: (b[1] - a[1]) / len };
    }
    const span = cumulative[i + 1] - cumulative[i - 1] || 1;
    return { x: (points[i + 1].x - points[i - 1].x) / span, z: (points[i + 1].z - points[i - 1].z) / span };
  });
  const pointHeadings = tangentAt.map(t => Math.atan2(t.x, t.z));
  // Signed curvature (rad/m) is smoothed over several samples so dense bay
  // control points do not make the steering and body roll jitter frame to frame.
  let curvature = pointHeadings.map((_, i) => {
    if (i === 0 || i === points.length - 1) return 0;
    const span = cumulative[i + 1] - cumulative[i - 1] || 1;
    return wrapAngle(pointHeadings[i + 1] - pointHeadings[i - 1]) / span;
  });
  for (let pass = 0; pass < 3; pass++) {
    const smoothed = curvature.slice();
    for (let i = 3; i < curvature.length - 3; i++) {
      smoothed[i] = (curvature[i - 2] + 2 * curvature[i - 1] + 3 * curvature[i]
        + 2 * curvature[i + 1] + curvature[i + 2]) / 9;
    }
    curvature = smoothed;
  }
  /** Nearest sample to a stop, searched between the bays so the shared gate
   *  stand at either end of the loop cannot steal an intermediate call. */
  const nearestIndex = ([x, z]: [number, number]) => {
    let best = 1, d = Infinity;
    for (let i = 1; i < points.length - 1; i++) {
      const dd = (points[i].x - x) ** 2 + (points[i].z - z) ** 2;
      if (dd < d) { d = dd; best = i; }
    }
    return best;
  };
  const routeStops = stops.map((stop, index) => ({
    ...stop,
    index: index === 0 ? 0 : index === stops.length - 1 ? points.length - 1 : nearestIndex(stop.at),
  }));
  const stopDistances = routeStops.map(stop => cumulative[stop.index]);
  const lastStop = routeStops.length - 1;
  const stationCount = shuttleStationCount;
  const parkMessage = `校门口的校园摆渡车 · 环校 ${stationCount} 站 · 每个地点都停靠 · 走近车门按 E 乘车`;

  // Dispatch tuning: a called shuttle drives promptly to the caller's stop and waits there.
  const CALL_WAIT = 60;
  // Campus shuttle speed and smooth longitudinal/lateral acceleration limits.
  const CRUISE_SPEED = 13.2;
  const CALL_DRIVE_SPEED = 19.5;
  const ACCEL_RESPONSE = 2.8;
  const BRAKING = 3;
  const CORNER_LATERAL_GRIP = 3;
  const MIN_CORNER_SPEED = 5.8;
  const WHEELBASE = 6.84;
  // Body yaw follows the path tangent with a short lag and a capped sweep rate
  // so tight corners never whip the bus (or the passenger camera) round in a snap.
  const HEADING_RESPONSE = 16;
  const MAX_YAW_RATE = 2.4;
  const DOOR_CLOSED_FOR_DEPARTURE = .12;
  // Seconds a rider spends walking out of the door before the bus is ready to move on.
  const ALIGHT = 1;
  const cruise = role === 'cruise';

  let distance = 0, speed = 0, phase: ShuttlePhase = 'parked', phaseTime = 0;
  let aboard = false, stopRequested = false, dropAt: string | undefined, pendingDrop: string | undefined;
  let nextStopIndex = 1, doorAmount = 1, heading = shuttlePark.heading, floorY = ground(shuttlePark.x, shuttlePark.z);
  let callTarget: number | null = null, callLap = false, waiting = false, waitingTime = 0;
  let steerAngle = 0, bodyRoll = 0, bodyPitch = 0, longitudinalAcceleration = 0, brakeGlow = 0;
  let message = parkMessage;
  let disposed = false;
  const status = (): ShuttleStatus => {
    const calling = callTarget !== null;
    let eta: number | undefined;
    if (calling) {
      if (waiting) eta = Math.ceil(Math.max(0, CALL_WAIT - waitingTime));
      else {
        const goal = callStopIndex();
        const target = stopDistances[goal] + (callLap ? total : 0);
        // A called shuttle still calls at every station on the way, so the ETA
        // includes the dwell time of the stops it has not reached yet.
        let dwell = 0;
        for (let i = 1; i <= lastStop; i++) {
          const at = stopDistances[i] + (callLap && i <= goal ? total : 0);
          if (at > distance + .5 && at < target - .01) dwell += routeStops[i].dwell ?? 1.2;
        }
        eta = Math.max(1, Math.ceil((target - distance) / CALL_DRIVE_SPEED + dwell));
      }
    }
    return {
      aboard, phase, near: false, nextStop: routeStops[nextStopIndex]?.name ?? '牌楼校门',
      speedKmh: Math.round(Math.abs(speed) * 2.4), doorOpen: doorAmount > .5,
      dropAt, message, called: calling, waiting: calling && waiting, eta,
    };
  };
  const view = (): ShuttleView => ({ x: group.position.x, z: group.position.z, floor: group.position.y, heading });
  /** Stop index of the caller's stop; the gate (0) is served at the end of a lap (lastStop). */
  const callStopIndex = () => callTarget === null ? -1 : callTarget === 0 ? lastStop : callTarget;
  /** Move the timetable pointer to the stop after `index`, wrapping the gate terminus back to the library. */
  function advanceStop(step: number) {
    if (nextStopIndex >= lastStop) { distance = 0; nextStopIndex = 1; place(0, step); }
    else nextStopIndex += 1;
  }

  function segmentAt(at: number) {
    const d = THREE.MathUtils.clamp(at, 0, total);
    let lo = 0, hi = cumulative.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cumulative[mid] < d) lo = mid; else hi = mid; }
    const i = hi;
    const span = cumulative[i] - cumulative[i - 1] || 1;
    const t = (d - cumulative[i - 1]) / span;
    return { d, i, t };
  }
  function sample(at: number) {
    const { i, t } = segmentAt(at);
    const p0 = points[i - 1], p1 = points[i];
    const m0 = tangentAt[i - 1], m1 = tangentAt[i];
    const h = cumulative[i] - cumulative[i - 1] || 1;
    // Cubic Hermite along the sample span: both the body position and its
    // tangent (hence the heading) stay C1-continuous between samples and across
    // the loop seam, removing the per-sample heading snaps of linear sampling.
    const t2 = t * t, t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
    const x = h00 * p0.x + h10 * h * m0.x + h01 * p1.x + h11 * h * m1.x;
    const z = h00 * p0.z + h10 * h * m0.z + h01 * p1.z + h11 * h * m1.z;
    const d00 = 6 * t2 - 6 * t, d10 = 3 * t2 - 4 * t + 1;
    const d01 = -6 * t2 + 6 * t, d11 = 3 * t2 - 2 * t;
    const dx = (d00 * p0.x + d01 * p1.x) / h + d10 * m0.x + d11 * m1.x;
    const dz = (d00 * p0.z + d01 * p1.z) / h + d10 * m0.z + d11 * m1.z;
    return { x, z, heading: Math.atan2(dx, dz) };
  }
  function curvatureAt(at: number) {
    const { i, t } = segmentAt(at);
    return THREE.MathUtils.lerp(curvature[i - 1] ?? 0, curvature[i] ?? 0, t);
  }
  /** Largest bend the bus needs to prepare for before the next braking point. */
  function upcomingCurvature(at: number, currentSpeed: number) {
    const brakingReach = THREE.MathUtils.clamp(
      currentSpeed * currentSpeed / (2 * BRAKING) + currentSpeed * 1.1, 8, 32,
    );
    const end = Math.min(total, at + brakingReach);
    let peak = Math.abs(curvatureAt(at + 3));
    for (let d = at + 6; d <= end; d += 3) peak = Math.max(peak, Math.abs(curvatureAt(d)));
    return peak;
  }
  /** `step` > 0 glides the body over kerbs, bridge ramps and steps in the
   *  paving height instead of popping; 0 snaps (start, reset, parking). */
  function place(at: number, step = 0) {
    const p = sample(at);
    const y = ground(p.x, p.z);
    floorY = step > 0 ? floorY + (y - floorY) * (1 - Math.exp(-5 * step)) : y;
    group.position.set(p.x, floorY, p.z);
    if (step > 0) {
      const delta = wrapAngle(p.heading - heading);
      const sweep = Math.min(MAX_YAW_RATE * step, Math.abs(delta) * (1 - Math.exp(-HEADING_RESPONSE * step)));
      heading = wrapAngle(heading + Math.sign(delta) * sweep);
    } else {
      heading = p.heading;
    }
    group.rotation.y = heading;
  }
  place(0);
  /** Cruising shuttles join the loop already under way, staggered round it. */
  function startCruise() {
    distance = total * THREE.MathUtils.clamp(options.startAt ?? .4, 0, .98);
    let i = 1;
    while (i < lastStop && stopDistances[i] <= distance + 1) i++;
    nextStopIndex = i;
    phase = 'driving'; phaseTime = 0; speed = 7.5; doorAmount = 0;
    stopRequested = false; callTarget = null; callLap = false; waiting = false; waitingTime = 0;
    message = parkMessage;
    place(distance);
  }
  if (cruise) startCruise();
  if (staticPose) {
    heading = staticPose.heading;
    floorY = ground(staticPose.x, staticPose.z);
    group.position.set(staticPose.x, floorY, staticPose.z);
    group.rotation.y = heading;
    message = `校名石校门停靠的摆渡车 · 环校 ${stationCount} 站 · 随时可呼叫`;
  }

  function beginDriving() { phase = 'driving'; phaseTime = 0; }
  /** Sweep the nose round to the parked heading (the bus pulls into the bay at
   *  a slight angle) so a fresh departure starts exactly where place(0) is. */
  function squareUp(step: number) {
    const delta = Math.atan2(Math.sin(shuttlePark.heading - heading), Math.cos(shuttlePark.heading - heading));
    if (Math.abs(delta) < .001) { heading = shuttlePark.heading; return true; }
    heading += delta * (1 - Math.exp(-4.5 * step));
    group.rotation.y = heading;
    return false;
  }
  function park() {
    distance = 0; speed = 0; phase = 'parked'; phaseTime = 0; nextStopIndex = 1;
    callTarget = null; callLap = false; waiting = false; waitingTime = 0;
    if (pendingDrop) { dropAt = pendingDrop; pendingDrop = undefined; }
    message = parkMessage;
    place(0);
  }
  function arriveAt(index: number) {
    const stop = routeStops[index];
    const last = index === lastStop;
    nextStopIndex = index;
    phase = 'dwelling'; phaseTime = 0;
    if (aboard && (stopRequested || (last && callTarget === null))) {
      phase = 'alighting';
      aboard = false;
      stopRequested = false;
      pendingDrop = stop.place;
      message = last ? `环线终点 ${stop.name} 到了 · 已回到校门口 · 欢迎下次乘坐` : `已到达${stop.name} · 欢迎下次乘坐`;
    } else if (callTarget !== null) {
      const dest = routeStops[callStopIndex()];
      message = `${stop.name} 到了 · 停靠上下客 · 继续前往 ${dest.name}${last ? '（下一圈）' : ''}`;
    } else {
      const next = routeStops[index + 1] ?? routeStops[1];
      message = `${stop.name} 到了 · 按 E 在此下车${last ? '' : ` · 下一站 ${next.name}`}`;
    }
  }
  /** The called shuttle has reached the caller's stop and holds the doors open. */
  function arriveForCall(index: number) {
    callTarget = index; waiting = true; waitingTime = 0;
    // The gate (index 0) is served at the end of the lap (lastStop) so the
    // next departure from the bay correctly wraps to the library.
    nextStopIndex = index === 0 ? lastStop : index;
    phase = 'dwelling'; phaseTime = 0; speed = 0;
    message = `摆渡车已到 ${routeStops[index].name} · 停靠等你上车 · 走近车门按 E`;
  }
  /** Nobody boarded in time: slip back into normal duty. */
  function giveUpWaiting(step = 0) {
    const stop = routeStops[nextStopIndex];
    waiting = false; callTarget = null; callLap = false; waitingTime = 0;
    message = `${stop?.name ?? ''} 无人上车 · 摆渡车${cruise ? '继续巡游' : '返回校门口'}`;
    advanceStop(step);
    beginDriving();
  }
  /** Called off (another shuttle was dispatched): resume the timetable ahead. */
  function abandonCall() {
    if (callTarget === null) return;
    const wasWaiting = waiting;
    callTarget = null; waiting = false; callLap = false; waitingTime = 0;
    if (wasWaiting) {
      message = `摆渡车恢复${cruise ? '巡游' : '运营'}`;
      advanceStop(0);
      beginDriving();
      return;
    }
    let next = -1;
    for (let i = 1; i <= lastStop; i++) if (stopDistances[i] > distance + .5) { next = i; break; }
    if (next < 0) {
      if (cruise) { distance = 0; next = 1; place(0); } else next = lastStop;
    }
    nextStopIndex = next;
    message = `摆渡车恢复${cruise ? '巡游' : '运营'}`;
    if (phase !== 'driving') beginDriving();
  }
  function drive(step: number) {
    const calling = callTarget !== null && !waiting;
    // Even a called shuttle serves the timetable in order: it brakes and dwells
    // at every station before the caller's stop instead of skipping ahead.
    const target = stopDistances[nextStopIndex] ?? total;
    const remaining = target - distance;
    const atCallStop = calling && nextStopIndex === callStopIndex();

    if (remaining <= .012) {
      distance = THREE.MathUtils.clamp(target, 0, total);
      longitudinalAcceleration = -speed / Math.max(step, 1e-4);
      speed = 0;
      // Keep the easing step so the body yaw settles onto the stop tangent
      // instead of snapping the last few degrees in the arrival frame.
      place(distance, step);
      if (atCallStop) arriveForCall(callTarget!); else arriveAt(nextStopIndex);
      return;
    }

    const maxSpeed = calling ? CALL_DRIVE_SPEED : CRUISE_SPEED;
    const cornerK = upcomingCurvature(distance, speed);
    const cornerSpeed = THREE.MathUtils.clamp(
      Math.sqrt(CORNER_LATERAL_GRIP / Math.max(cornerK, 1 / 42)),
      MIN_CORNER_SPEED,
      maxSpeed,
    );
    const stopSpeed = Math.sqrt(2 * BRAKING * Math.max(remaining, 0));
    // Keep the bus held until the doors have nearly closed; otherwise it would
    // begin moving while the panels are still sliding shut.
    const doorReady = doorAmount <= DOOR_CLOSED_FOR_DEPARTURE;
    let wanted = doorReady ? Math.min(maxSpeed, cornerSpeed, stopSpeed) : 0;
    if (doorReady) {
      const yieldSpeed = trafficAvoidanceSpeed({
        id: trafficId,
        kind: 'shuttle',
        x: group.position.x,
        z: group.position.z,
        heading,
        speed,
        length: 11.8,
        width: 2.55,
      }, { bumper: 2.1, timeHeadway: 1.35, brake: 3.1, sideMargin: .22 });
      if (yieldSpeed !== null) wanted = Math.min(wanted, yieldSpeed);
    }
    const previousSpeed = speed;
    if (wanted > speed) {
      speed = THREE.MathUtils.damp(speed, wanted, ACCEL_RESPONSE, step);
    } else {
      speed = Math.max(wanted, speed - BRAKING * step);
    }
    if (!doorReady && speed < .02) speed = 0;

    const previousDistance = distance;
    distance = Math.min(target, distance + speed * step);
    place(distance, step);
    // Wheels roll strictly by the distance actually travelled this step. Held
    // at a bay (speed 0) or parked as a static display unit, nothing increments,
    // so the wheels stay perfectly still until the bus drives again.
    const travelled = distance - previousDistance;
    if (travelled > 1e-6) {
      const roll = -travelled / WHEEL_RADIUS;
      for (const wheel of wheels) wheel.rotation.x += roll;
    }
    longitudinalAcceleration = (speed - previousSpeed) / Math.max(step, 1e-4);

    if (distance >= target - 1e-5) {
      speed = 0;
      longitudinalAcceleration = 0;
      if (atCallStop) arriveForCall(callTarget!); else arriveAt(nextStopIndex);
    }
  }
  function update(dt: number, time: number, night: number) {
    if (disposed) return status();
    dropAt = undefined;
    // The render loop already clamps one frame to 100 ms. Consume that time in
    // stable <=50 ms simulation steps instead of silently discarding half of it.
    const elapsed = Number.isFinite(dt) ? THREE.MathUtils.clamp(dt, 0, .1) : 0;
    const stepCount = Math.max(1, Math.ceil(elapsed / .05));
    const step = elapsed / stepCount;
    headlight.intensity = night * 46;
    for (let index = 0; index < stepCount; index++) {
      phaseTime += step;
      const open = staticPose ? true : phase === 'parked' || phase === 'boarding' || phase === 'dwelling' || phase === 'alighting';
      doorAmount = THREE.MathUtils.damp(doorAmount, open ? 1 : 0, open ? 7 : 10, step);
      doorPanels[0].position.z = 1.13 - doorAmount * .42;
      doorPanels[1].position.z = 1.97 + doorAmount * .42;
      stepPlate.position.x = -1.86 - doorAmount * .3;
      stepSupport.position.x = -1.78 - doorAmount * .3;
      stepPlate.visible = stepSupport.visible = doorAmount > .06;
      if (!staticPose) {
        if (phase === 'parked') {
          if (callTarget !== null && waiting) { waitingTime += step; if (waitingTime > CALL_WAIT) giveUpWaiting(step); }
        } else if (phase === 'boarding') {
          if (phaseTime > .9) {
            message = `发车啦 · 下一站 ${routeStops[nextStopIndex]?.name ?? '图书馆'}`;
            beginDriving();
          }
        } else if (phase === 'alighting') {
          const terminus = !cruise && distance >= total - .01;
          // Hold the full station dwell: the player steps out after ALIGHT,
          // while the queued passengers finish their boarding choreography.
          const hold = routeStops[nextStopIndex]?.dwell ?? 1.2;
          if (phaseTime > ALIGHT && pendingDrop) { dropAt = pendingDrop; pendingDrop = undefined; }
          if (terminus) {
            // At the terminus: swing straight into the bay, then turn the engine off.
            squareUp(step);
            if (phaseTime > Math.max(1.1, hold)) park();
          } else if (phaseTime > Math.max(ALIGHT, hold)) {
            if (nextStopIndex >= lastStop) { distance = 0; nextStopIndex = 1; place(0, step); }
            else nextStopIndex += 1;
            beginDriving();
          }
        } else if (phase === 'dwelling') {
          if (waiting) {
            waitingTime += step;
            if (waitingTime > CALL_WAIT) giveUpWaiting(step);
          } else if (!cruise && callTarget === null && distance >= total - .01) {
            squareUp(step);
            if (phaseTime > (routeStops[nextStopIndex]?.dwell ?? 1.4)) park();
          } else if (phaseTime > (routeStops[nextStopIndex]?.dwell ?? 1.4)) {
            advanceStop(step);
            beginDriving();
          }
        } else if (phase === 'driving') {
          drive(step);
        }
      }
      // Steering, suspension pitch and body roll follow the actual speed and
      // path curvature only while the bus is driving. A stopped / parked /
      // static shuttle holds its wheels and body perfectly still (no idle sway).
      const rolling = !staticPose && phase === 'driving' && Math.abs(speed) > 1e-4;
      const lookAhead = THREE.MathUtils.clamp(3.2 + speed * .38, 3.5, 8.5);
      const steeringCurvature = rolling ? curvatureAt(distance + lookAhead) : 0;
      const steerTarget = reducedMotion
        ? 0
        : THREE.MathUtils.clamp(Math.atan(WHEELBASE * steeringCurvature), -.43, .43);
      steerAngle = THREE.MathUtils.damp(steerAngle, steerTarget, 7.5, step);
      if (!rolling && Math.abs(steerAngle) < 2e-3) steerAngle = 0;
      for (const pivot of steeringPivots) pivot.rotation.y = steerAngle;

      const lateralAcceleration = rolling ? speed * speed * curvatureAt(distance) : 0;
      const rollTarget = reducedMotion ? 0 : THREE.MathUtils.clamp(lateralAcceleration * .0115, -.052, .052);
      const pitchTarget = reducedMotion || !rolling
        ? 0
        : THREE.MathUtils.clamp(-longitudinalAcceleration * .009, -.03, .03);
      bodyRoll = THREE.MathUtils.damp(bodyRoll, rollTarget, 5.2, step);
      bodyPitch = THREE.MathUtils.damp(bodyPitch, pitchTarget, 6.5, step);
      // Settle the last imperceptible tilt to an exact zero once stopped so a
      // parked / static bus has no residual motion in any frame.
      if (!rolling) {
        if (Math.abs(bodyRoll) < 5e-4) bodyRoll = 0;
        if (Math.abs(bodyPitch) < 5e-4) bodyPitch = 0;
      }
      group.rotation.z = bodyRoll;
      group.rotation.x = bodyPitch;

      const brakeOn = !staticPose && (
        phase === 'dwelling' || phase === 'alighting' || phase === 'boarding'
        || (phase === 'driving' && (longitudinalAcceleration < -.35 || speed < .25))
      );
      brakeGlow = THREE.MathUtils.damp(brakeGlow, brakeOn ? 1 : 0, 8, step);
      tail.emissiveIntensity = .55 + brakeGlow * 2.15;
    }

    upsertTrafficAgent({
      id: trafficId,
      kind: 'shuttle',
      x: group.position.x,
      z: group.position.z,
      heading,
      speed,
      length: 11.8,
      width: 2.55,
    });

    // The headlight pool travels with the group, so no extra transform is needed.
    return status();
  }
  const canBoard = () => interactive && !staticPose && !aboard && (phase === 'parked' || (waiting && phase === 'dwelling'));
  /** World-space boarding door: position, outward normal and sill height. */
  function doorInfo() {
    const p = staticPose ? { x: staticPose.x, z: staticPose.z } : sample(distance);
    return {
      x: p.x - 1.8 * Math.cos(heading) + 1.55 * Math.sin(heading),
      z: p.z + 1.8 * Math.sin(heading) + 1.55 * Math.cos(heading),
      nx: -Math.cos(heading), nz: Math.sin(heading), heading, floor: group.position.y,
    };
  }
  /** Distance the shuttle would have to drive along the loop to reach a stop. */
  function travelTo(index: number) {
    const stop = stopDistances[index === lastStop ? 0 : index];
    const cur = distance >= total - 1e-6 ? 0 : distance;
    return (stop - cur + total) % total;
  }
  const unit = {
    group, update, view, status,
    get aboard() { return aboard; },
    get phase() { return phase; },
    get interactive() { return interactive; },
    get isStatic() { return !!staticPose; },
    /** Moving on the loop (as opposed to standing at a bay or being a display piece). */
    get onRoad() { return !staticPose && phase !== 'parked'; },
    get called() { return callTarget !== null; },
    get waiting() { return waiting; },
    get distance() { return distance; },
    /** Timetable stop the shuttle is at (dwelling / alighting / boarding) or heading for. */
    get stopIndex() { return nextStopIndex; },
    get doorAmount() { return doorAmount; },
    canBoard,
    door: doorInfo,
    /** Point used by the proximity check: the door, not the centre of the bus. */
    boardingPoint(): [number, number] {
      const d = doorInfo();
      return [d.x, d.z];
    },
    near(x: number, z: number) {
      if (!canBoard()) return false;
      const d = doorInfo();
      return Math.hypot(x - d.x, z - d.z) <= BOARD_RADIUS;
    },
    /** Dispatch: drive directly to a stop and hold there for the caller. */
    call(index: number) {
      if (!interactive || staticPose || aboard) return false;
      if (index === lastStop) index = 0;
      if (index < 0 || index > lastStop) return false;
      const cur = distance >= total - 1e-6 ? 0 : distance;
      const goal = index === 0 ? lastStop : index;
      callTarget = index; waiting = false; waitingTime = 0;
      callLap = stopDistances[goal] <= cur + .5;
      // Call at the next station ahead, then every station after it in order:
      // a called shuttle never jumps over a stop on its way to the caller.
      let first = 1;
      while (first < lastStop && stopDistances[first] <= cur + .5) first++;
      nextStopIndex = first; stopRequested = false;
      phase = 'driving'; phaseTime = 0; speed = 0;
      message = `摆渡车受召前往 ${routeStops[index].name} · 沿途逐站停靠`;
      return true;
    },
    abandonCall,
    travelTo,
    board() {
      if (!canBoard()) return false;
      if (waiting) {
        callTarget = null; waiting = false; callLap = false; waitingTime = 0;
        advanceStop(0);
      }
      if (nextStopIndex > lastStop) nextStopIndex = 1;
      aboard = true; stopRequested = false; phase = 'boarding'; phaseTime = 0;
      message = `欢迎乘坐校园摆渡车 · 环校 ${stationCount} 站 · 下一站 ${routeStops[nextStopIndex]?.name ?? '图书馆'}`;
      return true;
    },
    requestStop() {
      if (!aboard) return false;
      stopRequested = true;
      // Pressed while standing at a stop, the bell applies to the next one.
      const target = phase === 'dwelling' || phase === 'alighting' ? Math.min(lastStop, nextStopIndex + 1) : nextStopIndex;
      message = `已按下车铃 · 下一站 ${routeStops[target]?.name ?? ''} 下车`;
      return true;
    },
    /** Leaving walk mode: let the empty bus finish its loop and park again. */
    cancel() {
      aboard = false; stopRequested = false; pendingDrop = undefined;
      if (callTarget !== null) abandonCall();
      if (phase === 'boarding') beginDriving();
    },
    reset() {
      aboard = false; stopRequested = false; dropAt = undefined; pendingDrop = undefined;
      callTarget = null; waiting = false; callLap = false; waitingTime = 0;
      heading = shuttlePark.heading;
      park();
      if (cruise) startCruise();
    },
    picked(ray: THREE.Raycaster) { return !!ray.intersectObject(group, true).length; },
    dispose() {
      if (disposed) return;
      disposed = true;
      removeTrafficAgent(trafficId);
      geometries.forEach(g => g.dispose());
      materials.forEach(m => m.dispose());
      shadowMap.dispose();
      headlight.dispose();
      group.clear();
    },
  };
  return unit;
}
export type Shuttle = ReturnType<typeof createShuttle>;

/**
 * Fixed pose of the standby shuttle at the west name-stone gate: parked on
 * the plaza immediately west of the Christmas tree (about 1m clear of the
 * outer light ring), nose pointing north and the open door facing east toward
 * the tree. From the gate arrival / name-stone viewpoints the bus stays left
 * of every sightline to the school-name stone, so the stone is never covered.
 */
export const shuttleWestGate = { x: -319.6, z: 333, heading: Math.PI };

/**
 * The campus fleet: one rideable shuttle at the east monument gate, one fixed
 * shuttle at the west name-stone gate, and two that cruise the loop all day.
 * Calling dispatches whichever free shuttle can reach your nearest stop first.
 */
export function createShuttleFleet(reducedMotion = false, ground: (x: number, z: number) => number = () => .09) {
  const group = new THREE.Group();
  group.name = 'campus-shuttle-fleet';
  const units: Shuttle[] = [
    createShuttle(reducedMotion, ground, { role: 'service' }),
    createShuttle(reducedMotion, ground, { role: 'static', pose: shuttleWestGate }),
    createShuttle(reducedMotion, ground, { role: 'cruise', startAt: .3 }),
    createShuttle(reducedMotion, ground, { role: 'cruise', startAt: .66 }),
  ];
  units.forEach(unit => group.add(unit.group));
  let aboardUnit: Shuttle | null = null, nearUnit: Shuttle | null = null, calledUnit: Shuttle | null = null, lastAboard: Shuttle | null = null;
  let disposed = false;
  /** Stop index closest to a point on the ground (the two gate stands count once). */
  function stopNear(x: number, z: number) {
    let best = 0, d = Infinity;
    for (let i = 0; i < stops.length - 1; i++) {
      const dd = (stops[i].at[0] - x) ** 2 + (stops[i].at[1] - z) ** 2;
      if (dd < d) { d = dd; best = i; }
    }
    return best;
  }
  /** The unit whose door / announcement the player is currently dealing with. */
  function focusUnit(): Shuttle {
    return aboardUnit
      ?? (lastAboard && lastAboard.phase === 'alighting' ? lastAboard : null)
      ?? nearUnit ?? calledUnit ?? units[0];
  }
  function status(): ShuttleStatus {
    const unit = focusUnit();
    const s = unit.status();
    s.near = !!nearUnit && nearUnit === unit && !unit.aboard;
    if (calledUnit && calledUnit !== unit) {
      const call = calledUnit.status();
      s.called = call.called; s.waiting = call.waiting; s.eta = call.eta; s.message = call.message;
    }
    s.fleet = {
      total: units.length,
      cruising: units.filter(u => u.onRoad && !u.waiting).length,
      parked: units.filter(u => !u.onRoad || u.waiting).length,
    };
    return s;
  }
  function update(dt: number, time: number, night: number, walkerX = 0, walkerZ = 0) {
    for (const unit of units) unit.update(dt, time, night);
    if (aboardUnit && !aboardUnit.aboard) { lastAboard = aboardUnit; aboardUnit = null; }
    if (lastAboard && lastAboard.phase !== 'alighting' && lastAboard !== aboardUnit) lastAboard = null;
    if (calledUnit && (!calledUnit.called || calledUnit.aboard)) calledUnit = null;
    nearUnit = null;
    let best = BOARD_RADIUS;
    for (const unit of units) {
      if (unit === aboardUnit || !unit.canBoard()) continue;
      const [dx, dz] = unit.boardingPoint();
      const d = Math.hypot(walkerX - dx, walkerZ - dz);
      if (d <= best) { best = d; nearUnit = unit; }
    }
    return status();
  }
  return {
    group, units, update, status,
    get aboard() { return !!aboardUnit; },
    get phase() { return aboardUnit?.phase ?? null; },
    /** The unit the next board() would put the player on (nearest door, else the called one). */
    nearest(): Shuttle | null { return nearUnit ?? (calledUnit?.canBoard() ? calledUnit : null); },
    view(): ShuttleView { return (aboardUnit ?? nearUnit ?? units[0]).view(); },
    /** Door of the shuttle the player is boarding, riding, leaving or standing beside. */
    door() { return focusUnit().door(); },
    /** Where a called shuttle will stop for the given walker position. */
    call(x: number, z: number) {
      if (aboardUnit) return false;
      const index = stopNear(x, z);
      let pick: Shuttle | null = null, pickTravel = Infinity;
      for (const unit of units) {
        if (!unit.interactive || unit.aboard) continue;
        const travel = unit.travelTo(index);
        if (travel < pickTravel - .01) { pickTravel = travel; pick = unit; }
      }
      if (!pick) return false;
      for (const unit of units) if (unit !== pick && unit.called) unit.abandonCall();
      const ok = pick.call(index);
      if (ok) { calledUnit = pick; if (nearUnit === pick) nearUnit = null; }
      return ok;
    },
    board(target?: Shuttle) {
      const unit = target ?? nearUnit ?? (calledUnit?.canBoard() ? calledUnit : null);
      if (!unit || !unit.canBoard() || !unit.board()) return false;
      lastAboard = unit;
      aboardUnit = unit; nearUnit = null;
      if (calledUnit === unit) calledUnit = null;
      return true;
    },
    requestStop() { return aboardUnit ? aboardUnit.requestStop() : false; },
    cancel() {
      for (const unit of units) unit.cancel();
      aboardUnit = nearUnit = calledUnit = null;
    },
    reset() {
      for (const unit of units) unit.reset();
      aboardUnit = nearUnit = calledUnit = null;
    },
    picked(ray: THREE.Raycaster) { return units.some(unit => unit.picked(ray)); },
    dispose() {
      if (disposed) return;
      disposed = true;
      units.forEach(unit => unit.dispose());
      group.clear();
    },
  };
}
export type ShuttleFleet = ReturnType<typeof createShuttleFleet>;
