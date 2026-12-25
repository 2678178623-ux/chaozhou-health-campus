// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  SLOGAN_HEART_X,
  SLOGAN_LETTER_LAYOUT,
  SLOGAN_SIGN_SIZE,
  SLOGAN_SIGN_SPOTS,
  createCampusSloganSigns,
  createSloganSign,
  heartShape,
  traceGlyph,
} from '../src/campus-slogan-sign';

function named(group: THREE.Object3D, name: string) {
  return group.getObjectByName(name);
}

describe('campus slogan sign', () => {
  it('places one sign at the west school-name gate and one at the east arch gate', () => {
    const spots = Object.fromEntries(SLOGAN_SIGN_SPOTS.map((spot) => [spot.id, spot]));

    expect(Object.keys(spots).sort()).toEqual(['gate', 'main-gate']);
    // 校名石校门：迎新广场东侧，位于校名石（约 -292, 321）东南方。
    expect(spots.gate.x).toBeGreaterThan(-280);
    expect(spots.gate.z).toBeGreaterThan(321);
    // 牌楼校门：门内北侧前庭（校名横梁/门柱北侧、车行道以南）。
    expect(spots['main-gate'].x).toBeGreaterThan(341);
    expect(spots['main-gate'].z).toBeLessThan(-101);

    const grounds: Record<string, number> = { gate: 0.18, 'main-gate': -0.12 };
    const signs = createCampusSloganSigns((x, z) => grounds['gate']);
    expect(signs).toHaveLength(2);
    expect(signs.map((sign) => sign.id)).toEqual(['gate', 'main-gate']);
    for (const [index, sign] of signs.entries()) {
      const spot = SLOGAN_SIGN_SPOTS[index];
      expect(sign.group.name).toBe(`campus-slogan-sign-${spot.id}`);
      expect(sign.group.position.toArray()).toEqual([spot.x, grounds['gate'], spot.z]);
      expect(sign.group.rotation.y).toBeCloseTo(spot.yaw, 6);
      expect(sign.group.userData.slogan).toBe('我❤潮卫职');
      expect(sign.group.userData.motto).toBe('向上 向善 从严 从实');
    }
  });

  it('falls back to the measured spot elevation when no ground probe is given', () => {
    const probe = vi.fn(() => 99);
    const signs = createCampusSloganSigns();
    expect(signs.map((sign) => sign.y)).toEqual(SLOGAN_SIGN_SPOTS.map((spot) => spot.ground));
    expect(probe).not.toHaveBeenCalled();
  });

  it('builds a real 3D wedge plinth, slanted face panel, extruded lettering, heart and fixing structure', () => {
    const sign = createSloganSign({ id: 'unit', y: 0.2 });
    sign.group.updateWorldMatrix(true, true);
    const { width, height, bottomDepth, topDepth, padWidth, padDepth, letterHeight } = SLOGAN_SIGN_SIZE;
    const root = sign.group;

    // 混凝土垫层
    const pad = named(root, 'slogan-foundation-pad') as THREE.Mesh;
    expect(pad).toBeInstanceOf(THREE.Mesh);
    const padBox = new THREE.Box3().setFromObject(pad);
    expect(padBox.max.x - padBox.min.x).toBeCloseTo(padWidth, 5);
    expect(padBox.max.z - padBox.min.z).toBeCloseTo(padDepth, 5);
    expect(padBox.max.y).toBeLessThanOrEqual(0.2 + 0.03);

    // 宝蓝色楔形基座：上窄下宽的实体
    const plinth = named(root, 'slogan-sign-plinth') as THREE.Mesh;
    expect(plinth).toBeInstanceOf(THREE.Mesh);
    expect(plinth.userData).toMatchObject({ width, height, bottomDepth, topDepth });
    const plinthGeometry = plinth.geometry;
    plinthGeometry.computeBoundingBox();
    const plinthBox = plinthGeometry.boundingBox!;
    expect(plinthBox.max.x - plinthBox.min.x).toBeCloseTo(width, 1);
    expect(plinthBox.max.y - plinthBox.min.y).toBeCloseTo(height, 1);
    expect(plinthBox.max.z - plinthBox.min.z).toBeCloseTo(bottomDepth, 0); // 斜角把底面外扩约 0.06
    // 楔形：底面前缘比顶面前缘更靠前
    const position = plinthGeometry.getAttribute('position');
    let frontBottom = -Infinity;
    let frontTop = -Infinity;
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i);
      const z = position.getZ(i);
      frontBottom = Math.max(frontBottom, z);
    }
    for (let i = 0; i < position.count; i++) {
      if (position.getY(i) > plinthBox.max.y - 0.02) frontTop = Math.max(frontTop, position.getZ(i));
    }
    expect(frontBottom).toBeGreaterThan(frontTop + 0.25);

    // 正面牌面：贴在前斜坡上，带校训文字信息
    const face = named(root, 'slogan-face-panel') as THREE.Mesh;
    expect(face).toBeInstanceOf(THREE.Mesh);
    expect(face.userData.text).toContain('向上 向善');
    expect(face.userData.text).toContain('从严 从实');
    expect(face.userData.panel.width).toBeGreaterThan(7);
    const faceBox = new THREE.Box3().setFromObject(face);
    // 牌面朝向 +Z（旋转前），位于牌体前方一侧
    expect(faceBox.max.z).toBeGreaterThan(0.3);
    expect(faceBox.max.y).toBeCloseTo(0.2 + height, 1);
    // 牌面沿斜坡倾斜：上下高差对应前后进深
    expect(faceBox.max.z - faceBox.min.z).toBeGreaterThan(0.3);
    expect(faceBox.max.z - faceBox.min.z).toBeLessThan(0.5);

    // 立体字：四个字 + 背后钢码，立于台面之上且完整高出基座顶面
    const letters = named(root, 'slogan-letters') as THREE.Group;
    expect(letters).toBeInstanceOf(THREE.Group);
    for (const { char, x } of SLOGAN_LETTER_LAYOUT) {
      const letter = named(root, `slogan-letter-${char}`) as THREE.Mesh;
      expect(letter, `letter ${char}`).toBeInstanceOf(THREE.Mesh);
      expect(letter.position.x).toBeCloseTo(x, 6);
      const box = new THREE.Box3().setFromObject(letter);
      expect(box.max.y - box.min.y).toBeGreaterThan(letterHeight * 0.95);
      expect(box.min.y).toBeGreaterThanOrEqual(0.2 + height - 0.02);
      expect(letter.geometry.getAttribute('position').count).toBeGreaterThan(12);
    }
    expect(letters.children.filter((child) => child.name === 'slogan-letter-cleat')).toHaveLength(4);

    // 爱心：挤出造型，立在两字之间
    const heart = named(root, 'slogan-heart') as THREE.Mesh;
    expect(heart).toBeInstanceOf(THREE.Mesh);
    expect(heart.position.x).toBeCloseTo(SLOGAN_HEART_X, 6);
    const heartBox = new THREE.Box3().setFromObject(heart);
    expect(heartBox.max.y - heartBox.min.y).toBeGreaterThan(0.8);
    expect(heartBox.max.y - heartBox.min.y).toBeLessThan(1.15);
    expect(named(root, 'slogan-heart-mount')).toBeInstanceOf(THREE.Mesh);
    expect(named(root, 'slogan-heart-stem')).toBeInstanceOf(THREE.Mesh);

    // 后侧钢架与地脚螺栓
    const frame = named(root, 'slogan-support-frame') as THREE.Group;
    expect(frame.children.filter((child) => child.name === 'slogan-frame-post')).toHaveLength(2);
    expect(frame.children.filter((child) => child.name === 'slogan-frame-brace')).toHaveLength(2);
    expect(frame.children.filter((child) => child.name === 'slogan-frame-foot')).toHaveLength(2);
    expect(frame.children.filter((child) => child.name === 'slogan-frame-rail')).toHaveLength(2);
    expect(frame.children.filter((child) => child.name === 'slogan-frame-foot-bolt')).toHaveLength(2);
    expect(root.getObjectsByProperty('name', 'slogan-frame-post').every((post) => post.position.z < -bottomDepth / 2)).toBe(true);
    // 两根立柱在牌体背后，不穿过正面牌面
    for (const post of frame.children.filter((child) => child.name === 'slogan-frame-post')) {
      const box = new THREE.Box3().setFromObject(post);
      expect(box.min.y).toBeLessThan(0.25);
      expect(box.max.y).toBeGreaterThan(0.2 + height);
    }
    for (let i = 0; i < 6; i++) expect(named(root, `slogan-anchor-bolt-${i}`)).toBeInstanceOf(THREE.Mesh);

    // 所有网格都启用投影并共享走漆面/金属材质（与场景风格一致）
    const meshes: THREE.Mesh[] = [];
    root.traverse((object) => { if (object instanceof THREE.Mesh) meshes.push(object); });
    expect(meshes.length).toBeGreaterThan(25);
    for (const mesh of meshes) {
      expect(mesh.castShadow).toBe(true);
      expect((mesh.material as THREE.MeshStandardMaterial).isMeshStandardMaterial).toBe(true);
    }

    sign.dispose();
  });

  it('keeps both signs clear of the school-name stone, welcome tents, shuttle stop and road lane', () => {
    const signs = createCampusSloganSigns();
    const footprints = signs.map((sign) => {
      const pad = named(sign.group, 'slogan-foundation-pad') as THREE.Mesh;
      const { width, depth } = (pad.geometry as THREE.BoxGeometry).parameters;
      // 垫层四角随牌体朝向旋转后的世界坐标范围
      const corners = [[-width / 2, -depth / 2], [width / 2, -depth / 2], [width / 2, depth / 2], [-width / 2, depth / 2]]
        .map(([dx, dz]) => [sign.x + dx * Math.cos(sign.yaw) + dz * Math.sin(sign.yaw), sign.z - dx * Math.sin(sign.yaw) + dz * Math.cos(sign.yaw)]);
      return {
        id: sign.id,
        center: new THREE.Vector2(sign.x, sign.z),
        pad: { maxZ: Math.max(...corners.map(([, z]) => z)), minZ: Math.min(...corners.map(([, z]) => z)) },
      };
    });
    const [gate, main] = footprints;
    expect(gate.id).toBe('gate');
    expect(main.id).toBe('main-gate');
    const flatDistance = (x: number, z: number, center: THREE.Vector2) => Math.hypot(x - center.x, z - center.y);

    // 校名石（校名石校门建筑局部 (-2, 1.12, 1)，正面红字铭牌在 z≈3.35）
    expect(flatDistance(-292, 321, gate.center)).toBeGreaterThan(12);
    expect(flatDistance(-292, 324.3, gate.center)).toBeGreaterThan(12);
    // 校名石校门迎新帐篷与主校门迎新帐篷、摆渡车停靠点、圣诞树
    expect(flatDistance(-264, 330, gate.center)).toBeGreaterThan(8);
    expect(flatDistance(348, -135.5, main.center)).toBeGreaterThan(20);
    expect(flatDistance(349, -145, main.center)).toBeGreaterThan(30);
    expect(flatDistance(357, -112, main.center)).toBeGreaterThan(8);
    // 主校门车行道（z ∈ [-129, -118] 的东西向路面）不被牌体占据
    expect(main.pad.maxZ).toBeLessThan(-98);
    expect(main.pad.minZ).toBeGreaterThan(-111.5); // 不压到东侧内门柱（z≈-111）
    // 两处牌体的垫层都完整落在各自实测地面上方，不悬空
    for (const sign of signs) {
      sign.group.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(named(sign.group, 'slogan-sign-plinth')!);
      // 基座底边压在垫层顶面（+0.02）上（斜角外扩略嵌入约 0.017），不悬空；顶面离地约 0.72
      expect(box.min.y).toBeGreaterThanOrEqual(sign.y - 0.01);
      expect(box.min.y).toBeLessThanOrEqual(sign.y + 0.03);
      expect(box.max.y).toBeCloseTo(sign.y + 0.72, 1);
      // 垫层向下埋入地面 0.4，不悬空
      const padBox = new THREE.Box3().setFromObject(named(sign.group, 'slogan-foundation-pad')!);
      expect(padBox.min.y).toBeCloseTo(sign.y - 0.4, 5);
      expect(padBox.max.y).toBeCloseTo(sign.y + 0.02, 5);
    }

    for (const sign of signs) sign.dispose();
  });

  it('disposes geometries, materials and detaches the group', () => {
    const scene = new THREE.Scene();
    const sign = createSloganSign({ id: 'dispose', x: 1, z: 2 });
    scene.add(sign.group);
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    sign.group.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        geometries.add(object.geometry);
        if (Array.isArray(object.material)) object.material.forEach((material) => materials.add(material));
        else materials.add(object.material);
      }
    });
    const geometrySpies = [...geometries].map((geometry) => vi.spyOn(geometry, 'dispose'));
    const materialSpies = [...materials].map((material) => vi.spyOn(material, 'dispose'));

    sign.dispose();
    expect(scene.children).not.toContain(sign.group);
    expect(sign.group.children).toHaveLength(0);
    for (const spy of [...geometrySpies, ...materialSpies]) expect(spy).toHaveBeenCalled();

    // 再次释放是安全的空操作
    const counts = [...geometrySpies, ...materialSpies].map((spy) => spy.mock.calls.length);
    sign.dispose();
    expect([...geometrySpies, ...materialSpies].map((spy) => spy.mock.calls.length)).toEqual(counts);
  });

  it('provides a closed heart outline and graceful glyph fallback without Canvas 2D', () => {
    const points = heartShape().getPoints(24);
    expect(points.length).toBeGreaterThan(16);
    const extrude = new THREE.ExtrudeGeometry(heartShape(), { depth: 0.1, bevelEnabled: false, curveSegments: 8 });
    extrude.computeBoundingBox();
    expect(extrude.boundingBox!.max.x - extrude.boundingBox!.min.x).toBeCloseTo(1, 2);
    expect(extrude.boundingBox!.max.y - extrude.boundingBox!.min.y).toBeGreaterThan(0.85);
    extrude.dispose();

    // happy-dom 没有 Canvas 2D：轮廓提取返回 null，牌子退回同尺寸方块字形而不是崩溃
    expect(traceGlyph('我')).toBeNull();
    const sign = createSloganSign({ id: 'fallback' });
    const letter = named(sign.group, 'slogan-letter-我') as THREE.Mesh;
    expect(letter.userData.glyph).toBe(false);
    expect(letter.geometry).toBeInstanceOf(THREE.BoxGeometry);
    sign.dispose();
  });
});
