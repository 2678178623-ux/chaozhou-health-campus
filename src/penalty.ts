import * as THREE from 'three';
import { buildings } from './data';

const stadium = buildings.find(b => b.id === 'stadium')!;
const centre = stadium.position[0], goalZ = stadium.position[2] - stadium.depth * .59 / 2 - .4;
const radius = .23, turf = .18, rest = turf + radius;
const gravity = 14.7; // Model scale is roughly 1.5 world units per metre.

// Truncating an icosahedron gives the twelve pentagons and twenty hexagons
// of a football. Round the panels onto a sphere so the ball spins smoothly.
function football() {
  const seed = new THREE.IcosahedronGeometry(1, 0);
  const vertices = seed.getAttribute('position');
  const points: number[] = [], colours: number[] = [];
  const corners = new Map<string, { axis: THREE.Vector3, ring: THREE.Vector3[] }>();
  const black = new THREE.Color('#122331'), white = new THREE.Color('#fffdf5');
  function panel(ring: THREE.Vector3[], tint: THREE.Color) {
    const middle = ring.reduce((sum, p) => sum.add(p), new THREE.Vector3()).normalize();
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const edge = a.clone().add(b).normalize();
      for (const v of [middle, a, edge, middle, edge, b]) {
        points.push(v.x, v.y, v.z);
        colours.push(tint.r, tint.g, tint.b);
      }
    }
  }
  for (let i = 0; i < vertices.count; i += 3) {
    const face = [0, 1, 2].map(j => new THREE.Vector3().fromBufferAttribute(vertices, i + j));
    const hexagon = face.flatMap((axis, j) => {
      const key = axis.toArray().join(',');
      if (!corners.has(key)) corners.set(key, { axis, ring: [] });
      const a = axis.clone().lerp(face[(j + 1) % 3], 1 / 3).normalize();
      corners.get(key)!.ring.push(a);
      return [a, axis.clone().lerp(face[(j + 1) % 3], 2 / 3).normalize()];
    });
    panel(hexagon, white);
  }
  for (const { axis, ring } of corners.values()) {
    const x = new THREE.Vector3().crossVectors(axis, ring[0]).normalize();
    const y = new THREE.Vector3().crossVectors(axis, x);
    const angle = (v: THREE.Vector3) => Math.atan2(v.dot(y), v.dot(x));
    panel(ring.sort((a, b) => angle(a) - angle(b)), black);
  }
  seed.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.map(v => v * radius), 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .67 }));
}

function goalNet() {
  const lines: number[] = [];
  const back = goalZ - 2.1;
  for (let x = -4; x <= 4; x += .25) {
    lines.push(centre + x, turf, back, centre + x, 3.2, back,
      centre + x, 3.2, back, centre + x, 3.2, goalZ);
  }
  for (let i = 0; i <= 12; i++) {
    const y = turf + (3.2 - turf) * i / 12;
    lines.push(centre - 4, y, back, centre + 4, y, back);
    for (const r of [-4, 4]) lines.push(centre + r, y, back, centre + r, y, goalZ);
  }
  for (let i = 1; i < 8; i++) {
    const z = THREE.MathUtils.lerp(back, goalZ, i / 8);
    lines.push(centre - 4, 3.2, z, centre + 4, 3.2, z);
    for (const r of [-4, 4]) lines.push(centre + r, turf, z, centre + r, 3.2, z);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  return new THREE.LineSegments(geometry,
    new THREE.LineBasicMaterial({ color: '#f0fff8', transparent: true, opacity: .43, depthWrite: false }));
}

export function createPenalty(reducedMotion: boolean) {
  const group = new THREE.Group();
  group.name = 'campus-penalty';
  const ball = football(), net = goalNet();
  ball.name = 'penalty-ball';
  ball.castShadow = true;
  net.name = 'penalty-net';
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 28),
    new THREE.MeshBasicMaterial({ color: '#122322', transparent: true, opacity: .47, depthWrite: false }));
  shadow.name = 'penalty-shadow';
  shadow.rotation.x = -Math.PI / 2;
  group.add(net, ball, shadow);
  for (const mesh of [net, shadow]) mesh.raycast = () => {};
  const start = new THREE.Vector3(centre, turf, 0);
  let near = false, shots = 0, goals = 0, phase = 0, message = '', disposed = false;
  let power = reducedMotion ? .55 : 0;
  let shot: { elapsed: number, crossing: number, speed: THREE.Vector3, onTarget: boolean, frame: boolean } | null = null;

  function place(x: number, y: number, z: number) {
    ball.position.set(x, y, z);
    shadow.position.set(x, .208, z);
    const size = radius * (1 + (y - rest) * .28);
    shadow.scale.set(size, size * .86, 1);
    shadow.material.opacity = .46 / (1 + (y - rest) * 1.7);
  }
  function ready() {
    shot = null;
    phase = 0;
    power = reducedMotion ? .55 : 0;
    place(centre, rest, 0);
    ball.rotation.set(0, 0, 0);
  }
  ready();
  function kick() {
    if (disposed || !near || shot) return;
    shots++;
    message = '射门中';
    const crossing = 1.25 - .65 * power;
    // The weaker strike drifts wide. Excess power lifts the ball over the bar.
    // At 35% the inside edge of the post just clears the ball, at 75% the bar does.
    const x = (shots % 2 ? 1 : -1) * (3.69 + (.35 - power) * 12);
    const y = rest + .28 + (2.89 - rest - .28) * (power / .75) ** 2;
    const speed = new THREE.Vector3(x / crossing, (y - rest) / crossing + gravity * crossing / 2, goalZ / crossing);
    const onTarget = Math.abs(x) + radius <= 3.92 + 1e-6 && y + radius <= 3.12 + 1e-6;
    const frame = !onTarget && Math.abs(x) - radius <= 4.08 && y - radius <= 3.28;
    shot = { elapsed: 0, crossing, speed, onTarget, frame };
  }
  function update(dt: number, player: THREE.Vector3 | null) {
    if (disposed) return;
    near = !!player && player.distanceToSquared(start) < 16;
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (!shot) {
      if (!reducedMotion && near) {
        phase = (phase + dt / 1.3) % 2;
        power = 1 - Math.abs(1 - phase);
      }
      return;
    }
    const { speed, crossing, onTarget, frame } = shot;
    const previous = shot.elapsed;
    const t = shot.elapsed += dt;
    // Compare the swept segment to the actual goal plane even on a slow phone.
    if (previous < crossing && t >= crossing) {
      if (onTarget) goals++;
      message = onTarget ? '好球，进了！' : frame ? '击中门框，差一点！'
        : power < .35 ? '偏出球门，再试一次' : '高过横梁，再试一次';
    }
    if (t >= crossing + 1.08) { ready(); return; }
    const impact = 2 * speed.y / gravity;
    const airTime = Math.min(impact, t);
    const bounced = Math.max(0, t - impact);
    const height = airTime * (speed.y - gravity * airTime / 2)
      + Math.max(0, bounced * (.32 * speed.y - gravity * bounced / 2));
    // The frame sends the ball back toward the striker. The net absorbs most
    // of the momentum and its side panel prevents rolling through a post.
    let travel = airTime + bounced * .66;
    const contact = crossing + (frame ? -.08 - radius : 2.1 - radius) / -speed.z;
    if (frame && travel > contact) travel = contact - (travel - contact) * .27;
    if (onTarget && travel > contact) travel = contact - .045 * (1 - Math.exp(-5 * (travel - contact)));
    const x = speed.x * travel;
    place(centre + (onTarget ? THREE.MathUtils.clamp(x, -3.69, 3.69) : x), rest + Math.max(0, height), speed.z * travel);
    if (!reducedMotion) ball.rotation.set(speed.z * travel / radius, speed.x * travel / radius, 0);
  }
  return {
    group, update, kick,
    get state() { return { near, shots, goals, power, message }; },
    reset() {
      if (disposed) return;
      near = false;
      shots = goals = 0;
      message = '';
      ready();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const mesh of [ball, net, shadow]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      group.clear();
    },
  };
}
