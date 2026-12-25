/**
 * Lightweight shared traffic awareness for campus NPCs.
 *
 * Agents stay on their authored splines; this module only answers "what speed
 * should I ease to?" when a pedestrian, cyclist or vehicle is immediately ahead.
 * It deliberately does not steer around obstacles, which keeps buses and cars
 * on their lanes and avoids the unstable swerving common in simple AI traffic.
 */
export type TrafficAgentKind =
  | 'pedestrian'
  | 'player'
  | 'bicycle'
  | 'scooter'
  | 'car'
  | 'shuttle';

export interface TrafficAgent {
  id: string;
  kind: TrafficAgentKind;
  x: number;
  z: number;
  heading: number;
  speed: number;
  /** Full body length along the heading; falls back to radius. */
  length?: number;
  /** Full body width across the heading; falls back to radius. */
  width?: number;
  radius?: number;
}

export interface AvoidanceOptions {
  length?: number;
  width?: number;
  radius?: number;
  /** Extra bumper gap beyond the two body bounds. */
  bumper?: number;
  /** Desired moving time gap in seconds. */
  timeHeadway?: number;
  /** Comfortable maximum braking deceleration in units/s². */
  brake?: number;
  /** Extra lateral clearance before an object counts as being in the lane. */
  sideMargin?: number;
  /** Maximum forward search distance. */
  perception?: number;
}

const agents = new Map<string, TrafficAgent>();

export function upsertTrafficAgent(agent: TrafficAgent) {
  agents.set(agent.id, { ...agent });
}

export function removeTrafficAgent(id: string) {
  agents.delete(id);
}

export function getTrafficAgents(): TrafficAgent[] {
  return [...agents.values()];
}

/** Tests and scene resets can discard agents whose owners were disposed. */
export function resetTrafficAwareness() {
  agents.clear();
}

function halfLength(agent: TrafficAgent, fallback: number) {
  return agent.length != null ? agent.length / 2 : agent.radius ?? fallback;
}

function halfWidth(agent: TrafficAgent, fallback: number) {
  return agent.width != null ? agent.width / 2 : agent.radius ?? fallback;
}

/**
 * Return a speed limit imposed by nearby road users, or null when the route ahead
 * is clear. The limit is the largest speed from which the agent can stop before
 * the obstacle's rear edge plus a small safety bumper.
 */
export function avoidanceSpeed(
  self: TrafficAgent,
  obstacles: Iterable<TrafficAgent>,
  options: AvoidanceOptions = {},
): number | null {
  const selfLength = options.length ?? self.length ?? 2;
  const selfWidth = options.width ?? self.width ?? 1;
  const selfFront = selfLength / 2;
  const selfSide = selfWidth / 2;
  const bumper = options.bumper ?? 1.4;
  const timeHeadway = options.timeHeadway ?? 1.15;
  const brake = options.brake ?? 2.8;
  const sideMargin = options.sideMargin ?? .32;
  const perception = options.perception
    ?? Math.max(10, 7 + self.speed * self.speed / (2 * brake) + self.speed * timeHeadway);

  const fx = Math.sin(self.heading);
  const fz = Math.cos(self.heading);
  const rx = fz;
  const rz = -fx;

  let limit: number | null = null;

  for (const other of obstacles) {
    if (other.id === self.id) continue;

    const dx = other.x - self.x;
    const dz = other.z - self.z;
    const longitudinal = dx * fx + dz * fz;
    const lateral = Math.abs(dx * rx + dz * rz);

    const otherFront = halfLength(other, .8);
    const otherSide = halfWidth(other, .5);

    // Objects beside the middle/rear of the body are at a door or adjacent lane,
    // not in front of the vehicle. This prevents a stopped boarding passenger
    // from making the bus brake while it is already at the stop.
    if (longitudinal < selfFront - .75) continue;

    const gap = longitudinal - selfFront - otherFront;
    if (gap > perception) continue;

    const lateralClearance = lateral - selfSide - otherSide;
    if (lateralClearance > sideMargin) continue;

    const aligned = fx * Math.sin(other.heading) + fz * Math.cos(other.heading) > .55;
    // A crossing pedestrian or transverse vehicle is treated as a stationary
    // obstacle even if it is moving along its own perpendicular path.
    const leadSpeed = aligned ? Math.max(0, other.speed) : 0;
    const vulnerable = other.kind === 'pedestrian' || other.kind === 'player';
    const safeBumper = bumper + (vulnerable ? 1.15 : 0);
    const desiredGap = safeBumper + Math.max(self.speed, 0) * timeHeadway;

    let candidate: number;
    if (gap < desiredGap) {
      const stoppingRoom = Math.max(0, gap - safeBumper);
      candidate = Math.sqrt(leadSpeed * leadSpeed + 2 * brake * stoppingRoom);
      // At an overlap, match a moving lead rather than commanding a large speed
      // from the square-root term; stationary/crossing targets still command 0.
      if (gap < safeBumper) candidate = Math.min(candidate, leadSpeed);
    } else {
      candidate = Math.max(self.speed, leadSpeed);
    }

    candidate = Math.max(0, candidate);
    if (limit === null || candidate < limit) limit = candidate;
  }

  return limit;
}

/** Convenience wrapper over the process-wide live agent registry. */
export function trafficAvoidanceSpeed(self: TrafficAgent, options: AvoidanceOptions = {}) {
  return avoidanceSpeed(self, agents.values(), options);
}
