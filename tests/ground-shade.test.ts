import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildings } from '../src/data';
import { createGroundShade } from '../src/ground-shade';

function sample(shade: THREE.DataTexture, x: number, z: number) {
  return shade.image.data![Math.floor(z + 512) * 1024 + Math.floor(x + 512)];
}

describe('campus ground contact shade', () => {
  it('packs the site into a linear, mipmapped single channel and leaves empty ground neutral', () => {
    const shade = createGroundShade(new THREE.Group(), []);
    expect(shade.format).toBe(THREE.RedFormat);
    expect(shade.colorSpace).toBe(THREE.NoColorSpace);
    expect(shade.flipY).toBe(false);
    expect(shade.image.width).toBe(1024);
    expect(shade.image.height).toBe(1024);
    expect(shade.image.data!.byteLength).toBe(1024 ** 2);
    expect(shade.image.data!.every(value => value === 255)).toBe(true);
    expect(shade.generateMipmaps).toBe(true);
    expect(shade.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    expect(shade.magFilter).toBe(THREE.LinearFilter);
    shade.dispose();
  });

  it('follows rotated instance radii, softens away from roots and clips at the site boundary', () => {
    const group = new THREE.Group();
    const trunks = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 3);
    trunks.name = 'tree-trunks';
    trunks.position.set(4, 0, -6);
    group.add(trunks);
    const matrix = new THREE.Matrix4().makeRotationY(Math.PI / 2).scale(new THREE.Vector3(6, 24, 3));
    trunks.setMatrixAt(0, matrix.setPosition(18.5, 14, -26.5));
    trunks.setMatrixAt(1, matrix);
    trunks.setMatrixAt(2, matrix.setPosition(507.5, 0, 20.5));
    const shade = createGroundShade(group, []);
    const values = [0, 1, 3, 6, 10].map(d => sample(shade, 22.5, -32.5 + d));
    expect(values.every((v, i) => !i || v > values[i - 1])).toBe(true);
    expect(values[0]).toBeGreaterThanOrEqual(255 * .45);
    expect(values[0]).toBeLessThan(255 * .55);
    expect(values.at(-1)).toBe(255);
    expect(sample(shade, 28.5, -32.5)).toBe(255);
    expect(sample(shade, 511.5, 14.5)).toBeLessThan(150);
    expect(sample(shade, -511.5, 15.5)).toBe(255);
    shade.dispose();
    trunks.dispose();
    trunks.geometry.dispose();
    trunks.material.dispose();
  });

  it('shades the curved library, rotated residences and individual wings without filling open courtyards', () => {
    const shade = createGroundShade(new THREE.Group(), buildings);
    const at = (x: number, z: number) => sample(shade, x, z);
    expect(at(138, -125)).toBeLessThan(190); // Library front platform
    expect(at(132, -70)).toBe(255); // Clear of the crescent near its bounding corner
    expect(at(56, -125)).toBeLessThan(190); // Oval exchange centre
    expect(at(-110, -254)).toBeLessThan(190); // Dormitory long axis is Z
    expect(at(-95, -280)).toBeLessThan(at(-92, -280));
    expect(at(-92, -280)).toBeLessThan(at(-89, -280));
    expect(at(-87, -280)).toBe(255);
    expect(at(240, -99)).toBeLessThan(190); // Opposite wings facing the bridge
    expect(at(240, -151)).toBeLessThan(190);
    expect(at(240, -38)).toBe(255);
    expect(at(240, -212)).toBe(255);
    expect(at(341, -111)).toBeLessThan(190); // Gate pier
    for (const [x, z] of [[341, -125], [-325, 50], [-240, -115], [-105, -140], [-215, 242]])
      expect(at(x, z)).toBe(255);
    shade.dispose();
  });
});
