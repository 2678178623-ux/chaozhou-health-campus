import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { applyCameraPose } from '../src/camera';
import type { CameraPose, Point3 } from '../src/types';

class ControlSurface extends EventTarget {
  style = { touchAction: 'auto' };
  ownerDocument = new EventTarget();
  clientWidth = 800;
  clientHeight = 600;
  getRootNode() { return this.ownerDocument; }
}

function key(code: string, shiftKey = false) {
  return Object.assign(new Event('keydown', { cancelable: true }), { code, shiftKey, ctrlKey: false, metaKey: false });
}

describe('camera pose application', () => {
  it.each(['orbit', 'pan', 'combined'])('restores an exact pose after residual %s motion and stays there', (motion) => {
    const surface = new ControlSurface();
    const camera = new PerspectiveCamera(39, 4 / 3, 1, 5500);
    camera.position.set(880, 800, 980);
    const controls = new OrbitControls(camera, surface as unknown as HTMLElement);
    controls.target.set(-15, 0, -45);
    controls.update();
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.listenToKeyEvents(surface as unknown as HTMLElement);
    try {
      for (let input = 0; input < 5; input++) {
        if (motion !== 'pan') surface.dispatchEvent(key('ArrowLeft', true));
        if (motion !== 'orbit') surface.dispatchEvent(key('ArrowUp'));
      }
      const saved: CameraPose = { position: camera.position.toArray() as Point3, target: controls.target.toArray() as Point3 };
      controls.update();
      expect(camera.position.distanceTo(new Vector3(...saved.position))).toBeGreaterThan(0.01);
      const desired: CameraPose = motion === 'combined'
        ? { position: [300, 380, 440], target: [60, 0, 140] }
        : saved;
      applyCameraPose(camera, controls, desired);
      const expectExactPose = () => {
        expect(camera.position.distanceTo(new Vector3(...desired.position))).toBeLessThan(1e-8);
        expect(controls.target.distanceTo(new Vector3(...desired.target))).toBeLessThan(1e-8);
      };
      expectExactPose();
      for (let frame = 0; frame < 120; frame++) controls.update();
      expectExactPose();
      expect(controls.enabled).toBe(true);
      expect(controls.enableDamping).toBe(true);
      expect(controls.dampingFactor).toBe(0.075);
    } finally { controls.dispose(); }
  });
});
