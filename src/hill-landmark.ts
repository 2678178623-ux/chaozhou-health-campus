import * as THREE from 'three';

// Beside the higher landing, clear of both the ridge walk and the terrace link.
export const hillLandmarkSite = { x: -130, z: 78, clearance: 8.5 } as const;

/** Visual silhouette from scenery frames 21–32 and the 00:33 aerial. */
export function addHillLandmark(parent: THREE.Group, heightAt: (x: number, z: number) => number) {
  const { x, z } = hillLandmarkSite;
  const offsets = [-2.4, 0, 2.4];
  const heights = offsets.flatMap(dx => offsets.map(dz => heightAt(x + dx, z + dz)));
  const top = Math.max(...heights) + 0.2;
  const thickness = top - Math.min(...heights) + 0.25;

  const parts: { matrix: THREE.Matrix4; color: string }[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  function member(a: THREE.Vector3, b: THREE.Vector3, width: number, color: string, depth = width, yaw = 0) {
    const center = a.clone().lerp(b, 0.5);
    const offset = b.clone().sub(a);
    const scale = new THREE.Vector3(width, offset.length(), depth);
    const rotation = new THREE.Quaternion().setFromUnitVectors(up, offset.normalize());
    if (yaw) rotation.multiply(new THREE.Quaternion().setFromAxisAngle(up, yaw));
    parts.push({ matrix: new THREE.Matrix4().compose(center, rotation, scale), color });
  }
  const steel = '#727e86', brace = '#8a989c';
  const axis = (y: number) => new THREE.Vector3(0, y, 0);
  member(axis(-thickness), axis(0), 4.8, '#b5bab1');
  const vertex = (i: number, y: number, radius = 1.83 - 0.033 * y) => {
    const angle = i * Math.PI * 2 / 3;
    return new THREE.Vector3(radius * Math.sin(angle), y, radius * Math.cos(angle));
  };

  // The open triangular frame narrows above the trees. Preserve the gaps
  // between supports so it reads as a lattice against both sky and hillside.
  for (let i = 0; i < 3; i++) {
    member(vertex(i, 0), vertex(i, 32), 0.18, steel);
    for (let y = 0; y < 32; y += 4) {
      member(vertex(i, y), vertex(i + 1, y), 0.115, steel);
      member(vertex(i, y), vertex(i + 1, y + 4), 0.095, brace);
      member(vertex(i + 1, y), vertex(i, y + 4), 0.095, brace);
    }
    member(vertex(i, 32), vertex(i + 1, 32), 0.115, steel);
    member(vertex(i, 32), axis(33.4), 0.13, steel);
    for (const y of [27.4, 30.9]) {
      const r = y < 29 ? 1.74 : 1.43;
      const h = y < 29 ? 1.18 : 0.84;
      member(vertex(i, y), vertex(i, y, r), 0.14, steel);
      member(vertex(i, y - h, r), vertex(i, y + h, r), 0.58, '#d7dad5', 0.32, i * Math.PI * 2 / 3);
    }
  }
  member(axis(33.4), axis(37.6), 0.1, brace);
  const tower = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({
    roughness: 0.72, metalness: 0.18,
  }), parts.length);
  parts.forEach(({ matrix, color }, i) => {
    tower.setMatrixAt(i, matrix);
    tower.setColorAt(i, new THREE.Color(color));
  });
  tower.name = 'hill-lattice-tower';
  tower.position.set(x, top, z);
  tower.castShadow = tower.receiveShadow = true;
  tower.computeBoundingSphere();
  parent.add(tower);
}
