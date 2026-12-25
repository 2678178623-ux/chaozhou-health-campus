import * as THREE from 'three';
import type { createGrove } from './trees';

const columns = 140, rows = 24, crest = 13;
const { lerp, smoothstep } = THREE.MathUtils;

/** A single folded hillside beyond the north edge of the campus. */
export function addWoodland(group: THREE.Group, grove: ReturnType<typeof createGrove>) {
  let seed = 4275;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const xyz: number[] = [], colors: number[] = [], indices: number[] = [];
  const shade = new THREE.Color('#24452f'), leaf = new THREE.Color('#416735');
  const mist = new THREE.Color('#456370');
  const index = (col: number, row: number) => row * (columns + 1) + col;

  for (let col = 0; col <= columns; col++) {
    const x = -630 + col * 8;
    const shoulder = smoothstep(x, -630, -550) * (1 - smoothstep(x, 376, 490));
    const front = -485 - 42 * (1 - shoulder);
    const ridge = -629 + 22 * Math.sin(x / 81) + 12 * Math.cos(x / 31);
    const back = -730 + 18 * Math.cos(x / 92) + 9 * Math.sin(x / 33);
    const elevation = 33 + 10 * Math.sin(x / 102 + 1.4) + 6.5 * Math.cos(x / 47)
      + 4 * Math.sin(x / 26) + 1.7 * Math.sin(x / 12);
    for (let row = 0; row <= rows; row++) {
      const near = row <= crest;
      const t = near ? row / crest : (rows - row) / (rows - crest);
      const z = lerp(near ? front : back, ridge, t);
      // Keep the highway shoulder at -8.86 exposed all the way to its end.
      const road = (1 - smoothstep(Math.abs(x + 519), 23, 52)) * (1 - smoothstep(-z, 581, 628));
      const foot = near ? lerp(-10.6, -0.65, smoothstep(x, -495, -417)) : -15;
      const folds = 3.7 * Math.cos((x + 0.49 * z) / 22) + 2 * Math.sin((x - z) / 9);
      const relief = (folds + (random() - 0.5) * 2.8) * Math.min(1, t * 3);
      const surface = lerp(foot, elevation, smoothstep(t, 0, 1)) + relief;
      const y = lerp(-14.8, lerp(surface, -10.6, road), shoulder);
      const light = THREE.MathUtils.clamp(0.36 + folds * 0.035 + random() * 0.42, 0, 1);
      const color = shade.clone().lerp(leaf, light)
        .lerp(mist, 0.28 * smoothstep(y, 8, 61) + 0.32 * smoothstep(row, 9, rows))
        .multiplyScalar(0.72 + 0.5 * random());
      const i = index(col, row);
      xyz[i * 3] = x;
      xyz[i * 3 + 1] = y;
      xyz[i * 3 + 2] = z;
      color.toArray(colors, i * 3);
      if (col < columns && row < rows) {
        const next = index(col, row + 1);
        indices.push(i, i + 1, next, i + 1, next + 1, next);
      }
    }
  }
  const terrain = new THREE.BufferGeometry();
  const positions = new THREE.Float32BufferAttribute(xyz, 3);
  terrain.setAttribute('position', positions);
  terrain.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  terrain.setIndex(indices);
  terrain.computeVertexNormals();
  const slope = new THREE.Mesh(terrain, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  slope.name = 'distant-woodland-ridge';
  slope.receiveShadow = true;
  group.add(slope);

  // Sample the actual triangles: the front and rear slopes differ in length
  // in each column. Sink the pointed base of each distant crown into the slope.
  const point = new THREE.Vector3(), vertex = new THREE.Vector3();
  function plant(col: number, row: number) {
    if (col < 0 || col >= columns || row < 0 || row >= rows) return;
    const triangle = (col * rows + row) * 6 + (random() < 0.5 ? 0 : 3);
    const u = Math.sqrt(random()), v = random();
    point.set(0, 0, 0);
    for (const [k, weight] of [1 - u, u * (1 - v), u * v].entries()) {
      point.addScaledVector(vertex.fromBufferAttribute(positions, indices[triangle + k]), weight);
    }
    if (point.y < 1.5 || (point.z > -590 && Math.abs(point.x + 519) < 27)) return;
    const scale = 0.92 + random() * 0.68;
    grove.add(point.x, point.y - scale * 2.6, point.z, scale, true);
  }
  // Break up the skyline, then distribute small stands down the near slope.
  for (let col = 0; col < columns; col++) {
    plant(col, crest - 1);
    plant(col, crest);
  }
  for (let patch = 0; patch < 83; patch++) {
    const col = 6 + Math.floor(random() * (columns - 12));
    const row = 3 + Math.floor(random() * 10);
    const count = 4 + Math.floor(random() * 6);
    for (let i = 0; i < count; i++) {
      plant(col + Math.floor(random() * 5) - 2, row + Math.floor(random() * 4) - 2);
    }
  }
  return slope.material;
}
