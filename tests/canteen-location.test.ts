import { afterAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createBuilding, createBuildingKit } from '../src/buildings';
import { buildings } from '../src/data';
const canteen = buildings.find(b => b.id === 'canteen-1')!;
const library = buildings.find(b => b.id === 'library')!;
const kit = createBuildingKit();
const models = buildings.map(b => createBuilding(b, kit));
const boxes = models.map(model => { model.updateMatrixWorld(true); return new THREE.Box3().setFromObject(model); });
const dining = boxes[buildings.indexOf(canteen)];
afterAll(() => {
  models.forEach(model => model.traverse(o => { if (o instanceof THREE.InstancedMesh) o.dispose(); }));
  kit.box.dispose(); kit.cylinder.dispose();
  Object.values(kit.materials).forEach(m => m.dispose());
});
describe('first canteen beside the library toward the dormitories', () => {
  it('places it adjacent to the library on its dormitory side', () => {
    expect(canteen.position[2]).toBeLessThan(library.position[2]);
    expect(Math.hypot(canteen.position[0]-library.position[0],canteen.position[2]-library.position[2])).toBeLessThan(125);
    expect(canteen.description).toContain('图书馆');
    expect(canteen.description).toContain('宿舍');
    expect(canteen.photoCaption).not.toContain('之间');
  });
  it('leaves actual geometry clear of every other building and the north road', () => {
    boxes.forEach((box,i) => {
      if (buildings[i] !== canteen) expect(dining.clone().expandByScalar(3).intersectsBox(box),buildings[i].name).toBe(false);
    });
    expect(dining.min.z - (-225 + 8/2)).toBeGreaterThanOrEqual(3);
  });
});
