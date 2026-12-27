import { beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createShuttleFleet, shuttlePark, shuttleStops, shuttleStationCount, shuttleWestGate, type ShuttleStatus } from '../src/shuttle';
import { walkPlaces } from '../src/walk-places';
import { resetTrafficAwareness } from '../src/traffic-awareness';

beforeEach(() => resetTrafficAwareness());

const STEP = .05;
type Fleet = ReturnType<typeof createShuttleFleet>;

/** Runs the fleet until `done` says so, at most `limit` frames. */
function run(fleet: Fleet, limit: number, done: (s: ShuttleStatus, i: number) => boolean, x = 0, z = 0) {
  for (let i = 0; i < limit; i++) {
    const status = fleet.update(STEP, i * STEP, 0, x, z);
    if (done(status, i)) return { status, frames: i + 1 };
  }
  throw new Error(`fleet did not reach the expected state within ${limit} frames (phase ${fleet.phase})`);
}

function boardAtGate(fleet: Fleet) {
  const [bx, bz] = fleet.units[0].boardingPoint();
  fleet.update(STEP, 0, 0, bx + 2, bz);
  expect(fleet.board(fleet.nearest()!)).toBe(true);
  return fleet.update(STEP, STEP, 0, bx + 2, bz);
}

describe('campus shuttle fleet', () => {
  it('fields four shuttles: one at each gate and two cruising the loop', () => {
    const fleet = createShuttleFleet(true);
    expect(fleet.group.name).toBe('campus-shuttle-fleet');
    expect(fleet.units.length).toBe(4);
    const [east, west, ...cruise] = fleet.units;
    // East service shuttle waits in its bay at the monumental gate.
    expect(east.view().x).toBeCloseTo(shuttlePark.x, 1);
    expect(east.view().z).toBeCloseTo(shuttlePark.z, 1);
    expect(east.phase).toBe('parked');
    expect(east.isStatic).toBe(false);
    expect(east.interactive).toBe(true);
    // West name-stone gate keeps a fixed display shuttle with its doors open.
    expect(west.isStatic).toBe(true);
    expect(west.view().x).toBeCloseTo(shuttleWestGate.x, 1);
    expect(west.view().z).toBeCloseTo(shuttleWestGate.z, 1);
    expect(west.view().heading).toBeCloseTo(shuttleWestGate.heading, 3);
    expect(west.interactive).toBe(false);
    expect(west.canBoard()).toBe(false);
    expect(west.status().doorOpen).toBe(true);
    // Two shuttles are out on the loop all day, staggered around it.
    expect(cruise.length).toBe(2);
    for (const unit of cruise) {
      expect(unit.phase).toBe('driving');
      expect(unit.onRoad).toBe(true);
      expect(unit.interactive).toBe(true);
      expect(Math.hypot(unit.view().x - east.view().x, unit.view().z - east.view().z)).toBeGreaterThan(120);
    }
    let s = fleet.update(STEP, 0, 0);
    expect(s.fleet).toEqual({ total: 4, cruising: 2, parked: 2 });
    // They never park: twelve seconds later both are still on the loop and have
    // covered ground (a longer window because every station now has a dwell
    // long enough for passengers to alight and queue up to board in order).
    const before = cruise.map(unit => ({ ...unit.view() }));
    run(fleet, 240, (_s, i) => i === 239);
    s = fleet.status();
    expect(s.fleet?.cruising).toBe(2);
    cruise.forEach((unit, index) => {
      const v = unit.view();
      expect(unit.phase).not.toBe('parked');
      expect(unit.onRoad).toBe(true);
      expect(Math.hypot(v.x - before[index].x, v.z - before[index].z)).toBeGreaterThan(30);
    });
    fleet.dispose();
  });

  it('preserves shuttle travel time at 10 FPS compared with 60 FPS', () => {
    const lowFrameRate = createShuttleFleet(true);
    const steadyFrameRate = createShuttleFleet(true);
    boardAtGate(lowFrameRate);
    boardAtGate(steadyFrameRate);

    for (let i = 0; i < 100; i++) lowFrameRate.update(.1, i * .1, 0);
    for (let i = 0; i < 600; i++) steadyFrameRate.update(1 / 60, i / 60, 0);

    const low = lowFrameRate.units[0];
    const steady = steadyFrameRate.units[0];
    expect(low.phase).toBe(steady.phase);
    expect(Math.hypot(low.view().x - steady.view().x, low.view().z - steady.view().z)).toBeLessThan(.25);
    expect(Math.abs(low.status().speedKmh - steady.status().speedKmh)).toBeLessThanOrEqual(1);
    lowFrameRate.dispose();
    steadyFrameRate.dispose();
  });

  it('gives every shuttle a detailed body, open door and destination board', () => {
    const fleet = createShuttleFleet(true);
    for (const unit of fleet.units) {
      expect(unit.group.getObjectByName('shuttle-destination-board')).toBeDefined();
      expect(unit.group.getObjectByName('shuttle-door')).toBeDefined();
      expect(unit.group.getObjectByName('shuttle-step')).toBeDefined();
      expect(unit.group.children.filter(child => child instanceof THREE.Mesh).length).toBeGreaterThan(60);
      const bounds = new THREE.Box3().setFromObject(unit.group);
      expect(bounds.max.y - bounds.min.y).toBeGreaterThan(2.8);
      // The longest footprint dimension stays well over 9 units whatever the heading.
      expect(Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z)).toBeGreaterThan(9);
    }
    // The display shuttle is parked nose-north beside the tree, so its length lies on Z.
    const display = new THREE.Box3().setFromObject(fleet.units[1].group);
    expect(display.max.z - display.min.z).toBeGreaterThan(display.max.x - display.min.x);
    fleet.dispose();
  });

  it('parks the west display shuttle beside the Christmas tree without hiding the school-name stone', () => {
    const fleet = createShuttleFleet(true);
    const west = fleet.units[1];
    const tree = { x: -313, z: 333, outerRing: 3.7 };
    // Nose-north / tail-south beside the tree, west of it on the paved plaza.
    expect(west.view().heading).toBeCloseTo(Math.PI, 5);
    expect(west.view().x).toBeLessThan(tree.x - 3.7);
    expect(west.view().z).toBeCloseTo(tree.z, 5);
    const halfWidth = 1.95, halfLength = 5.45;
    const bus = {
      minX: west.view().x - halfWidth, maxX: west.view().x + halfWidth,
      minZ: west.view().z - halfLength, maxZ: west.view().z + halfLength,
    };
    // Clear of the tree's outer light ring, and well clear of the stone / planted
    // belt (stone x -306.4..-277.6, z 320.6..323.5).
    const nearX = Math.max(bus.minX, Math.min(tree.x, bus.maxX));
    const nearZ = Math.max(bus.minZ, Math.min(tree.z, bus.maxZ));
    expect(Math.hypot(nearX - tree.x, nearZ - tree.z)).toBeGreaterThan(tree.outerRing);
    expect(bus.maxX).toBeLessThan(-306.4 - 2);
    expect(bus.minZ).toBeGreaterThan(327.1);
    // From the gate arrival view and the plaza / photo viewpoints in front of the
    // tree, no sightline to the school-name stone passes through the parked bus.
    const box = new THREE.Box3(
      new THREE.Vector3(bus.minX, 0, bus.minZ),
      new THREE.Vector3(bus.maxX, 3.6, bus.maxZ),
    );
    const viewers: [number, number, number][] = [
      [-264, 2.41, 336.3], [-298, 2.36, 341], [-310, 3, 350], [-318, 3, 351],
    ];
    const stoneFace: [number, number, number][] = [
      [-305.8, 5.3, 323.4], [-298, 5.3, 323.4], [-286, 5.3, 323.4], [-278.2, 5.3, 323.4],
    ];
    for (const view of viewers) for (const point of stoneFace) {
      const origin = new THREE.Vector3(...view);
      const ray = new THREE.Ray(origin, new THREE.Vector3(...point).sub(origin).normalize());
      expect(ray.intersectBox(box, new THREE.Vector3()), `视线被摆渡车挡住 ${view} -> ${point}`).toBeNull();
    }
    fleet.dispose();
  });

  it('gives every shuttle four detailed spoked wheels that stay still while parked or on display', () => {
    const fleet = createShuttleFleet(false);
    const [east, west, cruise] = fleet.units;
    const spins = (unit: typeof east) => {
      const list: THREE.Object3D[] = [];
      unit.group.traverse(o => { if (o.name.startsWith('shuttle-wheel-spin-')) list.push(o); });
      return list;
    };
    expect(spins(east)).toHaveLength(4);
    for (const unit of fleet.units) {
      for (const spin of spins(unit)) {
        const names: string[] = [];
        spin.traverse(o => { if (o.name) names.push(o.name); });
        for (const part of ['shuttle-wheel-tyre', 'shuttle-wheel-sidewall', 'shuttle-wheel-dish', 'shuttle-wheel-rim-lip', 'shuttle-wheel-hub', 'shuttle-wheel-hub-badge']) {
          expect(names, `${unit.group.uuid} 缺少 ${part}`).toContain(part);
        }
        expect(names.filter(n => n === 'shuttle-wheel-spoke')).toHaveLength(10);
        expect(names.filter(n => n === 'shuttle-wheel-nut')).toHaveLength(10);
      }
    }
    // Front wheels keep their own steering pivots.
    expect(west.group.getObjectByName('shuttle-steer-front-left')).toBeDefined();
    expect(west.group.getObjectByName('shuttle-steer-front-right')).toBeDefined();
    // Parked service bus + west display bus: wheels and body stay perfectly still.
    const parkedWheels = [...spins(east), ...spins(west)].map(s => s.rotation.x);
    for (let i = 0; i < 120; i++) fleet.update(STEP, i * STEP, 0);
    [...spins(east), ...spins(west)].forEach((spin, i) => expect(spin.rotation.x).toBe(parkedWheels[i]));
    expect(west.group.rotation.z).toBe(0);
    expect(west.group.rotation.x).toBe(0);
    expect(east.group.rotation.z).toBe(0);
    // Cruising shuttles are driving, so their wheels roll in proportion to travel.
    expect(spins(cruise).every(spin => Math.abs(spin.rotation.x) > .5)).toBe(true);
    expect(spins(cruise).every(spin => spin.rotation.x === spins(cruise)[0].rotation.x)).toBe(true);
    fleet.dispose();
  });

  it('starts rolling the wheels only after departure, freezes them at a stop and resumes when driving again', () => {
    const fleet = createShuttleFleet(false);
    const east = fleet.units[0];
    const spin = () => east.group.getObjectByName('shuttle-wheel-spin-front-left') as THREE.Object3D;
    boardAtGate(fleet);
    // Still boarding with the doors open: no wheel movement yet.
    expect(spin().rotation.x).toBe(0);
    run(fleet, 60, s => s.phase === 'driving' && s.speedKmh > 0);
    const rolling = spin().rotation.x;
    expect(Math.abs(rolling)).toBeGreaterThan(.05);
    // Reach the first stop (library), watch the driving -> dwelling switch.
    run(fleet, 4000, s => s.phase === 'dwelling');
    const stoppedAt = spin().rotation.x;
    // 1 second held at the stop (library dwell is 3.2s): rotation must not change at all.
    for (let i = 0; i < 20; i++) fleet.update(STEP, 200 + i * STEP, 0);
    expect(east.phase).toBe('dwelling');
    expect(spin().rotation.x).toBe(stoppedAt);
    expect(east.group.rotation.z).toBe(0);
    // After the dwell the bus drives on and the wheels start turning again.
    run(fleet, 80, s => s.phase === 'driving' && s.speedKmh > 0);
    expect(Math.abs(spin().rotation.x - stoppedAt)).toBeGreaterThan(.05);
    fleet.dispose();
  });

  it('calls at every walk place on one loop, gate excluded from the count only once', () => {
    const places = walkPlaces.map(place => place.id);
    expect(places.length).toBeGreaterThanOrEqual(30);
    const served = new Set(shuttleStops.map(stop => stop.place));
    for (const id of places) expect(served.has(id), `missing stop for ${id}`).toBe(true);
    expect(served.size).toBe(places.length);
    expect(shuttleStops[0].place).toBe('main-gate');
    expect(shuttleStops[shuttleStops.length - 1].place).toBe('main-gate');
    expect(shuttleStationCount).toBe(places.length);
  });

  it('boards through the open door and rings the bell to alight at the library', () => {
    const fleet = createShuttleFleet(true);
    const east = fleet.units[0];
    const [bx, bz] = east.boardingPoint();
    let s = fleet.update(STEP, 0, 0, bx + 2, bz);
    expect(s.near).toBe(true);
    expect(fleet.nearest()).toBe(east);
    s = fleet.update(STEP, STEP, 0, bx + 100, bz);
    expect(s.near).toBe(false);
    expect(fleet.nearest()).toBeNull();
    s = fleet.update(STEP, 2 * STEP, 0, bx + 2, bz);
    expect(fleet.board(fleet.nearest()!)).toBe(true);
    expect(fleet.board()).toBe(false);
    const boarding = fleet.update(STEP, 3 * STEP, 0, bx + 2, bz);
    expect(boarding.aboard).toBe(true);
    expect(boarding.nextStop).toBe('图书馆');
    expect(fleet.requestStop()).toBe(true);
    expect(fleet.status().message).toContain('图书馆');
    // The bus dwells, then the rider steps out: dropAt is issued once the doors have been open a beat.
    let alighted = -1, droppedAt = -1;
    for (let i = 0; i < 900 && droppedAt < 0; i++) {
      const next = fleet.update(STEP, (4 + i) * STEP, 0);
      if (alighted < 0 && next.phase === 'alighting') alighted = i;
      if (next.dropAt) droppedAt = i;
    }
    expect(alighted).toBeGreaterThanOrEqual(0);
    expect(droppedAt - alighted).toBeGreaterThanOrEqual(19);
    expect(droppedAt - alighted).toBeLessThanOrEqual(23);
    const done = fleet.status();
    expect(done.dropAt).toBe('library');
    expect(done.message).toContain('图书馆');
    expect(done.aboard).toBe(false);
    fleet.dispose();
  });

  it('rides the whole loop, announcing every place in turn before returning to the gate', () => {
    const fleet = createShuttleFleet(true);
    const east = fleet.units[0];
    boardAtGate(fleet);
    const expected = shuttleStops.slice(1, -1).map(stop => stop.name);
    const seen: string[] = [];
    let last = '', dropped = '';
    const { frames } = run(fleet, 20000, s => {
      if ((s.phase === 'dwelling' || s.phase === 'alighting') && s.nextStop !== last) {
        last = s.nextStop;
        if (s.nextStop !== '牌楼校门' || seen.length > 0) seen.push(s.nextStop);
      }
      if (s.dropAt) { dropped = s.dropAt; return true; }
      return false;
    });
    expect(seen.slice(0, -1)).toEqual(expected);
    expect(seen[seen.length - 1]).toBe('牌楼校门');
    expect(dropped).toBe('main-gate');
    // The empty bus squares up in the bay and parks at the gate again; the cruise shuttles never do.
    const parked = run(fleet, 120, s => s.phase === 'parked');
    expect(parked.status.phase).toBe('parked');
    expect(east.aboard).toBe(false);
    expect(east.view().x).toBeCloseTo(shuttlePark.x, 1);
    expect(east.view().z).toBeCloseTo(shuttlePark.z, 1);
    expect(Math.abs(east.view().heading)).toBeLessThan(.01);
    expect(fleet.units.slice(2).every(unit => unit.onRoad)).toBe(true);
    expect(frames).toBeGreaterThan(1000);
    // A fresh passenger can board again and is pointed at the library.
    expect(fleet.board(east)).toBe(true);
    expect(fleet.update(STEP, 0, 0).nextStop).toBe('图书馆');
    fleet.dispose();
  });

  it('lets a rider ring for any call in the loop, e.g. the canteen or a dormitory', () => {
    for (const [place, name] of [['canteen-1', '第一饭堂'], ['dorm-9', '学生宿舍⑨']] as const) {
      const fleet = createShuttleFleet(true);
      expect(fleet.units[0].group.getObjectByName('shuttle-door')).toBeDefined();
      boardAtGate(fleet);
      let rung = false, dropped = '';
      run(fleet, 20000, s => {
        if (!rung && s.phase === 'driving' && s.nextStop === name) {
          rung = true;
          expect(fleet.requestStop()).toBe(true);
          expect(fleet.status().message).toContain(name);
        }
        if (s.dropAt) { dropped = s.dropAt; return true; }
        return false;
      });
      expect(rung).toBe(true);
      expect(dropped).toBe(place);
      expect(fleet.status().aboard).toBe(false);
      fleet.dispose();
    }
  });

  it('dispatches the quickest free shuttle when called and holds it at the caller\'s stop', () => {
    const fleet = createShuttleFleet(true);
    fleet.update(STEP, 0, 0);
    // Caller waits at the library stop; the west display bus must never answer.
    const lx = 236, lz = -127;
    expect(fleet.call(lx + 3, lz + 2)).toBe(true);
    let s = fleet.status();
    expect(s.called).toBe(true);
    expect(s.waiting).toBe(false);
    expect(s.eta).toBeGreaterThan(0);
    expect(s.message).toContain('图书馆');
    expect(fleet.units.filter(unit => unit.called).length).toBe(1);
    expect(fleet.units[1].called).toBe(false);
    const arrived = run(fleet, 3000, s => !!s.waiting, lx + 3, lz + 2);
    expect(arrived.status.waiting).toBe(true);
    expect(arrived.status.message).toContain('图书馆');
    expect(arrived.status.eta).toBeGreaterThan(50);
    expect(arrived.frames).toBeLessThan(2000);
    const answering = fleet.units.find(unit => unit.called)!;
    expect(answering.phase).toBe('dwelling');
    run(fleet, 20, (_s, i) => i === 19, lx + 3, lz + 2);
    expect(answering.status().doorOpen).toBe(true);
    expect(Math.hypot(answering.view().x - lx, answering.view().z - lz)).toBeLessThan(3);
    // Boarding the waiting shuttle sends it on to the next stop beyond the caller's.
    expect(fleet.board(answering)).toBe(true);
    s = fleet.update(STEP, 0, 0, lx + 3, lz + 2);
    expect(s.aboard).toBe(true);
    expect(s.called).toBe(false);
    expect(s.nextStop).toBe('实训楼③');
    fleet.dispose();
  });

  it('lets a called shuttle go back to work if nobody boards within a minute', () => {
    const fleet = createShuttleFleet(true);
    fleet.call(236, -127);
    const arrived = run(fleet, 3000, s => !!s.waiting, 236, -127);
    expect(arrived.status.eta).toBe(60);
    // 60 s of waiting = 1200 frames.
    const left = run(fleet, 1400, s => !s.called, 236, -127);
    expect(left.status.called).toBe(false);
    expect(left.status.phase).toBe('driving');
    expect(fleet.units.filter(unit => unit.called).length).toBe(0);
    expect(left.frames).toBeGreaterThanOrEqual(1198);
    expect(left.frames).toBeLessThanOrEqual(1203);
    fleet.dispose();
  });

  it('never skips a station while answering a call', () => {
    const fleet = createShuttleFleet(true);
    // A distant stop: the answering shuttle must serve every stand on the way.
    expect(fleet.call(-214, 306)).toBe(true);
    const answering = fleet.units.find(unit => unit.called)!;
    const start = answering.stopIndex;
    const expected = shuttleStops.slice(start, 7).map(stop => stop.name);
    expect(expected.length).toBeGreaterThanOrEqual(3);
    const seen: string[] = [];
    let last = '';
    for (let i = 0; i < 16000; i++) {
      fleet.update(STEP, i * STEP, 0, -214, 306);
      if (answering.phase === 'dwelling') {
        const name = answering.status().nextStop;
        if (name !== last) { last = name; seen.push(name); }
        if (answering.waiting) break;
      }
    }
    expect(answering.waiting).toBe(true);
    expect(seen.slice(0, expected.length)).toEqual(expected);
    // Every intermediate stand was actually stopped at, not driven through.
    expect(seen.slice(0, -1).every(name => expected.includes(name))).toBe(true);
    fleet.dispose();
  });

  it('redirects the nearest shuttle when called somewhere else', () => {
    const fleet = createShuttleFleet(true);
    fleet.call(236, -127);
    run(fleet, 25, (_s, i) => i === 24);
    expect(fleet.units.filter(unit => unit.called).length).toBe(1);
    // Move on to the hill stop and call again.
    expect(fleet.call(-18, 122)).toBe(true);
    const s = fleet.status();
    expect(s.called).toBe(true);
    expect(s.message).toContain('景观山');
    expect(fleet.units.filter(unit => unit.called).length).toBe(1);
    const arrived = run(fleet, 3000, s => !!s.waiting, -18, 122);
    expect(arrived.status.waiting).toBe(true);
    const answering = fleet.units.find(unit => unit.called)!;
    expect(Math.hypot(answering.view().x - -18, answering.view().z - 122)).toBeLessThan(3);
    fleet.dispose();
  });
});
