import * as T from 'three';
import { createMascot, castMascotIds } from './mascot';
import { createMascotRider } from './mascot-riding';
import { createBicycle } from './bicycle';
import { createScooter } from './scooter';
import { createCar } from './car';
import type { VehicleKind } from './vehicles';
import { removeTrafficAgent, trafficAvoidanceSpeed, upsertTrafficAgent } from './traffic-awareness';
import { campusCollisionWorld } from './campus-colliders';

/** Riders and drivers that keep the campus roads alive: bicycles, e-scooters and cars. */
export type TrafficKind = VehicleKind;

type Loop = { id: string; curve: T.CatmullRomCurve3; length: number };

/** A closed circuit that follows real road centrelines (see landscape.ts roads). */
function makeLoop(id: string, corners: [number, number][], radius: number): Loop {
  // Round every corner with a quadratic Bézier (tangent to both roads at its ends)
  // so the closed spline hugs the bend instead of swinging out over the kerbs,
  // while the straights stay dead straight.
  const points: T.Vector3[] = [];
  const n = corners.length, ARC = 5;
  for (let i = 0; i < n; i++) {
    const [px, pz] = corners[(i + n - 1) % n], [cx, cz] = corners[i], [nx, nz] = corners[(i + 1) % n];
    const ax = px - cx, az = pz - cz, bx = nx - cx, bz = nz - cz;
    const al = Math.hypot(ax, az) || 1, bl = Math.hypot(bx, bz) || 1;
    const r = Math.min(radius, al * .45, bl * .45);
    const x0 = cx + ax / al * r, z0 = cz + az / al * r, x1 = cx + bx / bl * r, z1 = cz + bz / bl * r;
    for (let k = 0; k <= ARC; k++) {
      const t = k / ARC, w = 1 - t;
      points.push(new T.Vector3(w * w * x0 + 2 * w * t * cx + t * t * x1, 0, w * w * z0 + 2 * w * t * cz + t * t * z1));
    }
  }
  const curve = new T.CatmullRomCurve3(points, true, 'centripetal', .5);
  curve.arcLengthDivisions = 900;
  return { id, curve, length: curve.getLength() };
}

/** Road loops: east training / canteen block and the main-gate frontage circuit. */
export function trafficLoops() {
  return {
    // Training rows ④⑤⑥, second canteen, admin block; lanes hug x≈302..311 so
    // they clear the shuttle's own corridor.
    east: makeLoop('east', [[199.6, -225], [309.4, -225], [309.4, 194], [199.6, 194]], 12),
    // Around the main-gate plaza: frontage drive, outer gate road and back up the east road.
    gate: makeLoop('gate', [[363, -420], [304.6, -420], [304.6, 287], [363, 287]], 14),
  };
}

type Plan = { kind: TrafficKind; loop: 'east' | 'gate'; start: number; speed: number; lane: number; helmet: string; coat?: string };

// start is a fraction of the loop length so riders set off spread around the circuit.
const desktopPlan: Plan[] = [
  { kind: 'car', loop: 'gate', start: .04, speed: 11.4, lane: 2.5, helmet: '#1d8d82' },
  { kind: 'car', loop: 'east', start: .55, speed: 9.4, lane: 2.0, helmet: '#1d8d82' },
  { kind: 'scooter', loop: 'east', start: .12, speed: 7.9, lane: 2.55, helmet: '#f2a532' },
  { kind: 'scooter', loop: 'east', start: .41, speed: 8.8, lane: 2.45, helmet: '#e2574c' },
  { kind: 'scooter', loop: 'gate', start: .47, speed: 8.3, lane: 3.05, helmet: '#3c7da8' },
  { kind: 'scooter', loop: 'gate', start: .8, speed: 7.5, lane: 3.1, helmet: '#7a5cc4' },
  { kind: 'bicycle', loop: 'east', start: .02, speed: 5.0, lane: 2.95, helmet: '#f2a532' },
  { kind: 'bicycle', loop: 'east', start: .23, speed: 5.7, lane: 2.88, helmet: '#e2574c' },
  { kind: 'bicycle', loop: 'east', start: .7, speed: 4.4, lane: 3.0, helmet: '#58b39c' },
  { kind: 'bicycle', loop: 'gate', start: .24, speed: 4.9, lane: 3.5, helmet: '#3c7da8' },
  { kind: 'bicycle', loop: 'gate', start: .63, speed: 5.5, lane: 3.42, helmet: '#e88a3c' },
  { kind: 'bicycle', loop: 'gate', start: .92, speed: 4.5, lane: 3.55, helmet: '#7a5cc4' },
];
const mobilePlan: Plan[] = [
  { kind: 'car', loop: 'gate', start: .04, speed: 10.6, lane: 2.5, helmet: '#1d8d82' },
  { kind: 'scooter', loop: 'east', start: .12, speed: 7.9, lane: 2.55, helmet: '#f2a532' },
  { kind: 'scooter', loop: 'gate', start: .5, speed: 8.0, lane: 3.05, helmet: '#3c7da8' },
  { kind: 'bicycle', loop: 'east', start: .3, speed: 5.0, lane: 2.95, helmet: '#e2574c' },
  { kind: 'bicycle', loop: 'gate', start: .24, speed: 4.9, lane: 3.5, helmet: '#58b39c' },
  { kind: 'bicycle', loop: 'gate', start: .72, speed: 5.2, lane: 3.45, helmet: '#e88a3c' },
];

/** Open-face helmet matching the mascots' oversized round heads. */
function riderHelmet(color: string) {
  const helmet = new T.Group();
  helmet.name = 'traffic-helmet';
  const shell = new T.Mesh(
    new T.SphereGeometry(.46, 18, 10, 0, Math.PI * 2, 0, Math.PI * .46).scale(1.05, .98, .95).translate(0, .065, -.035),
    new T.MeshStandardMaterial({ color, roughness: .38, metalness: .12 }));
  shell.name = 'traffic-helmet-shell';
  shell.castShadow = true;
  helmet.add(shell);
  const rim = new T.Mesh(new T.TorusGeometry(.458, .03, 8, 24), new T.MeshStandardMaterial({ color: '#fff7df', roughness: .5 }));
  rim.rotation.x = Math.PI / 2; rim.scale.set(1.05, .95, 1); rim.position.set(0, .135, -.035);
  helmet.add(rim);
  const peak = new T.Mesh(new T.SphereGeometry(.5, 16, 8), new T.MeshStandardMaterial({ color: '#173f46', roughness: .55 }));
  peak.scale.set(.5, .11, .32); peak.position.set(0, .155, .33); peak.rotation.x = .2; peak.castShadow = true;
  helmet.add(peak);
  return helmet;
}

const lean: Record<TrafficKind, number> = { bicycle: .2, scooter: .17, car: .03 };
const trafficDimensions: Record<TrafficKind, { length: number; width: number }> = {
  bicycle: { length: 1.9, width: .72 },
  scooter: { length: 1.8, width: .68 },
  car: { length: 4.3, width: 1.85 },
};

export function createRoadTraffic(ground: (x: number, z: number) => number, reducedMotion = false, mobile = false) {
  const group = new T.Group();
  group.name = 'campus-road-traffic';
  const loops = trafficLoops();
  const plan = mobile ? mobilePlan : desktopPlan;
  const point = new T.Vector3(), tangent = new T.Vector3();
  const collision = campusCollisionWorld();

  type Rider = {
    kind: TrafficKind; loop: Loop; s: number; speed: number; base: number; lane: number;
    holder: T.Group; mascot: ReturnType<typeof createMascot>;
    vehicle: { group: T.Group; update(distance: number, steer: number, braking: boolean, night: number): void; dispose(): void };
    rider: ReturnType<typeof createMascotRider>;
    heading: number; steer: number; braking: boolean;
  };
  const riders: Rider[] = plan.map((entry, index) => {
    const loop = loops[entry.loop];
    // 形象池扩到 5 人后，步长 1 仍能保证每种车手都轮到不同角色；原来 4 人时与 `(index * 5 + 1) % 4` 完全一致。
    const id = castMascotIds[(index + 1) % castMascotIds.length];
    const mascot = createMascot(id, `traffic-rider-${index}-${id}`);
    mascot.group.scale.setScalar(1.16);
    mascot.group.position.y = .18;
    const helmet = entry.kind === 'car' ? new T.Group() : riderHelmet(entry.helmet);
    const rider = createMascotRider(mascot.group, helmet, reducedMotion);
    const vehicle = entry.kind === 'bicycle' ? createBicycle(reducedMotion) : entry.kind === 'scooter' ? createScooter(reducedMotion) : createCar(reducedMotion);
    const holder = new T.Group();
    holder.name = `road-${entry.kind}-${index}`;
    holder.rotation.order = 'YXZ';
    holder.add(vehicle.group, mascot.group);
    group.add(holder);
    return {
      kind: entry.kind, loop, s: loop.length * entry.start, speed: 0, base: entry.speed, lane: entry.lane,
      holder, mascot, vehicle, rider, heading: 0, steer: 0, braking: false,
    };
  });

  function publish(r: Rider) {
    const dimensions = trafficDimensions[r.kind];
    upsertTrafficAgent({
      id: `road-${r.holder.uuid}`,
      kind: r.kind,
      x: r.holder.position.x,
      z: r.holder.position.z,
      heading: r.heading,
      speed: r.speed,
      ...dimensions,
    });
  }

  function place(r: Rider, elapsed: number, night: number, dt: number) {
    const u = r.s / r.loop.length;
    r.loop.curve.getPointAt(u, point);
    r.loop.curve.getTangentAt(u, tangent);
    const len = Math.hypot(tangent.x, tangent.z) || 1;
    const tx = tangent.x / len, tz = tangent.z / len;
    // Right-hand traffic: offset to the right of the direction of travel.
    let x = point.x - tz * r.lane, z = point.z + tx * r.lane;
    const heading = Math.atan2(tx, tz);
    const turn = Math.atan2(Math.sin(heading - r.heading), Math.cos(heading - r.heading));
    r.heading = heading;
    r.steer = T.MathUtils.damp(r.steer, T.MathUtils.clamp(dt > 0 ? turn / dt / 1.5 : 0, -1, 1), 5, dt);
    // Sweep the body's own circles out of walls/props so a rider can never be
    // pushed through a facade (the authored lanes are already clear of them).
    const dims = trafficDimensions[r.kind];
    const rad = dims.width / 2 + .06;
    const reach = Math.max(0, dims.length / 2 - rad);
    for (const sign of reach > 0 ? [-1, 1] : [0]) {
      const cx = x + Math.sin(heading) * reach * sign, cz = z + Math.cos(heading) * reach * sign;
      const fixed = collision.resolveCircle(cx, cz, rad, undefined, 2);
      x += fixed.x - cx; z += fixed.z - cz;
    }
    r.holder.position.set(x, ground(x, z), z);
    r.holder.rotation.set(0, heading, -r.steer * lean[r.kind] * (reducedMotion ? 0 : 1));
    r.vehicle.update(r.speed * dt, r.steer, r.braking, night);
    r.rider.pose(elapsed, r.kind, r.steer, r.speed, r.braking);
  }

  /** Advance every rider. `delta` is frame time in seconds, `elapsed` the scene clock. */
  function update(delta: number, elapsed: number, night = 0) {
    if (reducedMotion && delta > 0) return;
    const dt = Math.min(Math.max(delta, 0), .1);
    for (const r of riders) {
      if (dt <= 0) { place(r, elapsed, night, 0); publish(r); continue; }
      // Keep a polite gap: ease off when another rider ahead on the same loop is close.
      let target = r.base;
      for (const other of riders) {
        if (other === r || other.loop !== r.loop) continue;
        let ahead = other.s - r.s;
        ahead = ((ahead % r.loop.length) + r.loop.length) % r.loop.length;
        if (ahead > .01 && ahead < 15) target = Math.min(target, Math.max(0, other.speed + (ahead - 7.5) * .85));
      }
      const dimensions = trafficDimensions[r.kind];
      const yieldLimit = trafficAvoidanceSpeed({
        id: `road-${r.holder.uuid}`,
        kind: r.kind,
        x: r.holder.position.x,
        z: r.holder.position.z,
        heading: r.heading,
        speed: r.speed,
        ...dimensions,
      }, {
        bumper: r.kind === 'car' ? 2 : 1,
        timeHeadway: 1.05,
        brake: 3.4,
        sideMargin: .2,
        perception: r.kind === 'car' ? 34 : 22,
      });
      if (yieldLimit !== null) target = Math.min(target, yieldLimit);
      r.braking = target < r.speed - .4;
      r.speed = r.braking
        ? T.MathUtils.damp(r.speed, target, 3.2, dt)
        : T.MathUtils.damp(r.speed, target, 1.15, dt);
      r.s = (r.s + r.speed * dt) % r.loop.length;
      place(r, elapsed, night, dt);
      publish(r);
    }
  }
  update(0, 0, 0);

  let disposed = false;
  return {
    group, count: riders.length,
    kinds: riders.map(r => r.kind),
    /** Live positions, for tests and the world snapshot. */
    snapshot: () => riders.map(r => ({ kind: r.kind, loop: r.loop.id, x: r.holder.position.x, z: r.holder.position.z, speed: r.speed })),
    update,
    dispose() {
      if (disposed) return;
      disposed = true;
      riders.forEach(r => {
        removeTrafficAgent(`road-${r.holder.uuid}`);
        r.mascot.dispose();
        r.vehicle.dispose();
      });
      group.clear();
    },
  };
}
export type RoadTraffic = ReturnType<typeof createRoadTraffic>;
