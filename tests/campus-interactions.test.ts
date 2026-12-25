import { afterAll, afterEach, describe, expect, it } from 'vitest';
import * as T from 'three';
import {
  campusBarrierPosition, createCampusAccess, diningDoorPosition, securityGuardPosition,
  stoneGateBarrierPosition, stoneGateDoorPosition, stoneGateGuardPosition,
} from '../src/campus-access';
import { createCampusCats } from '../src/campus-cats';
import { catSpots, findCatSpot } from '../src/cat-spots';

describe('campus access interactions', () => {
  const access = createCampusAccess(false);
  afterEach(() => { access.update(2, 0, null); });
  afterAll(() => access.dispose());

  it('raises the entry barrier and slides the dining door open as the visitor approaches', () => {
    access.update(.2, 1, new T.Vector3(...campusBarrierPosition));
    expect(access.barrierOpen).toBeGreaterThan(.5);
    expect((access.group.getObjectByName('barrier-arm-pivot') as T.Group).rotation.x).toBeLessThan(-.5);

    access.update(.2, 2, new T.Vector3(...diningDoorPosition));
    expect(access.doorOpen).toBeGreaterThan(.5);
    expect((access.group.getObjectByName('sensor-door-left-panel') as T.Group).position.x).toBeLessThan(-1.2);
    expect((access.group.getObjectByName('sensor-door-right-panel') as T.Group).position.x).toBeGreaterThan(1.2);
  });

  it('offers the guard interaction within range and lets the guard be selected', () => {
    expect(access.activityAt(securityGuardPosition[0], securityGuardPosition[2])).toBe('security');
    expect(access.activityAt(securityGuardPosition[0] + 7, securityGuardPosition[2])).toBeNull();
    access.activityAt(securityGuardPosition[0], securityGuardPosition[2]);
    access.group.updateMatrixWorld(true);
    const head = access.group.getObjectByName('guard-head')!;
    const point = head.getWorldPosition(new T.Vector3());
    const ray = new T.Raycaster(point.clone().add(new T.Vector3(3, 0, 0)), new T.Vector3(-1, 0, 0));
    expect(access.picked(ray)).toBe(true);
  });

  it('adds a second guard, barrier, and automatic door at the stone gate', () => {
    expect(access.activityAt(stoneGateGuardPosition[0], stoneGateGuardPosition[2])).toBe('security');
    access.update(.2, 3, new T.Vector3(...stoneGateBarrierPosition));
    expect(access.stoneBarrierOpen).toBeGreaterThan(.5);
    const stoneBarrier = access.group.getObjectByName('campus-entry-barrier-stone-gate') as T.Group;
    expect((stoneBarrier.getObjectByName('barrier-arm-pivot') as T.Group).rotation.x).toBeLessThan(-.5);

    access.update(.2, 4, new T.Vector3(...stoneGateDoorPosition));
    expect(access.stoneDoorOpen).toBeGreaterThan(.5);
    expect(access.group.getObjectByName('stone-gate-sensor-door')).toBeDefined();
    expect(access.group.getObjectByName('campus-security-guard-stone-gate')).toBeDefined();
  });

  it('keeps a cat affection heart visible briefly after the guide pauses walking', () => {
    const cats = createCampusCats(() => .09, true, () => undefined);
    const spot = catSpots[0]!;
    expect(cats.step(new T.Vector3(spot.x, .09, spot.z), 4)).toBe(spot.cat.id);
    expect(cats.pet(spot.cat.id)).toBe(true);
    const heart = cats.group.getObjectByName('cat-pet-heart')!;
    expect(heart.visible).toBe(true);
    cats.step(null, 4.2);
    expect(cats.group.visible).toBe(true);
    expect(heart.visible).toBe(true);
    cats.step(null, 6);
    expect(cats.group.visible).toBe(false);
    cats.dispose();
  });

  it('shows a food bowl and feeding animation for a nearby cat', () => {
    const cats = createCampusCats(() => .09, false, () => undefined);
    const spot = catSpots[0]!;
    expect(cats.step(new T.Vector3(spot.x, .09, spot.z), 7)).toBe(spot.cat.id);
    const holder = cats.group.getObjectByName('campus-cat-' + spot.cat.id)!;
    const feedingPosition = holder.position.clone();
    const bowl = cats.group.getObjectByName('cat-feed-bowl')!;
    expect(cats.feed(spot.cat.id)).toBe(true);
    expect(bowl.visible).toBe(true);
    cats.step(new T.Vector3(spot.x, .09, spot.z), 7.2);
    expect(holder.position.distanceTo(feedingPosition)).toBeLessThan(.001);
    expect(bowl.position.y).toBeGreaterThan(.005);
    cats.step(new T.Vector3(spot.x, .09, spot.z), 9.5);
    expect(holder.position.distanceTo(feedingPosition)).toBeLessThan(.1);
    cats.dispose();
  });

  it('lets campus cats roam gently while staying near their authored perches', () => {
    const cats = createCampusCats(() => .09, false, () => undefined);
    const spot = catSpots[0]!;
    const feet = new T.Vector3(spot.x, .09, spot.z);
    cats.step(feet, 0);
    const holder = cats.group.getObjectByName('campus-cat-' + spot.cat.id)!;
    const start = holder.position.clone();

    cats.step(feet, 2);
    expect(holder.position.distanceTo(start)).toBeGreaterThan(.1);
    expect(Math.hypot(holder.position.x - spot.x, holder.position.z - spot.z)).toBeLessThan(1.8);
    cats.dispose();
  });

  it('occasionally crouches and rises again without losing the cat model scale', () => {
    const cats = createCampusCats(() => .09, false, () => undefined);
    const spot = catSpots[0]!;
    const feet = new T.Vector3(spot.x, .09, spot.z);
    cats.step(feet, 0);
    const model = cats.group.getObjectByName('campus-cat')!;
    const normalHeight = spot.cat.look.size;
    expect(model.scale.y).toBeCloseTo(normalHeight);

    cats.step(feet, 22);
    expect(model.scale.y).toBeLessThan(normalHeight * .85);
    cats.step(feet, 29);
    expect(model.scale.y).toBeCloseTo(normalHeight);
    cats.dispose();
  });

  it('lets every cat stroll on its own, including the four supplied GLB cats', () => {
    for (const id of ['han-jun', 'dai-dai', 'xiao-ju', 'huang-wei-bai', 'xiao-beng-ya']) {
      const spot = findCatSpot(id)!;
      const cats = createCampusCats(() => .09, false, () => undefined);
      const feet = new T.Vector3(spot.x, .09, spot.z);
      // 从这只猫处于「散步」相位的时刻开始量：相位 1 秒时出发，2 秒后已离开原位一段距离。
      const startAt = 30 - (spot.cat.look.variant * 4.37) % 30 + 1;
      cats.step(feet, startAt);
      const holder = cats.group.getObjectByName('campus-cat-' + id)!;
      const before = holder.position.clone();
      cats.step(feet, startAt + 2);
      expect(holder.position.distanceTo(before), id).toBeGreaterThan(.25);
      expect(Math.hypot(holder.position.x - spot.x, holder.position.z - spot.z), id).toBeLessThan(2);
      cats.dispose();
    }
  });

  it('attracts nearby cats with a cat treat and sends them back home when it wears off', () => {
    const cats = createCampusCats(() => .09, false, () => undefined);
    const spot = findCatSpot('han-jun')!;
    const player = new T.Vector3(spot.x - 6.5, .09, spot.z + 6.5);
    const lookYaw = Math.atan2(6.5, -6.5);
    expect(cats.step(player, 3)).toBeUndefined();
    const holder = cats.group.getObjectByName('campus-cat-han-jun')!;
    const before = holder.position.clone();
    expect(cats.lure(player.x, player.z, lookYaw)).toBe(true);
    expect(cats.lure(player.x, player.z, 0)).toBe(false);

    let t = 3.1, arrivedAt = -1;
    for (; t < 12; t += .1) {
      cats.lureAt(player.x, player.z, lookYaw);
      cats.step(player, t);
      if (cats.treatInfo(t).arrived >= 1) { arrivedAt = t; break; }
    }
    expect(arrivedAt).toBeGreaterThan(0);
    expect(cats.treatInfo(t).active).toBe(true);
    expect(cats.treatInfo(t).lured).toBeGreaterThanOrEqual(1);
    expect(Math.hypot(holder.position.x - player.x, holder.position.z - player.z)).toBeLessThan(2.4);
    expect(holder.position.distanceTo(before)).toBeGreaterThan(5);
    // 跑过来以后就围在玩家脚边，可以作为身边的猫咪被选中、抚摸
    expect(cats.step(player, t + .01)).toBe('han-jun');
    expect(cats.pet('han-jun')).toBe(true);

    for (t += .11; t < 34; t += .1) {
      cats.lureAt(player.x, player.z, lookYaw);
      cats.step(player, t);
      if (t > 19.2 && !cats.treatInfo(t).active && cats.treatInfo(t).lured === 0
        && Math.hypot(holder.position.x - spot.x, holder.position.z - spot.z) < 2) break;
    }
    expect(cats.treatInfo(t).active).toBe(false);
    expect(cats.treatInfo(t).arrived).toBe(0);
    expect(Math.hypot(holder.position.x - spot.x, holder.position.z - spot.z)).toBeLessThan(2);
    cats.dispose();
  });
});
