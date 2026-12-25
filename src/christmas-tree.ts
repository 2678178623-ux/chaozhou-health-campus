import * as THREE from 'three';

/**
 * 图书馆前广场的节日圣诞树。
 *
 * 视觉以用户提供的参考视频为准：深绿层叠树体、金色螺旋流光、顶星、
 * 红/金/银彩球、红色礼物挂饰、暖白灯点，以及树底金色光环与地面反光。
 * 所有几何与贴图均为程序生成，不依赖外部模型或图片，避免额外加载失败。
 *
 * 模块自包含动画与昼夜亮度，不接入步行 activity 状态机；玩家靠近时
 * 仅增强灯光与流光（参考视频本身没有按键 UI），不改动既有玩法。
 */

export interface ChristmasTreeOptions {
  id?: string;
  x?: number;
  z?: number;
  /** 树根部的地面高度（世界坐标 y）。 */
  y?: number;
  scale?: number;
}

export interface ChristmasTreeSpot {
  id: string;
  x: number;
  z: number;
  scale?: number;
}

export interface ChristmasTree {
  group: THREE.Group;
  update(time: number, delta: number, night: number, viewer?: THREE.Vector3 | null): void;
  dispose(): void;
}

/** 图书馆前广场偏北的默认位置，避开正门中轴、桥体与四个猫咪栖息点。 */
export const LIBRARY_CHRISTMAS_TREE_POSITION = { x: 148, z: -133.4, y: 0.58 };

/**
 * 校园节日树布点：图书馆前广场、牌楼校门门外广场、西侧校名石前广场。
 * 均位于铺装范围并避开中央车道、门柱/闸机、门卫房、校名正面与绿化。
 * 根部高度由 world.groundHeight 按坐标实测，不在这里写死。
 */
export const CHRISTMAS_TREE_SPOTS: ChristmasTreeSpot[] = [
  { id: 'library-forecourt', x: 148, z: -133.4, scale: 1 },
  { id: 'main-gate-plaza', x: 357, z: -112, scale: 0.9 },
  { id: 'school-name-stone', x: -313, z: 333, scale: 0.85 },
];

const Y0 = 1.45;
const YTOP = 11.5;
const RMAX = 3.55;
const GOLD = 0xffcf6b;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function radiusAt(y: number) {
  const t = THREE.MathUtils.clamp((y - Y0) / (YTOP - Y0), 0, 1);
  return RMAX * Math.pow(1 - t, 0.86) + 0.12;
}

/** 柔和圆形光点贴图（灯珠、粒子、星芒共用）。 */
function makeGlowTexture(size = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.28, 'rgba(255,244,214,.85)');
  g.addColorStop(0.62, 'rgba(255,214,140,.22)');
  g.addColorStop(1, 'rgba(255,200,110,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 树底地面的金色环形反光贴图（中心柔亮 + 一圈清晰光环）。 */
function makeGroundHaloTexture(size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, 'rgba(255,196,96,0)');
  g.addColorStop(0.3, 'rgba(255,190,90,.05)');
  g.addColorStop(0.52, 'rgba(255,214,140,.42)');
  g.addColorStop(0.57, 'rgba(255,178,74,.16)');
  g.addColorStop(0.72, 'rgba(255,180,80,.05)');
  g.addColorStop(1, 'rgba(255,180,80,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStarGeometry() {
  const shape = new THREE.Shape();
  const spikes = 5;
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? 1 : 0.43;
    const a = -Math.PI / 2 + (i * Math.PI) / spikes;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.2,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

class SpiralCurve extends THREE.Curve<THREE.Vector3> {
  constructor(
    private phase: number,
    private turns: number,
    private yStart: number,
    private yEnd: number,
  ) {
    super();
  }

  getPoint(t: number, target = new THREE.Vector3()) {
    const y = THREE.MathUtils.lerp(this.yStart, this.yEnd, t);
    const r = radiusAt(y) * 0.94 + 0.14;
    const a = this.phase + t * this.turns * Math.PI * 2;
    return target.set(Math.cos(a) * r, y, Math.sin(a) * r);
  }
}

export function createChristmasTree(options: ChristmasTreeOptions = {}): ChristmasTree {
  const x = options.x ?? LIBRARY_CHRISTMAS_TREE_POSITION.x;
  const z = options.z ?? LIBRARY_CHRISTMAS_TREE_POSITION.z;
  const y = options.y ?? LIBRARY_CHRISTMAS_TREE_POSITION.y;
  const scale = options.scale ?? 1;
  const rand = mulberry32(20261225);

  const group = new THREE.Group();
  group.name = `christmas-tree-${options.id ?? 'library'}`;
  group.position.set(x, y, z);
  group.scale.setScalar(scale);

  const glowTexture = makeGlowTexture();
  const haloTexture = makeGroundHaloTexture();

  // ---- 材质 ----------------------------------------------------------------
  const leafDark = new THREE.MeshStandardMaterial({ color: '#104026', roughness: 0.95, metalness: 0, flatShading: true, emissive: '#0c2e1b', emissiveIntensity: 0.12 });
  const leafMid = new THREE.MeshStandardMaterial({ color: '#134a2b', roughness: 0.95, metalness: 0, flatShading: true, emissive: '#0c2e1b', emissiveIntensity: 0.12 });
  const leafMats = [leafDark, leafMid];
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#5a3a22', roughness: 0.9, flatShading: true });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#e8b84b', roughness: 0.28, metalness: 0.72,
    emissive: '#ffae34', emissiveIntensity: 0.35,
  });
  const redMat = new THREE.MeshStandardMaterial({
    color: '#c81e2b', roughness: 0.24, metalness: 0.45,
    emissive: '#7a0d16', emissiveIntensity: 0.25,
  });
  const ornamentGoldMat = new THREE.MeshStandardMaterial({
    color: '#f0c15b', roughness: 0.2, metalness: 0.85,
    emissive: '#8a5a12', emissiveIntensity: 0.2,
  });
  const silverMat = new THREE.MeshStandardMaterial({
    color: '#e7f0f2', roughness: 0.18, metalness: 0.8,
    emissive: '#9fb6bd', emissiveIntensity: 0.18,
  });

  // ---- 树干与层叠枝叶 ------------------------------------------------------
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, 2.3, 10), trunkMat);
  trunk.position.y = 1.15;
  trunk.castShadow = trunk.receiveShadow = true;
  group.add(trunk);

  const layerCount = 12;
  for (let i = 0; i < layerCount; i++) {
    const t = i / (layerCount - 1);
    const r = RMAX * (1 - t * 0.88);
    const h = 2.35 * (1 - t * 0.22) + 0.55;
    const baseY = 1.2 + i * 0.82;
    const geo = new THREE.ConeGeometry(r, h, 26, 3);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    // 让底层边缘轻微下垂并产生不规则轮廓，避免机械圆锥感。
    for (let v = 0; v < pos.count; v++) {
      const ly = pos.getY(v);
      const edge = THREE.MathUtils.clamp((-h / 2 - ly) / h, 0, 1);
      if (edge > 0.02) {
        const jitter = Math.sin(v * 12.9898 + i * 78.233) * 0.5 + 0.5;
        pos.setY(v, ly - edge * (0.07 + jitter * 0.16));
        const radial = 1 + edge * (jitter - 0.5) * 0.05;
        pos.setX(v, pos.getX(v) * radial);
        pos.setZ(v, pos.getZ(v) * radial);
      }
    }
    geo.computeVertexNormals();
    const layer = new THREE.Mesh(geo, i % 2 === 0 ? leafDark : leafMid);
    layer.name = 'christmas-foliage-layer';
    layer.position.y = baseY + h / 2;
    layer.castShadow = layer.receiveShadow = true;
    group.add(layer);
  }

  // ---- 金色螺旋灯带（实体金管 + 流光层） -----------------------------------
  const spiralUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uBoost: { value: 0 },
    uColor: { value: new THREE.Color(GOLD) },
  };
  const flowMat = new THREE.ShaderMaterial({
    uniforms: spiralUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uNight;
      uniform float uBoost;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float speed = 0.5 + uBoost * 0.8;
        float wave = 0.5 + 0.5 * sin((vUv.x * 15.0 - uTime * speed) * 6.28318);
        float bands = pow(wave, 7.0);
        float sparkle = pow(0.5 + 0.5 * sin(vUv.x * 120.0 + uTime * 3.4), 10.0) * 0.5;
        float alpha = (0.04 + bands * 0.55 + sparkle) * (0.22 + 0.78 * uNight) * (0.7 + 0.5 * uBoost);
        vec3 col = uColor * (1.05 + bands * 1.7 + uBoost * 0.5);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const spirals: SpiralCurve[] = [];
  for (const phase of [0, Math.PI]) {
    const curve = new SpiralCurve(phase, 4.35, 1.85, 11.25);
    spirals.push(curve);
    const core = new THREE.Mesh(new THREE.TubeGeometry(curve, 240, 0.034, 8, false), goldMat);
    core.name = 'christmas-gold-spiral-core';
    group.add(core);
    const flow = new THREE.Mesh(new THREE.TubeGeometry(curve, 240, 0.072, 8, false), flowMat);
    flow.name = 'christmas-gold-spiral-flow';
    group.add(flow);
  }

  // ---- 彩球（红 / 金 / 银） ------------------------------------------------
  const ballGeo = new THREE.SphereGeometry(0.19, 16, 12);
  const dummy = new THREE.Object3D();
  const ballMaterials = [redMat, ornamentGoldMat, silverMat];
  const ballCounts = [34, 30, 20];
  ballMaterials.forEach((mat, setIndex) => {
    const count = ballCounts[setIndex];
    const inst = new THREE.InstancedMesh(ballGeo, mat, count);
    inst.name = `christmas-baubles-${setIndex}`;
    inst.castShadow = true;
    for (let i = 0; i < count; i++) {
      const py = 2.0 + rand() * 8.9;
      const a = rand() * Math.PI * 2;
      const r = radiusAt(py) * (0.8 + rand() * 0.1);
      dummy.position.set(Math.cos(a) * r, py, Math.sin(a) * r);
      dummy.scale.setScalar(0.8 + rand() * 0.4);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  });

  // ---- 礼物盒（树上挂饰 + 树底堆头） ---------------------------------------
  const giftSway: { node: THREE.Group; phase: number }[] = [];
  function makeGift(size: number, boxColor: string, ribbonColor = '#e8c15f') {
    const g = new THREE.Group();
    const boxMat = new THREE.MeshStandardMaterial({
      color: boxColor, roughness: 0.42, metalness: 0.12,
      emissive: boxColor, emissiveIntensity: 0.08,
    });
    const ribbonMat = new THREE.MeshStandardMaterial({
      color: ribbonColor, roughness: 0.25, metalness: 0.7,
      emissive: '#7a5410', emissiveIntensity: 0.18,
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), boxMat);
    box.castShadow = true;
    g.add(box);
    const bandW = size * 0.16;
    const bandA = new THREE.Mesh(new THREE.BoxGeometry(size * 1.04, size * 1.04, bandW), ribbonMat);
    const bandB = new THREE.Mesh(new THREE.BoxGeometry(bandW, size * 1.04, size * 1.04), ribbonMat);
    g.add(bandA, bandB);
    return g;
  }

  const treeGiftColors = ['#b3132b', '#c81e2b', '#d99a3a'];
  for (let i = 0; i < 12; i++) {
    const size = 0.27 + rand() * 0.1;
    const gift = makeGift(size, treeGiftColors[i % treeGiftColors.length]);
    const gy = 2.3 + rand() * 7.4;
    const a = rand() * Math.PI * 2;
    const r = radiusAt(gy) * 0.86;
    gift.position.set(Math.cos(a) * r, gy, Math.sin(a) * r);
    gift.rotation.set((rand() - 0.5) * 0.3, rand() * Math.PI, (rand() - 0.5) * 0.3);
    group.add(gift);
    giftSway.push({ node: gift, phase: rand() * Math.PI * 2 });
  }

  const floorGiftColors = ['#b3132b', '#1d6b3b', '#d99a3a', '#8e1626'];
  for (let i = 0; i < 6; i++) {
    const size = 0.34 + rand() * 0.26;
    const gift = makeGift(size, floorGiftColors[i % floorGiftColors.length]);
    const a = (i / 6) * Math.PI * 2 + rand() * 0.5;
    const r = 4.75 + rand() * 0.95;
    gift.position.set(Math.cos(a) * r, size / 2 + 0.04, Math.sin(a) * r);
    gift.rotation.y = rand() * Math.PI;
    group.add(gift);
  }

  // ---- 灯点（沿螺旋 + 树冠散点，闪烁） -------------------------------------
  const lightCount = 260;
  const lightPositions = new Float32Array(lightCount * 3);
  const lightColors = new Float32Array(lightCount * 3);
  const baseLightColors = new Float32Array(lightCount * 3);
  const lightPhases = new Float32Array(lightCount);
  const lightSpeeds = new Float32Array(lightCount);
  const lightBase = new THREE.Color();
  for (let i = 0; i < lightCount; i++) {
    let px: number;
    let py: number;
    let pz: number;
    if (i < 170) {
      const p = spirals[i % 2].getPoint(rand());
      px = p.x + (rand() - 0.5) * 0.18;
      py = p.y + (rand() - 0.5) * 0.18;
      pz = p.z + (rand() - 0.5) * 0.18;
    } else {
      py = 1.9 + rand() * 9.2;
      const a = rand() * Math.PI * 2;
      const r = radiusAt(py) * (0.82 + rand() * 0.2);
      px = Math.cos(a) * r;
      pz = Math.sin(a) * r;
    }
    lightPositions[i * 3] = px;
    lightPositions[i * 3 + 1] = py;
    lightPositions[i * 3 + 2] = pz;
    const pick = rand();
    if (pick < 0.72) lightBase.set('#ffe6a8');
    else if (pick < 0.88) lightBase.set('#ff6a5e');
    else lightBase.set('#dff3ff');
    baseLightColors[i * 3] = lightBase.r;
    baseLightColors[i * 3 + 1] = lightBase.g;
    baseLightColors[i * 3 + 2] = lightBase.b;
    lightColors[i * 3] = lightBase.r;
    lightColors[i * 3 + 1] = lightBase.g;
    lightColors[i * 3 + 2] = lightBase.b;
    lightPhases[i] = rand() * Math.PI * 2;
    lightSpeeds[i] = 1.6 + rand() * 2.6;
  }
  const lightGeo = new THREE.BufferGeometry();
  lightGeo.setAttribute('position', new THREE.BufferAttribute(lightPositions, 3));
  lightGeo.setAttribute('color', new THREE.BufferAttribute(lightColors, 3));
  const lightMat = new THREE.PointsMaterial({
    size: 0.24, map: glowTexture, vertexColors: true, transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, opacity: 0.85,
  });
  const twinkleLights = new THREE.Points(lightGeo, lightMat);
  twinkleLights.name = 'christmas-twinkle-lights';
  group.add(twinkleLights);

  // ---- 顶星 + 星芒 ---------------------------------------------------------
  const star = new THREE.Mesh(makeStarGeometry(), goldMat);
  star.name = 'christmas-top-star';
  star.position.y = 12.35;
  star.scale.setScalar(0.92);
  star.castShadow = true;
  group.add(star);

  const starHaloMat = new THREE.SpriteMaterial({
    map: glowTexture, color: '#ffd98a', transparent: true, opacity: 0.55,
    depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const starHalo = new THREE.Sprite(starHaloMat);
  starHalo.position.y = 12.35;
  starHalo.scale.setScalar(3.4);
  group.add(starHalo);

  const topLight = new THREE.PointLight('#ffd27a', 0, 30, 2);
  topLight.position.set(0, 12.1, 0);
  group.add(topLight);
  const innerLight = new THREE.PointLight('#ffb45e', 0, 22, 2);
  innerLight.position.set(0, 5.4, 0);
  group.add(innerLight);

  // ---- 树底光环与地面反光 ---------------------------------------------------
  const groundGlowMat = new THREE.MeshBasicMaterial({
    map: haloTexture, transparent: true, opacity: 0.5,
    depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const groundGlow = new THREE.Mesh(new THREE.PlaneGeometry(12.5, 12.5), groundGlowMat);
  groundGlow.name = 'christmas-ground-halo';
  groundGlow.rotation.x = -Math.PI / 2;
  groundGlow.position.y = 0.04;
  group.add(groundGlow);

  // 沿一个方向拉长的柔光，模拟参考视频里湿润地面的纵向金色倒影。
  const reflectionMat = new THREE.MeshBasicMaterial({
    map: glowTexture, color: '#ffbe62', transparent: true, opacity: 0.16,
    depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const reflection = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 13), reflectionMat);
  reflection.rotation.x = -Math.PI / 2;
  reflection.position.set(0, 0.03, 1.4);
  group.add(reflection);

  const ringMatA = new THREE.MeshBasicMaterial({
    color: GOLD, transparent: true, opacity: 0.7,
    depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const ringMatB = ringMatA.clone();
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(4.35, 0.045, 8, 140), ringMatA);
  ringA.rotation.x = -Math.PI / 2;
  ringA.position.y = 0.08;
  group.add(ringA);
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(3.72, 0.03, 8, 140), ringMatB);
  ringB.rotation.x = -Math.PI / 2;
  ringB.position.y = 0.07;
  group.add(ringB);

  const pulseMat = ringMatA.clone();
  pulseMat.opacity = 0;
  const pulseRing = new THREE.Mesh(new THREE.TorusGeometry(4.35, 0.05, 8, 140), pulseMat);
  pulseRing.rotation.x = -Math.PI / 2;
  pulseRing.position.y = 0.09;
  group.add(pulseRing);

  // ---- 上升金色微粒 --------------------------------------------------------
  const moteCount = 90;
  const motePositions = new Float32Array(moteCount * 3);
  const moteSpeeds = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = 1.2 + rand() * 4.2;
    motePositions[i * 3] = Math.cos(a) * r;
    motePositions[i * 3 + 1] = rand() * 11;
    motePositions[i * 3 + 2] = Math.sin(a) * r;
    moteSpeeds[i] = 0.35 + rand() * 0.8;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const moteMat = new THREE.PointsMaterial({
    size: 0.2, map: glowTexture, color: '#ffd98f', transparent: true, opacity: 0.5,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const risingMotes = new THREE.Points(moteGeo, moteMat);
  risingMotes.name = 'christmas-rising-sparkles';
  group.add(risingMotes);

  // ---- 动画状态 ------------------------------------------------------------
  let boost = 0;
  const tmpColor = new THREE.Color();
  const lightColorAttr = lightGeo.attributes.color as THREE.BufferAttribute;
  const motePosAttr = moteGeo.attributes.position as THREE.BufferAttribute;

  function update(time: number, delta: number, night: number, viewer?: THREE.Vector3 | null) {
    const dt = Math.min(delta || 0, 0.05);

    let targetBoost = 0;
    if (viewer) {
      const d = Math.hypot(viewer.x - x, viewer.z - z);
      targetBoost = 1 - THREE.MathUtils.smoothstep(d, 8, 21);
    }
    boost += (targetBoost - boost) * Math.min(1, dt * 3);

    spiralUniforms.uTime.value = time;
    spiralUniforms.uNight.value = night;
    spiralUniforms.uBoost.value = boost;

    goldMat.emissiveIntensity = 0.3 + night * 1.5 + boost * 0.55;
    redMat.emissiveIntensity = 0.18 + night * 0.55 + boost * 0.18;
    ornamentGoldMat.emissiveIntensity = 0.16 + night * 0.5 + boost * 0.18;
    silverMat.emissiveIntensity = 0.14 + night * 0.4;
    leafMats.forEach((m) => { m.emissiveIntensity = 0.1 + night * 0.5; });
    lightMat.opacity = 0.5 + night * 0.5 + boost * 0.15;
    moteMat.opacity = 0.18 + night * 0.55 + boost * 0.2;

    for (let i = 0; i < lightCount; i++) {
      const tw = 0.55 + 0.45 * Math.sin(time * lightSpeeds[i] + lightPhases[i]);
      const intensity = (0.45 + night * 0.9 + boost * 0.35) * (0.5 + tw * 0.8);
      tmpColor.setRGB(
        baseLightColors[i * 3] * intensity,
        baseLightColors[i * 3 + 1] * intensity,
        baseLightColors[i * 3 + 2] * intensity,
      );
      lightColorAttr.setXYZ(i, tmpColor.r, tmpColor.g, tmpColor.b);
    }
    lightColorAttr.needsUpdate = true;

    for (const item of giftSway) {
      item.node.rotation.z = Math.sin(time * 1.4 + item.phase) * 0.05;
    }

    const pulse = 1 + Math.sin(time * 2.3) * 0.05 + boost * 0.06;
    star.scale.setScalar(0.92 * pulse);
    star.rotation.y = time * 0.5;
    starHalo.scale.setScalar(2.5 + Math.sin(time * 2.3) * 0.22 + boost * 0.45);
    starHaloMat.opacity = 0.28 + night * 0.38 + boost * 0.1;

    topLight.intensity = night * 34 * (0.85 + 0.15 * Math.sin(time * 3.1)) + boost * night * 14;
    innerLight.intensity = night * 72 + boost * night * 26;

    ringMatA.opacity = 0.35 + night * 0.5 + Math.sin(time * 1.8) * 0.12 + boost * 0.18;
    ringMatB.opacity = 0.25 + night * 0.4 + Math.sin(time * 1.8 + 1.4) * 0.1 + boost * 0.15;
    ringA.scale.setScalar(1 + Math.sin(time * 1.8) * 0.015);
    ringB.scale.setScalar(1 + Math.sin(time * 1.8 + 1.4) * 0.02);
    groundGlowMat.opacity = 0.28 + night * 0.42 + boost * 0.18;
    reflectionMat.opacity = 0.08 + night * 0.2 + boost * 0.08;

    const cycle = (time % 3.4) / 3.4;
    pulseRing.scale.setScalar(1 + cycle * 0.55);
    pulseMat.opacity = (1 - cycle) * (0.12 + night * 0.4 + boost * 0.2);

    for (let i = 0; i < moteCount; i++) {
      let py = motePosAttr.getY(i) + moteSpeeds[i] * dt;
      if (py > 11.5) py = 0.4;
      motePosAttr.setY(i, py);
    }
    motePosAttr.needsUpdate = true;
  }

  function dispose() {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>([glowTexture, haloTexture]);
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) geometries.add(mesh.geometry);
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => materials.add(m));
      else if (mat) materials.add(mat);
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  }

  return { group, update, dispose };
}
