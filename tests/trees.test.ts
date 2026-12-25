import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createGrove } from '../src/trees';

function assemble(near: number, far = 0) {
  const grove = createGrove(), group = new THREE.Group();
  for (let i = 0; i < near + far; i++) grove.add(10 + i * 15, 8, 12, 1, i >= near);
  grove.finish(group);
  return group.children as THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[];
}

describe('instanced campus planting', () => {
  it('keeps roots on the terrain, branches below the foliage, and the original approximate height', () => {
    const trees = assemble(1);
    const trunks = trees.find(tree => tree.name === 'tree-trunks')!;
    const bounds = new THREE.Box3();
    for (const tree of trees) bounds.expandByObject(tree);
    expect(bounds.min.y).toBeCloseTo(8);
    expect(bounds.max.y - 8).toBeGreaterThan(7);
    expect(bounds.max.y - 8).toBeLessThan(15);
    const branches = new THREE.Box3().setFromObject(trunks).getSize(new THREE.Vector3());
    expect(branches.x).toBeGreaterThan(2);
    expect(branches.z).toBeGreaterThan(2);
    expect(branches.y).toBeLessThan(bounds.max.y - 8);
  });

  it('uses a fixed batch count, with a cheaper opaque mesh on the distant ridge', () => {
    const trees = assemble(900, 200);
    expect(trees.length).toBeLessThanOrEqual(7);
    let triangles = 0;
    for (const tree of trees) {
      expect(tree).toBeInstanceOf(THREE.InstancedMesh);
      expect(tree.material.transparent).toBe(false);
      expect(tree.geometry.getAttribute('color').count).toBe(tree.geometry.getAttribute('position').count);
      expect(tree.boundingSphere!.radius).toBeGreaterThan(0);
      triangles += tree.geometry.index!.count / 3 * tree.count;
    }
    expect(triangles).toBeLessThan(160000);
    const ridge = trees.find(tree => tree.name === 'distant-tree-canopy')!;
    expect(ridge.count).toBe(200);
    expect(ridge.material.map).toBeNull();
    expect(ridge.geometry.index!.count / 3).toBeLessThanOrEqual(30);
    expect(ridge.castShadow).toBe(false);
  });

  it('reuses one locally generated leaf texture and disposes it with its material', () => {
    const leaves = assemble(100).filter(tree => tree.material.map);
    expect(leaves.length).toBe(4);
    const leaf = leaves[0].material;
    expect(leaves.every(tree => tree.material === leaf)).toBe(true);
    expect(leaf.alphaTest).toBeGreaterThan(0);
    expect(leaf.map).toBeInstanceOf(THREE.DataTexture);
    const released = vi.fn();
    leaf.map!.addEventListener('dispose', released);
    leaf.dispose();
    expect(released).toHaveBeenCalledOnce();
  });

  it('keeps repeated builds deterministic and omits unused foliage for a distant-only grove', () => {
    const a = assemble(5), b = assemble(5);
    expect(a.map(batch => batch.instanceMatrix.array)).toEqual(b.map(batch => batch.instanceMatrix.array));
    expect(assemble(0, 30)).toHaveLength(1);
    expect(assemble(0)).toHaveLength(0);
  });
});
