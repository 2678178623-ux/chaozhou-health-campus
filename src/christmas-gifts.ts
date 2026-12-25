import * as THREE from 'three';
import { CHRISTMAS_TREE_SPOTS } from './christmas-tree';

/**
 * 圣诞树互动礼物雨。
 *
 * 树体本身仍由 christmas-tree.ts 渲染；这里只负责步行模式下的靠近判定、
 * 可点击透明碰撞体，以及从树冠抛出的礼物盒物理效果。礼物使用固定对象池，
 * 不反复创建几何/材质，离开场景时统一释放。
 */

export interface ChristmasGiftZone {
  id: string;
  x: number;
  z: number;
  scale: number;
  radius: number;
}

interface FlyingGift {
  group: THREE.Group;
  size: number;
  active: boolean;
  life: number;
  settled: boolean;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
}

const GIFT_COLORS = ['#b3132b', '#1d6b3b', '#d99a3a', '#8e1626', '#c92535'];
const RIBBON_COLORS = ['#f2cf70', '#fff0c4', '#d9b45f'];
const GIFT_COUNT = 42;
const BURST_COUNT = 24;
const GIFT_LIFETIME = 11;

export function createChristmasGiftShow(ground: (x: number, z: number) => number = () => .09) {
  const group = new THREE.Group();
  group.name = 'christmas-gift-interactions';

  const zones: ChristmasGiftZone[] = CHRISTMAS_TREE_SPOTS.map(spot => ({
    id: spot.id,
    x: spot.x,
    z: spot.z,
    scale: spot.scale ?? 1,
    radius: 7.1 * (spot.scale ?? 1) + 1.1,
  }));

  const hitGeometry = new THREE.CylinderGeometry(6.9, 6.9, 12.5, 18);
  const hitMaterial = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    colorWrite: false,
  });
  const hitMeshes: THREE.Mesh[] = [];

  for (const zone of zones) {
    const hit = new THREE.Mesh(hitGeometry, hitMaterial);
    hit.name = `christmas-interaction-${zone.id}`;
    hit.position.set(zone.x, 6.1 * zone.scale, zone.z);
    hit.userData.christmasZoneId = zone.id;
    group.add(hit);
    hitMeshes.push(hit);
  }

  const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  const bandAGeometry = new THREE.BoxGeometry(1.045, 1.045, .17);
  const bandBGeometry = new THREE.BoxGeometry(.17, 1.045, 1.045);
  const boxMaterials = GIFT_COLORS.map(color => new THREE.MeshStandardMaterial({
    color,
    roughness: .42,
    metalness: .12,
    emissive: color,
    emissiveIntensity: .07,
  }));
  const ribbonMaterials = RIBBON_COLORS.map(color => new THREE.MeshStandardMaterial({
    color,
    roughness: .25,
    metalness: .68,
    emissive: '#6e4a10',
    emissiveIntensity: .16,
  }));

  const gifts: FlyingGift[] = [];
  for (let i = 0; i < GIFT_COUNT; i++) {
    const giftGroup = new THREE.Group();
    giftGroup.name = 'christmas-gift';
    const box = new THREE.Mesh(boxGeometry, boxMaterials[i % boxMaterials.length]);
    const ribbonA = new THREE.Mesh(bandAGeometry, ribbonMaterials[i % ribbonMaterials.length]);
    const ribbonB = new THREE.Mesh(bandBGeometry, ribbonMaterials[(i + 1) % ribbonMaterials.length]);
    giftGroup.add(box, ribbonA, ribbonB);
    giftGroup.visible = false;
    group.add(giftGroup);
    gifts.push({
      group: giftGroup,
      size: .34,
      active: false,
      life: 0,
      settled: false,
      velocity: new THREE.Vector3(),
      spin: new THREE.Vector3(),
    });
  }

  let cooldown = 0;
  let cursor = 0;

  function near(x: number, z: number): ChristmasGiftZone | null {
    let best: ChristmasGiftZone | null = null;
    let bestDistance = Infinity;
    for (const zone of zones) {
      const distanceSquared = (x - zone.x) ** 2 + (z - zone.z) ** 2;
      if (distanceSquared <= zone.radius ** 2 && distanceSquared < bestDistance) {
        best = zone;
        bestDistance = distanceSquared;
      }
    }
    return best;
  }

  function spawnGift(zone: ChristmasGiftZone) {
    const gift = gifts[cursor];
    cursor = (cursor + 1) % gifts.length;
    const size = (.32 + Math.random() * .24) * zone.scale;
    const angle = Math.random() * Math.PI * 2;
    const canopyRadius = (.7 + Math.random() * 2.5) * zone.scale;
    const floorY = ground(zone.x, zone.z);

    gift.size = size;
    gift.active = true;
    gift.life = 0;
    gift.settled = false;
    gift.group.visible = true;
    gift.group.scale.setScalar(size);
    gift.group.position.set(
      zone.x + Math.cos(angle) * canopyRadius,
      floorY + (5.1 + Math.random() * 3.9) * zone.scale,
      zone.z + Math.sin(angle) * canopyRadius,
    );
    gift.group.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    gift.velocity.set(
      Math.cos(angle) * (1.4 + Math.random() * 3.4),
      4.4 + Math.random() * 3.9,
      Math.sin(angle) * (1.4 + Math.random() * 3.4),
    );
    gift.spin.set(
      (Math.random() - .5) * 7,
      (Math.random() - .5) * 7,
      (Math.random() - .5) * 7,
    );
  }

  function burst(x: number, z: number): boolean {
    if (cooldown > 0) return false;
    const zone = near(x, z);
    if (!zone) return false;
    cooldown = .75;
    for (let i = 0; i < BURST_COUNT; i++) spawnGift(zone);
    return true;
  }

  function update(delta: number) {
    const rawDt = Math.max(delta, 0);
    const dt = Math.min(rawDt, .033);
    cooldown = Math.max(0, cooldown - rawDt);
    if (dt <= 0) return;

    for (const gift of gifts) {
      if (!gift.active) continue;
      gift.life += dt;

      if (!gift.settled || gift.velocity.lengthSq() > .02) {
        gift.velocity.y -= 10.6 * dt;
        gift.group.position.addScaledVector(gift.velocity, dt);
        gift.group.rotation.x += gift.spin.x * dt;
        gift.group.rotation.y += gift.spin.y * dt;
        gift.group.rotation.z += gift.spin.z * dt;

        const floorY = ground(gift.group.position.x, gift.group.position.z) + gift.size / 2;
        if (gift.group.position.y <= floorY) {
          gift.group.position.y = floorY;
          if (Math.abs(gift.velocity.y) > 1.05) {
            gift.velocity.y *= -.34;
            gift.velocity.x *= .68;
            gift.velocity.z *= .68;
            gift.spin.multiplyScalar(.56);
          } else {
            gift.velocity.y = 0;
            gift.velocity.x *= Math.exp(-8 * dt);
            gift.velocity.z *= Math.exp(-8 * dt);
            gift.spin.multiplyScalar(Math.exp(-7 * dt));
            if (gift.velocity.lengthSq() < .08 && gift.spin.lengthSq() < .08) {
              gift.settled = true;
              gift.velocity.set(0, 0, 0);
              gift.spin.set(0, 0, 0);
            }
          }
        }
      }

      if (gift.life > GIFT_LIFETIME - .45) {
        const scale = gift.size * THREE.MathUtils.clamp((GIFT_LIFETIME - gift.life) / .45, 0, 1);
        gift.group.scale.setScalar(scale);
      }
      if (gift.life >= GIFT_LIFETIME) {
        gift.active = false;
        gift.group.visible = false;
        gift.group.scale.setScalar(gift.size);
      }
    }
  }

  function picked(raycaster: THREE.Raycaster) {
    group.updateMatrixWorld(true);
    return hitMeshes.some(mesh => raycaster.intersectObject(mesh, false).length > 0);
  }

  function dispose() {
    hitGeometry.dispose();
    hitMaterial.dispose();
    boxGeometry.dispose();
    bandAGeometry.dispose();
    bandBGeometry.dispose();
    boxMaterials.forEach(material => material.dispose());
    ribbonMaterials.forEach(material => material.dispose());
    group.clear();
  }

  return { group, zones, near, burst, update, picked, dispose };
}

export type ChristmasGiftShow = ReturnType<typeof createChristmasGiftShow>;
