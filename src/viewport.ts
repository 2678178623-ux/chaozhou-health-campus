import type { CameraPose, Point3 } from './types';

/** The distant portrait overview fits the campus across a narrow phone screen. */
export function overviewPoseForViewport(desktop: CameraPose, mobile: boolean, width: number, height: number): CameraPose {
  if (mobile && width >= height) return {
    position: desktop.position.map((value,axis)=>desktop.target[axis]+(value-desktop.target[axis])*.78) as Point3,
    target:[...desktop.target],
  };
  return {
    position: mobile && width < height ? [1140, 1320, 1540] : [...desktop.position],
    target: [...desktop.target],
  };
}

/** Keep the same subject and viewing direction when a viewport changes field of view. */
export function reframePoseForFov(pose: CameraPose, previousFov: number, nextFov: number): CameraPose {
  const distanceScale = Math.tan(previousFov * Math.PI / 360) / Math.tan(nextFov * Math.PI / 360);
  return {
    position: pose.position.map((value, axis) => pose.target[axis] + (value - pose.target[axis]) * distanceScale) as Point3,
    target: [...pose.target],
  };
}
