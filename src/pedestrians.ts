import * as THREE from 'three';
import type { Point3 } from './types';
import { createMascot, castMascotIds } from './mascot';
import { removeTrafficAgent, trafficAvoidanceSpeed, upsertTrafficAgent } from './traffic-awareness';
import { campusCollisionWorld } from './campus-colliders';
import { resolveAgainstCircles, trafficAgentCircles } from './actor-collision';

export interface WalkingRoute { id: string; kind: string; width: number; points: Point3[] }
export type PedestrianWeapon = 'rocket' | 'gatling';

function routeLength(points: Point3[]) {
  return points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i][0], p[1] - points[i][1], p[2] - points[i][2]), 0);
}

export function sampleWalkingRoute(points: Point3[], distance: number) {
  const length = routeLength(points);
  if (length < .001) return { position: [...(points[0] ?? [0, 0, 0])] as Point3, heading: 0 };
  const cycle = THREE.MathUtils.euclideanModulo(distance, length * 2);
  const returning = cycle > length;
  let remaining = returning ? length * 2 - cycle : cycle;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const span = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (span < .001) continue;
    if (remaining <= span || i === points.length - 1) {
      const t = Math.min(1, remaining / span), direction = returning ? -1 : 1;
      return { position: a.map((v, axis) => THREE.MathUtils.lerp(v, b[axis], t)) as Point3,
        heading: Math.atan2((b[0] - a[0]) * direction, (b[2] - a[2]) * direction) };
    }
    remaining -= span;
  }
  return { position: [...points[0]] as Point3, heading: 0 };
}

/** The open mascot cast cycles through the people walking the campus routes. */
export function createPedestrians(routes: WalkingRoute[], mobile: boolean, reducedMotion: boolean) {
  const group = new THREE.Group();
  group.name = 'campus-pedestrians';
  const usable = routes.filter(route => route.kind === 'campus' && route.width >= 5 && routeLength(route.points) > 35);
  const count = usable.length ? (mobile ? 9 : 12) : 0;
  const walkers = Array.from({ length: count }, (_, i) => {
    const route = usable[(i * 7) % usable.length];
    const id = castMascotIds[i % castMascotIds.length];
    const mascot = createMascot(id, `walker-mascot-${i}-${id}`);
    mascot.group.scale.setScalar(1.12);
    mascot.group.position.y = .18;
    const walker = new THREE.Group();
    walker.name = `walker-${i}-${id}`;
    walker.add(mascot.group);
    group.add(walker);
    const start = routeLength(route.points) * ((i * .61803398875) % 1) * 2;
    return {
      mascot, group: walker, route, start, distance: start,
      speed: 1.25 + (i % 5) * .12, currentSpeed: 1.25 + (i % 5) * .12,
      heading: 0, lane: (i % 2 ? 1 : -1) * Math.min(1.1, route.width * .16),
      downTime: 0,
      knockback: new THREE.Vector3(),
      offset: new THREE.Vector3(),
      baseY: 0,
    };
  });
  let disposed = false;
  let lastElapsed: number | null = null;
  const hitRay = new THREE.Raycaster();
  const collision = campusCollisionWorld();
  function publish(walker: (typeof walkers)[number]) {
    upsertTrafficAgent({
      id: `pedestrian-${walker.group.uuid}`,
      kind: 'pedestrian',
      x: walker.group.position.x,
      z: walker.group.position.z,
      heading: walker.heading,
      speed: walker.currentSpeed,
      length: .72,
      width: .68,
    });
  }
  function update(elapsed: number) {
    if (disposed || (reducedMotion && elapsed !== 0 && walkers.every(walker => walker.downTime <= 0))) return;
    const frameDt = lastElapsed === null ? 0 : elapsed - lastElapsed;
    lastElapsed = elapsed;
    const simDt = Math.min(.2, Math.max(0, frameDt));
    // Large/backward time jumps come from tests or a reset; preserve the old
    // deterministic absolute-time sampling instead of integrating a huge step.
    const seek = frameDt <= 0 || frameDt > .2;
    const circles = trafficAgentCircles();
    walkers.forEach((walker) => {
      const downAtStart = walker.downTime > 0;
      if (seek) {
        if (!downAtStart) {
          walker.distance = walker.start + elapsed * walker.speed;
          walker.currentSpeed = reducedMotion ? 0 : walker.speed;
        }
      } else if (!reducedMotion) {
        const yieldLimit = trafficAvoidanceSpeed({
          id: `pedestrian-${walker.group.uuid}`,
          kind: 'pedestrian',
          x: walker.group.position.x,
          z: walker.group.position.z,
          heading: walker.heading,
          speed: walker.currentSpeed,
          length: .72,
          width: .68,
        }, {
          bumper: .32,
          timeHeadway: .72,
          brake: 2.1,
          sideMargin: .16,
          perception: 7.5,
        });
        if (downAtStart) {
          walker.currentSpeed = 0;
        } else {
          const target = yieldLimit === null ? walker.speed : Math.min(walker.speed, yieldLimit);
          const response = target < walker.currentSpeed ? 5.2 : 2.2;
          walker.currentSpeed = THREE.MathUtils.damp(walker.currentSpeed, target, response, frameDt);
          if (walker.currentSpeed < .03 && target === 0) walker.currentSpeed = 0;
          walker.distance += walker.currentSpeed * frameDt;
        }
      }
      const walk = sampleWalkingRoute(walker.route.points, walker.distance);
      walker.heading = walk.heading;
      walker.baseY = walk.position[1];
      if (downAtStart) {
        walker.downTime = Math.max(0, walker.downTime - simDt);
        if (!reducedMotion && simDt > 0) {
          walker.offset.addScaledVector(walker.knockback, simDt);
          walker.knockback.multiplyScalar(Math.exp(-3.8 * simDt));
        }
      } else {
        walker.offset.multiplyScalar(Math.exp(-1.8 * simDt));
        walker.knockback.set(0, 0, 0);
      }
      const baseX = walk.position[0] + Math.cos(walk.heading) * walker.lane;
      const baseZ = walk.position[2] - Math.sin(walk.heading) * walker.lane;
      const fall = walker.downTime > 0 ? (walker.downTime > .55 ? 1 : THREE.MathUtils.clamp(walker.downTime / .55, 0, 1)) : 0;
      // Keep every walker out of building shells, props and other road users.
      const solid = collision.resolveCircle(baseX + walker.offset.x, baseZ + walker.offset.z, .36, undefined, 2);
      const settled = resolveAgainstCircles(solid.x, solid.z, .36, circles, `pedestrian-${walker.group.uuid}`);
      walker.group.position.set(settled.x, walker.baseY + fall * .2, settled.z);
      walker.group.rotation.set(fall * Math.PI * .5, walk.heading, 0);
      walker.mascot.animate(elapsed * .36, !reducedMotion && !downAtStart && walker.currentSpeed > .08);
      publish(walker);
    });
  }

  /** A direct weapon ray knocks the first standing road pedestrian down. */
  function hitByWeapon(origin: THREE.Vector3, direction: THREE.Vector3, weapon: PedestrianWeapon, maxDistance = 220) {
    if (disposed || walkers.length === 0) return null;
    const standing = walkers.filter(walker => walker.downTime <= 0 && walker.group.visible).map(walker => walker.group);
    if (!standing.length) return null;
    hitRay.set(origin, direction.clone().normalize());
    hitRay.near = 0;
    hitRay.far = maxDistance;
    const collision = hitRay.intersectObjects(standing, true)[0];
    if (!collision) return null;
    const walker = walkers.find(candidate => candidate.group === collision.object || candidate.group.getObjectById(collision.object.id));
    if (!walker) return null;
    walker.downTime = weapon === 'rocket' ? 3.9 : 2.65;
    const horizontal = direction.clone();
    horizontal.y = 0;
    if (horizontal.lengthSq() < 1e-5) horizontal.set(Math.sin(walker.heading), 0, Math.cos(walker.heading));
    walker.knockback.copy(horizontal.normalize()).multiplyScalar(weapon === 'rocket' ? 5.4 : 2.8);
    walker.currentSpeed = 0;
    return collision.distance;
  }
  update(0);
  return {
    group, count, update, hitByWeapon,
    dispose() {
      if (disposed) return;
      disposed = true;
      walkers.forEach(walker => {
        removeTrafficAgent(`pedestrian-${walker.group.uuid}`);
        walker.mascot.dispose();
      });
      group.clear();
    },
  };
}
