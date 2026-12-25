import { MathUtils, Vector3 } from 'three';
import type { CameraPose } from './types';
import type { ShuttleView } from './shuttle';

const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Keeps first-person input attached to the shuttle while allowing passengers
 * to look around and take a few steps inside the cabin. */
export class ShuttlePassengerCamera {
  private inputOrigin: Vector3 | null = null;
  private movementHeading = 0;
  private previousInputHeading = 0;
  private lookOffset = 0;

  reset() {
    this.inputOrigin = null;
    this.movementHeading = 0;
    this.previousInputHeading = 0;
    this.lookOffset = 0;
  }

  update(input: CameraPose, shuttle: ShuttleView): CameraPose {
    const direction = new Vector3(...input.target).sub(new Vector3(...input.position)).normalize();
    const inputHeading = Math.atan2(direction.x, direction.z);
    const pitch = Math.asin(MathUtils.clamp(direction.y, -1, 1));

    if (!this.inputOrigin) {
      this.inputOrigin = new Vector3(...input.position);
      this.movementHeading = shuttle.heading;
      this.previousInputHeading = inputHeading;
      this.lookOffset = wrapAngle(inputHeading - shuttle.heading);
    } else {
      this.lookOffset = wrapAngle(this.lookOffset + wrapAngle(inputHeading - this.previousInputHeading));
      this.previousInputHeading = inputHeading;
    }

    const deltaX = input.position[0] - this.inputOrigin.x;
    const deltaZ = input.position[2] - this.inputOrigin.z;
    const forward = MathUtils.clamp(
      deltaX * Math.sin(this.movementHeading) + deltaZ * Math.cos(this.movementHeading), -3, 2.5,
    );
    const right = MathUtils.clamp(
      deltaX * Math.cos(this.movementHeading) - deltaZ * Math.sin(this.movementHeading), -1.15, 1.15,
    );
    const heading = shuttle.heading + this.lookOffset;
    const position = new Vector3(shuttle.x, shuttle.floor + 2.2, shuttle.z)
      .add(new Vector3(Math.sin(shuttle.heading) * forward + Math.cos(shuttle.heading) * right, 0,
        Math.cos(shuttle.heading) * forward - Math.sin(shuttle.heading) * right));
    const look = new Vector3(Math.sin(heading) * Math.cos(pitch), Math.sin(pitch), Math.cos(heading) * Math.cos(pitch));
    const target = position.clone().addScaledVector(look, 40);
    return { position: position.toArray() as [number, number, number], target: target.toArray() as [number, number, number] };
  }
}
