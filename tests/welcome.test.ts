import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createWelcome, welcomeSpots } from '../src/welcome';

const approaches = [
  { gate: 'main-gate', forward: new THREE.Vector3(1, 0, 0), camera: new THREE.Vector3(356, 2.2, -134.5) },
  { gate: 'gate', forward: new THREE.Vector3(0, 0, 1), camera: new THREE.Vector3(-265, 2.2, 338) },
] as const;

describe('student welcome stands', () => {
  it('faces each arrival path and leaves both driveways unobstructed', () => {
    const welcome = createWelcome(false);
    expect(welcome.group.children).toHaveLength(2);
    for (const { gate, forward, camera } of approaches) {
      welcome.update(1, camera);
      const stall = welcome.group.getObjectByName('welcome-' + gate)!;
      expect(stall.position.toArray()).toEqual(welcomeSpots[gate]);
      expect(stall.getWorldDirection(new THREE.Vector3()).dot(forward)).toBeCloseTo(1);
      expect(stall.getObjectByName('welcome-banner')!.userData.text).toContain('欢迎');
      expect(stall.getObjectByName('welcome-suitcase')).toBeDefined();
      const bounds = new THREE.Box3().setFromObject(stall);
      if (gate === 'main-gate') {
        expect(bounds.max.z).toBeLessThan(-130);
        expect(bounds.min.x).toBeGreaterThan(343);
        expect(bounds.max.x).toBeLessThan(357);
      } else {
        expect(bounds.min.x).toBeGreaterThan(-268.5);
        expect(bounds.min.z).toBeGreaterThan(326);
      }
      for (const role of ['senior-boy', 'senior-girl']) {
        const greeter = stall.getObjectByName('welcome-' + role)!;
        const visitor = camera.clone().sub(greeter.getWorldPosition(new THREE.Vector3())).setY(0).normalize();
        expect(greeter.visible).toBe(true);
        expect(greeter.getWorldDirection(new THREE.Vector3()).dot(visitor)).toBeCloseTo(1);
        expect(new THREE.Box3().setFromObject(greeter).max.y).toBeLessThan(stall.position.y + 2.825);
      }
    }
    welcome.dispose();
  });

  it('reacts to arrival, culls the remote gate and freezes wind in reduced motion', () => {
    for (const reducedMotion of [true, false]) {
      const { group, update, dispose } = createWelcome(reducedMotion);
      const main = group.getObjectByName('welcome-main-gate')!;
      const west = group.getObjectByName('welcome-gate')!;
      const balloon = main.getObjectByName('welcome-bouquet')!;
      const greeter = main.getObjectByName('welcome-senior-girl')!;
      update(0, approaches[0].camera);
      expect(main.visible).toBe(true);
      expect(west.visible).toBe(false);
      const yaw = greeter.rotation.y;
      update(1, new THREE.Vector3(354, 2.2, -143));
      expect(greeter.rotation.y).toBeGreaterThan(yaw);
      if (reducedMotion) expect(balloon.rotation.z).toBe(0);
      else expect(balloon.rotation.z).not.toBe(0);
      update(2, approaches[1].camera);
      expect(west.visible).toBe(true);
      expect(main.visible).toBe(false);
      dispose();
    }
  });

  it('raises and swings a greeting arm when visitors approach or greet back', () => {
    const { group, update, dispose } = createWelcome(false);
    const stall = group.getObjectByName('welcome-main-gate')!;
    const greeters = ['welcome-senior-girl', 'welcome-senior-boy', 'welcome-mascot-volunteer']
      .map(name => stall.getObjectByName(name)!);
    const armOf = (pivot: THREE.Object3D) => pivot.getObjectByName('right-arm')!;
    const far = new THREE.Vector3(100, 2.2, 100);

    update(1, far);
    for (const pivot of greeters) expect(armOf(pivot).rotation.z).toBeCloseTo(0);

    // 靠近时轮值挥手：右臂明显抬到头侧（> 1.5 rad），并在挥动中来回摆动。
    const samples: number[] = [];
    for (let i = 0; i < 20; i++) {
      update(1 + i * .08, approaches[0].camera);
      samples.push(Math.max(...greeters.map(pivot => armOf(pivot).rotation.z)));
    }
    expect(Math.max(...samples)).toBeGreaterThan(1.5);
    expect(Math.max(...samples) - Math.min(...samples)).toBeGreaterThan(.15);

    // 玩家主动打招呼时，三位志愿者一起抬臂回应。
    update(1, approaches[0].camera, true);
    for (const pivot of greeters) expect(armOf(pivot).rotation.z).toBeGreaterThan(1.4);

    // 走远后手臂回到自然下垂，不残留 NaN 或抬起姿态。
    update(2, far);
    for (const pivot of greeters) expect(armOf(pivot).rotation.z).toBeCloseTo(0);
    dispose();
  });

  it('releases shared instance resources and sign geometry only once', () => {
    const { group, update, dispose } = createWelcome(false);
    const equipment = group.getObjectByName('welcome-equipment') as THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>;
    const banner = group.getObjectByName('welcome-banner') as THREE.Mesh;
    let releases = 0;
    equipment.addEventListener('dispose', () => releases++);
    equipment.geometry.addEventListener('dispose', () => releases++);
    equipment.material.addEventListener('dispose', () => releases++);
    banner.geometry.addEventListener('dispose', () => releases++);
    dispose();
    dispose();
    update(2, approaches[0].camera);
    expect(releases).toBe(4);
    expect(group.children).toHaveLength(0);
  });
});
