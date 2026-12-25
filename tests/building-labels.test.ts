// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { buildings } from '../src/data';
import { createBuildingLabels } from '../src/building-labels';

// Canvas pixels are checked in the browser. Here use actual Three.js sprites to
// exercise category visibility, raycast identity, screen sizing and GPU cleanup.
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    font: '', textBaseline: '', fillStyle: '', strokeStyle: '', lineWidth: 1,
    beginPath() {}, roundRect() {}, fill() {}, stroke() {}, fillText() {}, scale() {},
    moveTo() {}, lineTo() {}, closePath() {},
    measureText: (value: string) => ({ width: value.length * 25 }),
  } as never);
});
afterEach(() => vi.restoreAllMocks());

describe('rooftop building names', () => {
  const anchors = new Map(buildings.map(building => [building.id, new THREE.Vector3(...building.position).add(new THREE.Vector3(0, 50, 0))]));

  it('labels landscape landmarks without intercepting building selection', () => {
    const hill = { id: 'landscape-hill', name: '景观山', category: 'landmark' as const, position: [-165, 32, 87] as [number, number, number], floors: 0 };
    const labels = createBuildingLabels([hill], new Map([[hill.id, new THREE.Vector3(...hill.position)]]), false);
    const sprite = labels.group.children[0] as THREE.Sprite;
    expect(sprite.name).toBe('景观山');
    const camera = new THREE.PerspectiveCamera(39, 1, 1, 5500);
    camera.position.copy(sprite.position).add(new THREE.Vector3(0, 9, 100));
    camera.lookAt(sprite.position.clone().add(new THREE.Vector3(0, 9, 0))); camera.updateMatrixWorld(); labels.group.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(), camera);
    expect(ray.intersectObject(labels.group, true)).toHaveLength(0);
    labels.dispose();
  });

  it('gives every location its own pickable name at its roof anchor, including distant dormitories', () => {
    const labels = createBuildingLabels(buildings, anchors);
    expect(labels.group.children).toHaveLength(buildings.length);
    for (const building of buildings) {
      const sprite = labels.group.children.find(child => child.userData.buildingId === building.id)!;
      expect(sprite.name).toBe(building.name);
      expect(sprite.position).toEqual(anchors.get(building.id));
      expect(sprite.visible).toBe(true);
    }
    labels.dispose();
  });

  it('keeps a selected place visible across category changes and restores visibility when returning to all', () => {
    const labels = createBuildingLabels(buildings, anchors);
    labels.setSelected('library');
    labels.setCategory('living');
    expect(labels.group.children.find(child => child.userData.buildingId === 'library')?.visible).toBe(true);
    expect(labels.group.children.find(child => child.userData.buildingId === 'teaching')?.visible).toBe(false);
    labels.setSelected(null);
    expect(labels.group.children.find(child => child.userData.buildingId === 'library')?.visible).toBe(false);
    labels.setCategory('all');
    expect(labels.group.children.every(child => child.visible)).toBe(true);
    labels.setVisible(false);
    expect(labels.group.visible).toBe(false);
    labels.dispose();
  });

  it('keeps names readable at overview scale without growing unbounded when approaching a building', () => {
    const labels = createBuildingLabels(buildings, anchors);
    const camera = new THREE.PerspectiveCamera(39, 1.5, 1, 5500);
    camera.position.set(800, 820, 910); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
    const sprite = labels.group.children[0] as THREE.Sprite;
    labels.update(camera, 800);
    const apparentHeight = (item: THREE.Sprite) => {
      const forward = camera.getWorldDirection(new THREE.Vector3());
      const depth = item.position.clone().sub(camera.position).dot(forward);
      return item.scale.y / (2 * depth * Math.tan(camera.fov * Math.PI / 360)) * 800;
    };
    expect(apparentHeight(sprite)).toBeGreaterThanOrEqual(15.9);
    camera.position.copy(sprite.position).add(new THREE.Vector3(70, 60, 80));
    camera.lookAt(sprite.position); camera.updateMatrixWorld(); labels.update(camera, 800);
    expect(apparentHeight(sprite)).toBeLessThanOrEqual(24.1);
    labels.dispose();
  });

  it('does not let disabled or category-hidden names intercept model clicks', () => {
    const labels = createBuildingLabels(buildings, anchors);
    const sprite = labels.group.children[0] as THREE.Sprite;
    const target = sprite.position.clone().add(new THREE.Vector3(0, 9, 0));
    const camera = new THREE.PerspectiveCamera(39, 1, 1, 5500);
    camera.position.copy(target).add(new THREE.Vector3(0, 0, 100));
    camera.lookAt(target); camera.updateMatrixWorld(); labels.group.updateMatrixWorld(true);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(), camera);
    const hits = () => raycaster.intersectObject(labels.group, true).filter(hit => hit.object === sprite);
    expect(hits()).toHaveLength(1);
    labels.setVisible(false);
    expect(hits()).toHaveLength(0);
    labels.setVisible(true);
    labels.setCategory('academic');
    expect(hits()).toHaveLength(0);
    labels.setCategory('all');
    expect(hits()).toHaveLength(1);
    labels.dispose();
  });

  it('releases all canvas textures and materials once without disposing shared Sprite geometry', () => {
    const labels = createBuildingLabels(buildings, anchors);
    const sprite = labels.group.children[0] as THREE.Sprite;
    const material = sprite.material;
    const texture = material.map!;
    const materialDispose = vi.fn(), textureDispose = vi.fn(), geometryDispose = vi.fn();
    material.addEventListener('dispose', materialDispose);
    texture.addEventListener('dispose', textureDispose);
    sprite.geometry.addEventListener('dispose', geometryDispose);
    labels.dispose(); labels.dispose();
    expect(materialDispose).toHaveBeenCalledOnce();
    expect(textureDispose).toHaveBeenCalledOnce();
    expect(geometryDispose).not.toHaveBeenCalled();
    expect(labels.group.children).toHaveLength(0);
  });
});
