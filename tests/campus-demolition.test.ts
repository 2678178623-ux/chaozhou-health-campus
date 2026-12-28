import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createCampusDemolition, structureDurability, weaponDamage } from '../src/campus-demolition';

const rocketHitsToCollapse = Math.ceil(structureDurability / weaponDamage.rocket);
const gatlingHitsToCollapse = Math.ceil(structureDurability / weaponDamage.gatling);

function targetAt(x: number) {
  const group = new THREE.Group();
  group.name = '测试教学楼';
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(8, 9, 8),
    new THREE.MeshStandardMaterial({ color: '#b9a88c' }),
  );
  mesh.position.y = 4.5;
  group.position.x = x;
  group.add(mesh);
  group.updateMatrixWorld(true);
  return group;
}

function landShot(game: ReturnType<typeof createCampusDemolition>, origin = new THREE.Vector3(0, 4, 0)) {
  for (let i = 0; i < 3; i++) game.update(.2);
  expect(game.fire(origin, new THREE.Vector3(1, 0, 0))).toBe(true);
  for (let i = 0; i < 40 && game.state.shotsInFlight > 0; i++) game.update(0.1);
}

describe('campus demolition mode', () => {
  it('keeps demolition inactive until the separate mode is started', () => {
    const building = targetAt(12);
    const game = createCampusDemolition([{ id: 'teaching', name: '教学楼', group: building }], false);

    expect(game.group.visible).toBe(false);
    expect(game.fire(new THREE.Vector3(), new THREE.Vector3(1, 0, 0))).toBe(false);
    expect(building.visible).toBe(true);
    game.dispose();
  });

  it('fires a rocket, damages the building on impact, and leaves smoke and debris', () => {
    const building = targetAt(12);
    const game = createCampusDemolition([{ id: 'teaching', name: '教学楼', group: building }], false);
    game.start();

    landShot(game);
    expect(game.state).toMatchObject({ hits: 1, buildingsDamaged: 1, buildingsDestroyed: 0, shotsInFlight: 0 });
    expect(game.group.getObjectByName('campus-demolition-smoke')).toBeDefined();
    const debris = game.group.getObjectByName('campus-demolition-debris') as THREE.Mesh;
    expect(debris).toBeDefined();
    expect(Math.max(debris.scale.x, debris.scale.y, debris.scale.z)).toBeLessThan(.7);
    expect(building.visible).toBe(true);
    game.dispose();
  });

  it('shows damage on the building itself before collapsing', () => {
    // 火箭需要多发命中、加特林需要长时间扫射才能炸毁，避免几秒内就把整栋楼抹掉。
    expect(rocketHitsToCollapse).toBeGreaterThanOrEqual(7);
    expect(gatlingHitsToCollapse).toBeGreaterThanOrEqual(60);
    expect(rocketHitsToCollapse).toBeLessThanOrEqual(12);

    const building = targetAt(12);
    const original = (building.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
    const originalColor = original.color.clone();
    const game = createCampusDemolition([{ id: 'teaching', name: '教学楼', group: building }], false);
    game.start();

    landShot(game);
    const mesh = building.children[0] as THREE.Mesh;
    const damaged = mesh.material as THREE.MeshStandardMaterial;
    expect(damaged).not.toBe(original);
    const brightness = (material: THREE.MeshStandardMaterial) => material.color.r + material.color.g + material.color.b;
    expect(brightness(damaged)).toBeLessThan(brightness(original) - .02);
    expect(game.state.message).toContain('结构受损 14%');
    expect(game.group.getObjectByName('campus-damage-scorch')).toBeDefined();
    expect(game.group.getObjectByName('campus-damage-breach')).toBeDefined();
    expect(game.group.getObjectByName('campus-damage-breach-rim')).toBeDefined();
    expect(game.group.getObjectByName('campus-damage-cracks')).toBeDefined();
    expect(game.group.getObjectByName('campus-damage-spall')).toBeDefined();

    // 三发火箭之后楼体仍然立着，没有被过快炸毁。
    landShot(game);
    landShot(game);
    expect(game.state).toMatchObject({ hits: 3, buildingsDamaged: 1, buildingsDestroyed: 0 });
    expect(building.visible).toBe(true);

    game.cancel();
    expect(mesh.material).toBe(original);
    expect(original.color.getHex()).toBe(originalColor.getHex());
    expect(game.group.getObjectByName('campus-damage-breach')).toBeUndefined();
    game.dispose();
  });

  it('escalates through damaged stages with sustained smoke plumes', () => {
    const building = targetAt(12);
    const game = createCampusDemolition([{ id: 'teaching', name: '教学楼', group: building }], false);
    game.start();
    for (let hit = 0; hit < 4; hit++) landShot(game);
    expect(game.state.message).toMatch(/结构受损 56% · 受损/);
    const smokeCount = () => {
      let count = 0;
      game.group.traverse(object => { if (object.name === 'campus-damage-smoke') count++; });
      return count;
    };
    const before = smokeCount();
    for (let step = 0; step < 20; step++) game.update(.1);
    expect(smokeCount()).toBeGreaterThan(before);
    game.dispose();
  });

  it('credits hits on deeply nested building meshes to the right building', () => {
    const building = new THREE.Group();
    building.name = '教学楼';
    const leafMaterial = new THREE.MeshStandardMaterial({ color: '#ccbba0' });
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 4), leafMaterial);
    leaf.position.set(12, 4, 0);
    const innerGroup = new THREE.Group();
    innerGroup.add(leaf);
    const middleGroup = new THREE.Group();
    middleGroup.add(innerGroup);
    building.add(middleGroup);
    building.updateMatrixWorld(true);
    const game = createCampusDemolition([{ id: 'teaching', name: '教学楼', group: building }], false);
    game.start();
    expect(game.fire(new THREE.Vector3(0, 4, 0), new THREE.Vector3(1, 0, 0))).toBe(true);
    for (let i = 0; i < 40 && game.state.shotsInFlight > 0; i++) game.update(.1);
    expect(game.state).toMatchObject({ hits: 1, buildingsDamaged: 1, lastTarget: '教学楼' });
    expect(leaf.material).not.toBe(leafMaterial);
    expect((leaf.material as THREE.MeshStandardMaterial).color.r).toBeLessThan(.8);
    expect(game.group.getObjectByName('campus-damage-breach')).toBeDefined();
    game.dispose();
  });

  it('resolves downward shots against the ground and places impact effects on its surface', () => {
    const game = createCampusDemolition([], false);
    game.arm();
    expect(game.fire(new THREE.Vector3(0, 9, 0), new THREE.Vector3(0, -1, 0))).toBe(true);
    for (let i = 0; i < 10 && game.state.shotsInFlight > 0; i++) game.update(.1);
    expect(game.group.getObjectByName('campus-ground-impact-scorch')).toBeDefined();
    const impactHeight = game.group.getObjectByName('campus-demolition-shockwave')?.position.y ?? 99;
    expect(impactHeight).toBeGreaterThan(0);
    expect(impactHeight).toBeLessThan(.1);
    expect(game.state.hits).toBe(0);
    game.dispose();
  });

  it('lets a nearer NPC collision intercept the building shot', () => {
    const building = targetAt(12);
    let maxDistance = 0;
    const game = createCampusDemolition([{ id: 'teaching', name: '教学楼', group: building }], false, () => 0, undefined,
      (_origin, _direction, _weapon, obstacleDistance) => { maxDistance = obstacleDistance; return 4; });
    game.start();
    expect(game.fire(new THREE.Vector3(0, 4, 0), new THREE.Vector3(1, 0, 0))).toBe(true);
    game.update(.1);
    expect(maxDistance).toBeCloseTo(8, 1);
    expect(game.group.getObjectByName('campus-demolition-flash')?.position.x).toBeCloseTo(4);
    expect(game.state.hits).toBe(0);
    expect(building.visible).toBe(true);
    game.dispose();
  });

  it('shows a physical optic on the equipped rocket and Gatling models', () => {
    const hand = new THREE.Group();
    const game = createCampusDemolition([], false, () => 0, hand);
    game.arm();
    expect(hand.getObjectByName('campus-weapon-scope')).toBeDefined();
    game.setWeapon('gatling');
    expect(hand.getObjectByName('campus-gatling')?.getObjectByName('campus-weapon-scope')?.visible).toBe(true);
    game.dispose();
  });

  it('shows a brief muzzle flash and leaves a hot exhaust trail when firing', () => {
    const building = targetAt(12);
    const game = createCampusDemolition([{ id: 'teaching', name: '教学楼', group: building }], false);
    game.start();

    expect(game.fire(new THREE.Vector3(), new THREE.Vector3(1, 0, 0))).toBe(true);
    expect(game.group.getObjectByName('campus-demolition-muzzle-flash')).toBeDefined();
    game.update(0.06);
    expect(game.group.getObjectByName('campus-demolition-rocket-trail')).toBeDefined();
    game.dispose();
  });

  it('mounts both weapons on the character hand and can switch to a rapid Gatling', () => {
    const building = targetAt(12);
    const hand = new THREE.Group();
    const game = createCampusDemolition([{ id: 'teaching', name: '教学楼', group: building }], false, () => 0, hand);
    game.start();

    expect(hand.getObjectByName('campus-demolition-weapon')).toBeDefined();
    expect(game.state.weapon).toBe('rocket');
    expect(game.setWeapon('gatling')).toMatchObject({ weapon: 'gatling', fireInterval: 0.115 });
    expect(hand.getObjectByName('campus-gatling-barrel-rotor')?.visible).toBe(true);
    expect(hand.getObjectByName('campus-rocket-launcher')?.visible).toBe(false);
    hand.updateWorldMatrix(true, true);
    const attachedWeapon=hand.getObjectByName('campus-demolition-weapon')!;
    const before=attachedWeapon.getWorldPosition(new THREE.Vector3());
    hand.position.x+=2;
    hand.updateWorldMatrix(true,true);
    const after=attachedWeapon.getWorldPosition(new THREE.Vector3());
    expect(after.x-before.x).toBeCloseTo(2);
    expect(game.fire(new THREE.Vector3(), new THREE.Vector3(1, 0, 0))).toBe(true);
    expect(game.fire(new THREE.Vector3(), new THREE.Vector3(1, 0, 0))).toBe(false);
    game.update(.12);
    expect(game.state).toMatchObject({ hits: 1, buildingsDamaged: 1, buildingsDestroyed: 0, weapon: 'gatling' });
    expect(game.group.getObjectByName('campus-gatling-impact-puff')).toBeDefined();
    expect(hand.getObjectByName('campus-gatling-barrel-rotor')!.rotation.z).not.toBe(0);
    expect(game.fire(new THREE.Vector3(), new THREE.Vector3(1, 0, 0))).toBe(true);
    game.dispose();
  });

  it('keeps the selected weapon grip on the hand through aiming and player movement', () => {
    const building = targetAt(12);
    const character = new THREE.Group();
    character.position.set(4, 1, -3);
    character.rotation.set(.12, .74, -.08);
    const hand = new THREE.Group();
    hand.position.set(.24, .7, .35);
    hand.rotation.set(-.7, .22, -.18);
    character.add(hand);
    character.updateWorldMatrix(true, true);

    const game = createCampusDemolition([{ id: 'teaching', name: '教学楼', group: building }], false, () => 0, hand);
    game.start();

    for (const [weapon, grip] of [
      ['rocket', new THREE.Vector3(0, -.25, -.2)],
      ['gatling', new THREE.Vector3(0, -.31, -.22)],
    ] as const) {
      game.setWeapon(weapon);
      game.aim(new THREE.Vector3(8, 2, 5), new THREE.Vector3(.4, .12, .91).normalize());
      character.updateWorldMatrix(true, true);
      const attachedWeapon = hand.getObjectByName('campus-demolition-weapon')!;
      const gripPosition = attachedWeapon.localToWorld(grip.clone());
      const handPosition = hand.getWorldPosition(new THREE.Vector3());
      expect(gripPosition.distanceTo(handPosition)).toBeLessThan(1e-6);

      character.position.x += 2;
      character.updateWorldMatrix(true, true);
      expect(attachedWeapon.localToWorld(grip.clone()).distanceTo(hand.getWorldPosition(new THREE.Vector3())))
        .toBeLessThan(1e-6);
    }
    game.dispose();
  });

  it('collapses a repeatedly hit building and restores it when the mode ends', () => {
    const building = targetAt(12);
    const indoor = new THREE.Group();
    const game = createCampusDemolition([{ id: 'teaching', name: '教学楼', group: building, collapseGroups: [indoor] }], true);
    game.start();

    for (let hit = 0; hit < rocketHitsToCollapse; hit++) landShot(game);
    expect(game.state).toMatchObject({ hits: rocketHitsToCollapse, buildingsDamaged: 1, buildingsDestroyed: 1, destroyedBuildingIds: ['teaching'] });
    expect(building.visible).toBe(false);
    expect(indoor.visible).toBe(false);
    expect(game.group.getObjectByName('campus-demolition-rubble')).toBeDefined();
    const fracture = game.group.getObjectByName('campus-demolition-fracture') as THREE.Mesh;
    expect(fracture).toBeDefined();
    expect(Math.max(fracture.scale.x, fracture.scale.y, fracture.scale.z)).toBeLessThan(3);

    game.cancel();
    expect(building.visible).toBe(true);
    expect(indoor.visible).toBe(true);
    expect(game.state.active).toBe(false);
    expect(game.group.children).toHaveLength(0);
    game.dispose();
  });

  it('clears the ruins and rebuilds a collapsed building a while after it falls', () => {
    const building = targetAt(12);
    const indoor = new THREE.Group();
    const game = createCampusDemolition([{ id: 'teaching', name: '教学楼', group: building, collapseGroups: [indoor] }], false);
    game.start();
    for (let hit = 0; hit < rocketHitsToCollapse; hit++) landShot(game);
    expect(game.state).toMatchObject({ buildingsDestroyed: 1, destroyedBuildingIds: ['teaching'] });
    expect(game.group.getObjectByName('campus-demolition-rubble')).toBeDefined();
    expect(game.group.getObjectByName('campus-demolition-fracture')).toBeDefined();
    // 坍塌后短时间内废墟仍在（刚体碎块还没落稳）。
    for (let step = 0; step < 5; step++) game.update(.2);
    expect(game.group.getObjectByName('campus-demolition-rubble')).toBeDefined();
    expect(building.visible).toBe(false);
    // 超过自动重建时限：废墟、碎块移出场景，楼体与室内恢复，可以再次被摧毁。
    for (let step = 0; step < 75; step++) game.update(.2);
    expect(game.group.getObjectByName('campus-demolition-rubble')).toBeUndefined();
    expect(game.group.getObjectByName('campus-demolition-fracture')).toBeUndefined();
    expect(building.visible).toBe(true);
    expect(indoor.visible).toBe(true);
    expect(game.state).toMatchObject({ buildingsDamaged: 0, buildingsDestroyed: 0 });
    expect(game.group.children.every(child => child instanceof THREE.Object3D)).toBe(true);
    for (let hit = 0; hit < rocketHitsToCollapse; hit++) landShot(game);
    expect(game.state).toMatchObject({ buildingsDestroyed: 1, destroyedBuildingIds: ['teaching'] });
    game.cancel();
    expect(building.visible).toBe(true);
    expect(game.group.children).toHaveLength(0);
    game.dispose();
  });

  it('lets fractured building chunks move under rigid-body physics', () => {
    const building = targetAt(12);
    const game = createCampusDemolition([{ id: 'teaching', name: '教学楼', group: building }], false);
    game.start();
    for (let round = 0; round < rocketHitsToCollapse; round++) {
      let fired = game.fire(new THREE.Vector3(0, 4, 0), new THREE.Vector3(1, 0, 0));
      for (let wait = 0; !fired && wait < 10; wait++) {
        game.update(.12);
        fired = game.fire(new THREE.Vector3(0, 4, 0), new THREE.Vector3(1, 0, 0));
      }
      expect(fired).toBe(true);
      for (let step = 0; step < 10 && game.state.shotsInFlight > 0; step++) game.update(.1);
    }
    const fragment = game.group.getObjectByName('campus-demolition-fracture') as THREE.Mesh;
    expect(fragment).toBeDefined();
    const before = fragment.position.clone();
    game.update(.1);
    expect(fragment.position.distanceTo(before)).toBeGreaterThan(.01);
    game.dispose();
  });

  it('does not destroy a building when a rocket misses it', () => {
    const building = targetAt(12);
    const game = createCampusDemolition([{ id: 'teaching', name: '教学楼', group: building }], true);
    game.start();

    expect(game.fire(new THREE.Vector3(), new THREE.Vector3(0, 0, -1))).toBe(true);
    for (let i = 0; i < 30 && game.state.shotsInFlight > 0; i++) game.update(0.2);
    expect(game.state.hits).toBe(0);
    expect(game.state.buildingsDestroyed).toBe(0);
    expect(building.visible).toBe(true);
    game.dispose();
  });
});

describe('free weapons without selecting a mode', () => {
  it('arms and switches both weapons while the demolition mode stays inactive', () => {
    const game = createCampusDemolition([], false);
    expect(game.state).toMatchObject({ active: false, freeCarry: false, armed: false });
    expect(game.fire(new THREE.Vector3(), new THREE.Vector3(1, 0, 0))).toBe(false);

    expect(game.arm()).toMatchObject({ active: false, freeCarry: true, armed: true, weapon: 'rocket' });
    expect(game.group.visible).toBe(true);
    expect(game.setWeapon('gatling')).toMatchObject({ active: false, weapon: 'gatling', fireInterval: 0.115 });
    expect(game.state.message).toContain('自由持械');
    expect(game.update(.05)).toMatchObject({ armed: true });
    expect(game.fire(new THREE.Vector3(), new THREE.Vector3(1, 0, 0))).toBe(true);
    expect(game.fire(new THREE.Vector3(), new THREE.Vector3(1, 0, 0))).toBe(false);
    for (let i = 0; i < 20 && game.state.shotsInFlight > 0; i++) game.update(.1);
    expect(game.state.shotsInFlight).toBe(0);
    expect(game.holster()).toMatchObject({ active: false, freeCarry: false, armed: false });
    expect(game.group.visible).toBe(false);
    expect(game.fire(new THREE.Vector3(), new THREE.Vector3(1, 0, 0))).toBe(false);
    game.dispose();
  });

  it('chips building damage with free-carry gatling fire just like the demolition mode', () => {
    const building = targetAt(12);
    const shots: string[] = [];
    const game = createCampusDemolition([{ id: 'teaching', name: '教学楼', group: building }], false, () => 0, undefined,
      (_origin, _direction, weapon) => { shots.push(weapon); });
    game.arm('gatling');
    expect(game.fire(new THREE.Vector3(0, 4, 0), new THREE.Vector3(1, 0, 0))).toBe(true);
    for (let i = 0; i < 20 && game.state.shotsInFlight > 0; i++) game.update(.1);
    expect(shots).toEqual(['gatling']);
    expect(game.state).toMatchObject({ active: false, freeCarry: true, hits: 1, buildingsDamaged: 1, buildingsDestroyed: 0, lastTarget: '教学楼' });
    expect(building.visible).toBe(true);
    expect(game.group.getObjectByName('campus-gatling-impact-puff')).toBeDefined();
    game.dispose();
  });

  it('collapses a building after sustained free-carry rocket fire and restores it when holstered', () => {
    const building = targetAt(12);
    const game = createCampusDemolition([{ id: 'teaching', name: '教学楼', group: building }], false);
    game.arm('rocket');
    for (let round = 0; round < rocketHitsToCollapse; round++) {
      for (let i = 0; i < 4; i++) game.update(.2);
      expect(game.fire(new THREE.Vector3(0, 4, 0), new THREE.Vector3(1, 0, 0))).toBe(true);
      for (let i = 0; i < 40 && game.state.shotsInFlight > 0; i++) game.update(.1);
    }
    expect(game.state).toMatchObject({ active: false, freeCarry: true, hits: rocketHitsToCollapse, buildingsDamaged: 1, buildingsDestroyed: 1 });
    expect(game.state.destroyedBuildingIds).toEqual(['teaching']);
    expect(building.visible).toBe(false);
    expect(game.group.getObjectByName('campus-demolition-rubble')).toBeDefined();
    game.holster();
    expect(building.visible).toBe(true);
    expect(game.state).toMatchObject({ armed: false, buildingsDamaged: 0, buildingsDestroyed: 0 });
    game.dispose();
  });

  it('switches cleanly between the demolition mode and free carry', () => {
    const game = createCampusDemolition([], false);
    game.arm('gatling');
    game.start();
    expect(game.state).toMatchObject({ active: true, freeCarry: false, armed: true, weapon: 'rocket' });
    game.cancel();
    expect(game.state).toMatchObject({ active: false, freeCarry: false, armed: false });
    game.arm('gatling');
    expect(game.state).toMatchObject({ active: false, freeCarry: true, armed: true, weapon: 'gatling' });
    game.dispose();
  });
});
