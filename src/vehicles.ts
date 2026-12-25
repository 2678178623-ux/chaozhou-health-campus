// Shared catalogue, handling and rig anchors for every rideable campus vehicle.
// Both the 3D models and the rider animation read these values so grips, pedals,
// seats and steering wheels stay aligned without duplicating magic numbers.

export type VehicleKind = 'scooter' | 'bicycle' | 'car';

export const vehicleKinds: readonly VehicleKind[] = ['scooter', 'bicycle', 'car'];
export const defaultVehicle: VehicleKind = 'scooter';

export function isVehicleKind(value: unknown): value is VehicleKind {
  return typeof value === 'string' && (vehicleKinds as readonly string[]).includes(value);
}

export type VehicleSpec = {
  name: string;
  shortName: string;
  icon: string;
  key: string;
  keyLabel: string;
  /** Forward speed at full throttle without Shift. */
  maxSpeed: number;
  /** Forward speed while boosting. */
  boostSpeed: number;
  /** Reverse creep speed. */
  reverseSpeed: number;
  accel: number;
  boostAccel: number;
  coast: number;
  brake: number;
  reverseAccel: number;
  /** Yaw rate in rad/s at walking speed and at top speed. */
  turnLow: number;
  turnHigh: number;
  turnStart: number;
  turnEnd: number;
  /** Leading and trailing collision probe offsets from the vehicle origin. */
  nose: number;
  tail: number;
  /** Visual roll per unit of steering while moving. */
  lean: number;
  /** Third-person orbit framing. */
  cameraHeight: number;
  cameraDistance: number;
  /** Soft contact shadow footprint. */
  shadowWidth: number;
  shadowLength: number;
  /** Local position of the front lamp used for night lighting. */
  headlamp: readonly [number, number, number];
};

export const vehicleSpecs: Record<VehicleKind, VehicleSpec> = {
  scooter: {
    name: '电动车', shortName: '电动车', icon: 'scooter', key: '1', keyLabel: '1',
    maxSpeed: 11.5, boostSpeed: 16.5, reverseSpeed: 3.8,
    accel: 9, boostAccel: 9, coast: 7, brake: 32, reverseAccel: 19,
    turnLow: 2.15, turnHigh: 1.19, turnStart: 3, turnEnd: 16.5,
    nose: 1.06, tail: -.94, lean: .19,
    cameraHeight: 2.54, cameraDistance: 6.95, shadowWidth: 1.1, shadowLength: 2.75,
    headlamp: [0, 1.662, 1.09],
  },
  bicycle: {
    name: '自行车', shortName: '自行车', icon: 'bicycle', key: '2', keyLabel: '2',
    maxSpeed: 8.6, boostSpeed: 13.2, reverseSpeed: 2.2,
    accel: 5.8, boostAccel: 6.4, coast: 3.4, brake: 24, reverseAccel: 12,
    turnLow: 2.7, turnHigh: 1.28, turnStart: 2, turnEnd: 13.2,
    nose: .94, tail: -.88, lean: .26,
    cameraHeight: 2.48, cameraDistance: 6.3, shadowWidth: 1.0, shadowLength: 2.35,
    headlamp: [0, 1.0, .49],
  },
  car: {
    name: '汽车', shortName: '汽车', icon: 'car', key: '3', keyLabel: '3',
    maxSpeed: 17.5, boostSpeed: 26, reverseSpeed: 5.5,
    accel: 6.8, boostAccel: 7.8, coast: 4.5, brake: 30, reverseAccel: 15,
    turnLow: 1.75, turnHigh: .82, turnStart: 3.5, turnEnd: 24,
    nose: 1.72, tail: -1.7, lean: .035,
    cameraHeight: 2.9, cameraDistance: 8.4, shadowWidth: 2.1, shadowLength: 4.0,
    headlamp: [0, .74, 1.69],
  },
};

/** Electric scooter steering column, measured in vehicle space (facing +Z). */
export const scooterRig = {
  steeringAxis: .75,
  gripX: .46,
  gripY: 1.65,
  gripLocalZ: -.089,
  gripTurn: .23,
} as const;

/** Bicycle geometry shared by the model and the pedalling rider. */
export const bicycleRig = {
  radius: .34,
  steeringAxis: .36,
  gripX: .255,
  gripY: 1.14,
  gripLocalZ: 0,
  steerTurn: .30,
  hipX: 0,
  hipY: 1.085,
  hipZ: -.28,
  crankY: .33,
  crankZ: -.05,
  crankRadius: .165,
  pedalX: .135,
  crankRatio: 2.15,
  pedalTop: .014,
  /** Foot centre measured from the pedal spindle (shoe sole rests on pedalTop). */
  footLift: .139,
  footBack: .035,
} as const;

/** Open-top campus car geometry shared by the chassis, driver and steering rig. */
export const carRig = {
  wheelRadius: .36,
  wheelWidth: .18,
  trackX: .91,
  axleFront: 1.02,
  axleRear: -1.02,
  bodyHalfWidth: 1.0,
  cockpitHalfWidth: .84,
  seatX: .36,
  passengerX: -.36,
  hipY: .98,
  hipZ: -.10,
  cushionTop: .87,
  legRootX: .13,
  footX: .16,
  footAnkleY: .545,
  footZ: .235,
  footTop: .42,
  /** Steering wheel centre, radius, tube and tilt in vehicle space. */
  wheelCenter: [.36, 1.15, .22] as const,
  steeringRadius: .16,
  wheelTube: .026,
  wheelTilt: -.36,
  wheelTurn: .42,
} as const;
