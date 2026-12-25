import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { reframePoseForFov, overviewPoseForViewport } from '../src/viewport';
import type { CameraPose } from '../src/types';

describe('responsive camera framing', () => {
  it('fits a narrow portrait without carrying that distant framing into phone landscape', () => {
    const desktop: CameraPose = { position: [800, 820, 910], target: [-15, 0, -45] };
    const portrait = overviewPoseForViewport(desktop, true, 500, 614);
    const landscape = overviewPoseForViewport(desktop, true, 790, 228);
    const distance = (pose: CameraPose) => new Vector3(...pose.position).distanceTo(new Vector3(...pose.target));
    expect(distance(portrait)).toBeGreaterThan(distance(desktop) * 1.4);
    expect(distance(landscape)).toBeCloseTo(distance(desktop)*.78);
    expect(landscape.position).not.toBe(desktop.position);
    expect(overviewPoseForViewport(desktop, false, 619, 282)).toEqual(desktop);
  });
  it.each([[39, 43], [43, 39]])('preserves a chosen target and its apparent scale when FOV changes from %s to %s', (from, to) => {
    const original: CameraPose = { position: [240, 180, 320], target: [80, 20, -30] };
    const adapted = reframePoseForFov(original, from, to);
    const project = (pose: CameraPose, fov: number) => {
      const camera = new PerspectiveCamera(fov, 1.4, 1, 5500);
      camera.position.fromArray(pose.position);
      camera.lookAt(new Vector3(...pose.target));
      camera.updateMatrixWorld();
      const feature = new Vector3(...pose.target).add(new Vector3(0, 10, 0).applyQuaternion(camera.quaternion));
      return feature.project(camera);
    };
    expect(adapted.target).toEqual(original.target);
    const before = project(original, from);
    const after = project(adapted, to);
    expect(after.y).toBeCloseTo(before.y, 4);
    expect(after.x).toBeCloseTo(before.x, 4);
    expect(adapted.position).not.toEqual(original.position);
    expect(original.position).toEqual([240, 180, 320]);
  });

  it('keeps an unchanged field of view at the same independent pose', () => {
    const pose: CameraPose = { position: [10, 20, 30], target: [0, 0, 0] };
    const adapted = reframePoseForFov(pose, 43, 43);
    expect(adapted).toEqual(pose);
    expect(adapted.target).not.toBe(pose.target);
    expect(adapted.position).not.toBe(pose.position);
  });
});

