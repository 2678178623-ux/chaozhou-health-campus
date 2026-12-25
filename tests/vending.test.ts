// @vitest-environment happy-dom
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBuilding, createBuildingKit } from '../src/buildings';
import { buildings } from '../src/data';
import { createVendingMachine, mountVending, vendingPosition } from '../src/vending';

describe('first dining hall vending machine', () => {
  it('sits on the arcade paving and faces an unobstructed approach from the +Z side', () => {
    const hall = buildings.find(b => b.id === 'canteen-1')!;
    const dining = createBuilding(hall, createBuildingKit());
    const machine = createVendingMachine(false);
    const group = machine.group;
    expect(group.position.toArray()).toEqual(vendingPosition);
    dining.updateMatrixWorld(true);
    group.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(group);
    const base = new THREE.Box3().setFromObject(dining.getObjectByName('paving-architectural-details')!);
    const canopy = new THREE.Box3().setFromObject(dining.getObjectByName('dining-arcade-canopy')!);
    expect(bounds.min.y).toBeCloseTo(base.max.y, 5);
    expect(bounds.max.y).toBeLessThan(canopy.min.y);
    expect(bounds.max.z).toBeLessThan(base.max.z);
    expect(bounds.min.z).toBeGreaterThan(new THREE.Box3().setFromObject(dining.getObjectByName('dining-recessed-storefronts')!).max.z);
    const sign = group.getObjectByName('vending-sign')!;
    expect(sign.userData.text).toContain('自助售货机');
    expect(sign.getWorldDirection(new THREE.Vector3()).z).toBeCloseTo(1);
    const eye = new THREE.Vector3(vendingPosition[0], 2.2, vendingPosition[2] + 4.7);
    for (const x of [-.72, 0, .72]) {
      for (const y of [.7, 1.65, 2.6]) {
        const point = new THREE.Vector3(vendingPosition[0] + x, y, bounds.max.z);
        const ray = new THREE.Raycaster(eye, point.clone().sub(eye).normalize());
        const first = ray.intersectObjects([group, dining], true)[0];
        expect(first.object.parent).toBe(group);
      }
    }
    const key = group.getObjectByName('vending-key') as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
    const glow = key.material.emissiveIntensity;
    machine.update(.5);
    expect(key.material.emissiveIntensity).not.toBe(glow);
    const freeKey = vi.spyOn(key.material, 'dispose');
    machine.dispose();
    machine.dispose();
    expect(freeKey).toHaveBeenCalledTimes(1);
    expect(group.children).toHaveLength(0);
  });

  it('keeps the light steady under reduced motion', () => {
    const machine = createVendingMachine(true);
    const key = machine.group.getObjectByName('vending-key') as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
    const glow = key.material.emissiveIntensity;
    machine.update(2);
    expect(key.material.emissiveIntensity).toBe(glow);
    machine.dispose();
  });
});

describe('simulated purchases', () => {
  function open() {
    const root = document.createElement('main');
    document.body.append(root);
    const onClose = vi.fn();
    const shop = mountVending(root, onClose);
    shop.open();
    const dialog = root.querySelector('dialog')!;
    const get = (selector: string) => dialog.querySelector<HTMLButtonElement>(selector)!;
    const balance = () => Number(get('.cv-wallet strong').textContent);
    return { dialog, shop, get, balance, onClose };
  }
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('only spends on confirmation, dispenses once, and keeps the balance and bag when reopening', async () => {
    const request = vi.spyOn(globalThis, 'fetch');
    const { dialog, shop, get, balance, onClose } = open();
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('[data-action]')).toBeNull();
    expect(dialog.querySelectorAll('[data-cv-item]')).toHaveLength(4);
    expect(get('.cv-buy').disabled).toBe(true);
    get('[data-cv-item="water"]').click();
    get('[data-cv-item="tea"]').click();
    expect(get('[data-cv-item="water"]').getAttribute('aria-pressed')).toBe('false');
    expect(get('[data-cv-item="tea"]').getAttribute('aria-pressed')).toBe('true');
    expect(balance()).toBe(20);
    get('.cv-buy').click();
    get('.cv-buy').click();
    expect(balance()).toBe(16);
    expect(get('.cv-stock').textContent).toContain('单丛乌龙茶 × 1');
    expect(shop.contents()).toMatchObject({balance:16,items:[{name:'单丛乌龙茶',count:1}]});
    expect(get('.cv-message').textContent).toContain('已出货');
    expect(get('.cv-chute svg')).toBeTruthy();
    get('.cv-close').click();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    shop.open();
    expect(balance()).toBe(16);
    expect(get('.cv-stock').textContent).toContain('单丛乌龙茶 × 1');
    expect(get('.cv-buy').disabled).toBe(true);
    expect(request).not.toHaveBeenCalled();
    shop.dispose();
    shop.open();
    expect(dialog.isConnected).toBe(false);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('keeps inventory quantities, blocks overspending, and offers a fresh simulation', () => {
    const { shop, get, balance } = open();
    for (let i = 0; i < 4; i++) {
      get('[data-cv-item="juice"]').click();
      get('.cv-buy').click();
    }
    expect(balance()).toBe(0);
    get('[data-cv-item="snack"]').click();
    expect(get('.cv-message').textContent).toContain('余额不足');
    expect(get('.cv-buy').disabled).toBe(true);
    get('.cv-buy').click();
    expect(balance()).toBe(0);
    expect(get('.cv-stock').textContent).toBe('鲜橙汁 × 4');
    get('.cv-reset').click();
    expect(shop.contents()).toEqual({balance:20,items:[]});
    expect(balance()).toBe(20);
    expect(get('.cv-stock').textContent).toContain('空');
    expect(get('.cv-buy').disabled).toBe(true);
    shop.dispose();
  });
});
