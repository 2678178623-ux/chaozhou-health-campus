import type { CollisionWorld, DynamicCircle } from './collision';
import { getTrafficAgents, type TrafficAgent } from './traffic-awareness';

/**
 * Shared helpers that keep campus NPCs and vehicles from clipping through
 * buildings or through one another. Static solids come from the campus
 * collision world; moving actors are approximated by a few circles along
 * their body so long vehicles (cars, the shuttle) are covered end to end.
 */

function pushAgentCircles(agent: TrafficAgent, out: DynamicCircle[]) {
  const heading = agent.heading ?? 0;
  const fx = Math.sin(heading), fz = Math.cos(heading);
  const owner = agent.id;
  if (agent.kind === 'shuttle') {
    const length = agent.length ?? 11.8, width = agent.width ?? 2.55;
    const r = width / 2 + .12;
    const reach = Math.max(0, length / 2 - r);
    for (const offset of [-reach, 0, reach]) {
      out.push({ id: `${owner}#${offset.toFixed(2)}`, owner, x: agent.x + fx * offset, z: agent.z + fz * offset, radius: r });
    }
    return;
  }
  if (agent.kind === 'car') {
    const length = agent.length ?? 4.3, width = agent.width ?? 1.85;
    const r = width / 2 + .08;
    const reach = Math.max(0, length / 2 - r);
    for (const offset of [-reach, reach]) {
      out.push({ id: `${owner}#${offset.toFixed(2)}`, owner, x: agent.x + fx * offset, z: agent.z + fz * offset, radius: r });
    }
    return;
  }
  const width = agent.width ?? agent.radius ?? 1.3;
  const r = Math.min(.55, Math.max(.36, width / 2 + .07));
  out.push({ id: owner, owner, x: agent.x, z: agent.z, radius: r });
}

/**
 * Stationary / queuing actors that should still be solid to the player and
 * other walkers, but must not make spline-driven NPCs brake and jam forever
 * behind a queue. These circles join `trafficAgentCircles()` (push-out) yet are
 * deliberately absent from the traffic-avoidance registry.
 */
const solidCircles = new Map<string, DynamicCircle>();

export function upsertSolidCircle(circle: DynamicCircle) { solidCircles.set(circle.id, circle); }
export function removeSolidCircle(id: string) { solidCircles.delete(id); }
export function clearSolidCircles() { solidCircles.clear(); }

/** Collision circles for every live road user (optionally leaving one owner out). */
export function trafficAgentCircles(excludeOwner?: string): DynamicCircle[] {
  const out: DynamicCircle[] = [];
  for (const agent of getTrafficAgents()) {
    if (agent.id === excludeOwner) continue;
    pushAgentCircles(agent, out);
  }
  for (const circle of solidCircles.values()) {
    if (circle.owner === excludeOwner || circle.id === excludeOwner) continue;
    out.push(circle);
  }
  return out;
}

/** Push a circle out of a list of dynamic actor circles. */
export function resolveAgainstCircles(
  x: number, z: number, radius: number, circles: Iterable<DynamicCircle>, excludeOwner?: string,
): { x: number; z: number; moved: boolean } {
  let px = x, pz = z, moved = false;
  for (let pass = 0; pass < 2; pass++) {
    let hit = false;
    for (const c of circles) {
      if (excludeOwner !== undefined && c.owner === excludeOwner) continue;
      const dx = px - c.x, dz = pz - c.z;
      const min = radius + c.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2);
      if (d < 1e-4) { px += min * .5; hit = moved = true; continue; }
      const push = min - d + 1e-3;
      px += dx / d * push; pz += dz / d * push;
      hit = moved = true;
    }
    if (!hit) break;
  }
  return { x: px, z: pz, moved };
}

/**
 * Settle a character circle: first out of static walls, then out of nearby
 * actors, then out of walls once more in case an actor push grazed a facade.
 */
export function settleActor(
  world: CollisionWorld, x: number, z: number, radius: number,
  circles?: Iterable<DynamicCircle>, selfId?: string,
): { x: number; z: number; hit: boolean } {
  const solid = world.resolveCircle(x, z, radius, undefined, 3);
  let px = solid.x, pz = solid.z, hit = solid.hit;
  if (circles) {
    const dyn = resolveAgainstCircles(px, pz, radius, circles, selfId);
    if (dyn.moved) {
      const again = world.resolveCircle(dyn.x, dyn.z, radius, undefined, 2);
      px = again.x; pz = again.z; hit = true;
    }
  }
  return { x: px, z: pz, hit };
}

/** Static-only convenience for a body circle. */
export function settleStatic(world: CollisionWorld, x: number, z: number, radius: number) {
  return world.resolveCircle(x, z, radius, undefined, 3);
}
