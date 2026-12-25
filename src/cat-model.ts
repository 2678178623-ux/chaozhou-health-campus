import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type CatLook = {
  coat: string;
  light: string;
  dark: string;
  eyes: string;
  pattern: 'tuxedo' | 'tabby-white' | 'tabby' | 'white' | 'orange-tabby' | 'black' | 'orange-white' | 'calico' | 'mask' | 'white-tail';
  pose: 'sit' | 'stand' | 'loaf' | 'lie' | 'paw';
  size: number;
  variant: number;
};

// These 3D cats are photo-based approximations. The poster provides small,
// mostly single-view portraits, so individual coats and silhouettes can be
// matched from visible details while hidden sides and exact anatomy remain
// best-effort reconstructions.

type V = [number, number, number];
type Pigment = (u: number, v: number, w: number, x: number, y: number, z: number, out: T.Color) => void;
type Batch = T.BufferGeometry[];
type Curve = [number, number, number, number];

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const fade = (a: number, b: number, n: number) => {
  const t = clamp((n - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = T.MathUtils.lerp;
const color = (s: string) => new T.Color(s);
const flat = (tint: T.Color): Pigment => (_u, _v, _w, _x, _y, _z, out) => { out.copy(tint); };
const seedval = (seed: number, detail: number) => {
  let n = Math.imul(seed + 1, 0x45d9f3b) ^ Math.imul(detail + 1, 0x119de1f3);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};

function paintOn(geometry: T.BufferGeometry, painter: (i: number, out: T.Color) => void) {
  const values = new Float32Array(geometry.getAttribute('position').count * 3);
  const out = new T.Color();
  for (let i = 0; i < values.length / 3; i++) {
    painter(i, out);
    out.toArray(values, i * 3);
  }
  geometry.setAttribute('color', new T.BufferAttribute(values, 3));
  return geometry;
}

function ellipsoid(batch: Batch, at: V, scale: V, paint: Pigment,
  segments = 26, stacks = 16, rotation?: V,
  profile?: (u: number, v: number, w: number) => V) {
  const geometry = new T.SphereGeometry(1, segments, stacks);
  const p = geometry.getAttribute('position');
  const quaternion = rotation && new T.Quaternion().setFromEuler(new T.Euler(...rotation));
  const xyz = new T.Vector3();
  paintOn(geometry, (i, out) => {
    const u = p.getX(i), v = p.getY(i), w = p.getZ(i);
    const shape = profile ? profile(u, v, w) : [u, v, w];
    xyz.set(shape[0] * scale[0], shape[1] * scale[1], shape[2] * scale[2]);
    if (quaternion) xyz.applyQuaternion(quaternion);
    xyz.x += at[0]; xyz.y += at[1]; xyz.z += at[2];
    p.setXYZ(i, xyz.x, xyz.y, xyz.z);
    paint(u, v, w, xyz.x, xyz.y, xyz.z, out);
  });
  geometry.deleteAttribute('uv');
  geometry.computeVertexNormals();
  // SphereGeometry duplicates its longitude seam. Weld the lighting normals
  // across that seam and across the duplicated pole vertices.
  const norm = geometry.getAttribute('normal');
  const blended = new T.Vector3();
  for (let iy = 1; iy < stacks; iy++) {
    const l = iy * (segments + 1), r = l + segments;
    blended.set(norm.getX(l) + norm.getX(r), norm.getY(l) + norm.getY(r), norm.getZ(l) + norm.getZ(r)).normalize();
    norm.setXYZ(l, blended.x, blended.y, blended.z);
    norm.setXYZ(r, blended.x, blended.y, blended.z);
  }
  for (const row of [0, stacks]) {
    blended.set(0, row === 0 ? 1 : -1, 0);
    if (quaternion) blended.applyQuaternion(quaternion);
    for (let ix = 0; ix <= segments; ix++)
      norm.setXYZ(row * (segments + 1) + ix, blended.x, blended.y, blended.z);
  }
  batch.push(geometry);
}

// A curved, closed 3D stroke, used for whiskers, mouth and eyelids.
function stroke(batch: Batch, points: V[], radius: number, paint: Pigment, segments = 7, sides = 5, tip = 1) {
  const curve = new T.CatmullRomCurve3(points.map(([x, y, z]) => new T.Vector3(x, y, z)));
  const g = new T.TubeGeometry(curve, segments, radius, sides, false);
  const pos = g.getAttribute('position');
  if (tip !== 1) {
    const center = new T.Vector3();
    for (let i = 0; i <= segments; i++) {
      curve.getPointAt(i / segments, center);
      const width = mix(1, tip, i / segments);
      for (let j = 0; j <= sides; j++) {
        const k = i * (sides + 1) + j;
        pos.setXYZ(k, mix(center.x, pos.getX(k), width), mix(center.y, pos.getY(k), width), mix(center.z, pos.getZ(k), width));
      }
    }
  }
  g.deleteAttribute('uv');
  batch.push(paintOn(g, (i, c) => paint(0, 0, 0, pos.getX(i), pos.getY(i), pos.getZ(i), c)));
}

// Convex face with progressively smaller rings. The contour is counterclockwise
// facing the viewer, and each ring is a smooth change in the depth of the face.
function dome(batch: Batch, contour: (t: number) => [number, number], center: V, bulge: number,
  painter: (rho: number, x: number, y: number, out: T.Color) => void, segments = 24,
  back = false, rings = [0, .37, .68, .89, 1]) {
  const positions: number[] = [], indices: number[] = [];
  const values: number[] = [];
  const out = new T.Color();
  for (let j = 0; j < rings.length; j++) {
    const rho = rings[j];
    for (let i = 0; i < segments; i++) {
      const [x, y] = contour(i / segments);
      const z = center[2] + bulge * Math.pow(Math.max(0, 1 - rho * rho), .68);
      positions.push(center[0] + x * rho, center[1] + y * rho, z);
      painter(rho, center[0] + x * rho, center[1] + y * rho, out);
      values.push(out.r, out.g, out.b);
      if (j === 0) continue;
      const a = (j - 1) * segments + i, b = j * segments + i;
      const n = (i + 1) % segments, c = j * segments + n, d = (j - 1) * segments + n;
      if (back) indices.push(a, c, b, a, d, c);
      else indices.push(a, b, c, a, c, d);
    }
  }
  const g = new T.BufferGeometry().setIndex(indices);
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(values, 3));
  g.computeVertexNormals();
  const normal = g.getAttribute('normal');
  for (let i = 0; i < segments; i++) normal.setXYZ(i, 0, 0, back ? -1 : 1);
  batch.push(g);
}

function mount(parent: T.Object3D, batch: Batch, material: T.Material, name: string, castShadow = false) {
  if (batch.length === 0) return;
  const geometry = batch.length === 1 ? batch[0] : mergeGeometries(batch)!;
  if (batch.length > 1) for (const part of batch) part.dispose();
  const model = new T.Mesh(geometry, material);
  model.name = name;
  model.castShadow = castShadow;
  parent.add(model);
  batch.length = 0;
  return model;
}

function mountLimb(parent:T.Group,batch:Batch,material:T.Material,name:string,pivot:V) {
  for(const geometry of batch)geometry.translate(-pivot[0],-pivot[1],-pivot[2]);
  const group=new T.Group();
  group.name=name;
  group.position.set(...pivot);
  parent.add(group);
  mount(group,batch,material,name+'-mesh',true);
  return group;
}

const posture: Record<CatLook['pose'], { body: V; bodySize: V; chest: V; chestSize: V; head: V; pitch: number; tail: V[] }> = {
  sit: {
    body: [0, .300, -.13], bodySize: [.260, .278, .306], chest: [0, .405, .103], chestSize: [.203, .238, .179],
    head: [0, .665, .197], pitch: -.017,
    tail: [[.075, .19, -.365], [.22, .110, -.446], [.36, .069, -.34], [.399, .064, -.146], [.398, .075, .025], [.346, .095, .130]],
  },
  stand: {
    body: [0, .363, -.139], bodySize: [.236, .194, .355], chest: [0, .425, .193], chestSize: [.197, .196, .202],
    head: [0, .596, .285], pitch: -.047,
    tail: [[.016, .425, -.425], [.044, .485, -.568], [.066, .616, -.666], [.108, .756, -.696], [.180, .862, -.636], [.248, .890, -.550]],
  },
  loaf: {
    body: [0, .216, -.139], bodySize: [.255, .207, .346], chest: [0, .288, .164], chestSize: [.205, .189, .204],
    head: [0, .444, .285], pitch: .027,
    tail: [[.045, .172, -.455], [.188, .109, -.500], [.304, .067, -.406], [.345, .066, -.235], [.341, .082, -.068], [.297, .103, .025]],
  },
  lie: {
    body: [0, .173, -.192], bodySize: [.250, .160, .366], chest: [0, .204, .145], chestSize: [.195, .170, .190],
    head: [0, .353, .290], pitch: .108,
    tail: [[.040, .141, -.49], [.151, .085, -.604], [.332, .056, -.570], [.418, .054, -.445], [.435, .069, -.311], [.490, .101, -.223]],
  },
  paw: {
    body: [0, .297, -.13], bodySize: [.252, .275, .306], chest: [0, .410, .102], chestSize: [.204, .238, .179],
    head: [0, .668, .195], pitch: -.052,
    tail: [[.060, .177, -.387], [.225, .102, -.463], [.365, .074, -.355], [.404, .072, -.170], [.420, .097, -.006], [.407, .151, .095]],
  },
};

function ellipse(x: number, y: number, cx: number, cy: number, sx: number, sy: number) {
  return ((x - cx) / sx) ** 2 + ((y - cy) / sy) ** 2;
}

function lineDistance(x: number, y: number, line: Curve) {
  const [ax, ay, bx, by] = line, dx = bx - ax, dy = by - ay;
  const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}
const tabbyM: Curve[] = [[0, .83, .14, .52], [.14, .52, .33, .76], [.33, .76, .49, .39]];

function palette(look: CatLook) {
  const base = color(look.coat), light = color(look.light), dark = color(look.dark);
  const orange = look.pattern === 'calico' && base.getHSL({ h: 0, s: 0, l: 0 }).s < .19 ? color('#cc814f') : base;
  const gray = dark.clone().lerp(base, .43);
  const lightShadow = light.clone().lerp(look.pattern === 'white' || look.pattern === 'white-tail' ? color('#b7a6aa') : base, .29);
  const eyeliner = dark.clone().lerp(color('#241b24'), .56);
  const nose = color(look.pattern === 'black' ? '#70606b' : '#c47778').lerp(base, look.pattern === 'black' ? .25 : .14);
  const nostril = nose.clone().lerp(eyeliner, .50);
  const iris = color(look.eyes);
  const whisker = light.clone().lerp(look.pattern === 'black' ? color('#ecdbc9') : dark, .29);
  return { base, light, dark, orange, gray, lightShadow, eyeliner, nose, nostril, iris, whisker };
}

function coats(look: CatLook, tones: ReturnType<typeof palette>, bodyCenter: V, bodySize: V) {
  const seed = look.variant;
  const rand = (k: number) => seedval(seed, k);
  const { base, light, dark, orange, gray, lightShadow } = tones;
  const gloss = look.pattern === 'black' ? .21 : .12;
  const tabby = look.pattern === 'tabby' || look.pattern === 'tabby-white' || look.pattern === 'orange-tabby';
  const lightLower = ['tuxedo', 'tabby-white', 'orange-white', 'calico', 'mask', 'white-tail', 'white'].includes(look.pattern);
  const flip = rand(1) > .5 ? 1 : -1;
  const shadeFur = (out: T.Color, x: number, y: number, z: number, top: number) => {
    const normal = .89 + gloss * fade(-.9, .8, top);
    const texture = .012 * Math.sin(39 * x + 28 * y + 17 * z) * Math.cos(23 * x - 31 * y + 19 * z);
    out.multiplyScalar(normal + texture);
  };
  const body: Pigment = (u, v, w, x, y, z, out) => {
    const wx = x / bodySize[0], wy = (y - bodyCenter[1]) / bodySize[1], wz = (z - bodyCenter[2]) / bodySize[2];
    const noise = Math.sin(wx * 17 + wy * 11) * Math.cos(wz * 15 - wy * 9) * .046;
    const under = fade(.18, -.76, wy + .24 * Math.abs(wx));
    const chest = fade(.31, .91, wz) * fade(.87, .19, Math.abs(wx)) * fade(.98, .35, wy);
    out.copy(base);
    if (tabby || look.pattern === 'orange-white') {
      const phase = 14.7 * wz + 3.6 * Math.abs(wx) + wy * wy * 1.9 + rand(0) * 3.5 +
        Math.sin(wz * 5) * .45 + noise * 4;
      const stripe = fade(.78, .99, Math.cos(phase)) * fade(-.79, .25, wy + .16 * Math.abs(wx));
      out.lerp(dark, stripe * (look.pattern === 'orange-white' ? .58 : .74));
      out.lerp(light, under * .28);
    }
    if (look.pattern === 'tuxedo' || look.pattern === 'tabby-white' || look.pattern === 'orange-white') {
      const bib = fade(.37, .62, chest + under * (look.pattern === 'tuxedo' ? .39 : .64) + noise);
      out.lerp(light, bib);
    } else if (look.pattern === 'calico') {
      const p1 = ellipse(wz, wy + .25 * wx, -.54 + rand(2) * .35, .40, .59, .68);
      const p2 = ellipse(wz, wy - .20 * wx, .44, .45, .55, .61);
      out.copy(light);
      out.lerp(orange, fade(1.12, .77, p1 + noise * 2.4) * fade(-.97, -.27, flip * wx + wy * .26));
      out.lerp(dark, fade(1.16, .75, p2 + noise * 2.9) * fade(-.65, -.08, -flip * wx + wy * .33));
      out.lerp(dark, fade(1.14, .80, ellipse(wz, wy, -.80, -.03, .39, .48) + noise * 2.7) * fade(.25, .65, -flip * wx));
    } else if (look.pattern === 'white' || look.pattern === 'white-tail' || look.pattern === 'mask') {
      out.copy(light);
      out.lerp(lightShadow, .27 * under + (look.pattern === 'mask' ? .15 * fade(.25, -.72, wz) : 0));
    } else {
      out.lerp(light, under * .15);
    }
    shadeFur(out, x, y, z, v);
  };

  const chestPaint: Pigment = (u, v, w, x, y, z, out) => {
    body(u, v, w, x, y, z, out);
    if (!lightLower || look.pattern === 'white' || look.pattern === 'white-tail' || look.pattern === 'mask') return;
    const f = fade(.16, .72, w - .08 * Math.abs(u) - .18 * v + .062 * Math.sin(x * 71));
    out.lerp(light, f * (.92 - .15 * fade(.3, -.7, v)));
  };

  const face: Pigment = (u, v, w, x, y, z, out) => {
    const ax = Math.abs(u);
    const noise = .018 * Math.sin(40 * u + v * 11) * Math.cos(v * 37 - w * 4);
    const front = fade(.18, .67, w);
    const jaw = fade(-.29, -.61, v + .08 * ax) * fade(-.82, .88, w);
    out.copy(base);
    if (tabby || look.pattern === 'orange-white') {
      let m = 0;
      for (const seg of tabbyM) m = Math.max(m, fade(.055, .021, lineDistance(ax, v, seg) + noise));
      const cheek = fade(.44, .89, ax) * fade(.20, -.13, v) * fade(-.90, -.55, v) *
        fade(.64, .96, Math.cos(28 * (v + u * u * .35 - w * .26)));
      const cap = fade(.42, .87, v) * fade(.42, -.27, w) * fade(.54, .96, Math.cos(27 * u + 1.5 * w));
      out.lerp(dark, Math.max(m * front, cheek * .72, cap * .57) * .84);
      const eyeRing = fade(.50, .13, ellipse(ax, v, .52, .063, .47, .45)) * front;
      out.lerp(light, eyeRing * .24 + jaw * .24);
    }
    if (look.pattern === 'calico') {
      out.copy(light);
      const patch = ellipse(flip * u, v + .25 * w, .56, .56, .61, .58 + rand(4) * .22) + noise * 2;
      const otherPatch = ellipse(-flip * u, v - .12 * w, .52, .52, .62, .42 + rand(5) * .24) + noise * 2;
      out.lerp(orange, fade(1.21, .70, patch));
      out.lerp(dark, fade(1.19, .73, otherPatch));
    } else if (look.pattern === 'mask') {
      out.copy(light);
      const mask = (1 - ellipse(u, v, (rand(6) - .5) * .22, -.02, .84, .71)) * front;
      out.lerp(gray, fade(.01, .48, mask) * .92);
      out.lerp(dark, fade(.27, .76, mask) * .49);
    } else if (look.pattern === 'white' || look.pattern === 'white-tail') {
      out.copy(light).lerp(lightShadow, .18 * (1 - front) + jaw * .10);
    } else if (lightLower) {
      const blazeWidth = look.pattern === 'tuxedo' ? .11 + .09 * rand(7) : .16 + .16 * rand(7);
      const stripe = fade(blazeWidth + .10, blazeWidth, Math.abs(u + (rand(8) - .5) * (v + .55) * .25)) *
        fade(.54, -.39, v) * front;
      const lower = fade(-.12, -.61, v - .12 * ax + noise) * fade(-.30, .59, w);
      out.lerp(light, Math.max(stripe, lower, jaw * .78));
    } else {
      out.lerp(light, jaw * .23);
    }
    shadeFur(out, x, y, z, v);
  };

  const leg = (front: boolean, side: number, low = 0): Pigment => (u, v, w, x, y, z, out) => {
    out.copy(base);
    if (tabby || look.pattern === 'orange-white') {
      const faint = fade(.4, .87, Math.cos(51 * y + side * .66 + w * .75 + seed)) * .62;
      out.lerp(dark, faint).lerp(light, fade(.09, .86, -u * side) * .17);
    }
    const sockHeight = .10 + rand(front ? 12 + side : 16 + side) * (front ? .123 : .083);
    const sock = fade(sockHeight + .028, sockHeight - .035, y - low + .026 * (w + u));
    if (look.pattern === 'white' || look.pattern === 'white-tail') out.copy(light);
    else if (look.pattern === 'calico') out.copy(light).lerp(front && side === flip ? orange : dark, (1 - sock) * fade(.16, .69, u * side) * .72);
    else if (look.pattern === 'mask') out.copy(light).lerp(gray, sock * .87);
    else if (lightLower) out.lerp(light, sock);
    else out.lerp(light, sock * .16);
    shadeFur(out, x, y, z, v);
  };

  const tail = (s: number, a: number, out: T.Color) => {
    out.copy(base);
    if (tabby || look.pattern === 'orange-white') {
      const rings = fade(.09, .68, Math.sin(s * (31 + rand(22) * 9) + .27 * Math.sin(a) + .6));
      out.lerp(dark, Math.max(rings * .78, fade(.82, 1, s) * .88));
    }
    if (look.pattern === 'tuxedo' || look.pattern === 'black') out.lerp(dark, fade(.68, .98, s) * .54);
    if (look.pattern === 'white') out.copy(light).lerp(lightShadow, .11 * s);
    if (look.pattern === 'white-tail' || look.pattern === 'mask') out.copy(light).lerp(gray,
      fade(look.pattern === 'white-tail' ? .27 : .12, look.pattern === 'white-tail' ? .61 : .49, s) * .95);
    if (look.pattern === 'calico') out.copy(light).lerp(orange, fade(.07, .32, s)).lerp(dark, fade(.37, .60, s));
    out.multiplyScalar(.91 + .10 * Math.cos(a));
  };

  return { body, chestPaint, face, leg, tail, tabby, lightLower, flip, rand };
}

function earMesh(sign: number, height: number, lean: number, outer: T.Color, inner: T.Color, rootColor: T.Color) {
  const group = new T.Group();
  group.name = sign < 0 ? 'ear-left' : 'ear-right';
  const batch: Batch = [];
  const shape = new T.Shape();
  shape.moveTo(.091, -.047);
  shape.bezierCurveTo(.101, -.020, .086, .030, .068 + lean, height - .012);
  shape.bezierCurveTo(.061 + lean, height + .005, .048 + lean, height + .009, .032 + lean, height + .001);
  shape.bezierCurveTo(.008 + lean, height - .012, -.044, .045, -.078, .014);
  shape.bezierCurveTo(-.101, -.008, -.095, -.045, -.051, -.066);
  shape.bezierCurveTo(-.015, -.082, .052, -.072, .091, -.047);
  const contour = (t: number): [number, number] => {
    const p = shape.getPointAt(sign > 0 ? t : 1 - t);
    return [p.x * sign, p.y];
  };
  dome(batch, contour, [0, 0, .000], .061,
    (r, x, y, out) => {
      const lip = fade(.64, .91, r), bottom = fade(-.024, .056, y);
      out.copy(inner).lerp(rootColor, (1 - bottom) * .57).lerp(outer, lip);
      out.multiplyScalar(.81 + .19 * fade(-.046, height, y));
    }, 28, false, [0, .25, .50, .66, .77, .85, .94, 1]);
  dome(batch, contour, [0, 0, .000], -.045,
    (r, x, y, out) => { out.copy(outer).lerp(rootColor, fade(-.046, .095, y) * .33); }, 28, false);
  return { group, batch };
}

function buildTail(parent: T.Group, points: V[], brush: number, paint: ReturnType<typeof coats>['tail'], material: T.Material) {
  const segments = 26, sides = 12;
  const curve = new T.CatmullRomCurve3(points.map(([x, y, z]) => new T.Vector3(x, y, z)));
  const size = (segments + 1) * sides;
  const geometry = new T.BufferGeometry();
  const position = new T.BufferAttribute(new Float32Array(size * 3), 3).setUsage(T.DynamicDrawUsage);
  const normal = new T.BufferAttribute(new Float32Array(size * 3), 3).setUsage(T.DynamicDrawUsage);
  const center = new T.Vector3(), tangent = new T.Vector3(), u = new T.Vector3(), v = new T.Vector3();
  const ref = new T.Vector3(0, 1, 0);
  const index: number[] = [];
  for (let i = 0; i <= segments; i++) {
    for (let j = 0; j < sides; j++) {
      if (i < segments) {
        const a = i * sides + j, b = a - j + (j + 1) % sides, c = b + sides, d = a + sides;
        index.push(a, b, c, a, c, d);
      }
    }
  }
  geometry.setIndex(index);
  geometry.setAttribute('position', position); geometry.setAttribute('normal', normal);
  paintOn(geometry, (i, out) => paint(Math.floor(i / sides) / segments, (i % sides) / sides * Math.PI * 2, out));
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'tail';
  parent.add(mesh);
  const centers: T.Vector3[] = [];
  const sideways: T.Vector3[] = [];
  const upwards: T.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t, center);
    curve.getTangentAt(t, tangent);
    // A z-aligned reference produces a stable frame for the upright tail as
    // well as the horizontal sweep. The determinant stays positive on bends.
    ref.set(0, 1, .43);
    u.crossVectors(ref, tangent);
    if (u.lengthSq() < .04) u.crossVectors(new T.Vector3(1, .02, 0), tangent);
    u.normalize();
    v.crossVectors(tangent, u);
    centers.push(center.clone());
    sideways.push(u.clone());
    upwards.push(v.clone());
  }
  let lastWave = NaN;
  const radiusVector = new T.Vector3();
  const update = (phase: number, amount: number) => {
    if (lastWave === amount && amount === 0) return;
    lastWave = amount;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const swing = Math.sin(phase - t * 2.65) * t * t * amount;
      center.copy(centers[i]);
      center.x += swing * .082;
      center.y += swing * .027;
      center.z += Math.sin(phase - t * 2.65 + .8) * .039 * t * t * amount;
      const radius = mix(.073, .043, fade(0, .90, t)) * (.93 + brush * .22) *
        (t < .88 ? 1 : Math.sqrt(Math.max(.001, 1 - ((t - .88) / .12) ** 2)));
      for (let j = 0; j < sides; j++) {
        const a = j / sides * Math.PI * 2, k = i * sides + j;
        radiusVector.copy(sideways[i]).multiplyScalar(Math.cos(a)).addScaledVector(upwards[i], Math.sin(a));
        position.setXYZ(k, center.x + radiusVector.x * radius, center.y + radiusVector.y * radius, center.z + radiusVector.z * radius);
        normal.setXYZ(k, radiusVector.x, radiusVector.y, radiusVector.z);
      }
    }
    position.needsUpdate = true;
    normal.needsUpdate = true;
  };
  update(0, 0);
  geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius += .14;
  return update;
}

export function createCatModel(look: CatLook) {
  const group = new T.Group();
  group.name = 'campus-cat';
  group.scale.setScalar(look.size);
  const anatomy = posture[look.pose];
  const p = palette(look);
  const rand = (k: number) => seedval(look.variant, k);
  const width = .91 + rand(51) * .19, fluff = rand(52);
  const bodySize: V = [anatomy.bodySize[0] * width, anatomy.bodySize[1] * (1 + .09 * (fluff - .5)), anatomy.bodySize[2]];
  const pigment = coats(look, p, anatomy.body, bodySize);
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: .93 });
  const shiny = new T.MeshStandardMaterial({ vertexColors: true, roughness: .38 });
  const ink = flat(p.eyeliner);
  const mouthInk = flat(p.eyeliner.clone().lerp(p.nose, .30));
  const body: Batch = [], face: Batch = [], faceGloss: Batch = [], detail: Batch = [];
  const gaitLegs:{group:T.Group;side:number;front:boolean;base:V}[]=[];
  const head = new T.Group();
  head.name = 'head';
  head.position.set(...anatomy.head);
  const yaw = (rand(57) - .5) * .27, tilt = (rand(58) - .5) * .10;
  head.rotation.set(anatomy.pitch, yaw, tilt);
  group.add(head);

  ellipsoid(body, anatomy.body, bodySize, pigment.body, 48, 30, undefined,
    (u, v, w) => [u * (1 + .105 * v - .065 * w), v - .035 * w, w]);
  ellipsoid(body, anatomy.chest, anatomy.chestSize, pigment.chestPaint, 34, 22, [-.16, 0, 0],
    (u, v, w) => [u * (1 + .10 * v), v, w]);
  // Connect shoulders through to the back of the skull to keep the neck
  // continuous on side views of the standing and resting models.
  ellipsoid(body, [0, anatomy.head[1] - .100, anatomy.head[2] - .040], [.153 * width, .173, .142],
    pigment.chestPaint, 29, 19, [look.pose === 'lie' ? -.37 : -.22, 0, 0]);

  const arm = new T.Group();
  let armBase = 0;
  const raisedSide = -pigment.flip;
  if (look.pose === 'paw') {
    armBase = raisedSide * .080;
    arm.position.set(armBase, .485, .198);
    arm.name = 'raised-paw';
    group.add(arm);
  }
  for (const side of [-1, 1]) {
    const isFloor = look.pose === 'lie' || look.pose === 'loaf';
    const isSit = look.pose === 'sit' || look.pose === 'paw';
    const legFront = pigment.leg(true, side), legBack = pigment.leg(false, side);
    const frontBatch:Batch=[],hindBatch:Batch=[];
    const frontX = (.102 + (width - 1) * .03) * side;
    const frontZ = isFloor ? look.pose === 'lie' ? .398 : .276 : look.pose === 'stand' ? .242 : .238;
    const pawY = .053;
    const pawSize: V = [.090 + fluff * .012, .060, isFloor ? .122 : .102];
    const addToes = (target: Batch, x: number, y: number, z: number, scale: V, pawPaint: Pigment) => {
      const toeColor: Pigment = (u, v, w, px, py, pz, out) => pawPaint(u, v, w, px, py, pz, out);
      for (const finger of [-1, 0, 1]) {
        ellipsoid(target, [x + finger * scale[0] * .34, y - .002, z + scale[2] * .60],
          [scale[0] * (finger === 0 ? .37 : .32), scale[1] * .78, scale[2] * (finger === 0 ? .34 : .31)], toeColor, 13, 8);
      }
    };
    if (look.pose === 'paw' && side === -pigment.flip) {
      const lifted: Batch = [], leg = pigment.leg(true, side, .31);
      ellipsoid(lifted, [0, -.071, .014], [.064, .114, .067], leg, 21, 14, [.59, 0, -.08 * side]);
      ellipsoid(lifted, [side * .005, -.137, .085], [.063, .083, .067], leg, 21, 14, [.43, 0, -.06 * side]);
      ellipsoid(lifted, [side * .006, -.175, .139], [.081, .056, .075], leg, 23, 15, [.25, 0, 0]);
      // The raised front paw points forward, with discreet pads underneath.
      ellipsoid(lifted, [side * .006, -.205, .199], [.039, .011, .038], flat(p.nose.clone().multiplyScalar(.74)), 14, 8);
      for (let i = -1; i <= 1; i++)
        ellipsoid(lifted, [side * .006 + i * .026, -.202, .227 - Math.abs(i) * .006], [.012, .009, .013],
          flat(p.nose), 10, 7);
      mount(arm, lifted, material, 'front-leg-raised');
    } else {
      if (isFloor) {
        ellipsoid(frontBatch, [frontX, .102, frontZ - .080], [.090, .085, .174], legFront, 23, 14,
          [look.pose === 'lie' ? .13 : -.22, 0, side * .10]);
      } else {
        ellipsoid(frontBatch, [frontX, look.pose === 'stand' ? .232 : .214, frontZ - .042],
          [.079, look.pose === 'stand' ? .194 : .177, .081], legFront, 22, 15, [.14, 0, side * .033],
          (u, v, w) => [u * mix(.77, 1.20, (v + 1) * .5), v, w * (1 + v * .16)]);
      }
      ellipsoid(frontBatch, [frontX, pawY, frontZ], pawSize, legFront, 22, 14);
      addToes(frontBatch, frontX, pawY, frontZ, pawSize, legFront);
    }

    const haunchX = side * (isSit ? .161 : .140) * width;
    const haunchZ = isSit ? -.144 : look.pose === 'stand' ? -.356 : -.318;
    if (isSit) {
      ellipsoid(hindBatch, [haunchX, .197, haunchZ], [.127, .164, .170], legBack, 24, 16,
        [-.23, -side * .23, side * .07], (u, v, w) => [u * (1 - .16 * v), v, w]);
      ellipsoid(hindBatch, [haunchX + side * .020, .052, .023], [.082, .051, .105], legBack, 22, 14);
    } else if (look.pose === 'stand') {
      ellipsoid(hindBatch, [haunchX, .264, haunchZ], [.108, .151, .131], legBack, 21, 14, [-.31, 0, -.11 * side]);
      ellipsoid(hindBatch, [haunchX - .01 * side, .134, haunchZ - .041], [.067, .090, .074], legBack, 18, 12, [.27, 0, .07 * side]);
      ellipsoid(hindBatch, [haunchX, .051, haunchZ + .020], [.084, .058, .084], legBack, 19, 12);
    } else {
      ellipsoid(hindBatch, [haunchX, .132, haunchZ], [.123, .119, .148], pigment.body, 22, 14,
        [look.pose === 'lie' ? -.27 : -.12, side * .08, side * .10]);
      if (look.pose === 'lie' && side === pigment.flip) {
        ellipsoid(hindBatch, [haunchX + side * .039, .053, haunchZ + .097], [.075, .051, .126], legBack,
          18, 12, [0, side * .38, 0]);
      }
    }
    if(frontBatch.length){
      const pivotY=isFloor?.12:look.pose==='stand'?.36:.34;
      const pivotZ=isFloor?frontZ-.08:frontZ-.04;
      const name=side<0?'front-leg-left':'front-leg-right';
      const limb=mountLimb(group,frontBatch,material,name,[frontX,pivotY,pivotZ]);
      gaitLegs.push({group:limb,side,front:true,base:[frontX,pivotY,pivotZ]});
    }
    if(hindBatch.length){
      const pivotY=isSit?.20:isFloor?.14:.30;
      const pivotZ=isSit?haunchZ:isFloor?haunchZ:haunchZ-.04;
      const name=side<0?'hind-leg-left':'hind-leg-right';
      const limb=mountLimb(group,hindBatch,material,name,[haunchX,pivotY,pivotZ]);
      gaitLegs.push({group:limb,side,front:false,base:[haunchX,pivotY,pivotZ]});
    }
  }
  mount(group, body, material, 'coat-and-paws', true);

  const faceWidth = .232 * (.96 + rand(53) * .09);
  const faceHeight = .188 * (.96 + rand(54) * .09);
  const faceDepth = .186 * (.96 + rand(55) * .08);
  ellipsoid(face, [0, 0, -.008], [faceWidth, faceHeight, faceDepth], pigment.face, 54, 36, undefined,
    (u, v, w) => [u * ((v < 0 ? 1 + .19 * Math.sin(Math.PI * (-v)) : 1 - .10 * v) + .08 * fluff), v, w - .055 * v]);

  // Broad, low cheeks and a small rounded muzzle preserve a feline silhouette
  // while keeping the mouth and whisker roots visible in gameplay.
  const muzzleColor = pigment.lightLower || look.pattern === 'mask'
    ? p.light.clone().lerp(p.base, look.pattern === 'mask' ? .40 : .06)
    : p.base.clone().lerp(p.light, look.pattern === 'black' ? .17 : .61);
  const muzzleShadow = muzzleColor.clone().lerp(p.base, .23);
  const muzzle: Pigment = (u, v, w, x, y, z, out) => {
    out.copy(muzzleShadow).lerp(muzzleColor, .45 + .48 * fade(-.65, .84, w) + .07 * fade(-1, 1, v));
  };
  const muzzleZ = faceDepth * .72, noseZ = faceDepth * 1.08;
  const cheekPink = p.nose.clone().lerp(muzzleColor, .48);
  for (const side of [-1, 1]) {
    ellipsoid(face, [side * .151, -.061, faceDepth * .86], [.032, .014, .006],
      (u, v, w, x, y, z, out) => {
        const radius = u * u + v * v;
        out.copy(muzzleColor).lerp(cheekPink, fade(1.20, .30, radius) * .60);
      }, 21, 13);
    ellipsoid(face, [side * .060, -.060, muzzleZ], [.094, .064, .085], muzzle, 27, 18, [0, side * .10, side * .08]);
  }
  ellipsoid(face, [0, -.101, muzzleZ - .009], [.099, .057, .070], muzzle, 25, 18);
  const noseShape = new T.Shape();
  noseShape.moveTo(.043, .008);
  noseShape.bezierCurveTo(.032, .024, .013, .027, 0, .020);
  noseShape.bezierCurveTo(-.013, .027, -.032, .024, -.043, .008);
  noseShape.bezierCurveTo(-.047, -.005, -.026, -.010, -.016, -.023);
  noseShape.bezierCurveTo(-.006, -.035, .006, -.035, .016, -.023);
  noseShape.bezierCurveTo(.026, -.010, .047, -.005, .043, .008);
  dome(faceGloss, t => { const pt = noseShape.getPointAt(1 - t); return [pt.x, pt.y]; },
    [0, -.048, noseZ], .030, (r, x, y, out) => {
      out.copy(p.nose).lerp(p.nostril, fade(.4, .98, r) * .35);
      out.lerp(color('#f8b8ad'), fade(-.054, -.024, y) * .16);
    }, 24);
  for (const side of [-1, 1]) {
    ellipsoid(faceGloss, [side * .025, -.052, noseZ + .024], [.010, .004, .0035],
      flat(p.nostril), 10, 6, [0, side * .34, -side * .37]);
    stroke(faceGloss, [
      [0, -.072, noseZ + .012], [side * .012, -.085, noseZ + .022], [side * .029, -.093, noseZ + .015],
      [side * .049, -.090, noseZ + .006], [side * .066, -.078, noseZ - .002],
    ], .0037, mouthInk, 9, 5, .42);
    const whiskerDark = p.eyeliner.clone().lerp(muzzleColor, .38);
    for (let i = 0; i < 3; i++) {
      const start = .101 + .010 * i, y = -.048 - .015 * i;
      const length = .176 + rand(65 + i) * .044 - .016 * i;
      const z = muzzleZ + .056 - i * .006;
      ellipsoid(detail, [side * start, y, z - .002], [.0045, .0043, .0052], flat(whiskerDark),
        8, 6, [0, side * .45, 0]);
      stroke(detail, [[side * (start + .007), y, z],
        [side * .136, y + .005 - i * .008, muzzleZ + .068],
        [side * .165, y + .008 - i * .016, muzzleZ + .066 - i * .005],
        [side * length, y + .013 - i * .021, muzzleZ + .051 - i * .009]],
      .0027 - i * .0002, flat(p.whisker), 8, 5, .16);
    }
  }
  mount(head, face, material, 'fur-and-muzzle', true);
  mount(head, faceGloss, shiny, 'nose-and-mouth');
  mount(head, detail, material, 'whiskers');

  const eyes: { open: T.Group; closed: T.Group }[] = [];
  const ears: { group: T.Group; roll: number; yaw: number }[] = [];
  for (const side of [-1, 1]) {
    const earOuter = look.pattern === 'white-tail' || look.pattern === 'white' ? p.light
      : look.pattern === 'mask' ? p.gray
        : look.pattern === 'calico' ? side === pigment.flip ? p.orange : p.dark : p.base;
    const earInner = color('#c58b88').lerp(earOuter, look.pattern === 'black' ? .58 : .25);
    const edge = earOuter.clone().lerp(p.dark, .18);
    const ear = earMesh(side, .080 + rand(74 + side) * .014, (rand(76 + side) - .5) * .026,
      earOuter, earInner, edge);
    const earX = (faceWidth * .68 + rand(75 + side) * .006) * side;
    const roll = -side * (.035 + rand(78 + side) * .085);
    const earYaw = side * (.018 + rand(80 + side) * .095);
    const earAngle = look.pose === 'loaf' ? -.05 : -.09;
    ear.group.position.set(earX, faceHeight * .74, -.022 + rand(82 + side) * .008);
    ear.group.rotation.set(earAngle, earYaw, roll);
    mount(ear.group, ear.batch, material, 'outer-and-inner-ear', true);
    head.add(ear.group);
    ears.push({ group: ear.group, roll, yaw: earYaw });

    const eye = new T.Group();
    eye.position.set(side * faceWidth * .445, .024 + rand(71) * .012, faceDepth * .807);
    const eyePitch = .020 + (rand(69) - .5) * .045;
    eye.rotation.set(-eyePitch, side * .24, side * (.045 + (rand(67) - .5) * .06));
    head.add(eye);
    const open = new T.Group(), closed = new T.Group();
    eye.add(open, closed);
    const outerEye: Batch = [], lens: Batch = [], eyelid: Batch = [];
    const eyeW = .060 + rand(59) * .005;
    const eyeH = .044 + rand(61) * .005;
    const eyeContour = (t: number, r = 1): [number, number] => {
      const a = t * Math.PI * 2, cos = Math.cos(a), sin = Math.sin(a);
      return [eyeW * cos * r, eyeH * sin * mix(.64, 1, Math.sin(a) ** 2) * r + side * cos * .003];
    };
    const sclera = p.iris.clone().lerp(color('#f0dfbd'), .62);
    dome(outerEye, eyeContour, [0, 0, -.007], .036, (r, _x, _y, out) => {
      out.copy(p.eyeliner).lerp(p.base, fade(.81, 1, r) * .34);
    }, 28, false, [0, .40, .75, 1]);
    dome(lens, t => eyeContour(t, .87), [0, 0, .0045], .030, (r, x, y, out) => {
      out.copy(sclera).lerp(p.eyeliner, fade(.57, 1, r) * .26 + fade(-.004, eyeH, y) * .10);
    }, 32, false, [0, .34, .60, .85, 1]);
    const pupilWidth = .0105 + rand(62) * .0018;
    const pupilHeight = eyeH * (.60 + rand(63) * .05);
    const irisX = -side * .004 + (rand(68) - .5) * .006;
    const irisW = .038 + rand(60) * .004;
    const irisH = eyeH * .83;
    const irisCenter: V = [irisX, .001, .0280];
    const amber = p.iris.clone().lerp(color('#c58447'), .27);
    const pupilBlack = color('#130e18');
    dome(lens, t => [irisW * Math.cos(t * Math.PI * 2), irisH * Math.sin(t * Math.PI * 2)],
      irisCenter, .014, (r, x, y, out) => {
        const az = Math.atan2(y, x - irisX);
        const fibers = .035 * (Math.cos(20 * az + 9 * r) + Math.sin(27 * az - 3 * r));
        out.copy(p.iris).lerp(amber, fade(.37, .68, r) * .48 + fibers);
        out.lerp(p.eyeliner, fade(.74, 1, r) * .53);
        const pupilRadius = Math.hypot((x - irisX) / pupilWidth, (y - .001) / pupilHeight);
        out.lerp(pupilBlack, 1 - fade(.78, 1.12, pupilRadius));
      }, 44, false, [0, .18, .33, .47, .60, .73, .86, 1]);
    const shineMain = color('#fff4dc'), shineFaint = p.iris.clone().lerp(color('#fff3df'), .52);
    ellipsoid(lens, [irisX - .014, .016, .037], [.0085, .0080, .0025], flat(shineMain), 13, 8);
    ellipsoid(lens, [irisX + .015, -.011, .034], [.0038, .0034, .0019], flat(shineFaint), 10, 7);
    stroke(eyelid, [[-eyeW, -.003 * side, .010], [-eyeW * .51, -.010, .040], [0, -.014, .055],
      [eyeW * .50, -.010, .039], [eyeW, .003 * side, .010]],
      .0055, ink, 12, 6, .50);
    mount(open, outerEye, material, 'eye-rim');
    mount(open, lens, shiny, 'iris-and-pupil');
    mount(closed, eyelid, material, 'closed-eyelid');
    closed.visible = false;
    eyes.push({ open, closed });
  }

  const tailSign = rand(27) > .43 ? 1 : -1;
  const tailRoot: V = [anatomy.tail[0][0] * tailSign, anatomy.tail[0][1], anatomy.tail[0][2]];
  const tail = buildTail(group, anatomy.tail.map(([x, y, z], i) => {
    const shortening = i === 0 ? 1 : .78;
    return [tailRoot[0] + (x - tailRoot[0]) * shortening * tailSign * (.89 + rand(30) * .21),
      tailRoot[1] + (y - tailRoot[1]) * shortening + .026 * rand(31) * (y > .12 ? 1 : 0),
      tailRoot[2] + (z - tailRoot[2]) * shortening];
  }), fluff, pigment.tail, material);
  const seedPhase = rand(86) * Math.PI * 2;
  const blinkEvery = 4.0 + rand(84) * 5.6;
  const initial = rand(88) * blinkEvery;
  let feeding = 0;
  let feedingElapsed = 0;
  let petting = 0;
  let pettingElapsed = 0;
  let pettingLeanX = 0;
  let pettingLeanZ = 1;
  let treating = 0;
  let treatingElapsed = 0;
  let treatingLeanX = 0;
  let treatingLeanZ = 1;
  let happyWagPhase = 0;
  let walking = 0;
  let walkingTarget = 0;
  let lastMotionTime = 0;
  let crouching = 0;
  const sm = (a: number, b: number, v: number) => {
    const t = T.MathUtils.clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  function update(time: number, reduced: boolean) {
    const cycle = time * 1.18 + seedPhase;
    const dt = T.MathUtils.clamp(time-lastMotionTime,0,.1);
    lastMotionTime=time;
    walking += ((reduced?0:walkingTarget)-walking)*(1-Math.exp(-dt*11));
    if(reduced)walking=0;
    const amp = reduced ? .45 : 1;
    const feedE = feedingElapsed;
    // 与 GLB 猫咪共享同一套喂食时间线：嗅闻 → 埋头 → 咀嚼 → 舔嘴抬头 → 开心蹦跳
    const sniff = feeding * sm(0, .15, feedE) * (1 - sm(.42, .6, feedE));
    const dive = feeding * sm(.46, .72, feedE) * (1 - sm(1.70, 1.96, feedE));
    const chew = sm(.70, .82, feedE) * (1 - sm(1.60, 1.76, feedE));
    const munch = Math.sin((feedE - .70) * Math.PI * 2 * 4.4) * chew * dive;
    const lift = feeding * sm(1.70, 1.92, feedE) * (1 - sm(2.04, 2.18, feedE));
    const lick = feeding * sm(1.74, 1.82, feedE) * (1 - sm(1.96, 2.06, feedE));
    const feedHappy = feeding > 0 ? Math.max(0, Math.sin(sm(1.76, 2.26, feedE) * Math.PI)) : 0;
    const petEnv = petting > 0 ? sm(0, .22, pettingElapsed) * (1 - sm(1.36, 1.65, pettingElapsed)) * amp : 0;
    // 猫条：凑近嗅舔，仰头看着递到面前的猫条，一边舔一边眯眼打呼噜（可循环播放）
    const treatE = treatingElapsed;
    const treatEnv = treating > 0 ? sm(0, .22, treatE) * treating * amp : 0;
    const treatLick = Math.sin(treatE * Math.PI * 2 * 3.1);
    happyWagPhase += dt * (13.5 * petting + 7.2 * treatEnv / Math.max(.001, amp));
    const bounce = feedHappy * Math.abs(Math.sin((feedE - 1.98) * Math.PI * 2 * 2.2));
    const petBounce = petEnv * Math.abs(Math.sin(pettingElapsed * Math.PI * 2 * 2.2));
    const treatBounce = treatEnv * Math.abs(Math.sin(treatE * Math.PI * 2 * 1.9));
    // 埋头吃饭时整只猫跟着压低下蹲（脚掌贴地，靠挤压而不是抬脚）
    const feedY = 1 - sniff * .015 - dive * .10 + munch * .016 + feedHappy * .02;
    const petY = 1 - petEnv * .05 - petEnv * .014 * Math.sin(pettingElapsed * 6.4);
    group.scale.set(
      look.size * (1 + petting * .035 + dive * .035 + feedHappy * .012 + treatEnv * .012),
      look.size * (1 - crouching * .30) * feedY * petY * (1 + treatEnv * .022),
      look.size * (1 + crouching * .055 + petting * .035 + dive * .02 + feedHappy * .012 + treatEnv * .02));
    group.position.y = (walking && !reduced ? Math.sin(cycle * 7.4) * .013 * walking : 0)
      + bounce * .032 + petBounce * .009 + treatBounce * .011;
    const stridePhase=cycle*7.4;
    for(const leg of gaitLegs){
      const order=leg.front?(leg.side<0?0:2):(leg.side<0?1:3);
      const progress=((stridePhase/(2*Math.PI)+order*.25)%1+1)%1;
      let footZ=0,lift=0,swing=0;
      if(progress<.62){
        const u=progress/.62;
        const ease=u*u*(3-2*u);
        footZ=.135-.270*ease;
      }else{
        const u=(progress-.62)/.38;
        const ease=u*u*(3-2*u);
        footZ=-.135+.270*ease;
        lift=Math.sin(Math.PI*u)*.064;
        swing=Math.sin(Math.PI*u);
      }
      const amount=walking*(1-crouching*.38);
      leg.group.position.set(leg.base[0],leg.base[1]+lift*amount,leg.base[2]+footZ*amount);
      leg.group.rotation.x=-swing*.28*amount;
      leg.group.rotation.z=leg.side*.025*Math.sin(stridePhase+order*Math.PI/2)*amount;
    }
    const phase = cycle;
    const move = reduced ? 0 : 1;
    const feedPitch = sniff * (.22 + .05 * Math.sin(feedE * 30)) + dive * (.95 + .10 * munch) - lift * .10 + feedHappy * .06;
    const feedRoll = dive * .04 * Math.sin((feedE - .70) * Math.PI * 2 * 2.2) * chew
      + lick * .17 * Math.sin((feedE - 1.74) * Math.PI * 2 * 5)
      + feedHappy * .07 * Math.sin(feedE * 10);
    const lickYaw = lick * .07 * Math.sin((feedE - 1.74) * Math.PI * 2 * 5 + 1.3);
    head.rotation.y = yaw + Math.sin(phase * .48) * .045 * move + petEnv * pettingLeanX * .26 + lickYaw
      + treatEnv * (treatingLeanX * .16 + .05 * treatLick);
    head.rotation.x = anatomy.pitch + Math.sin(phase * .70) * .024 * move
      - feedPitch + petEnv * pettingLeanZ * .12
      + treatEnv * (.30 + .06 * Math.sin(treatE * Math.PI * 2 * 6.2) + treatingLeanZ * .07);
    head.rotation.z = tilt + Math.cos(phase * .42) * .024 * move
      + petEnv * (pettingLeanX * .30 + .07 * Math.sin(pettingElapsed * 6.4)) + feedRoll
      + treatEnv * (treatingLeanX * .28 + .075 * treatLick);
    head.position.set(
      anatomy.head[0] + petEnv * pettingLeanX * .02 + treatEnv * treatingLeanX * .02,
      anatomy.head[1] + Math.sin(phase * 1.3) * .006 * move - sniff * .012 - dive * (.115 + .022 * munch) + lift * .012 - petEnv * .012 + feedHappy * .01
        + treatEnv * (.022 + .006 * treatLick),
      anatomy.head[2] + sniff * .02 + dive * (.075 + .024 * munch) + petEnv * pettingLeanZ * .02 + treatEnv * treatingLeanZ * .05);
    const t = ((time + initial) % blinkEvery + blinkEvery) % blinkEvery;
    const blink = reduced ? 0 : (t <= .22 ? Math.sin(Math.PI * t / .22) ** 2 : 0);
    const happyEyes = petEnv > .25 || feedHappy > .35 || dive * chew > .55 || treatEnv > .3;
    for (const eye of eyes) {
      if (happyEyes) {
        eye.open.visible = false;
        eye.closed.visible = true;
        continue;
      }
      eye.open.visible = blink < .88;
      eye.open.scale.y = Math.max(.10, 1 - blink);
      eye.closed.visible = blink >= .88;
    }
    for (let i = 0; i < ears.length; i++) {
      const e = ears[i];
      const twitch = Math.max(0, Math.sin(phase * .93 + i * 2.8)) ** 20 * move;
      const flatten = petEnv * .16 + dive * .13 + sniff * .05 + treatEnv * .11;
      e.group.rotation.z = e.roll + (i === 0 ? -.155 : .155) * (twitch + flatten);
      e.group.rotation.y = e.yaw + (i === 0 ? .13 : -.13) * twitch;
    }
    if (look.pose === 'paw') arm.rotation.x = -.16 + Math.sin(phase * 1.2) * .12 * move;
    tail(phase + happyWagPhase, move * (1 + walking * .28) + petEnv * .9 + feedHappy * .45 + dive * .28 + sniff * .14 + treatEnv * .8);
  }

  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    group.traverse(node => {
      if (node instanceof T.Mesh) node.geometry.dispose();
    });
    material.dispose();
    shiny.dispose();
  }

  return {
    group,
    update,
    setFeeding(amount: number, elapsed = 0) {
      feeding = T.MathUtils.clamp(amount, 0, 1);
      feedingElapsed = feeding > 0 ? elapsed : 0;
    },
    setPetting(amount: number, elapsed = 0, dirX = 0, dirZ = 1) {
      petting = T.MathUtils.clamp(amount, 0, 1);
      pettingElapsed = petting > 0 ? elapsed : 0;
      const len = Math.hypot(dirX, dirZ) || 1;
      pettingLeanX = dirX / len;
      pettingLeanZ = dirZ / len;
    },
    setTreating(amount: number, elapsed = 0, dirX = 0, dirZ = 1) {
      treating = T.MathUtils.clamp(amount, 0, 1);
      treatingElapsed = treating > 0 ? elapsed : 0;
      const len = Math.hypot(dirX, dirZ) || 1;
      treatingLeanX = dirX / len;
      treatingLeanZ = dirZ / len;
    },
    setWalking(amount: number) { walkingTarget = T.MathUtils.clamp(amount, 0, 1); },
    setCrouching(amount: number) { crouching = T.MathUtils.clamp(amount, 0, 1); },
    dispose,
  };
}
