// @vitest-environment happy-dom
import * as T from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createBicycle } from '../src/bicycle';
import { createCar } from '../src/car';
import { bicycleRig, carRig } from '../src/vehicles';

const named = (root: T.Object3D, name: string) => {
  const node = root.getObjectByName(name);
  expect(node, name).toBeDefined();
  return node!;
};

describe('campus bicycle', () => {
  it('links wheels, steering fork, crank and pedals to the same travel distance', () => {
    const bike = createBicycle(false);
    const rear = named(bike.group, 'bicycle-rear-wheel');
    const front = named(bike.group, 'bicycle-front-wheel');
    const steering = named(bike.group, 'bicycle-steering');
    const crank = named(bike.group, 'bicycle-crank');
    const pedalRight = named(bike.group, 'bicycle-pedal-right');
    const pedalLeft = named(bike.group, 'bicycle-pedal-left');
    expect(steering.position.z).toBeCloseTo(bicycleRig.steeringAxis);
    expect(crank.position.y).toBeCloseTo(bicycleRig.crankY);

    const travel = bicycleRig.radius;
    bike.update(travel, 1, true, 1);
    expect(rear.rotation.x).toBeCloseTo(1);
    expect(front.rotation.x).toBe(rear.rotation.x);
    expect(steering.rotation.y).toBeCloseTo(-bicycleRig.steerTurn);
    expect(crank.rotation.x).toBeCloseTo(1 / bicycleRig.crankRatio);
    expect(pedalRight.rotation.x).toBeCloseTo(-crank.rotation.x);
    expect(pedalLeft.rotation.x).toBeCloseTo(-crank.rotation.x);

    // Pedals stay level in world space while the crank turns underneath them.
    bike.group.updateMatrixWorld(true);
    for (const pedal of [pedalLeft, pedalRight]) {
      const up = new T.Vector3(0, 1, 0).applyQuaternion(pedal.getWorldQuaternion(new T.Quaternion()));
      expect(up.y).toBeGreaterThan(.999);
    }
    bike.dispose();
  });

  it('lights the headlamp at night, reddens the rear light under braking and resets', () => {
    const bike = createBicycle(false);
    const head = named(bike.group, 'bicycle-headlamp') as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>;
    const tail = named(bike.group, 'bicycle-brake-light') as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>;
    bike.update(0, 0, false, 0);
    const dim = head.material.color.r, calm = tail.material.color.r;
    bike.update(0, 0, true, 1);
    expect(head.material.color.r).toBeGreaterThan(dim);
    expect(tail.material.color.r).toBeGreaterThan(calm);
    expect(tail.material.color.g).toBeLessThan(.2);
    bike.reset();
    expect(named(bike.group, 'bicycle-crank').rotation.x).toBe(0);
    expect(named(bike.group, 'bicycle-rear-wheel').rotation.x).toBe(0);
    bike.dispose();
  });

  it('keeps the frame on the ground and releases shared resources exactly once', () => {
    const bike = createBicycle(true);
    const rear = named(bike.group, 'bicycle-rear-wheel') as T.Mesh;
    const front = named(bike.group, 'bicycle-front-wheel') as T.Mesh;
    expect(front.geometry).toBe(rear.geometry);
    const lowest = new T.Box3().setFromObject(bike.group, true).min.y;
    expect(lowest).toBeGreaterThan(-.1);
    expect(lowest).toBeLessThan(.05);
    // Reduced motion freezes the wheels but the steering still follows input.
    bike.update(5, -1, false, 0);
    expect(rear.rotation.x).toBe(0);
    expect(named(bike.group, 'bicycle-steering').rotation.y).toBeCloseTo(bicycleRig.steerTurn);
    const disposed = vi.fn();
    rear.geometry.addEventListener('dispose', disposed);
    bike.dispose(); bike.dispose();
    expect(disposed).toHaveBeenCalledTimes(1);
  });
});

describe('campus car', () => {
  it('yaws the front pivots and spinner together and rolls all four wheels by travel', () => {
    const car = createCar(false);
    const spinner = named(car.group, 'car-steering-spinner');
    const pivotLeft = named(car.group, 'car-front-left-pivot');
    const pivotRight = named(car.group, 'car-front-right-pivot');
    const wheels = ['car-rear-left-wheel', 'car-rear-right-wheel', 'car-front-left-wheel', 'car-front-right-wheel']
      .map(name => named(car.group, name));
    expect(named(car.group, 'car-steering').position.toArray()).toEqual([...carRig.wheelCenter]);

    car.update(carRig.wheelRadius, 1, true, 1);
    expect(spinner.rotation.z).toBeCloseTo(carRig.wheelTurn);
    expect(pivotLeft.rotation.y).toBeCloseTo(-carRig.wheelTurn);
    expect(pivotRight.rotation.y).toBe(pivotLeft.rotation.y);
    for (const wheel of wheels) expect(wheel.rotation.x).toBeCloseTo(1);

    car.update(0, -1, false, 0);
    expect(spinner.rotation.z).toBeCloseTo(-carRig.wheelTurn);
    expect(pivotLeft.rotation.y).toBeCloseTo(carRig.wheelTurn);
    car.dispose();
  });

  it('places the hand anchors on the steering rim and shares its turn with the rider', () => {
    const car = createCar(false);
    const spinner = named(car.group, 'car-steering-spinner');
    const left = named(car.group, 'car-grip-left');
    const right = named(car.group, 'car-grip-right');
    expect(left.parent).toBe(spinner);
    expect(right.parent).toBe(spinner);
    expect(left.position.x).toBeCloseTo(-carRig.steeringRadius);
    expect(right.position.x).toBeCloseTo(carRig.steeringRadius);
    for (const turn of [-1, 0, 1]) {
      car.update(0, turn, false, 0);
      car.group.updateMatrixWorld(true);
      for (const [side, grip] of [[-1, left], [1, right]] as const) {
        const expected = new T.Vector3(side * carRig.steeringRadius, 0, 0)
          .applyAxisAngle(new T.Vector3(0, 0, 1), turn * carRig.wheelTurn)
          .applyAxisAngle(new T.Vector3(1, 0, 0), carRig.wheelTilt)
          .add(new T.Vector3(...carRig.wheelCenter));
        expect(grip.getWorldPosition(new T.Vector3()).distanceTo(expected), `turn ${turn}`).toBeLessThan(1e-6);
      }
    }
    car.dispose();
  });

  it('brightens lamps at night and under braking, resets and disposes once', () => {
    const car = createCar(false);
    const head = named(car.group, 'car-headlamp-left') as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>;
    const tail = named(car.group, 'car-brake-light-left') as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>;
    const dim = head.material.color.r, calm = tail.material.color.r;
    car.update(0, 0, true, 1);
    expect(head.material.color.r).toBeGreaterThan(dim);
    expect(tail.material.color.r).toBeGreaterThan(calm);
    car.reset();
    expect(named(car.group, 'car-steering-spinner').rotation.z).toBe(0);
    expect(named(car.group, 'car-front-left-pivot').rotation.y).toBe(0);
    expect(named(car.group, 'car-rear-left-wheel').rotation.x).toBe(0);
    // Part.mesh bakes a separate indexed geometry per rigid part; disposeTree
    // must still release each of them exactly once despite shared materials.
    const geometries = new Set<T.BufferGeometry>();
    car.group.traverse(node => { if (node instanceof T.Mesh) geometries.add(node.geometry); });
    expect(geometries.size).toBeGreaterThan(3);
    const releases = [...geometries].map(geometry => {
      let count = 0; geometry.addEventListener('dispose', () => count++); return () => count;
    });
    const lowest = new T.Box3().setFromObject(car.group, true).min.y;
    expect(lowest).toBeGreaterThan(-.1);
    expect(lowest).toBeLessThan(.05);
    car.dispose(); car.dispose();
    expect(releases.map(count => count())).toEqual(releases.map(() => 1));
  });

  it('freezes wheel spin but keeps steering under reduced motion', () => {
    const car = createCar(true);
    car.update(10, .5, false, 0);
    expect(named(car.group, 'car-rear-left-wheel').rotation.x).toBe(0);
    expect(named(car.group, 'car-steering-spinner').rotation.z).toBeCloseTo(carRig.wheelTurn * .5);
    car.dispose();
  });
});
