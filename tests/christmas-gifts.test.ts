// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createChristmasGiftShow } from '../src/christmas-gifts';

describe('christmas gift interaction', () => {
  it('finds the library tree interaction radius', () => {
    const show = createChristmasGiftShow(() => .58);
    const zone = show.near(148, -133.4);

    expect(zone?.id).toBe('library-forecourt');
    expect(show.near(163, -126)).toBeNull();
  });

  it('spawns gifts and settles them on the ground', () => {
    const show = createChristmasGiftShow(() => .58);
    const zone = show.zones[0];

    expect(show.burst(zone.x, zone.z)).toBe(true);

    const gifts = show.group.children.filter(object => object.name === 'christmas-gift');
    expect(gifts.filter(gift => gift.visible)).toHaveLength(24);

    for (let frame = 0; frame < 240; frame++) show.update(1 / 60);

    for (const gift of gifts.filter(object => object.visible)) {
      expect(Number.isFinite(gift.position.y)).toBe(true);
      expect(gift.position.y).toBeGreaterThan(.55);
      expect(gift.position.y).toBeLessThan(1.2);
    }
  });

  it('blocks repeated bursts while the cooldown is active', () => {
    const show = createChristmasGiftShow(() => 0);
    const zone = show.zones[0];

    expect(show.burst(zone.x, zone.z)).toBe(true);
    expect(show.burst(zone.x, zone.z)).toBe(false);

    show.update(.8);
    expect(show.burst(zone.x, zone.z)).toBe(true);
  });

  it('raycasts against the transparent tree interaction volume', () => {
    const show = createChristmasGiftShow(() => 0);
    const zone = show.zones[0];
    const raycaster = new THREE.Raycaster();

    raycaster.set(new THREE.Vector3(zone.x, 18, zone.z), new THREE.Vector3(0, -1, 0));
    expect(show.picked(raycaster)).toBe(true);

    raycaster.set(new THREE.Vector3(zone.x + 30, 18, zone.z), new THREE.Vector3(0, -1, 0));
    expect(show.picked(raycaster)).toBe(false);
  });
});
