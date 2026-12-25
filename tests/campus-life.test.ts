import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createSkyEffects, skyVisibility } from '../src/sky';
import { createPedestrians, sampleWalkingRoute } from '../src/pedestrians';
import { castMascotIds } from '../src/mascot';
import { focusPointPose, interpolateOrbitPose } from '../src/camera';
import type { CameraPose } from '../src/types';

describe('time-driven sky', () => {
  it('reveals sunset glow and night stars continuously, with rain hiding both', () => {
    expect(skyVisibility({ hour: 12, weather: 'clear' })).toEqual({ glow: 0, stars: 0 });
    expect(skyVisibility({ hour: 18, weather: 'clear' }).glow).toBeGreaterThan(0.8);
    expect(skyVisibility({ hour: 22, weather: 'clear' }).stars).toBe(1);
    expect(skyVisibility({ hour: 22, weather: 'rain' }).stars).toBe(0);
    expect(skyVisibility({ hour: 18, weather: 'rain' }).glow).toBe(0);
    expect(skyVisibility({ hour: 24, weather: 'clear' })).toEqual(skyVisibility({ hour: 0, weather: 'clear' }));
    for (let hour = 0.01; hour < 24; hour += 0.01) {
      const a = skyVisibility({ hour, weather: 'clear' }), b = skyVisibility({ hour: hour - 0.01, weather: 'clear' });
      expect(Math.abs(a.stars - b.stars)).toBeLessThan(0.03);
      expect(Math.abs(a.glow - b.glow)).toBeLessThan(0.03);
    }
  });

  it('holds reduced-motion sky still and releases GPU resources once', () => {
    const sky = createSkyEffects(true);
    const mesh = sky.group.getObjectByName('campus-sky-field') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    let disposed = 0;
    mesh.geometry.addEventListener('dispose', () => disposed++);
    mesh.material.addEventListener('dispose', () => disposed++);
    sky.setEnvironment({ hour: 22, weather: 'clear' });
    sky.update(10, 800, 600);
    expect(mesh.material.uniforms.elapsed.value).toBe(0);
    expect(mesh.material.uniforms.stars.value).toBe(1);
    sky.dispose(); sky.dispose();
    sky.update(20, 800, 600);
    expect(disposed).toBe(2);
  });
});

describe('walking people', () => {
  const route = { id: 'test', kind: 'campus', width: 8, points: [[0, 0.08, 0], [0, 0.08, 20], [20, 0.08, 20]] as [number, number, number][] };
  it('follows the paved polyline and returns along it without jumping across corners', () => {
    expect(sampleWalkingRoute(route.points, 10).position).toEqual([0, 0.08, 10]);
    expect(sampleWalkingRoute(route.points, 30).position).toEqual([10, 0.08, 20]);
    expect(sampleWalkingRoute(route.points, 50).position).toEqual([10, 0.08, 20]);
    expect(sampleWalkingRoute(route.points, 50).heading).toBeCloseTo(-Math.PI / 2);
    expect(sampleWalkingRoute(route.points, 80).position).toEqual([0, 0.08, 0]);
  });
  it('animates six mascot walkers on campus routes, never on the highway, and respects reduced motion', () => {
    for (const reduced of [false, true]) {
      const crowd = createPedestrians([route, { ...route, id: 'highway', kind: 'highway' }], false, reduced);
      expect(crowd.count).toBeGreaterThan(0);
      const body = crowd.group.getObjectByName(`walker-0-${castMascotIds[0]}`)!;
      const before = body.position.toArray();
      crowd.update(8);
      if (reduced) expect(body.position.toArray()).toEqual(before);
      else expect(body.position.toArray()).not.toEqual(before);
      expect(crowd.group.getObjectByName(`walker-1-${castMascotIds[1]}`)).toBeDefined();
      expect(crowd.group.getObjectByName(`walker-2-${castMascotIds[2]}`)).toBeDefined();
      let mesh: THREE.Mesh | undefined;
      body.traverse(object => { if (!mesh && object instanceof THREE.Mesh) mesh = object; });
      let releases = 0;
      mesh!.geometry.addEventListener('dispose', () => releases++);
      crowd.dispose(); crowd.dispose();
      expect(releases).toBe(1);
    }
    const empty = createPedestrians([{ ...route, kind: 'highway' }], false, false);
    expect(empty.count).toBe(0);
    empty.dispose();
  });
});

describe('curved focus camera', () => {
  it('turns around the subject on the shortest arc without cutting through it', () => {
    const a: CameraPose = { position: [100, 80, 0], target: [0, 0, 0] };
    const b: CameraPose = { position: [-100, 80, 0], target: [0, 0, 0] };
    const mid = interpolateOrbitPose(a, b, 0.5);
    expect(new THREE.Vector3(...mid.position).length()).toBeCloseTo(Math.hypot(100, 80));
    expect(Math.abs(mid.position[2])).toBeGreaterThan(99);
    expect(interpolateOrbitPose(a, b, 0)).toEqual(a);
    expect(interpolateOrbitPose(a, b, 1)).toEqual(b);
  });
  it('focuses the actual clicked elevation and keeps a safe viewing distance', () => {
    const pose = focusPointPose({ position: [500, 400, 500], target: [0, 0, 0] }, [25, 28, -20]);
    expect(pose.target).toEqual([25, 30, -20]);
    const offset = new THREE.Vector3(...pose.position).sub(new THREE.Vector3(...pose.target));
    expect(offset.length()).toBeGreaterThanOrEqual(90);
    expect(offset.length()).toBeLessThanOrEqual(300);
    expect(offset.y).toBeGreaterThan(30);
  });
});
