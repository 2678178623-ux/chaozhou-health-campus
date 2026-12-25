/*
 * 「偷外卖者可以飞行」核心规则引擎（纯逻辑，不依赖 DOM / Three.js）
 *
 * 规则摘要：
 *   1. 行为判定：carriesTakeout === true && takeoutIsStolen === true 才判定为偷外卖者；
 *      飞行能力与判定完全绑定，没有独立飞行开关。
 *   2. 状态机：grounded → takeoff(0.55s) → flying(2.6m) → landing(0.5s) → grounded；
 *      过渡态拒绝操作；空中被撤销判定立即迫降。
 *   3. 活动边界：矩形活动区，地面/空中都夹紧；矮围栏只挡地面角色，飞行可越过；
 *      落地若压在围栏带内会被推到外侧。
 *   4. 目标反馈：偷外卖者降落在「外卖架」半径内即潜行成功。
 *
 * 可参数化：默认 WORLD 为 46×30m 演示场；DORM_WORLD 映射到学生宿舍④外卖架实景。
 */
export type FlightPhase = 'grounded' | 'takeoff' | 'flying' | 'landing';
export type EventTone = 'info' | 'good' | 'warn' | 'deny' | 'success';
export type EventType =
  | 'reset' | 'judged-thief' | 'judged-clear' | 'forced-landing'
  | 'takeoff' | 'deny' | 'landing' | 'boundary' | 'fence-blocked'
  | 'airborne' | 'landed' | 'nudge' | 'stash';

export type FlightWorld = Readonly<{
  minX: number; maxX: number; minZ: number; maxZ: number;
  groundRadius: number; airRadius: number;
  cruiseAltitude: number; maxAltitude: number;
  takeoffTime: number; landingTime: number;
  groundSpeed: number; airSpeed: number;
  boundaryCooldown: number; fenceCooldown: number;
  fence: Readonly<{ x: number; half: number; height: number; minZ: number; maxZ: number }>;
  rack: Readonly<{ x: number; z: number; radius: number }>;
}>;

export type CharacterDef = Readonly<{
  id: string;
  name: string;
  kind: 'thief' | 'student' | 'courier';
  kindLabel: string;
  color: string;
  carriesTakeout: boolean;
  takeoutIsStolen: boolean;
  x: number;
  z: number;
  facingX?: number;
  facingZ?: number;
}>;

export type ThiefCharacter = {
  id: string; name: string; kind: CharacterDef['kind']; kindLabel: string; color: string;
  carriesTakeout: boolean; takeoutIsStolen: boolean;
  readonly origin: Readonly<{ carriesTakeout: boolean; takeoutIsStolen: boolean }>;
  readonly spawn: Readonly<{ x: number; z: number }>;
  x: number; z: number;
  judgedThief: boolean;
  flight: FlightPhase;
  altitude: number;
  transitionElapsed: number;
  landingFrom: number;
  forcedLanding: boolean;
  facingX: number; facingZ: number;
  moving: boolean;
  stashed: boolean;
  boundaryCooldown: number;
  fenceCooldown: number;
};

export type FlightEvent = {
  type: EventType;
  tone: EventTone;
  text: string;
  charId: string | null;
  time: number;
};

export type ActionResult = {
  ok: boolean;
  reason: string;
  character?: ThiefCharacter;
};

export type MoveResult = {
  moved: boolean;
  hitBoundary: boolean;
  blockedByFence: boolean;
  char?: ThiefCharacter;
  reason: string;
};

export type SelfCheckResult = { name: string; pass: boolean; detail: string };

export const WORLD: FlightWorld = Object.freeze({
  minX: 0, maxX: 46, minZ: 0, maxZ: 30,
  groundRadius: .75, airRadius: .9,
  cruiseAltitude: 2.6, maxAltitude: 3.2,
  takeoffTime: .55, landingTime: .5,
  groundSpeed: 5.4, airSpeed: 9.0,
  boundaryCooldown: .6, fenceCooldown: .8,
  fence: Object.freeze({ x: 23, half: .45, height: 1.25, minZ: 0, maxZ: 30 }),
  rack: Object.freeze({ x: 37.5, z: 9, radius: 2.6 }),
});

/** 学生宿舍④外卖架周围的实景活动区，与既有宿舍外卖架坐标严格对齐。 */
export const DORM_WORLD: FlightWorld = Object.freeze({
  minX: -66, maxX: -46, minZ: -290, maxZ: -266,
  groundRadius: .75, airRadius: .9,
  cruiseAltitude: 2.6, maxAltitude: 3.2,
  takeoffTime: .55, landingTime: .5,
  groundSpeed: 5.4, airSpeed: 9.0,
  boundaryCooldown: .6, fenceCooldown: .8,
  fence: Object.freeze({ x: -54, half: .45, height: 1.25, minZ: -290, maxZ: -266 }),
  rack: Object.freeze({ x: -50.5, z: -278, radius: 2.6 }),
});

export const FLIGHT = Object.freeze({
  GROUNDED: 'grounded',
  TAKEOFF: 'takeoff',
  FLYING: 'flying',
  LANDING: 'landing',
} as const);

export const STATE_LABELS: Readonly<Record<FlightPhase, string>> = Object.freeze({
  grounded: '地面', takeoff: '起飞中', flying: '飞行中', landing: '降落中',
});

export const CHARACTER_DEFS: readonly CharacterDef[] = Object.freeze([
  Object.freeze({
    id: 'afei', name: '阿飞', kind: 'thief', kindLabel: '偷外卖者', color: '#ffb347',
    carriesTakeout: true, takeoutIsStolen: true, x: 12, z: 18, facingX: 1, facingZ: 0,
  }),
  Object.freeze({
    id: 'xiaolin', name: '小林', kind: 'student', kindLabel: '普通学生', color: '#4cc9b0',
    carriesTakeout: false, takeoutIsStolen: false, x: 7.5, z: 8, facingX: 1, facingZ: .2,
  }),
  Object.freeze({
    id: 'laozhou', name: '老周', kind: 'courier', kindLabel: '外卖骑手', color: '#6aa9ff',
    carriesTakeout: true, takeoutIsStolen: false, x: 15, z: 25, facingX: .8, facingZ: -.6,
  }),
]);

/** 宿舍实景中的三个角色：与已有外卖架、加特林射位和外卖员站位吻合。 */
export const DORM_CHARACTER_DEFS: readonly CharacterDef[] = Object.freeze([
  Object.freeze({
    id: 'afei', name: '阿飞', kind: 'thief', kindLabel: '偷外卖者', color: '#ffb347',
    carriesTakeout: true, takeoutIsStolen: true, x: -58.3, z: -273.6, facingX: 1, facingZ: -.3,
  }),
  Object.freeze({
    id: 'xiaolin', name: '小林', kind: 'student', kindLabel: '普通学生', color: '#4cc9b0',
    carriesTakeout: false, takeoutIsStolen: false, x: -60.5, z: -268.5, facingX: 1, facingZ: .2,
  }),
  Object.freeze({
    id: 'laozhou', name: '老周', kind: 'courier', kindLabel: '外卖骑手', color: '#6aa9ff',
    carriesTakeout: true, takeoutIsStolen: false, x: -60.2, z: -282.5, facingX: .8, facingZ: -.4,
  }),
]);

export function clamp(value: number, lo: number, hi: number) {
  return value < lo ? lo : value > hi ? hi : value;
}
export function lerp(a: number, b: number, t: number) { return a + (b - a) * t; }
export function easeOutCubic(t: number) { return 1 - Math.pow(1 - t, 3); }
export function easeInOutQuad(t: number) { return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

/** 偷外卖者判定：携带外卖 且 这份外卖是赃物。 */
export function judgeTakeoutThief(character: Partial<ThiefCharacter> | CharacterDef | null | undefined): boolean {
  return !!(character && character.carriesTakeout === true && character.takeoutIsStolen === true);
}
/** 飞行能力完全由判定决定，不另设开关。 */
export function canCharacterFly(character: Partial<ThiefCharacter> | CharacterDef | null | undefined): boolean {
  return judgeTakeoutThief(character);
}
export function describeJudgment(character: Partial<ThiefCharacter> | CharacterDef | null | undefined): string {
  if (!character) return '未选择角色';
  if (character.carriesTakeout && character.takeoutIsStolen) return '携带赃物外卖 → 判定为偷外卖者';
  if (character.carriesTakeout && !character.takeoutIsStolen) return '携带合法订单外卖 → 不是偷外卖者';
  return '没有携带外卖 → 不是偷外卖者';
}

export type FlightGame = ReturnType<typeof createGame>;

export function createGame(world: FlightWorld = WORLD, defs: readonly CharacterDef[] = CHARACTER_DEFS) {
  const characters: ThiefCharacter[] = [];
  const events: FlightEvent[] = [];
  let time = 0;

  function push(type: EventType, tone: EventTone, text: string, charId: string | null = null) {
    events.push({ type, tone, text, charId, time: Math.round(time * 1000) / 1000 });
  }
  function getCharacter(id: string) {
    return characters.find(c => c.id === id) || null;
  }
  function makeCharacter(def: CharacterDef) {
    const ch: ThiefCharacter = {
      id: def.id, name: def.name, kind: def.kind, kindLabel: def.kindLabel, color: def.color,
      carriesTakeout: !!def.carriesTakeout,
      takeoutIsStolen: !!def.takeoutIsStolen,
      origin: Object.freeze({ carriesTakeout: !!def.carriesTakeout, takeoutIsStolen: !!def.takeoutIsStolen }),
      spawn: Object.freeze({ x: def.x, z: def.z }),
      x: def.x, z: def.z,
      judgedThief: false,
      flight: FLIGHT.GROUNDED,
      altitude: 0,
      transitionElapsed: 0,
      landingFrom: 0,
      forcedLanding: false,
      facingX: def.facingX ?? 1, facingZ: def.facingZ ?? 0,
      moving: false,
      stashed: false,
      boundaryCooldown: 0,
      fenceCooldown: 0,
    };
    ch.judgedThief = judgeTakeoutThief(ch);
    characters.push(ch);
    return ch;
  }
  function addCharacter(def: CharacterDef) { return makeCharacter(def); }

  function reset() {
    characters.length = 0;
    for (const def of defs) makeCharacter(def);
    events.length = 0;
    time = 0;
    push('reset', 'info', '演示已重置：阿飞是偷外卖者，小林与老周不是');
    return characters;
  }

  function setThiefStatus(id: string, makeThief: boolean) {
    const ch = getCharacter(id);
    if (!ch) return null;
    const before = ch.judgedThief;
    if (makeThief) {
      ch.carriesTakeout = true;
      ch.takeoutIsStolen = true;
    } else if (ch.origin.carriesTakeout && !ch.origin.takeoutIsStolen) {
      ch.carriesTakeout = true;
      ch.takeoutIsStolen = false;
    } else {
      ch.carriesTakeout = false;
      ch.takeoutIsStolen = false;
    }
    ch.judgedThief = judgeTakeoutThief(ch);
    if (ch.judgedThief && !before) {
      push('judged-thief', 'good', `${ch.name} 被判定为偷外卖者 → 获得飞行能力`, ch.id);
    } else if (!ch.judgedThief && before) {
      push('judged-clear', 'warn', `${ch.name} 不再是偷外卖者 → 收回飞行能力`, ch.id);
      if (ch.flight === FLIGHT.FLYING || ch.flight === FLIGHT.TAKEOFF) {
        startForcedLanding(ch, `${ch.name} 在空中被撤销判定：立即迫降`);
      }
    }
    return { judgedThief: ch.judgedThief, flight: ch.flight };
  }

  function startForcedLanding(ch: ThiefCharacter, text: string) {
    ch.flight = FLIGHT.LANDING;
    ch.transitionElapsed = 0;
    ch.landingFrom = ch.altitude;
    ch.forcedLanding = true;
    push('forced-landing', 'warn', text, ch.id);
  }

  function requestTakeoff(id: string): ActionResult {
    const ch = getCharacter(id);
    if (!ch) return { ok: false, reason: 'unknown' };
    if (ch.flight === FLIGHT.GROUNDED) {
      if (!ch.judgedThief) {
        push('deny', 'deny', `${ch.name} 未偷外卖，不能起飞`, ch.id);
        return { ok: false, reason: 'not-thief', character: ch };
      }
      ch.flight = FLIGHT.TAKEOFF;
      ch.transitionElapsed = 0;
      ch.landingFrom = 0;
      ch.forcedLanding = false;
      push('takeoff', 'info', `${ch.name} 蹬地起飞…`, ch.id);
      return { ok: true, reason: 'takeoff', character: ch };
    }
    if (ch.flight === FLIGHT.TAKEOFF || ch.flight === FLIGHT.LANDING) {
      push('deny', 'info', `${ch.name} 正在${STATE_LABELS[ch.flight]}，完成后再操作`, ch.id);
      return { ok: false, reason: 'busy', character: ch };
    }
    return { ok: false, reason: 'already-flying', character: ch };
  }

  function requestLand(id: string): ActionResult {
    const ch = getCharacter(id);
    if (!ch) return { ok: false, reason: 'unknown' };
    if (ch.flight === FLIGHT.FLYING) {
      ch.flight = FLIGHT.LANDING;
      ch.transitionElapsed = 0;
      ch.landingFrom = ch.altitude;
      ch.forcedLanding = false;
      push('landing', 'info', `${ch.name} 收翅降落…`, ch.id);
      return { ok: true, reason: 'landing', character: ch };
    }
    if (ch.flight === FLIGHT.GROUNDED) return { ok: false, reason: 'already-grounded', character: ch };
    push('deny', 'info', `${ch.name} 正在${STATE_LABELS[ch.flight]}，完成后再操作`, ch.id);
    return { ok: false, reason: 'busy', character: ch };
  }

  /** 空格：地面 → 起飞；飞行中 → 降落；过渡态 → busy。 */
  function toggleFlight(id: string): ActionResult {
    const ch = getCharacter(id);
    if (!ch) return { ok: false, reason: 'unknown' };
    if (ch.flight === FLIGHT.GROUNDED) return requestTakeoff(id);
    if (ch.flight === FLIGHT.FLYING) return requestLand(id);
    push('deny', 'info', `${ch.name} 正在${STATE_LABELS[ch.flight]}，完成后再操作`, ch.id);
    return { ok: false, reason: 'busy', character: ch };
  }

  function fenceBounds(radius: number) {
    const f = world.fence;
    return { left: f.x - f.half - radius, right: f.x + f.half + radius };
  }

  function resolveFenceOnGround(ch: ThiefCharacter) {
    const { left, right } = fenceBounds(world.groundRadius);
    if (ch.x > left && ch.x < right) {
      ch.x = ch.x < world.fence.x ? left : right;
      return true;
    }
    return false;
  }

  /**
   * 按方向 (dx,dz) 推进角色。速度由状态决定（地面 5.4 / 空中 9.0 m/s）；
   * 活动边界对两者都生效，1.25m 矮围栏只拦地面角色。
   */
  function moveCharacter(id: string, dx: number, dz: number, dt: number): MoveResult {
    const ch = getCharacter(id);
    if (!ch) return { moved: false, hitBoundary: false, blockedByFence: false, reason: 'unknown' };
    const step = clamp(Number.isFinite(dt) ? dt : 0, 0, .05);
    if (ch.flight === FLIGHT.TAKEOFF || ch.flight === FLIGHT.LANDING) {
      ch.moving = false;
      return { moved: false, hitBoundary: false, blockedByFence: false, char: ch, reason: 'transitioning' };
    }
    const len = Math.hypot(dx, dz);
    if (!Number.isFinite(len) || len < 1e-6 || step <= 0) {
      ch.moving = false;
      return { moved: false, hitBoundary: false, blockedByFence: false, char: ch, reason: 'idle' };
    }
    const ux = dx / len, uz = dz / len;
    const flying = ch.flight === FLIGHT.FLYING;
    const radius = flying ? world.airRadius : world.groundRadius;
    const speed = flying ? world.airSpeed : world.groundSpeed;
    const oldX = ch.x, oldZ = ch.z;
    let nx = oldX + ux * speed * step, nz = oldZ + uz * speed * step;
    const cx = clamp(nx, world.minX + radius, world.maxX - radius);
    const cz = clamp(nz, world.minZ + radius, world.maxZ - radius);
    const hitBoundary = cx !== nx || cz !== nz;
    nx = cx; nz = cz;

    let blockedByFence = false;
    if (!flying) {
      const { left, right } = fenceBounds(radius);
      if (nx > left && nx < right) {
        nx = oldX <= world.fence.x ? left : right;
        blockedByFence = true;
      }
    }
    ch.facingX = ux; ch.facingZ = uz;
    const moved = nx !== oldX || nz !== oldZ;
    ch.x = nx; ch.z = nz; ch.moving = moved;

    if (hitBoundary && ch.boundaryCooldown <= 0) {
      push('boundary', 'warn', flying
        ? `${ch.name} 撞到了空中活动边界：飞行也不能飞出围栏`
        : `${ch.name} 到达活动边界`, ch.id);
      ch.boundaryCooldown = world.boundaryCooldown;
    }
    if (blockedByFence && ch.fenceCooldown <= 0) {
      push('fence-blocked', 'deny', `${ch.name} 不会飞，被 ${world.fence.height}m 矮围栏挡住了`, ch.id);
      ch.fenceCooldown = world.fenceCooldown;
    }
    return {
      moved, hitBoundary, blockedByFence, char: ch,
      reason: blockedByFence ? 'fence' : hitBoundary ? 'boundary' : moved ? 'ok' : 'idle',
    };
  }

  function tryStash(ch: ThiefCharacter) {
    if (ch.stashed || !judgeTakeoutThief(ch)) return false;
    if (Math.hypot(ch.x - world.rack.x, ch.z - world.rack.z) > world.rack.radius) return false;
    ch.stashed = true;
    push('stash', 'success', `${ch.name} 把外卖藏进了外卖架，潜行成功！`, ch.id);
    return true;
  }

  function tickOnce(slice: number) {
    time += slice;
    for (const ch of characters) {
      ch.boundaryCooldown = Math.max(0, ch.boundaryCooldown - slice);
      ch.fenceCooldown = Math.max(0, ch.fenceCooldown - slice);
      if (ch.flight === FLIGHT.TAKEOFF) {
        ch.transitionElapsed += slice;
        const k = clamp(ch.transitionElapsed / world.takeoffTime, 0, 1);
        ch.altitude = Math.min(world.maxAltitude, world.cruiseAltitude * easeOutCubic(k));
        if (k >= 1) {
          ch.altitude = world.cruiseAltitude;
          ch.flight = FLIGHT.FLYING;
          push('airborne', 'good', `${ch.name} 已升空 ${world.cruiseAltitude}m：可越过矮围栏，但不能飞出活动边界`, ch.id);
        }
      } else if (ch.flight === FLIGHT.FLYING) {
        ch.altitude = clamp(Math.max(ch.altitude, world.cruiseAltitude), 0, world.maxAltitude);
      } else if (ch.flight === FLIGHT.LANDING) {
        ch.transitionElapsed += slice;
        const k = clamp(ch.transitionElapsed / world.landingTime, 0, 1);
        ch.altitude = ch.landingFrom * (1 - easeInOutQuad(k));
        if (k >= 1) {
          ch.altitude = 0;
          ch.flight = FLIGHT.GROUNDED;
          ch.moving = false;
          const forced = ch.forcedLanding;
          ch.forcedLanding = false;
          const nudged = resolveFenceOnGround(ch);
          push('landed', forced ? 'warn' : 'good', forced ? `${ch.name} 已迫降回地面` : `${ch.name} 平稳落地`, ch.id);
          if (nudged) push('nudge', 'info', `${ch.name} 落在围栏边，被挪到围栏外侧`, ch.id);
          tryStash(ch);
        }
      } else {
        ch.altitude = 0;
      }
      // 防御：任何情况下，非偷外卖者都不能停留在空中
      if ((ch.flight === FLIGHT.TAKEOFF || ch.flight === FLIGHT.FLYING) && !ch.judgedThief) {
        startForcedLanding(ch, `${ch.name} 失去飞行资格，立即迫降`);
      }
    }
  }

  /** 以 ≤0.05s 子步长推进，任意帧间隔下高度与状态切换收敛一致。 */
  function step(dt: number) {
    let remaining = clamp(Number.isFinite(dt) ? dt : 0, 0, 10);
    while (remaining > 1e-9) {
      const slice = Math.min(.05, remaining);
      tickOnce(slice);
      remaining -= slice;
    }
    return time;
  }

  function drainEvents() { return events.splice(0, events.length); }
  function snapshot() {
    return characters.map(ch => ({
      id: ch.id, name: ch.name, judgedThief: ch.judgedThief, canFly: canCharacterFly(ch),
      carriesTakeout: ch.carriesTakeout, takeoutIsStolen: ch.takeoutIsStolen,
      flight: ch.flight, altitude: ch.altitude, x: ch.x, z: ch.z,
      forcedLanding: ch.forcedLanding, stashed: ch.stashed,
    }));
  }

  reset();
  return {
    world, addCharacter, getCharacter, reset,
    setThiefStatus, requestTakeoff, requestLand, toggleFlight,
    moveCharacter, step, tryStash, drainEvents, snapshot,
    get time() { return time; },
    get characters() { return characters; },
  };
}

/** 12 条内置规则自检：游戏内 HUD 与命令行测试共用同一套断言。 */
export function runSelfChecks(world: FlightWorld = WORLD, defs: readonly CharacterDef[] = CHARACTER_DEFS): SelfCheckResult[] {
  const results: SelfCheckResult[] = [];
  const check = (name: string, fn: () => boolean | { pass: boolean; detail: string }) => {
    try {
      const out = fn();
      const pass = out === true || (out && out.pass === true);
      const detail = typeof out === 'object' && out && out.detail ? out.detail : pass ? '通过' : '断言未通过';
      results.push({ name, pass: !!pass, detail });
    } catch (err) {
      results.push({ name, pass: false, detail: '抛出异常：' + (err instanceof Error ? err.message : String(err)) });
    }
  };
  const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;
  const left = world.fence.x - world.fence.half - world.groundRadius;
  const right = world.fence.x + world.fence.half + world.groundRadius;
  const midZ = (world.minZ + world.maxZ) / 2;

  check('判定：阿飞是偷外卖者，小林与老周不是', () => {
    const g = createGame(world, defs);
    const a = g.getCharacter('afei'), x = g.getCharacter('xiaolin'), l = g.getCharacter('laozhou');
    const pass = !!a && !!x && !!l && a.judgedThief === true && x.judgedThief === false && l.judgedThief === false
      && canCharacterFly(a) === true && canCharacterFly(x) === false && canCharacterFly(l) === false;
    return { pass, detail: `阿飞=${a?.judgedThief}，小林=${x?.judgedThief}，老周(合法订单)=${l?.judgedThief}` };
  });

  check('判定：只有「携带外卖 + 是赃物」才算偷外卖者', () => {
    const cases: [Partial<ThiefCharacter> | null, boolean][] = [
      [{ carriesTakeout: true, takeoutIsStolen: true }, true],
      [{ carriesTakeout: true, takeoutIsStolen: false }, false],
      [{ carriesTakeout: false, takeoutIsStolen: true }, false],
      [{ carriesTakeout: false, takeoutIsStolen: false }, false],
      [null, false],
    ];
    return { pass: cases.every(([c, want]) => judgeTakeoutThief(c) === want), detail: '真值表 5 项全部符合' };
  });

  check('未偷外卖者不能起飞（小林、老周）', () => {
    const g = createGame(world, defs);
    const r1 = g.requestTakeoff('xiaolin'), r2 = g.requestTakeoff('laozhou');
    g.step(1);
    const x = g.getCharacter('xiaolin'), l = g.getCharacter('laozhou');
    const pass = r1.ok === false && r1.reason === 'not-thief' && r2.ok === false && r2.reason === 'not-thief'
      && x?.flight === 'grounded' && x.altitude === 0 && l?.flight === 'grounded' && l.altitude === 0;
    return { pass, detail: `拒绝原因=${r1.reason}/${r2.reason}，两人仍在${x ? STATE_LABELS[x.flight] : '—'}` };
  });

  check('偷外卖者起飞：地面 → 起飞中 → 飞行中（2.6m）', () => {
    const g = createGame(world, defs);
    const a = g.getCharacter('afei')!;
    const r = g.requestTakeoff('afei');
    g.step(.2);
    const mid = { flight: a.flight, alt: a.altitude };
    g.step(.5);
    const pass = r.ok === true && mid.flight === 'takeoff' && mid.alt > 0 && mid.alt < world.cruiseAltitude
      && a.flight === 'flying' && near(a.altitude, world.cruiseAltitude);
    return { pass, detail: `0.2s 时 ${mid.flight} ${mid.alt.toFixed(2)}m → 0.7s 时 ${STATE_LABELS[a.flight]} ${a.altitude.toFixed(2)}m` };
  });

  check('降落：飞行中 → 降落中 → 地面，随后可再次起飞', () => {
    const g = createGame(world, defs);
    const a = g.getCharacter('afei')!;
    g.requestTakeoff('afei'); g.step(.6);
    const land = g.requestLand('afei');
    g.step(.2);
    const mid = { flight: a.flight, alt: a.altitude };
    g.step(.4);
    const landed = a.flight === 'grounded' && a.altitude === 0;
    const again = g.requestTakeoff('afei');
    const pass = land.ok === true && mid.flight === 'landing' && mid.alt > 0 && mid.alt < world.cruiseAltitude && landed && again.ok === true;
    return { pass, detail: `降落中 0.2s 高度 ${mid.alt.toFixed(2)}m → ${STATE_LABELS[a.flight]}，再次起飞=${again.ok}` };
  });

  check(`${world.fence.height}m 矮围栏挡住地面角色，飞行可从上方越过`, () => {
    const g = createGame(world, defs);
    const a = g.getCharacter('afei')!;
    for (let i = 0; i < 80; i++) { g.moveCharacter('afei', 1, 0, .05); g.step(.05); }
    const groundX = a.x;
    const blocked = g.drainEvents().some(e => e.type === 'fence-blocked');
    g.requestTakeoff('afei'); g.step(.6);
    for (let i = 0; i < 40; i++) { g.moveCharacter('afei', 1, 0, .05); g.step(.05); }
    const airX = a.x;
    const pass = blocked && near(groundX, left, 1e-6) && airX > right + 5 && world.cruiseAltitude > world.fence.height;
    return { pass, detail: `地面被挡在 x=${groundX.toFixed(2)}m（围栏前沿 ${left.toFixed(2)}m），飞行到 x=${airX.toFixed(2)}m` };
  });

  check('活动边界：地面与空中都不能越界，撞界会给出提示', () => {
    const g = createGame(world, defs);
    const a = g.getCharacter('afei')!, x = g.getCharacter('xiaolin')!;
    g.requestTakeoff('afei'); g.step(.6);
    g.drainEvents();
    for (let i = 0; i < 220; i++) { g.moveCharacter('afei', 1, -1, .05); g.step(.05); }
    const airHit = g.drainEvents().some(e => e.type === 'boundary');
    for (let i = 0; i < 120; i++) { g.moveCharacter('xiaolin', -1, 0, .05); g.step(.05); }
    const pass = near(a.x, world.maxX - world.airRadius) && near(a.z, world.minZ + world.airRadius)
      && airHit && near(x.x, world.minX + world.groundRadius);
    return { pass, detail: `空中被夹在 (${a.x.toFixed(2)}, ${a.z.toFixed(2)})，地面被夹在 x=${x.x.toFixed(2)}m，空中撞界提示=${airHit}` };
  });

  check('空中被撤销判定：立刻收回能力并迫降，落地后不能再起飞', () => {
    const g = createGame(world, defs);
    const a = g.getCharacter('afei')!;
    g.requestTakeoff('afei'); g.step(.6);
    g.setThiefStatus('afei', false);
    const immediate = { flight: a.flight, forced: a.forcedLanding, alt: a.altitude };
    g.step(.6);
    const denied = g.requestTakeoff('afei');
    g.setThiefStatus('afei', true);
    const restored = g.requestTakeoff('afei');
    const pass = immediate.flight === 'landing' && immediate.forced === true && immediate.alt > world.cruiseAltitude * .8
      && a.flight === 'takeoff' && denied.ok === false && denied.reason === 'not-thief' && restored.ok === true;
    return { pass, detail: `撤销瞬间 ${STATE_LABELS[immediate.flight]}(迫降=${immediate.forced})，落地后起飞=${denied.reason}，恢复判定后可起飞=${restored.ok}` };
  });

  check('任何角色被改判为偷外卖者后都能起飞', () => {
    const g = createGame(world, defs);
    g.setThiefStatus('xiaolin', true);
    const r = g.requestTakeoff('xiaolin');
    g.step(.6);
    const x = g.getCharacter('xiaolin')!;
    const pass = r.ok === true && x.flight === 'flying' && near(x.altitude, world.cruiseAltitude) && x.judgedThief === true;
    return { pass, detail: `小林改判后可起飞=${r.ok}，状态${STATE_LABELS[x.flight]} ${x.altitude.toFixed(1)}m` };
  });

  check('只有偷外卖者在「外卖架」旁落地才算潜行成功', () => {
    const g = createGame(world, defs);
    const a = g.getCharacter('afei')!;
    g.requestTakeoff('afei'); g.step(.6);
    a.x = world.rack.x + 1; a.z = world.rack.z - 1;
    g.requestLand('afei'); g.step(.6);
    const stashEvent = g.drainEvents().some(e => e.type === 'stash');
    const g2 = createGame(world, defs);
    const l = g2.getCharacter('laozhou')!;
    l.x = world.rack.x; l.z = world.rack.z;
    g2.requestTakeoff('laozhou'); g2.step(.8);
    return { pass: a.stashed === true && stashEvent && l.stashed === false && l.flight === 'grounded',
      detail: `阿飞落地潜行成功=${a.stashed}（事件=${stashEvent}），老周无法起飞且未触发=${l.stashed}` };
  });

  check('在围栏正上方迫降会被挪到围栏外侧', () => {
    const g = createGame(world, defs);
    const a = g.getCharacter('afei')!;
    g.requestTakeoff('afei'); g.step(.6);
    a.x = world.fence.x; a.z = midZ;
    g.setThiefStatus('afei', false);
    g.step(.6);
    const outside = a.x <= left + 1e-6 || a.x >= right - 1e-6;
    return { pass: a.flight === 'grounded' && a.altitude === 0 && outside,
      detail: `落地位置 x=${a.x.toFixed(2)}m（围栏占 ${left.toFixed(2)}–${right.toFixed(2)}m），状态${STATE_LABELS[a.flight]}` };
  });

  check('非法状态切换被拒绝：地面不能降落、过渡中不能再切换', () => {
    const g = createGame(world, defs);
    const groundedLand = g.requestLand('afei');
    g.requestTakeoff('afei');
    const twiceTakeoff = g.requestTakeoff('afei');
    const takeoffLand = g.requestLand('afei');
    const busyToggle = g.toggleFlight('afei');
    g.step(.6);
    const flyToggle = g.toggleFlight('afei');
    const pass = groundedLand.ok === false && groundedLand.reason === 'already-grounded'
      && twiceTakeoff.reason === 'busy' && takeoffLand.reason === 'busy' && busyToggle.reason === 'busy'
      && flyToggle.ok === true && g.getCharacter('afei')?.flight === 'landing';
    return { pass, detail: `地面降落=${groundedLand.reason}，起飞中起飞/降落/切换均=${twiceTakeoff.reason}/${takeoffLand.reason}/${busyToggle.reason}，飞行中切换→${STATE_LABELS[g.getCharacter('afei')!.flight]}` };
  });

  return results;
}
