import * as THREE from 'three';

/* ============================================================================
   卡丁车道具模型（与校园已做好的武器外观保持一致）
   ----------------------------------------------------------------------------
   - 加特林 / 火箭发射器 / 火箭弹：按 campus-demolition.ts 的 createGatling、
     createLauncher、createRocket 原样复刻（配色、六管旋转枪管、金色环、青色发光、
     深蓝弹体 + 金色弹头），挂在卡丁车上按比例缩放。
   - 雪球：按 snowball-match.ts 的 IcosahedronGeometry(.17,1) + 白色冰蓝自发光复刻。
   - 道具箱：带「?」贴图的旋转发光方块；PIT 维修区：柏油维修道、PIT 停车格、
     龙门架招牌、轮胎堆与工具柜。
   ========================================================================== */

export type KartGatling = { group: THREE.Group; rotor: THREE.Group };

const std = (color: number | string, metalness: number, roughness: number, emissive?: number, emissiveIntensity = 0) =>
  new THREE.MeshStandardMaterial({
    color, metalness, roughness,
    ...(emissive != null ? { emissive, emissiveIntensity } : {}),
  });

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (g) draw(g);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** 与 campus-demolition.ts 的 createGatling 同款：六管旋转枪管 + 金色前环 + 弹鼓 + 青色指示灯 */
export function createKartGatling(): KartGatling {
  const model = new THREE.Group();
  model.name = 'kart-gatling';
  const mat = std('#455d70', .74, .28);
  const trim = std('#e1b34f', .58, .29, 0x68490f, .28);
  const glow = std('#4bd5df', .35, .25, 0x178594, 1.2);
  const dark = std('#213346', .76, .3);

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(.38, .42, .64), mat);
  receiver.position.set(0, 0, -.24); model.add(receiver);
  const rotor = new THREE.Group(); rotor.name = 'kart-gatling-rotor';
  const barrelGeometry = new THREE.CylinderGeometry(.052, .058, 1.43, 10);
  barrelGeometry.rotateX(Math.PI / 2);
  const frontGeometry = new THREE.CylinderGeometry(.3, .3, .13, 18);
  frontGeometry.rotateX(Math.PI / 2);
  const rearGeometry = new THREE.CylinderGeometry(.255, .255, .13, 18);
  rearGeometry.rotateX(Math.PI / 2);
  const frontRing = new THREE.Mesh(frontGeometry, trim); frontRing.position.z = .52; rotor.add(frontRing);
  const rearRing = new THREE.Mesh(rearGeometry, mat); rearRing.position.z = -.54; rotor.add(rearRing);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    const barrel = new THREE.Mesh(barrelGeometry, mat);
    barrel.position.set(Math.cos(a) * .185, Math.sin(a) * .185, 0);
    rotor.add(barrel);
  }
  rotor.position.set(0, .015, .14); model.add(rotor);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(.2, .36, .23), dark); grip.position.set(0, -.31, -.22); model.add(grip);
  const support = new THREE.Mesh(new THREE.BoxGeometry(.18, .27, .2), trim); support.position.set(.02, -.2, .42); model.add(support);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(.28, .28, .19, 16), mat);
  drum.rotation.z = Math.PI / 2; drum.position.set(-.3, -.025, -.27); model.add(drum);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(.17, .055, .16), glow); lamp.position.set(0, .225, -.25); model.add(lamp);
  return { group: model, rotor };
}

/** 与 campus-demolition.ts 的 createLauncher 同款：深蓝发射筒 + 青色环 + 瞄准具 */
export function createKartLauncher(): THREE.Group {
  const launcher = new THREE.Group();
  launcher.name = 'kart-rocket-launcher';
  const metal = std('#213346', .76, .3);
  const trim = std('#31b5ca', .48, .28, 0x126378, .44);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(.17, .2, 1.72, 12), metal);
  tube.rotation.x = Math.PI / 2; tube.position.z = .05; launcher.add(tube);
  for (const z of [-.74, .82]) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(.215, .215, .12, 12), trim);
    ring.rotation.x = Math.PI / 2; ring.position.z = z; launcher.add(ring);
  }
  const sight = new THREE.Mesh(new THREE.BoxGeometry(.12, .14, .28), trim); sight.position.set(0, .23, .12); launcher.add(sight);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(.19, .4, .22), metal); handle.position.set(0, -.25, -.2); launcher.add(handle);
  return launcher;
}

/** 与 campus-demolition.ts 的 createRocket 同款：深蓝弹体 + 金色弹头喷口 */
export function createKartRocket(): THREE.Group {
  const rocket = new THREE.Group();
  rocket.name = 'kart-rocket';
  const bodyGeo = new THREE.CylinderGeometry(.105, .15, .86, 10); bodyGeo.rotateX(Math.PI / 2);
  const noseGeo = new THREE.ConeGeometry(.15, .32, 10); noseGeo.rotateX(Math.PI / 2);
  const tailGeo = new THREE.ConeGeometry(.1, .24, 8); tailGeo.rotateX(-Math.PI / 2);
  const body = std('#26394c', .74, .28);
  const nose = std('#e7ae49', .54, .32, 0x6d260f, .35);
  rocket.add(new THREE.Mesh(bodyGeo, body));
  const tip = new THREE.Mesh(noseGeo, nose); tip.position.z = .56; rocket.add(tip);
  const exhaust = new THREE.Mesh(tailGeo, nose); exhaust.position.z = -.52; rocket.add(exhaust);
  return rocket;
}

/** 与 snowball-match.ts 同款雪球 */
export function createKartSnowball(): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(.17, 1),
    new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#9eddf2', emissiveIntensity: .22, roughness: .86 }),
  );
  mesh.name = 'kart-snowball';
  mesh.scale.setScalar(1.35);
  return mesh;
}

/** 赛道上的旋转问号道具箱 */
export function createKartItemBox(): THREE.Group {
  const box = new THREE.Group();
  box.name = 'kart-item-box';
  const tex = canvasTexture(128, 128, (g) => {
    g.fillStyle = '#10283e'; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#6de4ff'; g.lineWidth = 8; g.strokeRect(7, 7, 114, 114);
    g.fillStyle = '#ffd45c'; g.font = '900 92px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('?', 64, 68);
  });
  const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: '#2ba7c8', emissiveIntensity: .45, roughness: .3, metalness: .25 });
  const cube = new THREE.Mesh(new THREE.BoxGeometry(.9, .9, .9), mat);
  cube.castShadow = true; box.add(cube);
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(.78, .035, 6, 24),
    new THREE.MeshBasicMaterial({ color: 0x8de9ff, transparent: true, opacity: .72, depthWrite: false }),
  );
  halo.rotation.x = Math.PI / 2; halo.position.y = -.55; box.add(halo);
  return box;
}

/** PIT 维修区：柏油车道、停车格、龙门架招牌、轮胎堆与工具柜 */
export function createKartPitSet(pitX: number, z0: number, z1: number, halfW: number, y: number) {
  const group = new THREE.Group();
  group.name = 'kart-pit-lane';
  const len = z1 - z0, midZ = (z0 + z1) / 2;
  const asphalt = new THREE.Mesh(
    new THREE.PlaneGeometry(halfW * 2, len),
    new THREE.MeshStandardMaterial({ color: 0x2b323a, roughness: .94 }),
  );
  asphalt.rotation.x = -Math.PI / 2; asphalt.position.set(pitX, y, midZ); asphalt.receiveShadow = true; group.add(asphalt);

  const white = new THREE.MeshBasicMaterial({ color: 0xeef4f8 });
  for (const side of [-1, 1]) {
    for (let z = z0 + 1.5; z < z1 - 1; z += 3.8) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(.12, 1.9), white);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(pitX + side * (halfW - .18), y + .012, z);
      group.add(dash);
    }
  }

  // 停车格 + 地面 PIT 字样
  const boxTex = canvasTexture(256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    g.strokeStyle = '#ffd45c'; g.lineWidth = 14; g.strokeRect(10, 10, 236, 236);
    g.fillStyle = '#ffd45c'; g.font = '900 106px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('PIT', 128, 132);
  });
  const pitMark = new THREE.Mesh(
    new THREE.PlaneGeometry(halfW * 1.7, 7.5),
    new THREE.MeshBasicMaterial({ map: boxTex, transparent: true, depthWrite: false }),
  );
  pitMark.rotation.x = -Math.PI / 2; pitMark.position.set(pitX, y + .016, midZ + 2); group.add(pitMark);

  // 龙门架：两根立柱 + 横梁 + 招牌
  const steel = new THREE.MeshStandardMaterial({ color: 0x3a4856, metalness: .55, roughness: .4 });
  const signTex = canvasTexture(512, 128, (g) => {
    g.fillStyle = '#0c2133'; g.fillRect(0, 0, 512, 128);
    g.strokeStyle = '#ffd45c'; g.lineWidth = 8; g.strokeRect(6, 6, 500, 116);
    g.fillStyle = '#ffd45c'; g.font = '900 76px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('PIT STOP', 256, 68);
  });
  const gantryZ = z0 + 2;
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(.22, 4.2, .22), steel);
    post.position.set(pitX + side * (halfW + .15), y + 2.1, gantryZ); post.castShadow = true; group.add(post);
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(.14, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xffc93c, emissive: 0xff9a1e, emissiveIntensity: .9 }),
    );
    beacon.position.set(pitX + side * (halfW + .15), y + 4.3, gantryZ); group.add(beacon);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + .5, .26, .3), steel);
  beam.position.set(pitX, y + 4.1, gantryZ); group.add(beam);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, .85),
    new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide }),
  );
  sign.position.set(pitX, y + 3.55, gantryZ); group.add(sign);

  // 轮胎堆 + 工具柜（外侧）
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: .95 });
  const tx = pitX - halfW - .85;
  for (let i = 0; i < 3; i++) {
    const tire = new THREE.Mesh(new THREE.TorusGeometry(.34, .13, 8, 16), tireMat);
    tire.rotation.x = Math.PI / 2; tire.position.set(tx, y + .13 + i * .24, midZ - 2); tire.castShadow = true; group.add(tire);
  }
  const cab = new THREE.Mesh(new THREE.BoxGeometry(.7, 1.1, 1.3), new THREE.MeshStandardMaterial({ color: 0xd6402a, roughness: .55, metalness: .2 }));
  cab.position.set(tx, y + .55, midZ + 3.2); cab.castShadow = true; group.add(cab);
  const cabTop = new THREE.Mesh(new THREE.BoxGeometry(.74, .1, 1.34), steel);
  cabTop.position.set(tx, y + 1.12, midZ + 3.2); group.add(cabTop);
  return group;
}

/** 统一释放一组对象的几何体、材质与贴图 */
export function disposeGroup(root: THREE.Object3D) {
  root.removeFromParent();
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      geos.add(o.geometry);
      const m = o.material;
      (Array.isArray(m) ? m : [m]).forEach((mat) => mats.add(mat));
    }
  });
  mats.forEach((m) => {
    const mm = m as THREE.MeshStandardMaterial;
    if (mm.map) mm.map.dispose();
    m.dispose();
  });
  geos.forEach((g) => g.dispose());
  root.clear();
}
