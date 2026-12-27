/**
 * Deterministic 2D collision world for campus characters, NPCs and vehicles.
 *
 * The campus is authored on a flat X/Z playfield (height comes from the ground
 * sampler), so every solid is an oriented rectangle on that plane. Circles are
 * resolved against the nearest point of each rectangle, with several relaxation
 * passes plus sub-stepped sweeps so a fast walker, car or shuttle can never
 * tunnel through a thin wall in a single frame.
 */

export type ColliderKind = 'building' | 'gate' | 'structure' | 'prop' | 'water';

export interface Collider {
  id: string;
  kind: ColliderKind;
  /** Centre in world X/Z. */
  x: number;
  z: number;
  /** Half extents along the local X/Z axes before rotation. */
  halfW: number;
  halfD: number;
  /** Rotation around Y in radians (same convention as THREE.Object3D.rotation.y). */
  rotation: number;
  /** Lower/upper Y bounds, used when we only want to block a walker or a vehicle. */
  minY: number;
  maxY: number;
  /** Optional grouping label (building id / module) for debugging and tests. */
  group?: string;
  /** Ignore height when checking ground actors (all currently do). */
  always?: boolean;
}

export interface CollisionHit {
  collider: Collider;
  /** Penetration depth (positive) or contact distance when probing. */
  depth: number;
  /** World-space unit normal pointing from the solid towards the circle centre. */
  nx: number;
  nz: number;
}

export interface MoveResult {
  x: number;
  z: number;
  hit: boolean;
  hits: CollisionHit[];
}

export interface CollisionObstacles {
  /** Optional extra circles (characters / vehicles) tested alongside static solids. */
  circles?: Iterable<DynamicCircle>;
}

export interface DynamicCircle {
  id: string;
  x: number;
  z: number;
  radius: number;
  /** Traffic agent that owns this circle (a long vehicle contributes several). */
  owner?: string;
}

interface Entry {
  collider: Collider;
  cos: number;
  sin: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function clamp(v: number, lo: number, hi: number) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Local-to-world rotation used by Three.js for rotation.y. */
function worldToLocal(dx: number, dz: number, cos: number, sin: number) {
  return { x: dx * cos - dz * sin, z: dx * sin + dz * cos };
}

function localToWorld(dx: number, dz: number, cos: number, sin: number) {
  return { x: dx * cos + dz * sin, z: -dx * sin + dz * cos };
}

/** Signed distance from a point to an oriented rectangle (negative inside). */
export function signedDistanceToCollider(x: number, z: number, collider: Collider) {
  const cos = Math.cos(collider.rotation), sin = Math.sin(collider.rotation);
  const p = worldToLocal(x - collider.x, z - collider.z, cos, sin);
  const qx = Math.abs(p.x) - collider.halfW, qz = Math.abs(p.z) - collider.halfD;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qz, 0));
  return outside + Math.min(Math.max(qx, qz), 0);
}

export function pointInCollider(x: number, z: number, collider: Collider, margin = 0) {
  return signedDistanceToCollider(x, z, collider) <= margin;
}

export class CollisionWorld {
  private entries: Entry[] = [];
  private byId = new Map<string, Collider>();

  get size() { return this.entries.length; }
  get colliders(): readonly Collider[] { return this.entries.map(entry => entry.collider); }

  add(collider: Omit<Collider, 'minY' | 'maxY'> & { minY?: number; maxY?: number }): Collider {
    const existing = this.byId.get(collider.id);
    if (existing) return existing;
    const full: Collider = {
      ...collider,
      halfW: Math.max(0, collider.halfW),
      halfD: Math.max(0, collider.halfD),
      minY: collider.minY ?? -5,
      maxY: collider.maxY ?? 80,
    };
    const cos = Math.cos(full.rotation), sin = Math.sin(full.rotation);
    const ex = Math.abs(full.halfW * cos) + Math.abs(full.halfD * sin);
    const ez = Math.abs(full.halfW * sin) + Math.abs(full.halfD * cos);
    this.entries.push({ collider: full, cos, sin, minX: full.x - ex, maxX: full.x + ex, minZ: full.z - ez, maxZ: full.z + ez });
    this.byId.set(full.id, full);
    return full;
  }

  addRect(id: string, kind: ColliderKind, x: number, z: number, width: number, depth: number, rotation = 0, options: { group?: string; minY?: number; maxY?: number } = {}) {
    return this.add({ id, kind, x, z, halfW: width / 2, halfD: depth / 2, rotation, group: options.group ?? id, ...options });
  }

  get(id: string) { return this.byId.get(id); }

  /** Test one circle against static solids. Returns every overlapping collider. */
  overlaps(x: number, z: number, radius: number, filter?: (collider: Collider) => boolean): CollisionHit[] {
    const hits: CollisionHit[] = [];
    const r = Math.max(0, radius);
    for (const entry of this.entries) {
      const c = entry.collider;
      if (filter && !filter(c)) continue;
      if (x + r < entry.minX || x - r > entry.maxX || z + r < entry.minZ || z - r > entry.maxZ) continue;
      const p = worldToLocal(x - c.x, z - c.z, entry.cos, entry.sin);
      const cx = clamp(p.x, -c.halfW, c.halfW), cz = clamp(p.z, -c.halfD, c.halfD);
      const dx = p.x - cx, dz = p.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      let nlx: number, nlz: number, depth: number;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2);
        nlx = dx / d; nlz = dz / d; depth = r - d;
      } else {
        // Centre is inside (or exactly on an edge): leave through the nearest face.
        const px = c.halfW - Math.abs(p.x), pz = c.halfD - Math.abs(p.z);
        if (px <= pz) { nlx = p.x >= 0 ? 1 : -1; nlz = 0; depth = r + px; }
        else { nlx = 0; nlz = p.z >= 0 ? 1 : -1; depth = r + pz; }
      }
      const n = localToWorld(nlx, nlz, entry.cos, entry.sin);
      hits.push({ collider: c, depth, nx: n.x, nz: n.z });
    }
    return hits;
  }

  /** True when the circle overlaps any solid. */
  blocked(x: number, z: number, radius: number, filter?: (collider: Collider) => boolean) {
    return this.overlaps(x, z, radius, filter).length > 0;
  }

  /** Push a circle out of every solid it overlaps. Stable for normal game speeds. */
  resolveCircle(x: number, z: number, radius: number, filter?: (collider: Collider) => boolean, passes = 4): MoveResult {
    let px = x, pz = z;
    const collected = new Map<string, CollisionHit>();
    let any = false;
    for (let pass = 0; pass < passes; pass++) {
      const hits = this.overlaps(px, pz, radius, filter);
      if (!hits.length) break;
      any = true;
      for (const hit of hits) {
        px += hit.nx * (hit.depth + 1e-4);
        pz += hit.nz * (hit.depth + 1e-4);
        const previous = collected.get(hit.collider.id);
        if (!previous || previous.depth < hit.depth) collected.set(hit.collider.id, hit);
      }
    }
    return { x: px, z: pz, hit: any, hits: [...collected.values()] };
  }

  /** Move a circle by (dx,dz), sliding along walls and pushing out of any overlap. */
  moveCircle(x: number, z: number, dx: number, dz: number, radius: number, filter?: (collider: Collider) => boolean, obstacles?: CollisionObstacles): MoveResult {
    const distance = Math.hypot(dx, dz);
    if (distance < 1e-9) {
      const resolved = this.resolveCircle(x, z, radius, filter);
      const dynamic = this.resolveDynamic(resolved.x, resolved.z, radius, obstacles?.circles);
      return { x: resolved.x + dynamic.x, z: resolved.z + dynamic.z, hit: resolved.hit || dynamic.hit, hits: resolved.hits };
    }
    // Sub-step so even a supersonic frame cannot jump across a 2m wall.
    const maxStep = Math.max(.12, radius * .65);
    const steps = Math.min(64, Math.max(1, Math.ceil(distance / maxStep)));
    const sx = dx / steps, sz = dz / steps;
    let px = x, pz = z, any = false;
    const hits = new Map<string, CollisionHit>();
    for (let i = 0; i < steps; i++) {
      px += sx; pz += sz;
      if (obstacles?.circles) {
        const dynamic = this.resolveDynamic(px, pz, radius, obstacles.circles);
        if (dynamic.hit) { px += dynamic.x; pz += dynamic.z; any = true; }
      }
      const resolved = this.resolveCircle(px, pz, radius, filter);
      px = resolved.x; pz = resolved.z;
      if (resolved.hit) {
        any = true;
        for (const hit of resolved.hits) {
          const previous = hits.get(hit.collider.id);
          if (!previous || previous.depth < hit.depth) hits.set(hit.collider.id, hit);
        }
      }
    }
    return { x: px, z: pz, hit: any, hits: [...hits.values()] };
  }

  /** Push a circle out of dynamic character/vehicle circles. */
  private resolveDynamic(x: number, z: number, radius: number, circles?: Iterable<DynamicCircle>) {
    if (!circles) return { x: 0, z: 0, hit: false };
    let ox = 0, oz = 0, hit = false;
    for (const circle of circles) {
      const dx = x + ox - circle.x, dz = z + oz - circle.z;
      const min = radius + circle.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2);
      if (d < 1e-5) { ox += min * .5; hit = true; continue; }
      const push = min - d + 1e-3;
      ox += dx / d * push; oz += dz / d * push;
      hit = true;
    }
    return { x: ox, z: oz, hit };
  }

  /**
   * Swept test for a circle travelling from A to B. The segment is marched in
   * short increments so a thin wall can never be tunnelled through, then the
   * first blocking increment is refined by bisection. Returns the furthest
   * clear point along the way and the collider that stopped the sweep.
   */
  sweepCircle(x0: number, z0: number, x1: number, z1: number, radius: number, filter?: (collider: Collider) => boolean): { x: number; z: number; hit: boolean; collider?: Collider } {
    const dx = x1 - x0, dz = z1 - z0;
    const distance = Math.hypot(dx, dz);
    if (distance < 1e-9) {
      const blocked = this.blocked(x0, z0, radius, filter);
      return { x: x0, z: z0, hit: blocked, collider: blocked ? this.overlaps(x0, z0, radius, filter)[0]?.collider : undefined };
    }
    // If the start already overlaps (spawned close to a wall), resolve it so
    // the caller can still walk away instead of being frozen in place.
    let sx = x0, sz = z0;
    const startHit = this.overlaps(sx, sz, radius, filter);
    if (startHit.length) {
      const resolved = this.resolveCircle(sx, sz, radius, filter, 3);
      sx = resolved.x; sz = resolved.z;
    }
    const ax = sx, az = sz;
    const total = Math.hypot(x1 - ax, z1 - az);
    if (total < 1e-9) return { x: ax, z: az, hit: false };
    const steps = Math.max(1, Math.ceil(total / Math.max(.18, radius * .55)));
    let prevT = 0;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const px = ax + (x1 - ax) * t, pz = az + (z1 - az) * t;
      if (this.blocked(px, pz, radius, filter)) {
        let lo = prevT, hi = t;
        for (let k = 0; k < 11; k++) {
          const mid = (lo + hi) / 2;
          if (this.blocked(ax + (x1 - ax) * mid, az + (z1 - az) * mid, radius, filter)) hi = mid; else lo = mid;
        }
        const safe = Math.max(0, lo - 1e-3);
        const collider = this.overlaps(ax + (x1 - ax) * hi, az + (z1 - az) * hi, radius, filter)[0]?.collider;
        return { x: ax + (x1 - ax) * safe, z: az + (z1 - az) * safe, hit: true, collider };
      }
      prevT = t;
    }
    return { x: x1, z: z1, hit: false };
  }
}

/** Collect the closest solid to a point, or null when standing clear. */
export function nearestCollider(world: CollisionWorld, x: number, z: number, radius = 0) {
  const hits = world.overlaps(x, z, radius);
  if (!hits.length) return null;
  return hits.sort((a, b) => b.depth - a.depth)[0];
}
