import { MathUtils, Spherical, Vector3, type PerspectiveCamera } from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { CameraPose, Point3 } from './types';

export function interpolateOrbitPose(a: CameraPose, b: CameraPose, t: number): CameraPose {
  if (t <= 0) return { position: [...a.position], target: [...a.target] };
  if (t >= 1) return { position: [...b.position], target: [...b.target] };
  const ease = t * t * (3 - 2 * t);
  const target = new Vector3(...a.target).lerp(new Vector3(...b.target), ease);
  const from = new Spherical().setFromVector3(new Vector3(...a.position).sub(new Vector3(...a.target)));
  const to = new Spherical().setFromVector3(new Vector3(...b.position).sub(new Vector3(...b.target)));
  const angle = MathUtils.euclideanModulo(to.theta - from.theta + Math.PI, Math.PI * 2) - Math.PI;
  const offset = new Vector3().setFromSpherical(new Spherical(
    MathUtils.lerp(from.radius, to.radius, ease), MathUtils.lerp(from.phi, to.phi, ease), from.theta + angle * ease,
  ));
  return { position: target.clone().add(offset).toArray() as Point3, target: target.toArray() as Point3 };
}

export function focusPointPose(current: CameraPose, point: Point3): CameraPose {
  const offset = new Vector3(...current.position).sub(new Vector3(...current.target));
  const spherical = new Spherical().setFromVector3(offset);
  spherical.radius = MathUtils.clamp(spherical.radius * .6, 110, 280);
  spherical.phi = MathUtils.clamp(spherical.phi, .35, 1.05);
  spherical.theta += .32;
  const target = new Vector3(point[0], point[1] + 2, point[2]);
  return { position: target.clone().add(new Vector3().setFromSpherical(spherical)).toArray() as Point3, target: target.toArray() as Point3 };
}

export function advanceOrbitPose(current: CameraPose, seconds: number): CameraPose {
  const offset = new Vector3(...current.position).sub(new Vector3(...current.target));
  offset.applyAxisAngle(new Vector3(0, 1, 0), Math.max(0, seconds) * .16);
  return { position: offset.add(new Vector3(...current.target)).toArray() as Point3, target: [...current.target] };
}

export function applyCameraPose(camera: PerspectiveCamera, controls: OrbitControls, pose: CameraPose) {
  const damping = controls.enableDamping;
  controls.enableDamping = false;
  try {
    // Consume the previous gesture's orbit and pan deltas before installing the desired view.
    controls.update();
    camera.position.fromArray(pose.position);
    controls.target.fromArray(pose.target);
    controls.update();
  } finally { controls.enableDamping = damping; }
}
