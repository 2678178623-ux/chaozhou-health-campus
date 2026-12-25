import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { DormMaterials } from './textures';

/** 宿舍内可以拿在手里/摆在桌上的小物件，全部由基础几何拼成。 */

export function shadowAll(object: THREE.Object3D, cast = true, receive = true) {
  object.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
  return object;
}

export function rbox(w: number, h: number, d: number, r: number, mat: THREE.Material, seg = 3) {
  const geometry = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 0.0005, h / 2 - 0.0005, d / 2 - 0.0005));
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function box(w: number, h: number, d: number, mat: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function cyl(rTop: number, rBottom: number, h: number, mat: THREE.Material, seg = 18, open = false) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg, 1, open), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function tubeBetween(a: THREE.Vector3, b: THREE.Vector3, radius: number, mat: THREE.Material, seg = 10) {
  const dir = b.clone().sub(a);
  const length = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, seg), mat);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** 米白色弯木椅：浅木座面 + 弧形靠背 + 米白钢管架 */
export function createChair(m: DormMaterials) {
  const g = new THREE.Group();
  g.name = 'chair';
  const seat = rbox(0.4, 0.034, 0.37, 0.03, m.chairSeat, 4);
  seat.position.set(0, 0.455, 0);
  g.add(seat);
  const seatUnder = box(0.34, 0.03, 0.31, m.cream);
  seatUnder.position.set(0, 0.43, 0);
  g.add(seatUnder);
  // 四条腿（前腿略外撇）
  const legs: [number, number, number, number][] = [
    [-0.165, -0.155, -0.185, -0.165],
    [0.165, -0.155, 0.185, -0.165],
    [-0.165, 0.16, -0.18, 0.19],
    [0.165, 0.16, 0.18, 0.19],
  ];
  for (const [x0, z0, x1, z1] of legs) {
    g.add(tubeBetween(new THREE.Vector3(x0, 0.02, z0), new THREE.Vector3(x1, 0.44, z1), 0.0135, m.cream, 10));
  }
  // 下部横撑
  g.add(tubeBetween(new THREE.Vector3(-0.165, 0.17, -0.158), new THREE.Vector3(0.165, 0.17, -0.158), 0.0095, m.cream));
  g.add(tubeBetween(new THREE.Vector3(-0.165, 0.17, 0.168), new THREE.Vector3(0.165, 0.17, 0.168), 0.0095, m.cream));
  g.add(tubeBetween(new THREE.Vector3(-0.166, 0.26, -0.16), new THREE.Vector3(-0.168, 0.26, 0.175), 0.009, m.cream));
  g.add(tubeBetween(new THREE.Vector3(0.166, 0.26, -0.16), new THREE.Vector3(0.168, 0.26, 0.175), 0.009, m.cream));
  // 靠背立柱
  g.add(tubeBetween(new THREE.Vector3(-0.168, 0.44, 0.185), new THREE.Vector3(-0.168, 0.84, 0.222), 0.0135, m.cream, 10));
  g.add(tubeBetween(new THREE.Vector3(0.168, 0.44, 0.185), new THREE.Vector3(0.168, 0.84, 0.222), 0.0135, m.cream, 10));
  const back = rbox(0.39, 0.26, 0.028, 0.032, m.chairSeat, 5);
  back.position.set(0, 0.76, 0.2);
  back.rotation.x = -0.1;
  g.add(back);
  // 靠背上的两道浅压线
  for (const y of [0.7, 0.82]) {
    const rib = box(0.31, 0.008, 0.008, m.creamSoft);
    rib.position.set(0, y, 0.218 + (y - 0.76) * 0.1);
    rib.rotation.x = -0.1;
    g.add(rib);
  }
  return g;
}

export function createOrangeBottle(m: DormMaterials) {
  const g = new THREE.Group();
  const body = cyl(0.034, 0.037, 0.22, m.orangeLiquid, 18);
  body.position.y = 0.115;
  body.castShadow = true;
  g.add(body);
  const label = cyl(0.0378, 0.0385, 0.07, m.paper, 18, true);
  label.position.y = 0.124;
  g.add(label);
  // 标签上的橙色小条
  const mark = cyl(0.0388, 0.0388, 0.018, m.red, 18, true);
  mark.position.y = 0.126;
  g.add(mark);
  const neck = cyl(0.022, 0.033, 0.045, m.orangeLiquid, 16);
  neck.position.y = 0.248;
  g.add(neck);
  const cap = cyl(0.024, 0.024, 0.03, m.red, 16);
  cap.position.y = 0.284;
  g.add(cap);
  // 瓶颈塑料环
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.004, 6, 16), m.red);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.268;
  g.add(ring);
  return shadowAll(g);
}

export function createSmallBottle(m: DormMaterials, capMat: THREE.Material, liquidMat: THREE.Material = m.amberGlass) {
  const g = new THREE.Group();
  const body = cyl(0.028, 0.031, 0.16, liquidMat, 16);
  body.position.y = 0.08;
  g.add(body);
  const label = cyl(0.0318, 0.0322, 0.06, m.paper, 16, true);
  label.position.y = 0.09;
  g.add(label);
  const cap = cyl(0.022, 0.022, 0.028, capMat, 16);
  cap.position.y = 0.172;
  g.add(cap);
  return shadowAll(g);
}

export function createBook(m: DormMaterials, cover: THREE.Material, w = 0.165, h = 0.024, d = 0.235) {
  const g = new THREE.Group();
  const pages = box(w - 0.012, h - 0.006, d - 0.012, m.paper);
  g.add(pages);
  const top = box(w, h * 0.22, d, cover);
  top.position.y = h / 2 - h * 0.11;
  g.add(top);
  const bottom = box(w, h * 0.2, d, cover);
  bottom.position.y = -h / 2 + h * 0.1;
  g.add(bottom);
  const spine = box(w, h, 0.012, cover);
  spine.position.z = -d / 2 + 0.006;
  g.add(spine);
  return shadowAll(g);
}

export function createPaperSheet(m: DormMaterials, w: number, d: number, material: THREE.Material = m.paper) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  return mesh;
}

/** 圆形木团扇：浅木扇面 + 深一点的扇骨圈 + 短柄，平放在书桌上 */
export function createRoundFan(m: DormMaterials) {
  const g = new THREE.Group();
  const face = cyl(0.142, 0.142, 0.011, m.chairSeat, 28);
  face.position.y = 0.02;
  g.add(face);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.137, 0.009, 8, 32), m.oakDark);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.027;
  g.add(rim);
  const inner = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.004, 6, 28), m.oakDark);
  inner.rotation.x = Math.PI / 2;
  inner.position.y = 0.0275;
  g.add(inner);
  const handle = rbox(0.036, 0.014, 0.16, 0.012, m.oakDark);
  handle.position.set(0, 0.022, 0.205);
  g.add(handle);
  const pin = cyl(0.008, 0.008, 0.018, m.steel, 10);
  pin.position.set(0, 0.028, 0.272);
  g.add(pin);
  return shadowAll(g);
}

export function createRedTin(m: DormMaterials) {
  const g = new THREE.Group();
  const body = rbox(0.23, 0.075, 0.15, 0.018, m.redLabel, 3);
  body.position.y = 0.038;
  g.add(body);
  const lid = rbox(0.236, 0.022, 0.156, 0.014, m.red, 3);
  lid.position.y = 0.075;
  g.add(lid);
  const plate = box(0.09, 0.04, 0.006, m.gold);
  plate.position.set(-0.04, 0.05, 0.079);
  g.add(plate);
  const plate2 = box(0.055, 0.028, 0.006, m.paper);
  plate2.position.set(0.045, 0.05, 0.079);
  g.add(plate2);
  return shadowAll(g);
}

export function createDumbbell(m: DormMaterials) {
  const g = new THREE.Group();
  const bar = cyl(0.02, 0.02, 0.22, m.whitePlastic, 14);
  bar.rotation.z = Math.PI / 2;
  bar.position.y = 0.07;
  g.add(bar);
  for (const side of [-1, 1]) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.062, 18, 14), m.whitePlastic);
    ball.position.set(side * 0.12, 0.07, 0);
    ball.castShadow = true;
    ball.receiveShadow = true;
    g.add(ball);
  }
  return g;
}

export function createCooker(m: DormMaterials) {
  const g = new THREE.Group();
  const body = cyl(0.086, 0.092, 0.135, m.appliance, 24);
  body.position.y = 0.068;
  g.add(body);
  const lid = cyl(0.078, 0.086, 0.02, m.whitePlastic, 24);
  lid.position.y = 0.143;
  g.add(lid);
  const knob = rbox(0.075, 0.022, 0.026, 0.01, m.black, 3);
  knob.position.y = 0.157;
  g.add(knob);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.008, 8, 16, Math.PI), m.whitePlastic);
  handle.position.set(0, 0.185, -0.008);
  handle.rotation.y = Math.PI / 2;
  g.add(handle);
  const dot = cyl(0.007, 0.007, 0.004, m.red, 10);
  dot.rotation.x = Math.PI / 2;
  dot.position.set(0.03, 0.07, 0.091);
  g.add(dot);
  return shadowAll(g);
}

export function createJar(m: DormMaterials, lidMat: THREE.Material = m.red) {
  const g = new THREE.Group();
  const body = cyl(0.042, 0.042, 0.1, m.amberGlass, 16);
  body.position.y = 0.05;
  g.add(body);
  const cap = cyl(0.044, 0.044, 0.026, lidMat, 16);
  cap.position.y = 0.112;
  g.add(cap);
  return shadowAll(g);
}

export function createSpray(m: DormMaterials, bodyMat: THREE.Material) {
  const g = new THREE.Group();
  const body = cyl(0.026, 0.028, 0.17, bodyMat, 14);
  body.position.y = 0.085;
  g.add(body);
  const cap = cyl(0.024, 0.024, 0.035, m.paper, 14);
  cap.position.y = 0.19;
  g.add(cap);
  return shadowAll(g);
}

/** 布团/衣物堆：把二十面体揉皱一点，用来做白衬衫、书包或叠起来的衣服 */
export function createClothBlob(m: DormMaterials, mat: THREE.Material, sx: number, sy: number, sz: number, seed = 1) {
  const geometry = new THREE.IcosahedronGeometry(1, 2);
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const k = 1 + 0.12 * Math.sin(x * 5.1 + seed) + 0.1 * Math.sin(y * 7.3 + seed * 2.1) + 0.08 * Math.cos(z * 6.2 + seed * 0.7);
    pos.setXYZ(i, x * k * sx, y * k * sy, z * k * sz);
  }
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function createSuitcase(m: DormMaterials, h: number, w: number, d: number, mat: THREE.Material) {
  const g = new THREE.Group();
  const body = rbox(w, h, d, 0.045, mat, 4);
  body.position.y = h / 2;
  g.add(body);
  // 三条横向压筋
  for (let i = 0; i < 3; i++) {
    const ridge = rbox(w * 0.84, h * 0.035, 0.018, 0.008, m.black, 2);
    ridge.material = mat;
    ridge.position.set(0, h * (0.28 + i * 0.2), d / 2 + 0.004);
    g.add(ridge);
  }
  // 顶部提手
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 8, 14, Math.PI), m.black);
  handle.position.set(0, h + 0.005, 0);
  g.add(handle);
  for (const side of [-1, 1]) {
    const wheel = cyl(0.035, 0.035, 0.03, m.black, 16);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(side * (w / 2 - 0.06), 0.035, -d / 2 + 0.03);
    g.add(wheel);
  }
  // 侧面拉链线
  const zip = box(w * 0.06, h * 0.82, 0.006, m.black);
  zip.position.set(w / 2 - 0.018, h / 2, d / 2 + 0.002);
  g.add(zip);
  return shadowAll(g);
}

export function createCardboardBox(m: DormMaterials, w: number, h: number, d: number, tape = true) {
  const g = new THREE.Group();
  const body = box(w, h, d, m.cardboard);
  body.position.y = h / 2;
  g.add(body);
  if (tape) {
    const topTape = box(0.055, 0.005, d + 0.004, m.tape);
    topTape.position.set(0, h + 0.003, 0);
    g.add(topTape);
    const frontTape = box(0.055, h * 0.35, 0.005, m.tape);
    frontTape.position.set(0, h * 0.825, d / 2 + 0.003);
    g.add(frontTape);
    // 封箱线
    const seam = box(w - 0.012, 0.003, 0.004, m.walnutDark);
    seam.position.set(0, h + 0.002, 0.001);
    g.add(seam);
  }
  return g;
}

/** 亮黄色安全帽，倒挂在床沿立柱上 */
export function createHelmet(m: DormMaterials) {
  const g = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.135, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.56), m.helmet);
  dome.material = m.helmet.clone();
  (dome.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  dome.castShadow = true;
  dome.receiveShadow = true;
  dome.position.y = 0.05;
  g.add(dome);
  // 帽檐
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.17, 0.018, 30), m.helmet);
  brim.position.y = 0.086;
  brim.castShadow = true;
  g.add(brim);
  // 帽顶加强筋
  for (const a of [-0.42, 0, 0.42]) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.012, 6, 22, Math.PI), m.helmet);
    rib.position.y = 0.05;
    rib.rotation.y = Math.PI / 2;
    rib.rotation.z = a;
    g.add(rib);
  }
  // 下巴带
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.007, 5, 18, Math.PI * 1.2), m.black);
  strap.position.set(0, -0.02, 0.02);
  strap.rotation.x = 0.6;
  g.add(strap);
  return shadowAll(g);
}

/** 搭在床沿护栏上的亮黄色外套/毛巾：带褶皱的垂坠面片 + 室内一侧的翻折 */
export function createYellowCloth(m: DormMaterials, width = 0.4, drop = 0.5) {
  const g = new THREE.Group();
  const geom = new THREE.PlaneGeometry(width, drop, 14, 12);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const v = (0.5 - y / drop) * 0 + (y / drop + 0.5); // 0 bottom .. 1 top
    const fold = Math.sin(x * 24 + 1.4) * 0.022 + Math.sin(x * 41 + 0.4) * 0.011;
    const amp = 0.45 + 0.55 * (1 - v);
    pos.setZ(i, fold * amp);
    pos.setX(i, x + Math.sin(y * 9 + x * 13) * 0.012);
  }
  geom.computeVertexNormals();
  const cloth = new THREE.Mesh(geom, m.yellowCloth);
  cloth.castShadow = true;
  cloth.receiveShadow = true;
  cloth.position.set(0, -drop / 2 - 0.035, 0);
  g.add(cloth);
  // 搭在横杆上的卷边
  const top = rbox(width + 0.01, 0.075, 0.078, 0.03, m.yellowCloth, 3);
  top.position.set(0, -0.008, 0.01);
  g.add(top);
  const inner = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.13, 10, 3), m.yellowCloth);
  const ipos = inner.geometry.attributes.position;
  for (let i = 0; i < ipos.count; i++) {
    ipos.setZ(i, Math.sin(ipos.getX(i) * 21) * 0.012);
  }
  inner.geometry.computeVertexNormals();
  inner.position.set(0, -0.04, 0.055);
  inner.castShadow = true;
  g.add(inner);
  return g;
}

/** 视频里那根青绿色折叠床栏板，斜靠在门口墙边 */
export function createTealBoard(m: DormMaterials) {
  const g = new THREE.Group();
  const panel = box(0.17, 1.72, 0.03, m.teal);
  panel.position.y = 0.86;
  g.add(panel);
  for (const y of [0.03, 1.69]) {
    const cap = box(0.18, 0.055, 0.04, m.black);
    cap.position.y = y;
    g.add(cap);
  }
  // 边框压条
  for (const x of [-0.074, 0.074]) {
    const rail = box(0.012, 1.64, 0.038, m.darkMetal);
    rail.position.set(x, 0.86, 0);
    g.add(rail);
  }
  return shadowAll(g);
}

/** 宿舍门锁：横向执手 + 底板 */
export function createDoorHandle(m: DormMaterials, leverSide = 1) {
  const g = new THREE.Group();
  const plate = rbox(0.045, 0.18, 0.016, 0.01, m.steel, 3);
  g.add(plate);
  const neck = cyl(0.015, 0.017, 0.055, m.chrome, 14);
  neck.rotation.x = Math.PI / 2;
  neck.position.z = 0.03;
  g.add(neck);
  const lever = rbox(0.13, 0.022, 0.022, 0.011, m.chrome, 3);
  lever.position.set(leverSide * 0.055, -0.012, 0.055);
  g.add(lever);
  return shadowAll(g);
}
