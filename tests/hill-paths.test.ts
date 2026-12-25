import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createLandscape } from '../src/landscape';

describe('hill paths documented by the close aerial', () => {
  it('connects angular branches and rectangular terraces without an invented pavilion', () => {
    const landscape = createLandscape([]);
    landscape.group.updateMatrixWorld(true);
    const network = landscape.group.getObjectByName('hill-path-network');
    expect(network).toBeDefined();
    expect(landscape.group.getObjectByName('quiet-hexagonal-pergola')).toBeUndefined();
    const terraces: THREE.Object3D[] = [];
    network!.traverse(object => { if (object.name.startsWith('hill-terrace-')) terraces.push(object); });
    expect(terraces.length).toBeGreaterThanOrEqual(2);
    const hill = landscape.group.getObjectByName('central-elevated-park')!;
    for (const [x, z] of [[-165, 87], [-125, 96], [-80, 163], [-110, 35], [-177, 13], [-49, 102]]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(x, 80, z), new THREE.Vector3(0, -1, 0));
      const pathHit = ray.intersectObject(network!, true)[0];
      const hillHit = ray.intersectObject(hill, true)[0];
      expect(pathHit, `documented branch at ${x},${z}`).toBeDefined();
      expect(pathHit.point.y, `grounded branch at ${x},${z}`).toBeGreaterThan(hillHit.point.y);
      expect(pathHit.point.y - hillHit.point.y).toBeLessThan(1.5);
    }
  });

  it('keeps the full width of walk surfaces above terrain and anchors stairs in the hill', () => {
    const landscape = createLandscape([]);
    landscape.group.updateMatrixWorld(true);
    const hill = landscape.group.getObjectByName('central-elevated-park')!;
    const network = landscape.group.getObjectByName('hill-path-network')!;
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    let checkedSurfaces = 0, checkedStairs = 0;
    network.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      if (object.name.startsWith('hill-stair-')) {
        const bounds = new THREE.Box3().setFromObject(object);
        const center = bounds.getCenter(new THREE.Vector3());
        ray.ray.origin.set(center.x, 80, center.z);
        const hit = ray.intersectObject(hill, true)[0];
        expect(bounds.min.y).toBeLessThan(hit.point.y);
        expect(bounds.max.y).toBeGreaterThan(hit.point.y);
        checkedStairs++;
      } else if (object.name.startsWith('hill-walk-') || object.name.startsWith('hill-terrace-')) {
        const positions = object.geometry.getAttribute('position');
        for (let i = 0; i < positions.count; i += 7) {
          const vertex = new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(object.matrixWorld);
          ray.ray.origin.set(vertex.x, 80, vertex.z);
          const hit = ray.intersectObject(hill, true)[0];
          if (!hit) continue;
          expect(vertex.y - hit.point.y, `${object.name} at ${vertex.x},${vertex.z}`).toBeGreaterThan(0.06);
          expect(vertex.y - hit.point.y).toBeLessThan(0.65);
          checkedSurfaces++;
        }
      }
    });
    expect(checkedSurfaces).toBeGreaterThan(100);
    expect(checkedStairs).toBeGreaterThan(20);
  });
});
