// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { FreeView, bindFreeView } from '../src/free-view';
import type { CameraPose } from '../src/types';
import {
  bicycleRig, carRig, defaultVehicle, isVehicleKind, scooterRig,
  vehicleKinds, vehicleSpecs, type VehicleKind,
} from '../src/vehicles';

const start: CameraPose = { position: [0, 2.2, 0], target: [0, 2.2, -1] };
const throttle = { forward: 1, right: 0, up: 0 };

describe('vehicle catalogue', () => {
  it('offers scooter, bicycle and car with a scooter default and a strict kind guard', () => {
    expect(vehicleKinds).toEqual(['scooter', 'bicycle', 'car']);
    expect(defaultVehicle).toBe('scooter');
    for (const kind of vehicleKinds) expect(isVehicleKind(kind)).toBe(true);
    for (const value of ['truck', '', null, undefined, 3, {}]) expect(isVehicleKind(value)).toBe(false);
  });

  it('gives every vehicle distinct handling, framing, collision and lighting anchors', () => {
    for (const kind of vehicleKinds) {
      const spec = vehicleSpecs[kind];
      expect(spec.name, kind).toBeTruthy();
      expect(spec.icon, kind).toBe(kind);
      expect(spec.boostSpeed, kind).toBeGreaterThan(spec.maxSpeed);
      expect(spec.maxSpeed, kind).toBeGreaterThan(spec.reverseSpeed);
      expect(spec.turnLow, kind).toBeGreaterThan(spec.turnHigh);
      expect(spec.nose, kind).toBeGreaterThan(0);
      expect(spec.tail, kind).toBeLessThan(0);
      expect(spec.cameraDistance, kind).toBeGreaterThan(0);
      expect(spec.shadowWidth, kind).toBeGreaterThan(0);
      expect(spec.headlamp, kind).toHaveLength(3);
      expect(spec.headlamp.every(Number.isFinite), kind).toBe(true);
    }
    expect(vehicleSpecs.car.boostSpeed).toBeGreaterThan(vehicleSpecs.scooter.boostSpeed);
    expect(vehicleSpecs.bicycle.maxSpeed).toBeLessThan(vehicleSpecs.scooter.maxSpeed);
    expect(vehicleSpecs.bicycle.accel).toBeLessThan(vehicleSpecs.scooter.accel);
    expect(vehicleKinds.map(kind => vehicleSpecs[kind].key)).toEqual(['1', '2', '3']);
    expect(vehicleSpecs.car.nose).toBeGreaterThan(vehicleSpecs.scooter.nose);
    expect(vehicleSpecs.bicycle.nose).toBeLessThan(vehicleSpecs.scooter.nose);
    expect(vehicleSpecs.car.shadowWidth).toBeGreaterThan(vehicleSpecs.scooter.shadowWidth);
  });

  it('keeps the shared rig anchors consistent with the wheel, crank and seat geometry', () => {
    expect(bicycleRig.crankRatio).toBeGreaterThan(1);
    expect(bicycleRig.crankRadius).toBeLessThan(bicycleRig.radius);
    expect(bicycleRig.gripY).toBeGreaterThan(bicycleRig.hipY);
    expect(scooterRig.gripY).toBeGreaterThan(bicycleRig.gripY);
    expect(carRig.steeringRadius).toBeLessThan(carRig.cockpitHalfWidth);
    expect(carRig.wheelCenter[1]).toBeGreaterThan(carRig.hipY);
    expect(carRig.cushionTop).toBeLessThan(carRig.hipY);
    expect(carRig.axleFront).toBeGreaterThan(0);
    expect(carRig.axleRear).toBeLessThan(0);
  });
});

describe('FreeView multi-vehicle handling', () => {
  it('mounts the selected vehicle with a clean ride state and keeps the choice on foot', () => {
    const view = new FreeView(start, 'walk');
    expect(view.vehicleKind).toBe('scooter');
    view.selectVehicle('bicycle');
    expect(view.vehicleKind).toBe('bicycle');
    view.toggleRide();
    expect(view.ride).toMatchObject({ kind: 'bicycle', speed: 0, steer: 0, braking: false, distance: 0 });
    expect(view.vehicleKind).toBe('bicycle');
    view.toggleRide();
    expect(view.ride).toBeNull();
    expect(view.vehicleKind).toBe('bicycle');
    view.toggleRide('car');
    expect(view.ride?.kind).toBe('car');
    expect(view.vehicleKind).toBe('car');
  });

  it('drives each vehicle at its own cruising and boost speed', () => {
    for (const kind of vehicleKinds) {
      const view = new FreeView(start, 'walk');
      view.toggleRide(kind);
      for (let i = 0; i < 80; i++) view.move(throttle, .1);
      expect(view.ride!.speed, `${kind} cruising`).toBeCloseTo(vehicleSpecs[kind].maxSpeed, 1);
      for (let i = 0; i < 40; i++) view.move(throttle, .1, true);
      expect(view.ride!.speed, `${kind} boosting`).toBeCloseTo(vehicleSpecs[kind].boostSpeed, 1);
      expect(view.ride!.distance, kind).not.toBe(0);
    }
  });

  it('uses the longer car nose for wall sweeps instead of the scooter probe', () => {
    const towardWall = (kind: VehicleKind) => {
      const view = new FreeView(start, 'walk', () => 0, (_, to) => to[2] >= -6);
      view.toggleRide(kind);
      for (let i = 0; i < 40; i++) view.move(throttle, .1, true);
      return view.pose.position[2];
    };
    const scooter = towardWall('scooter'), car = towardWall('car');
    expect(car).toBeGreaterThan(scooter);
    expect(car).toBeGreaterThan(-6 + vehicleSpecs.car.nose - .1);
    expect(scooter).toBeGreaterThan(-6 + vehicleSpecs.scooter.nose - .1);
  });

  it('swaps under the rider without teleporting, rescaling speed by boost ratio', () => {
    const view = new FreeView(start, 'walk');
    view.toggleRide('scooter');
    for (let i = 0; i < 30; i++) view.move(throttle, .1);
    const position = view.pose.position;
    const heading = view.ride!.heading;
    const speed = view.ride!.speed;
    expect(view.switchRide('car')).toBe(true);
    expect(view.pose.position).toEqual(position);
    expect(view.ride).toMatchObject({ kind: 'car', heading, steer: 0, braking: false, distance: 0 });
    expect(view.ride!.speed).toBeCloseTo(speed * vehicleSpecs.car.boostSpeed / vehicleSpecs.scooter.boostSpeed);
    expect(view.vehicleKind).toBe('car');
    // Downshifting clamps to the slower bicycle's limits.
    view.ride!.speed = 40;
    expect(view.switchRide('bicycle')).toBe(true);
    expect(view.ride!.speed).toBeLessThanOrEqual(vehicleSpecs.bicycle.boostSpeed);
    expect(view.pose.position).toEqual(position);
  });

  it('rejects redundant swaps and any ride interaction outside walk mode', () => {
    const view = new FreeView(start, 'walk');
    expect(view.switchRide('car')).toBe(false);
    view.toggleRide('bicycle');
    expect(view.switchRide('bicycle')).toBe(false);
    const fly = new FreeView(start, 'fly');
    fly.toggleRide('car');
    expect(fly.ride).toBeNull();
    expect(fly.switchRide('car')).toBe(false);
  });

  it('has no invisible wall at the old map edge for walking or driving', () => {
    // The former clamp stopped walkers at x=500 / z=500 and vehicles likewise.
    const view = new FreeView({ position: [610, 2.2, 520], target: [700, 2.2, 520] }, 'walk');
    expect(view.pose.position[0]).toBe(610);
    expect(view.pose.position[2]).toBe(520);
    view.move(throttle, .1);
    expect(view.pose.position[0]).toBeGreaterThan(610);
    const rider = new FreeView({ position: [0, 2.2, 520], target: [0, 2.2, 400] }, 'walk', () => 0, () => true);
    rider.toggleRide('car');
    for (let i = 0; i < 60; i++) rider.move(throttle, .1);
    expect(rider.pose.position[2]).toBeLessThan(500);
    expect(rider.ride!.distance).toBeGreaterThan(0);
  });

  it('remembers the chosen vehicle across teleports and switches through the bound controls', () => {
    document.body.innerHTML = '<canvas tabindex="0"></canvas><div id="pad"></div>';
    const surface = document.querySelector('canvas')!;
    const pad = document.querySelector<HTMLElement>('#pad')!;
    const control = bindFreeView(surface, pad, () => {});
    control.enter(start, 'walk');
    control.selectVehicle('car');
    expect(control.vehicleKind).toBe('car');
    control.enter(start, 'walk');
    expect(control.vehicleKind).toBe('car');
    expect(control.ride).toBeNull();
    control.toggleRide();
    expect(control.ride?.kind).toBe('car');
    expect(control.switchRide('bicycle')).toBe(true);
    expect(control.vehicleKind).toBe('bicycle');
    expect(control.switchRide('bicycle')).toBe(false);
    control.dispose();
    document.body.replaceChildren();
  });
});
