import { describe, expect, it } from 'vitest';
import {
  CampusTimeEngine, HOURS_PER_SECOND, SEASONS, YEAR1_WEATHER, calendarAt,
  canStargaze, formatClock, weatherForDay,
} from '../src/campus-time';

const idle = { player: null, onFoot: false };

describe('campus time flow', () => {
  it('advances by speed multiplier and freezes while paused', () => {
    const t = new CampusTimeEngine(9);
    t.tick(30, idle); // 1×: 30 秒 = 1 游戏小时
    expect(t.hour).toBeCloseTo(10, 5);
    t.setSpeed(4);
    t.tick(30, idle);
    expect(t.hour).toBeCloseTo(14, 4);
    t.togglePause();
    const before = t.totalHours;
    t.tick(60, idle);
    expect(t.totalHours).toBe(before);
    t.setSpeed(2); // 调速自动恢复流动
    expect(t.paused).toBe(false);
    t.tick(15, idle);
    expect(t.hour).toBeCloseTo(15, 4);
  });

  it('derives seasons, festival days and dates from the calendar', () => {
    expect(calendarAt(0).season.key).toBe('spring');
    expect(calendarAt(7 * 24).season.key).toBe('summer');
    expect(calendarAt(14 * 24).season.key).toBe('autumn');
    expect(calendarAt(21 * 24).season.key).toBe('winter');
    expect(calendarAt(28 * 24).year).toBe(2);
    expect(calendarAt(6 * 24 + 12).isFestival).toBe(true);
    expect(calendarAt(27 * 24 + 12).season.festival).toBe('冬夜灯火市集');
    expect(SEASONS.map(s => s.sunset)).toEqual([18.5, 19.25, 18, 17.5]);
    expect(SEASONS[3].weights.snow).toBeGreaterThan(SEASONS[0].weights.snow);
  });

  it('refreshes weather deterministically per day and by season', () => {
    expect(weatherForDay(0)).toBe('clear');
    expect(weatherForDay(2)).toBe('rain');
    expect(weatherForDay(21)).toBe('snow');
    expect(weatherForDay(21)).toBe(YEAR1_WEATHER[21]);
    expect(weatherForDay(365)).toBe(weatherForDay(365));
    expect(canStargaze(0)).toBe(true);
    expect(canStargaze(2)).toBe(false);   // 雨夜
    expect(canStargaze(21)).toBe(false);  // 冬夜
    expect(canStargaze(6)).toBe(false);   // 节庆夜
    const t = new CampusTimeEngine(9);
    expect(t.weather).toBe('clear');
    t.manualWeather('snow');
    expect(t.snapshot().weatherOverride).toBe('snow');
    t.advance(16, idle); // 跨过 00:00，天气回到当日自动值
    expect(t.snapshot().weatherOverride).toBeNull();
    expect(t.weather).toBe(weatherForDay(1));
  });

  it('builds a daily event timeline whose sunrise / phases / festival follow the calendar', () => {
    const t = new CampusTimeEngine(9);
    const spring = t.eventsForDay(0);
    expect(spring.find(e => e.id === 'sunrise')?.minute).toBe(360);
    expect(spring.find(e => e.id === 'sunset')?.minute).toBe(1110);
    expect(spring.filter(e => e.kind === 'crowd')).toHaveLength(8);
    expect(spring.find(e => e.id === 'meteor')).toBeTruthy();
    const winterFestival = t.eventsForDay(27);
    expect(winterFestival.find(e => e.id === 'sunrise')?.minute).toBe(420);
    expect(winterFestival.find(e => e.id === 'festival-start')?.detail).toContain('圣诞树');
    expect(winterFestival.find(e => e.id === 'meteor')).toBeUndefined();
    expect(t.findNextEvent()?.minute).toBe(705); // 09:00 之后下一件是 11:45 午间下课
    expect(formatClock(10.5)).toBe('10:30');
  });

  it('fires every minute effect even during a long fast-forward', () => {
    const t = new CampusTimeEngine(9);
    const notices = t.advance(24 * 3, idle);
    expect(t.dayIndex).toBe(3);
    expect(notices.filter(n => n.text.startsWith('新的一天'))).toHaveLength(3);
    expect(notices.filter(n => n.kind === 'crowd').length).toBeGreaterThanOrEqual(24);
    expect(t.logs.length).toBeGreaterThan(20);
  });
});

describe('timed campus quests', () => {
  it('offers 晨读打卡 only in the morning and rewards an on-time arrival', () => {
    const t = new CampusTimeEngine(9);
    expect(t.canAccept('morning-reading')).toBe(true);
    expect(t.acceptQuest('morning-reading')).toBe(true);
    expect(t.snapshot().quests[0].status).toBe('active');
    t.advance(1, idle);
    expect(t.snapshot().quests[0].status).toBe('active');
    t.advance(.5, { player: { x: 145, z: -125 }, onFoot: true });
    const q = t.snapshot().quests[0];
    expect(q.status).toBe('done');
    expect(t.credits).toBe(1);
  });

  it('fails 晨读打卡 at 10:30, even when the clock is fast-forwarded', () => {
    const t = new CampusTimeEngine(9);
    t.acceptQuest('morning-reading');
    const notices = t.advance(1.6, idle);
    expect(t.snapshot().quests[0].status).toBe('failed');
    expect(notices.some(n => n.text.includes('超时'))).toBe(true);
  });

  it('requires a clear night for 山巅观星 and settles done / missed at 22:00', () => {
    const t = new CampusTimeEngine(20.75);
    expect(t.canAccept('night-sky')).toBe(true);
    t.acceptQuest('night-sky');
    t.advance(1.3, { player: { x: -125, z: 96 }, onFoot: true });
    expect(t.snapshot().quests[1].status).toBe('done');
    expect(t.credits).toBe(2);

    const away = new CampusTimeEngine(20.75);
    away.acceptQuest('night-sky');
    away.advance(1.3, { player: { x: 300, z: 300 }, onFoot: true });
    expect(away.snapshot().quests[1].status).toBe('missed');
    expect(away.credits).toBe(0);

    const rainy = new CampusTimeEngine(2 * 24 + 20.75);
    expect(rainy.canAccept('night-sky')).toBe(false);
  });

  it('wait-next-event fast-forwards, pauses, and does not skip quest side effects', () => {
    const t = new CampusTimeEngine(9);
    t.acceptQuest('morning-reading');
    expect(t.findNextEvent()?.minute).toBe(630); // 接取后时刻表新增 10:30 截止
    const out = t.waitNextEvent(idle);
    expect(out.length).toBeGreaterThan(0);
    expect(t.paused).toBe(true);
    expect(t.hour).toBeCloseTo(10.5, 3);
    expect(t.snapshot().quests[0].status).toBe('failed'); // 快进没有跳过结算
    expect(out.some(n => n.text.includes('超时'))).toBe(true);

    t.setPaused(false);
    t.waitNextEvent(idle);
    expect(t.hour).toBeCloseTo(11.75, 3); // 下一件：午间下课
    t.setPaused(false);
    t.skipTo(12 + 1 / 60, idle);
    expect(t.paused).toBe(true);
    expect(t.hour).toBeCloseTo(12 + 1 / 60, 3);
    expect(t.snapshot().nextEvent?.minute).toBeLessThan(1200);
    expect(HOURS_PER_SECOND).toBeCloseTo(1 / 30);
  });
});
