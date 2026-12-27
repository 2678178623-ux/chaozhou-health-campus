import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  createCampusCrowd, crowdPhaseAt, crowdScheduleAt, type CampusCrowd,
} from '../src/campus-crowd';
import type { WalkingRoute } from '../src/pedestrians';

const route: WalkingRoute = {
  id: 'crowd-test-road', kind: 'campus', width: 8,
  points: [[0, .08, 0], [100, .08, 0], [160, .08, 30]],
};

function tick(crowd: CampusCrowd, seconds: number, hour: number, start = 1) {
  let elapsed = start;
  const step = 1 / 30;
  for (let t = 0; t < seconds; t += step) {
    elapsed += step;
    crowd.update(elapsed, step, hour);
  }
  return elapsed;
}

describe('campus class schedule', () => {
  it('maps the campus clock to eight class-day phases', () => {
    expect(crowdPhaseAt(7.5)).toBe('morning-arrival');
    expect(crowdPhaseAt(8.49)).toBe('morning-arrival');
    expect(crowdPhaseAt(8.5)).toBe('morning-class');
    expect(crowdPhaseAt(11.74)).toBe('morning-class');
    expect(crowdPhaseAt(11.75)).toBe('lunch');
    expect(crowdPhaseAt(14.0)).toBe('afternoon-arrival');
    expect(crowdPhaseAt(14.5)).toBe('afternoon-class');
    expect(crowdPhaseAt(17.4)).toBe('evening-rush');
    expect(crowdPhaseAt(19.2)).toBe('evening-study');
    expect(crowdPhaseAt(23)).toBe('late-night');
    expect(crowdPhaseAt(2)).toBe('late-night');
  });

  it('pours a much larger crowd onto campus at lunch and after class than during lessons', () => {
    const lunch = crowdScheduleAt(12);
    const morningClass = crowdScheduleAt(10);
    const eveningRush = crowdScheduleAt(17.5);
    const eveningStudy = crowdScheduleAt(20);
    const night = crowdScheduleAt(23);

    expect(lunch.id).toBe('lunch');
    expect(lunch.target.total).toBeGreaterThanOrEqual(45);
    expect(lunch.target.classmates).toBeGreaterThanOrEqual(30);
    expect(lunch.flow.to).toContain('canteen');
    expect(lunch.idleRatio.classmate).toBeGreaterThan(.25);

    expect(morningClass.id).toBe('morning-class');
    expect(morningClass.target.total).toBeLessThan(20);
    expect(morningClass.target.classmates).toBeLessThanOrEqual(8);
    expect(lunch.target.total).toBeGreaterThan(morningClass.target.total * 2.5);
    expect(morningClass.idleRatio.classmate).toBe(0);
    expect(morningClass.hurry).toBeGreaterThan(.5);

    expect(eveningRush.id).toBe('evening-rush');
    expect(eveningRush.target.total).toBeGreaterThan(40);
    expect(eveningRush.flow.to).toEqual(expect.arrayContaining(['canteen', 'sports']));

    expect(eveningStudy.id).toBe('evening-study');
    expect(eveningStudy.target.total).toBeLessThan(eveningRush.target.total);
    expect(night.id).toBe('late-night');
    expect(night.target.total).toBeLessThanOrEqual(10);
    expect(night.idleRatio.staff).toBeGreaterThan(.9);
  });

  it('ramps arrivals smoothly and scales the crowd down on mobile', () => {
    expect(crowdScheduleAt(7.2).target.total).toBeLessThan(crowdScheduleAt(8).target.total);
    expect(crowdScheduleAt(13.6).target.total).toBeLessThan(crowdScheduleAt(14.15).target.total);
    const desktop = crowdScheduleAt(12, false);
    const mobile = crowdScheduleAt(12, true);
    expect(mobile.target.total).toBeLessThan(desktop.target.total);
    expect(mobile.target.total).toBeGreaterThan(20);
    expect(mobile.intensity).toBeGreaterThan(.8);
    expect(crowdScheduleAt(24).clock).toBe('00:00');
  });
});

describe('instanced campus crowd', () => {
  it('spawns classmates, pedestrians and staff NPCs and switches density with the schedule', () => {
    const crowd = createCampusCrowd([route], { ground: () => .08, hour: 12 });
    try {
      expect(crowd.count).toBe(58);
      crowd.update(0, 0, 12);
      expect(crowd.activeCount.total).toBe(crowdScheduleAt(12).target.total);
      expect(crowd.activeCount.classmates).toBeGreaterThan(20);

      // The whole roster shares a handful of instanced draw calls instead of hundreds of meshes.
      const instanced = crowd.group.children.filter(child => child instanceof THREE.InstancedMesh);
      expect(instanced.length).toBeLessThanOrEqual(12);
      for (const mesh of instanced) expect((mesh as THREE.InstancedMesh).count).toBeLessThanOrEqual(58);

      const lunchStates = crowd.states();
      expect(new Set(lunchStates.map(state => state.role))).toEqual(new Set(['classmate', 'pedestrian', 'staff']));
      expect(lunchStates.filter(state => state.mode === 'idler').length).toBeGreaterThan(8);
      expect(lunchStates.filter(state => state.mode === 'walker').length).toBeGreaterThan(20);

      const before = new Map(lunchStates.filter(state => state.mode === 'walker').map(state => [state.id, state]));
      tick(crowd, 1.2, 12);
      const moved = crowd.states().filter(state => {
        const start = before.get(state.id);
        return start && Math.hypot(state.x - start.x, state.z - start.z) > .5;
      });
      expect(moved.length).toBeGreaterThan(8);

      crowd.update(10, 0, 10);
      expect(crowd.activeCount).toEqual(expect.objectContaining({ classmates: 7, pedestrians: 5 }));
      expect(crowd.activeCount.total).toBeLessThan(20);
      expect(crowd.states().filter(state => state.role === 'classmate' && state.mode === 'idler')).toHaveLength(0);

      crowd.update(11, 0, 17.5);
      expect(crowd.activeCount).toEqual(crowdScheduleAt(17.5).target);
      const view = crowd.view(0, 0, 0);
      expect(view.schedule.id).toBe('evening-rush');
      expect(view.schedule.active.total).toBe(crowd.activeCount.total);
    } finally {
      crowd.dispose();
    }
  });

  it('releases shared geometry once even if disposed twice', () => {
    const crowd = createCampusCrowd([route], { ground: () => .08, hour: 12 });
    const torso = crowd.group.getObjectByName('crowd-torsos') as THREE.InstancedMesh;
    let releases = 0;
    torso.geometry.addEventListener('dispose', () => releases++);
    crowd.dispose();
    crowd.dispose();
    expect(releases).toBe(1);
  });

  it('keeps the roster smaller on mobile while preserving all three roles', () => {
    const crowd = createCampusCrowd([route], { mobile: true, ground: () => .08, hour: 12 });
    try {
      expect(crowd.count).toBeLessThan(40);
      expect(crowd.activeCount).toEqual(crowdScheduleAt(12, true).target);
      expect(new Set(crowd.states().map(state => state.role)).size).toBe(3);
    } finally {
      crowd.dispose();
    }
  });

  it('only authors walkers on campus routes, falling back to plaza idlers without usable routes', () => {
    const highway: WalkingRoute = { ...route, id: 'highway', kind: 'highway' };
    const crowd = createCampusCrowd([highway], { ground: () => .08, hour: 12 });
    try {
      expect(crowd.states().every(state => state.mode === 'idler')).toBe(true);
    } finally {
      crowd.dispose();
    }
  });
});

describe('crowd combat reactions', () => {
  function aimAt(crowd: CampusCrowd, targetId: string, distance: number, height = 1.12) {
    const target = crowd.states().find(state => state.id === targetId);
    if (!target) throw new Error(`missing target ${targetId}`);
    // Stand on the target's facing side so the hit pushes them backwards along the route.
    const origin = new THREE.Vector3(
      target.x + Math.sin(target.heading) * distance,
      target.y + height + .25,
      target.z + Math.cos(target.heading) * distance,
    );
    return { target, origin };
  }

  it('knocks a classmate down after three punches, with damage, stagger, knockback and recovery', () => {
    const crowd = createCampusCrowd([route], { ground: () => .08, hour: 12 });
    try {
      crowd.update(0, 0, 12);
      const firstWalker = crowd.states().find(state => state.role === 'classmate' && state.mode === 'walker');
      expect(firstWalker).toBeDefined();
      const seedHeading = firstWalker!.heading;
      const seedProbe = crowd.probePunch(
        firstWalker!.x + Math.sin(seedHeading) * 1.2,
        firstWalker!.z + Math.cos(seedHeading) * 1.2,
        seedHeading + Math.PI,
      );
      expect(seedProbe).not.toBeNull();
      // Another walker may be closer on the same road; test whoever the punch cone actually picks.
      const start = crowd.states().find(state => state.id === seedProbe!.id)!;
      expect(start.role).toBe('classmate');
      const heading = start.heading;
      const px = start.x + Math.sin(heading) * .9;
      const pz = start.z + Math.cos(heading) * .9;
      const probe = crowd.probePunch(px, pz, heading + Math.PI);
      expect(probe).not.toBeNull();

      const first = crowd.punch(px, pz, heading + Math.PI);
      expect(first).toMatchObject({ id: start.id, source: 'fist', damage: 1, hp: 2, downed: false, knockedDown: false });
      tick(crowd, .12, 12, 0);
      let target = crowd.states().find(state => state.id === start.id)!;
      expect(Math.hypot(target.x - start.x, target.z - start.z)).toBeGreaterThan(.12);

      // Step back into reach in case the knockback nudged the target past arm's length.
      const aim = () => {
        const current = crowd.states().find(state => state.id === start.id)!;
        const dx = current.x - px, dz = current.z - pz;
        return { heading: Math.atan2(dx, dz), distance: Math.hypot(dx, dz) };
      };
      let second = crowd.punch(px, pz, aim().heading);
      if (!second) {
        const current = crowd.states().find(state => state.id === start.id)!;
        second = crowd.punch(current.x - Math.sin(current.heading) * 1.3, current.z - Math.cos(current.heading) * 1.3, current.heading);
      }
      expect(second).toMatchObject({ id: start.id, damage: 1, hp: 1, downed: false });

      tick(crowd, .15, 12, 1);
      target = crowd.states().find(state => state.id === start.id)!;
      // Re-aim from the target's facing side so the punch cone is unambiguous.
      const px2 = target.x + Math.sin(target.heading) * 1.3;
      const pz2 = target.z + Math.cos(target.heading) * 1.3;
      const third = crowd.punch(px2, pz2, target.heading + Math.PI);
      expect(third).toMatchObject({ id: start.id, source: 'fist', damage: 1, hp: 0, downed: true, knockedDown: true });

      tick(crowd, .3, 12, 2);
      target = crowd.states().find(state => state.id === start.id)!;
      expect(target.downed).toBe(true);
      expect(target.tilt).toBeGreaterThan(.75);
      expect(Math.hypot(target.x - start.x, target.z - start.z)).toBeGreaterThan(.2);
      // A downed classmate is skipped by further weapon / punch probes.
      expect(crowd.probePunch(px2, pz2, target.heading + Math.PI)?.id).not.toBe(start.id);

      tick(crowd, 5.2, 12, 3);
      target = crowd.states().find(state => state.id === start.id)!;
      expect(target.downed).toBe(false);
      expect(target.tilt).toBeLessThan(.05);
      expect(target.hp).toBe(target.maxHp);

      const events = crowd.drainEvents();
      expect(events.filter(event => event.id === start.id)).toHaveLength(3);
      expect(events.filter(event => event.id === start.id && event.knockedDown)).toHaveLength(1);
      expect(crowd.drainEvents()).toEqual([]);
    } finally {
      crowd.dispose();
    }
  });

  it('staggers with gatling fire and immediately floors a target with a rocket', () => {
    const crowd = createCampusCrowd([route], { ground: () => .08, hour: 12 });
    try {
      crowd.update(0, 0, 12);
      const walkers = crowd.states().filter(state => state.role === 'classmate' && state.mode === 'walker');
      expect(walkers.length).toBeGreaterThan(3);

      const choose = (index: number) => {
        const target = walkers[index % walkers.length];
        let { origin } = aimAt(crowd, target.id, 7.5);
        let direction = new THREE.Vector3(target.x - origin.x, (target.y + 1.05) - origin.y, target.z - origin.z).normalize();
        let probe = crowd.probeWeapon(origin, direction, 'gatling', 40);
        // If another walker happened to stand in front, aim at whoever the ray actually found.
        for (let tries = 0; !probe && origin.y > target.y + .8; tries++) {
          origin = origin.clone(); origin.y -= .08;
          direction = new THREE.Vector3(target.x - origin.x, (target.y + 1.05) - origin.y, target.z - origin.z).normalize();
          probe = crowd.probeWeapon(origin, direction, 'gatling', 40);
        }
        return { target, origin, direction, probe };
      };

      // Gatling: single hit deals 1 damage, staggers and nudges the target without flooring a fresh classmate.
      const first = choose(0);
      expect(first.probe).not.toBeNull();
      const firstTarget = crowd.states().find(state => state.id === first.probe!.id)!;
      const g1 = crowd.hitByWeapon(first.origin, first.direction, 'gatling', 40);
      expect(g1).toMatchObject({ id: firstTarget.id, source: 'gatling', damage: 1, hp: firstTarget.hp - 1, knockedDown: false });
      expect(g1?.distance).toBeGreaterThan(0);
      // Rockets floor any standing target immediately, even an NPC with 4 HP.
      const second = choose(1);
      expect(second.probe).not.toBeNull();
      const rocketId = second.probe!.id;
      const rocket = crowd.hitByWeapon(second.origin, second.direction, 'rocket', 40);
      expect(rocket).toMatchObject({ id: rocketId, source: 'rocket', damage: 3, downed: true, knockedDown: true });
      if (rocket && rocket.hp > 0) expect(rocket.hp).toBe(rocket.maxHp - 3);
      else expect(rocket?.hp).toBe(0);
      expect(crowd.probeWeapon(second.origin, second.direction, 'rocket', 40)?.id).not.toBe(rocketId);

      tick(crowd, .25, 12);
      const floored = crowd.states().find(state => state.id === rocketId)!;
      expect(floored.downed).toBe(true);
      expect(floored.tilt).toBeGreaterThan(.7);
      const nearby = crowd.view(floored.x + 1, floored.z, 0);
      expect(nearby.nearby).not.toBeNull();
      expect(nearby.nearby?.id).toBeTruthy();
    } finally {
      crowd.dispose();
    }
  });
});
