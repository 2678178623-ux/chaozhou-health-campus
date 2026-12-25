import * as THREE from 'three';

const turn = Math.PI * 2;
const foliage = ['#427854', '#50844b', '#698e46', '#56865b'].map(hex => new THREE.Color(hex));

// Placement is owned by the landscape. Changes to leaf geometry must never
// move the next tree or change the surrounding hills.
function sequence(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/** Small, locally generated leaf spray, usable without a DOM or an image request. */
function leafTexture() {
  const n = 128, data = new Uint8Array(n * n * 4), random = sequence(479);
  for (let i = 0; i < 156; i++) {
    const t = random(), angle = random() * turn;
    const cx = n * (0.5 + (random() - 0.5) * (0.36 + 0.5 * Math.sin(t * 2.7)));
    const cy = n * (0.08 + 0.83 * t);
    const length = 5 + random() * 7, width = 2.8 + random() * 3.2;
    const tint = 106 + random() * 88 + 43 * t;
    const c = Math.cos(angle), s = Math.sin(angle);
    for (let y = Math.max(0, Math.floor(cy - length)); y < Math.min(n, cy + length); y++) {
      for (let x = Math.max(0, Math.floor(cx - length)); x < Math.min(n, cx + length); x++) {
        const u = ((x - cx) * c + (y - cy) * s) / length;
        const v = ((y - cy) * c - (x - cx) * s) / width;
        if (u * u + v * v > 1) continue;
        const k = (y * n + x) * 4;
        data[k] = data[k + 1] = data[k + 2] = tint + (v > 0 ? 15 : -10);
        data[k + 3] = 255;
      }
    }
  }
  const texture = new THREE.DataTexture(data, n, n);
  texture.name = 'broadleaf-spray';
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Geometry uses the crown radii in X/Z and the tree height in Y.
function geometryBuilder() {
  const xyz: number[] = [], colors: number[] = [], indices: number[] = [];
  function vertex(x: number, y: number, z: number, light: number) {
    colors.push(light, light, light);
    return xyz.push(x, y, z) / 3 - 1;
  }
  function join(bottom: number, top: number, sides: number) {
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      indices.push(bottom + i, top + i, top + j, bottom + i, top + j, bottom + j);
    }
  }
  function finish() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }
  return { vertex, indices, join, finish };
}

function trunkGeometry() {
  const g = geometryBuilder();
  function stem(x: number, z: number, base: number, top: number, radius: number, sides: number) {
    let root = 0;
    for (const end of [0, 1]) for (let i = 0; i < sides; i++) {
      const angle = turn * i / sides, r = radius * (end ? 0.35 : 1);
      const v = g.vertex(x * end + r * Math.cos(angle), end ? top : base,
        z * end + r * Math.sin(angle), end ? 0.67 : 0.96);
      if (!end && i === 0) root = v;
    }
    g.join(root, root + sides, sides);
  }
  stem(0, 0, 0, 0.63, 0.082, 5);
  for (let i = 0; i < 3; i++) {
    const angle = turn * i / 3;
    stem(Math.cos(angle) * 0.48, Math.sin(angle) * 0.48, 0.24 + 0.043 * i, 0.57, 0.048, 4);
  }
  return g.finish();
}

/** Uneven crowns shade the inside of near trees. Distant trees use this alone. */
function crownGeometry(distant: boolean) {
  const g = geometryBuilder(), random = sequence(308), sides = distant ? 6 : 7;
  const rings = distant ? [[0.28, 1], [0.72, 0.81]] : [[0.46, 0.36], [0.61, 0.59], [0.77, 0.43]];
  const base = g.vertex(0, distant ? 0 : 0.39, 0, 0.36);
  for (const [row, [height, width]] of rings.entries()) {
    for (let i = 0; i < sides; i++) {
      const angle = turn * (i + row * 0.34) / sides;
      const r = width * (0.75 + random() * 0.4);
      g.vertex(r * Math.cos(angle), height + (random() - 0.5) * 0.13, r * Math.sin(angle),
        (0.41 + height * 0.36 + random() * 0.14) * (distant ? 1.15 : 0.85));
    }
    if (row) g.join(1 + (row - 1) * sides, 1 + row * sides, sides);
  }
  const top = g.vertex(0.1, distant ? 1 : 0.87, -0.08, 0.96);
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    g.indices.push(base, 1 + i, 1 + j, top - sides + i, top, top - sides + j);
  }
  return g.finish();
}

/** Folded leaf sprays wrap the crown from the underside up to its new growth. */
function shootsGeometry(variant: number) {
  const g = geometryBuilder(), uv: number[] = [], random = sequence(851 + variant * 19);
  // Count, height, distance from trunk, and upward angle of the outward normal.
  const tiers = [[6, 0.50, 0.55, -0.47], [7, 0.66, 0.76, 0.06], [6, 0.81, 0.54, 0.78], [2, 0.91, 0.12, 1.47]];
  for (const [count, height, radius, elevation] of tiers) {
    for (let i = 0; i < count; i++) {
      const angle = turn * (i + random() * 0.37) / count + height * 20;
      const c = Math.cos(angle), s = Math.sin(angle);
      const phi = elevation + (random() - 0.5) * 0.44;
      const reach = radius + (random() - 0.5) * 0.3, width = 0.42 + random() * 0.18;
      const rise = height + (random() - 0.5) * 0.14, tilt = (random() - 0.5) * 0.16;
      const light = height + 0.25 + random() * 0.48;
      const point = (u: number, v: number, fold: number, shade: number) => {
        const r = reach - v * Math.sin(phi) * 0.44 + fold * Math.cos(phi);
        const y = rise + v * Math.cos(phi) * 0.17 + fold * Math.sin(phi) * 0.4 + u * tilt;
        return g.vertex(r * c - u * width * s, y, r * s + u * width * c, shade);
      };
      const a = point(-1, -1, -0.12, light * 0.71);
      point(1, -1, -0.12, light * 0.71);
      point(1, 1, -0.08, light);
      point(-1, 1, -0.08, light);
      point(0, 0, 0.13 + random() * 0.13, light * 0.96);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1, 0.5, 0.5);
      for (let k = 0; k < 4; k++) g.indices.push(a + k, a + 4, a + (k + 1) % 4);
    }
  }
  // A few side shoots grow out through the shell above the main branches.
  for (let i = 0; i < 5; i++) {
    const angle = turn * (i + random() * 0.5) / 5, c = Math.cos(angle), s = Math.sin(angle);
    const y = 0.49 + random() * 0.17, tilt = 0.02 + random() * 0.15;
    const shoot = (r: number, h: number, w: number, tint: number) =>
      g.vertex(c * r - s * w, h, s * r + c * w, tint);
    const a = shoot(0.44, y, -0.22, 0.61);
    shoot(0.44, y, 0.22, 0.61);
    shoot(1.08, y + tilt + 0.09, 0.32, 1.31);
    shoot(1.1, y + tilt - 0.07, -0.31, 1.15);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    g.indices.push(a, a + 1, a + 2, a, a + 2, a + 3);
  }
  const geometry = g.finish();
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geometry;
}

interface Tree { matrix: THREE.Matrix4; color: THREE.Color; variant: number }

/** At most seven batches, independent of tree count. No transparent sorting or per-frame work. */
export function createGrove() {
  const near: Tree[] = [], far: Tree[] = [], random = sequence(16423);
  function add(x: number, y: number, z: number, scale: number, distant: boolean) {
    const radius = scale * (3.25 + random() * 1.46), height = scale * (8.1 + random() * 4.5);
    const matrix = new THREE.Matrix4().makeRotationY(turn * random());
    matrix.scale(new THREE.Vector3(radius, height, radius * (0.8 + 0.28 * random())));
    matrix.setPosition(x, y, z);
    const variant = Math.floor(random() * foliage.length);
    const color = foliage[variant].clone().multiplyScalar(0.83 + random() * 0.32);
    (distant ? far : near).push({ matrix, color, variant });
  }
  function finish(group: THREE.Group): THREE.MeshStandardMaterial[] {
    if (!near.length && !far.length) return [];
    const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    function batch(name: string, trees: Tree[], geometry: THREE.BufferGeometry, material: THREE.Material, tint?: THREE.Color) {
      const mesh = new THREE.InstancedMesh(geometry, material, trees.length);
      mesh.name = name;
      trees.forEach(({ matrix, color }, index) => {
        mesh.setMatrixAt(index, matrix);
        mesh.setColorAt(index, tint ?? color);
      });
      mesh.castShadow = trees !== far;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
    if (far.length) batch('distant-tree-canopy', far, crownGeometry(true), matte);
    if (!near.length) return [matte];
    // Branches remain dark beneath the snow on the crowns.
    batch('tree-trunks', near, trunkGeometry(), matte.clone(), new THREE.Color('#765940'));
    batch('tree-canopy-core', near, crownGeometry(false), matte);
    const texture = leafTexture();
    const leaves = new THREE.MeshStandardMaterial({
      map: texture, vertexColors: true, roughness: 1, side: THREE.DoubleSide, alphaTest: 0.36,
    });
    leaves.addEventListener('dispose', () => texture.dispose());
    for (let i = 0; i < foliage.length; i++) {
      const trees = near.filter(tree => tree.variant === i);
      if (trees.length) batch('tree-canopy-' + i, trees, shootsGeometry(i), leaves);
    }
    return [matte, leaves];
  }
  return { add, finish };
}
