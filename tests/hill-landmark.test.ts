import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createCampus } from '../src/campus';
import { buildings } from '../src/data';
import { addHillLandmark, hillLandmarkSite } from '../src/hill-landmark';

describe('ridge landmark', () => {
  const { x, z, clearance } = hillLandmarkSite;
  it('seats a small level plinth in the slope and batches the open frame in one draw', () => {
    const parent = new THREE.Group();
    const heightAt = (u: number, v: number) => 26 + 0.15 * (u - x) - 0.12 * (v - z);
    addHillLandmark(parent, heightAt);
    parent.updateMatrixWorld(true);
    expect(parent.children).toHaveLength(1);
    const tower = parent.children[0] as THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
    expect(tower.isInstancedMesh).toBe(true);
    expect(tower.instanceMatrix.array.every(Number.isFinite)).toBe(true);
    const bounds = new THREE.Box3().setFromObject(tower);
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    for (const dx of [-2.3, 2.3]) for (const dz of [-2.3, 2.3]) {
      ray.ray.origin.set(x + dx, 80, z + dz);
      const ground = heightAt(x + dx, z + dz);
      expect(bounds.min.y).toBeLessThan(ground);
      expect(ray.intersectObject(tower)[0].point.y).toBeGreaterThan(ground);
    }
    expect(bounds.max.y - tower.position.y).toBeGreaterThan(30);
    expect(bounds.max.x - bounds.min.x).toBeLessThan(5);
    const through = new THREE.Raycaster(new THREE.Vector3(x + 0.33, tower.position.y + 10.8, z + 6), new THREE.Vector3(0, 0, -1));
    expect(through.intersectObject(tower)).toHaveLength(0);
    tower.geometry.dispose();
    tower.material.dispose();
    tower.dispose();
  });

  it('leaves the landing, railings, paths, lamps and tree crowns clear on the actual hill', () => {
    const campus = createCampus(buildings);
    campus.group.updateMatrixWorld(true);
    const hill = campus.group.getObjectByName('central-elevated-park')!;
    const tower = campus.group.getObjectByName('hill-lattice-tower')!;
    expect(tower).toBeDefined();
    const bounds = new THREE.Box3().setFromObject(tower);
    const down = new THREE.Raycaster(new THREE.Vector3(x, 100, z), new THREE.Vector3(0, -1, 0));
    const ground = down.intersectObject(hill)[0].point.y;
    expect(bounds.min.y).toBeLessThan(ground);
    expect(tower.position.y).toBeGreaterThan(ground);
    const network = campus.group.getObjectByName('hill-path-network')!;
    network.traverse(part => {
      if (part instanceof THREE.Mesh) expect(bounds.intersectsBox(new THREE.Box3().setFromObject(part)), part.name).toBe(false);
    });
    const trunks = campus.group.getObjectByName('tree-trunks') as THREE.InstancedMesh;
    const m = new THREE.Matrix4(), p = new THREE.Vector3();
    let nearestTree = Infinity;
    for (let i = 0; i < trunks.count; i++) {
      trunks.getMatrixAt(i, m);
      p.setFromMatrixPosition(m).applyMatrix4(trunks.matrixWorld);
      nearestTree = Math.min(nearestTree, Math.hypot(p.x - x, p.z - z));
    }
    expect(nearestTree).toBeGreaterThanOrEqual(clearance);
    const lamps = campus.group.getObjectByName('landscape')!.userData.lamps as { position: number[] }[];
    expect(lamps.some(({ position: [u, , v] }) => Math.hypot(u - x, v - z) < 4)).toBe(false);
    campus.dispose();
  });
});
