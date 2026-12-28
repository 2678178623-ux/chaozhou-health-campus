import * as T from 'three';
import { bicycleRig, carRig, scooterRig, type VehicleKind } from './vehicles';

type Side = -1 | 1;
type Sample = { node: T.Object3D; p: T.Vector3; q: T.Quaternion; s: T.Vector3 };

type ArmRig = {
  side: Side;
  node: T.Group;
  skin: T.Object3D;
  hand: T.Object3D;
  handY: number;
  handZ: number;
  span: number;
  topOffset: number;
};
type LegRig = {
  side: Side;
  node: T.Group;
  skin: T.Object3D;
  foot: T.Object3D;
  footX: number;
  footY: number;
  footZ: number;
  span: number;
  topOffset: number;
};

const down = new T.Vector3(0, -1, 0), up = new T.Vector3(0, 1, 0), xAxis = new T.Vector3(1, 0, 0), zAxis = new T.Vector3(0, 0, 1);

/**
 * Riding adapter for the rounded campus mascots. Their stubby one-piece limbs
 * stretch like rubber-hose animation so hands land on grips/wheel rims and feet
 * land on decks, pedals or footwells without altering the walking model.
 *
 * Pose targets are solved in vehicle-local space. The mascot's root pivots
 * around its hip socket, keeping the seat contact fixed while the torso leans.
 */
export function createMascotRider(root: T.Group, helmet: T.Group, reduced: boolean) {
  const baseScale = root.scale.x || 1.16;
  const basePosition = root.position.clone();
  const arms: ArmRig[] = [];
  const legs: LegRig[] = [];
  for (const [label, side] of [['left', -1], ['right', 1]] as const) {
    const arm = root.getObjectByName(`${label}-arm`) as T.Group;
    const skin = arm.getObjectByName(`${label}-arm-skin`)!;
    const hand = arm.getObjectByName(`${label}-hand`)!;
    arms.push({
      side, node: arm, skin, hand, handY: arm.userData.handY, handZ: hand.position.z,
      span: skin.userData.span, topOffset: skin.userData.topOffset,
    });
    const leg = root.getObjectByName(`${label}-thigh`) as T.Group;
    const legSkin = leg.getObjectByName(`${label}-leg-skin`)!;
    const foot = leg.getObjectByName('rounded-foot')!;
    legs.push({
      side, node: leg, skin: legSkin, foot, footX: foot.position.x, footY: foot.position.y, footZ: foot.position.z,
      span: legSkin.userData.span, topOffset: legSkin.userData.topOffset,
    });
  }
  const hipSocket = new T.Vector3(0, legs[0].node.position.y, 0);
  const nodes: T.Object3D[] = [root];
  for (const arm of arms) nodes.push(arm.node, arm.skin, arm.hand);
  for (const leg of legs) nodes.push(leg.node, leg.skin, leg.foot);

  const rigQ = new T.Quaternion(), rigInv = new T.Quaternion();
  const barQ = new T.Quaternion(), footQ = new T.Quaternion(), footInv = new T.Quaternion();
  const steerQ = new T.Quaternion(), spinnerQ = new T.Quaternion();
  const rigPos = new T.Vector3(), hip = new T.Vector3(), target = new T.Vector3();
  const local = new T.Vector3(), limb = new T.Vector3(), scratch = new T.Vector3();
  const wheelCenter = new T.Vector3(...carRig.wheelCenter);
  const footHalf = .082 * baseScale;
  const euler = new T.Euler();

  let kind: VehicleKind | null = null;
  let transition: { from: Sample[]; start: number; duration: number } | null = null;
  let lastTime = 0, swayPhase = 0, bikePhase = 0, mounted = false;

  function resetNatural() {
    root.scale.setScalar(baseScale);
    root.position.copy(basePosition);
    root.quaternion.identity();
    for (const arm of arms) {
      // Imported GLB arms rest in an A-pose: restore their tilted rest quaternion instead of identity.
      const rest = arm.node.userData.restQuaternion as T.Quaternion | undefined;
      if (rest) arm.node.quaternion.copy(rest); else arm.node.quaternion.identity();
      arm.skin.scale.set(1, 1, 1); arm.skin.position.set(0, 0, 0);
      arm.hand.position.set(0, arm.handY, arm.handZ);
    }
    for (const leg of legs) {
      leg.node.quaternion.identity();
      leg.skin.scale.set(1, 1, 1); leg.skin.position.set(0, 0, 0);
      leg.foot.position.set(leg.footX, leg.footY, leg.footZ);
      leg.foot.quaternion.identity();
    }
  }
  function capture(elapsed: number) {
    transition = {
      from: nodes.map(node => ({ node, p: node.position.clone(), q: node.quaternion.clone(), s: node.scale.clone() })),
      start: elapsed, duration: .42,
    };
  }
  function finish(elapsed: number) {
    if (!transition) return;
    const k = T.MathUtils.smoothstep(T.MathUtils.clamp((elapsed - transition.start) / transition.duration, 0, 1), 0, 1);
    for (const sample of transition.from) {
      const { node } = sample;
      scratch.copy(node.position); node.position.lerpVectors(sample.p, scratch, k);
      const targetQ = node.quaternion.clone(); node.quaternion.slerpQuaternions(sample.q, targetQ, k);
      const targetS = node.scale.clone(); node.scale.lerpVectors(sample.s, targetS, k);
    }
    // A short hop gives the outgoing vehicle time to disappear and keeps the
    // rider from sliding through seats while the new pose settles.
    root.position.y += Math.sin(Math.PI * k) * .075 * baseScale;
    if (k >= 1) transition = null;
  }
  function dismount() {
    if (!mounted) return;
    mounted = false; kind = null; transition = null; lastTime = 0; swayPhase = bikePhase = 0;
    helmet.removeFromParent();
    resetNatural();
  }

  function aim(node: T.Object3D, socket: T.Vector3, goal: T.Vector3, endpoint: T.Object3D, skin: T.Object3D,
    span: number, topOffset: number) {
    local.copy(goal).sub(rigPos).applyQuaternion(rigInv).multiplyScalar(1 / baseScale);
    limb.subVectors(local, socket);
    const distance = Math.max(.08, limb.length());
    node.quaternion.setFromUnitVectors(down, limb.normalize());
    const stretch = distance / span;
    skin.scale.set(1, stretch, 1);
    skin.position.set(0, .02 - topOffset * stretch, 0);
    endpoint.position.set(0, -distance, 0);
  }
  /** Orient the foot in vehicle space so soles stay flat while its leg stretches. */
  function setFoot(leg: LegRig, desired: T.Quaternion) {
    footInv.copy(leg.node.quaternion).invert();
    leg.foot.quaternion.copy(rigInv).multiply(desired).multiply(footInv);
  }

  function applyPose(elapsed: number, next: VehicleKind, steer: number, speed: number, braking: boolean) {
    const { smoothstep, clamp, lerp } = T.MathUtils;
    const dt = clamp(elapsed - lastTime, 0, .1);
    lastTime = elapsed;
    const turn = clamp(steer, -1, 1), absSpeed = Math.abs(speed);
    if (next === 'car') helmet.removeFromParent();
    else if (!helmet.parent) {
      const head = root.getObjectByName('head');
      if (head) {
        head.add(helmet);
        const fit = head.userData.helmetFit as { cx: number; cy: number; cz: number; rx: number; ry: number; rz: number } | undefined;
        if (fit) {
          // 头盔几何是半径 .46 的球壳：球心在本地 (0,.065,-.035)，帽沿环在 y=.135、内缘半径 x≈.448 / z≈.4035。
          // 按头部实测椭球缩放定位：帽沿内缘刚好贴住头部最宽处，壳顶比头顶高 8%，不再悬空像飞碟。
          const kx = fit.rx / .448, ky = fit.ry / .418, kz = fit.rz / .4035;
          helmet.scale.set(kx, ky, kz);
          helmet.position.set(fit.cx, fit.cy - .065 * ky, fit.cz + .035 * kz);
        } else {
          const fitScale = head.userData.helmetScale as number | undefined;
          helmet.scale.setScalar(fitScale ?? 1);
          helmet.position.y = (head.userData.helmetY as number | undefined) ?? 0;
        }
      }
    }

    let lean: number, hipY: number, hipX = 0, hipZ = 0, roll = 0;
    if (next === 'scooter') {
      swayPhase += dt * speed * 1.15;
      const support = 1 - smoothstep(absSpeed, .08, 2.6);
      const pace = reduced ? 0 : smoothstep(absSpeed, 0, 17);
      lean = .21 + .064 * pace + (braking && !reduced ? .045 * (1 - support) : 0);
      hipX = .04 * support; hipY = 1.18; hipZ = 0;
      roll = .012 * Math.sin(swayPhase) * (reduced ? 0 : smoothstep(absSpeed, .25, 3) * (1 - support));
    } else if (next === 'bicycle') {
      bikePhase += dt * speed / (bicycleRig.radius * bicycleRig.crankRatio);
      const support = 1 - smoothstep(absSpeed, .12, 1.15);
      const pace = reduced ? 0 : smoothstep(absSpeed, 0, 13);
      lean = .50 + .055 * pace + (braking && !reduced ? .035 * (1 - support) : 0);
      hipX = Math.sin(bikePhase) * .012 * (reduced ? 0 : smoothstep(absSpeed, .2, 1.8) * (1 - support));
      hipY = bicycleRig.hipY + Math.sin(bikePhase * 2) * .006 * (reduced ? 0 : 1);
      hipZ = bicycleRig.hipZ;
      roll = Math.sin(bikePhase) * .035 * (reduced ? 0 : smoothstep(absSpeed, .2, 1.8) * (1 - support));
    } else {
      const pace = reduced ? 0 : smoothstep(absSpeed, 0, 26);
      lean = -.03 + .018 * pace + (braking ? .016 : 0);
      hipX = carRig.seatX; hipY = carRig.hipY + (reduced ? 0 : Math.sin(elapsed * 10.5) * .0022 * (.25 + pace));
      hipZ = carRig.hipZ;
      roll = -turn * .03 * pace;
    }
    if (reduced) {
      lean = next === 'scooter' ? .21 : next === 'bicycle' ? .5 : -.03;
      hipX = next === 'car' ? carRig.seatX : 0; roll = 0;
    }

    // Pivot the mascot around its hip socket and derive the matching origin.
    euler.set(lean, 0, roll);
    rigQ.setFromEuler(euler);
    rigInv.copy(rigQ).invert();
    hip.set(hipX, hipY, hipZ);
    rigPos.copy(hipSocket).applyQuaternion(rigQ).multiplyScalar(baseScale);
    rigPos.subVectors(hip, rigPos);
    root.scale.setScalar(baseScale);
    root.quaternion.copy(rigQ);
    root.position.copy(rigPos);

    if (next === 'scooter') {
      const support = 1 - smoothstep(absSpeed, .08, 2.6);
      const moving = reduced ? 0 : smoothstep(absSpeed, .25, 3) * (1 - support);
      const sway = Math.sin(swayPhase) * moving;
      barQ.setFromAxisAngle(up, -turn * scooterRig.gripTurn);
      for (const arm of arms) {
        target.set(arm.side * scooterRig.gripX, .018, scooterRig.gripLocalZ).applyQuaternion(barQ);
        target.y += scooterRig.gripY; target.z += scooterRig.steeringAxis;
        aim(arm.node, arm.node.position, target, arm.hand, arm.skin, arm.span, arm.topOffset);
      }
      footQ.identity();
      for (const leg of legs) {
        const plant = leg.side > 0 ? support : 0;
        const s = smoothstep(plant, .3, 1);
        target.set(
          lerp(leg.side * .195, leg.side * .33, s),
          lerp(.35 + footHalf, footHalf, s),
          lerp(.44 + leg.side * .085 * sway, .12, s),
        );
        aim(leg.node, leg.node.position, target, leg.foot, leg.skin, leg.span, leg.topOffset);
        setFoot(leg, footQ);
      }
    } else if (next === 'bicycle') {
      const support = 1 - smoothstep(absSpeed, .12, 1.15);
      barQ.setFromAxisAngle(up, -turn * bicycleRig.steerTurn);
      for (const arm of arms) {
        target.set(arm.side * bicycleRig.gripX, bicycleRig.gripY, bicycleRig.gripLocalZ).applyQuaternion(barQ);
        target.z += bicycleRig.steeringAxis;
        aim(arm.node, arm.node.position, target, arm.hand, arm.skin, arm.span, arm.topOffset);
      }
      for (const leg of legs) {
        const angle = bikePhase + (leg.side > 0 ? Math.PI : 0);
        const pedalY = bicycleRig.crankY + bicycleRig.crankRadius * Math.cos(angle);
        const pedalZ = bicycleRig.crankZ + bicycleRig.crankRadius * Math.sin(angle);
        const plant = leg.side > 0 ? support : 0;
        const s = smoothstep(plant, .25, 1);
        target.set(
          lerp(leg.side * bicycleRig.pedalX, leg.side * .32, s),
          lerp(pedalY + bicycleRig.pedalTop + footHalf, footHalf, s),
          lerp(pedalZ - .03, .11, s),
        );
        aim(leg.node, leg.node.position, target, leg.foot, leg.skin, leg.span, leg.topOffset);
        // Light ankling tilt keeps the foot alive on the pedal, then flattens on the ground.
        footQ.setFromAxisAngle(xAxis, reduced ? 0 : .07 * Math.sin(angle + .4) * (1 - s));
        setFoot(leg, footQ);
      }
    } else {
      steerQ.setFromAxisAngle(xAxis, carRig.wheelTilt);
      spinnerQ.setFromAxisAngle(zAxis, turn * carRig.wheelTurn);
      for (const arm of arms) {
        target.set(arm.side * carRig.steeringRadius, 0, 0).applyQuaternion(spinnerQ).applyQuaternion(steerQ).add(wheelCenter);
        aim(arm.node, arm.node.position, target, arm.hand, arm.skin, arm.span, arm.topOffset);
      }
      footQ.identity();
      for (const leg of legs) {
        target.set(carRig.seatX + leg.side * .19, carRig.footTop + footHalf, .24);
        aim(leg.node, leg.node.position, target, leg.foot, leg.skin, leg.span, leg.topOffset);
        setFoot(leg, footQ);
      }
    }
  }

  return {
    pose(elapsed: number, next: VehicleKind, steer: number, speed: number, braking: boolean) {
      if (!mounted) {
        mounted = true; kind = next; transition = null; lastTime = elapsed; swayPhase = bikePhase = 0;
        applyPose(elapsed, next, steer, speed, braking);
        return;
      }
      if (next !== kind) {
        if (!reduced) capture(elapsed); else transition = null;
        kind = next; lastTime = elapsed; swayPhase = 0; bikePhase = 0;
      }
      applyPose(elapsed, next, steer, speed, braking);
      if (transition) finish(elapsed);
    },
    dismount,
    reset: dismount,
    get kind() { return kind; },
    get mounted() { return mounted; },
  };
}
