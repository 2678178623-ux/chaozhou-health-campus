import * as THREE from 'three';
import type { Point3 } from './types';

// The west-most full basketball court, transformed from sports-courts.ts local
// coordinates into the campus coordinate system (court centre -240, -115).
export const basketballShotPosition: Point3 = [-304.5, 0.2, -98];
export const basketballHoopPosition: Point3 = [-304.5, 3.3, -81.55];

const radius = .23;
const flightTime = 1.05;
const netTime = .18;
const settleTime = .08;
const returnTime = .24;
const gravity = 18;
const floorY = basketballShotPosition[1] + radius;
const sweetCenter = .56;
const scoredPower = [0.45, 0.67] as const;
const perfectPower = [0.54, 0.58] as const;
const guideDots = 12;
const netSwayDuration = .72;
const swishDuration = .55;
const restitution = .42;
const sparkCount = 10;

export type BasketballZone = 'short' | 'good' | 'perfect' | 'long';
export type BasketballState = {
  near: boolean; shots: number; baskets: number; power: number; message: string; shooting: boolean;
  streak: number; bestStreak: number; perfect: number; zone: BasketballZone;
};

function zoneFor(power: number): BasketballZone {
  if (power < scoredPower[0]) return 'short';
  if (power < perfectPower[0]) return 'good';
  if (power <= perfectPower[1]) return 'perfect';
  if (power <= scoredPower[1]) return 'good';
  return 'long';
}

// Where the ball is headed for a given meter power. Makes drop cleanly through
// the ring (perfect releases straight down the middle); misses clang off the
// front iron when short and carom off the back iron / board when long.
function aimAt(power: number, out: THREE.Vector3) {
  const [hoopX, hoopY, hoopZ] = basketballHoopPosition;
  const miss = power - sweetCenter;
  if (power >= scoredPower[0] && power <= scoredPower[1]) {
    out.set(hoopX + miss * .55, hoopY + miss * .4, hoopZ);
  } else if (miss < 0) {
    out.set(hoopX + miss * 1.5, hoopY - .03 + miss * .4, hoopZ + miss * 3);
  } else {
    out.set(hoopX + miss * 3.8, hoopY + .02 + miss * .45, hoopZ + Math.min(miss * 1.2, .5));
  }
  return out;
}

function createBall() {
  const group = new THREE.Group();
  group.name = 'basketball-ball';
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 36, 24),
    new THREE.MeshStandardMaterial({ color: '#e2651f', roughness: .72, metalness: .02 }),
  );
  sphere.name = 'basketball-shell';
  sphere.castShadow = true;
  group.add(sphere);

  const seamMaterial = new THREE.LineBasicMaterial({ color: '#683c27' });
  for (let axis = 0; axis < 3; axis++) {
    const points: THREE.Vector3[] = [];
    for (let i = 0; i < 48; i++) {
      const a = i / 48 * Math.PI * 2;
      const x = Math.cos(a) * radius * .985;
      const y = Math.sin(a) * radius * .985;
      points.push(axis === 0 ? new THREE.Vector3(0, x, y)
        : axis === 1 ? new THREE.Vector3(x, 0, y) : new THREE.Vector3(x, y, 0));
    }
    const seam = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), seamMaterial);
    seam.name = 'basketball-seam';
    group.add(seam);
  }
  // Two extra curved panel seams give the ball the classic eight-panel look.
  const offset = radius * .6;
  const loopRadius = Math.sqrt(radius * radius - offset * offset) * .985;
  for (const sign of [-1, 1]) {
    const points: THREE.Vector3[] = [];
    const tilt = sign * .55;
    for (let i = 0; i < 48; i++) {
      const a = i / 48 * Math.PI * 2;
      const x = loopRadius * Math.cos(a);
      const y = loopRadius * Math.sin(a);
      const z = sign * offset;
      points.push(new THREE.Vector3(x, y * Math.cos(tilt) - z * Math.sin(tilt), y * Math.sin(tilt) + z * Math.cos(tilt)));
    }
    const seam = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), seamMaterial);
    seam.name = 'basketball-curve-seam';
    group.add(seam);
  }
  return group;
}

// A light cord net that hangs from the west-court rim so every make can ripple.
function createNet() {
  const net = new THREE.Group();
  net.name = 'basketball-net';
  const top = .36, bottom = .2, length = .72, strands = 12, steps = 4, twist = .32;
  const positions: number[] = [];
  const ringPoint = (angle: number, k: number) => {
    const r = top + (bottom - top) * Math.pow(k, .82) + Math.sin(k * Math.PI) * .012;
    const a = angle + k * twist;
    return [Math.cos(a) * r, -k * length, Math.sin(a) * r] as const;
  };
  for (let strand = 0; strand < strands; strand++) {
    const angle = strand / strands * Math.PI * 2;
    let previous: readonly [number, number, number] | null = null;
    for (let step = 0; step <= steps; step++) {
      const point = ringPoint(angle, step / steps);
      if (previous) positions.push(...previous, ...point);
      previous = point;
    }
  }
  for (const k of [.34, .68, 1]) {
    for (let strand = 0; strand < strands; strand++) {
      positions.push(
        ...ringPoint(strand / strands * Math.PI * 2, k),
        ...ringPoint((strand + 1) / strands * Math.PI * 2, k),
      );
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: '#f6f3e4', transparent: true, opacity: .82 }));
  lines.name = 'basketball-net-lines';
  net.add(lines);
  return net;
}

type FallSegment = { start: number; duration: number; x: number; y: number; z: number; vx: number; vy: number; vz: number };
type Shot = {
  elapsed: number; power: number; zone: BasketballZone; scored: boolean; perfect: boolean;
  target: THREE.Vector3; arc: number; resolved: boolean;
  netEnd: number; settleStart: number; returnStart: number; end: number;
  fall: [FallSegment, FallSegment];
  settle: THREE.Vector3;
};

export function createBasketball(reducedMotion: boolean) {
  const group = new THREE.Group();
  group.name = 'campus-basketball-game';
  const ball = createBall();
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(.48, 24),
    new THREE.MeshBasicMaterial({ color: '#162319', transparent: true, opacity: .35, depthWrite: false }),
  );
  shadow.name = 'basketball-shadow';
  shadow.rotation.x = -Math.PI / 2;
  shadow.raycast = () => {};

  // 投篮点提示圈：站在圈里才能出手，靠近时会轻轻呼吸发亮。
  const spotRing = new THREE.Mesh(
    new THREE.RingGeometry(.5, .62, 44).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#ffbf47', transparent: true, opacity: .4, depthWrite: false, side: THREE.DoubleSide }),
  );
  spotRing.name = 'basketball-spot-ring';
  spotRing.position.set(basketballShotPosition[0], basketballShotPosition[1] + .035, basketballShotPosition[2]);
  spotRing.raycast = () => {};

  // 篮网挂在西侧全场篮筐上，进球时跟着晃动。
  const net = createNet();
  net.position.set(...basketballHoopPosition);
  group.add(ball, shadow, spotRing, net);

  // 出手前的虚线抛物线，实时反映当前力度会把球送到哪里。
  const guideMaterial = new THREE.MeshBasicMaterial({ color: '#8ee3b0', transparent: true, opacity: .9, depthWrite: false });
  const guide = new THREE.InstancedMesh(new THREE.SphereGeometry(.055, 8, 6), guideMaterial, guideDots);
  guide.name = 'basketball-guide';
  guide.frustumCulled = false;
  guide.visible = false;
  guide.raycast = () => {};

  // 空心入网的金色光环和碎星。
  const swishRing = new THREE.Mesh(
    new THREE.TorusGeometry(.42, .028, 8, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#ffd35a', transparent: true, opacity: 0, depthWrite: false }),
  );
  swishRing.name = 'basketball-swish-ring';
  swishRing.position.set(basketballHoopPosition[0], basketballHoopPosition[1] - .04, basketballHoopPosition[2]);
  swishRing.visible = false;
  swishRing.raycast = () => {};
  const sparks = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(.055),
    new THREE.MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: 0, depthWrite: false }),
    sparkCount,
  );
  sparks.name = 'basketball-swish-sparks';
  sparks.frustumCulled = false;
  sparks.visible = false;
  sparks.raycast = () => {};
  group.add(guide, swishRing, sparks);

  // Keep the ball just ahead of the standing avatar so it remains visible in follow view.
  const start = new THREE.Vector3(basketballShotPosition[0], 1.45, basketballShotPosition[2] + .95);
  const shotMarker = new THREE.Vector3(basketballShotPosition[0], 0, basketballShotPosition[2]);
  const hoop = new THREE.Vector3(...basketballHoopPosition);
  const underNet = new THREE.Vector3(basketballHoopPosition[0], basketballHoopPosition[1] - .6, basketballHoopPosition[2] + .04);
  const position = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const dummy = new THREE.Object3D();
  const sparkOffsets = Array.from({ length: sparkCount }, (_, i) => {
    const angle = i / sparkCount * Math.PI * 2 + (i % 2) * .3;
    return { vx: Math.cos(angle) * (.75 + (i % 3) * .3), vy: 1.4 + (i % 4) * .42, vz: Math.sin(angle) * (.75 + (i % 3) * .3) };
  });

  let near = false;
  let shots = 0;
  let baskets = 0;
  let streak = 0;
  let bestStreak = 0;
  let perfect = 0;
  let power = reducedMotion ? sweetCenter : 0;
  let phase = 0;
  let message = '';
  let shot: Shot | null = null;
  let netSway = 0;
  let clock = 0;
  let spinTime = 0;
  const swish = { active: false, age: 0, perfect: false };
  let disposed = false;

  function place(target: THREE.Vector3) {
    ball.position.copy(target);
    shadow.position.set(target.x, .205, target.z);
    const scale = THREE.MathUtils.clamp(1 - Math.max(0, target.y - .45) * .085, .38, 1);
    shadow.scale.setScalar(scale);
    (shadow.material as THREE.MeshBasicMaterial).opacity = .35 * scale;
  }

  function ready() {
    shot = null;
    phase = 0;
    power = reducedMotion ? sweetCenter : 0;
    spinTime = 0;
    place(start);
    ball.rotation.set(0, 0, 0);
    netSway = 0;
    net.scale.set(1, 1, 1);
    swish.active = false;
    swishRing.visible = sparks.visible = false;
    (swishRing.material as THREE.MeshBasicMaterial).opacity = 0;
    (sparks.material as THREE.MeshBasicMaterial).opacity = 0;
  }
  ready();

  // 把整条出手轨迹（飞行 → 穿网 → 落地 → 弹起 → 归位）在出手瞬间算好，
  // 之后每一帧只按经过的时间取位置，帧率不同也不会影响手感。
  function planShot(shotPower: number, zone: BasketballZone, scored: boolean, isPerfect: boolean, target: THREE.Vector3, arc: number): Shot {
    const netEnd = flightTime + (scored ? netTime : 0);
    const origin = scored ? underNet : target;
    let vx: number, vy: number, vz: number;
    if (scored) {
      vx = 0; vy = -2.2; vz = .35;
    } else {
      const miss = shotPower - sweetCenter;
      if (zone === 'short') {
        vx = (target.x - hoop.x) * 2.4; vy = 1; vz = -Math.abs(target.z - start.z) / flightTime * .34;
      } else {
        vx = (target.x - hoop.x) * 1.5 + miss * 1.4; vy = .9; vz = -Math.abs(target.z - start.z) / flightTime * .32;
      }
    }
    const fallTime = (vy + Math.sqrt(vy * vy + 2 * gravity * (origin.y - floorY))) / gravity;
    const hitX = origin.x + vx * fallTime, hitZ = origin.z + vz * fallTime;
    const bounceVy = -(vy - gravity * fallTime) * restitution, bounceVx = vx * .62, bounceVz = vz * .62;
    const bounceTime = 2 * bounceVy / gravity;
    const fall: [FallSegment, FallSegment] = [
      { start: netEnd, duration: fallTime, x: origin.x, y: origin.y, z: origin.z, vx, vy, vz },
      { start: netEnd + fallTime, duration: bounceTime, x: hitX, y: floorY, z: hitZ, vx: bounceVx, vy: bounceVy, vz: bounceVz },
    ];
    const settleStart = netEnd + fallTime + bounceTime;
    const settle = new THREE.Vector3(hitX + bounceVx * bounceTime, floorY, hitZ + bounceVz * bounceTime);
    const returnStart = settleStart + settleTime;
    return { elapsed: 0, power: shotPower, zone, scored, perfect: isPerfect, target, arc, resolved: false, netEnd, fall, settleStart, returnStart, end: returnStart + returnTime, settle };
  }

  function ballAt(current: Shot, t: number, out: THREE.Vector3) {
    if (t <= flightTime) {
      const fraction = THREE.MathUtils.clamp(t / flightTime, 0, 1);
      out.copy(start).lerp(current.target, fraction);
      out.y += Math.sin(fraction * Math.PI) * current.arc;
      return;
    }
    if (t <= current.netEnd) {
      const fraction = THREE.MathUtils.smoothstep((t - flightTime) / netTime, 0, 1);
      out.copy(current.target).lerp(underNet, fraction);
      return;
    }
    if (t <= current.settleStart) {
      const [first, second] = current.fall;
      const segment = t <= first.duration + first.start ? first : second;
      const local = t - segment.start;
      out.set(segment.x + segment.vx * local, Math.max(floorY, segment.y + segment.vy * local - .5 * gravity * local * local), segment.z + segment.vz * local);
      return;
    }
    if (t <= current.returnStart) { out.copy(current.settle); return; }
    const fraction = THREE.MathUtils.smoothstep((t - current.returnStart) / returnTime, 0, 1);
    out.copy(current.settle).lerp(start, fraction);
    out.y += Math.sin(fraction * Math.PI) * .32;
  }

  function triggerSwish(isPerfect: boolean) {
    swish.active = true; swish.age = 0; swish.perfect = isPerfect;
    swishRing.visible = sparks.visible = true;
    (swishRing.material as THREE.MeshBasicMaterial).color.set(isPerfect ? '#ffe27a' : '#ffc266');
    (swishRing.material as THREE.MeshBasicMaterial).opacity = .9;
    (sparks.material as THREE.MeshBasicMaterial).opacity = .95;
  }

  function resolveShot(current: Shot) {
    current.resolved = true;
    if (current.scored) {
      baskets++;
      streak++;
      bestStreak = Math.max(bestStreak, streak);
      if (current.perfect) perfect++;
      message = current.perfect
        ? (streak >= 3 ? `完美！连中 ${streak} 球！` : '完美出手！空心入网！')
        : streak === 3 ? '连中三球！漂亮！' : streak > 3 ? `连中 ${streak} 球！手感火热！` : '进了！漂亮！';
      netSway = netSwayDuration;
      if (!reducedMotion) triggerSwish(current.perfect);
    } else {
      streak = 0;
      message = current.zone === 'short' ? '球短了，再加一点力度' : '稍微过了，再收一点力度';
    }
  }

  function updateSwish(dt: number) {
    swish.age += dt;
    const fraction = swish.age / swishDuration;
    if (fraction >= 1) {
      swish.active = false;
      swishRing.visible = sparks.visible = false;
      return;
    }
    const eased = 1 - (1 - fraction) * (1 - fraction);
    swishRing.scale.setScalar((swish.perfect ? 1.1 : .85) + eased * (swish.perfect ? 2.8 : 2));
    (swishRing.material as THREE.MeshBasicMaterial).opacity = (1 - fraction) * .9;
    (sparks.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - fraction * 1.15);
    for (let i = 0; i < sparkCount; i++) {
      const spark = sparkOffsets[i];
      const born = Math.min(swish.age, .26 + (i % 3) * .04);
      dummy.position.set(hoop.x + spark.vx * born, hoop.y - .05 + spark.vy * born - 5.2 * born * born, hoop.z + spark.vz * born);
      dummy.scale.setScalar(Math.max(.05, 1 - born * 2.4));
      dummy.rotation.set(born * 8, born * 6 + i, 0);
      dummy.updateMatrix();
      sparks.setMatrixAt(i, dummy.matrix);
    }
    sparks.instanceMatrix.needsUpdate = true;
  }

  function updateGuide() {
    const shown = near && !shot;
    guide.visible = shown;
    if (!shown) return;
    const guidePower = reducedMotion ? sweetCenter : power;
    aimAt(guidePower, aim);
    const arc = 2.25 + guidePower * .42;
    for (let i = 0; i < guideDots; i++) {
      const fraction = .1 + i / (guideDots - 1) * .82;
      dummy.position.set(
        start.x + (aim.x - start.x) * fraction,
        start.y + (aim.y - start.y) * fraction + Math.sin(fraction * Math.PI) * arc,
        start.z + (aim.z - start.z) * fraction,
      );
      dummy.scale.setScalar(.55 + Math.sin(fraction * Math.PI) * .62);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      guide.setMatrixAt(i, dummy.matrix);
    }
    guide.instanceMatrix.needsUpdate = true;
    const zone = zoneFor(guidePower);
    guideMaterial.color.set(zone === 'perfect' ? '#ffd447' : zone === 'good' ? '#8ee3b0' : '#f2a86b');
  }

  function updateSpot() {
    const pulse = .5 + .5 * Math.sin(clock * 3.4);
    spotRing.scale.setScalar(near ? 1 + pulse * .06 : 1);
    (spotRing.material as THREE.MeshBasicMaterial).opacity = near ? .62 + pulse * .28 : .34;
  }

  function shoot() {
    if (disposed || !near || shot) return false;
    shots++;
    const shotPower = reducedMotion ? sweetCenter : power;
    const zone = zoneFor(shotPower);
    const scored = shotPower >= scoredPower[0] && shotPower <= scoredPower[1];
    const target = aimAt(shotPower, new THREE.Vector3());
    shot = planShot(shotPower, zone, scored, zone === 'perfect', target, 2.25 + shotPower * .42);
    guide.visible = false;
    message = '出手了！';
    return true;
  }

  function update(dt: number, player: THREE.Vector3 | null) {
    if (disposed) return;
    if (player) shotMarker.y = player.y;
    near = !!player && player.distanceToSquared(shotMarker) < 8.5 ** 2;
    if (Number.isFinite(dt) && dt > 0) {
      clock += dt;
      if (shot) {
        shot.elapsed += dt;
        spinTime += dt * (shot.elapsed <= flightTime ? 1 : .45);
        if (!shot.resolved && shot.elapsed >= flightTime - 1e-6) resolveShot(shot);
        if (shot.elapsed >= shot.end - 1e-6) {
          ready();
        } else {
          ballAt(shot, shot.elapsed, position);
          place(position);
          if (!reducedMotion) ball.rotation.set(spinTime * 5.1, spinTime * 3.8, spinTime * 2.6);
        }
      } else if (!reducedMotion && near) {
        phase = (phase + dt / 1.45) % 2;
        power = 1 - Math.abs(1 - phase);
      }
      if (netSway > 0) {
        netSway = Math.max(0, netSway - dt);
        if (!reducedMotion) {
          const age = netSwayDuration - netSway;
          const wave = Math.exp(-age * 5.2) * Math.sin(age * 27);
          net.scale.set(1 + wave * .24, 1 - Math.abs(wave) * .14, 1 + wave * .24);
        }
      } else if (!reducedMotion) {
        net.scale.set(1, 1, 1);
      }
      if (swish.active) updateSwish(dt);
    }
    updateSpot();
    updateGuide();
  }

  return {
    group,
    update,
    shoot,
    get state(): BasketballState {
      return { near, shots, baskets, power, message, shooting: !!shot, streak, bestStreak, perfect, zone: zoneFor(power) };
    },
    reset() {
      if (disposed) return;
      near = false;
      shots = baskets = streak = bestStreak = perfect = 0;
      message = '';
      ready();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      const geometries = new Set<THREE.BufferGeometry>();
      const materialsToDispose = new Set<THREE.Material>();
      group.traverse(object => {
        if (!(object instanceof THREE.Mesh || object instanceof THREE.Line)) return;
        geometries.add(object.geometry);
        const ownedMaterials = Array.isArray(object.material) ? object.material : [object.material];
        ownedMaterials.forEach(material => materialsToDispose.add(material));
      });
      geometries.forEach(geometry => geometry.dispose());
      materialsToDispose.forEach(material => material.dispose());
      group.clear();
    },
  };
}
