import * as THREE from 'three';
import type { CampusBuilding } from './types';

const size = 1024;
const origin = size / 2 - .5; // World (0, 0) falls between the four middle texels.
type Sample = (x: number, z: number) => number;

// Visit only the texel centres inside this object's bounds. Keep the strongest
// contact at overlaps so dense groups and duplicate instances never turn black.
function paint(pixels: Uint8Array, x: number, z: number, rx: number, rz: number, shade: Sample) {
  const x0 = Math.max(0, Math.ceil(origin + x - rx)), x1 = Math.min(size - 1, Math.floor(origin + x + rx));
  const z0 = Math.max(0, Math.ceil(origin + z - rz)), z1 = Math.min(size - 1, Math.floor(origin + z + rz));
  for (let j = z0; j <= z1; j++) {
    const dz = j - origin - z;
    for (let i = x0, k = j * size + x0; i <= x1; i++, k++) {
      const light = Math.max(.45, 1 - shade(i - origin - x, dz));
      pixels[k] = Math.min(pixels[k], Math.round(255 * light));
    }
  }
}

function shadeTrees(pixels: Uint8Array, trunks: THREE.InstancedMesh) {
  trunks.updateWorldMatrix(true, false);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < trunks.count; i++) {
    trunks.getMatrixAt(i, matrix);
    const m = matrix.premultiply(trunks.matrixWorld).elements;
    // The X and Z columns contain the two rotated crown radii (see trees.ts).
    const det = m[0] * m[10] - m[2] * m[8];
    if (Math.abs(det) < 1e-8) continue;
    const a = m[10] / det, b = -m[8] / det, c = -m[2] / det, d = m[0] / det;
    const rx = 1.6 * Math.hypot(m[0], m[8]), rz = 1.6 * Math.hypot(m[2], m[10]);
    paint(pixels, m[12], m[14], rx, rz, (x, z) => {
      const u = a * x + b * z, v = c * x + d * z, r2 = u * u + v * v;
      const canopy = Math.max(0, 1 - r2 / (1.6 * 1.6));
      const root = Math.max(0, 1 - r2 / (.45 * .45));
      return .32 * canopy * canopy + .23 * root * root;
    });
  }
}

function shadeBuilding(pixels: Uint8Array, building: CampusBuilding) {
  const { kind, id, position: [x, , z] } = building;
  if (kind === 'stadium' || kind === 'courts') return;
  let { width: w, depth: d, rotation: yaw = 0 } = building;
  // Match the local turns used by the classroom wings and dining halls.
  if (['training-1', 'training-2', 'training-3'].includes(id)) {
    yaw -= Math.PI / 2;
    [w, d] = [d, w];
  } else if (['training-4', 'training-6', 'canteen-2'].includes(id)) yaw += Math.PI;
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const reach = kind === 'gate' ? 5 : 7;
  function footprint(u: number, v: number, width: number, depth: number, distance: Sample) {
    const rx = (Math.abs(cs) * width + Math.abs(sn) * depth) / 2 + reach;
    const rz = (Math.abs(sn) * width + Math.abs(cs) * depth) / 2 + reach;
    paint(pixels, x + cs * u + sn * v, z - sn * u + cs * v, rx, rz, (dx, dz) => {
      const gap = distance(cs * dx - sn * dz, sn * dx + cs * dz);
      return .42 * (1 - THREE.MathUtils.smoothstep(gap, 0, reach));
    });
  }
  function block(u: number, v: number, width: number, depth: number, corner = 0) {
    footprint(u, v, width, depth, (dx, dz) => {
      const r = dx > 0 && dz > 0 ? corner : 0;
      const a = Math.max(0, Math.abs(dx) - width / 2 + r);
      const b = Math.max(0, Math.abs(dz) - depth / 2 + r);
      return Math.sqrt(a * a + b * b) - r;
    });
  }

  if (kind === 'library') {
    // Same clipped elliptical ring and low oval as library.ts. The gap between
    // the two ends of the crescent opens towards the exchange centre entrance.
    const rx = w / 2, rz = d * .78, z0 = rz - d / 2;
    const cosStart = (d / 2 - z0) / rz, sinStart = Math.sqrt(1 - cosStart ** 2);
    footprint(0, 0, w * 1.052, d + .104 * rz, (dx, dz) => {
      const u = Math.abs(dx) / rx, v = (dz - z0) / rz, r = Math.sqrt(u * u + v * v);
      const ring = Math.max(.64 - r, r - 1.052, v * sinStart - u * cosStart) * Math.min(rx, rz);
      const oval = (Math.sqrt((u / .755) ** 2 + ((v + .258) / .51) ** 2) - 1) * .51 * rz;
      return Math.min(ring, oval);
    });
  } else if (kind === 'courtyard') {
    const wing = w * (id === 'teaching' ? .246 : .236);
    for (const side of [-1, 1]) block(side * (w - wing) / 2, 0, wing, d);
    if (id !== 'teaching') block(0, (15 - d) / 2, w, 15);
  } else if (id === 'training-center') {
    const sx = w / 110, sz = d / 80;
    for (const [u, v, width, depth] of [[0, 20.5, 94, 23], [-35.5, -12.5, 23, 43], [25.5, -15.5, 33, 33], [30, 5, 14, 8]])
      block(u * sx, v * sz, width * sx, depth * sz);
  } else if (kind === 'canteen') {
    block(0, 0, w - 4, d - 4, (d - 4) * .28);
  } else if (kind === 'gate') {
    if (id === 'main-gate') {
      for (const side of [-1, 1]) {
        block(side * 32.2 * w / 78, .4, 11.9 * w / 78, 9.1);
        for (const pier of [14, 23.4]) block(side * pier * w / 78, 0, 2.5 * w / 78, 2.5);
      }
    } else {
      block(-2, 3.46, 30, 7.9);
      block(30, d * .06, 8, 7);
    }
  } else if (kind === 'hall') block(0, 0, w * .92, d * 58 / 75);
  else block(0, 0, w, d);
}

/** Linear occlusion multiplier for world XZ / 1024 + 0.5. The caller owns the texture. */
export function createGroundShade(landscape: THREE.Group, buildings: CampusBuilding[]): THREE.DataTexture {
  const pixels = new Uint8Array(size * size).fill(255);
  const trunks = landscape.getObjectByName('tree-trunks');
  if (trunks instanceof THREE.InstancedMesh) shadeTrees(pixels, trunks);
  for (const building of buildings) shadeBuilding(pixels, building);
  const shade = new THREE.DataTexture(pixels, size, size, THREE.RedFormat);
  shade.name = 'ground-contact-shade';
  shade.generateMipmaps = true;
  shade.minFilter = THREE.LinearMipmapLinearFilter;
  shade.magFilter = THREE.LinearFilter;
  shade.needsUpdate = true;
  return shade;
}
