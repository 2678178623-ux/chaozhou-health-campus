import { addDiningHall } from './dining';
import { addLibrary } from './library';
import * as THREE from 'three';
import type { CampusBuilding } from './types';
import { environmentPalette, type EnvironmentState } from './environment';
import { addAcademicBuilding } from './academic-buildings';
import { addStadiumDetails } from './stadium-details';
import { addSportsCourts } from './sports-courts';
import { addTrainingCenter, addGym } from './entrance-buildings';
import { addFacadeSign } from './facade-sign';
import { createMonumentGate } from './monument-gate';

type Palette = ReturnType<typeof createMaterials>;
type MaterialName = keyof Palette;
type BoxTransform = { position: THREE.Vector3; scale: THREE.Vector3; rotation: THREE.Euler };

export function createMaterials() {
  const standard = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.78, ...extra });
  return {
    ivory: standard('#eee9d9'), white: standard('#faf7ea'), roof: standard('#a9b1ad'),
    bronze: standard('#756458'), hedge: standard('#7d8e49'),
    roseStone: standard('#d8bcb2'), zincRoof: standard('#8caebd', { roughness: 0.55, metalness: 0.22 }),
    glass: standard('#415d61', { roughness: 0.33, metalness: 0.18 }),
    // 食堂一层通透橱窗：只在 addDiningHall 的底层幕墙上使用，可从室外看到亮灯的室内。
    storefront: standard('#d3ecef', { roughness: 0.12, metalness: 0.06, transparent: true, opacity: 0.2, depthWrite: false }),
    dark: standard('#2b4347'), concrete: standard('#d3d5c9'), paving: standard('#e5e4d7'),
    gold: standard('#c4a56b'), orange: standard('#bc8f67'), stone: standard('#a26a3e'),
    steel: standard('#809694', { metalness: 0.45, roughness: 0.45 }),
    track: standard('#bb5246'), field: standard('#458452'), fieldLight: standard('#69a052'),
    line: standard('#f2eee1'), courtRed: standard('#ad695b'), courtBlue: standard('#629aaf'),
    courtGreen: standard('#5d8979'), blue: standard('#5a8caa'), red: standard('#ae655b'),
    yellow: standard('#c2ad61'), green: standard('#659779'), plant: standard('#617e58'),
    navy: standard('#293b53'), pool: standard('#75bdd0', { roughness: 0.32, metalness: 0.08 }),
  };
}

export interface BuildingKit {
  materials: Palette;
  box: THREE.BoxGeometry;
  cylinder: THREE.CylinderGeometry;
  onEnvironmentChange: (update: (lampStrength: number) => void) => void;
  setEnvironment: (state: EnvironmentState) => void;
}

export function createBuildingKit(): BuildingKit {
  const environmentUpdates: Array<(lampStrength: number) => void> = [];
  let lampStrength = 0;
  return {
    materials: createMaterials(), box: new THREE.BoxGeometry(1, 1, 1), cylinder: new THREE.CylinderGeometry(1, 1, 1, 10),
    onEnvironmentChange(update) { environmentUpdates.push(update); update(lampStrength); },
    setEnvironment(state) {
      lampStrength = environmentPalette(state).lampStrength;
      environmentUpdates.forEach(update => update(lampStrength));
    },
  };
}

/** Box facades and railings use one draw per material, including all their repeated bays. */
export class Boxes {
  private transforms = new Map<MaterialName, BoxTransform[]>();
  constructor(private group: THREE.Group, private kit: BuildingKit) {}
  box(material: MaterialName, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, rz = 0) {
    if (w <= 0 || h <= 0 || d <= 0) return;
    const list = this.transforms.get(material) ?? [];
    list.push({ position: new THREE.Vector3(x, y, z), scale: new THREE.Vector3(w, h, d), rotation: new THREE.Euler(0, ry, rz) });
    this.transforms.set(material, list);
  }
  finish() {
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    for (const [material, transforms] of this.transforms) {
      const mesh = new THREE.InstancedMesh(this.kit.box, this.kit.materials[material], transforms.length);
      mesh.name = `${material}-architectural-details`;
      transforms.forEach((transform, index) => {
        quaternion.setFromEuler(transform.rotation);
        matrix.compose(transform.position, quaternion, transform.scale);
        mesh.setMatrixAt(index, matrix);
      });
      mesh.castShadow = material !== 'line' && material !== 'storefront';
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }
  }
}

export function mesh(parent: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, name: string, y = 0) {
  const object = new THREE.Mesh(geometry, material);
  object.name = name;
  object.position.y = y;
  object.castShadow = true;
  object.receiveShadow = true;
  parent.add(object);
  return object;
}

function flatPolygon(points: THREE.Vector2[], holes: THREE.Vector2[][] = []) {
  const shape = new THREE.Shape(points);
  holes.forEach((points) => shape.holes.push(new THREE.Path(points)));
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

function rectangularWing(b: Boxes, x: number, z: number, w: number, d: number, floors: number, options: { endColor?: MaterialName; rooftop?: boolean; corridor?: boolean } = {}) {
  const base = 1.2;
  const floorHeight = 4.65;
  const h = floors * floorHeight;
  b.box('ivory', x, base + h / 2, z, w, h, d);
  for (let floor = 0; floor < floors; floor++) {
    const y = base + floor * floorHeight;
    b.box('white', x, y + 0.25, z, w + 0.7, 0.5, d + 0.7);
    // Opaque end panels start 2.55 in from each end: stop glazing before them.
    const glassWidth = Math.max(w - (options.endColor ? 5.4 : 4.6), 4);
    b.box('glass', x, y + 2.52, z + d / 2 + 0.08, glassWidth, 2.2, 0.18);
    b.box('glass', x, y + 2.52, z - d / 2 - 0.08, glassWidth, 2.2, 0.18);
    for (let j = -w / 2 + 5; j < w / 2 - 3; j += 5.7) {
      b.box('ivory', x + j, y + 2.5, z + d / 2 + 0.19, 0.32, 2.45, 0.28);
      b.box('ivory', x + j, y + 2.5, z - d / 2 - 0.19, 0.32, 2.45, 0.28);
    }
    if (d > 19) {
      for (const side of [-1, 1]) {
        const glassX = x + side * (w / 2 + 0.08);
        if (options.endColor) {
          // The central opaque pier occupies d * .33; reveal windows beside it.
          // Removing covered glass avoids the former .015 surface separation.
          const windowEnd = (d - 6) / 2, pierEnd = d * 0.165 + 0.15;
          const windowLength = windowEnd - pierEnd;
          for (const end of [-1, 1])
            b.box('glass', glassX, y + 2.55, z + end * (pierEnd + windowEnd) / 2, 0.17, 2.05, windowLength);
        } else b.box('glass', glassX, y + 2.55, z, 0.17, 2.05, d - 6);
        for (let j = -d / 2 + 5; j < d / 2 - 3; j += 5.5)
          b.box('ivory', x + side * (w / 2 + 0.2), y + 2.55, z + j, 0.27, 2.4, 0.35);
      }
    }
  }
  const roofY = base + h;
  b.box('roof', x, roofY + 0.14, z, w - 0.9, 0.3, d - 0.9);
  b.box('white', x, roofY + 0.75, z - d / 2, w + 0.8, 1.5, 0.65);
  b.box('white', x, roofY + 0.75, z + d / 2, w + 0.8, 1.5, 0.65);
  b.box('white', x - w / 2, roofY + 0.75, z, 0.65, 1.5, d);
  b.box('white', x + w / 2, roofY + 0.75, z, 0.65, 1.5, d);
  if (options.endColor) {
    for (const side of [-1, 1]) {
      b.box(options.endColor, x + side * (w / 2 - 1.3), base + h / 2, z, 2.5, h - 0.6, d + 0.35);
      b.box('ivory', x + side * (w / 2 + 0.03), base + h * 0.57, z, 0.3, h * 0.83, d * 0.33);
      for (let f = 0; f < floors; f++) b.box('dark', x + side * (w / 2 + 0.21), base + f * floorHeight + 2.5, z, 0.2, 1.4, 2.2);
    }
  }
  if (options.rooftop !== false) {
    b.box('ivory', x + w * 0.25, roofY + 2.1, z, Math.min(w * 0.17, 10), 4.2, Math.min(d * 0.6, 9));
    b.box('white', x + w * 0.25, roofY + 4.35, z, Math.min(w * 0.17, 10) + 0.8, 0.4, Math.min(d * 0.6, 9) + 0.8);
    for (let i = 0; i < Math.max(2, Math.floor(w / 20)); i++) {
      b.box('steel', x - w * 0.3 + i * 10, roofY + 0.8, z, 5, 1.25, 3.6);
      for (let l = 0; l < 4; l++) b.box('dark', x - w * 0.3 + i * 10, roofY + 1.45, z - 1.1 + l * 0.7, 4.4, 0.1, 0.15);
    }
  }
}

function ovalPoints(radius: number, straight: number) {
  const points: THREE.Vector2[] = [];
  for (let i = 0; i <= 128; i++) {
    const angle = i * Math.PI * 2 / 128;
    const sin = Math.sin(angle);
    const z = sin * radius + Math.sign(Math.abs(sin) < 1e-10 ? 0 : sin) * straight / 2;
    points.push(new THREE.Vector2(Math.cos(angle) * radius, -z));
  }
  return points;
}

function ovalBand(group: THREE.Group, kit: BuildingKit, radius: number, straight: number, width: number, y: number, material: MaterialName, name: string) {
  return mesh(group, flatPolygon(ovalPoints(radius, straight), [ovalPoints(radius - width, straight).reverse()]), kit.materials[material], name, y);
}

export function line(b: Boxes, x: number, z: number, w: number, d: number, y = 0.18, material: MaterialName = 'line') {
  b.box(material, x, y, z, w, 0.045, d);
}

function stadium(group: THREE.Group, b: Boxes, building: CampusBuilding, kit: BuildingKit) {
  const { width: w, depth: d } = building;
  const radius = w * 0.405;
  const straight = d - radius * 2 - 5;
  mesh(group, flatPolygon(ovalPoints(radius + 2, straight)), kit.materials.paving, 'stadium-outer-walk', 0.05);
  mesh(group, flatPolygon(ovalPoints(radius, straight)), kit.materials.track, 'six-lane-oval-running-track', 0.1);
  const innerRadius = radius - 11;
  mesh(group, flatPolygon(ovalPoints(innerRadius, straight)), kit.materials.field, 'track-infield', 0.13);
  for (let lane = 0; lane <= 6; lane++) ovalBand(group, kit, radius - lane * 1.8, straight, 0.16, 0.16, 'line', 'running-lane-line');
  const fieldW = innerRadius * 1.65;
  const fieldD = Math.min(d * 0.59, straight + innerRadius * 0.85);
  for (let stripe = 0; stripe < 12; stripe++) b.box(stripe % 2 ? 'field' : 'fieldLight', 0, 0.16, -fieldD / 2 + (stripe + 0.5) * fieldD / 12, fieldW, 0.05, fieldD / 12);
  for (const side of [-1, 1]) {
    line(b, side * fieldW / 2, 0, 0.19, fieldD);
    line(b, 0, side * fieldD / 2, fieldW, 0.19);
    const penaltyD = fieldD * 0.18;
    const goalD = fieldD * 0.066;
    line(b, 0, side * (fieldD / 2 - penaltyD), fieldW * 0.62, 0.19);
    for (const edge of [-1, 1]) line(b, edge * fieldW * 0.31, side * (fieldD / 2 - penaltyD / 2), 0.19, penaltyD);
    line(b, 0, side * (fieldD / 2 - goalD), fieldW * 0.29, 0.19);
    for (const edge of [-1, 1]) line(b, edge * fieldW * 0.145, side * (fieldD / 2 - goalD / 2), 0.19, goalD);
    for (const edge of [-1, 1]) b.box('line', edge * 4, 1.7, side * (fieldD / 2 + 0.4), 0.16, 3, 0.16);
    b.box('line', 0, 3.2, side * (fieldD / 2 + 0.4), 8.2, 0.16, 0.16);
    b.box('line', 0, 0.6, side * (fieldD / 2 + 3), 8.1, 0.12, 0.12);
    for (let wire = -4; wire <= 4; wire += 0.65) b.box('line', wire, 1.65, side * (fieldD / 2 + 3), 0.025, 2.4, 0.025);
  }
  line(b, 0, 0, fieldW, 0.2);
  const circle = new THREE.RingGeometry(8.8, 9, 64); circle.rotateX(-Math.PI / 2);
  mesh(group, circle, kit.materials.line, 'football-centre-circle', 0.22);
  // The reference has a long, lightweight steel canopy over coloured terraces.
  const standX = -w * 0.46;
  const standL = d * 0.57;
  for (let row = 0; row < 7; row++) {
    const x = standX - row * 1.3;
    b.box('concrete', x, 0.5 + row * 0.65, 0, 1.5, 1.0 + row * 1.3, standL);
    const colours: MaterialName[] = ['navy', 'green', 'yellow', 'red', 'blue'];
    for (let section = 0; section < 5; section++) {
      for (let seat = 0; seat < 15; seat++) {
        const z = -standL / 2 + (section + (seat + 0.5) / 15) * standL / 5;
        b.box(colours[section], x, 1.25 + row * 1.3, z, 1.0, 0.38, 1.14);
        b.box(colours[section], x - 0.35, 1.7 + row * 1.3, z, 0.18, 0.65, 1.1);
      }
    }
  }
  b.box('roof', standX - 3.5, 14.5, 0, 17, 0.55, standL + 6, 0, -0.065);
  for (let i = -standL / 2 + 3; i <= standL / 2; i += 13) {
    b.box('steel', standX - 8, 7, i, 0.5, 14, 0.5);
    b.box('steel', standX - 2, 13.8, i, 16, 0.3, 0.3, 0, 0.08);
    b.box('steel', standX - 4, 12, i, 11, 0.22, 0.22, 0, 0.35);
  }
  // Supplementary aerial 09 reveals the long open-air pool beyond the grandstand.
  // Its footprint remains separate from the track, stand and west perimeter road.
  const poolX = -w * 0.8;
  const poolW = w * 0.1385, poolL = standL * 0.78;
  b.box('paving', poolX, 0.12, 0, poolW + 4, 0.24, poolL + 4);
  const poolGeometry = new THREE.PlaneGeometry(poolW, poolL);
  poolGeometry.rotateX(-Math.PI / 2);
  const pool = mesh(group, poolGeometry, kit.materials.pool, 'outdoor-swimming-pool', 0.255);
  pool.position.x = poolX;
  pool.castShadow = false;
  for (let lane = 0; lane < 6; lane++) {
    const laneX = poolX - poolW / 2 + (lane + 0.5) * poolW / 6;
    line(b, laneX, 0, 0.12, poolL * 0.9, 0.28, 'navy');
    for (const side of [-1, 1]) line(b, laneX, side * poolL * 0.45, poolW / 9, 0.13, 0.28, 'navy');
  }
  addStadiumDetails(group, kit, { width: w, depth: d, radius, straight, fieldW, fieldD });
}

function gate(group: THREE.Group, b: Boxes, building: CampusBuilding, kit: BuildingKit) {
  const w = building.width, d = building.depth;
  b.box('paving', 0, 0, 0, w + 4, 0.3, d + 4);
  const profile = new THREE.Shape();
  profile.moveTo(-14,0);
  profile.lineTo(-13.9,2.9);
  profile.bezierCurveTo(-13.4,7.3,10.1,7.65,13.8,3.12);
  profile.lineTo(14,0);
  profile.closePath();
  const rock = new THREE.ExtrudeGeometry(profile, { depth: 2.1, bevelSize: .22, bevelThickness: .18, bevelSegments: 3 });
  const stone = mesh(group, rock, kit.materials.stone, 'school-name-stone', 1.12);
  stone.position.set(-2, 1.12, 1);
  addFacadeSign(group, '广东潮州卫生健康职业学院', [-2, 4.23, 3.35], 24.6, 2.38, 0, '#751c11');
  b.box('concrete', -2, .62, 3.46, 30, 1.12, 7.9);
  b.box('hedge', -2, 1.67, 5.51, 28.5, 1.17, 2.82);
  b.box('plant', -2, 1.29, 7.06, 29.2, .51, .6);
  const gateW = 26;
  for (let p = 0; p <= 14; p++) {
    const x = -42 + p * gateW / 14;
    b.box('steel', x, 1.7, 0, 0.12, 3.1, 0.15);
    if (p < 14) {
      b.box('steel', x + gateW / 28, 1.6, 0, gateW / 14 * 1.5, 0.1, 0.1, 0, 0.73);
      b.box('steel', x + gateW / 28, 1.6, 0.1, gateW / 14 * 1.5, 0.1, 0.1, 0, -0.73);
    }
  }
  for (const y of [0.4, 3.2]) b.box('steel', -29, y, 0, gateW, 0.15, 0.15);
  const boothX = 30;
  for (const x of [13.6, 23.55]) {
    b.box('gold', x, 1.16, 2, .7, 2.2, .72);
    b.box('white', x, 4.13, 2, .18, 5.86, .18);
    for (let i = 0; i < 5; i++) b.box('red', x, 2.8 + i * .9, 2, .2, .36, .21);
  }
  b.box('ivory', boothX, 2.8, d * 0.06, 8, 5.5, 7);
  b.box('glass', boothX, 3.6, d * 0.06 + 3.55, 6.6, 2.1, 0.1);
  b.box('glass', boothX - 4.05, 3.6, d * 0.06, 0.1, 2.1, 5.7);
  b.box('dark', boothX, 5.9, d * 0.06, 10.5, 0.6, 9.5);
  for (const side of [-1, 1]) {
    b.box('steel', side * w * 0.47, 4.5, -d / 2, 0.24, 9, 0.24);
    b.box('gold', side * w * 0.47, 9, -d / 2, 1.4, 0.4, 1.4);
  }
}

export function createBuilding(building: CampusBuilding, kit: BuildingKit) {
  const group = new THREE.Group();
  group.name = building.name;
  group.userData.buildingId = building.id;
  group.position.fromArray(building.position);
  group.rotation.y = building.rotation ?? 0;
  const boxes = new Boxes(group, kit);
  switch (building.kind) {
    case 'library': addLibrary(group, boxes, building, kit); break;
    case 'courtyard': addAcademicBuilding(group, boxes, building, kit); break;
    case 'slab':
      if (building.id === 'training-center') addTrainingCenter(group, boxes, building, kit);
      else {
        boxes.box('paving', 0, 0.1, 0, building.width + 3, 0.2, building.depth + 4);
        rectangularWing(boxes, 0, 0, building.width, building.depth, building.floors, { endColor: 'orange' });
      }
      break;
    case 'hall': addGym(group, boxes, building, kit); break;
    case 'canteen': addDiningHall(group, boxes, building, kit); break;
    case 'stadium': stadium(group, boxes, building, kit); break;
    case 'courts': addSportsCourts(group, boxes, building, kit); break;
    case 'gate':
      if (building.id === 'main-gate') createMonumentGate(group, building, kit);
      else gate(group, boxes, building, kit);
      break;
  }
  boxes.finish();
  return group;
}
