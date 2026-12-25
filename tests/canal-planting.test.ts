import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createLandscape } from '../src/landscape';
import { buildings } from '../src/data';

function countInBand(mesh: THREE.InstancedMesh, minX: number, maxX: number, minZ: number, maxZ: number) {
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3();
  let count = 0;
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix);
    position.setFromMatrixPosition(matrix);
    if (position.x >= minX && position.x <= maxX && position.z >= minZ && position.z <= maxZ) count++;
  }
  return count;
}

describe('canal-bank planting', () => {
  it('keeps a denser road-side tree and shrub strip beside an open opposite lawn', () => {
    const { group } = createLandscape(buildings);
    const trunks = group.getObjectByName('tree-trunks') as THREE.InstancedMesh;
    const shrubs = group.getObjectByName('trimmed-hedges') as THREE.InstancedMesh;

    // Along the nearly straight reach from z=-400 to -300, the canal runs
    // around x=174 and the road-side tree line is the positive-X bank.
    const roadTrees = countInBand(trunks, 182, 197, -400, -300);
    const lawnTrees = countInBand(trunks, 151, 166, -400, -300);
    const roadShrubs = countInBand(shrubs, 178, 195, -400, -300);
    const lawnShrubs = countInBand(shrubs, 153, 170, -400, -300);

    expect(roadTrees).toBeGreaterThan(lawnTrees * 1.6);
    expect(lawnTrees).toBeGreaterThan(0);
    expect(roadShrubs).toBeGreaterThan(lawnShrubs * 1.35);
    expect(lawnShrubs).toBeGreaterThan(0);
  });
});
