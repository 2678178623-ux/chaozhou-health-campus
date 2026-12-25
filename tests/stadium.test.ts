import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createCampus } from '../src/campus';
import { buildings } from '../src/data';
import { environmentPalette } from '../src/environment';

const stadiumRecord = { ...buildings.find(building => building.id === 'stadium')!, position: [0, 0, 0] as [number, number, number] };

describe('stadium floodlights and flag platform', () => {
  it('illuminates the playing surface continuously at dusk, stays lit in rain, and switches off by day', () => {
    const campus = createCampus([stadiumRecord]);
    const stadium = campus.buildingObjects.get('stadium')!;
    const lights: THREE.SpotLight[] = [];
    stadium.traverse(object => { if (object instanceof THREE.SpotLight) lights.push(object); });
    expect(lights).toHaveLength(4);
    const heads = stadium.getObjectByName('stadium-floodlight-heads') as THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
    const pools = stadium.getObjectByName('stadium-field-light-pools') as THREE.InstancedMesh<THREE.CircleGeometry, THREE.ShaderMaterial>;
    expect(heads).toBeDefined();
    expect(pools).toBeDefined();
    campus.setEnvironment({ hour: 22, weather: 'clear' });
    const nightIntensity = lights[0].intensity;
    expect(nightIntensity).toBeGreaterThan(1000);
    for (const hour of [12, 17.25, 18.5, 19.5, 22, 24]) {
      for (const weather of ['clear', 'rain'] as const) {
        campus.setEnvironment({ hour, weather });
        const strength = environmentPalette({ hour, weather }).lampStrength;
        for (const light of lights) {
          expect(light.intensity).toBeCloseTo(nightIntensity * strength);
          expect(light.visible).toBe(strength > 0);
          expect(light.castShadow).toBe(false);
        }
        expect(heads.material.emissiveIntensity > 0).toBe(strength > 0);
        expect(pools.visible).toBe(strength > 0);
        expect(pools.material.uniforms.strength.value).toBeCloseTo(strength);
      }
    }
    campus.dispose();
  });

  it('aims from outside the running lanes into the turf and keeps decorative pools out of picking', () => {
    const campus = createCampus([stadiumRecord]);
    const stadium = campus.buildingObjects.get('stadium')!;
    campus.group.updateMatrixWorld(true);
    const track = stadium.getObjectByName('six-lane-oval-running-track')!;
    const lights: THREE.SpotLight[] = [];
    stadium.traverse(object => { if (object instanceof THREE.SpotLight) lights.push(object); });
    expect(lights).toHaveLength(4);
    for (const light of lights) {
      const poleGround = new THREE.Raycaster(new THREE.Vector3(light.position.x, 2, light.position.z), new THREE.Vector3(0, -1, 0));
      expect(poleGround.intersectObject(track)).toHaveLength(0);
      const target = light.target.getWorldPosition(new THREE.Vector3());
      expect(Math.abs(target.x)).toBeLessThan(30);
      expect(Math.abs(target.z)).toBeLessThan(60);
      expect(target.y).toBeLessThan(0.3);
      expect(light.position.y).toBeGreaterThan(25);
      expect(light.distance).toBeGreaterThan(light.position.distanceTo(target));
    }
    const pools = stadium.getObjectByName('stadium-field-light-pools')!;
    expect(pools).toBeDefined();
    expect(new THREE.Raycaster(new THREE.Vector3(0, 20, 0), new THREE.Vector3(0, -1, 0)).intersectObject(pools)).toHaveLength(0);
    campus.dispose();
  });

  it('places a stepped flag dais with three poles and a red flag completely beyond the outer track', () => {
    const campus = createCampus([stadiumRecord]);
    campus.group.updateMatrixWorld(true);
    const stadium = campus.buildingObjects.get('stadium')!;
    const platform = stadium.getObjectByName('flag-raising-platform')!;
    expect(platform).toBeDefined();
    const bounds = new THREE.Box3().setFromObject(platform);
    const track = new THREE.Box3().setFromObject(stadium.getObjectByName('stadium-outer-walk')!);
    expect(bounds.min.x).toBeGreaterThan(track.max.x);
    const steps = platform.getObjectByName('flag-platform-steps') as THREE.InstancedMesh;
    expect(steps.count).toBeGreaterThanOrEqual(3);
    const poles: THREE.Object3D[] = [];
    platform.traverse(object => { if (object.name === 'flagpole') poles.push(object); });
    expect(poles).toHaveLength(3);
    const flag = platform.getObjectByName('five-star-red-flag') as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
    expect(flag).toBeDefined();
    expect(flag.material.color.r).toBeGreaterThan(flag.material.color.g * 3);
    expect(new THREE.Box3().setFromObject(flag).getSize(new THREE.Vector3()).x).toBeGreaterThan(4);
    expect(platform.getObjectByName('flag-gold-stars')).toBeDefined();
    campus.dispose();
  });

  it('releases the added floodlight, glow, and flag resources exactly once through campus disposal', () => {
    const campus = createCampus([stadiumRecord]);
    const stadium = campus.buildingObjects.get('stadium')!;
    const resources = new Set<THREE.BufferGeometry | THREE.Material>();
    for (const name of ['stadium-floodlight-heads', 'stadium-field-light-pools', 'five-star-red-flag', 'flag-gold-stars']) {
      const object = stadium.getObjectByName(name) as THREE.Mesh;
      expect(object).toBeDefined();
      resources.add(object.geometry);
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach(material => resources.add(material));
    }
    const counts = new Map<THREE.BufferGeometry | THREE.Material, number>();
    resources.forEach(resource => resource.addEventListener('dispose', () => counts.set(resource, (counts.get(resource) ?? 0) + 1)));
    campus.setEnvironment({ hour: 22, weather: 'rain' });
    campus.dispose(); campus.dispose();
    resources.forEach(resource => expect(counts.get(resource)).toBe(1));
  });
});
