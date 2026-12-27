import { buildings } from './data';
import { CANTEEN_HALLS } from './canteen-halls';
import { CollisionWorld } from './collision';
import type { CampusBuilding } from './types';

const PI = Math.PI;

function localToWorld(px: number, pz: number, lx: number, lz: number, rotation: number) {
  const c = Math.cos(rotation), s = Math.sin(rotation);
  return { x: px + lx * c + lz * s, z: pz - lx * s + lz * c };
}

function addLocalRect(world: CollisionWorld, id: string, kind: 'building' | 'gate' | 'structure' | 'water', px: number, pz: number, rotation: number,
  lx: number, lz: number, width: number, depth: number, group: string, top = 60) {
  const p = localToWorld(px, pz, lx, lz, rotation);
  return world.addRect(id, kind, p.x, p.z, width, depth, rotation, { group, maxY: top });
}

/**
 * Ring wall of an ellipse: each arc chord is an oriented box. A doorway slot at
 * the front (local -Z) is left open so visitors can walk into the library.
 */
function addLibraryWalls(world: CollisionWorld, building: CampusBuilding) {
  const rotation = building.rotation ?? 0;
  const [px, , pz] = building.position;
  const rx = building.width / 2;
  const rz = building.depth * .78;
  const z0 = rz - building.depth / 2;
  const start = Math.acos((building.depth / 2 - z0) / rz);
  const end = 2 * PI - start;
  // Front entrance slot: x = rx * sin(theta), open roughly ±9.5 around theta = PI.
  const gap = Math.asin(Math.min(.9, 9.7 / rx));
  const thickness = 3.4;
  const radial = .982;
  let serial = 0;
  function arc(from: number, to: number, count: number) {
    for (let i = 0; i < count; i++) {
      const a0 = from + (to - from) * (i / count);
      const a1 = from + (to - from) * ((i + 1) / count);
      const x0 = rx * radial * Math.sin(a0), zz0 = z0 + rz * radial * Math.cos(a0);
      const x1 = rx * radial * Math.sin(a1), zz1 = z0 + rz * radial * Math.cos(a1);
      const dx = x1 - x0, dz = zz1 - zz0;
      const chord = Math.hypot(dx, dz);
      const theta = Math.atan2(-dz, dx);
      const p = localToWorld(px, pz, (x0 + x1) / 2, (zz0 + zz1) / 2, rotation);
      world.addRect(`library-shell-${serial++}`, 'building', p.x, p.z, chord + .65, thickness, rotation + theta, { group: building.id, maxY: 30 });
    }
  }
  // Two arcs either side of the open entrance slot.
  const sideCount = 22;
  arc(start, PI - gap, sideCount);
  arc(PI + gap, end, sideCount);
  // A short lintel is high above head height; no ground collider is needed.
}

function addGymWalls(world: CollisionWorld, building: CampusBuilding) {
  const rotation = building.rotation ?? 0;
  const [px, , pz] = building.position;
  const group = building.id;
  const wall = (key: string, lx: number, lz: number, w: number, d: number) =>
    addLocalRect(world, `gym-wall-${key}`, 'building', px, pz, rotation, lx, lz, w, d, group);
  // 1.4m thick outer walls; the front (+Z-entrance, local -Z) keeps the 12m portal open.
  wall('back', -3, 28.7, 88, 1.8);
  wall('left', -45.7, 0, 1.8, 59);
  wall('right', 39.7, 0, 1.8, 59);
  wall('front-west', -27.3, -26.2, 37.2, 1.8);
  wall('front-east', 21.8, -26.2, 36.6, 1.8);
  // A thin threshold sill sits below the door opening; the ground sampler lifts walkers onto it.
}

function addCanteenWalls(world: CollisionWorld, building: CampusBuilding) {
  const id = building.id as 'canteen-1' | 'canteen-2';
  const hall = CANTEEN_HALLS[id];
  if (!hall) return;
  const [px, , pz] = building.position;
  const sx = id === 'canteen-2' ? -1 : 1, sz = sx;
  const halfW = hall.halfWidth, halfD = hall.halfDepth, radius = hall.radius, t = 2.55;
  const cx = halfW - radius, cz = halfD - radius;
  const group = id;
  const local = (key: string, lx: number, lz: number, w: number, d: number) =>
    world.addRect(`${id}-shell-${key}`, 'building', px + lx * sx, pz + lz * sz, w, d, 0, { group, maxY: 28 });
  const segment = (key: string, x0: number, z0: number, x1: number, z1: number, thickness = t) => {
    const ax = x0 * sx, az = z0 * sz, bx = x1 * sx, bz = z1 * sz;
    const dx = bx - ax, dz = bz - az;
    const length = Math.hypot(dx, dz);
    const theta = Math.atan2(-dz, dx);
    world.addRect(`${id}-shell-${key}`, 'building', px + (ax + bx) / 2, pz + (az + bz) / 2, length + .5, thickness, theta, { group, maxY: 28 });
  };
  // Canonical footprint: rounded corner at (+X,+Z), straight front wall at +Z and left wall at -X.
  // Front (+Z) wall; canteen-1 has its south entrance in this wall, canteen-2 is solid (its door is on the west wall).
  if (id === 'canteen-1') {
    const gate = hall.entrance.x - px; // 11
    const half = hall.entrance.width / 2; // 4
    local('front-a', (-halfW + gate - half) / 2, halfD - t / 2, gate - half + halfW, t);
    local('front-b', (gate + half + cx) / 2, halfD - t / 2, cx - gate - half, t);
  } else {
    local('front', (-halfW + cx) / 2, halfD - t / 2, cx + halfW, t);
  }
  // Back (-Z) wall is full width.
  local('back', 0, -halfD + t / 2, halfW * 2, t);
  // Left (-X canonical) wall is full length; after mirroring it is the east wall of canteen-2.
  local('left', -halfW + t / 2, 0, t, halfD * 2);
  // Right (+X canonical) wall stops where the rounded corner starts. Mirrored for
  // canteen-2, this becomes its west wall and carries the 7.5m wide entrance gap.
  if (id === 'canteen-2') {
    const half = hall.entrance.width / 2;
    local('right-a', halfW - t / 2, (-halfD - half) / 2, t, halfD - half);
    local('right-b', halfW - t / 2, (half + cz) / 2, t, cz - half);
  } else {
    local('right', halfW - t / 2, (-halfD + cz) / 2, t, cz + halfD);
  }
  // Quarter-circle wall around the rounded corner: from angle 0 (east) to PI/2 (south).
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a0 = i / n * PI / 2, a1 = (i + 1) / n * PI / 2;
    const r = radius - t / 2;
    segment(`arc-${i}`, cx + r * Math.cos(a0), cz + r * Math.sin(a0), cx + r * Math.cos(a1), cz + r * Math.sin(a1));
  }
}

function addAcademicWalls(world: CollisionWorld, building: CampusBuilding) {
  const [px, , pz] = building.position;
  const { id, floors } = building;
  const teaching = id === 'teaching';
  const hillside = ['training-1', 'training-2', 'training-3'].includes(id);
  const yaw = hillside ? -PI / 2 : (id === 'training-4' || id === 'training-6') ? PI : 0;
  const w = hillside ? building.depth : building.width;
  const d = hillside ? building.width : building.depth;
  const wing = w * (teaching ? .246 : .236);
  const cross = teaching ? 0 : 15;
  const depth = 22;
  const add = (key: string, lx: number, lz: number, width: number, dep: number) =>
    addLocalRect(world, `${id}-block-${key}`, 'building', px, pz, yaw, lx, lz, width, dep, id, Math.max(12, floors * 4.65 + 4));
  if (teaching) {
    add('west-wing', -(w - wing) / 2, 0, wing, d);
    add('east-wing', (w - wing) / 2, 0, wing, d);
    return;
  }
  // U-shaped teaching blocks open towards local +Z: one rear cross wing and two side wings.
  add('rear', 0, -d / 2 + cross / 2, w, cross);
  add('west-wing', -(w - wing) / 2, cross / 2, wing, d - cross);
  add('east-wing', (w - wing) / 2, cross / 2, wing, d - cross);
  void depth;
}

function addGates(world: CollisionWorld) {
  // Monument gate (east): four stone pillars and two guardhouses in local coordinates.
  const main = buildings.find(b => b.id === 'main-gate')!;
  const [mx, , mz] = main.position;
  const rot = main.rotation ?? 0;
  [23.4, 14, -14, -23.4].forEach((lx, i) => {
    const p = localToWorld(mx, mz, lx, 0, rot);
    world.addRect(`main-gate-pillar-${i}`, 'gate', p.x, p.z, 3.1, 3.1, 0, { group: 'main-gate', maxY: 15 });
  });
  for (const side of [-1, 1]) {
    const p = localToWorld(mx, mz, side * 32.2, .4, rot);
    world.addRect(`main-gate-guardhouse-${side < 0 ? 'south' : 'north'}`, 'gate', p.x, p.z, 12.4, 9.6, rot, { group: 'main-gate', maxY: 9 });
  }
  // West name-stone gate: rock + plinth, booth and the long low signage wall.
  world.addRect('stone-gate-plinth', 'gate', -292, 323.5, 31, 9, 0, { group: 'gate', maxY: 6.5 });
  world.addRect('stone-gate-booth', 'gate', -260, 320.7, 9, 8, 0, { group: 'gate', maxY: 7 });
  world.addRect('stone-gate-wall', 'gate', -319, 320, 27, 1.2, 0, { group: 'gate', maxY: 4 });
  // Gate flags, welcome tents, slogan photo signs and security kiosks are solid too,
  // so neither walkers nor the shuttle can clip through the plaza furniture.
  world.addRect('stone-gate-flag-1', 'prop', -276.4, 322, .7, .72, 0, { group: 'gate', maxY: 6 });
  world.addRect('stone-gate-flag-2', 'prop', -266.45, 322, .7, .72, 0, { group: 'gate', maxY: 6 });
  // Open-sided welcome canopies: only the counter inside is solid, so the
  // volunteers and queuing students can stand under the roof as authored.
  world.addRect('welcome-tent-gate', 'prop', -264, 330, 3.4, 1.7, 0, { group: 'gate', maxY: 4.2 });
  world.addRect('welcome-tent-main-gate', 'prop', 348, -135.5, 3.4, 1.7, Math.PI / 2, { group: 'main-gate', maxY: 4.2 });
  world.addRect('slogan-sign-gate', 'prop', -255, 328.05, 8.3, 1.8, -0.28, { group: 'gate', maxY: 2.2 });
  world.addRect('slogan-sign-main-gate', 'prop', 349.6, -103.2, 8.3, 1.8, Math.PI / 2 + 0.12, { group: 'main-gate', maxY: 2.2 });
  world.addRect('main-gate-kiosk', 'prop', 349.3, -119.5, 4.6, 4.4, 0, { group: 'main-gate', maxY: 3.2 });
  // Gate lamp / barrier posts.
  for (const [id, x, z] of [
    ['main-gate-south-bay', 342, -143.6], ['main-gate-north-bay', 342, -105.3],
    ['main-gate-checkpoint-south', 350.7, -115.9], ['main-gate-checkpoint-north', 350.7, -108.4],
    ['gate-plaza-east', -264.6, 341.6],
  ] as const) world.addRect(`gate-lamp-${id}`, 'prop', x, z, .62, .62, 0, { group: 'gate', maxY: 7.6 });
  world.addRect('gate-barrier-post-main', 'prop', 342, -125, .66, .66, 0, { group: 'main-gate', maxY: 1.3 });
  world.addRect('gate-barrier-post-stone', 'prop', -276.5, 325.4, .66, .66, 0, { group: 'gate', maxY: 1.3 });
}

function addStadium(world: CollisionWorld, building: CampusBuilding) {
  const [px, , pz] = building.position;
  const w = building.width, d = building.depth;
  const standL = d * .57;
  // Grandstand + roof canopy.
  world.addRect('stadium-grandstand', 'structure', px - w * .46 - 3.8, pz, 20, standL + 6, 0, { group: building.id, maxY: 18 });
  // Outdoor swimming pool beyond the stand.
  const poolW = w * .1385 + 4, poolL = standL * .78 + 4;
  world.addRect('stadium-pool', 'water', px - w * .8, pz, poolW, poolL, 0, { group: building.id, maxY: 1 });
}

/** Build the complete static collision world for the outdoor campus. */
export function createCampusCollisionWorld() {
  const world = new CollisionWorld();
  for (const building of buildings) {
    const [x, , z] = building.position;
    switch (building.kind) {
      case 'slab':
      case 'hall': {
        if (building.kind === 'hall') {
          addGymWalls(world, building);
        } else {
          const rotation = building.rotation ?? 0;
          world.addRect(building.id, 'building', x, z, building.width, building.depth, rotation, { group: building.id, maxY: building.floors * 4.65 + 4 });
        }
        break;
      }
      case 'courtyard':
        addAcademicWalls(world, building);
        break;
      case 'library':
        addLibraryWalls(world, building);
        break;
      case 'canteen':
        addCanteenWalls(world, building);
        break;
      case 'stadium':
        addStadium(world, building);
        break;
      case 'gate':
        // Gate structures are added together below with their real footprints.
        break;
      case 'courts':
        // Open sports courts: fences are low and have gates; players may walk onto the courts.
        break;
    }
  }
  addGates(world);
  return world;
}

export type CampusCollisionWorld = ReturnType<typeof createCampusCollisionWorld>;

let sharedWorld: CollisionWorld | null = null;

/** Process-wide campus collision world shared by the walker, NPCs and vehicles. */
export function campusCollisionWorld(): CollisionWorld {
  return sharedWorld ??= createCampusCollisionWorld();
}
