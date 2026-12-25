import { addWoodland } from './woodland';
import { createGrove } from './trees';
import { addHillLandmark, hillLandmarkSite } from './hill-landmark';
import * as THREE from 'three';
import type { CampusBuilding } from './types';
import { environmentPalette, type EnvironmentState } from './environment';
import { createSiteGround, gateJunctionX, highwayXAt } from './site-ground';
import { createLibraryFlagPlatform } from './library-forecourt';

type XZ = [number, number];
type Road = { points: XZ[]; width: number; path?: boolean };
type LitPath = { id: string; kind: 'campus' | 'hill' | 'highway' | 'entrance'; points: THREE.Vector3[]; width: number };
type RoadLamp = { position: [number, number, number]; routeIds: string[]; height: number; poolPosition: [number, number, number] };
const outline: XZ[] = [
  [-425, -467], [-194, -483], [159, -482], [323, -461], [340, -329],
  [336, -149], [349, 28], [329, 272], [254, 360], [76, 379],
  [-112, 359], [-288, 373], [-465, 323], [-477, 113], [-477, -118],
];

const mat = (color: THREE.ColorRepresentation, roughness = 0.88) => new THREE.MeshStandardMaterial({ color, roughness });

function insidePolygon(x: number, z: number) {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i], b = outline[j];
    if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

function distanceToSegment(x: number, z: number, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = THREE.MathUtils.clamp(((x - a[0]) * dx + (z - a[1]) * dz) / Math.max(dx * dx + dz * dz, 0.001), 0, 1);
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}

function distanceToLine(x: number, z: number, points: XZ[]) {
  let distance = Infinity;
  for (let i = 1; i < points.length; i++) distance = Math.min(distance, distanceToSegment(x, z, points[i - 1], points[i]));
  return distance;
}

const hillTerraces = [
  { name: 'west', x: -165, z: 87, width: 25, depth: 14, rotation: 0 },
  { name: 'ridge', x: -125, z: 96, width: 16, depth: 22, rotation: -0.55 },
];
const hillColumns = 96, hillRows = 100;

function naturalHillHeight(x: number, z: number) {
  const r2 = ((x + 130) / 108) ** 2 + ((z - 100) / 112) ** 2;
  const toe = 1 - THREE.MathUtils.smoothstep(z, 180, 201);
  return r2 < 1 ? 28 * (1 - r2) ** 1.7 * toe : 0;
}

function terraceCoordinates(x: number, z: number, terrace: typeof hillTerraces[number]): XZ {
  const dx = x - terrace.x, dz = z - terrace.z;
  const c = Math.cos(terrace.rotation), s = Math.sin(terrace.rotation);
  return [dx * c - dz * s, dx * s + dz * c];
}

function terrainHeight(x: number, z: number) {
  let height = naturalHillHeight(x, z);
  // The aerial shows two level rectangular landings, with the grass meeting
  // their edges. Grade the hill beneath them rather than suspending flat slabs.
  for (const terrace of hillTerraces) {
    const [localX, localZ] = terraceCoordinates(x, z, terrace);
    const outside = Math.max(Math.abs(localX) - terrace.width / 2 - 2, Math.abs(localZ) - terrace.depth / 2 - 2, 0);
    const blend = 1 - THREE.MathUtils.smoothstep(outside, 0, 8);
    height = THREE.MathUtils.lerp(height, naturalHillHeight(terrace.x, terrace.z), blend);
  }
  return height;
}

function hillSurfaceHeight(x: number, z: number) {
  // Sample the actual heightfield triangles, including the graded terrace
  // transitions. Analytic heights alone can put paving below a coarse triangle.
  const gx = (x + 238) / 216 * hillColumns, gz = (z + 12) / 224 * hillRows;
  if (gx < 0 || gx > hillColumns || gz < 0 || gz > hillRows) return terrainHeight(x, z) - 0.1;
  const column = Math.min(hillColumns - 1, Math.floor(gx)), row = Math.min(hillRows - 1, Math.floor(gz));
  const u = gx - column, v = gz - row;
  const x0 = -238 + column * 216 / hillColumns, z0 = -12 + row * 224 / hillRows;
  const x1 = x0 + 216 / hillColumns, z1 = z0 + 224 / hillRows;
  const h00 = terrainHeight(x0, z0), h10 = terrainHeight(x1, z0), h01 = terrainHeight(x0, z1), h11 = terrainHeight(x1, z1);
  return (u + v <= 1
    ? h00 + u * (h10 - h00) + v * (h01 - h00)
    : h11 + (1 - u) * (h01 - h11) + (1 - v) * (h10 - h11)) - 0.1;
}

/** Subdivide across the whole paved width so uphill edges cannot enter grass. */
function hillPaving(aLeft: XZ, aRight: XZ, bLeft: XZ, bRight: XZ, lift = 0.18) {
  const length = Math.max(Math.hypot(bLeft[0] - aLeft[0], bLeft[1] - aLeft[1]), Math.hypot(bRight[0] - aRight[0], bRight[1] - aRight[1]));
  const width = Math.max(Math.hypot(aRight[0] - aLeft[0], aRight[1] - aLeft[1]), Math.hypot(bRight[0] - bLeft[0], bRight[1] - bLeft[1]));
  const rows = Math.max(1, Math.ceil(length / 1.4)), columns = Math.max(1, Math.ceil(width / 1.4));
  const positions: number[] = [], indices: number[] = [];
  for (let row = 0; row <= rows; row++) {
    const t = row / rows;
    const left = [THREE.MathUtils.lerp(aLeft[0], bLeft[0], t), THREE.MathUtils.lerp(aLeft[1], bLeft[1], t)];
    const right = [THREE.MathUtils.lerp(aRight[0], bRight[0], t), THREE.MathUtils.lerp(aRight[1], bRight[1], t)];
    for (let column = 0; column <= columns; column++) {
      const across = column / columns;
      const x = THREE.MathUtils.lerp(left[0], right[0], across), z = THREE.MathUtils.lerp(left[1], right[1], across);
      positions.push(x, hillSurfaceHeight(x, z) + lift, z);
      if (row < rows && column < columns) {
        const a = row * (columns + 1) + column, b = a + 1, c = a + columns + 1;
        indices.push(a, c, b, b, c, c + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function ribbon(points: THREE.Vector3[], width: number) {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  let length = 0;
  for (let i = 0; i < points.length; i++) {
    const previous = points[Math.max(0, i - 1)], next = points[Math.min(points.length - 1, i + 1)];
    const tangent = next.clone().sub(previous).setY(0).normalize();
    const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).multiplyScalar(width / 2);
    if (i) length += points[i].distanceTo(points[i - 1]);
    positions.push(points[i].x + normal.x, points[i].y, points[i].z + normal.z);
    positions.push(points[i].x - normal.x, points[i].y, points[i].z - normal.z);
    uvs.push(0, length / width, 1, length / width);
    if (i) { const n = i * 2; indices.push(n - 2, n, n - 1, n - 1, n, n + 1); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// A shallow planted berm rises behind each dark waterline. The eastern
// shoulder narrows beside the road and both sides dip beneath bridge decks.
function canalBanks(points: THREE.Vector3[]) {
  const xyz: number[] = [], rgb: number[] = [], indices: number[] = [];
  const cross = [
    [9.18, .01, '#484d36'], [9.22, .45, '#545840'], [9.65, .5, '#687536'],
    [11.3, .98, '#5b753b'], [13.2, 1.28, '#748d44'], [18.9, -.12, '#8ca457'],
  ] as const;
  for (const side of [-1, 1]) {
    for (const [i, p] of points.entries()) {
      const tangent = points[Math.min(i + 1, points.length - 1)].clone().sub(points[Math.max(0, i - 1)]).normalize();
      const bridge = Math.min(Math.abs(p.z + 125) - 14, ...[-225,-13,194].map(z => Math.abs(p.z - z) - 5));
      const clear = THREE.MathUtils.smoothstep(bridge, 0, 7);
      const width = side > 0 ? Math.min(18.9, 193 - p.x) : Math.min(18.9, p.x - 120);
      for (const [j, [offset, y, tint]] of cross.entries()) {
        const d = side * (9.18 + (offset - 9.18) * (width - 9.18) / (18.9 - 9.18));
        const variation = Math.sin(p.z * .35 + j) * .07 + Math.cos(p.z * .13 + side) * .11;
        const height = j === 0 || j === cross.length - 1 ? y : (.39 + (y - .39) * clear) * (1 + variation);
        const n = xyz.length / 3;
        xyz.push(p.x + tangent.z * d, height, p.z - tangent.x * d);
        new THREE.Color(tint).multiplyScalar(1 + variation).toArray(rgb, n * 3);
        if (i && j) {
          const prev = n - cross.length;
          if (side > 0) indices.push(prev-1, n-1, n, prev-1, n, prev);
          else indices.push(prev-1, n, n-1, prev-1, prev, n);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

class Instances {
  entries: THREE.Matrix4[] = [];
  constructor(private geometry: THREE.BufferGeometry, private material: THREE.Material, private name: string) {}
  add(x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rotation = 0) {
    this.entries.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotation), new THREE.Vector3(sx, sy, sz)));
  }
  finish(group: THREE.Group, cast = true) {
    if (!this.entries.length) { this.geometry.dispose(); return; }
    const mesh = new THREE.InstancedMesh(this.geometry, this.material, this.entries.length);
    mesh.name = this.name;
    this.entries.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
}

export function createLandscape(buildings: CampusBuilding[]) {
  const group = new THREE.Group();
  group.name = 'landscape';
  const lightingPaths: LitPath[] = [];
  const grass = mat('#79974d'), earth = mat('#a6ad97'), stone = mat('#c3c9cb');
  const concrete = mat('#c9c8bd'), asphalt = mat('#545960'), paint = mat('#e6eadc');
  const pathMaterial = mat('#c7c4b9'), waterMaterial = new THREE.MeshStandardMaterial({ color: '#8b937e', roughness: 0.3, metalness: 0.08 });
  const joints = new Instances(new THREE.BoxGeometry(), mat('#95978f'), 'plaza-stone-inlays');
  const lawn = mat('#809744'), hedge = mat('#537439');
  const beds = new Instances(new THREE.BoxGeometry(), lawn, 'formal-axis-lawns');
  const shrubs = new Instances(new THREE.IcosahedronGeometry(1, 1), hedge, 'trimmed-hedges');
  const bankMaterial = new THREE.MeshStandardMaterial({ vertexColors:true, roughness:1 }), metal = mat('#8b9c91');
  const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  const markings = new Instances(boxGeometry, paint, 'road-markings');
  const paving = new Instances(boxGeometry.clone(), concrete, 'paved-squares');
  const streetFurniture = new Instances(boxGeometry.clone(), metal, 'street-furniture');
  const warmLamp = mat('#cf9547');
  const lampHeads = new Instances(new THREE.SphereGeometry(1, 8, 6), warmLamp, 'lotus-lamp-heads');
  let atmosphere: EnvironmentState = { hour: 12, weather: 'clear' };

  const isBuilding = (x: number, z: number, padding = 0) => buildings.some((building) => {
    const dx = x - building.position[0], dz = z - building.position[2], r = building.rotation || 0;
    const localX = dx * Math.cos(r) - dz * Math.sin(r), localZ = dx * Math.sin(r) + dz * Math.cos(r);
    return Math.abs(localX) < building.width / 2 + padding && Math.abs(localZ) < building.depth / 2 + padding;
  });

  const shape = new THREE.Shape();
  outline.forEach(([x, z], i) => i ? shape.lineTo(x, -z) : shape.moveTo(x, -z));
  shape.closePath();
  const ground = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 7, bevelEnabled: true, bevelThickness: 3.5, bevelSize: 5, bevelSegments: 2, curveSegments: 1 }), [grass, earth]);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -10.6;
  ground.name = 'sculpted-campus-ground';
  ground.receiveShadow = true;
  ground.castShadow = true;
  group.add(ground);
  group.add(createSiteGround(outline));

  const hillGeometry = new THREE.PlaneGeometry(216, 224, hillColumns, hillRows);
  hillGeometry.rotateX(-Math.PI / 2);
  const hillPositions = hillGeometry.getAttribute('position');
  const hillColors: number[] = [];
  for (let i = 0; i < hillPositions.count; i++) {
    const x = hillPositions.getX(i) - 130, z = hillPositions.getZ(i) + 100;
    const height = terrainHeight(x, z);
    hillPositions.setXYZ(i, x, height - 0.1, z);
    const color = new THREE.Color('#839c53').lerp(new THREE.Color('#a9ac5c'), Math.min(1, height / 40));
    hillColors.push(color.r, color.g, color.b);
  }
  hillGeometry.setAttribute('color', new THREE.Float32BufferAttribute(hillColors, 3));
  hillGeometry.computeVertexNormals();
  const hill = new THREE.Mesh(hillGeometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  hill.name = 'central-elevated-park';
  hill.userData.displayName = '景观山';
  hill.receiveShadow = true;
  hill.castShadow = true;
  group.add(hill);

  const watersideRoad: XZ[] = [[199,-446],[199,211],[303,211]];
  const roads: Road[] = [
    { points: [[-452, 323], [-452, -199], [-181, -224], [-181, -464], [307, -464], [307, 287], [274, 323], [-289, 323]], width: 10 },
    { points: [[-247, 193], [-247, -13], [-174, -13]], width: 15 },
    { points: [[-247,-13],[-240,-68]], width: 6 },
    { points: [[-85,-13],[-50,15],[-29,44],[-16,83],[-17,119],[-24,151],[-40,180],[-70,211]], width: 7 },
    { points: [[-174, -182], [-88, -182], [-74, -119]], width: 7 },
    { points: [[-88, -225], [306, -225]], width: 8 },
    { points: [[199,-319],[307,-319]], width: 7 },
    { points: [[199,85],[307,85]], width: 7 },
    { points: [[-172, -315], [94, -315]], width: 5 },
    { points: [[-172, -385], [94, -385]], width: 5 },
    { points: [[-173, -457], [90, -457]], width: 5 },
    { points: [[93, -457], [94, -391], [179, -391]], width: 6 },
    { points: watersideRoad, width: 8 },
    { points: [[-174, -13], [124, -13], [199, -13]], width: 8 },
    { points: [[114, -13], [114, 211], [-146, 211], [-174, 206]], width: 8 },
    { points: [[114, 194], [304, 194]], width: 8 },
    // Turn before the hill toe and continue along the outside of the training centre.
    { points: [[-452, 193], [-211, 193], [-190, 206], [-174, 206]], width: 7 },
    { points: [[-290, 323], [-290, 306], [-146, 306], [-146, 211]], width: 8 },
  ];
  const roadLines: { points: XZ[]; width: number }[] = [];
  const turnSurface = new Instances(new THREE.CircleGeometry(1,24).rotateX(-Math.PI/2), asphalt, 'road-bends');
  const turnVerge = new Instances(new THREE.CircleGeometry(1,24).rotateX(-Math.PI/2), concrete, 'sidewalk-bends');
  for (const [roadIndex, road] of roads.entries()) {
    const vectors: THREE.Vector3[] = [];
    for (const [x,z] of road.points) {
      const r = road.width / 2;
      if (isBuilding(x,z,r)) continue;
      turnSurface.add(x, .07, z, r, 1, r);
      turnVerge.add(x, .011, z, r+1.7, 1, r+1.7);
    }
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1], b = road.points[i], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.ceil(length / 3);
      let section: THREE.Vector3[] = [];
      const flush = () => {
        if (section.length < 2) { section = []; return; }
        const verge = new THREE.Mesh(ribbon(section.map((p) => p.clone().setY(0.02)), road.width + 3.4), concrete);
        const surface = new THREE.Mesh(ribbon(section, road.width), asphalt);
        verge.receiveShadow = surface.receiveShadow = true;
        verge.name = 'road-sidewalk'; surface.name = 'campus-road';
        group.add(verge, surface);
        lightingPaths.push({ id: `campus-${roadIndex}-${i}-${lightingPaths.length}`, kind: 'campus', points: section.slice(), width: road.width });
        section = [];
      };
      for (let step = 0; step <= steps; step++) {
        const t = step / steps, x = THREE.MathUtils.lerp(a[0], b[0], t), z = THREE.MathUtils.lerp(a[1], b[1], t);
        if (isBuilding(x, z, road.width * 0.45)) { flush(); continue; }
        const point = new THREE.Vector3(x, 0.08, z);
        section.push(point); vectors.push(point);
      }
      flush();
      if (road.width > 6) for (let travel = 5; travel < length - 5; travel += 11) {
        const t = travel / length, x = THREE.MathUtils.lerp(a[0], b[0], t), z = THREE.MathUtils.lerp(a[1], b[1], t);
        if (!isBuilding(x, z, 3)) markings.add(x, 0.105, z, 0.24, 0.025, 5, Math.atan2(b[0] - a[0], b[1] - a[1]));
      }
    }
    roadLines.push({ points: vectors.map((p) => [p.x, p.z]), width: road.width });
  }
  turnSurface.finish(group,false);
  turnVerge.finish(group,false);

  // Follow the curved drive on the library bank around to the bridge plaza.
  const bend = new THREE.CatmullRomCurve3([[114,-13],[119,-30],[141,-56],[150,-81],[150,-111]]
    .map(([x,z]) => new THREE.Vector3(x,.08,z))).getSpacedPoints(42);
  const verge = new THREE.Mesh(ribbon(bend.map(p => p.clone().setY(.02)), 11.4), concrete);
  const drive = new THREE.Mesh(ribbon(bend, 8), asphalt);
  verge.name = 'road-sidewalk'; drive.name = 'campus-road';
  verge.receiveShadow = drive.receiveShadow = true;
  group.add(verge, drive);
  lightingPaths.push({ id: 'library-bank-drive', kind: 'campus', points: bend, width: 8 });
  roadLines.push({ points: bend.map(p => [p.x,p.z]), width: 8 });
  for (let i = 2; i < bend.length - 1; i += 4) {
    const v = bend[i+1].clone().sub(bend[i-1]);
    markings.add(bend[i].x, .106, bend[i].z, .24, .025, 4.7, Math.atan2(v.x,v.z));
  }

  // Reserve tree-free corridors before distributing the vegetation batches.
  roadLines.push(
    {points:[[-274,300],[-284,300],[-284,193],[-247,193]],width:9},
    {points:[[199,-125],[363,-125]],width:34},
    {points:[[307,-420],[363,-420],[363,287],[307,287]],width:12},
  );
  // The concave library court opens west; the convex entrance faces the canal to the east.
  paving.add(10, -0.01, -134, 106, 0.3, 72);
  // Paved walk from the plaza to the first canteen's arcade.
  paving.add(10, .025, -176.5, 8.4, .29, 13);
  for(const x of [6.1,13.9]) joints.add(x,.17,-176.5,.13,.014,13);
  for(let z=-181.5;z<-170;z+=1.5) joints.add(10,.17,z,7.7,.012,.023);
  paving.add(351.5,.02,-135.5,10,.29,8);
  for (let x = -37; x <= 59; x += 8) joints.add(x, .151, -134, .24, .022, 72);
  for (let z = -169; z <= -99; z += 7) joints.add(10, .152, z, 106, .024, .22);
  // The canal bridge, dais and three lawns form one pedestrian forecourt.
  paving.add(150, .25, -125, 44, .6, 28);
  paving.add(211, .25, -125, 38, .6, 34);
  paving.add(267, .175, -125, 74, .75, 34);
  for (const x of [239, 263, 287]) {
    joints.add(x, .62, -125, 21.2, .14, 13.7);
    beds.add(x, .69, -125, 20.55, .18, 13.05);
    for (const side of [-1,1]) {
      joints.add(x, .575, -125 + side * 11.85, 21, .04, .18);
      for (const dx of [-8,0,8]) paving.add(x + dx, .71, -125 + side * 8.74, 2.55, .33, 2.55);
    }
  }
  for (let x = 136; x <= 223; x += 5) {
    if (x > 164 && x < 200) continue;
    joints.add(x, .565, -125, .25, .028, 26);
  }
  for (const z of [-136,-132,-118,-114]) {
    joints.add(150, .564, z, 44, .028, .24);
    joints.add(248, .564, z, 112, .028, .24);
  }
  // The west gate opens onto a broad stone square, with the car lane along one side.
  paving.add(-282.5, .089, 250, 37, .25, 112);
  paving.add(-293, .026, 339, 60, .18, 79);
  for (let z = 204; z < 375; z += 8) joints.add(z > 304 ? -293 : -282, z > 304 ? .127 : .233, z, z > 304 ? 58 : 36, .024, .28);
  for (const x of [-305,-292,-282]) joints.add(x, .128, 349, .29, .024, 58);
  for (let z = 201; z <= 290; z += 12) for (const x of [-296,-268]) paving.add(x, .2, z, 3.6, .4, 3.6);
  paving.add(-105, -.035, -63, 24, .19, 91);
  for (let z = -104; z < -22; z += 6) joints.add(-105, .073, z, 24, .024, .25);
  paving.add(92, -0.02, 233, 125, 0.2, 34);
  for (const z of [-13, 194, -225]) for (let x = 179; x < 201; x += 2.2) markings.add(x, 0.125, z, 1.05, 0.03, 6.5);
  for (let x = -305; x < -275; x += 2.3) markings.add(x, 0.13, 315, 1.05, 0.03, 5);

  // Water is a continuous ribbon rather than a rectangular pond; its two banks follow every bend.
  const canalControl = [[166, -468], [174, -363], [174, -272], [179, -202], [182, -130], [174, -55], [166, 39], [149, 131], [157, 205], [181, 300], [199, 351]];
  const canalCurve = new THREE.CatmullRomCurve3(canalControl.map(([x, z]) => new THREE.Vector3(x, 0.15, z)), false, 'catmullrom', 0.28);
  const canalPoints = canalCurve.getPoints(200);
  const canalLine: XZ[] = canalPoints.map((p) => [p.x, p.z]);
  const bank = new THREE.Mesh(canalBanks(canalPoints), bankMaterial);
  bank.name = 'canal-stone-banks'; bank.receiveShadow = true;
  const water = new THREE.Mesh(ribbon(canalPoints, 18.5), waterMaterial);
  water.name = 'eastern-water-canal'; water.receiveShadow = true;
  group.add(bank, water);
  // Muted red paving between the training wings, beside the waterside street.
  const courtside = new Instances(new THREE.BoxGeometry(), mat('#ad5452'), 'training-red-paving');
  for (const [x, z, width, length] of [[214,-26,17,11],[214,-4,17,5],[225,74,35,8],[224,-235,34,6]]) {
    paving.add(x, .025, z, width+1.2, .26, length+1.2);
    courtside.add(x, .16, z, width, .06, length);
  }
  courtside.finish(group, false);
  // Footage 04/08/12 shows a broad stone pedestrian bridge on the library axis.
  const libraryBridgePoint = canalPoints.reduce((best, p) => Math.abs(p.z + 125) < Math.abs(best.z + 125) ? p : best);
  // Instance tint lets the deck pick up amber bounce at night while keeping
  // its shared stone finish and the neutral moonlight on distant sidewalks.
  const libraryBridge = new THREE.InstancedMesh(new THREE.BoxGeometry(34, .93, 28), concrete, 1);
  const deckTint = new THREE.Color(), amberDeck = new THREE.Color('#f2c58c');
  libraryBridge.setColorAt(0, deckTint);
  libraryBridge.position.set(libraryBridgePoint.x, 0.58, -125);
  libraryBridge.name = 'library-axis-stone-bridge';
  libraryBridge.castShadow = libraryBridge.receiveShadow = true;
  group.add(libraryBridge);
  for (let dx = -15; dx <= 15; dx += 5) joints.add(libraryBridgePoint.x + dx, 1.06, -125, .28, .03, 27.8);
  for (const z of [-136,-132,-118,-114]) joints.add(libraryBridgePoint.x, 1.06, z, 34, .03, .26);
  const flagPlatform = createLibraryFlagPlatform();
  group.add(flagPlatform.group);
  for (const side of [-1, 1]) {
    for (const y of [1.37, 1.77, 2.17]) streetFurniture.add(libraryBridgePoint.x, y, -125 + side * 13.8, 34, .13, .14);
    for (let x = libraryBridgePoint.x - 16.5; x <= libraryBridgePoint.x + 16.5; x += 1.5)
      streetFurniture.add(x, 1.63, -125 + side * 13.8, .17, 1.36, .17);
  }
  for (const bridgeZ of [-225, -13, 194]) {
    const point = canalPoints.reduce((best, p) => Math.abs(p.z - bridgeZ) < Math.abs(best.z - bridgeZ) ? p : best);
    paving.add(point.x, 0.58, bridgeZ, 31, 1.0, 9.2);
    for (const side of [-1, 1]) {
      streetFurniture.add(point.x, 2.1, bridgeZ + side * 4.4, 31, 0.28, 0.28);
      for (let x = point.x - 14; x <= point.x + 14; x += 3.5) streetFurniture.add(x, 1.55, bridgeZ + side * 4.4, 0.24, 2.3, 0.24);
    }
  }

  // Trace the close aerial as angular branches: the stadium-end circle,
  // northern switchbacks, two rectangular terraces and a long stepped ridge.
  const hillRoutes: { name: string; points: XZ[]; width: number; stairs?: boolean }[] = [
    { name: 'north', points: [[-247, -13], [-218, 0], [-194, 13], [-177, 13], [-151, 1], [-130, 17], [-110, 35], [-88, 35], [-76, 1], [-63, -13]], width: 3.8 },
    { name: 'west', points: [[-151, 1], [-179, 42], [-187, 73], [-183, 92], [-170, 84], [-165, 87]], width: 3.8, stairs: true },
    { name: 'terrace-link', points: [[-165, 87], [-145, 91], [-125, 96]], width: 4.2 },
    { name: 'ridge', points: [[-110, 35], [-108, 62], [-115, 80], [-125, 96], [-80, 163], [-72, 178], [-50, 186]], width: 3.6, stairs: true },
    { name: 'east', points: [[-63, -13], [-52, 18], [-58, 40], [-42, 32], [-37, 48], [-49, 102], [-49, 135], [-37, 160], [-46, 181], [-50, 186], [-28, 199], [-20, 211]], width: 3.8 },
  ];
  const hillNetwork = new THREE.Group();
  hillNetwork.name = 'hill-path-network';
  const stairGeometry = new THREE.BoxGeometry(1, 1, 1), stairMaterial = mat('#c8ccc3');
  let stairIndex = 0;
  for (const route of hillRoutes) {
    lightingPaths.push({ id: `hill-${route.name}`, kind: 'hill', points: route.points.map(([x, z]) => new THREE.Vector3(x, hillSurfaceHeight(x, z) + 0.18, z)), width: route.width });
    const sections = route.points.map((point, index) => {
      const previous = route.points[Math.max(0, index - 1)], next = route.points[Math.min(route.points.length - 1, index + 1)];
      const incoming = new THREE.Vector2(point[0] - previous[0], point[1] - previous[1]).normalize();
      const outgoing = new THREE.Vector2(next[0] - point[0], next[1] - point[1]).normalize();
      if (index === 0) incoming.copy(outgoing);
      if (index === route.points.length - 1) outgoing.copy(incoming);
      const tangent = incoming.clone().add(outgoing).normalize();
      const miter = route.width / 2 / Math.max(0.4, tangent.dot(outgoing));
      const nx = -tangent.y * miter, nz = tangent.x * miter;
      return { left: [point[0] + nx, point[1] + nz] as XZ, right: [point[0] - nx, point[1] - nz] as XZ };
    });
    for (let index = 1; index < route.points.length; index++) {
      const previous = sections[index - 1], next = sections[index];
      const walk = new THREE.Mesh(hillPaving(previous.left, previous.right, next.left, next.right, .24), pathMaterial);
      walk.name = `hill-walk-${route.name}-${index}`;
      walk.receiveShadow = true;
      hillNetwork.add(walk);
      if (!route.stairs) continue;
      const a = route.points[index - 1], b = route.points[index];
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
      const tx = dx / length, tz = dz / length, nx = -tz * route.width / 2, nz = tx * route.width / 2;
      const count = Math.ceil(length / 1.1), treadDepth = length / count;
      for (let step = 0; step < count; step++) {
        const travel = (step + 0.5) * treadDepth, x = a[0] + tx * travel, z = a[1] + tz * travel;
        const rise = Math.abs(hillSurfaceHeight(x + tx * treadDepth / 2, z + tz * treadDepth / 2) - hillSurfaceHeight(x - tx * treadDepth / 2, z - tz * treadDepth / 2));
        if (rise < 0.1) continue;
        const heights = [-1, 1].flatMap(along => [-1, 1].map(across => hillSurfaceHeight(x + along * tx * treadDepth / 2 + across * nx, z + along * tz * treadDepth / 2 + across * nz)));
        const bottom = Math.min(...heights) - 0.45, top = Math.max(...heights) + 0.27;
        const stair = new THREE.Mesh(stairGeometry, stairMaterial);
        stair.name = `hill-stair-${stairIndex++}`;
        stair.position.set(x, (top + bottom) / 2, z);
        stair.scale.set(route.width, top - bottom, treadDepth * 1.01);
        stair.rotation.y = Math.atan2(tx, tz);
        stair.castShadow = stair.receiveShadow = true;
        hillNetwork.add(stair);
      }
    }
  }
  for (const terrace of hillTerraces) {
    const c = Math.cos(terrace.rotation), s = Math.sin(terrace.rotation);
    const corner = (x: number, z: number): XZ => [terrace.x + x * c + z * s, terrace.z - x * s + z * c];
    const w = terrace.width / 2, d = terrace.depth / 2;
    const landing = new THREE.Mesh(hillPaving(corner(-w, -d), corner(w, -d), corner(-w, d), corner(w, d)), pathMaterial);
    landing.name = `hill-terrace-${terrace.name}`; landing.receiveShadow = true;
    hillNetwork.add(landing);
  }
  const stadiumNode = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 7.5, 0.24, 40), stone);
  stadiumNode.name = 'hill-stadium-end-circle'; stadiumNode.position.set(-247, 0.12, -13);
  stadiumNode.receiveShadow = true;
  hillNetwork.add(stadiumNode);
  for (const r of [3.2, 5.9, 7.2]) {
    const band = new THREE.Mesh(new THREE.RingGeometry(r - .32, r, 64).rotateX(-Math.PI/2), metal);
    band.position.set(-247, .26, -13);
    band.name = 'hill-plaza-inlay';
    hillNetwork.add(band);
  }
  for (let i = -6; i <= 6; i++) markings.add(-247 + i * 1.12, .15, .6, .63, .03, 4.5);
  for (const z of [24,62,100,138,166]) {
    const length = z === 166 ? 16 : 28;
    paving.add(-247, .19, z, 3.1, .36, length);
    for (let offset = 1.6; offset < length; offset += 2.2)
      shrubs.add(-247, .63, z - length/2 + offset, 1.38, .74, 1.58);
  }
  group.add(hillNetwork);
  addHillLandmark(group, hillSurfaceHeight);

  // A small resting deck occupies the existing level west landing. Both ends
  // stay open to the documented path and terrace link rather than enclosing it.
  const westTerrace = hillTerraces[0];
  const deckY = hillSurfaceHeight(westTerrace.x, westTerrace.z) + 0.55;
  const rest = new THREE.Group();
  rest.name = 'hill-rest-platform';
  rest.position.set(westTerrace.x, deckY, westTerrace.z);
  rest.userData.deckHeight = deckY;
  const timber = mat('#b4a28a'), railMaterial = mat('#7f8e7c');
  const restBox = (parent: THREE.Group, name: string, material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const mesh = new THREE.Mesh(boxGeometry, material);
    mesh.name = name; mesh.position.set(x, y, z); mesh.scale.set(w, h, d);
    mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh);
    return mesh;
  };
  restBox(rest, 'hill-rest-footing', concrete, 0, -0.5, 0, 21.6, 0.45, 10.6);
  restBox(rest, 'hill-rest-deck', timber, 0, -0.16, 0, 22, 0.32, 11);
  const rails = new THREE.Group(); rails.name = 'hill-rest-safety-rails'; rest.add(rails);
  for (const side of [-1, 1]) {
    restBox(rails, 'rest-edge-rail', railMaterial, 0, 1.15, side * 5.3, 21.6, 0.12, 0.12);
    for (let x = -10.5; x <= 10.5; x += 3.5) restBox(rails, 'rest-rail-post', railMaterial, x, 0.56, side * 5.3, 0.13, 1.12, 0.13);
    for (const edge of [-1, 1]) {
      restBox(rails, 'rest-entry-rail', railMaterial, side * 10.8, 1.15, edge * 4.4, 0.12, 0.12, 1.8);
      restBox(rails, 'rest-entry-post', railMaterial, side * 10.8, 0.56, edge * 3.5, 0.13, 1.12, 0.13);
    }
    for (const x of [-6, 6]) {
      const bench = new THREE.Group(); bench.name = `rest-bench-${side}-${x}`;
      bench.position.set(x, 0, side * 3.8); rest.add(bench);
      restBox(bench, 'bench-seat', timber, 0, 0.85, 0, 4.7, 0.24, 1.25);
      restBox(bench, 'bench-back', timber, 0, 1.4, side * 0.52, 4.7, 0.95, 0.18);
      for (const end of [-1, 1]) restBox(bench, 'bench-support', railMaterial, end * 1.65, 0.4, 0, 0.25, 0.8, 0.8);
    }
    // A short shallow ramp absorbs the small change from path to deck height.
    const ramp = new THREE.Mesh(ribbon([
      new THREE.Vector3(westTerrace.x + side * 12.5, hillSurfaceHeight(westTerrace.x + side * 12.5, westTerrace.z) + 0.19, westTerrace.z),
      new THREE.Vector3(westTerrace.x + side * 10.8, deckY + 0.015, westTerrace.z),
    ], 5.6), timber);
    ramp.name = 'rest-platform-access-ramp'; ramp.receiveShadow = true;
    hillNetwork.add(ramp);
  }
  hillNetwork.add(rest);
  const signX = -180, signZ = 78, signY = hillSurfaceHeight(signX, signZ);
  const sign = new THREE.Group(); sign.name = 'landscape-hill-sign'; sign.position.set(signX, signY, signZ);
  restBox(sign, 'hill-sign-post', railMaterial, 0, 1.55, 0, 0.32, 3.1, 0.32);
  restBox(sign, 'hill-sign-board', mat('#eee9d9'), 0, 3, 0, 6.8, 2.2, 0.3);
  group.add(sign);
  // World labels supply the Chinese name without adding a DOM dependency here.
  group.userData.landmarkLabels = [{ id: 'landscape-hill', name: '景观山', anchor: [signX, signY + 4.2, signZ] }];
  hill.userData.landmarkLabel = group.userData.landmarkLabels[0];

  // Trees share a handful of geometries and materials, including the far woodland.
  let seed = 88451;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const grove = createGrove();
  const planted: XZ[] = [];
  const addTree = (x: number, z: number, scale = 1) => {
    grove.add(x, terrainHeight(x, z), z, scale, false);
  };
  for (let z = -462; z <= 354; z += 18) for (let x = -463; x <= 332; x += 18) {
    const tx = x + (random() - 0.5) * 13, tz = z + (random() - 0.5) * 13;
    if (!insidePolygon(tx, tz) || isBuilding(tx, tz, 7) || distanceToLine(tx, tz, canalLine) < 19) continue;
    if (tx > 200 && tx < 245 && (Math.abs(tz + 13) < 22 || Math.abs(tz - 77) < 9 || Math.abs(tz + 233) < 9)) continue;
    if (Math.hypot(tx - hillLandmarkSite.x, tz - hillLandmarkSite.z) < hillLandmarkSite.clearance) continue;
    if (hillRoutes.some(route => distanceToLine(tx, tz, route.points) < route.width / 2 + 4)) continue;
    if (hillTerraces.some(terrace => {
      const [x, z] = terraceCoordinates(tx, tz, terrace);
      return Math.abs(x) < terrace.width / 2 + 4 && Math.abs(z) < terrace.depth / 2 + 4;
    })) continue;
    if (roadLines.some((road) => distanceToLine(tx, tz, road.points) < road.width / 2 + 5)) continue;
    if (tx > -46 && tx < 56 && tz > -155 && tz < -95) continue;
    if (tx > 125 && tx < 226 && tz > -139 && tz < -111) continue;
    if (tx > -326 && tx < -260 && tz > 192) continue;
    if (tx > -122 && tx < -88 && tz > -110 && tz < -19) continue;
    // Keep the newly documented pool precinct free of planted trees.
    if (tx > -445 && tx < -395 && tz > -12 && tz < 112) continue;
    if (tx > -273 && tx < -249 && tz > 50 && tz < 68) continue;
    if (Math.hypot(tx + 130, tz - 100) < 10 || random() < 0.25) continue;
    const px = Math.abs(tx - 10) < 5 && tz > -184 && tz < -169 ? 18 : tx;
    planted.push([px, tz]); addTree(px, tz, terrainHeight(px, tz) > 8 ? 0.78 : 1);
  }
  // A few ordered avenue trees keep the academic spine legible at overview scale.
  for (const side of [-1, 1]) {
    for (let x = 231; x < 299; x += 8) grove.add(x, .86, -125 + side * 8.74, .625, false);
    for (const x of [151, 204, 220]) grove.add(x, .02, -125 + side * 18.5, .86, false);
    for (let x = 208; x < 303; x += 12) grove.add(x, 0, -125 + side * 18.8, .81, false);
    for (let z = 201; z <= 290; z += 12) grove.add(-282 + side * 14, .4, z, .78, false);
    for (let z = -101; z < -26; z += 11) grove.add(-105 + side * 13, 0, z, .83, false);
  }
  for (const z of [24,62,100,138,166]) for (const dz of [-6,6]) grove.add(-247,.35,z+dz,.7,false);
  // The aerials show a planted strip between the campus road and the canal,
  // with a much more open, lightly planted lawn on the opposite bank. Keep
  // the three cross-canal approaches clear and tree trunks off the road at x=199.
  for (const [i,p] of canalPoints.entries()) {
    if (p.z < -440 || p.z > 317 || Math.abs(p.z+125) < 21 ||
        [-225,-13,194].some(z => Math.abs(p.z-z) < 10)) continue;
    const tangent = canalPoints[Math.min(i + 1, canalPoints.length - 1)].clone()
      .sub(canalPoints[Math.max(0, i - 1)]).normalize();
    for (const side of [-1,1]) {
      const offset = 12.2 + Math.sin(i * .67) * .74;
      const x = p.x + side * tangent.z * offset;
      const z = p.z - side * tangent.x * offset;
      // The mapped waterside road follows the positive-X side of the canal.
      const roadSide = side > 0;
      if (x > 192 || isBuilding(x, z, 2)) continue;
      if (Math.sin(i * .4 + side) > (roadSide ? -.38 : .46)) {
        for (let k = -1; k <= 1; k++) {
          const radius = roadSide ? .85 + random() * .72 : .48 + random() * .38;
          shrubs.add(x + random() - .5, 1.01, z + k*1.31, radius, radius*.76, radius*1.2);
        }
      }
      const treeStride = roadSide ? 3 : 9;
      const treePhase = roadSide ? 2 : 6;
      if (i % treeStride === treePhase) {
        const treeX = p.x + side * tangent.z * 15.8;
        const treeZ = p.z - side * tangent.x * 15.8;
        if (treeX > 192 || isBuilding(treeX, treeZ, 5) || roadLines.some(r => distanceToLine(treeX,treeZ,r.points) < r.width/2+2)) continue;
        grove.add(treeX, .23, treeZ, roadSide ? .66 + random()*.38 : .5 + random()*.24, false);
      }
    }
  }
  for (let z = -205; z < 210; z += 23) for (const x of [190, 294]) {
    if (Math.abs(z+125)>22 && !isBuilding(x, z, 4) && distanceToLine(x, z, canalLine) > 17) addTree(x, z, 0.8);
  }

  // Low planting along the teaching court and the two sides of the exchange
  // plaza. Keep the paved opening clear under the classroom bridge.
  for (const side of [-1, 1]) {
    for (const z of [-104,-94,-83,-72]) {
      const x = -105 + side * 21;
      grove.add(x, -.1, z, .62 + random()*.21, false);
      for (let j = 0; j < 7; j++) shrubs.add(x + random()*8-4,.5,z+random()*7-3,1.4,.85+random()*.55,1.55);
    }
    for (const x of [-33,-23,-13,-3,7,17,27,37]) {
      const z = -134 + side * 33;
      if (isBuilding(x,z,3)) continue;
      paving.add(x,.22,z,4.8,.32,4.8);
      beds.add(x,.37,z,4.32,.19,4.32);
      grove.add(x,.46,z,.65+random()*.15,false);
    }
    for (let x = -393; x < -307; x += 10)
      grove.add(x, -.1, 285 + side*7, .76 + random()*.47, false);
  }

  // The drone looks across the wooded highway verge behind the stand.
  // Break up the edge with irregular clumps that follow the outside shoulder.
  for (let z = -524; z < 422; z += 6.2) {
    grove.add(highwayXAt(z)-19-random()*3, -8.9, z, .93+random()*.51, false);
    for (let i=0; i<3; i++) {
      const x = highwayXAt(z)-24-random()*9;
      grove.add(x, -11.5, z + random()*6, .98+random()*.95, true);
    }
  }
  for (let x = -390; x < 287; x += 6.7) {
    if (x > -318 && x < -262) continue;
    grove.add(x,-.18,408+random()*8,.83+random()*.56,false);
    grove.add(x,-3,419+random()*5,1.05+random()*.7,true);
  }

  const woodland = addWoodland(group, grove);
  const highwayPoints = [new THREE.Vector3(-519, -8.7, -570), new THREE.Vector3(-517, -8.7, -220), new THREE.Vector3(-498, -8.7, 150), new THREE.Vector3(-475, -8.7, 430)];
  const highwayShoulder = new THREE.Mesh(ribbon(highwayPoints.map(point => point.clone().add(new THREE.Vector3(0,-.05,0))), 26), concrete);
  highwayShoulder.name = 'highway-shoulders'; highwayShoulder.receiveShadow = true;
  group.add(highwayShoulder);
  const highway = new THREE.Mesh(ribbon(highwayPoints, 20), asphalt);
  highway.name = 'adjacent-highway'; highway.receiveShadow = true;
  group.add(highway);
  lightingPaths.push({ id: 'western-highway', kind: 'highway', points: highwayPoints, width: 20 });
  for (let i=1;i<highwayPoints.length;i++) {
    const a=highwayPoints[i-1],b=highwayPoints[i],delta=b.clone().sub(a),length=delta.length();
    for(let distance=7;distance<length-4;distance+=18) {
      const point=a.clone().lerp(b,distance/length);
      markings.add(point.x,-8.65,point.z,.26,.025,8,Math.atan2(delta.x,delta.z));
    }
  }

  // Stylized frontage extends the campus model; the ramp meets the existing
  // lower highway instead of leaving the gate driveway suspended above it.
  const entrance = new THREE.Group(); entrance.name = 'entrance-road-network';
  const frontage = [new THREE.Vector3(gateJunctionX, -8.67, 390), new THREE.Vector3(gateJunctionX + 16, -8.67, 390), new THREE.Vector3(-400, 0.08, 390), new THREE.Vector3(140, 0.08, 390)];
  const driveway = [new THREE.Vector3(-274, 0.2, 300), new THREE.Vector3(-274, 0.2, 340), new THREE.Vector3(-274, 0.08, 390)];
  const addEntranceRoad = (name: string, points: THREE.Vector3[], width: number) => {
    const sidewalk = new THREE.Mesh(ribbon(points.map(point => point.clone().add(new THREE.Vector3(0, -0.07, 0))), width + 5), concrete);
    sidewalk.name = `${name}-sidewalk`; sidewalk.receiveShadow = true;
    const surface = new THREE.Mesh(ribbon(points, width), asphalt);
    surface.name = name; surface.receiveShadow = true;
    entrance.add(sidewalk, surface);
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], delta = b.clone().sub(a), length = delta.length();
      const foundation = new THREE.Mesh(boxGeometry, earth);
      foundation.name = 'entrance-road-foundation';
      foundation.position.copy(a).add(b).multiplyScalar(0.5).add(new THREE.Vector3(0, -0.67, 0));
      foundation.scale.set(width + 5.5, 1.15, length + 0.12);
      foundation.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), delta.clone().normalize());
      foundation.receiveShadow = true; entrance.add(foundation);
      for (let travel = 6; travel < length - 4; travel += 13) {
        const point = a.clone().lerp(b, travel / length);
        markings.add(point.x, point.y + 0.035, point.z, 0.24, 0.025, 6, Math.atan2(delta.x, delta.z));
      }
    }
    lightingPaths.push({ id: name, kind: 'entrance', points, width });
    return surface;
  };
  addEntranceRoad('outside-gate-road', frontage, 16);
  addEntranceRoad('gate-driveway', driveway, 11);
  addEntranceRoad('gate-inner-approach', [new THREE.Vector3(-274,.2,300),new THREE.Vector3(-284,.2,300),new THREE.Vector3(-284,.08,193),new THREE.Vector3(-247,.08,193)],9);
  addEntranceRoad('library-east-approach', [new THREE.Vector3(222,.48,-125),new THREE.Vector3(238,.08,-125),new THREE.Vector3(363,.08,-125)],10);
  // Two pedestrian passages skirt the central flag dais on its existing broad apron.
  // The straight gate approach starts beyond the dais rather than under its steps.
  for(const [side,name] of [[-1,'north'],[1,'south']] as const) {
    const points=[new THREE.Vector3(199,1.1,-125),new THREE.Vector3(204,.58,-125+side*8),new THREE.Vector3(220,.58,-125+side*8),new THREE.Vector3(228,.34,-125)];
    const bypass=new THREE.Mesh(ribbon(points,2.4),concrete);
    bypass.name=`library-flag-bypass-${name}`; bypass.receiveShadow=true;
    bypass.userData.pathPoints=points.map(point=>point.toArray()); entrance.add(bypass);
    lightingPaths.push({id:bypass.name,kind:'campus',points,width:2.4});
  }
  addEntranceRoad('main-gate-frontage', [new THREE.Vector3(307,.08,-420),new THREE.Vector3(363,.08,-420),new THREE.Vector3(363,.08,287),new THREE.Vector3(307,.08,287)],12);
  for (const side of [-1, 1]) {
    const edge = new THREE.Mesh(ribbon(frontage.map(point => point.clone().add(new THREE.Vector3(0, 0.045, side * 7.3))), 0.2), paint);
    edge.name = 'outside-gate-road-edge'; entrance.add(edge);
  }
  const crossing = new THREE.Group(); crossing.name = 'gate-street-crossing';
  for (let z = 383; z <= 397; z += 2) restBox(crossing, 'crosswalk-stripe', paint, -302, 0.12, z, 6.5, 0.035, 0.9);
  entrance.add(crossing);
  restBox(entrance, 'gate-driveway-stop-line', paint, -274, 0.16, 379, 10, 0.035, 0.35);
  group.add(entrance);

  // Place lamps from every rendered street section and hill branch. A shared
  // fixture serves nearby junctions, and pole feet follow the hill triangles.
  const validLamps: RoadLamp[] = [];
  // Reserve paired fixtures before sampling the roads. A nearby crossing or
  // flagstone path can then share one of these lamps instead of displacing it.
  const bridgeLamps: RoadLamp[] = [];
  const bridgeX = libraryBridge.position.x, axisZ = libraryBridge.position.z;
  const deck = libraryBridge.geometry.parameters;
  const poolY = libraryBridge.position.y + deck.height / 2 + .05;
  for (const side of [-1, 1]) {
    for (const bank of [-1, 1]) {
      const x = bridgeX + bank * (deck.width / 2 + 1.5);
      const lamp: RoadLamp = {
        position: [x, bank < 0 ? 0 : .55, axisZ + side * (deck.depth / 2 + .55)],
        height: 9.75, routeIds: ['library-east-approach'],
        poolPosition: [bridgeX + bank * 10.5, poolY, axisZ + side * 7.2],
      };
      bridgeLamps.push(lamp);
      validLamps.push(lamp);
    }
    for (const x of [222, 252, 278]) {
      validLamps.push({ position: [x, .55, axisZ + side * 13.25], height: 9.75,
        routeIds: ['library-east-approach'], poolPosition: [x, .63, axisZ + side * 10.5] });
    }
  }
  const lampBaseHeight = (path: LitPath, point: THREE.Vector3, x: number, z: number) => {
    if (path.kind === 'hill') {
      const deck = Math.abs(x - westTerrace.x) < 11 && Math.abs(z - westTerrace.z) < 5.5;
      return deck ? deckY : hillSurfaceHeight(x, z) + 0.04;
    }
    return point.y;
  };
  const placeLamp = (path: LitPath, a: THREE.Vector3, b: THREE.Vector3, t: number, preferredSide: number) => {
    const delta = b.clone().sub(a), length = Math.hypot(delta.x, delta.z);
    const point = a.clone().lerp(b, t), offset = path.width / 2 + (path.kind === 'hill' ? 1.5 : 2.3);
    for (const side of [preferredSide, -preferredSide]) {
      const x = point.x - delta.z / length * offset * side, z = point.z + delta.x / length * offset * side;
      // Use the opposite verge so the pole stays clear of the welcome stand.
      if (x > 345 && x < 365 && Math.abs(z + 135.5) < 6) continue;
      if (isBuilding(x, z, 1.5) || distanceToLine(x, z, canalLine) < 14) continue;
      const existing = validLamps.find(lamp => Math.hypot(x - lamp.position[0], z - lamp.position[2]) < (lamp.height > 9 ? 14 : 6));
      if (existing) { if (!existing.routeIds.includes(path.id)) existing.routeIds.push(path.id); return true; }
      const y = lampBaseHeight(path, point, x, z), height = path.kind === 'hill' ? 5.2 : 7.6;
      const poolX = THREE.MathUtils.lerp(x, point.x, 0.55), poolZ = THREE.MathUtils.lerp(z, point.z, 0.55);
      const poolY = lampBaseHeight(path, point, poolX, poolZ) + 0.12;
      validLamps.push({ position: [x, y, z], routeIds: [path.id], height, poolPosition: [poolX, poolY, poolZ] });
      return true;
    }
    return false;
  };
  for (const path of lightingPaths) {
    const lengths = path.points.slice(1).map((point, i) => point.distanceTo(path.points[i]));
    const total = lengths.reduce((sum, length) => sum + length, 0);
    const count = Math.max(1, Math.ceil(total / (path.kind === 'hill' ? 22 : 40)));
    const atDistance = (distance: number, side: number) => {
      let travelled = 0;
      for (let i = 0; i < lengths.length; i++) {
        if (distance <= travelled + lengths[i] || i === lengths.length - 1) {
          if (lengths[i] < 0.01) return false;
          return placeLamp(path, path.points[i], path.points[i + 1], THREE.MathUtils.clamp((distance - travelled) / lengths[i], 0, 1), side);
        }
        travelled += lengths[i];
      }
      return false;
    };
    for (let step = 0; step < count; step++) {
      const distance = (step + 0.5) * total / count;
      if (!atDistance(distance, step % 2 ? -1 : 1)) {
        atDistance(Math.max(0, distance - total / count * 0.35), 1) || atDistance(Math.min(total, distance + total / count * 0.35), -1);
      }
    }
  }
  const glowGroup = new THREE.Group();
  glowGroup.name = 'streetlight-ground-glow';
  glowGroup.visible = false;
  const glowGeometry = new THREE.CircleGeometry(1, 24);
  glowGeometry.rotateX(-Math.PI / 2);
  // Reduce additive spill where the four real lights already illuminate the paving.
  const poolGains = validLamps.map(lamp => bridgeLamps.includes(lamp) ? .43 : lamp.height > 9 ? .62 : 1);
  glowGeometry.setAttribute('poolGain', new THREE.InstancedBufferAttribute(new Float32Array(poolGains), 1));
  const glowMaterial = new THREE.ShaderMaterial({
    uniforms: { wetness: { value: 0 }, strength: { value: 0 } },
    vertexShader: `#include <common>
      #include <logdepthbuf_pars_vertex>
      attribute float poolGain;
      varying float gain;
      varying vec2 pointUv;
      void main() { gain = poolGain; pointUv = uv; vec4 point = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          point = instanceMatrix * point;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * point;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `#include <logdepthbuf_pars_fragment>
      varying float gain;
      varying vec2 pointUv; uniform float wetness; uniform float strength;
      void main() { float falloff = 1.0 - smoothstep(0.0, .5, length(pointUv - .5));
        gl_FragColor = vec4(1.0, .6, .16, falloff * (.46 + wetness * .17) * strength * gain);
        #include <logdepthbuf_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -1,
  });
  const glow = new THREE.InstancedMesh(glowGeometry, glowMaterial, validLamps.length);
  glow.name = 'warm-streetlight-pools';
  // Light pools are decoration, not terrain that can block picking.
  glow.raycast = () => {};
  const lampMatrix = new THREE.Matrix4();
  validLamps.forEach((lamp, index) => {
    const [x, y, z] = lamp.position, headY = y + lamp.height + 0.2;
    streetFurniture.add(x, y + lamp.height / 2, z, 0.28, lamp.height, 0.28);
    lampHeads.add(x, headY, z, .48, .9, .48);
    for (const side of [-1, 1]) {
      const along = Math.abs(z+125)<22 && x>135 && x<310;
      const dx = along ? 0 : side*.69, dz = along ? side*.69 : 0;
      streetFurniture.add(x+dx, headY+.04, z+dz, along ? .14 : 1.45, .16, along ? 1.45 : .14);
      lampHeads.add(x + dx*1.84, headY + .41, z + dz*1.84, .32, .55, .32);
    }
    const path = lightingPaths.find(path => path.id === lamp.routeIds[0])!;
    const [px, py, pz] = lamp.poolPosition;
    const normal = path.kind === 'hill'
      ? new THREE.Vector3(-(hillSurfaceHeight(px + 1, pz) - hillSurfaceHeight(px - 1, pz)) / 2, 1, -(hillSurfaceHeight(px, pz + 1) - hillSurfaceHeight(px, pz - 1)) / 2).normalize()
      : new THREE.Vector3(0, 1, 0);
    const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    const radius = path.kind === 'hill' ? 6 : 12;
    const spread = bridgeLamps.includes(lamp) ? new THREE.Vector3(14, 1, 6.8) : new THREE.Vector3(radius, 1, radius);
    lampMatrix.compose(new THREE.Vector3(px, py, pz), rotation, spread);
    glow.setMatrixAt(index, lampMatrix);
  });
  glow.computeBoundingSphere();
  glowGroup.add(glow);
  // Reserve the four local lights for the bridge corners. All roads, the gate
  // and hill paths keep the instanced lamp heads and ground pools above.
  const bridgeLights = bridgeLamps.map(lamp => {
    const light = new THREE.PointLight('#ff9729', 0, 66, 2);
    light.position.fromArray(lamp.position); light.position.y += lamp.height + 0.2; light.name = 'streetlight-local-light';
    group.add(light); return light;
  });
  group.add(glowGroup);
  const crowns = grove.finish(group);
  for (const batch of [paving, markings, streetFurniture, lampHeads, beds, shrubs, joints]) batch.finish(group);
  group.userData.treeCount = planted.length;
  group.userData.hillHeight = 28;
  group.userData.lamps = validLamps;
  group.userData.lightingPaths = lightingPaths.map(path => ({ ...path, points: path.points.map(point => point.toArray()) }));
  return {
    group,
    surfaces: {
      grass, hill: hill.material, banks: bankMaterial, asphalt, concrete, water: waterMaterial,
      lawn, hedge, woodland, crowns, pathMaterial, stairMaterial,
    },
    setEnvironment(state: EnvironmentState) {
      atmosphere = { ...state };
      const strength = environmentPalette(state).lampStrength, rain = state.weather === 'rain';
      warmLamp.emissive.set('#ffb447');
      warmLamp.emissiveIntensity = strength * 2.25;
      glowGroup.visible = strength > 0.001;
      glowMaterial.uniforms.strength.value = strength;
      glowMaterial.uniforms.wetness.value = Number(rain);
      const bridgeStrength = THREE.MathUtils.smoothstep(strength, 0, 1);
      bridgeLights.forEach(light => { light.intensity = bridgeStrength * 185; });
      libraryBridge.setColorAt(0, deckTint.setRGB(1, 1, 1).lerp(amberDeck, bridgeStrength));
      libraryBridge.instanceColor!.needsUpdate = true;
      flagPlatform.setLighting(bridgeStrength);
      asphalt.roughness = rain ? 0.19 : 0.88;
      asphalt.metalness = rain ? 0.28 : 0;
      asphalt.color.set(rain ? '#3c525d' : '#545960');
      concrete.roughness = rain ? 0.34 : 0.88;
      waterMaterial.color.set(rain ? '#697e77' : '#8b937e').lerp(new THREE.Color('#264d67'), strength);
    },
    update(elapsed: number) {
      waterMaterial.roughness = (atmosphere.weather === 'rain' ? 0.17 : 0.29) + Math.sin(elapsed * 0.2) * 0.015;
    },
  };
}
