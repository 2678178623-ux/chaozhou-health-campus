import * as THREE from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { createCampus } from '../src/campus';
import { buildings } from '../src/data';

const records = buildings.filter(({ kind }) => kind === 'courtyard');
const campus = createCampus(records.map(b => ({ ...b, position: [0, 0, 0] })));
campus.group.updateMatrixWorld(true);
afterAll(() => campus.dispose());

function model(id: string) {
  return campus.buildingObjects.get(id)!;
}

function height(id: string, x: number, z: number) {
  const ray = new THREE.Raycaster(new THREE.Vector3(x, 50, z), new THREE.Vector3(0, -1, 0));
  return ray.intersectObject(model(id), true)[0]?.point.y;
}

describe('academic buildings from the campus flights', () => {
  it('gives the teaching link an open ground floor and a raised roof, with wall lettering on both faces', () => {
    const teaching = model('teaching');
    for (const x of [-6.5, 6.5]) {
      const passage = new THREE.Raycaster(new THREE.Vector3(x, 2, 38), new THREE.Vector3(0, 0, -1), 0, 70);
      expect(passage.intersectObject(teaching, true)).toHaveLength(0);
    }
    expect(height('teaching', 0, 9)).toBeGreaterThan(23);
    expect(height('teaching', 0, 24)).toBeLessThan(1);
    expect(teaching.getObjectByName('facade-school-seal')).toBeDefined();
    const titles = teaching.children.filter(mesh => mesh.userData.text === '教学楼');
    expect(titles.some(mesh => mesh.position.x > 57)).toBe(true);
    expect(titles.some(mesh => mesh.position.z > 10)).toBe(true);
  });

  it('opens three courts toward the hill and faces the canal-side pairs towards each other', () => {
    for (const id of ['training-1', 'training-2', 'training-3']) {
      expect(height(id, -29, 0)).toBeLessThan(1);
      expect(height(id, 29, 0)).toBeGreaterThan(23);
    }
    for (const id of ['training-4', 'training-5', 'training-6', 'admin']) {
      const front = id === 'training-4' || id === 'training-6' ? -28 : 28;
      expect(height(id, 0, front)).toBeLessThan(1);
      expect(height(id, 0, -front)).toBeGreaterThan(23);
      const fromCanal = new THREE.Raycaster(new THREE.Vector3(-42, 1.3, 30), new THREE.Vector3(1, 0, 0));
      const base = fromCanal.intersectObject(model(id), true)[0].object;
      expect(base.name).toBe('dark-architectural-details');
    }
  });

  it('faces ⑤ and ⑥ towards the gate on opposite sides of the library approach', () => {
    for (const id of ['training-5', 'training-6']) {
      const front = id === 'training-6' ? 1 : -1;
      const block = model(id);
      const letters = block.children.filter(mesh => mesh.userData.text);
      const face = letters.find(mesh => mesh.getWorldDirection(new THREE.Vector3()).x > 0.99)!;
      expect(face.userData.text).toBe(id === 'training-5' ? '实训楼⑤' : '实训楼⑥');
      expect(face.position.z * front).toBeGreaterThan(29);
      if (id === 'training-6')
        expect(letters.some(mesh => mesh.getWorldDirection(new THREE.Vector3()).z > 0.99)).toBe(true);
      for (const letter of letters) {
        const normal = letter.getWorldDirection(new THREE.Vector3());
        const ray = new THREE.Raycaster(letter.position.clone().addScaledVector(normal, 4), normal.negate());
        expect(ray.intersectObject(block, true)[0].object.name).toBe('ivory-architectural-details');
      }
      const towardEnd = new THREE.Vector3(0, 0, -front);
      for (const y of [7.25, 11.9, 16.55, 21.2]) {
        const ray = new THREE.Raycaster(new THREE.Vector3(-24.8, y, front * 40), towardEnd);
        expect(ray.intersectObject(block, true)[0].object.name).toBe('glass-architectural-details');
        const slit = new THREE.Raycaster(new THREE.Vector3(40, y, front * 27), new THREE.Vector3(-1, 0, 0));
        expect(slit.intersectObject(block, true)[0].object.name).toBe('glass-architectural-details');
      }
    }
  });

  it('keeps rooftop frames open between beams and mounts the grouped air units above the roof deck', () => {
    for (const x of [-43.35, 43.35]) {
      expect(height('teaching', x, 15.3)).toBeGreaterThan(25.5);
      expect(height('teaching', x, 17)).toBeLessThan(24.2);
      expect(height('teaching', x, -14.6)).toBeGreaterThan(26);
    }
  });

  it('keeps the wall signs on the exterior, the footprints bounded, and the window detail instanced', () => {
    for (const { id, name, width, depth } of records) {
      const group = model(id);
      const box = new THREE.Box3().setFromObject(group);
      expect(Math.max(-box.min.x, box.max.x)).toBeLessThanOrEqual(width / 2 + 2.5);
      expect(Math.max(-box.min.z, box.max.z)).toBeLessThanOrEqual(depth / 2 + 2.5);
      expect(group.children.filter(o => o instanceof THREE.InstancedMesh).length).toBeLessThanOrEqual(12);
      expect(group.children.some(mesh => mesh.userData.text === (id === 'admin' ? '行政楼' : name))).toBe(true);
      for (const sign of group.children.filter(mesh => mesh.userData.text)) {
        const inward = sign.getWorldDirection(new THREE.Vector3()).negate();
        const wall = new THREE.Raycaster(sign.position, inward, 0, 0.12).intersectObject(group, true);
        expect(wall.length, sign.userData.text).toBeGreaterThan(0);
      }
    }
  });
});
