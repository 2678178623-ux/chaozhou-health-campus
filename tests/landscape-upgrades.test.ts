import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createLandscape } from '../src/landscape';
import { buildings } from '../src/data';

type LitPath = { id: string; kind: string; width: number; points: [number, number, number][] };
type Lamp = { position: [number, number, number]; routeIds: string[]; height: number; poolPosition: [number, number, number] };

function downward(object: THREE.Object3D, x: number, z: number) {
  return new THREE.Raycaster(new THREE.Vector3(x, 100, z), new THREE.Vector3(0, -1, 0)).intersectObject(object, true)[0];
}

describe('connected landscape facilities', () => {
  it('adds a named hill and a furnished terrace with clear walking access', () => {
    const { group } = createLandscape(buildings);
    group.updateMatrixWorld(true);
    expect(group.userData.landmarkLabels ?? []).toContainEqual(expect.objectContaining({ name: '景观山' }));
    const platform = group.getObjectByName('hill-rest-platform');
    expect(platform).toBeDefined();
    const deck = group.getObjectByName('hill-rest-deck')!;
    const terrain = group.getObjectByName('central-elevated-park')!;
    expect(downward(deck, -165, 87).point.y).toBeGreaterThan(downward(terrain, -165, 87).point.y + 0.25);
    const benches: THREE.Object3D[] = [];
    platform!.traverse(object => { if (object.name.startsWith('rest-bench-')) benches.push(object); });
    expect(benches.length).toBeGreaterThanOrEqual(3);
    for (const x of [-175, -165, -155]) {
      const hit = downward(platform!, x, 87);
      expect(hit.object.name).toBe('hill-rest-deck');
    }
    expect(group.getObjectByName('hill-rest-safety-rails')).toBeDefined();
  });

  it('connects the gate threshold to an exterior street and the lower western highway', () => {
    const { group } = createLandscape(buildings);
    group.updateMatrixWorld(true);
    const network = group.getObjectByName('entrance-road-network');
    expect(network).toBeDefined();
    for (const z of [306, 320, 340, 365, 390]) {
      const hit = downward(network!, -274, z);
      expect(hit, `gate driveway at ${z}`).toBeDefined();
      expect(hit.point.y).toBeGreaterThanOrEqual(0.07);
      expect(hit.point.y).toBeLessThan(0.5);
    }
    const frontage = group.getObjectByName('outside-gate-road')!;
    const start = downward(frontage, -478, 390), ramp = downward(frontage, -440, 390), level = downward(frontage, -400, 390);
    expect(start.point.y).toBeCloseTo(-8.7, 1);
    expect(ramp.point.y).toBeGreaterThan(start.point.y);
    expect(ramp.point.y).toBeLessThan(level.point.y);
    expect(downward(frontage, 130, 390)).toBeDefined();
    expect(group.getObjectByName('gate-street-crossing')).toBeDefined();
  });

  it('lights every rendered route, keeps hill poles on terrain, and deduplicates junctions', () => {
    const landscape = createLandscape(buildings);
    const { group } = landscape;
    group.updateMatrixWorld(true);
    const paths = group.userData.lightingPaths as LitPath[];
    const lamps = group.userData.lamps as Lamp[];
    expect(paths).toBeDefined();
    expect(lamps).toBeDefined();
    expect(new Set(paths.map(path => path.kind))).toEqual(new Set(['campus', 'hill', 'highway', 'entrance']));
    for (const path of paths) {
      expect(lamps.some(lamp => lamp.routeIds.includes(path.id)), `${path.id} has a roadside lamp`).toBe(true);
      for (const [x, , z] of path.points) {
        const distance = Math.min(...lamps.map(lamp => Math.hypot(x - lamp.position[0], z - lamp.position[2])));
        expect(distance, `${path.id} is covered along its rendered length`).toBeLessThan(45);
      }
    }
    for (let i = 0; i < lamps.length; i++) {
      const [x, y, z] = lamps[i].position;
      for (let j = 0; j < i; j++) expect(Math.hypot(x - lamps[j].position[0], z - lamps[j].position[2])).toBeGreaterThan(5.9);
      expect(lamps[i].poolPosition.every(Number.isFinite)).toBe(true);
    }
    const hill = group.getObjectByName('central-elevated-park')!;
    const hillLamps = lamps.filter(lamp => lamp.routeIds.some(id => id.startsWith('hill-')) && lamp.position[1] > 3);
    expect(hillLamps.length).toBeGreaterThan(8);
    for (const lamp of hillLamps) {
      const [x, y, z] = lamp.position;
      const hit = downward(hill, x, z);
      expect(hit).toBeDefined();
      expect(y - hit.point.y).toBeGreaterThanOrEqual(-0.02);
      expect(y - hit.point.y).toBeLessThan(0.9);
    }
    const pools = group.getObjectByName('warm-streetlight-pools') as THREE.InstancedMesh;
    expect(pools.count).toBe(lamps.length);
    const poolMatrix = new THREE.Matrix4();
    lamps.forEach((lamp, i) => {
      pools.getMatrixAt(i, poolMatrix);
      const actual = new THREE.Vector3().setFromMatrixPosition(poolMatrix);
      expect(actual.distanceTo(new THREE.Vector3(...lamp.poolPosition))).toBeLessThan(0.0001);
    });
    const heads = group.getObjectByName('lotus-lamp-heads') as THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    expect(heads.count).toBe(lamps.length * 3);
    lamps.forEach((lamp, i) => {
      heads.getMatrixAt(i * 3, poolMatrix);
      const actual = new THREE.Vector3().setFromMatrixPosition(poolMatrix);
      expect(actual.distanceTo(new THREE.Vector3(lamp.position[0], lamp.position[1] + lamp.height + 0.2, lamp.position[2]))).toBeLessThan(0.0001);
      expect(downward(group.getObjectByName('eastern-water-canal')!, lamp.position[0], lamp.position[2])).toBeUndefined();
    });
    landscape.setEnvironment({ hour: 22, weather: 'rain' });
    expect(heads.material.emissiveIntensity).toBeGreaterThan(1);
    expect(group.getObjectByName('streetlight-ground-glow')!.visible).toBe(true);
    const lights: THREE.PointLight[] = [];
    group.traverse(object => { if (object instanceof THREE.PointLight) lights.push(object); });
    expect(lights.length).toBeGreaterThan(0);
    expect(lights.length).toBeLessThanOrEqual(4);
    const bridge = new THREE.Box3().setFromObject(group.getObjectByName('library-axis-stone-bridge')!);
    for (const x of [bridge.min.x, bridge.max.x]) {
      for (const z of [bridge.min.z, bridge.max.z]) {
        expect(lights.some(light => light.intensity > 0 && Math.hypot(light.position.x - x, light.position.z - z) < 10),
          `night lighting near bridge corner ${x}, ${z}`).toBe(true);
      }
    }
    const nightIntensity = lights.map(light => light.intensity);
    landscape.setEnvironment({ hour: 18, weather: 'clear' });
    expect(lights.every((light, i) => light.intensity > 0 && light.intensity < nightIntensity[i])).toBe(true);
    landscape.setEnvironment({ hour: 12, weather: 'clear' });
    expect(heads.material.emissiveIntensity).toBe(0);
    expect(lights.every(light => light.intensity === 0)).toBe(true);
  });
});
