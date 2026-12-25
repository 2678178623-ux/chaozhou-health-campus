import { afterAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createCampus } from '../src/campus';
import { buildings } from '../src/data';

describe('outdoor courts from the campus flyover', () => {
  const record = buildings.find(building => building.id === 'courts')!;
  const campus = createCampus([{ ...record, position: [0, 0, 0] }]);
  const courts = campus.buildingObjects.get('courts')!;
  courts.updateMatrixWorld(true);
  afterAll(() => campus.dispose());

  function paintAt(x: number, z: number) {
    const surface = courts.getObjectByName('court-surface-and-markings') as THREE.Mesh;
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 1, z), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObject(surface)[0];
    if (!hit?.face) return undefined;
    return new THREE.Color().fromBufferAttribute(surface.geometry.getAttribute('color'), hit.face.a).getHexString();
  }

  it('puts seven full basketball courts and the clipped half-court next to the track', () => {
    const rims: THREE.Vector3[] = [];
    courts.traverse(object => {
      if (!(object instanceof THREE.InstancedMesh) || object.name !== 'basketball-rim') return;
      for (let i = 0; i < object.count; i++) {
        const transform = new THREE.Matrix4();
        object.getMatrixAt(i, transform);
        rims.push(new THREE.Vector3().setFromMatrixPosition(transform).applyMatrix4(object.matrixWorld));
      }
    });
    expect(rims).toHaveLength(15);
    const columns = [...new Set(rims.map(rim => rim.x))].sort((a, b) => a - b);
    expect(columns.map(x => rims.filter(rim => rim.x === x).length)).toEqual([3, 4, 4, 4]);
    for (const rim of rims) {
      expect(rim.x).toBeLessThan(0);
      expect(rim.y).toBeCloseTo(3.3);
      expect(paintAt(rim.x, rim.z)).toBe('bc4642');
    }
    expect(paintAt(-64.5, -22)).toBeUndefined();
    expect(paintAt(-64.5, -7)).toBe('33845b');
  });

  it('separates the three red tennis courts from two rows of six green badminton courts', () => {
    for (const x of [15.5, 38.5, 61.5]) {
      expect(paintAt(x + 2, -20)).toBe('bc4642');
      expect(paintAt(x - 8, -20)).toBe('589b61');
    }
    for (const z of [11, 31]) for (let i = 0; i < 6; i++) {
      expect(paintAt(11 + 11.4 * i, z)).toBe('589b61');
      expect(paintAt(5 + 11.4 * i, z)).toBe('386fb0');
    }
  });

  it('keeps the central approach walkable and batches the multiple sets of equipment', () => {
    for (const x of [-1.5, 1.5]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(x, 2, 51), new THREE.Vector3(0, 0, -1), 0, 102);
      expect(ray.intersectObject(courts, true)).toHaveLength(0);
    }
    const bounds = new THREE.Box3().setFromObject(courts);
    expect(bounds.min.x).toBeGreaterThanOrEqual(-record.width / 2 - 1.5);
    expect(bounds.max.x).toBeLessThanOrEqual(record.width / 2 + 1.5);
    expect(bounds.min.z).toBeGreaterThanOrEqual(-record.depth / 2 - 1.5);
    expect(bounds.max.z).toBeLessThanOrEqual(record.depth / 2 + 1.5);
    let meshCount = 0;
    courts.traverse(object => { if (object instanceof THREE.Mesh) meshCount++; });
    expect(meshCount).toBeLessThanOrEqual(15);
  });
});
