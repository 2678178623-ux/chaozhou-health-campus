import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createCampus } from '../src/campus';
import { buildings } from '../src/data';

describe('dormitory facade surface separation', () => {
  it('ends the front glazing before the opaque orange end panels', () => {
    const dorm = buildings.find(building => building.id === 'dorm-4')!;
    const campus = createCampus([dorm]);
    campus.group.updateMatrixWorld(true);
    const model = campus.buildingObjects.get(dorm.id)!;
    const start = model.localToWorld(new THREE.Vector3(27.6, 3.72, dorm.depth / 2 + 5));
    const direction = new THREE.Vector3(0, 0, -1).transformDirection(model.matrixWorld);
    const hits = new THREE.Raycaster(start, direction).intersectObject(model, true);
    const material = (hit: THREE.Intersection) => (hit.object as THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>).material;
    expect(material(hits[0]).color.getHexString()).toBe('bc8f67');
    expect(hits.some(hit => material(hit).color.getHexString() === '415d61')).toBe(false);
    const nextSurface = hits.find(hit => hit.distance > hits[0].distance + 0.001)!;
    expect(nextSurface.distance - hits[0].distance).toBeGreaterThan(0.12);
    campus.dispose();
  });

  it('keeps side glazing out from behind the central opaque pier while retaining adjacent windows', () => {
    const dorm = buildings.find(building => building.id === 'dorm-4')!;
    const campus = createCampus([dorm]);
    campus.group.updateMatrixWorld(true);
    const model = campus.buildingObjects.get(dorm.id)!;
    const cast = (z: number) => {
      const start = model.localToWorld(new THREE.Vector3(dorm.width / 2 + 5, 8.37, z));
      const direction = new THREE.Vector3(-1, 0, 0).transformDirection(model.matrixWorld);
      return new THREE.Raycaster(start, direction).intersectObject(model, true);
    };
    const color = (hit: THREE.Intersection) => (hit.object as THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>).material.color.getHexString();
    const pier = cast(3.2);
    expect(color(pier[0])).toBe('eee9d9');
    expect(pier.some(hit => color(hit) === '415d61')).toBe(false);
    const nextSurface = pier.find(hit => hit.distance > pier[0].distance + 0.001)!;
    expect(nextSurface.distance - pier[0].distance).toBeGreaterThan(0.12);
    expect(color(cast(8.5)[0])).toBe('415d61');
    expect(color(cast(0)[0])).toBe('2b4347');
    campus.dispose();
  });
});
