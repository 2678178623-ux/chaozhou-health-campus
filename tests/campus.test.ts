import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createCampus } from '../src/campus';
import { buildings } from '../src/data';
import type { BuildingKind, CampusBuilding } from '../src/types';

const kinds: BuildingKind[] = ['library', 'courtyard', 'slab', 'canteen', 'hall', 'stadium', 'courts', 'gate'];
const fixtures: CampusBuilding[] = kinds.map((kind, index) => ({
  id: kind, name: kind, shortName: kind, kind, category: 'academic',
  position: [index * 170 - 600, 0, -550], width: kind === 'stadium' ? 130 : 90,
  depth: kind === 'stadium' ? 220 : 70, floors: 5, description: 'Geometry fixture',
  image: '/media/aerial.webp', photoCaption: 'Geometry fixture',
}));

describe('procedural campus', () => {
  it('builds one selectable model and an above-roof label anchor for every record', () => {
    const campus = createCampus(fixtures);
    expect([...campus.buildingObjects.keys()]).toEqual(fixtures.map((b) => b.id));
    expect([...campus.labelAnchors.keys()]).toEqual(fixtures.map((b) => b.id));
    campus.group.updateMatrixWorld(true);
    for (const building of fixtures) {
      const model = campus.buildingObjects.get(building.id)!;
      expect(model.userData.buildingId).toBe(building.id);
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      expect(size.x).toBeGreaterThan(building.width * 0.75);
      expect(size.z).toBeGreaterThan(building.depth * 0.65);
      expect(campus.labelAnchors.get(building.id)!.y).toBeGreaterThan(bounds.max.y);
    }
    campus.dispose();
  });

  it('keeps the library opening and teaching courtyard low while their outer wings rise', () => {
    const subset = fixtures.slice(0, 2).map((b, i) => ({ ...b, position: [i * 180, 0, 0] as [number, number, number] }));
    const campus = createCampus(subset);
    expect(campus.buildingObjects.size).toBe(2);
    campus.group.updateMatrixWorld(true);
    const heightAt = (group: THREE.Group, x: number, z: number) => {
      const ray = new THREE.Raycaster(new THREE.Vector3(x, 150, z), new THREE.Vector3(0, -1, 0));
      return ray.intersectObject(group, true)[0]?.point.y ?? -1;
    };
    const library = campus.buildingObjects.get('library')!;
    const courtyard = campus.buildingObjects.get('courtyard')!;
    expect(heightAt(library, 0, 14)).toBeLessThan(8);
    expect(heightAt(library, 0, -30)).toBeGreaterThan(15);
    expect(heightAt(courtyard, 180, 7)).toBeLessThan(8);
    expect(heightAt(courtyard, 141, 0)).toBeGreaterThan(15);
    campus.dispose();
  });

  it('opens the library across a broad forecourt instead of enclosing it in a nearly complete ring', () => {
    const building = { ...fixtures[0], position: [0, 0, 0] as [number, number, number] };
    const campus = createCampus([building]);
    campus.group.updateMatrixWorld(true);
    const library = campus.buildingObjects.get('library')!;
    for (const x of [-building.width / 3, 0, building.width / 3]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(x, 100, building.depth * 0.28), new THREE.Vector3(0, -1, 0));
      expect(ray.intersectObject(library, true)[0]?.point.y ?? -1).toBeLessThan(8);
    }
    const back = new THREE.Raycaster(new THREE.Vector3(0, 100, -building.depth * 0.43), new THREE.Vector3(0, -1, 0));
    expect(back.intersectObject(library, true)[0]?.point.y).toBeGreaterThan(20);
    campus.dispose();
  });

  it('places an outdoor swimming pool behind the grandstand and clear of the running track', () => {
    const stadiumRecord = { ...fixtures.find((building) => building.kind === 'stadium')!, position: [0, 0, 0] as [number, number, number] };
    const campus = createCampus([stadiumRecord]);
    campus.group.updateMatrixWorld(true);
    const stadium = campus.buildingObjects.get('stadium')!;
    const pool = stadium.getObjectByName('outdoor-swimming-pool');
    expect(pool).toBeDefined();
    if (pool) {
      const bounds = new THREE.Box3().setFromObject(pool);
      const size = bounds.getSize(new THREE.Vector3());
      expect(size.z).toBeGreaterThan(80);
      expect(size.x).toBeGreaterThan(16);
      expect(bounds.max.x).toBeLessThan(-80);
      expect(bounds.min.x).toBeGreaterThanOrEqual(-120);
      const centre = bounds.getCenter(new THREE.Vector3());
      const ray = new THREE.Raycaster(new THREE.Vector3(centre.x, 2, centre.z), new THREE.Vector3(0, -1, 0));
      expect(ray.intersectObject(pool, true).length).toBeGreaterThan(0);
      expect(ray.intersectObject(stadium.getObjectByName('six-lane-oval-running-track')!, true)).toHaveLength(0);
    }
    campus.dispose();
  });

  it('generates finite mesh coordinates and releases its shared geometry resources once', () => {
    const campus = createCampus(fixtures);
    const geometries = new Set<THREE.BufferGeometry>();
    const instancedMeshes = new Set<THREE.InstancedMesh>();
    campus.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      if (object instanceof THREE.InstancedMesh) instancedMeshes.add(object);
      geometries.add(object.geometry);
      const positions = object.geometry.getAttribute('position');
      for (let i = 0; i < positions.array.length; i++) expect(Number.isFinite(positions.array[i])).toBe(true);
    });
    expect(geometries.size).toBeGreaterThan(8);
    let disposed = 0;
    let instancesDisposed = 0;
    const instanceDisposeCounts = new Map<THREE.InstancedMesh, number>();
    geometries.forEach((geometry) => geometry.addEventListener('dispose', () => disposed++));
    instancedMeshes.forEach((instance) => instance.addEventListener('dispose', () => {
      instancesDisposed++;
      instanceDisposeCounts.set(instance, (instanceDisposeCounts.get(instance) ?? 0) + 1);
    }));
    expect(instancedMeshes.size).toBeGreaterThan(0);
    campus.update(12);
    campus.dispose();
    campus.dispose();
    expect(disposed).toBe(geometries.size);
    expect(instancesDisposed).toBe(instancedMeshes.size);
    instancedMeshes.forEach((instance) => expect(instanceDisposeCounts.get(instance)).toBe(1));
  });

  it('includes paired playable basketball hoops above the blue court', () => {
    const sports = fixtures.find((building) => building.id === 'courts')!;
    const campus = createCampus([{ ...sports, position: [0, 0, 0], width: 150, depth: 96 }]);
    const court = campus.buildingObjects.get('courts')!;
    const hoops: THREE.Object3D[] = [];
    court.traverse((object) => { if (object.name === 'basketball-rim') hoops.push(object); });
    expect(hoops).toHaveLength(2);
    const positions = hoops.map((hoop) => hoop.getWorldPosition(new THREE.Vector3()));
    expect(positions[0].y).toBeCloseTo(3.3, 1);
    expect(positions[1].y).toBeCloseTo(3.3, 1);
    expect(Math.abs(positions[0].z - positions[1].z)).toBeGreaterThan(20);
    for (const hoop of hoops) {
      const bounds = new THREE.Box3().setFromObject(hoop);
      expect(bounds.getSize(new THREE.Vector3()).x).toBeGreaterThan(0.7);
    }
    campus.dispose();
  });

  it('keeps the canal-side road clear of water between its designated bridges', () => {
    const campus = createCampus(buildings);
    campus.group.updateMatrixWorld(true);
    const water = campus.group.getObjectByName('eastern-water-canal')!;
    const roads: THREE.Object3D[] = [];
    campus.group.traverse((object) => { if (object.name === 'campus-road') roads.push(object); });
    for (const [x, z] of [[190, -130], [189, -160], [188, -180]]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(x, 5, z), new THREE.Vector3(0, -1, 0));
      expect(ray.intersectObject(water, true).length).toBeGreaterThan(0);
      expect(ray.intersectObjects(roads, true)).toHaveLength(0);
    }
    for (const z of [-130, -160, -180]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(199, 5, z), new THREE.Vector3(0, -1, 0));
      expect(ray.intersectObjects(roads, true).length).toBeGreaterThan(0);
      expect(ray.intersectObject(water, true)).toHaveLength(0);
    }
    campus.dispose();
  });
});
