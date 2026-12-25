import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createCampus } from '../src/campus';
import { buildings } from '../src/data';

describe('exterior road grounding', () => {
  it('fills the former sky gaps between the campus, the highway and the frontage', () => {
    const campus = createCampus(buildings);
    campus.group.updateMatrixWorld(true);
    const apron = campus.group.getObjectByName('perimeter-ground-apron');
    expect(apron, 'continuous terrain around the campus').toBeDefined();
    const ray = new THREE.Raycaster();
    for (const [x, z] of [[-490, -300], [-490, 0], [-475, 250], [-400, 365], [-200, 380], [0, 390], [125, 400]]) {
      ray.set(new THREE.Vector3(x, 60, z), new THREE.Vector3(0, -1, 0));
      expect(ray.intersectObject(apron!, true)[0], `ground at ${x}, ${z}`).toBeDefined();
    }
    campus.dispose();
  });

  it('supports the full exterior road width and adjoining lamp feet close to their road elevation', () => {
    const campus = createCampus(buildings);
    campus.group.updateMatrixWorld(true);
    const apron = campus.group.getObjectByName('perimeter-ground-apron');
    expect(apron).toBeDefined();
    const landscape = campus.group.getObjectByName('landscape')!;
    const paths = landscape.userData.lightingPaths as { kind: string; width: number; points: [number,number,number][] }[];
    const ray = new THREE.Raycaster();
    for (const path of paths.filter(path => ['highway','entrance'].includes(path.kind))) {
      for (let i = 1; i < path.points.length; i++) {
        const a = new THREE.Vector3(...path.points[i - 1]), b = new THREE.Vector3(...path.points[i]);
        const tangent = b.clone().sub(a).setY(0).normalize();
        for (const t of [.05,.25,.5,.75,.95]) for (const side of [-1,0,1]) {
          const sample = a.clone().lerp(b,t).add(new THREE.Vector3(-tangent.z,0,tangent.x).multiplyScalar(side * (path.width / 2 + 2.2)));
          ray.set(new THREE.Vector3(sample.x, 60, sample.z), new THREE.Vector3(0,-1,0));
          const hit = ray.intersectObject(apron!, true)[0];
          // Some driveway points already sit on the original campus top.
          const original = ray.intersectObject(campus.group.getObjectByName('sculpted-campus-ground')!, true)[0];
          const support = [hit,original].filter(Boolean).sort((x,y)=>y.point.y-x.point.y)[0];
          expect(support, `support for ${path.kind} at ${sample.toArray()}`).toBeDefined();
          expect(sample.y-support.point.y, `road/terrain step at ${sample.toArray()}`).toBeGreaterThanOrEqual(-.15);
          expect(sample.y-support.point.y, `road/terrain gap at ${sample.toArray()}`).toBeLessThan(.65);
        }
      }
    }
    campus.dispose();
  });
});
