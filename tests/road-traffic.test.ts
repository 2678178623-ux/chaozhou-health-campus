import { describe, expect, it } from 'vitest';
import { createRoadTraffic, trafficLoops } from '../src/road-traffic';

const ground = () => .09;

describe('campus road traffic', () => {
  it('puts cyclists, e-scooter riders and drivers on the road loops', () => {
    const traffic = createRoadTraffic(ground, false, false);
    expect(traffic.group.name).toBe('campus-road-traffic');
    expect(traffic.count).toBe(12);
    expect(traffic.group.children.length).toBe(12);
    const count = (kind: string) => traffic.kinds.filter(k => k === kind).length;
    expect(count('bicycle')).toBeGreaterThanOrEqual(6);
    expect(count('scooter')).toBeGreaterThanOrEqual(4);
    expect(count('car')).toBeGreaterThanOrEqual(2);
    // Every rider carries its mascot, helmet and vehicle model.
    for (const child of traffic.group.children) {
      expect(child.children.length).toBe(2);
    }
    const mobile = createRoadTraffic(ground, false, true);
    expect(mobile.count).toBe(6);
    expect(mobile.kinds).toContain('bicycle');
    expect(mobile.kinds).toContain('scooter');
    expect(mobile.kinds).toContain('car');
    traffic.dispose();
    mobile.dispose();
    expect(traffic.group.children.length).toBe(0);
  });

  it('keeps every rider on its loop, on the right-hand lane, and moving', () => {
    const loops = trafficLoops();
    expect(loops.east.length).toBeGreaterThan(700);
    expect(loops.gate.length).toBeGreaterThan(1200);
    const traffic = createRoadTraffic(ground, false, false);
    const start = traffic.snapshot();
    for (let i = 0; i < 200; i++) traffic.update(.05, i * .05, 0);
    const now = traffic.snapshot();
    now.forEach((rider, index) => {
      const bounds = rider.loop === 'east'
        ? { x0: 198, x1: 311, z0: -228, z1: 197 }
        : { x0: 298, x1: 370, z0: -426, z1: 293 };
      expect(rider.x, `${rider.kind} x`).toBeGreaterThan(bounds.x0);
      expect(rider.x, `${rider.kind} x`).toBeLessThan(bounds.x1);
      expect(rider.z, `${rider.kind} z`).toBeGreaterThan(bounds.z0);
      expect(rider.z, `${rider.kind} z`).toBeLessThan(bounds.z1);
      expect(rider.speed).toBeGreaterThan(3);
      expect(Math.hypot(rider.x - start[index].x, rider.z - start[index].z)).toBeGreaterThan(20);
    });
    traffic.dispose();
  });

  it('keeps a safe gap between riders sharing a loop', () => {
    const traffic = createRoadTraffic(ground, false, false);
    for (let i = 0; i < 2400; i++) traffic.update(.05, i * .05, 0);
    const riders = traffic.snapshot();
    for (const a of riders) for (const b of riders) {
      if (a === b || a.loop !== b.loop) continue;
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(4);
    }
    traffic.dispose();
  });

  it('holds still for reduced motion', () => {
    const traffic = createRoadTraffic(ground, true, false);
    const before = traffic.snapshot();
    for (let i = 1; i < 200; i++) traffic.update(.05, i * .05, 0);
    const after = traffic.snapshot();
    after.forEach((rider, index) => {
      expect(rider.x).toBeCloseTo(before[index].x, 5);
      expect(rider.z).toBeCloseTo(before[index].z, 5);
    });
    traffic.dispose();
  });
});
