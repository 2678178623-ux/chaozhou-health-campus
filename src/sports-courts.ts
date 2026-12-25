import * as THREE from 'three';
import { Boxes, mesh, type BuildingKit } from './buildings';
import { addCourtLighting } from './court-lighting';
import type { CampusBuilding } from './types';

type XZ = [number, number];
const clay = new THREE.Color('#bc4642');
const jade = new THREE.Color('#33845b');
const grass = new THREE.Color('#589b61');
const blue = new THREE.Color('#386fb0');
const white = new THREE.Color('#fff9e9');

/** One upward-facing surface for the coloured rubber, straight lines and arcs. */
function courtPaint(group: THREE.Group) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  function quad(a: XZ, b: XZ, c: XZ, d: XZ | undefined, color: THREE.Color, y: number) {
    const start = positions.length / 3;
    for (const [x, z] of d ? [a, b, c, d] : [a, b, c]) {
      positions.push(x, y, z);
      colors.push(color.r, color.g, color.b);
    }
    indices.push(start, start + 1, start + 2);
    if (d) indices.push(start, start + 2, start + 3);
  }
  function rect(x: number, z: number, w: number, d: number, color = white, y = 0.24) {
    const left = x - w / 2, right = x + w / 2, near = z + d / 2, far = z - d / 2;
    quad([left, far], [left, near], [right, near], [right, far], color, y);
  }
  function outline(x: number, z: number, w: number, d: number) {
    for (const side of [-1, 1]) {
      rect(x + side * w / 2, z, 0.12, d);
      rect(x, z + side * d / 2, w, 0.12);
    }
  }
  function circle(x: number, z: number, radius: number, side = 0, fill = false) {
    const point = (r: number, angle: number): XZ => [x + r * Math.cos(angle), z - r * Math.sin(angle)];
    // A positive baseline faces toward -Z. Both half-arcs open into the court.
    const start = side < 0 ? Math.PI : 0;
    const count = side ? 32 : 48;
    for (let i = 0; i < count; i++) {
      const a = start + i * Math.PI * (side ? 1 : 2) / count;
      const b = start + (i + 1) * Math.PI * (side ? 1 : 2) / count;
      const inner = fill ? 0 : radius - 0.06, outer = fill ? radius : radius + 0.06;
      quad(point(inner, a), point(outer, a), point(outer, b), fill ? undefined : point(inner, b),
        fill ? clay : white, fill ? 0.21 : 0.24);
    }
  }
  function finish() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
    mesh(group, geometry, material, 'court-surface-and-markings').castShadow = false;
  }
  return { quad, rect, outline, circle, finish };
}

type Paint = ReturnType<typeof courtPaint>;

function basketball(group: THREE.Group, b: Boxes, paint: Paint) {
  // The clipped corner against the track leaves room for one half-court.
  paint.quad([-74, -13], [-74, 42], [-3, 42], [-3, -13], clay, 0.13);
  paint.quad([-74, -13], [-3, -13], [-3, -46], [-30, -46], clay, 0.13);
  const courts = [-64.5, -47.5, -30.5, -13.5].flatMap((x, column) => [
    { x, z: 21, half: false }, { x, z: -11, half: column === 0 },
  ]);
  for (const { x, z, half } of courts) {
    const centre = half ? z + 7 : z, depth = half ? 14 : 28;
    paint.rect(x, centre, 15, depth, jade, 0.17);
    paint.outline(x, centre, 15, depth);
    if (half) continue;
    paint.circle(x, z, 1.85, 0, true);
    paint.circle(x, z, 1.85);
    paint.rect(x, z, 15, 0.12);
  }

  const ring = new THREE.TorusGeometry(0.38, 0.05, 6, 20).rotateX(-Math.PI / 2);
  const orange = new THREE.MeshStandardMaterial({ color: '#e66230' });
  for (const side of [-1, 1]) {
    const ends = courts.filter(court => !court.half || side > 0);
    const rims = new THREE.InstancedMesh(ring, orange, ends.length);
    rims.name = 'basketball-rim';
    rims.position.set(0, 3.3, side * (14 - 1.55));
    ends.forEach(({ x, z }, i) => {
      rims.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, z));
      const edge = z + side * 14, stripe = edge - side * 5.8;
      paint.rect(x, edge - side * 2.9, 4.9, 5.8, clay, 0.21);
      paint.outline(x, edge - side * 2.9, 4.9, 5.8);
      paint.circle(x, stripe, 1.8);
      paint.circle(x, edge - side * 1.55, 6.75, side);
      for (const sign of [-1, 1]) paint.rect(x + sign * 6.75, edge - side * 0.775, 0.12, 1.55);
      const post = edge + side * 1.1, board = edge - side;
      b.box('navy', x, 1.97, post, 0.28, 3.65, 0.28);
      b.box('navy', x, 3.75, edge, 0.23, 0.23, 2.35);
      b.box('line', x, 3.65, board, 1.95, 1.22, 0.1);
      for (const sign of [-1, 1]) {
        b.box('red', x + sign * 0.36, 3.57, board - side * 0.07, 0.055, 0.5, 0.04);
        b.box('red', x, 3.57 + sign * 0.23, board - side * 0.07, 0.72, 0.055, 0.04);
      }
      b.box('red', x, 3.3, board - side * 0.12, 0.13, 0.09, 0.24);
      for (let n = 0; n < 8; n++) {
        const angle = n * Math.PI / 4;
        b.box('line', x + Math.cos(angle) * 0.34, 3.04, z + rims.position.z + Math.sin(angle) * 0.34, 0.025, 0.51, 0.025);
      }
    });
    rims.computeBoundingSphere();
    group.add(rims);
  }
  // Three smaller practice markings in the space beside the half-court.
  for (const [x, z, w, d] of [[-29, -33, 13.4, 6.1], [-16, -36.8, 6.1, 13.4], [-8.3, -36.8, 6.1, 13.4]]) {
    paint.rect(x, z, w, d, grass, 0.17);
    paint.outline(x, z, w, d);
    paint.rect(x, z, w > d ? 0.12 : w, w > d ? d : 0.12);
  }
}

function racquetCourts(b: Boxes, paint: Paint) {
  paint.rect(38.5, -23, 71, 46, grass, 0.13);
  paint.rect(38.5, 21, 71, 42, blue, 0.13);
  function net(x: number, z: number, w: number, height: number) {
    for (const side of [-1, 1]) b.box('navy', x + side * w / 2, height / 2 + 0.17, z, 0.12, height, 0.12);
    b.box('line', x, height + 0.17, z, w, 0.07, 0.06);
    for (let i = 1; i <= 4; i++) b.box('navy', x, height + 0.17 - i * 0.16, z, w, 0.025, 0.025);
    for (let i = 0.45; i < w; i += 0.45) b.box('navy', x - w / 2 + i, height - 0.15, z, 0.025, 0.64, 0.025);
  }
  for (const x of [15.5, 38.5, 61.5]) {
    const z = -23;
    paint.rect(x, z, 14, 30.4, clay, 0.17);
    paint.outline(x, z, 14, 30.4);
    for (const side of [-1, 1]) {
      paint.rect(x + side * 5.25, z, 0.12, 30.4);
      paint.rect(x, z + side * 8.2, 10.5, 0.12);
    }
    paint.rect(x, z, 0.12, 16.4);
    net(x, z, 15.5, 1.05);
  }
  for (let column = 0; column < 6; column++) for (const z of [11, 31]) {
    const x = 10 + column * 11.4;
    paint.rect(x, z, 7.5, 16.5, grass, 0.17);
    paint.outline(x, z, 7.5, 16.5);
    for (const side of [-1, 1]) {
      paint.rect(x + side * 3.18, z, 0.1, 16.5);
      paint.rect(x, z + side * 7.3, 7.5, 0.1);
      paint.rect(x, z + side * 2.45, 7.5, 0.1);
      paint.rect(x, z + side * 5.35, 0.1, 5.8);
    }
    net(x, z, 7.9, 1.55);
  }
}

function perimeter(b: Boxes) {
  // Leave openings into the central walkway and a clear route from the hill.
  function rail([x, z]: XZ, [tx, tz]: XZ) {
    const dx = tx - x, dz = tz - z, length = Math.hypot(dx, dz);
    const bays = Math.ceil(length / 5.5);
    for (let i = 0; i <= bays * 4; i++) {
      const t = i / (bays * 4), gauge = i % 4 === 0 ? 0.13 : 0.028;
      b.box('dark', x + dx * t, 2.15, z + dz * t, gauge, 4.2, gauge);
    }
    for (const y of [0.4, 1.62, 2.94, 4.26])
      b.box('dark', x + dx / 2, y, z + dz / 2, 0.075, 0.075, length, Math.atan2(dx, dz));
  }
  rail([-74, 42], [-74, -13]);
  rail([-74, -13], [-30, -46]);
  rail([-30, -46], [-3, -46]);
  rail([-74, 42], [-3, 42]);
  for (const x of [-3, 3]) {
    rail([x, -46], [x, -3]);
    rail([x, 3], [x, 39]);
  }
  for (const z of [-46, 0, 42]) rail([3, z], [74, z]);
  rail([74, -46], [74, 42]);
}

/** Layout from video-20261221/upload/023s, scenery/09–10 and aerial-05-25.
 * Local -X is the track, +X the teaching blocks, +Z the road by the hill. */
export function addSportsCourts(group: THREE.Group, b: Boxes, building: CampusBuilding, kit: BuildingKit) {
  const { width, depth } = building;
  b.box('paving', 0, 0, 0, width + 3, 0.2, depth + 3);
  const playingArea = new THREE.Group();
  playingArea.name = 'outdoor-playing-area';
  playingArea.scale.set(width / 150, 1, depth / 96);
  group.add(playingArea);
  const details = new Boxes(playingArea, kit);
  const paint = courtPaint(playingArea);
  basketball(playingArea, details, paint);
  racquetCourts(details, paint);
  perimeter(details);
  paint.finish();
  details.finish();
  for (const x of [-width * 0.47, 0, width * 0.47]) for (const z of [-depth / 2 - 1, depth / 2 + 1]) {
    b.box('steel', x, 9.5, z, 0.24, 19, 0.24);
    b.box('ivory', x, 19, z, 2.4, 0.6, 0.75);
  }
  addCourtLighting(group, kit, width, depth);
}
