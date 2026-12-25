import * as THREE from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { buildings } from '../src/data';
import { createCampus } from '../src/campus';

const records = buildings.filter(b => b.kind === 'canteen');
const campus = createCampus(records.map(b => ({ ...b, position: [0, 0, 0] })));
const first = campus.buildingObjects.get('canteen-1')!;
const second = campus.buildingObjects.get('canteen-2')!;
campus.group.updateMatrixWorld(true);
afterAll(() => campus.dispose());

describe('dining hall exteriors', () => {
  it('keeps both arcades in their original footprints with sheltered space in front of the shops', () => {
    for (const { id, width, depth } of records) {
      const hall = campus.buildingObjects.get(id)!;
      const bounds = new THREE.Box3().setFromObject(hall);
      expect(bounds.min.x).toBeCloseTo(-width / 2);
      expect(bounds.max.x).toBeCloseTo(width / 2);
      expect(bounds.min.z).toBeCloseTo(-depth / 2);
      expect(bounds.max.z).toBeCloseTo(depth / 2);
      const arc = hall.getObjectByName('dining-arcade-canopy')!;
      const shops = hall.getObjectByName('dining-recessed-storefronts')!;
      expect(new THREE.Box3().setFromObject(arc).max.z - new THREE.Box3().setFromObject(shops).max.z).toBeGreaterThan(3);
    }
  });

  it('turns the continuous glazed corners towards their respective plazas', () => {
    for (const [hall, side] of [[first, 1], [second, -1]] as const) {
      const glazing = hall.getObjectByName('dining-curved-curtain-wall')!;
      const extent = new THREE.Box3().setFromObject(glazing).max;
      const origin = new THREE.Vector3(side * (extent.x + 1), 7.5, side * (extent.z + 1));
      const ray = new THREE.Raycaster(origin, new THREE.Vector3(-side, 0, -side).normalize());
      const hit = ray.intersectObject(glazing, false)[0];
      expect(hit.distance).toBeGreaterThan(4);
      expect(hit.face!.normal.x * side).toBeGreaterThan(0.6);
      expect(hit.face!.normal.z * side).toBeGreaterThan(0.6);
    }
  });

  it('distinguishes the warm facade from the confirmed grey name tower facing the canal', () => {
    expect(first.getObjectByName('orange-architectural-details')).toBeDefined();
    expect(first.getObjectByName('facade-lettering')).toBeUndefined();
    const sign = second.getObjectByName('facade-lettering')!;
    expect(sign.userData.text).toBe('第二食堂');
    expect(sign.getWorldDirection(new THREE.Vector3()).x).toBeCloseTo(-1);
    const ray = new THREE.Raycaster(sign.position, new THREE.Vector3(1, 0, 0), 0, 0.12);
    expect(ray.intersectObject(second, true)[0].object.name).toBe('steel-architectural-details');
  });
});
