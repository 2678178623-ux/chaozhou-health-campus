import { afterAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createCampus } from '../src/campus';
import { buildings } from '../src/data';

describe('entrance buildings from the December footage', () => {
  const records = buildings.filter(({ id }) => id === 'training-center' || id === 'gym');
  const campus = createCampus(records);
  campus.group.updateMatrixWorld(true);
  afterAll(() => campus.dispose());

  const centre = campus.buildingObjects.get('training-center')!;
  const gym = campus.buildingObjects.get('gym')!;
  function roofAt(model: THREE.Group, x: number, z: number) {
    const from = model.localToWorld(new THREE.Vector3(x, 80, z));
    const hit = new THREE.Raycaster(from, new THREE.Vector3(0, -1, 0)).intersectObject(model, true)[0];
    return hit.point.y;
  }
  function frontAt(model: THREE.Group, x: number, y: number) {
    const from = model.localToWorld(new THREE.Vector3(x, y, 60));
    const hit = new THREE.Raycaster(from, new THREE.Vector3(0, 0, -1)).intersectObject(model, true)[0];
    return hit.object as THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
  }

  it('opens the L-shaped training centre toward the hill, with a low annex and stepped entry', () => {
    expect(roofAt(centre, -36, -20)).toBeGreaterThan(27);
    expect(roofAt(centre, 24, 20)).toBeGreaterThan(27);
    expect(roofAt(centre, -9, -16)).toBeLessThan(1);
    const annex = roofAt(centre, 28, -16);
    expect(annex).toBeGreaterThan(9);
    expect(annex).toBeLessThan(16);
    expect(roofAt(centre, 7, -16)).toBeGreaterThan(roofAt(centre, 2, -16));
  });

  it('faces the entrance road with ribbed glazing and a curtain wall over the lobby', () => {
    expect(frontAt(centre, -34, 18).name).toBe('glass-architectural-details');
    expect(frontAt(centre, -11.25, 18).name).toBe('white-architectural-details');
    expect(frontAt(centre, -9.3, 18.75).name).toBe('glass-architectural-details');
    expect(frontAt(centre, -9.3, 17.35).name).toBe('dark-architectural-details');
  });

  it('mounts the vertical names on both exposed faces and the red name above the parapet', () => {
    for (const model of [centre, gym]) {
      const labels = model.children.filter(c => c.userData.text === model.name);
      expect(labels).toHaveLength(2);
      for (const label of labels) {
        const inward = label.getWorldDirection(new THREE.Vector3()).negate();
        const from = label.getWorldPosition(new THREE.Vector3());
        const wall = new THREE.Raycaster(from, inward).intersectObject(model, true)[0];
        expect(wall.object.name).toBe('roseStone-architectural-details');
        expect(wall.distance).toBeGreaterThan(0.05);
        expect(wall.distance).toBeLessThan(0.15);
      }
    }
    const name = centre.children.find(c => c.userData.text === '广东潮州卫生健康职业学院')!;
    expect(new THREE.Box3().setFromObject(name).min.y).toBeGreaterThan(roofAt(centre, 0, 33.7));
  });

  it('models the gym slots, uninterrupted high windows, open gallery and long-span roof', () => {
    for (const x of [-33, -28, -23, 8, 28]) expect(frontAt(gym, x, 15.7).name).toBe('glass-architectural-details');
    expect(frontAt(gym, -15, 15.7).name).toBe('roseStone-architectural-details');
    expect(roofAt(gym, 0, 2)).toBeGreaterThan(24);
    const gallery = gym.localToWorld(new THREE.Vector3(43, 5, 0));
    const floor = new THREE.Raycaster(gallery, new THREE.Vector3(0, -1, 0)).intersectObject(gym, true)[0];
    expect(floor.point.y).toBeLessThan(0.5);
  });

  it('stays inside the existing plots, batches details and uses the campus night lighting', () => {
    for (const record of records) {
      const model = campus.buildingObjects.get(record.id)!;
      const bounds = new THREE.Box3().setFromObject(model);
      const [x, , z] = record.position;
      expect(Math.max(x - bounds.min.x, bounds.max.x - x)).toBeLessThanOrEqual(record.width / 2 + 0.01);
      expect(Math.max(z - bounds.min.z, bounds.max.z - z)).toBeLessThanOrEqual(record.depth / 2 + 0.01);
      expect(model.children.filter(c => c instanceof THREE.InstancedMesh).length).toBeLessThan(15);
    }
    const glazing = frontAt(centre, -34, 18).material;
    expect(frontAt(gym, -33, 15.7).material).toBe(glazing);
    campus.setEnvironment({ hour: 22, weather: 'clear' });
    expect(glazing.emissiveIntensity).toBeGreaterThan(0);
    campus.setEnvironment({ hour: 12, weather: 'clear' });
    expect(glazing.emissiveIntensity).toBe(0);
  });
});
