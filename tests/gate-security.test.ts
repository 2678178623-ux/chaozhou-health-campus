import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  CHECKPOINT_LAYOUT, GATE_CHECKPOINTS, GATE_LAMPS, GATE_OPEN_RADIUS, LAMP_GLOW_RADIUS, LAMP_HEIGHT,
  checkpointFootprint, createGateSecurity,
} from '../src/gate-security';

/** 校门一带已有设施的占地范围（取自现有场景实测包围盒，含少量安全边距）。 */
const occupied: Record<string, { name: string; rect: [number, number, number, number] }[]> = {
  'main-gate': [
    { name: '门卫房', rect: [347.1, 351.5, -121.8, -117.2] },
    { name: '迎新帐篷', rect: [345.9, 350.5, -139.4, -131.6] },
    { name: '北侧门柱', rect: [339.8, 342.2, -112.2, -109.8] },
    { name: '南侧门柱', rect: [339.8, 342.2, -140.2, -137.8] },
    { name: '北道闸摆臂', rect: [341.5, 342.6, -125.5, -115.3] },
    { name: '打卡牌', rect: [347.9, 351.3, -107.7, -98.7] },
    { name: '摆渡车停靠位', rect: [346.2, 351.8, -151.4, -138.6] },
  ],
  gate: [
    { name: '摆渡车停靠位（校名石旁圣诞树西侧）', rect: [-322.4, -316.8, 326.7, 339.3] },
    { name: '校名石', rect: [-306.4, -277.6, 320.6, 323.5] },
    { name: '校名石绿化带', rect: [-306.5, -277.6, 323.9, 327.1] },
    { name: '门卫', rect: [-281.6, -279.4, 327.1, 329.1] },
    { name: '迎新帐篷', rect: [-268.2, -259.9, 327.7, 332.7] },
    { name: '道闸摆臂', rect: [-277.0, -264.3, 325.2, 325.6] },
    { name: '感应门', rect: [-272.5, -268.5, 329.8, 330.6] },
    { name: '入校车道', rect: [-279.5, -268.5, 300, 390] },
    { name: '打卡牌', rect: [-259.4, -250.6, 325.8, 330.3] },
  ],
};

function overlaps(rect: [number, number, number, number], box: { minX: number; maxX: number; minZ: number; maxZ: number }, pad = 0) {
  return !(box.maxX + pad <= rect[0] || box.minX - pad >= rect[1] || box.maxZ + pad <= rect[2] || box.minZ - pad >= rect[3]);
}

function rectOf(object: THREE.Object3D) {
  const box = new THREE.Box3().setFromObject(object);
  return { minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z, box };
}

describe('gate security checkpoints, turnstiles and gate lamps', () => {
  it('places one security-check channel at each gate without touching existing gate furniture', () => {
    expect(GATE_CHECKPOINTS.map(c => c.id)).toEqual(['main-gate', 'gate']);
    const { group } = createGateSecurity(false);
    for (const spec of GATE_CHECKPOINTS) {
      const cp = group.getObjectByName(`gate-security-checkpoint-${spec.id}`)!;
      expect(cp).toBeDefined();
      expect(cp.position.toArray()).toEqual([spec.x, spec.ground, spec.z]);
      expect(cp.rotation.y).toBeCloseTo(spec.yaw, 6);

      const footprint = checkpointFootprint(spec);
      const actual = rectOf(cp);
      expect(actual.minX).toBeCloseTo(footprint.minX, 1);
      expect(actual.maxX).toBeCloseTo(footprint.maxX, 1);
      expect(actual.minZ).toBeCloseTo(footprint.minZ, 1);
      expect(actual.maxZ).toBeCloseTo(footprint.maxZ, 1);

      for (const item of occupied[spec.id]!) {
        expect(overlaps(item.rect, footprint), `${spec.id} 通道侵入 ${item.name}`).toBe(false);
      }
      // 牌楼校门：圣诞树地面光晕（圆心 357,-111.25、半径 5.6）之外。
      if (spec.id === 'main-gate') {
        const nearestX = Math.max(footprint.minX, Math.min(357, footprint.maxX));
        const nearestZ = Math.max(footprint.minZ, Math.min(-111.25, footprint.maxZ));
        expect(Math.hypot(nearestX - 357, nearestZ + 111.25)).toBeGreaterThan(5.6);
        // 车行道（含人行道）与北侧铺装之间。
        expect(footprint.minZ).toBeGreaterThan(-117.5);
      } else {
        // 校名石校门：整块地台落在同一标高（z<339 为 0.21），不跨 339 的台阶。
        expect(footprint.maxZ).toBeLessThan(339);
      }
    }
    group.getObjectByName('gate-security')?.traverse(() => undefined);
    group.parent = null;
  });

  it('builds three turnstile cabinets with four swing wings, a walk-through detector, an x-ray scanner and guide board per gate', () => {
    const { group } = createGateSecurity(false);
    for (const spec of GATE_CHECKPOINTS) {
      const cp = group.getObjectByName(`gate-security-checkpoint-${spec.id}`)!;
      for (let i = 0; i < 3; i++) expect(cp.getObjectByName(`turnstile-cabinet-${i}`)).toBeDefined();
      for (const name of ['pos-outer', 'pos-inner', 'neg-outer', 'neg-inner']) {
        expect(cp.getObjectByName(`turnstile-wing-${name}`)).toBeDefined();
      }
      const wingAxis = cp.getObjectByName('turnstile-wing-pos-outer')!;
      expect(wingAxis.getObjectByName('wing-glass')).toBeDefined();
      expect(wingAxis.getObjectByName('wing-hinge')).toBeDefined();

      const detector = cp.getObjectByName('metal-detector')!;
      expect(detector).toBeDefined();
      expect(detector.getObjectByName('metal-detector-sign-front')).toBeDefined();
      expect(detector.getObjectByName('metal-detector-sign-back')).toBeDefined();
      expect(detector.getObjectByName('metal-detector-beacon')).toBeDefined();

      const scanner = cp.getObjectByName('xray-scanner')!;
      expect(scanner).toBeDefined();
      expect(scanner.getObjectByName('xray-belt')).toBeDefined();
      expect(scanner.getObjectByName('xray-tray')).toBeDefined();
      expect(scanner.getObjectByName('xray-monitor-screen')).toBeDefined();
      expect(scanner.getObjectByName('xray-sign-front')).toBeDefined();
      let curtains = 0;
      scanner.traverse(o => { if (o.name === 'xray-lead-curtain') curtains++; });
      expect(curtains).toBe(10);

      expect(cp.getObjectByName('guide-board')?.getObjectByName('guide-board-face')).toBeDefined();
      expect(cp.getObjectByName('checkpoint-rail-pos-z')).toBeDefined();
      expect(cp.getObjectByName('checkpoint-rail-neg-z')).toBeDefined();
      // 入口等候线在闸机进校一侧（本地 +X）。
      const waitLine = cp.getObjectByName('checkpoint-wait-line')!;
      expect(waitLine.position.x).toBeGreaterThan(CHECKPOINT_LAYOUT.turnstileX);
    }
  });

  it('opens the swing gates when a visitor walks up and closes them again afterwards', () => {
    const gate = createGateSecurity(false);
    const spec = GATE_CHECKPOINTS[0];
    gate.update(.016, 0, { x: 0, z: 0 });
    expect(gate.gateOpen('main-gate')).toBe(0);
    const wing = gate.group.getObjectByName('turnstile-wing-pos-outer') as THREE.Group;
    expect(wing.rotation.y).toBe(0);

    for (let i = 0; i < 60; i++) gate.update(.05, i * .05, { x: spec.x, z: spec.z });
    expect(gate.gateOpen('main-gate')).toBeGreaterThan(.9);
    expect(gate.gateOpen('gate')).toBe(0);
    // 翼片开启时从横跨通道转到朝进校方向（本地 -X）：铰在 +Z 侧机箱上的翼片正向摆动，另一侧反向。
    expect(wing.rotation.y).toBeGreaterThan(1);
    expect((gate.group.getObjectByName('turnstile-wing-pos-inner') as THREE.Group).rotation.y).toBeLessThan(-1);
    // 两片翼片闭合时从两侧机箱伸向通道中心并在中线附近相接。
    const hinge = gate.group.getObjectByName('turnstile-wing-pos-outer')!.position;
    const glass = gate.group.getObjectByName('turnstile-wing-pos-outer')!.getObjectByName('wing-glass')!.position;
    expect(hinge.z - glass.z).toBeGreaterThan(.3);
    const status = gate.group.getObjectByName('turnstile-status-0') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    expect(status.material.emissive.getHexString()).toBe('0c8b57');

    for (let i = 0; i < 80; i++) gate.update(.05, 3 + i * .05, { x: 0, z: 0 });
    expect(gate.gateOpen('main-gate')).toBeLessThan(.02);
    expect(Math.abs(wing.rotation.y)).toBeLessThan(.05);
    expect(status.material.emissive.getHexString()).toBe('96590f');

    // 距闸机中线超过交互半径时不应触发。
    const outside = GATE_OPEN_RADIUS + 1;
    gate.update(.016, 9, { x: spec.x + CHECKPOINT_LAYOUT.turnstileX + outside, z: spec.z });
    expect(gate.gateOpen('main-gate')).toBeLessThan(.02);
  });

  it('snaps the flaps instantly when reduced motion is requested', () => {
    const gate = createGateSecurity(true);
    const spec = GATE_CHECKPOINTS[1];
    gate.update(.016, 0, { x: spec.x, z: spec.z });
    expect(gate.gateOpen('gate')).toBe(1);
    gate.update(.016, 1, null);
    expect(gate.gateOpen('gate')).toBe(0);
  });

  it('places lotus street lamps around both gates, lights them at night and keeps the pools off by day', () => {
    expect(GATE_LAMPS).toHaveLength(5);
    expect(GATE_LAMPS.filter(l => l.gate === 'main-gate')).toHaveLength(4);
    expect(GATE_LAMPS.filter(l => l.gate === 'gate').map(l => l.id)).toEqual(['gate-plaza-east']);
    const gate = createGateSecurity(false);
    // 校名石校门安检通道东南 / 西南 / 北口的三盏灯已移除，只保留入口广场东侧一盏。
    for (const removed of ['gate-checkpoint-south-east', 'gate-checkpoint-south-west', 'gate-checkpoint-north']) {
      expect(GATE_LAMPS.some(l => l.id === removed), `${removed} 不应再出现在路灯清单里`).toBe(false);
      expect(gate.group.getObjectByName(`gate-security-lamp-${removed}`), `${removed} 不应再生成灯杆`).toBeUndefined();
    }
    let gateLamps = 0;
    gate.group.traverse(o => { if (o.name.startsWith('gate-security-lamp-gate-')) gateLamps++; });
    expect(gateLamps).toBe(1);

    for (const spec of GATE_LAMPS) {
      const lamp = gate.group.getObjectByName(`gate-security-lamp-${spec.id}`)!;
      expect(lamp).toBeDefined();
      expect(lamp.position.toArray()).toEqual([spec.x, spec.ground, spec.z]);
      const cpSpec = GATE_CHECKPOINTS.find(c => c.id === spec.gate)!;
      const footprint = checkpointFootprint(cpSpec);
      // 路灯不得压在通道地台上，也不能落在校门既有设施或车道内。
      expect(overlaps([footprint.minX, footprint.maxX, footprint.minZ, footprint.maxZ], { minX: spec.x, maxX: spec.x, minZ: spec.z, maxZ: spec.z }, .35)).toBe(false);
      for (const item of occupied[spec.gate]!) {
        expect(overlaps(item.rect, { minX: spec.x, maxX: spec.x, minZ: spec.z, maxZ: spec.z }, .35), `${spec.id} 压在 ${item.name} 上`).toBe(false);
      }
      const pole = lamp.getObjectByName('lamp-pole') as THREE.Mesh;
      expect(pole).toBeDefined();
      expect(pole.position.y).toBeGreaterThan(LAMP_HEIGHT / 2);
      // 三只莲花球：顶心一只 + 两侧各一只。
      let globes = 0;
      lamp.traverse(o => { if (o.name.startsWith('lamp-globe')) globes++; });
      expect(globes).toBe(3);
      const glow = lamp.getObjectByName('lamp-glow')!;
      expect(glow.visible).toBe(false);
      expect((glow as THREE.Mesh).scale.x).toBeCloseTo(LAMP_GLOW_RADIUS, 5);
    }
    if (GATE_LAMPS.some(l => l.gate === 'main-gate')) {
      // 牌楼校门两盏门洞灯落在门柱之间的次间开口，与门柱/车行道不冲突。
      const bay = GATE_LAMPS.find(l => l.id === 'main-gate-south-bay')!;
      expect(bay.x).toBeGreaterThan(340.5);
      expect(bay.x).toBeLessThan(343.5);
      expect(bay.z).toBeLessThan(-140.2);
      expect(bay.z).toBeGreaterThan(-147.4);
    }

    const sample = gate.group.getObjectByName('gate-security-lamp-main-gate-south-bay')!;
    const globeMat = (sample.getObjectByName('lamp-globe-center') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material;
    const glowMat = (sample.getObjectByName('lamp-glow') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material;
    gate.update(0, 0, null, 0);
    expect(globeMat.emissiveIntensity).toBeCloseTo(.08, 5);
    expect(glowMat.opacity).toBe(0);
    expect(sample.getObjectByName('lamp-glow')!.visible).toBe(false);

    gate.update(0, 0, null, .5);
    expect(globeMat.emissiveIntensity).toBeGreaterThan(1);
    expect(glowMat.opacity).toBeGreaterThan(.15);
    expect(glowMat.opacity).toBeLessThan(.25);
    expect(sample.getObjectByName('lamp-glow')!.visible).toBe(true);

    gate.update(0, 0, null, 1);
    expect(globeMat.emissiveIntensity).toBeGreaterThan(2.4);
    expect(glowMat.opacity).toBeCloseTo(.4, 5);
  });

  it('disposes geometries and materials cleanly and tolerates a second dispose', () => {
    const gate = createGateSecurity(false);
    const cp = gate.group.getObjectByName('gate-security-checkpoint-main-gate')!;
    const pole = cp.getObjectByName('turnstile-cabinet-0') as THREE.Mesh;
    const lamp = cp.getObjectByName('guide-board')!;
    expect(lamp).toBeDefined();
    let meshes = 0;
    gate.group.traverse(() => { meshes++; });
    expect(meshes).toBeGreaterThan(120);
    expect(gate.group.getObjectByName('xray-belt')).toBeDefined();
    expect(pole.geometry).toBeDefined();
    const geometryDispose = pole.geometry.dispose.bind(pole.geometry);
    let geometryDisposed = 0;
    pole.geometry.dispose = () => { geometryDisposed++; geometryDispose(); };
    const material = (pole.material as THREE.Material);
    const materialDispose = material.dispose.bind(material);
    let materialDisposed = 0;
    material.dispose = () => { materialDisposed++; materialDispose(); };
    gate.dispose();
    gate.dispose();
    expect(gate.group.children).toHaveLength(0);
    expect(geometryDisposed).toBeGreaterThan(0);
    expect(materialDisposed).toBeGreaterThan(0);
  });
});
