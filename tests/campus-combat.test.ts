import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createCampusFriends } from '../src/campus-friends';
import { createPedestrians, type WalkingRoute } from '../src/pedestrians';

describe('campus NPC combat reactions', () => {
  it('plays a punch gesture target down after several punches', () => {
    const friends = createCampusFriends(() => 0, true);
    const friend = friends.spots()[0];
    const heading = .5;
    const playerX = friend.x - Math.sin(heading) * 1.2;
    const playerZ = friend.z - Math.cos(heading) * 1.2;
    friends.update(0, .016, new THREE.Vector3(playerX, 0, playerZ));

    expect(friends.punch(playerX, playerZ, heading)?.downed).toBe(false);
    expect(friends.punch(playerX, playerZ, heading)?.downed).toBe(false);
    expect(friends.punch(playerX, playerZ, heading)).toMatchObject({ id: friend.id, downed: true, hits: 3 });
    friends.update(.1, .1, new THREE.Vector3(playerX, 0, playerZ));
    expect(friends.group.getObjectByName(`friend-${friend.id}`)?.rotation.x).toBeGreaterThan(1);
    friends.dispose();
  });

  it('knocks a road pedestrian down on a direct weapon ray', () => {
    const route: WalkingRoute = { id: 'test-road', kind: 'campus', width: 8, points: [[0, 0, 0], [60, 0, 0]] };
    const pedestrians = createPedestrians([route], false, false);
    const walker = pedestrians.group.children[0];
    pedestrians.group.updateMatrixWorld(true);
    const target = walker.getWorldPosition(new THREE.Vector3());
    const origin = target.clone().add(new THREE.Vector3(0, 1.1, 5));
    const direction = target.clone().add(new THREE.Vector3(0, 1, 0)).sub(origin).normalize();

    expect(pedestrians.hitByWeapon(origin, direction, 'rocket')).toBeGreaterThan(0);
    pedestrians.update(.1);
    expect(walker.rotation.x).toBeGreaterThan(1);
    pedestrians.dispose();
  });
});
