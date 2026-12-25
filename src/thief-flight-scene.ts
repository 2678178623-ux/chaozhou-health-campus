/*
 * 「偷外卖者可以飞行」· 3D 场景表现与玩法控制器
 * 规则全部来自 thief-flight.ts；这里只负责舞台搭建、翅膀、特效与事件分发。
 */
import * as T from 'three';
import { addFacadeSign } from './facade-sign';
import {
  DORM_WORLD, DORM_CHARACTER_DEFS, FLIGHT, STATE_LABELS,
  createGame, runSelfChecks,
  type ActionResult, type FlightEvent, type FlightGame, type FlightPhase,
  type MoveResult, type SelfCheckResult, type ThiefCharacter,
} from './thief-flight';

export type WingRig = {
  group: T.Group;
  update(time: number, phase: FlightPhase, moving: boolean): void;
  dispose(): void;
};

/** 一对可展开/收拢、飞行时扇动的翅膀，挂到角色背部。 */
export function createWings(reduced = false): WingRig {
  const group = new T.Group();
  group.name = 'thief-flight-wings';
  group.visible = false;
  const featherMat = new T.MeshStandardMaterial({
    color: '#ffe7ad', emissive: '#ff9f38', emissiveIntensity: .28,
    roughness: .58, metalness: .05, side: T.DoubleSide,
  });
  const tipMat = new T.MeshStandardMaterial({
    color: '#ffb347', emissive: '#e07b1c', emissiveIntensity: .35,
    roughness: .55, metalness: .08, side: T.DoubleSide,
  });
  const pivots: T.Group[] = [];
  const geometries: T.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const pivot = new T.Group();
    pivot.position.set(side * .17, 1.45, -.27);
    const wing = new T.Group();
    for (let i = 0; i < 4; i++) {
      const length = .84 - i * .11;
      const geo = new T.BoxGeometry(length, .038, .14 - i * .013);
      geometries.push(geo);
      const feather = new T.Mesh(geo, i === 0 ? tipMat : featherMat);
      feather.position.set(side * (length * .46 + .04), .04 - i * .075, -.04 - i * .035);
      feather.rotation.z = side * (.12 - i * .14);
      feather.rotation.y = side * (.2 + i * .09);
      feather.castShadow = true;
      wing.add(feather);
    }
    pivot.add(wing);
    group.add(pivot);
    pivots.push(pivot);
  }
  return {
    group,
    update(time, phase, moving) {
      const flying = phase === FLIGHT.FLYING || phase === FLIGHT.TAKEOFF;
      const landing = phase === FLIGHT.LANDING;
      const spread = flying ? .38 : landing ? .08 : -.85;
      const amp = reduced ? .04 : flying ? .32 : landing ? .14 : .02;
      const rate = flying ? (moving ? 13 : 9) : 4;
      for (let i = 0; i < pivots.length; i++) {
        const side = i === 0 ? -1 : 1;
        const wave = Math.sin(time * rate + i * .35) * amp;
        pivots[i].rotation.z = side * (spread + wave);
        pivots[i].rotation.y = side * (flying ? .22 : .48);
        pivots[i].rotation.x = flying ? -.12 : .18;
      }
      featherMat.emissiveIntensity = flying ? .55 : .22;
    },
    dispose() {
      geometries.forEach(g => g.dispose());
      featherMat.dispose(); tipMat.dispose();
      group.clear();
    },
  };
}

type FxItem = {
  mesh: T.Mesh;
  life: number;
  maxLife: number;
  grow: number;
  y: number;
  spin: number;
};

export type ThiefFlightController = {
  readonly group: T.Group;
  readonly game: FlightGame;
  readonly world: typeof DORM_WORLD;
  active: boolean;
  selectedId: string;
  selected: ThiefCharacter | null;
  start(selectedId?: string): void;
  stop(): void;
  /** 由 world.ts 在 freeView.update 之后调用：把引擎的权威位置同步回相机控制器。 */
  advanceInput(dt: number, dx: number, dz: number, syncPose: (x: number, z: number, lift: number) => void): MoveResult | null;
  /** 视觉与事件更新，由 walk-scene.step 调用。 */
  update(dt: number, time: number): void;
  toggle(): ActionResult | null;
  setThiefStatus(makeThief: boolean): { judgedThief: boolean; flight: FlightPhase } | null;
  selectCharacter(id: string): ThiefCharacter | null;
  reset(): void;
  drainEvents(): FlightEvent[];
  cameraShake(): { x: number; y: number } | null;
  selfChecks(): SelfCheckResult[];
  attachWings(parent: T.Object3D): void;
  /** 合并玩法：只显示飞行场地与 NPC 翅膀，不把玩家切进飞行判定。 */
  showArena(visible: boolean): void;
  updateArena(dt: number, time: number, npcFlying: boolean): void;
  wings: WingRig;
  npcWings: WingRig;
  dispose(): void;
};

/** 开局站位：宿舍④西侧草坪，面朝矮围栏与东侧外卖架。 */
export function flightEntryPose() {
  const spawn = DORM_CHARACTER_DEFS[0];
  return {
    position: [spawn.x, 2.2, spawn.z] as [number, number, number],
    target: [spawn.x + 6, 2.2, spawn.z - 1.4] as [number, number, number],
  };
}

export function createThiefFlightScene(ground: (x: number, z: number) => number, reduced = false): ThiefFlightController {
  const world = DORM_WORLD;
  const game = createGame(world, DORM_CHARACTER_DEFS);
  const group = new T.Group();
  group.name = 'thief-flight-arena';
  const fx: FxItem[] = [];
  const geometries: T.BufferGeometry[] = [];
  const materials: T.Material[] = [];
  const wings = createWings(reduced);
  const npcWings = createWings(reduced);
  const cachedChecks = runSelfChecks(world, DORM_CHARACTER_DEFS);
  let active = false;
  let selectedId = 'afei';
  let shakeTime = 0;
  let shakeAmp = 0;
  let ringTime = 0;
  let events: FlightEvent[] = [];

  const trackGeo = <G extends T.BufferGeometry>(g: G) => { geometries.push(g); return g; };
  const trackMat = <M extends T.Material>(m: M) => { materials.push(m); return m; };

  /* ---------- 活动边界：地面发光虚线 + 四角灯柱 ---------- */
  const corners: [number, number][] = [
    [world.minX, world.minZ], [world.maxX, world.minZ],
    [world.maxX, world.maxZ], [world.minX, world.maxZ],
  ];
  const boundaryPoints: number[] = [];
  const groundY = (x: number, z: number) => ground(x, z) + .06;
  for (let i = 0; i < 4; i++) {
    const [x0, z0] = corners[i], [x1, z1] = corners[(i + 1) % 4];
    const segments = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 1.1);
    for (let s = 0; s < segments; s += 2) {
      const t0 = s / segments, t1 = Math.min(1, (s + 1) / segments);
      const ax = x0 + (x1 - x0) * t0, az = z0 + (z1 - z0) * t0;
      const bx = x0 + (x1 - x0) * t1, bz = z0 + (z1 - z0) * t1;
      boundaryPoints.push(ax, groundY(ax, az), az, bx, groundY(bx, bz), bz);
    }
  }
  const boundaryGeo = trackGeo(new T.BufferGeometry());
  boundaryGeo.setAttribute('position', new T.Float32BufferAttribute(boundaryPoints, 3));
  const boundaryMat = trackMat(new T.LineBasicMaterial({ color: '#ffd686', transparent: true, opacity: .82 }));
  const boundaryLine = new T.LineSegments(boundaryGeo, boundaryMat);
  boundaryLine.name = 'flight-boundary';
  group.add(boundaryLine);

  const postGeo = trackGeo(new T.CylinderGeometry(.07, .09, 1.55, 8));
  const postMat = trackMat(new T.MeshStandardMaterial({ color: '#315b52', roughness: .65, metalness: .25 }));
  const capGeo = trackGeo(new T.SphereGeometry(.12, 10, 8));
  const capMat = trackMat(new T.MeshStandardMaterial({ color: '#ffd27a', emissive: '#ff9c2a', emissiveIntensity: .85, roughness: .3 }));
  for (const [x, z] of corners) {
    const gy = ground(x, z);
    const post = new T.Mesh(postGeo, postMat);
    post.position.set(x, gy + .775, z);
    post.castShadow = true;
    const cap = new T.Mesh(capGeo, capMat);
    cap.position.set(x, gy + 1.62, z);
    group.add(post, cap);
  }
  addFacadeSign(group, '飞行活动边界', [world.minX + 1.6, groundY(world.minX + 1.6, world.minZ + .45) + .02, world.minZ + .45], 3.4, .52, 0, '#ffe3ac');

  /* ---------- 1.25m 矮围栏：只挡地面角色 ---------- */
  const fence = world.fence;
  const fenceGroup = new T.Group();
  fenceGroup.name = 'flight-low-fence';
  const fencePostGeo = trackGeo(new T.BoxGeometry(.11, fence.height, .11));
  const fenceRailGeo = trackGeo(new T.BoxGeometry(.07, .075, fence.maxZ - fence.minZ));
  const fenceMat = trackMat(new T.MeshStandardMaterial({ color: '#e8d9b8', roughness: .72 }));
  const stripeMat = trackMat(new T.MeshStandardMaterial({ color: '#ff9d3d', emissive: '#c56c18', emissiveIntensity: .18, roughness: .6 }));
  const fencePostCount = Math.floor((fence.maxZ - fence.minZ) / 2.4);
  for (let i = 0; i <= fencePostCount; i++) {
    const z = fence.minZ + i * 2.4;
    const gy = ground(fence.x, z);
    const post = new T.Mesh(fencePostGeo, fenceMat);
    post.position.set(fence.x, gy + fence.height / 2, z);
    post.castShadow = true;
    fenceGroup.add(post);
    if (i % 2 === 0) {
      const band = new T.Mesh(trackGeo(new T.BoxGeometry(.13, .18, .13)), stripeMat);
      band.position.set(fence.x, gy + fence.height - .14, z);
      fenceGroup.add(band);
    }
  }
  const midZ = (fence.minZ + fence.maxZ) / 2;
  const midY = ground(fence.x, midZ);
  for (const h of [.4, .82, fence.height - .06]) {
    const rail = new T.Mesh(fenceRailGeo, fenceMat);
    rail.position.set(fence.x, midY + h, midZ);
    rail.castShadow = true;
    fenceGroup.add(rail);
  }
  addFacadeSign(fenceGroup, `矮围栏 ${fence.height}m · 仅飞行可越过`, [fence.x - .09, midY + 1.46, midZ], 2.9, .34, -Math.PI / 2, '#3b2a12');
  group.add(fenceGroup);

  /* ---------- 外卖架降落目标圈 ---------- */
  const rack = world.rack;
  const rackY = ground(rack.x, rack.z) + .035;
  const ringGeo = trackGeo(new T.RingGeometry(rack.radius - .16, rack.radius, 56));
  const ringMat = trackMat(new T.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: .72, side: T.DoubleSide, depthWrite: false }));
  const targetRing = new T.Mesh(ringGeo, ringMat);
  targetRing.rotation.x = -Math.PI / 2;
  targetRing.position.set(rack.x, rackY, rack.z);
  group.add(targetRing);
  const beaconGeo = trackGeo(new T.TorusGeometry(.62, .035, 8, 28));
  const beaconMat = trackMat(new T.MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: .66 }));
  const beacon = new T.Mesh(beaconGeo, beaconMat);
  beacon.rotation.x = Math.PI / 2;
  beacon.position.set(rack.x, ground(rack.x, rack.z) + 2.9, rack.z);
  group.add(beacon);
  addFacadeSign(group, '外卖架 · 降落目标', [rack.x, rackY + .05, rack.z + rack.radius + .55], 3.4, .46, 0, '#ffe3ac');

  /* ---------- 事件特效 ---------- */
  function spawnRing(x: number, z: number, altitude: number, color: string, size: number, duration = .55, horizontal = true) {
    const geo = trackGeo(new T.RingGeometry(size * .68, size, 32));
    const mat = trackMat(new T.MeshBasicMaterial({ color, transparent: true, opacity: .85, side: T.DoubleSide, depthWrite: false }));
    const mesh = new T.Mesh(geo, mat);
    const y = ground(x, z) + .07 + altitude * (horizontal ? 0 : 1);
    mesh.position.set(x, y, z);
    if (horizontal) mesh.rotation.x = -Math.PI / 2;
    group.add(mesh);
    fx.push({ mesh, life: duration, maxLife: duration, grow: 1.7, y, spin: horizontal ? 0 : 1.4 });
  }
  function handleEvents(list: FlightEvent[]) {
    for (const ev of list) {
      const ch = ev.charId ? game.getCharacter(ev.charId) : null;
      const x = ch?.x ?? rack.x, z = ch?.z ?? rack.z, alt = ch?.altitude ?? 0;
      switch (ev.type) {
        case 'takeoff':
          spawnRing(x, z, 0, '#fff1cf', .6, .5);
          break;
        case 'airborne':
          spawnRing(x, z, alt, '#ffe08a', .75, .5, false);
          break;
        case 'landed':
        case 'forced-landing':
          spawnRing(x, z, 0, ev.tone === 'warn' ? '#ff9b9b' : '#fff4df', .7, .55);
          if (ev.tone === 'warn') { shakeTime = .28; shakeAmp = .12; }
          break;
        case 'deny':
          spawnRing(x, z, alt, '#ff8f8f', .55, .4, false);
          shakeTime = .3; shakeAmp = ev.tone === 'deny' ? .14 : .07;
          break;
        case 'fence-blocked':
          spawnRing(x + .35, z, 0, '#ffd58f', .4, .38);
          shakeTime = .22; shakeAmp = .08;
          break;
        case 'boundary':
          boundaryMat.color.set('#ff8f8f');
          boundaryMat.opacity = 1;
          shakeTime = .2; shakeAmp = .06;
          break;
        case 'stash':
          spawnRing(x, z, 0, '#ffe08a', 1.2, .9);
          spawnRing(x, z, alt, '#fff4df', .9, .7, false);
          break;
        case 'judged-thief':
          spawnRing(x, z, alt, '#ffe08a', .8, .55, false);
          break;
        case 'judged-clear':
          spawnRing(x, z, alt, '#ffb0a6', .7, .5, false);
          break;
        default:
          break;
      }
    }
  }

  function drainEvents() {
    const list = events;
    events = [];
    return list;
  }

  function start(id = 'afei') {
    active = true;
    selectedId = game.getCharacter(id) ? id : 'afei';
    game.reset();
    game.drainEvents();
    events = [];
    shakeTime = 0;
    group.visible = true;
  }
  function stop() {
    active = false;
    wings.group.visible = false;
    npcWings.group.visible = false;
    game.reset();
    game.drainEvents();
    events = [];
    fx.forEach(item => { group.remove(item.mesh); item.mesh.geometry.dispose(); (item.mesh.material as T.Material).dispose(); });
    fx.length = 0;
    boundaryMat.color.set('#ffd686');
    boundaryMat.opacity = .82;
    shakeTime = 0;
    group.visible = false;
  }

  /** 视觉反馈与 HUD 事件共用同一批事件，不重复消耗。 */
  function emitFromGame() {
    const list = game.drainEvents();
    if (!list.length) return;
    events.push(...list);
    handleEvents(list);
  }

  function advanceInput(dt: number, dx: number, dz: number, syncPose: (x: number, z: number, lift: number) => void): MoveResult | null {
    if (!active) return null;
    const before = game.getCharacter(selectedId);
    const result = game.moveCharacter(selectedId, dx, dz, dt);
    game.step(dt);
    emitFromGame();
    const ch = game.getCharacter(selectedId) ?? before;
    if (ch) syncPose(ch.x, ch.z, ch.altitude);
    return result;
  }

  function toggle(): ActionResult | null {
    if (!active) return null;
    const result = game.toggleFlight(selectedId);
    emitFromGame();
    return result;
  }
  function setThiefStatus(makeThief: boolean): { judgedThief: boolean; flight: FlightPhase } | null {
    if (!active) return null;
    const result = game.setThiefStatus(selectedId, makeThief);
    emitFromGame();
    return result;
  }
  function selectCharacter(id: string): ThiefCharacter | null {
    if (!active) return null;
    const ch = game.getCharacter(id);
    if (!ch) return null;
    selectedId = id;
    return ch;
  }
  function reset() {
    if (!active) return;
    game.reset();
    game.drainEvents();
    fx.forEach(item => { group.remove(item.mesh); item.mesh.geometry.dispose(); (item.mesh.material as T.Material).dispose(); });
    fx.length = 0;
    shakeTime = 0;
    boundaryMat.color.set('#ffd686');
    boundaryMat.opacity = .82;
    events.push({ type: 'reset', tone: 'info', text: '飞行规则演示已重置', charId: null, time: game.time });
  }
  /** 场地视觉：外卖架目标圈脉冲、边界闪光、特效环与镜头震动衰减。 */
  function pulseArena(dt: number, time: number) {
    ringTime += dt;
    const pulse = .65 + .2 * Math.sin(ringTime * 3.1);
    ringMat.opacity = pulse;
    beacon.position.y = ground(rack.x, rack.z) + 2.9 + Math.sin(ringTime * 2.4) * .16;
    beaconMat.opacity = .5 + .2 * Math.sin(ringTime * 2.4);
    boundaryMat.color.lerp(new T.Color('#ffd686'), Math.min(1, dt * 2.8));
    boundaryMat.opacity = T.MathUtils.lerp(boundaryMat.opacity, .82, Math.min(1, dt * 2.8));
    void time;
    for (let i = fx.length - 1; i >= 0; i--) {
      const item = fx[i];
      item.life -= dt;
      if (item.life <= 0) {
        group.remove(item.mesh);
        item.mesh.geometry.dispose();
        (item.mesh.material as T.Material).dispose();
        fx.splice(i, 1);
        continue;
      }
      const k = 1 - item.life / item.maxLife;
      const scale = 1 + k * item.grow;
      item.mesh.scale.setScalar(scale);
      (item.mesh.material as T.MeshBasicMaterial).opacity = (1 - k) * .85;
      item.mesh.rotation.z += item.spin * dt;
    }
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
  }

  function showArena(visible: boolean) {
    group.visible = visible;
    if (!visible) { npcWings.group.visible = false; wings.group.visible = false; }
  }

  /** 午饭追捕 × 飞行合并玩法：NPC 偷外卖者的翅膀随飞行状态扇动。 */
  function updateArena(dt: number, time: number, npcFlying: boolean) {
    if (!group.visible) return;
    pulseArena(dt, time);
    npcWings.group.visible = npcFlying;
    if (npcFlying) npcWings.update(time, FLIGHT.FLYING, true);
  }

  function update(dt: number, time: number) {
    if (!active) return;
    pulseArena(dt, time);
    const ch = game.getCharacter(selectedId);
    wings.group.visible = !!ch?.judgedThief;
    if (ch && wings.group.visible) wings.update(time, ch.flight, ch.moving);
    const thiefNpc = game.getCharacter('afei');
    npcWings.group.visible = selectedId !== 'afei' && !!thiefNpc?.judgedThief;
    if (npcWings.group.visible) npcWings.update(time, thiefNpc?.flight ?? FLIGHT.GROUNDED, false);
  }
  function cameraShake() {
    if (shakeTime <= 0) return null;
    const k = shakeTime / .3;
    return { x: (Math.random() - .5) * shakeAmp * k, y: (Math.random() - .5) * shakeAmp * k };
  }
  function attachWings(parent: T.Object3D) {
    if (wings.group.parent) wings.group.parent.remove(wings.group);
    parent.add(wings.group);
  }
  function dispose() {
    wings.dispose(); npcWings.dispose();
    geometries.forEach(g => g.dispose());
    materials.forEach(m => m.dispose());
    fx.forEach(item => { item.mesh.geometry.dispose(); (item.mesh.material as T.Material).dispose(); });
    fx.length = 0;
    group.clear();
  }

  group.visible = false;

  return {
    group, game, world,
    get active() { return active; },
    get selectedId() { return selectedId; },
    get selected() { return game.getCharacter(selectedId); },
    start, stop, advanceInput, update, updateArena, showArena, toggle, setThiefStatus, selectCharacter, reset,
    drainEvents, cameraShake,
    selfChecks: () => cachedChecks,
    attachWings, wings, npcWings, dispose,
  };
}
