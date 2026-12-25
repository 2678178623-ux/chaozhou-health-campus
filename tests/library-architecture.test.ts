import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createCampus } from '../src/campus';
import { buildings } from '../src/data';

describe('library entrance canopy', () => {
  it('uses a glazed curved cover with the visible diagonal facade braces', () => {
    const campus = createCampus([buildings.find(({ id }) => id === 'library')!]);
    try {
      campus.group.updateMatrixWorld(true);
      const library = campus.buildingObjects.get('library')!;
      const canopy = library.getObjectByName('library-glass-canopy') as THREE.Mesh;
      expect(canopy).toBeDefined();
      expect(canopy.material).toBeInstanceOf(THREE.MeshPhysicalMaterial);
      expect((canopy.material as THREE.MeshPhysicalMaterial).transparent).toBe(true);
      expect((canopy.material as THREE.MeshPhysicalMaterial).opacity).toBeCloseTo(.62);

      const braces = library.children.filter(object => object.name === 'library-canopy-support');
      expect(braces).toHaveLength(11);
      for (const brace of braces) {
        expect(brace).toBeInstanceOf(THREE.Mesh);
        const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(brace.quaternion);
        expect(axis.y).toBeGreaterThan(.3);
        expect(axis.y).toBeLessThan(.5);
        expect(Math.hypot(axis.x, axis.z)).toBeGreaterThan(.85);
      }

      // The braces remain inside the canopy's established projection and do
      // not change its forecourt-side footprint.
      const canopyBounds = new THREE.Box3().setFromObject(canopy);
      const braceBounds = new THREE.Box3().setFromObject(new THREE.Group());
      for (const brace of braces) braceBounds.union(new THREE.Box3().setFromObject(brace));
      expect(braceBounds.max.x).toBeLessThan(canopyBounds.max.x + 1);
      expect(braceBounds.min.x).toBeGreaterThan(canopyBounds.min.x - 1);
      expect(braceBounds.max.z).toBeLessThan(canopyBounds.max.z + 1);
      expect(braceBounds.min.z).toBeGreaterThan(canopyBounds.min.z - 1);
    } finally {
      campus.dispose();
    }
  });

  it('keeps the oval academic exchange centre in one hideable group so the first-floor interior can open up', () => {
    const campus = createCampus([buildings.find(({ id }) => id === 'library')!]);
    try {
      campus.group.updateMatrixWorld(true);
      const library = campus.buildingObjects.get('library')!;
      const hall = library.getObjectByName('library-exchange-hall') as THREE.Group;
      expect(hall).toBeInstanceOf(THREE.Group);
      expect(hall.parent).toBe(library);
      // 默认可见：室外与航拍看到的仍是完整的椭圆学术交流中心与屋顶花园。
      expect(hall.visible).toBe(true);
      for (const name of ['academic-exchange-centre', 'exchange-upper-windows', 'exchange-roof-edge', 'exchange-roof-paving', 'exchange-rooftop-railing', 'exchange-garden-shrubs']) {
        expect(hall.getObjectByName(name), name).toBeDefined();
        expect(library.getObjectByName(name)?.parent?.name ?? '').not.toBe('图书馆');
      }
      expect(hall.children.filter(c => c.name === 'exchange-roof-garden')).toHaveLength(6);
      expect(hall.children.filter(c => c.name === 'facade-lettering').map(c => c.userData.text)).toEqual(['学术交流中心']);
      // 鼓形体位置与体量不变：顶面约 9m，东缘越过 x=120（因此需要进馆时隐藏，才能露出中庭）。
      const drum = new THREE.Box3().setFromObject(hall.getObjectByName('academic-exchange-centre')!);
      expect(drum.max.y).toBeCloseTo(9.0, 1);
      expect(drum.min.x).toBeLessThan(60);
      expect(drum.max.x).toBeGreaterThan(120);
      // 鼓形体横在中庭里（x 56–121）：中庭内 x=120 处仍被它包住，所以玩家走进来之后必须隐藏整组。
      hall.visible = false;
      library.updateMatrixWorld(true);
      const hallBounds = new THREE.Box3().setFromObject(hall);
      expect(hallBounds.containsPoint(new THREE.Vector3(120, 2.78, -125))).toBe(true);
      expect(hallBounds.containsPoint(new THREE.Vector3(118, 2.78, -125))).toBe(true);
      expect(hallBounds.containsPoint(new THREE.Vector3(128, 2.78, -125))).toBe(false);
    } finally {
      campus.dispose();
    }
  });
});
