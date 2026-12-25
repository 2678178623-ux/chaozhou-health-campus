import { expect, it } from 'vitest';
import * as THREE from 'three';
import { createCampus } from '../src/campus';
import { buildings } from '../src/data';

it('keeps the landscaped waterline below the bridges and joins the library to the cross street', () => {
  const campus = createCampus(buildings);
  try {
    campus.group.updateMatrixWorld(true);
    const bank = campus.group.getObjectByName('canal-stone-banks')!;
    const bridge = campus.group.getObjectByName('library-axis-stone-bridge')!;
    const water = campus.group.getObjectByName('eastern-water-canal')!;
    const roads: THREE.Object3D[] = [];
    campus.group.traverse(obj => { if (obj.name === 'campus-road') roads.push(obj); });
    const down = (x: number,z: number) => new THREE.Raycaster(new THREE.Vector3(x, 8, z),new THREE.Vector3(0,-1,0));
    for (const x of [170,192]) {
      const ray = down(x,-125);
      expect(ray.intersectObject(bank)[0].point.y).toBeLessThan(ray.intersectObject(bridge)[0].point.y);
    }
    expect(down(161,-55).intersectObject(bank)[0].point.y).toBeGreaterThan(.7);
    expect(down(174,-55).intersectObject(water)[0].point.y).toBeCloseTo(.15);
    for (const [x,z] of [[150,-110],[150,-81],[141,-56],[119,-30],[114,-13]]) {
      const ray = down(x,z);
      expect(ray.intersectObjects(roads).length).toBeGreaterThan(0);
      expect(ray.intersectObject(water)).toHaveLength(0);
    }
  } finally {
    campus.dispose();
  }
});

it('provides a clear stone approach across the canal to the library entrance', () => {
  const campus = createCampus(buildings);
  campus.group.updateMatrixWorld(true);
  const landscape = campus.group.getObjectByName('landscape')!;
  for (const x of [143, 160, 175, 183, 193, 205, 215]) {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 100, -125), new THREE.Vector3(0, -1, 0));
    const surface = ray.intersectObject(landscape, true)[0];
    expect(surface, `approach at X=${x}`).toBeDefined();
    expect(surface.point.y, `dry surface at X=${x}`).toBeGreaterThan(0.4);
    expect(surface.point.y, `unobstructed approach at X=${x}`).toBeLessThan(2);
  }
  campus.dispose();
});

it('routes the western perimeter road outside the grandstand and pool precinct', () => {
  const campus = createCampus(buildings);
  campus.group.updateMatrixWorld(true);
  const roads: THREE.Object3D[] = [];
  campus.group.traverse(object => { if (object.name === 'campus-road') roads.push(object); });
  const ray = new THREE.Raycaster(new THREE.Vector3(-452, 20, 50), new THREE.Vector3(0, -1, 0));
  expect(ray.intersectObjects(roads, true).length).toBeGreaterThan(0);
  const hill = campus.group.getObjectByName('central-elevated-park')!;
  const junctions = [[-247,193],[-211,193],[-190,206],[-174,206],[-146,211],[-146,306]];
  for (let i=1; i<junctions.length; i++) {
    const [x,z] = junctions[i-1], [nextX,nextZ] = junctions[i];
    for (let j=0; j<=20; j++) {
      ray.ray.origin.set(x + (nextX-x)*j/20, 30, z + (nextZ-z)*j/20);
      const surface = ray.intersectObjects(roads)[0];
      expect(surface, 'continuous road between the stand and training centre').toBeDefined();
      expect(surface.point.y).toBeGreaterThan(ray.intersectObject(hill)[0]?.point.y ?? -1);
    }
  }
  campus.dispose();
});
