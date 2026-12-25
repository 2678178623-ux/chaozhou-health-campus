import { describe, expect, it } from 'vitest';
import {
  WORLD, DORM_WORLD, DORM_CHARACTER_DEFS, CHARACTER_DEFS, FLIGHT, STATE_LABELS,
  judgeTakeoutThief, canCharacterFly, describeJudgment, createGame, runSelfChecks,
} from '../src/thief-flight';

describe('偷外卖者可以飞行 · 行为判定', () => {
  it('真值表：携带外卖且是赃物才算偷外卖者', () => {
    expect(judgeTakeoutThief({ carriesTakeout: true, takeoutIsStolen: true })).toBe(true);
    expect(judgeTakeoutThief({ carriesTakeout: true, takeoutIsStolen: false })).toBe(false);
    expect(judgeTakeoutThief({ carriesTakeout: false, takeoutIsStolen: true })).toBe(false);
    expect(judgeTakeoutThief({ carriesTakeout: false, takeoutIsStolen: false })).toBe(false);
    expect(judgeTakeoutThief(null)).toBe(false);
  });

  it('飞行能力与判定完全绑定：阿飞可飞，小林与合法骑手老周不可飞', () => {
    for (const world of [WORLD, DORM_WORLD]) {
      const defs = world === WORLD ? CHARACTER_DEFS : DORM_CHARACTER_DEFS;
      const g = createGame(world, defs);
      expect(canCharacterFly(g.getCharacter('afei')!)).toBe(true);
      expect(canCharacterFly(g.getCharacter('xiaolin')!)).toBe(false);
      expect(canCharacterFly(g.getCharacter('laozhou')!)).toBe(false);
      expect(describeJudgment(g.getCharacter('laozhou')!)).toContain('合法订单');
    }
  });
});

describe('偷外卖者可以飞行 · 状态切换', () => {
  it('非偷外卖者起飞被拒绝并产生 deny 事件', () => {
    const g = createGame();
    expect(g.requestTakeoff('xiaolin')).toMatchObject({ ok: false, reason: 'not-thief' });
    expect(g.requestTakeoff('laozhou')).toMatchObject({ ok: false, reason: 'not-thief' });
    g.step(1);
    expect(g.getCharacter('xiaolin')!.flight).toBe(FLIGHT.GROUNDED);
    expect(g.getCharacter('xiaolin')!.altitude).toBe(0);
    expect(g.drainEvents().filter(e => e.type === 'deny')).toHaveLength(2);
  });

  it('起飞高度单调上升并在 0.55s 后收敛到 2.6m', () => {
    const g = createGame();
    const a = g.getCharacter('afei')!;
    expect(g.requestTakeoff('afei').ok).toBe(true);
    let previous = 0;
    for (let i = 0; i < 12; i++) {
      g.step(.05);
      expect(a.altitude).toBeGreaterThanOrEqual(previous);
      previous = a.altitude;
    }
    expect(a.flight).toBe(FLIGHT.FLYING);
    expect(a.altitude).toBeCloseTo(WORLD.cruiseAltitude, 6);
  });

  it('过渡态不接受移动与状态切换，落地后可再次起飞', () => {
    const g = createGame();
    const a = g.getCharacter('afei')!;
    g.requestTakeoff('afei');
    expect(g.requestTakeoff('afei').reason).toBe('busy');
    expect(g.requestLand('afei').reason).toBe('busy');
    expect(g.toggleFlight('afei').reason).toBe('busy');
    const startX = a.x;
    expect(g.moveCharacter('afei', 1, 0, .05).reason).toBe('transitioning');
    expect(a.x).toBe(startX);
    g.step(.6);
    expect(g.requestLand('afei').ok).toBe(true);
    g.step(.6);
    expect(a.flight).toBe(FLIGHT.GROUNDED);
    expect(a.altitude).toBe(0);
    expect(g.requestTakeoff('afei').ok).toBe(true);
  });

  it('空中撤销判定立即迫降，落地后不能再起飞；重新改判后恢复', () => {
    const g = createGame();
    const a = g.getCharacter('afei')!;
    g.requestTakeoff('afei'); g.step(.6);
    g.setThiefStatus('afei', false);
    expect(a.flight).toBe(FLIGHT.LANDING);
    expect(a.forcedLanding).toBe(true);
    expect(g.drainEvents().some(e => e.type === 'forced-landing')).toBe(true);
    g.step(.6);
    expect(a.flight).toBe(FLIGHT.GROUNDED);
    expect(g.requestTakeoff('afei').reason).toBe('not-thief');
    g.setThiefStatus('afei', true);
    expect(g.requestTakeoff('afei').ok).toBe(true);
  });

  it('改判任意角色为偷外卖者后可飞，骑手撤销判定仍保留合法订单', () => {
    const g = createGame();
    g.setThiefStatus('xiaolin', true);
    expect(g.requestTakeoff('xiaolin').ok).toBe(true);
    g.step(.6);
    expect(g.getCharacter('xiaolin')!.flight).toBe(FLIGHT.FLYING);
    g.setThiefStatus('laozhou', false);
    const l = g.getCharacter('laozhou')!;
    expect(l.judgedThief).toBe(false);
    expect(l.carriesTakeout).toBe(true);
    expect(l.takeoutIsStolen).toBe(false);
  });

  it('地面降落与飞行中再起飞均按规则拒绝', () => {
    const g = createGame();
    expect(g.requestLand('afei')).toMatchObject({ ok: false, reason: 'already-grounded' });
    g.requestTakeoff('afei'); g.step(.6);
    expect(g.requestTakeoff('afei')).toMatchObject({ ok: false, reason: 'already-flying' });
    expect(g.toggleFlight('afei').ok).toBe(true);
  });
});

describe('偷外卖者可以飞行 · 活动边界与反馈', () => {
  it('1.25m 矮围栏挡地面、放行飞行', () => {
    for (const world of [WORLD, DORM_WORLD]) {
      const defs = world === WORLD ? CHARACTER_DEFS : DORM_CHARACTER_DEFS;
      const g = createGame(world, defs);
      const a = g.getCharacter('afei')!;
      for (let i = 0; i < 80; i++) { g.moveCharacter('afei', 1, 0, .05); g.step(.05); }
      const left = world.fence.x - world.fence.half - world.groundRadius;
      expect(a.x).toBeCloseTo(left, 6);
      expect(g.drainEvents().some(e => e.type === 'fence-blocked')).toBe(true);
      g.requestTakeoff('afei'); g.step(.6);
      for (let i = 0; i < 40; i++) { g.moveCharacter('afei', 1, 0, .05); g.step(.05); }
      expect(a.x).toBeGreaterThan(world.fence.x + world.fence.half + world.groundRadius + 5);
    }
  });

  it('地面与空中都被夹紧在活动边界内并给出提示', () => {
    const g = createGame(DORM_WORLD, DORM_CHARACTER_DEFS);
    const a = g.getCharacter('afei')!, x = g.getCharacter('xiaolin')!;
    g.requestTakeoff('afei'); g.step(.6);
    g.drainEvents();
    for (let i = 0; i < 220; i++) { g.moveCharacter('afei', 1, -1, .05); g.step(.05); }
    expect(a.x).toBeCloseTo(DORM_WORLD.maxX - DORM_WORLD.airRadius, 6);
    expect(a.z).toBeCloseTo(DORM_WORLD.minZ + DORM_WORLD.airRadius, 6);
    expect(g.drainEvents().some(e => e.type === 'boundary')).toBe(true);
    for (let i = 0; i < 120; i++) { g.moveCharacter('xiaolin', -1, 0, .05); g.step(.05); }
    expect(x.x).toBeCloseTo(DORM_WORLD.minX + DORM_WORLD.groundRadius, 6);
  });

  it('围栏正上方迫降时推到外侧，不卡在围栏里', () => {
    const g = createGame(DORM_WORLD, DORM_CHARACTER_DEFS);
    const a = g.getCharacter('afei')!;
    g.requestTakeoff('afei'); g.step(.6);
    a.x = DORM_WORLD.fence.x; a.z = -275;
    g.setThiefStatus('afei', false);
    g.step(.6);
    const left = DORM_WORLD.fence.x - DORM_WORLD.fence.half - DORM_WORLD.groundRadius;
    const right = DORM_WORLD.fence.x + DORM_WORLD.fence.half + DORM_WORLD.groundRadius;
    expect(a.flight).toBe(FLIGHT.GROUNDED);
    expect(a.x <= left + 1e-6 || a.x >= right - 1e-6).toBe(true);
  });

  it('只有偷外卖者在外卖架旁落地才潜行成功', () => {
    const g = createGame(DORM_WORLD, DORM_CHARACTER_DEFS);
    const a = g.getCharacter('afei')!;
    g.requestTakeoff('afei'); g.step(.6);
    a.x = DORM_WORLD.rack.x + 1; a.z = DORM_WORLD.rack.z - 1;
    g.requestLand('afei'); g.step(.6);
    expect(a.stashed).toBe(true);
    expect(g.drainEvents().some(e => e.type === 'stash')).toBe(true);
    const l = g.getCharacter('laozhou')!;
    l.x = DORM_WORLD.rack.x; l.z = DORM_WORLD.rack.z;
    expect(g.requestTakeoff('laozhou').reason).toBe('not-thief');
    g.step(.8);
    expect(l.stashed).toBe(false);
  });

  it('reset 复原站位、判定与状态', () => {
    const g = createGame();
    g.requestTakeoff('afei'); g.step(.6);
    g.setThiefStatus('afei', false);
    g.reset();
    const a = g.getCharacter('afei')!;
    expect(a.flight).toBe(FLIGHT.GROUNDED);
    expect(a.judgedThief).toBe(true);
    expect(a.x).toBe(CHARACTER_DEFS[0].x);
    expect(a.z).toBe(CHARACTER_DEFS[0].z);
  });

  it('两套场景的内置 12 条自检全部通过', () => {
    for (const [world, defs] of [[WORLD, CHARACTER_DEFS], [DORM_WORLD, DORM_CHARACTER_DEFS]] as const) {
      const results = runSelfChecks(world, defs);
      expect(results).toHaveLength(12);
      expect(results.every(r => r.pass)).toBe(true);
    }
    expect(STATE_LABELS.flying).toBe('飞行中');
  });
});
