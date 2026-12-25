// @vitest-environment happy-dom
import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { createBicycle } from '../src/bicycle';
import { createCar } from '../src/car';
import type { Ride } from '../src/free-view';
import { createStudent } from '../src/student';
import type { CameraPose } from '../src/types';
import { bicycleRig, carRig, scooterRig, vehicleKinds, type VehicleKind } from '../src/vehicles';
import { createWalkScene } from '../src/walk-scene';
import type { WalkStatus } from '../src/walk-places';

const xAxis = new T.Vector3(1, 0, 0), zAxis = new T.Vector3(0, 0, 1), up = new T.Vector3(0, 1, 0);

function world(root: T.Object3D, name: string) {
  const node = root.getObjectByName(name);
  expect(node, name).toBeDefined();
  return node!.getWorldPosition(new T.Vector3());
}

describe('student riding poses', () => {
  it('puts both hands on the bicycle grips and the car wheel rim through turns', () => {
    const player = createStudent('player', false);
    const root = player.group;
    const carHands: Record<string, T.Vector3[]> = { left: [], right: [] };
    let elapsed = 1;
    const apply = (kind: 'bicycle' | 'car', turn: number) => {
      // Two frames with advancing time let the .42s swap blend finish; a
      // frozen elapsed would leave the rider in the outgoing pose (k=0).
      player.ride(elapsed, turn, 6, false, kind);
      elapsed += .5;
      player.ride(elapsed, turn, 6, false, kind);
      elapsed += .5;
      root.updateMatrixWorld(true);
    };
    for (const [kind, turn] of [['bicycle', -1], ['bicycle', 0], ['bicycle', 1], ['car', -1], ['car', 0], ['car', 1]] as const) {
      apply(kind, turn);
      for (const [side, label] of [[1, 'left'], [-1, 'right']] as const) {
        let goal: T.Vector3;
        if (kind === 'bicycle') {
          goal = new T.Vector3(side * bicycleRig.gripX, bicycleRig.gripY, bicycleRig.gripLocalZ)
            .applyAxisAngle(up, -turn * bicycleRig.steerTurn);
          goal.z += bicycleRig.steeringAxis;
        } else {
          goal = new T.Vector3(side * carRig.steeringRadius, 0, 0)
            .applyAxisAngle(zAxis, turn * carRig.wheelTurn)
            .applyAxisAngle(xAxis, carRig.wheelTilt)
            .add(new T.Vector3(...carRig.wheelCenter));
        }
        const hand = world(root, label + '-hand');
        if (kind === 'car') {
          carHands[label].push(hand.clone());
          expect(hand.distanceTo(goal), `car ${label} turn ${turn}`).toBeLessThan(.08);
        } else {
          expect(hand.distanceTo(goal), `bicycle ${label} turn ${turn}`).toBeLessThan(.08);
        }
      }
    }
    // Steering must move both hands around the rim rather than leaving them parked.
    for (const label of ['left', 'right'])
      expect(carHands[label][0].distanceTo(carHands[label][2]), label + ' steering').toBeGreaterThan(.05);
    player.dispose();
  });

  it('matches the bicycle pedal stroke and freezes the legs when stopped', () => {
    const player = createStudent('player', false);
    const bike = createBicycle(false);
    const speed = 6, dt = .1, distance = speed * dt;
    let elapsed = 0;
    player.ride(elapsed, 0, 0, false, 'bicycle');
    bike.update(0, 0, false, 0);
    // Standing still: no crank or leg phase advances.
    const rest = world(player.group, 'left-shoe').clone();
    elapsed += dt;
    player.ride(elapsed, 0, 0, false, 'bicycle');
    bike.update(0, 0, false, 0);
    expect(world(player.group, 'left-shoe').distanceTo(rest)).toBeLessThan(1e-6);
    // Riding: the shoes follow the same crank angle as the model's pedals.
    for (let i = 0; i < 6; i++) {
      elapsed += dt;
      player.ride(elapsed, 0, speed, false, 'bicycle');
      bike.update(distance, 0, false, 0);
      player.group.updateMatrixWorld(true);
      bike.group.updateMatrixWorld(true);
      const angle = bike.group.getObjectByName('bicycle-crank')!.rotation.x;
      for (const [side, label, pedal] of [[1, 'left', 'bicycle-pedal-left'], [-1, 'right', 'bicycle-pedal-right']] as const) {
        const phase = angle + (side > 0 ? Math.PI : 0);
        const goal = new T.Vector3(side * bicycleRig.pedalX,
          bicycleRig.crankY + bicycleRig.crankRadius * Math.cos(phase) + bicycleRig.footLift,
          bicycleRig.crankZ + bicycleRig.crankRadius * Math.sin(phase) + bicycleRig.footBack);
        expect(world(player.group, label + '-shoe').distanceTo(goal), `${label} stroke ${i}`).toBeLessThan(.09);
        // The shoe centre sits above and slightly behind the pedal spindle.
        const spindle = world(bike.group, pedal);
        expect(Math.abs(spindle.x - side * bicycleRig.pedalX)).toBeLessThan(.03);
        expect(goal.y - spindle.y).toBeCloseTo(bicycleRig.footLift, 2);
        expect(goal.z - spindle.z).toBeCloseTo(bicycleRig.footBack, 2);
      }
    }
    player.dispose(); bike.dispose();
  });

  it('keeps a seated car pose with feet in the footwell and restores walking', () => {
    const player = createStudent('player', false);
    const root = player.group;
    player.ride(1, 0, 12, false, 'car');
    root.updateMatrixWorld(true);
    for (const [side, label] of [[1, 'left'], [-1, 'right']] as const) {
      const goal = new T.Vector3(carRig.seatX + side * carRig.footX, carRig.footAnkleY, carRig.footZ);
      expect(world(root, label + '-shoe').distanceTo(goal), label + ' foot').toBeLessThan(.14);
      expect(new T.Box3().setFromObject(root.getObjectByName(label + '-shoe')!, true).min.y)
        .toBeGreaterThan(carRig.footTop - .12);
    }
    player.update(2, 0, false);
    expect(root.getObjectByName('ride-helmet')).toBeUndefined();
    expect(new T.Box3().setFromObject(root, true).min.y).toBeCloseTo(0, 4);
    player.dispose();
  });
});

describe('campus mascot rider and walk scene', () => {
  const pose: CameraPose = { position: [0, 2.2, 0], target: [0, 2.2, -1] };
  const names: Record<VehicleKind, string> = {
    scooter: 'electric-scooter', bicycle: 'bicycle', car: 'campus-car',
  };
  const ride = (kind: VehicleKind, distance = 0, speed = 6, steer = 0): Ride =>
    ({ kind, heading: 0, speed, steer, braking: false, distance });

  function harness() {
    let status: WalkStatus | null = null;
    // 该套件验证吉祥物骨架的握把/踏板 IK（rounded-foot 等命名），固定使用吉祥物角色；
    // 校服学生自带的骑乘 IK 由本文件前一组 createStudent 用例覆盖。
    const scene = createWalkScene([], [], () => 0, false, value => { status = value; }, 'xiaodaidai');
    const camera = new T.PerspectiveCamera(58, 16 / 9, .13, 5500);
    scene.start();
    let time = 0;
    const tick = (riding: Ride | null, dt = .05, selected?: VehicleKind) => {
      time += dt;
      const frame = scene.step(pose, camera, dt, time, 0, riding, undefined, selected);
      scene.group.updateMatrixWorld(true);
      return frame;
    };
    return { scene, camera, tick, get status() { return status; } };
  }

  it('lazily mounts the right chassis and helmet for each vehicle and reports status', () => {
    const h = harness();
    h.tick(null, .016);
    expect(h.status?.riding).toBe(false);
    expect(h.status?.vehicle).toBe('scooter');
    for (const kind of vehicleKinds) h.tick(ride(kind), .5);
    for (const kind of vehicleKinds) {
      h.tick(ride(kind), .5);
      const visible = vehicleKinds.filter(other => h.scene.group.getObjectByName(names[other])?.visible);
      expect(visible, kind).toEqual([kind]);
      const helmet = h.scene.group.getObjectByName('ride-helmet');
      expect(!!helmet, kind + ' helmet').toBe(kind !== 'car');
      expect(h.status?.riding).toBe(true);
      expect(h.status?.vehicle).toBe(kind);
      expect(h.status?.speedKmh).toBe(Math.round(6 * 2.4));
    }
    h.tick(null, .5);
    expect(vehicleKinds.some(kind => h.scene.group.getObjectByName(names[kind])?.visible)).toBe(false);
    expect(h.scene.group.getObjectByName('ride-helmet')).toBeUndefined();
    expect(h.status?.riding).toBe(false);
    expect(h.status?.vehicle).toBe('scooter');
    h.scene.dispose();
  });

  it('lands the mascot hands on grips and the steering wheel in vehicle space', () => {
    const h = harness();
    for (const [kind, turn] of [['scooter', .8], ['bicycle', -.7], ['car', 1]] as const) {
      h.tick(ride(kind, 0, 6, turn), .5);
      h.tick(ride(kind, 0, 6, turn), .5);
      const vehicle = h.scene.group.getObjectByName(names[kind])!;
      const player = h.scene.group.getObjectByName('student-player')!;
      // The mascot rig names 'left' on -X, unlike the detailed student rig.
      for (const [side, label] of [[-1, 'left'], [1, 'right']] as const) {
        let goal: T.Vector3;
        if (kind === 'scooter') {
          goal = new T.Vector3(side * scooterRig.gripX, .018, scooterRig.gripLocalZ)
            .applyAxisAngle(up, -turn * scooterRig.gripTurn);
          goal.y += scooterRig.gripY; goal.z += scooterRig.steeringAxis;
        } else if (kind === 'bicycle') {
          goal = new T.Vector3(side * bicycleRig.gripX, bicycleRig.gripY, bicycleRig.gripLocalZ)
            .applyAxisAngle(up, -turn * bicycleRig.steerTurn);
          goal.z += bicycleRig.steeringAxis;
        } else {
          goal = new T.Vector3(side * carRig.steeringRadius, 0, 0)
            .applyAxisAngle(zAxis, turn * carRig.wheelTurn)
            .applyAxisAngle(xAxis, carRig.wheelTilt)
            .add(new T.Vector3(...carRig.wheelCenter));
        }
        const local = vehicle.worldToLocal(world(player, label + '-hand'));
        expect(local.distanceTo(goal), `${kind} ${label} hand`).toBeLessThan(.06);
      }
      if (kind === 'car') {
        const spinner = vehicle.getObjectByName('car-steering-spinner')!;
        expect(spinner.rotation.z).toBeCloseTo(carRig.wheelTurn * turn);
        for (const label of ['left', 'right']) {
          const foot = player.getObjectByName(label + '-thigh')!.getObjectByName('rounded-foot')!;
          const local = vehicle.worldToLocal(foot.getWorldPosition(new T.Vector3()));
          expect(local.y).toBeGreaterThan(carRig.footTop);
          expect(local.y).toBeLessThan(carRig.footTop + .25);
          expect(local.z).toBeGreaterThan(0);
        }
      }
    }
    h.scene.dispose();
  });

  it('keeps the bicycle feet on the real pedals as the crank turns', () => {
    const h = harness();
    const dt = .05, speed = 6;
    h.tick(ride('bicycle', 0, speed), dt); // establish the pose without travel
    for (let i = 0; i < 12; i++) h.tick(ride('bicycle', speed * dt, speed), dt);
    const vehicle = h.scene.group.getObjectByName('bicycle')!;
    const player = h.scene.group.getObjectByName('student-player')!;
    const crank = vehicle.getObjectByName('bicycle-crank')!;
    expect(crank.rotation.x).toBeGreaterThan(1);
    const footHalf = .082 * 1.16;
    for (const [, label, pedal] of [[-1, 'left', 'bicycle-pedal-right'], [1, 'right', 'bicycle-pedal-left']] as const) {
      const foot = player.getObjectByName(label + '-thigh')!.getObjectByName('rounded-foot')!;
      const footLocal = vehicle.worldToLocal(foot.getWorldPosition(new T.Vector3()));
      const pedalLocal = vehicle.worldToLocal(world(vehicle, pedal));
      expect(Math.abs(footLocal.x - pedalLocal.x), label + ' x').toBeLessThan(.03);
      expect(Math.abs(footLocal.y - pedalLocal.y - bicycleRig.pedalTop - footHalf), label + ' lift').toBeLessThan(.04);
      expect(Math.abs(footLocal.z - pedalLocal.z + .03), label + ' z').toBeLessThan(.04);
    }
    h.scene.dispose();
  });

  it('swaps vehicles in place with a finite blended pose and no leftover models', () => {
    const h = harness();
    h.tick(ride('scooter'), .5);
    const player = h.scene.group.getObjectByName('student-player')!;
    const before = world(player, 'left-hand').clone();
    h.tick(ride('car'), .05);
    // The blend starts from the captured outgoing pose (k=0), so the first
    // frame must not pop, then eases into the new one over .42s.
    expect(world(player, 'left-hand').distanceTo(before)).toBeLessThan(1e-6);
    for (let i = 0; i < 10; i++) h.tick(ride('car'), .05);
    const settled = world(player, 'left-hand');
    expect(settled.distanceTo(before)).toBeGreaterThan(.1);
    expect(Number.isFinite(settled.x + settled.y + settled.z)).toBe(true);
    for (let i = 0; i < 3; i++) h.tick(ride('car'), .05);
    expect(world(player, 'left-hand').distanceTo(settled)).toBeLessThan(.01);
    expect(h.scene.group.getObjectByName('electric-scooter')!.visible).toBe(false);
    expect(h.scene.group.getObjectByName('campus-car')!.visible).toBe(true);
    expect(h.scene.group.getObjectByName('ride-helmet')).toBeUndefined();
    h.scene.dispose();
    expect(h.scene.group.getObjectByName('campus-car')).toBeUndefined();
    expect(h.scene.group.getObjectByName('electric-scooter')).toBeUndefined();
  });
});
