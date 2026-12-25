import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createBuildingKit } from '../src/buildings';
import { createCampus } from '../src/campus';
import { createMonumentGate } from '../src/monument-gate';
import type { CampusBuilding } from '../src/types';

const building: CampusBuilding = {
  id: 'main-gate', name: '大的校门碑', shortName: '校门', category: 'landmark', kind: 'gate',
  width: 78, depth: 26, floors: 1, position: [0, 0, 0], description: '', image: '', photoCaption: '',
};

function fixture() {
  const group = new THREE.Group(), kit = createBuildingKit();
  createMonumentGate(group, building, kit);
  group.updateMatrixWorld(true);
  return { group, kit };
}

function instanceBounds(mesh: THREE.InstancedMesh) {
  const matrix = new THREE.Matrix4();
  mesh.geometry.computeBoundingBox();
  return Array.from({ length: mesh.count }, (_, index) => {
    mesh.getMatrixAt(index, matrix);
    return mesh.geometry.boundingBox!.clone().applyMatrix4(matrix);
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('formal monument gate', () => {
  it('forms four square pillars with a taller middle pair and three open bays', () => {
    const { group } = fixture();
    const pillars = group.getObjectByName('monument-gate-pillars') as THREE.InstancedMesh;
    expect(pillars).toBeInstanceOf(THREE.InstancedMesh);
    const bounds = instanceBounds(pillars).sort((a, b) => a.min.x - b.min.x);
    expect(bounds).toHaveLength(4);
    expect(bounds[1].max.y).toBeGreaterThan(bounds[0].max.y + 2);
    expect(bounds[2].max.y).toBe(bounds[1].max.y);
    expect(bounds[3].max.y).toBe(bounds[0].max.y);
    bounds.forEach(bound => {
      const size = bound.getSize(new THREE.Vector3());
      expect(size.x).toBeCloseTo(size.z);
    });
    expect(bounds[2].min.x - bounds[1].max.x).toBeGreaterThanOrEqual(20);
    const beam = new THREE.Box3().setFromObject(group.getObjectByName('school-name-beam')!);
    expect(beam.min.y).toBeGreaterThan(8);
    expect(new THREE.Box3().setFromObject(group).max.y).toBeLessThanOrEqual(13.5);
    for (const x of [-10, 0, 10, -18.5, 18.5]) {
      for (const y of [1, 6, 8.1]) {
        const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 16), new THREE.Vector3(0, 0, -1), 0, 32);
        expect(ray.intersectObject(group, true), `open bay at ${x},${y}`).toHaveLength(0);
      }
    }
    expect(group.getObjectByName('school-name-stone')).toBeUndefined();
  });

  it('places two flat-roof guardhouses outside the pillars and leaves the road surface exposed', () => {
    const { group } = fixture();
    const houses: THREE.Object3D[] = [];
    group.traverse(object => { if (object.name === 'gate-guardhouse') houses.push(object); });
    expect(houses).toHaveLength(2);
    houses.forEach(house => {
      const bounds = new THREE.Box3().setFromObject(house);
      expect(Math.min(Math.abs(bounds.min.x), Math.abs(bounds.max.x))).toBeGreaterThan(25);
      expect(bounds.max.y).toBeLessThan(8);
      expect(house.getObjectByName('guardhouse-flat-roof')).toBeDefined();
      expect(house.getObjectByName('guardhouse-vertical-window-bars')).toBeDefined();
    });
    // The adjoining road owns this surface; a broad light paving slab must not cover it.
    const centreGround = new THREE.Raycaster(new THREE.Vector3(0, 3, 8), new THREE.Vector3(0, -1, 0), 0, 5);
    expect(centreGround.intersectObject(group, true)).toHaveLength(0);
  });

  it('draws the full school name into a browser canvas and releases its shared texture once', () => {
    const fillText = vi.fn();
    vi.stubGlobal('document', {
      createElement: () => ({ width: 0, height: 0, getContext: () => ({ fillRect: vi.fn(), fillText }) }),
    });
    const { group, kit } = fixture();
    expect(fillText.mock.calls.some(args => args[0] === '广东潮州卫生健康职业学院')).toBe(true);
    const sign = group.getObjectByName('school-name-lettering') as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
    expect(sign.material.map).toBeInstanceOf(THREE.CanvasTexture);
    let texturesDisposed = 0, kitDisposed = 0;
    sign.material.map!.addEventListener('dispose', () => texturesDisposed++);
    kit.materials.ivory.addEventListener('dispose', () => kitDisposed++);
    sign.material.dispose();
    sign.material.dispose();
    expect(texturesDisposed).toBe(1);
    expect(kitDisposed).toBe(0);
  });

  it('creates the same structural model without DOM canvas support', () => {
    vi.stubGlobal('document', undefined);
    const { group } = fixture();
    expect(group.getObjectByName('school-name-beam')).toBeDefined();
    const sign = group.getObjectByName('school-name-lettering') as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
    expect(sign.material.map).toBeNull();
    expect(sign.userData.text).toBe('广东潮州卫生健康职业学院');
  });

  it('lets the campus dispose all rendered gate resources exactly once', () => {
    const { group } = fixture();
    const campus = createCampus([]);
    campus.group.add(group);
    const resources = new Set<THREE.BufferGeometry | THREE.Material | THREE.InstancedMesh>();
    group.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      resources.add(object.geometry);
      (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => resources.add(material));
      if (object instanceof THREE.InstancedMesh) resources.add(object);
    });
    const counts = new Map<object, number>();
    resources.forEach(resource => {
      const countDisposal = () => { counts.set(resource, (counts.get(resource) ?? 0) + 1); };
      if (resource instanceof THREE.Material) resource.addEventListener('dispose', countDisposal);
      else if (resource instanceof THREE.BufferGeometry) resource.addEventListener('dispose', countDisposal);
      else resource.addEventListener('dispose', countDisposal);
    });
    campus.dispose();
    campus.dispose();
    resources.forEach(resource => expect(counts.get(resource)).toBe(1));
  });
});
