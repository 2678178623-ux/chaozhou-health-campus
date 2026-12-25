import * as THREE from 'three';
import type { Boxes, BuildingKit } from './buildings';
import { addFacadeSign } from './facade-sign';
import type { CampusBuilding } from './types';

const pi = Math.PI;
type Finish = keyof BuildingKit['materials'];

// Angles run from the centre of the exchange hall (+Z), around the reading rooms
// and the canal entrance (π). The wing and its inset top storey share a centre.
function sector(rx: number, rz: number, z0: number, inner: number, height: number, start: number, end: number) {
  const contour: THREE.Vector2[] = [];
  const n = Math.max(6, Math.ceil((end - start) * 22));
  for (const k of [1, inner]) {
    for (let i = 0; i <= n; i++) {
      const angle = THREE.MathUtils.lerp(start, end, k === 1 ? i / n : 1 - i / n);
      contour.push(new THREE.Vector2(rx * k * Math.sin(angle), -z0 - rz * k * Math.cos(angle)));
    }
    if (!inner) { contour.push(new THREE.Vector2(0, -z0)); break; }
  }
  const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(contour), { depth: height, bevelEnabled: false });
  return geometry.rotateX(-pi / 2);
}

// Same elliptical band as sector(), but the arc is cut at the front (angle π)
// by a straight-walled slot of |local x| = gapHalf, leaving two separate wings.
// Local x maps to world Z, so the slot is a constant-width opening facing the bridge.
function notchedSector(rx: number, rz: number, z0: number, inner: number, height: number, gapHalf: number, start: number, end: number) {
  const aOuter = Math.asin(gapHalf / rx);
  const aInner = Math.asin(Math.min(.999, gapHalf / (rx * inner)));
  const point = (k: number, angle: number) => new THREE.Vector2(rx * k * Math.sin(angle), -z0 - rz * k * Math.cos(angle));
  const build = (outerA: number, outerB: number, innerA: number, innerB: number) => {
    const contour: THREE.Vector2[] = [];
    for (let i = 0; i <= 40; i++) contour.push(point(1, THREE.MathUtils.lerp(outerA, outerB, i / 40)));
    for (let i = 0; i <= 40; i++) contour.push(point(inner, THREE.MathUtils.lerp(innerA, innerB, i / 40)));
    return new THREE.ExtrudeGeometry(new THREE.Shape(contour), { depth: height, bevelEnabled: false }).rotateX(-pi / 2);
  };
  return [
    build(start, pi - aOuter, pi - aInner, start),
    build(pi + aOuter, end, end, pi + aInner),
  ];
}
// Half-width (world Z) of the straight entrance slot cut through the ground-floor facade.
// The interior module's entrance walls (library-interior.ts) sit just inside this plane.
const LIBRARY_ENTRANCE_SLOT = 8.96;

export function addLibrary(group: THREE.Group, b: Boxes, building: CampusBuilding, kit: BuildingKit) {
  const rx = building.width / 2, rz = building.depth * .78, z0 = rz - building.depth / 2;
  const start = Math.acos((building.depth / 2 - z0) / rz), end = 2 * pi - start;
  const arc = (name: string, material: Finish, y: number, height: number, outer: number, inner: number,
    a = start, c = end) => {
    const part = new THREE.Mesh(sector(rx * outer, rz * outer, z0, inner / outer, height, a, c), kit.materials[material]);
    part.name = name;
    part.position.y = y;
    part.castShadow = part.receiveShadow = true;
    group.add(part);
    return part;
  };
  const radial = (mat: Finish, angle: number, r: number, y: number, w: number, h: number, d: number) =>
    b.box(mat, rx * r * Math.sin(angle), y, z0 + rz * r * Math.cos(angle), w, h, d,
      Math.atan2(rz * Math.sin(angle), rx * Math.cos(angle)));

  arc('crescent-platform', 'paving', -.07, .66, 1.052, .64);
  // The ground-floor curtain wall (and its first-floor band) opens at the front for the
  // two-storey entrance hall: the slot runs straight through the ring to the interior atrium.
  const glazingSlot = (name: string, material: Finish, y: number, height: number, outer: number, inner: number) => {
    for (const geometry of notchedSector(rx * outer, rz * outer, z0, inner / outer, height, LIBRARY_ENTRANCE_SLOT, start, end)) {
      const part = new THREE.Mesh(geometry, kit.materials[material]);
      part.name = name; part.position.y = y; part.castShadow = part.receiveShadow = true; group.add(part);
    }
  };
  glazingSlot('crescent-library-glazing', 'glass', .58, 9.22, .99, .726);
  arc('crescent-library-glazing', 'glass', 9.8, 9.88, .99, .726);
  glazingSlot('curved-floor-band', 'concrete', 5.1, .68, 1.023, .717);
  for (const y of [9.8, 14.6, 19.35]) {
    arc('curved-floor-band', y === 9.8 ? 'concrete' : 'ivory', y, .68, y === 14.6 ? .994 : 1.023, .717);
  }
  arc('recessed-top-floor', 'glass', 20, 3.9, .929, .727);
  arc('crescent-roof', 'roof', 23.9, .42, .943, .714);
  arc('outer-curved-parapet', 'ivory', 23.8, 1.04, .949, .938);
  arc('inner-curved-parapet', 'ivory', 23.8, 1.04, .729, .71);
  arc('library-upper-rail', 'steel', 21.14, .12, 1.008, 1.005);
  for (let i = 0; i <= 64; i++) {
    const a = THREE.MathUtils.lerp(start, end, i / 64);
    const angle = Math.abs(a - pi);
    if (angle > .215) radial('ivory', a, 1.002, 14.97, 1.68, 9.2, 2.15);
    if (angle > .43) {
      radial('ivory', a, 1.002, 2.92, 1.7, 4.7, 2.12);
      for (const offset of [0, .026]) radial('steel', a + offset, .992, 7.8, .12, 4.1, .16);
    }
    radial('steel', a, 1.006, 20.6, .1, 1.16, .1);
    radial('steel', a, .93, 21.9, .16, 3.8, .2);
    // The inner ivory fins double as pilasters on the courtyard-facing curtain wall;
    // leave the entrance slot clear so the atrium below stays open.
    if (i % 2 === 0 && Math.abs(rx * .721 * Math.sin(a)) > LIBRARY_ENTRANCE_SLOT + .9) radial('ivory', a, .721, 12.3, 1.72, 23.3, 1.42);
  }
  for (const a of [start, end]) {
    radial('ivory', a, .86, 12.55, 1.82, 24.4, .299 * rx);
    const edge = a === start ? -1 : 1;
    for (const r of [.795, .857, .919]) radial('dark', a + edge * .021, r, 11.9, .38, 20.9, .82);
    for (const k of [0, 1]) {
      const u = a + (k * .12 + .13) * -edge;
      radial('zincRoof', u, .825, 24.98, 5.6, 1.35, 8.1);
      for (let slat = 0; slat < 6; slat++) radial('dark', u, .775 + slat * .02, 25.7, 5.22, .14, .57);
    }
  }

  // The middle pier interrupts the upper colonnade. A projecting glass canopy
  // shades a two-storey lobby, with the cool glow visible in upload 03:12.
  const front = -building.depth / 2;
  const span = rx * .34;
  b.box('concrete', 0, 14.9, front + .38, span + 2, 9, 2.96);
  for (let i = -5; i <= 5; i++) b.box('roof', i * span / 10, 14.9, front - 1.13, .065, 8.8, .08);
  addFacadeSign(group, '图书馆', [0, 15.2, front - 1.26], span * .71, 3.8, pi, '#b99039');
  // Clear glazed lobby: from outside it reveals the lit entrance hall (tickets gates,
  // curtains, arrival hall) modelled by library-interior.ts; at night it glows softly.
  const lobby = new THREE.Mesh(new THREE.BoxGeometry(span, 9.35, 1.8), new THREE.MeshPhysicalMaterial({
    color: '#a7ccd6', roughness: .1, metalness: .05, transparent: true, opacity: .3, depthWrite: false,
    emissive: '#b9e6ff', emissiveIntensity: 0, side: THREE.DoubleSide,
  }));
  lobby.name = 'library-glass-lobby';
  lobby.position.set(0, 5.27, front);
  lobby.receiveShadow = true;
  group.add(lobby);
  lobby.renderOrder = 3;
  kit.onEnvironmentChange(strength => { (lobby.material as THREE.MeshPhysicalMaterial).emissiveIntensity = strength * 1.5; });
  for (let i = -6; i <= 6; i++) b.box('steel', i * span / 12, 5.24, front - 1.04, .125, 9.32, .28);
  for (const y of [3.8, 5.48, 8.42]) b.box('steel', 0, y, front - 1.06, span, .14, .26);
  for (const side of [-1, 1]) {
    b.box('roof', side * (span / 2 + .8), 5.22, front, 1.6, 9.3, 3.9);
    radial('roof', pi + side * .376, 1.004, 5.2, 1.58, 9.4, 2.4);
  }
  // The flyover shows a glazed canopy extending from the two-storey lobby,
  // with evenly spaced diagonal braces back to the facade (orbit/frame-22.jpg).
  // Keep the outer edge within the existing forecourt projection.
  const canopyMaterial = new THREE.MeshPhysicalMaterial({
    color: '#b6d2d0', roughness: .28, metalness: .12, transparent: true,
    opacity: .62, depthWrite: false, side: THREE.DoubleSide,
  });
  const canopy = new THREE.Mesh(
    sector(rx * 1.099, rz * 1.099, z0, .975 / 1.099, .32, pi - .434, pi + .434),
    canopyMaterial,
  );
  canopy.name = 'library-glass-canopy';
  canopy.position.y = 9.76;
  canopy.castShadow = canopy.receiveShadow = true;
  group.add(canopy);

  // Brace positions are directly visible in orbit/frame-22.jpg. Their exact
  // section and depth are estimated from the surrounding entrance scale.
  const braceAxis = new THREE.Vector3(0, 1, 0);
  for (let i = -5; i <= 5; i++) {
    const a = pi + i * .073;
    const inner = new THREE.Vector3(rx * 1.003 * Math.sin(a), 7.3,
      z0 + rz * 1.003 * Math.cos(a));
    const outer = new THREE.Vector3(rx * 1.078 * Math.sin(a), 9.8,
      z0 + rz * 1.078 * Math.cos(a));
    const direction = outer.clone().sub(inner);
    const brace = new THREE.Mesh(new THREE.CylinderGeometry(.13, .13, direction.length(), 8), kit.materials.steel);
    brace.name = 'library-canopy-support';
    brace.position.copy(inner).add(outer).multiplyScalar(.5);
    brace.quaternion.setFromUnitVectors(braceAxis, direction.normalize());
    brace.castShadow = brace.receiveShadow = true;
    group.add(brace);
  }
  for (let i = -10; i <= 10; i++) {
    const a = pi + .042 * i;
    radial('steel', a, 1.04, 10.14, .15, .22, rz * .122);
    if (!(i % 2)) radial('steel', a, 1.09, 9.91, .27, .52, .3);
  }

  // The west side actually closes with a low oval academic exchange centre.
  // Its planted roof remains open to the taller reading-room crescent.
  // 椭圆形学术交流中心整体（鼓形体、上层玻璃、屋顶花园、栏杆、门套与立面字）收进一个分组：
  // 第一人称走进图书馆室内时由 world.ts 隐藏该分组，避免鼓形体挡住 library-interior.ts 的一层中庭。
  const hall = new THREE.Group();
  hall.name = 'library-exchange-hall';
  group.add(hall);
  const hbox = (material: Finish, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, rz = 0) => {
    if (w <= 0 || h <= 0 || d <= 0) return;
    const m = new THREE.Mesh(kit.box, kit.materials[material]);
    m.position.set(x, y, z); m.scale.set(w, h, d); m.rotation.set(0, ry, rz);
    m.castShadow = material !== 'line' && material !== 'storefront'; m.receiveShadow = true;
    hall.add(m);
  };
  const deck = .143 * rx, ax = .755 * rx, az = .51 * rz, centre = z0 - .258 * rz;
  const oval = (name: string, material: Finish, y: number, height: number, r: number) => {
    const geometry = new THREE.CylinderGeometry(1, 1, height, 100).scale(ax * r, 1, az * r);
    const m = new THREE.Mesh(geometry, kit.materials[material]);
    m.position.set(0, y + height / 2, centre);
    m.name = name;
    m.castShadow = m.receiveShadow = true;
    hall.add(m);
  };
  oval('academic-exchange-centre', 'bronze', 0, deck, 1);
  oval('exchange-upper-windows', 'glass', deck * .54, deck * .37, 1.006);
  oval('exchange-roof-edge', 'dark', deck * .91, deck * .09, 1.033);
  oval('exchange-roof-paving', 'paving', deck, .13, 1.012);
  const frontZ = centre + az;
  const doorWidth = ax * .59;
  hbox('glass', 0, deck * .46, frontZ - .7, doorWidth, deck * .91, 1.94);
  for (let i = -8; i <= 8; i++) hbox('steel', i * doorWidth / 16, deck * .45, frontZ + .33, .115, deck * .9, .16);
  hbox('bronze', 0, deck * .5, frontZ + .34, doorWidth, .4, .6);
  for (const side of [-1, 1]) hbox('bronze', side * (doorWidth / 2 + .58), deck * .46, frontZ - .58, 1.19, deck * .92, 2.66);
  for (let i = -20; i <= 20; i++) {
    const a = i * .071;
    const x = ax * Math.sin(a), z = centre + az * Math.cos(a);
    const yaw = Math.atan2(az * Math.sin(a), ax * Math.cos(a));
    if (Math.abs(i) >= 5) {
      hbox('steel', x * 1.009, deck * .74, z + .21, .13, deck * .36, .22, yaw);
      if (!(i % 2)) hbox('bronze', x, deck * .25, z, 1.31, deck * .5, 1.31, yaw);
    }
    hbox('steel', x, deck + .71, z, .095, 1.18, .095);
  }
  const rail = sector(ax, az, centre, .996, .1, -1.43, 1.43);
  const railing = new THREE.Mesh(rail, kit.materials.steel);
  railing.name = 'exchange-rooftop-railing';
  railing.position.y = deck + 1.29;
  hall.add(railing);
  addFacadeSign(hall, '学术交流中心', [0, deck + 1.64, frontZ + .08], ax * .71, 2.62, 0, '#c2a25a');
  for (const [a, c] of [[-1.56,-.58],[-.48,.48],[.58,1.56]]) {
    for (const [inner, outer] of [[.37,.55],[.64,.82]]) {
      const bed = new THREE.Mesh(sector(ax * outer, az * outer, centre, inner / outer, .38, a, c),
        inner > .5 ? kit.materials.plant : kit.materials.hedge);
      bed.name = 'exchange-roof-garden';
      bed.position.y = deck + .12;
      bed.receiveShadow = bed.castShadow = true;
      hall.add(bed);
    }
  }
  for (let i = -4; i <= 4; i++) {
    const x = i * .125 * ax;
    hbox('concrete', x, deck + .16, centre - az * .26, .14, .08, az * .61);
  }
  // Individual shrubs follow the garden arcs, leaving the radial paths open.
  const bushes = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), kit.materials.plant, 192);
  bushes.name = 'exchange-garden-shrubs';
  const matrix = new THREE.Matrix4();
  let count = 0;
  for (const [a,c] of [[-1.56,-.58],[-.48,.48],[.58,1.56]]) {
    for (const radius of [.415,.508,.69,.774]) {
      const n = Math.floor(radius * 25);
      for (let i = 0; i < n; i++) {
        const angle = THREE.MathUtils.lerp(a+.05, c-.05, (i+.5)/n);
        const r = radius + .013 * Math.sin(i*13 + radius*7);
        const h = .53 + .22 * Math.cos(i*2.53 + r*15);
        matrix.makeScale(ax*.026, h, az*.037);
        matrix.setPosition(ax*r*Math.sin(angle),deck + .52,centre + az*r*Math.cos(angle));
        bushes.setMatrixAt(count, matrix);
        bushes.setColorAt(count++, new THREE.Color(radius < .55 ? '#a8af64' : '#97bf78').multiplyScalar(.92 + h*.45));
      }
    }
  }
  bushes.count = count;
  bushes.castShadow = bushes.receiveShadow = true;
  hall.add(bushes);
}
