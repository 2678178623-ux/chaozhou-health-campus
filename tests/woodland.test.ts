import * as THREE from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { createGrove } from '../src/trees';
import { addWoodland } from '../src/woodland';

describe('woodland behind the north perimeter', () => {
  const group = new THREE.Group(), grove = createGrove();
  addWoodland(group, grove);
  grove.finish(group);
  group.updateMatrixWorld(true);
  const ridge = group.getObjectByName('distant-woodland-ridge') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  const forest = group.getObjectByName('distant-tree-canopy') as THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  const down = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const groundAt = (x: number, z: number) => {
    down.ray.origin.set(x, 100, z);
    return down.intersectObject(ridge)[0]?.point.y;
  };
  afterAll(() => {
    forest.dispose();
    for (const mesh of [ridge, forest]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  });

  it('joins the site below the northern apron without covering the road or the campus', () => {
    const bounds = new THREE.Box3().setFromObject(ridge);
    expect(bounds.max.z).toBeLessThanOrEqual(-485);
    expect(bounds.max.y).toBeLessThan(65);
    expect(bounds.max.y).toBeGreaterThan(30);
    for (let x = -404; x <= 325; x += 31) {
      expect(groundAt(x, -485.25)).toBeLessThan(-0.14);
      expect(groundAt(x, -624)).toBeGreaterThan(0);
    }
    for (const x of [-532, -519, -505]) {
      for (let z = -490; z >= -570; z -= 5) expect(groundAt(x, z)).toBeLessThan(-8.86);
    }
  });

  it('seats every crown on its rendered triangle and plants across the skyline', () => {
    const matrix = new THREE.Matrix4(), p = new THREE.Vector3(), scale = new THREE.Vector3();
    const sectors = new Set<number>();
    for (let i = 0; i < forest.count; i++) {
      forest.getMatrixAt(i, matrix);
      p.setFromMatrixPosition(matrix);
      scale.setFromMatrixScale(matrix);
      const ground = groundAt(p.x, p.z);
      expect(ground).toBeGreaterThan(p.y);
      expect(ground).toBeLessThan(p.y + scale.y * 0.35);
      if (p.y > 8 && p.z < -580) sectors.add(Math.floor(p.x / 100));
    }
    for (let bin = -5; bin <= 3; bin++) expect(sectors.has(bin)).toBe(true);
  });

  it('uses one shaded terrain mesh and one lightweight canopy batch', () => {
    expect(group.children).toHaveLength(2);
    expect(forest.isInstancedMesh).toBe(true);
    expect(ridge.material.vertexColors).toBe(true);
    expect(ridge.geometry.getAttribute('color').count).toBe(ridge.geometry.getAttribute('position').count);
    expect((ridge.geometry.index!.count + forest.count * forest.geometry.index!.count) / 3).toBeLessThan(28000);
  });
});
