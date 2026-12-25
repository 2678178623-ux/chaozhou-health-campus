import { describe, expect, it } from 'vitest';
import { avoidanceSpeed, type TrafficAgent } from '../src/traffic-awareness';

const vehicle: TrafficAgent = {
  id: 'bus', kind: 'shuttle', x: 0, z: 0, heading: 0, speed: 12,
  length: 11.8, width: 2.55,
};

describe('traffic awareness', () => {
  it('commands a lower speed for a pedestrian directly ahead', () => {
    const pedestrian: TrafficAgent = {
      id: 'walker', kind: 'pedestrian', x: 0, z: 17, heading: Math.PI / 2, speed: 0,
    };
    const limit = avoidanceSpeed(vehicle, [pedestrian], { brake: 3.1 });
    expect(limit).not.toBeNull();
    expect(limit!).toBeLessThan(12);
  });

  it('does not brake for pedestrians on a separated sidewalk', () => {
    const pedestrian: TrafficAgent = {
      id: 'sidewalk', kind: 'pedestrian', x: 5.5, z: 15, heading: 0, speed: 1.4,
    };
    expect(avoidanceSpeed(vehicle, [pedestrian])).toBeNull();
  });

  it('stops before a close crossing pedestrian', () => {
    const pedestrian: TrafficAgent = {
      id: 'crossing', kind: 'pedestrian', x: 0, z: 7.2, heading: Math.PI / 2, speed: 1.4,
    };
    expect(avoidanceSpeed(vehicle, [pedestrian], { brake: 3.1 })).toBe(0);
  });

  it('matches a slower lead vehicle in the same lane', () => {
    const lead: TrafficAgent = {
      id: 'lead', kind: 'car', x: 0, z: 15, heading: 0, speed: 5,
      length: 4.3, width: 1.85,
    };
    const limit = avoidanceSpeed(vehicle, [lead], { bumper: 2 });
    expect(limit).not.toBeNull();
    expect(limit!).toBeLessThanOrEqual(8);
  });

  it('ignores a vehicle in the opposite lane', () => {
    const oncoming: TrafficAgent = {
      id: 'opposite', kind: 'car', x: 5.2, z: 18, heading: Math.PI, speed: 10,
      length: 4.3, width: 1.85,
    };
    expect(avoidanceSpeed(vehicle, [oncoming])).toBeNull();
  });
});
