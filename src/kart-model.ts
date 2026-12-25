import * as THREE from 'three';

/* ============================================================================
   卡丁车精模（移植自 WorkBuddy 完整版 game.js 的 buildKart）
   ----------------------------------------------------------------------------
   程序化拼装：车架、可喷漆鼻锥 / 侧箱 / 防火墙、号码牌与「小旋风」贴花、桶椅、
   发动机与双排气、转向柱与方向盘、驾驶员（赛车服 + 头盔 + 四肢）、四轮（前小后宽）。
   本地坐标：车头朝 -Z，原点在地面。
   ========================================================================== */

export type KartWheel = { pivot: THREE.Group; spin: THREE.Group; front: boolean; x: number; z: number; radius: number };
export type KartModel = {
  root: THREE.Group;
  roll: THREE.Group;
  wheels: KartWheel[];
  paintMats: THREE.MeshStandardMaterial[];
  dispose(): void;
};

function std(color: number, rough = 0.9, extra?: THREE.MeshStandardMaterialParameters) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra });
}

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

function box(parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, opt: { rx?: number; ry?: number; rz?: number } = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (opt.rx) m.rotation.x = opt.rx;
  if (opt.ry) m.rotation.y = opt.ry;
  if (opt.rz) m.rotation.z = opt.rz;
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}

function cyl(parent: THREE.Object3D, rTop: number, rBottom: number, h: number, seg: number, x: number, y: number, z: number, mat: THREE.Material, opt: { rx?: number; ry?: number; rz?: number } = {}) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), mat);
  m.position.set(x, y, z);
  if (opt.rx) m.rotation.x = opt.rx;
  if (opt.ry) m.rotation.y = opt.ry;
  if (opt.rz) m.rotation.z = opt.rz;
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}

export type KartModelOptions = { number?: string; suit?: number; stripe?: number };

export function createKartModel(paint = 0xffc93c, opts: KartModelOptions = {}): KartModel {
  const number = /^\d{1,2}$/.test(opts.number ?? '') ? opts.number! : '07';
  const suitColor = opts.suit ?? 0x22262e;
  const stripeColor = opts.stripe ?? 0xe14a2e;
  const root = new THREE.Group();
  root.name = 'campus-kart';
  const roll = new THREE.Group();
  root.add(roll);
  const paintMats: THREE.MeshStandardMaterial[] = [];
  const pm = (col: number) => { const m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.42, metalness: 0.12 }); paintMats.push(m); return m; };

  const M = {
    carbon: std(0x1b2026, 0.55, { metalness: 0.25 }),
    frame: std(0x2a3038, 0.5, { metalness: 0.45 }),
    chrome: std(0xcfd6dd, 0.25, { metalness: 0.35 }),
    steel: std(0x8b949e, 0.36, { metalness: 0.35 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.96, metalness: 0, side: THREE.DoubleSide }),
    white: std(0xf4f1e8, 0.42, { metalness: 0.05 }),
    suit: std(suitColor, 0.82),
    suitDark: std(new THREE.Color(suitColor).multiplyScalar(0.68).getHex(), 0.85),
    glove: std(0xf1ede2, 0.7),
    red: std(stripeColor, 0.45),
    neon: std(0xffb02e, 0.4, { emissive: 0xff9a1e, emissiveIntensity: 0.55 }),
    lens: new THREE.MeshStandardMaterial({ color: 0x0c1824, roughness: 0.12, metalness: 0.6 }),
    light: new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffc94a, emissiveIntensity: 0.75, roughness: 0.3 }),
  };

  // 侧视轮廓 (z,y) 沿 X 方向挤出成带倒角的实体
  function extX(pts: number[][], width: number, mat: THREE.Material, x = 0, bevel = 0.02) {
    const s = new THREE.Shape();
    s.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
    s.closePath();
    const b = bevel;
    const geo = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 2, steps: 1 });
    geo.translate(0, 0, -width / 2);
    geo.rotateY(-Math.PI / 2);
    const m = new THREE.Mesh(geo, mat);
    m.position.x = x; m.castShadow = true; m.receiveShadow = true;
    roll.add(m);
    return m;
  }
  // 两点间圆管（车架 / 排气管 / 手臂 / 腿）
  function tube(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, mat: THREE.Material, rB?: number) {
    const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz);
    const d = new THREE.Vector3().subVectors(b, a), len = d.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rB == null ? r : rB, r, len, 10), mat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    m.castShadow = true; roll.add(m);
    return m;
  }
  function ball(x: number, y: number, z: number, r: number, mat: THREE.Material, sx?: number, sy?: number, sz?: number) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat);
    m.position.set(x, y, z);
    if (sx) m.scale.set(sx, sy!, sz!);
    m.castShadow = true; roll.add(m);
    return m;
  }

  /* ---- 车架与底盘 ---- */
  box(roll, 1.06, 0.06, 2.16, 0, 0.205, 0, M.carbon);
  box(roll, 0.10, 0.11, 2.24, -0.40, 0.27, 0, M.frame);
  box(roll, 0.10, 0.11, 2.24, 0.40, 0.27, 0, M.frame);

  /* ---- 前鼻锥（可喷漆）+ 白色中线 + 前保险杠 + 前灯 ---- */
  extX([[-1.50, 0.30], [-1.52, 0.40], [-1.30, 0.505], [-0.72, 0.615], [-0.50, 0.63], [-0.45, 0.44], [-0.64, 0.30], [-1.12, 0.24]], 0.72, pm(paint), 0, 0.02);
  {
    const st = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.56), M.white);
    st.position.set(0, 0.593, -1.015); st.rotation.x = -Math.PI / 2 - 0.19; st.receiveShadow = true; roll.add(st);
  }
  tube(-0.68, 0.235, -1.60, 0.68, 0.235, -1.60, 0.042, M.chrome);
  tube(-0.62, 0.185, -1.56, 0.62, 0.185, -1.56, 0.034, M.frame);
  ball(-0.68, 0.235, -1.60, 0.056, M.carbon); ball(0.68, 0.235, -1.60, 0.056, M.carbon);
  for (const x of [-0.29, 0.29]) {
    cyl(roll, 0.06, 0.06, 0.05, 14, x, 0.43, -1.555, M.light, { rx: Math.PI / 2 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.012, 6, 16), M.chrome);
    ring.position.set(x, 0.43, -1.578); roll.add(ring);
  }

  /* ---- 车号牌 / 侧箱贴花 ---- */
  const plateTex = canvasTexture(256, 256, (g) => {
    g.fillStyle = '#f6f3ea'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#1c2229'; g.lineWidth = 16; g.strokeRect(8, 8, 240, 240);
    g.fillStyle = '#ffd45c'; g.fillRect(20, 206, 216, 26);
    g.fillStyle = '#d6402a'; g.font = '900 140px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(number, 128, 112);
  });
  const sideTex = canvasTexture(512, 160, (g) => {
    g.clearRect(0, 0, 512, 160);
    g.fillStyle = '#f6f3ea'; g.beginPath(); g.arc(84, 80, 62, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#1c2229'; g.lineWidth = 8; g.beginPath(); g.arc(84, 80, 58, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#d6402a'; g.font = '900 74px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(number, 84, 84);
    g.font = '900 74px "Microsoft YaHei","PingFang SC",sans-serif'; g.textAlign = 'left';
    g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = 'rgba(20,24,30,.9)'; g.strokeText('小旋风', 170, 72);
    g.fillStyle = '#f6f3ea'; g.fillText('小旋风', 170, 72);
    g.fillStyle = '#ffd45c'; g.fillRect(174, 116, 224, 10);
  });
  const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.5 });
  const sideMat = new THREE.MeshStandardMaterial({ map: sideTex, transparent: true, roughness: 0.55 });

  box(roll, 0.42, 0.28, 0.03, 0, 0.43, -1.55, M.white);
  const fp = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.27), plateMat);
  fp.position.set(0, 0.43, -1.567); fp.rotation.y = Math.PI; roll.add(fp);

  /* ---- 侧箱（可喷漆）+ 贴花 ---- */
  const podPts = [[-0.46, 0.24], [-0.50, 0.40], [-0.36, 0.52], [0.30, 0.54], [0.46, 0.46], [0.48, 0.24]];
  extX(podPts, 0.18, pm(paint), 0.63, 0.025);
  extX(podPts, 0.18, pm(paint), -0.63, 0.025);
  const sdR = new THREE.Mesh(new THREE.PlaneGeometry(0.60, 0.19), sideMat);
  sdR.position.set(0.752, 0.405, -0.04); sdR.rotation.y = Math.PI / 2; roll.add(sdR);
  const sdL = new THREE.Mesh(new THREE.PlaneGeometry(0.60, 0.19), sideMat);
  sdL.position.set(-0.752, 0.405, -0.04); sdL.rotation.y = -Math.PI / 2; roll.add(sdL);

  /* ---- 座椅（桶椅） ---- */
  box(roll, 0.52, 0.10, 0.50, 0, 0.49, 0.28, M.suitDark);
  box(roll, 0.52, 0.60, 0.11, 0, 0.84, 0.585, M.suitDark, { rx: -0.20 });
  box(roll, 0.08, 0.46, 0.20, -0.265, 0.82, 0.56, M.suitDark, { rx: -0.20 });
  box(roll, 0.08, 0.46, 0.20, 0.265, 0.82, 0.56, M.suitDark, { rx: -0.20 });
  box(roll, 0.30, 0.18, 0.10, 0, 1.20, 0.69, M.suitDark, { rx: -0.15 });

  /* ---- 发动机 / 排气 / 后保险杠 / 尾灯 ---- */
  box(roll, 0.62, 0.34, 0.06, 0, 0.62, 0.72, pm(paint));
  box(roll, 0.46, 0.30, 0.40, 0, 0.55, 0.93, M.frame);
  for (let f = 0; f < 4; f++) box(roll, 0.40, 0.028, 0.34, 0, 0.725 + f * 0.036, 0.93, M.steel);
  box(roll, 0.36, 0.06, 0.30, 0, 0.875, 0.93, M.steel);
  cyl(roll, 0.105, 0.105, 0.13, 14, 0, 0.955, 0.90, M.chrome);
  cyl(roll, 0.085, 0.095, 0.05, 14, 0, 1.035, 0.90, M.carbon);
  tube(-0.22, 0.64, 1.02, -0.315, 0.77, 1.27, 0.042, M.chrome, 0.05);
  tube(0.22, 0.64, 1.02, 0.315, 0.77, 1.27, 0.042, M.chrome, 0.05);
  cyl(roll, 0.052, 0.052, 0.06, 10, -0.322, 0.782, 1.29, M.carbon, { rx: -0.95 });
  cyl(roll, 0.052, 0.052, 0.06, 10, 0.322, 0.782, 1.29, M.carbon, { rx: -0.95 });
  tube(-0.74, 0.30, 1.36, 0.74, 0.30, 1.36, 0.045, M.chrome);
  tube(-0.42, 0.27, 1.10, -0.42, 0.30, 1.36, 0.03, M.frame);
  tube(0.42, 0.27, 1.10, 0.42, 0.30, 1.36, 0.03, M.frame);
  box(roll, 0.66, 0.11, 0.09, 0, 0.315, 1.38, M.carbon);
  box(roll, 0.40, 0.27, 0.03, 0, 0.62, 1.15, M.white);
  const rp = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.25), plateMat);
  rp.position.set(0, 0.62, 1.168); roll.add(rp);
  box(roll, 0.16, 0.045, 0.03, 0, 0.815, 1.135, M.neon);

  /* ---- 转向柱 & 方向盘 ---- */
  tube(0, 0.50, -0.60, 0, 0.93, -0.42, 0.03, M.frame);
  const swG = new THREE.Group(); swG.position.set(0, 0.93, -0.40); swG.rotation.x = -0.98; roll.add(swG);
  const swRim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.032, 8, 24), M.suitDark); swRim.castShadow = true; swG.add(swRim);
  for (let sp = 0; sp < 3; sp++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.30, 0.022), M.steel);
    spoke.rotation.z = sp * Math.PI / 3; swG.add(spoke);
  }
  const swHub = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.05, 12), M.chrome);
  swHub.rotation.x = Math.PI / 2; swG.add(swHub);

  /* ---- 驾驶员（赛车服 + 头盔 + 四肢） ---- */
  extX([[0.16, 0.66], [0.46, 0.66], [0.52, 1.10], [0.46, 1.20], [0.30, 1.22], [0.18, 1.12]], 0.42, M.suit, 0, 0.045);
  ball(-0.245, 1.15, 0.37, 0.115, M.suit); ball(0.245, 1.15, 0.37, 0.115, M.suit);
  box(roll, 0.30, 0.07, 0.02, 0, 1.08, 0.12, M.white, { rx: 0.03 });
  box(roll, 0.022, 0.40, 0.016, 0, 0.93, 0.112, M.suitDark);
  cyl(roll, 0.066, 0.072, 0.10, 12, 0, 1.28, 0.37, M.suitDark);

  for (const s of [-1, 1]) {
    const sx = s * 0.25, ex = s * 0.30, hx = s * 0.16;
    tube(sx, 1.14, 0.36, ex, 0.99, 0.05, 0.062, M.suit, 0.056);
    tube(ex, 0.99, 0.05, hx, 0.945, -0.37, 0.054, M.suit, 0.048);
    tube(s * 0.175, 0.957, -0.30, hx, 0.938, -0.385, 0.062, M.white, 0.058);
    ball(hx, 0.935, -0.40, 0.068, M.glove, 1.05, 0.95, 1.0);
  }
  for (const s of [-1, 1]) {
    tube(s * 0.12, 0.64, 0.22, s * 0.135, 0.67, -0.16, 0.082, M.suit, 0.072);
    tube(s * 0.135, 0.67, -0.16, s * 0.135, 0.41, -0.48, 0.068, M.suitDark, 0.058);
    box(roll, 0.15, 0.11, 0.26, s * 0.135, 0.375, -0.55, M.suitDark);
    box(roll, 0.155, 0.03, 0.27, s * 0.135, 0.315, -0.55, M.white);
  }

  // 头盔
  const HX = 0, HY = 1.44, HZ = 0.34;
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.23, 24, 18), std(0xf3f4f6, 0.28, { metalness: 0.05 }));
  helmet.position.set(HX, HY, HZ); helmet.scale.set(1.0, 1.04, 1.08); helmet.castShadow = true; roll.add(helmet);
  const stripeGeo = new THREE.TorusGeometry(0.222, 0.034, 8, 32); stripeGeo.rotateY(Math.PI / 2);
  const stripe = new THREE.Mesh(stripeGeo, M.red); stripe.position.set(HX, HY, HZ); stripe.scale.set(1, 1.04, 1.08); roll.add(stripe);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 12), M.lens);
  visor.position.set(HX, HY + 0.01, HZ - 0.155); visor.scale.set(0.93, 0.40, 0.52); roll.add(visor);
  box(roll, 0.12, 0.045, 0.05, 0, HY - 0.115, HZ - 0.19, M.carbon);
  cyl(roll, 0.14, 0.16, 0.05, 14, 0, HY - 0.20, HZ - 0.03, M.suitDark);

  /* ---- 车轮（前小后宽，金色轮毂 + 五辐） ---- */
  function makeWheel(x: number, z: number, radius: number, W: number, isFront: boolean): KartWheel {
    const pivot = new THREE.Group(); pivot.position.set(x, radius, z); roll.add(pivot);
    const spin = new THREE.Group(); pivot.add(spin);
    const w2 = W / 2;
    const prof = [
      new THREE.Vector2(0.14, -w2), new THREE.Vector2(0.22, -w2), new THREE.Vector2(radius * 0.86, -w2 * 0.80),
      new THREE.Vector2(radius, -w2 * 0.38), new THREE.Vector2(radius, w2 * 0.38), new THREE.Vector2(radius * 0.86, w2 * 0.80),
      new THREE.Vector2(0.22, w2), new THREE.Vector2(0.14, w2),
    ];
    const tireGeo = new THREE.LatheGeometry(prof, 22); tireGeo.rotateZ(Math.PI / 2);
    const tire = new THREE.Mesh(tireGeo, M.tire); tire.castShadow = true; spin.add(tire);
    const ribGeo = new THREE.TorusGeometry(radius - 0.012, 0.018, 6, 22); ribGeo.rotateY(Math.PI / 2);
    spin.add(new THREE.Mesh(ribGeo, std(0x0e1013, 0.95)));
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xf1c23c, roughness: 0.34, metalness: 0.3, side: THREE.DoubleSide });
    const rimGeo = new THREE.CylinderGeometry(0.155, 0.155, W * 0.84, 20, 1, true); rimGeo.rotateZ(Math.PI / 2);
    spin.add(new THREE.Mesh(rimGeo, rimMat));
    const discGeo = new THREE.CylinderGeometry(0.115, 0.115, W * 0.3, 14); discGeo.rotateZ(Math.PI / 2);
    spin.add(new THREE.Mesh(discGeo, M.frame));
    for (let k = 0; k < 5; k++) {
      const spk = new THREE.Mesh(new THREE.BoxGeometry(W * 0.78, 0.29, 0.05), rimMat);
      spk.rotation.x = k * Math.PI * 2 / 5; spin.add(spk);
    }
    for (const sd of [-1, 1]) {
      const lipGeo = new THREE.TorusGeometry(0.152, 0.02, 6, 22); lipGeo.rotateY(Math.PI / 2);
      const lip = new THREE.Mesh(lipGeo, rimMat); lip.position.x = sd * W * 0.41; spin.add(lip);
    }
    const capGeo = new THREE.CylinderGeometry(0.056, 0.06, W * 0.9, 10); capGeo.rotateZ(Math.PI / 2);
    spin.add(new THREE.Mesh(capGeo, M.frame));
    return { pivot, spin, front: isFront, x, z, radius };
  }
  const wheels: KartWheel[] = [
    makeWheel(-0.80, -0.82, 0.285, 0.20, true), makeWheel(0.80, -0.82, 0.285, 0.20, true),
    makeWheel(-0.84, 0.84, 0.33, 0.30, false), makeWheel(0.84, 0.84, 0.33, 0.30, false),
  ];

  function dispose() {
    root.removeFromParent();
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    root.traverse((node) => {
      if (node instanceof THREE.Mesh) { geometries.add(node.geometry); materials.add(node.material as THREE.Material); }
    });
    plateTex.dispose(); sideTex.dispose();
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    root.clear();
  }

  return { root, roll, wheels, paintMats, dispose };
}
