import { describe, expect, it } from 'vitest';
import { ShuttlePassengerCamera } from '../src/shuttle-camera';
import type { CameraPose } from '../src/types';
import type { ShuttleView } from '../src/shuttle';

function cameraPose(heading: number, pitch = 0, position: [number, number, number] = [0, 2.2, 0]): CameraPose {
  return {
    position,
    target: [
      position[0] + Math.sin(heading) * Math.cos(pitch) * 40,
      position[1] + Math.sin(pitch) * 40,
      position[2] + Math.cos(heading) * Math.cos(pitch) * 40,
    ],
  };
}

const shuttle: ShuttleView = { x: 10, z: 20, floor: 0, heading: 0 };

describe('first-person shuttle camera', () => {
  it('follows the bus turn while preserving the passenger look offset', () => {
    const passenger = new ShuttlePassengerCamera();
    passenger.update(cameraPose(0), shuttle);
    const pose = passenger.update(cameraPose(0), { ...shuttle, x: 12, z: 24, heading: Math.PI / 2 });
    expect(pose.position[0]).toBeCloseTo(12);
    expect(pose.position[2]).toBeCloseTo(24);
    expect(Math.atan2(pose.target[0] - pose.position[0], pose.target[2] - pose.position[2])).toBeCloseTo(Math.PI / 2);
  });

  it('keeps mouse yaw and pitch changes responsive while the bus moves', () => {
    const passenger = new ShuttlePassengerCamera();
    passenger.update(cameraPose(0), shuttle);
    const pose = passenger.update(cameraPose(.42, .18), { ...shuttle, x: 13, heading: .7 });
    expect(Math.atan2(pose.target[0] - pose.position[0], pose.target[2] - pose.position[2])).toBeCloseTo(1.12);
    expect(pose.target[1] - pose.position[1]).toBeCloseTo(Math.sin(.18) * 40);
  });

  it('allows controlled movement inside the passenger cabin and clamps the view to it', () => {
    const passenger = new ShuttlePassengerCamera();
    passenger.update(cameraPose(0), shuttle);
    const pose = passenger.update(cameraPose(0, 0, [8, 2.2, 6]), shuttle);
    expect(pose.position[0]).toBeCloseTo(shuttle.x + 1.15);
    expect(pose.position[2]).toBeCloseTo(shuttle.z + 2.5);
    passenger.reset();
    const reset = passenger.update(cameraPose(0), shuttle);
    expect(reset.position).toEqual([shuttle.x, shuttle.floor + 2.2, shuttle.z]);
  });
});
