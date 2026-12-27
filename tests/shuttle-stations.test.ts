// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createShuttleFleet, shuttleStationCount, shuttleStops, shuttleStopGeometry, type ShuttleFleet } from '../src/shuttle';
import { createShuttleStations } from '../src/shuttle-stations';
import { campusCollisionWorld } from '../src/campus-colliders';
import { resolveAgainstCircles, trafficAgentCircles } from '../src/actor-collision';
import { resetTrafficAwareness } from '../src/traffic-awareness';

const STEP = .05;
const ground = () => .09;

describe('shuttle stations: signs, waiting bays and queuing passengers', () => {
  afterEach(() => resetTrafficAwareness());

  it('puts a named plate and a clear three-place queue at every timetable stop', () => {
    const stations = createShuttleStations(ground, false);
    const world = campusCollisionWorld();
    const geo = shuttleStopGeometry();
    expect(stations.count).toBe(shuttleStationCount);
    expect(stations.count).toBe(30);
    expect(stations.group.name).toBe('shuttle-stations');
    for (const station of stations.stations) {
      expect(station.name).toBe(shuttleStops[station.index].name);
      expect(station.place).toBe(shuttleStops[station.index].place);
      expect(Math.hypot(station.x - geo[station.index].x, station.z - geo[station.index].z)).toBeLessThan(.01);
      const sign = station.group.getObjectByName(`shuttle-station-sign-${station.index}`);
      expect(sign, `sign ${station.index}`).toBeDefined();
      expect(station.group.getObjectByName('shuttle-station-plate')).toBeDefined();
      expect(station.group.getObjectByName('shuttle-station-boarding-paint')).toBeDefined();
      expect(station.group.getObjectByName('shuttle-station-queue-paint')).toBeDefined();
      const plate = station.group.getObjectByName('shuttle-station-plate-face') as THREE.Mesh;
      expect((plate.material as THREE.MeshStandardMaterial).userData.stationName).toBe(station.name);
      expect((plate.material as THREE.MeshStandardMaterial).userData.stationIndex).toBe(station.index);
      // The sign and all three queue slots stand on clear paving (ignore the
      // sign's own pole collider, which is intentionally solid).
      const wallHits = world.overlaps(station.sign.x, station.sign.z, .3)
        .filter(hit => hit.collider.id !== `shuttle-station-sign-${station.index}`);
      expect(wallHits, `sign ${station.index} inside a wall`).toHaveLength(0);
      expect(station.queue).toHaveLength(3);
      for (const slot of station.queue) {
        expect(world.blocked(slot.x, slot.z, .34), `queue ${station.index} inside a wall`).toBe(false);
      }
      // Door-side markings and NPC queue stay outside the bus body.
      for (const slot of station.queue) {
        expect(Math.hypot(slot.x - station.x, slot.z - station.z)).toBeGreaterThan(2.9);
      }
      const npcs = station.npcs();
      expect(npcs).toHaveLength(4);
      expect(npcs.filter(n => n.visible && n.activity === 'waiting')).toHaveLength(3);
      expect(npcs.filter(n => !n.visible)).toHaveLength(1);
      expect(station.event().active).toBe(false);
    }
    // Only stands that leave the traffic loops free get a solid pole.
    expect(world.get('shuttle-station-sign-0')).toBeDefined();
    stations.dispose();
  });

  it('registers the waiting passengers as solid actors and releases them on dispose', () => {
    const stations = createShuttleStations(ground, false);
    const circles = trafficAgentCircles();
    const solid = circles.filter(c => c.owner === 'shuttle-station-npc');
    expect(solid.length).toBe(stations.count * 3);
    const slot = stations.stations[3].queue[0];
    // A player-sized circle cannot stand inside the head of the queue.
    expect(resolveAgainstCircles(slot.x, slot.z, .42, circles).moved).toBe(true);
    stations.dispose();
    expect(trafficAgentCircles().filter(c => c.owner === 'shuttle-station-npc')).toHaveLength(0);
  });

  it('disposes every station geometry, material and plate once', () => {
    const stations = createShuttleStations(ground, false);
    const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    stations.group.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      geometries.add(object.geometry);
      const list = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of list) {
        materials.add(material);
        const map = (material as THREE.MeshBasicMaterial).map;
        if (map) textures.add(map);
      }
    });
    const geoDisposed = [...geometries].map(g => { let n = 0; g.addEventListener('dispose', () => n++); return () => n; });
    const matDisposed = [...materials].map(m => { let n = 0; m.addEventListener('dispose', () => n++); return () => n; });
    const texDisposed = [...textures].map(t => { let n = 0; t.addEventListener('dispose', () => n++); return () => n; });
    stations.dispose();
    expect(geoDisposed.every(count => count() === 1)).toBe(true);
    expect(matDisposed.every(count => count() === 1)).toBe(true);
    expect(texDisposed.every(count => count() === 1)).toBe(true);
  });

  it('alights first, boards the queue in order and refills the stand after departure', () => {
    const fleet: ShuttleFleet = createShuttleFleet(true);
    const stations = createShuttleStations(ground, false);
    let chosen = -1;
    let firstAlightFrame = -1, firstBoardFrame = -1, endFrame = -1;
    const boardOrder: string[] = [];
    let initialOrder: string[] = [];
    const phases = new Set<string>();
    for (let i = 0; i < 2400; i++) {
      fleet.update(STEP, i * STEP, 0);
      stations.update(fleet, STEP, i * STEP, 0);
      const active = stations.stations.findIndex(s => s.event().active);
      if (active >= 0 && chosen < 0) {
        chosen = active;
        initialOrder = stations.stations[chosen].npcs()
          .filter(n => n.visible && n.activity === 'waiting')
          .sort((a, b) => Math.hypot(a.x - stations.stations[chosen].door.x, a.z - stations.stations[chosen].door.z)
            - Math.hypot(b.x - stations.stations[chosen].door.x, b.z - stations.stations[chosen].door.z))
          .map(n => n.id);
      }
      if (chosen >= 0) {
        const station = stations.stations[chosen];
        const e = station.event();
        if (e.active) {
          phases.add(e.phase);
          const npcs = station.npcs();
          if (firstAlightFrame < 0 && npcs.some(n => n.visible && n.activity === 'alighting')) firstAlightFrame = i;
          for (const n of npcs) {
            if (n.visible && n.activity === 'boarding' && !boardOrder.includes(n.id)) boardOrder.push(n.id);
          }
          if (firstBoardFrame < 0 && boardOrder.length) firstBoardFrame = i;
        } else if (firstBoardFrame >= 0 && endFrame < 0) endFrame = i;
        // Let the replacements walk back in to the tail after the bus leaves.
        if (endFrame >= 0 && i > endFrame + 120) break;
      }
    }
    expect(chosen).toBeGreaterThanOrEqual(0);
    expect(firstAlightFrame).toBeGreaterThanOrEqual(0);
    expect(firstBoardFrame).toBeGreaterThan(firstAlightFrame); // 先下后上
    expect(boardOrder).toEqual(initialOrder);           // 队伍由前至后依次上车
    expect(phases.has('alighting')).toBe(true);
    expect(phases.has('boarding')).toBe(true);
    expect(phases.has('refresh')).toBe(true);
    const station = stations.stations[chosen];
    expect(station.event().active).toBe(false);
    expect(station.event().alighted).toBeGreaterThanOrEqual(1);
    expect(station.npcs().filter(n => n.visible && n.activity === 'waiting')).toHaveLength(3);
    expect(station.event().queued).toBe(3);
    fleet.dispose(); stations.dispose();
  });

  it('dresses the waiting queue as the selected player character and swaps in place', () => {
    const stations = createShuttleStations(ground, false, 'jiaozi');
    expect(stations.playerCharacter).toBe('jiaozi');
    const colorsOf = (root: THREE.Object3D | undefined) => {
      const colors = new Set<string>();
      root?.traverse(o => {
        if (o instanceof THREE.Mesh) {
          const m = o.material as THREE.MeshStandardMaterial;
          if (m.color) colors.add(`#${m.color.getHexString()}`);
        }
      });
      return colors;
    };
    const before = stations.stations[0].npcs();
    expect(colorsOf(stations.group.getObjectByName(before[0].id)).has('#ddd3c2')).toBe(true);
    const circlesBefore = trafficAgentCircles().filter(c => c.owner === 'shuttle-station-npc').length;

    stations.setPlayerCharacter('student');
    expect(stations.playerCharacter).toBe('student');
    const after = stations.stations[0].npcs();
    expect(after).toEqual(before);
    expect(colorsOf(stations.group.getObjectByName(after[0].id)).has('#0b6c58')).toBe(true);
    expect(trafficAgentCircles().filter(c => c.owner === 'shuttle-station-npc').length).toBe(circlesBefore);
    stations.dispose();
  });

  it('animates distinct step-up and step-down poses during boarding and alighting', () => {
    const fleet = createShuttleFleet(true);
    const stations = createShuttleStations(ground, false, 'jiaozi');
    let boardArm = 0, boardLeg = 0, alightLeg = 0;
    for (let i = 0; i < 2400; i++) {
      fleet.update(STEP, i * STEP, 0);
      stations.update(fleet, STEP, i * STEP, 0);
      for (const station of stations.stations) {
        for (const n of station.npcs()) {
          if (!n.visible) continue;
          const root = stations.group.getObjectByName(n.id);
          const arm = root?.getObjectByName('left-arm');
          const leg = root?.getObjectByName('left-thigh');
          if (n.activity === 'boarding' && arm && leg && Math.abs(arm.rotation.x) > Math.abs(boardArm)) {
            boardArm = arm.rotation.x;
            boardLeg = leg.rotation.x;
          }
          if (n.activity === 'alighting' && leg && Math.abs(leg.rotation.x) > Math.abs(alightLeg)) {
            alightLeg = leg.rotation.x;
          }
        }
      }
      if (boardArm < -.8 && alightLeg > .4) break;
    }
    // 上车：抬手扶门 + 抬高膝盖跨上踏板；下车：伸出腿向下踏地。
    expect(boardArm).toBeLessThan(-.8);
    expect(boardLeg).toBeLessThan(-.5);
    expect(alightLeg).toBeGreaterThan(.4);
    fleet.dispose(); stations.dispose();
  });
});
