import * as THREE from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { createCampus } from '../src/campus';
import { buildings } from '../src/data';

describe('settled snow', () => {
  const campus = createCampus(buildings.filter(b => ['library', 'stadium', 'courts', 'gym'].includes(b.id)));
  afterAll(() => campus.dispose());

  function surface(name: string, index = 0) {
    const mesh = campus.group.getObjectByName(name) as THREE.Mesh;
    const material = Array.isArray(mesh.material) ? mesh.material[index] : mesh.material;
    const program = { ...THREE.ShaderLib.standard, uniforms: {} } as Parameters<THREE.Material['onBeforeCompile']>[0];
    material.onBeforeCompile(program, {} as THREE.WebGLRenderer);
    return { ...program, material };
  }

  it('lights snow as part of the original surfaces and leaves water, glass and trunks uncovered', () => {
    const roof = surface('crescent-roof');
    expect(roof.vertexShader).toContain('inverseTransformDirection(transformedNormal,viewMatrix)');
    expect(roof.fragmentShader).toContain('siteNormal.y');
    expect(roof.fragmentShader.indexOf('if (snowCover')).toBeLessThan(roof.fragmentShader.indexOf('#include <lights_fragment_begin>'));
    const retention = (name: string) => surface(name).uniforms.snowRetention.value;
    expect(retention('sculpted-campus-ground')).toBeGreaterThan(retention('track-infield'));
    expect(retention('track-infield')).toBeGreaterThan(retention('campus-road'));
    expect(retention('tree-canopy-0')).toBeGreaterThan(retention('court-surface-and-markings'));
    expect(retention('zincRoof-architectural-details')).toBeGreaterThan(retention('paved-squares'));
    for (const name of ['eastern-water-canal', 'outdoor-swimming-pool', 'tree-trunks', 'crescent-library-glazing']) {
      expect(surface(name).uniforms.snowCover, name).toBeUndefined();
    }
  });

  it('toggles a shared uniform without rebuilding geometry or leaving snow in clear or rainy weather', () => {
    const roof = surface('crescent-roof');
    const snow = roof.uniforms.snowCover;
    const version = roof.material.version;
    const objectIds = () => {
      const ids: number[] = [];
      campus.group.traverse(object => ids.push(object.id));
      return ids;
    };
    const initialIds = objectIds();
    for (const [hour, weather] of [[12, 'clear'], [12, 'snow'], [18, 'snow'], [22, 'snow'], [22, 'rain'], [12, 'clear']] as const) {
      campus.setEnvironment({ hour, weather });
      expect(snow.value).toBe(Number(weather === 'snow'));
      for (const name of ['tree-canopy-core', 'central-elevated-park', 'distant-woodland-ridge', 'formal-axis-lawns']) {
        expect(surface(name).uniforms.snowCover).toBe(snow);
      }
      expect(roof.material.version).toBe(version);
      expect(objectIds()).toEqual(initialIds);
    }
  });
});
