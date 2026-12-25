import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createCampus } from '../src/campus';
import { buildings } from '../src/data';
import { environmentPalette } from '../src/environment';

const courtRecord = { ...buildings.find(building => building.id === 'courts')!, position: [0, 0, 0] as [number, number, number] };

function courtLights(group: THREE.Group) {
  const lights: THREE.SpotLight[] = [];
  group.traverse(object => { if (object instanceof THREE.SpotLight) lights.push(object); });
  return lights;
}

describe('outdoor court lighting', () => {
  it('fades in continuously at dusk, remains lit in rain, and switches off by day', () => {
    const campus = createCampus([courtRecord]);
    const courts = campus.buildingObjects.get('courts')!;
    const lights = courtLights(courts);
    expect(lights).toHaveLength(2);
    const heads = courts.getObjectByName('court-floodlight-heads') as THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
    expect(heads).toBeDefined();
    campus.setEnvironment({ hour: 22, weather: 'clear' });
    const fullIntensity = lights[0].intensity;
    const fullGlow = heads.material.emissiveIntensity;
    expect(fullIntensity).toBeGreaterThan(0);
    expect(fullGlow).toBeGreaterThan(1);
    for (const hour of [12, 17.25, 18.5, 19.5, 22, 24]) {
      for (const weather of ['clear', 'rain'] as const) {
        campus.setEnvironment({ hour, weather });
        const strength = environmentPalette({ hour, weather }).lampStrength;
        lights.forEach(light => {
          expect(light.intensity).toBeCloseTo(fullIntensity * strength);
          expect(light.visible).toBe(strength > 0);
          expect(light.castShadow).toBe(false);
        });
        expect(heads.material.emissiveIntensity).toBeCloseTo(fullGlow * strength);
      }
    }
    campus.dispose();
  });

  it('reuses six existing masts and aims two lights across both tennis and basketball areas', () => {
    const campus = createCampus([courtRecord]);
    const courts = campus.buildingObjects.get('courts')!;
    campus.group.updateMatrixWorld(true);
    const lights = courtLights(courts);
    const heads = courts.getObjectByName('court-floodlight-heads') as THREE.InstancedMesh;
    expect(heads).toBeDefined();
    expect(heads.count).toBe(6);
    expect(lights).toHaveLength(2);
    let mastCount = 0;
    const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3();
    courts.traverse(object => {
      if (!(object instanceof THREE.InstancedMesh)) return;
      for (let index = 0; index < object.count; index++) {
        object.getMatrixAt(index, matrix); matrix.decompose(position, rotation, scale);
        if (Math.abs(scale.y - 19) < 0.001 && Math.abs(scale.x - 0.24) < 0.001 && Math.abs(scale.z - 0.24) < 0.001) mastCount++;
      }
    });
    expect(mastCount).toBe(6);
    for (let index = 0; index < heads.count; index++) {
      heads.getMatrixAt(index, matrix); matrix.decompose(position, rotation, scale);
      expect(position.y).toBeGreaterThan(18.5);
      expect(position.y).toBeLessThan(19.5);
      expect(Math.abs(position.z)).toBeGreaterThan(courtRecord.depth / 2);
      const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(rotation);
      expect(facing.y).toBeLessThan(0);
      expect(facing.z * position.z).toBeLessThan(0);
    }
    for (const light of lights) {
      expect(light.position.x).toBe(0);
      expect(light.position.y).toBe(19);
      expect(Math.abs(light.position.z)).toBe(courtRecord.depth / 2 + 1);
    }
    const tennisCentres = [-0.37, -0.13, 0.11].flatMap(x => [-20, 20].map(z => new THREE.Vector3(courtRecord.width * x, 0.3, z)));
    const basketballCentres = [-1, 1].map(side => new THREE.Vector3(courtRecord.width * 0.35, 0.3, side * courtRecord.depth * 0.23));
    for (const point of [...tennisCentres, ...basketballCentres]) {
      expect(lights.some(light => {
        const direction = light.target.position.clone().sub(light.position).normalize();
        const towardPoint = point.clone().sub(light.position);
        return towardPoint.length() < light.distance && towardPoint.normalize().dot(direction) > Math.cos(light.angle);
      })).toBe(true);
    }
    campus.dispose();
  });

  it('disposes the lens resources once and ignores environment updates after campus disposal', () => {
    const campus = createCampus([courtRecord]);
    const courts = campus.buildingObjects.get('courts')!;
    const heads = courts.getObjectByName('court-floodlight-heads') as THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
    expect(heads).toBeDefined();
    let geometryDisposals = 0, materialDisposals = 0, instanceDisposals = 0;
    heads.geometry.addEventListener('dispose', () => geometryDisposals++);
    heads.material.addEventListener('dispose', () => materialDisposals++);
    heads.addEventListener('dispose', () => instanceDisposals++);
    campus.setEnvironment({ hour: 22, weather: 'rain' });
    const before = heads.material.emissiveIntensity;
    campus.dispose(); campus.dispose();
    campus.setEnvironment({ hour: 12, weather: 'clear' });
    expect(geometryDisposals).toBe(1);
    expect(materialDisposals).toBe(1);
    expect(instanceDisposals).toBe(1);
    expect(heads.material.emissiveIntensity).toBe(before);
  });

  it('raises far basketball sideline light while keeping nearby tennis illumination bounded', () => {
    const campus = createCampus([courtRecord]);
    const lights = courtLights(campus.buildingObjects.get('courts')!);
    campus.setEnvironment({ hour: 22, weather: 'clear' });
    // Three.js spotlight attenuation and horizontal Lambert response, independent
    // of surface color/tone mapping: catches excessive near/far light imbalance.
    const incidentLight = (point: THREE.Vector3) => lights.reduce((sum, light) => {
      const towardPoint = point.clone().sub(light.position), distance = towardPoint.length();
      const axis = light.target.position.clone().sub(light.position).normalize();
      const angle = towardPoint.normalize().dot(axis);
      const cone = THREE.MathUtils.smoothstep(angle, Math.cos(light.angle), Math.cos(light.angle * (1 - light.penumbra)));
      const cutoff = Math.max(1 - (distance / light.distance) ** 4, 0) ** 2;
      const horizontalResponse = Math.max((light.position.y - point.y) / distance, 0);
      return sum + light.intensity / distance ** light.decay * cone * cutoff * horizontalResponse;
    }, 0);
    const nearbyTennis = incidentLight(new THREE.Vector3(0, 0.3, 38));
    const farBasketball = incidentLight(new THREE.Vector3(courtRecord.width * 0.44, 0.3, 33));
    expect(farBasketball).toBeGreaterThan(0.3);
    expect(farBasketball / nearbyTennis).toBeGreaterThan(0.025);
    expect(nearbyTennis).toBeLessThan(16);
    campus.dispose();
  });
});
