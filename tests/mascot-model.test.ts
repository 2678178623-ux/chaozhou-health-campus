import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { createMascot, mascotIds, mascotNames } from '../src/mascot';

describe('geometric campus mascots', () => {
  it('builds all seven characters from Three.js meshes without image textures', () => {
    expect(mascotIds).toHaveLength(7);
    expect(mascotNames[5]).toBe('豆包');
    expect(mascotNames[6]).toBe('噜噜');

    for (const id of mascotIds) {
      const mascot = createMascot(id);
      const meshes: T.Mesh[] = [];
      mascot.group.traverse(object => { if (object instanceof T.Mesh) meshes.push(object); });
      expect(meshes.length, id).toBeGreaterThan(15);
      expect(mascot.group.getObjectByName('head'), id).toBeDefined();
      expect(mascot.group.getObjectByName('jacket'), id).toBeDefined();
      for (const mesh of meshes) {
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        expect(materials.every(material => !('map' in material) || material.map === null), `${id}:${mesh.name}`).toBe(true);
      }
      mascot.dispose();
    }
  });

  it('gives Doubao modeled bob hair and scarf parts', () => {
    const mascot = createMascot('doubao');
    expect(mascot.group.getObjectByName('doubao-bob-left')).toBeDefined();
    expect(mascot.group.getObjectByName('doubao-bob-back')).toBeDefined();
    expect(mascot.group.getObjectByName('doubao-scarf-loop-upper')).toBeDefined();
    expect(mascot.group.getObjectByName('doubao-scarf-front-tail')).toBeDefined();
    mascot.dispose();
  });

  it('gives the orange-on-head hippo its snout, shorts and tangerine parts', () => {
    const hippo = createMascot('juzi');
    expect(hippo.group.getObjectByName('hippo-orange-snout')).toBeDefined();
    expect(hippo.group.getObjectByName('hippo-orange-shorts')).toBeDefined();
    expect(hippo.group.getObjectByName('head-tangerine')).toBeDefined();
    expect(hippo.group.getObjectByName('hippo-mouth')).toBeDefined();
    hippo.dispose();
  });

  it('includes the curled pig tail and the yellow mascot tail from the turnarounds', () => {
    const pig = createMascot('xiaodaidai');
    const yellow = createMascot('naiwa');
    expect(pig.group.getObjectByName('pig-curled-tail')).toBeDefined();
    expect(yellow.group.getObjectByName('naiwa-long-back-tail')).toBeDefined();
    pig.dispose();
    yellow.dispose();
  });
});
