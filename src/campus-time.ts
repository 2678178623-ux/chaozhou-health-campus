/* ============================================================================
   校园时序引擎 · Campus Time Engine
   以「游戏小时」（浮点）为唯一推进单位：速度 / 暂停只改变时间倍率，
   昼夜、季节、天气刷新、人流作息、事件与限时委托全部由时间派生。
   本模块是纯逻辑，不碰 DOM / THREE，方便单测与快进（快进也逐个整数分钟推进，
   不会跳过任何副作用）。
============================================================================ */
import { CROWD_PHASES, crowdPhaseAt, crowdScheduleAt, type CrowdPhaseId } from './campus-crowd';

export type SeasonKey = 'spring' | 'summer' | 'autumn' | 'winter';
export type TimeWeather = 'clear' | 'rain' | 'snow';
export type ClockSpeed = 0.5 | 1 | 2 | 4 | 8;
export type QuestId = 'morning-reading' | 'night-sky';
export type QuestStatus = 'idle' | 'active' | 'done' | 'failed' | 'missed';
export type NoticeKind = 'day' | 'sun' | 'crowd' | 'festival' | 'quest' | 'star' | 'weather' | 'town';

export const TIME_SPEEDS: readonly ClockSpeed[] = [0.5, 1, 2, 4, 8];
/** 1× 速度下：1 秒真实时间 = 2 游戏分钟（一整天 12 分钟）。 */
export const HOURS_PER_SECOND = 1 / 30;
export const SEASON_DAYS = 7;
export const YEAR_DAYS = 28;
export const DAY_HOURS = 24;

export interface SeasonDef {
  key: SeasonKey;
  name: string;
  en: string;
  sunrise: number;
  sunset: number;
  /** 天气权重：季节决定雨/雪概率，跨年之后仍按权重确定性生成。 */
  weights: Record<TimeWeather, number>;
  festival: string;
  festivalNote: string;
  activity: string;
  /** 季节色调（供 environmentPalette 轻微染色，不改变原有昼夜曲线）。 */
  tone: { sky: string; ground: string; fog: string; sun: string; strength: number; sunlight: number };
}

export const SEASONS: readonly SeasonDef[] = [
  {
    key: 'spring', name: '春', en: 'SPRING', sunrise: 6, sunset: 18.5,
    weights: { clear: .62, rain: .38, snow: 0 },
    festival: '春日社团招新', festivalNote: '广场支起社团摊位，迎新的横幅一路挂到牌楼校门', activity: '社团招新',
    tone: { sky: '#dcecf0', ground: '#c2d2a6', fog: '#e2ebdd', sun: '#fff4d6', strength: .13, sunlight: 1.02 },
  },
  {
    key: 'summer', name: '夏', en: 'SUMMER', sunrise: 5.5, sunset: 19.25,
    weights: { clear: .58, rain: .42, snow: 0 },
    festival: '夏夜草坪音乐会', festivalNote: '晚风、萤火与草坪上的合唱，是毕业季的保留节目', activity: '草坪音乐会',
    tone: { sky: '#d9eaf5', ground: '#b6cf8e', fog: '#dfe9e2', sun: '#fff0c0', strength: .14, sunlight: 1.08 },
  },
  {
    key: 'autumn', name: '秋', en: 'AUTUMN', sunrise: 6.33, sunset: 18,
    weights: { clear: .58, rain: .34, snow: .08 },
    festival: '秋日校运会', festivalNote: '运动场与看台灯火通明，跑道旁摆满补给摊', activity: '校运会',
    tone: { sky: '#e8dcc6', ground: '#d8bd82', fog: '#e9ddc2', sun: '#ffdfa2', strength: .17, sunlight: .96 },
  },
  {
    key: 'winter', name: '冬', en: 'WINTER', sunrise: 7, sunset: 17.5,
    weights: { clear: .48, rain: .18, snow: .34 },
    festival: '冬夜灯火市集', festivalNote: '圣诞树与路灯一起亮起，校道变成一条暖黄的灯河', activity: '灯火市集',
    tone: { sky: '#cddcec', ground: '#cfdae2', fog: '#d8e4ee', sun: '#e8f2ff', strength: .2, sunlight: .86 },
  },
];

/** 第一年 28 天经过编排，让开局数日就能看到晴 / 雨 / 雪、四季与节庆。 */
export const YEAR1_WEATHER: readonly TimeWeather[] = [
  'clear', 'clear', 'rain', 'clear', 'rain', 'clear', 'clear',   // 春
  'clear', 'rain', 'clear', 'clear', 'clear', 'rain', 'clear',   // 夏
  'clear', 'clear', 'rain', 'clear', 'snow', 'clear', 'clear',   // 秋
  'snow', 'clear', 'snow', 'clear', 'snow', 'clear', 'snow',     // 冬
];

function hash01(n: number) {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
  x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
}
const mod = (n: number, m: number) => ((n % m) + m) % m;
const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;

export interface CampusCalendar {
  dayIndex: number;
  year: number;
  seasonIndex: number;
  season: SeasonDef;
  dayOfSeason: number;
  isFestival: boolean;
}

export function calendarAt(absHours: number): CampusCalendar {
  const dayIndex = Math.floor((absHours + 1e-9) / DAY_HOURS);
  const dayOfYear = mod(dayIndex, YEAR_DAYS);
  const seasonIndex = Math.floor(dayOfYear / SEASON_DAYS) % 4;
  return {
    dayIndex, year: Math.floor(dayIndex / YEAR_DAYS) + 1, seasonIndex,
    season: SEASONS[seasonIndex], dayOfSeason: dayOfYear % SEASON_DAYS,
    isFestival: dayOfYear % SEASON_DAYS === SEASON_DAYS - 1,
  };
}
export function weatherForDay(dayIndex: number): TimeWeather {
  if (dayIndex >= 0 && dayIndex < YEAR1_WEATHER.length) return YEAR1_WEATHER[dayIndex];
  const weights = calendarAt(dayIndex * DAY_HOURS).season.weights;
  const r = hash01(dayIndex * 7919 + 31);
  let acc = 0;
  for (const kind of ['clear', 'rain', 'snow'] as const) {
    const p = weights[kind];
    if (!p) continue;
    acc += p;
    if (r < acc) return kind;
  }
  return 'clear';
}
export function canStargaze(dayIndex: number): boolean {
  const cal = calendarAt(dayIndex * DAY_HOURS);
  return weatherForDay(dayIndex) === 'clear' && cal.season.key !== 'winter' && !cal.isFestival;
}
export function formatClock(hour: number) {
  const minutes = Math.round(mod(Number.isFinite(hour) ? hour : 12, 24) * 60) % 1440;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}
export function formatCountdown(hours: number) {
  const total = Math.max(0, Math.ceil(hours * 60));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** 校园作息阶段起点（分钟），与 campus-crowd 的八段铃声边界一致。 */
export const PHASE_STARTS: readonly { id: CrowdPhaseId; minute: number }[] = [
  { id: 'morning-arrival', minute: 390 }, { id: 'morning-class', minute: 510 },
  { id: 'lunch', minute: 705 }, { id: 'afternoon-arrival', minute: 835 },
  { id: 'afternoon-class', minute: 870 }, { id: 'evening-rush', minute: 1040 },
  { id: 'evening-study', minute: 1150 }, { id: 'late-night', minute: 1350 },
];

export interface TimeEvent {
  id: string;
  minute: number;
  abs: number;            // 绝对小时
  title: string;
  detail: string;
  kind: NoticeKind;
}
export interface TimeNotice extends TimeEvent { text: string; }
export interface TimeLog { abs: number; text: string; kind: NoticeKind; }
export interface QuestProgress {
  /** 角色漫游时的世界坐标（x, z）；非漫游状态为 null。 */
  player: { x: number; z: number } | null;
  onFoot: boolean;
}
export interface QuestView {
  id: QuestId; title: string; status: QuestStatus;
  objective: string; hint: string; deadline: number; remaining: number;
  reward: number; zone: { x: number; z: number; radius: number; name: string };
}

export const QUESTS: Record<QuestId, { title: string; objective: string; zone: { x: number; z: number; radius: number; name: string }; reward: number; deadlineHour: number; offerFrom: number; offerTo: number }> = {
  'morning-reading': {
    title: '晨读打卡', objective: '10:30 前走到图书馆前广场完成晨读打卡',
    zone: { x: 145, z: -125, radius: 30, name: '图书馆前广场' },
    reward: 1, deadlineHour: 10.5, offerFrom: 6.5, offerTo: 9.5,
  },
  'night-sky': {
    title: '山巅观星', objective: '22:00 流星雨前留在景观山，与同学一起看星空',
    zone: { x: -125, z: 96, radius: 34, name: '景观山' },
    reward: 2, deadlineHour: 22, offerFrom: 20.5, offerTo: 22,
  },
};

export interface TimeSnapshot {
  totalHours: number;
  hour: number;
  clock: string;
  calendar: CampusCalendar;
  weather: TimeWeather;
  weatherAuto: TimeWeather;
  weatherOverride: TimeWeather | null;
  tomorrow: TimeWeather;
  speed: ClockSpeed;
  paused: boolean;
  credits: number;
  crowd: { id: CrowdPhaseId; label: string; period: string; summary: string; intensity: number; target: number };
  festivalActive: boolean;
  quests: QuestView[];
  events: TimeEvent[];
  nextEvent: TimeEvent | null;
  logs: TimeLog[];
}

interface QuestState { status: QuestStatus; acceptedDay: number; deadline: number; completed: number; }

/** 以固定小步长推进；所有跨分钟副作用都在这里按因果顺序发生。 */
export class CampusTimeEngine {
  totalHours: number;
  speed: ClockSpeed = 1;
  paused = false;
  credits = 0;
  weatherOverride: TimeWeather | null = null;
  readonly logs: TimeLog[] = [];
  private quests: Record<QuestId, QuestState> = {
    'morning-reading': { status: 'idle', acceptedDay: -1, deadline: 0, completed: 0 },
    'night-sky': { status: 'idle', acceptedDay: -1, deadline: 0, completed: 0 },
  };
  private lastQuestCheck = -1;

  constructor(startHours = 9, speed: ClockSpeed = 1) {
    this.totalHours = startHours;
    this.speed = speed;
    this.log(`第 1 年 · 春季 第 1 天 · 晴，校园时序开始流动。`, 'day', startHours);
  }

  get dayIndex() { return Math.floor((this.totalHours + 1e-9) / DAY_HOURS); }
  private get calendar() { return calendarAt(this.totalHours); }
  get hour() { return mod(this.totalHours, DAY_HOURS); }
  get weather(): TimeWeather { return this.weatherOverride ?? weatherForDay(this.dayIndex); }
  private log(text: string, kind: NoticeKind, abs = this.totalHours) {
    this.logs.push({ abs, text, kind });
    if (this.logs.length > 120) this.logs.shift();
  }
  private notice(ev: TimeEvent, text: string): TimeNotice {
    this.log(text, ev.kind, ev.abs);
    return { ...ev, text };
  }

  /** 某一天的事件时刻表：由日历 / 季节 / 天气 / 节庆 / 委托状态即时生成（每日刷新）。 */
  eventsForDay(dayIndex: number): TimeEvent[] {
    const cal = calendarAt(dayIndex * DAY_HOURS);
    const s = cal.season;
    const weather = weatherForDay(dayIndex);
    const star = canStargaze(dayIndex);
    const ev: TimeEvent[] = [];
    const add = (minute: number, id: string, title: string, detail: string, kind: NoticeKind) => {
      ev.push({ id, minute, abs: dayIndex * DAY_HOURS + minute / 60, title, detail, kind });
    };
    add(0, 'day', '日期刷新', `第 ${cal.year} 年 · ${s.name}季 第 ${cal.dayOfSeason + 1} 天 · ${weatherName(weather)}`, 'day');
    add(Math.round(s.sunrise * 60), 'sunrise', '日出', '晨光越过教学楼，路灯次第熄灭', 'sun');
    add(Math.round(s.sunset * 60), 'sunset', '日落', '暮色降临，窗灯与校道路灯亮起', 'sun');
    for (const p of PHASE_STARTS) {
      const phase = CROWD_PHASES[p.id];
      add(p.minute, 'crowd-' + p.id, '作息 · ' + phase.label, phase.period, 'crowd');
    }
    if (cal.isFestival) {
      add(1080, 'festival-start', s.festival + '开始', s.festivalNote, 'festival');
      add(1200, 'festival-peak', '夜色高潮', '广场灯光与人群一起亮起来', 'festival');
      add(1320, 'festival-end', '活动落幕', '人群散去，校园重归安静', 'festival');
    }
    if (star) add(1320, 'meteor', '流星雨', '景观山上空可见流星划过（晴朗无云的夜晚）', 'star');
    if (this.quests['morning-reading'].status === 'active' && Math.floor(this.quests['morning-reading'].deadline / DAY_HOURS) === dayIndex) {
      add(630, 'reading-deadline', '晨读打卡 · 截止', '10:30 之后图书馆的晨读席就收了', 'quest');
    }
    if (this.quests['night-sky'].status === 'active' && Math.floor(this.quests['night-sky'].deadline / DAY_HOURS) === dayIndex) {
      add(1320, 'sky-deadline', '山巅观星 · 约定时刻', '22:00 前留在景观山', 'quest');
    }
    return ev.sort((a, b) => a.minute - b.minute);
  }

  findNextEvent(from = this.totalHours): TimeEvent | null {
    const start = Math.floor((from + 1e-7) / DAY_HOURS);
    for (let off = 0; off <= 2; off++) {
      for (const e of this.eventsForDay(start + off)) {
        if (e.abs > from + 1e-4) return e;
      }
    }
    return null;
  }

  /** 每秒调用：速度 / 暂停只改变时间倍率。 */
  tick(seconds: number, progress: QuestProgress): TimeNotice[] {
    if (this.paused || !(seconds > 0)) return [];
    return this.advance(seconds * HOURS_PER_SECOND * this.speed, progress);
  }

  /** 快进（等待 / 点击时刻表）也逐个整数分钟推进，绝不跳过副作用。 */
  advance(hours: number, progress: QuestProgress): TimeNotice[] {
    const notices: TimeNotice[] = [];
    if (!(hours > 0)) return notices;
    let guard = 0;
    const stepMax = 1 / 60; // 1 游戏分钟
    let remaining = hours;
    while (remaining > 1e-9 && guard++ < 200000) {
      const step = Math.min(stepMax, remaining);
      const before = this.totalHours;
      this.totalHours += step;
      remaining -= step;
      const fromMinute = Math.floor(before * 60 + 1e-7) + 1;
      const toMinute = Math.floor(this.totalHours * 60 + 1e-7);
      for (let minute = fromMinute; minute <= toMinute; minute++) {
        const day = Math.floor(minute / 1440), m = minute - day * 1440;
        const evs = this.eventsForDay(day).filter(e => e.minute === m);
        for (const ev of evs) notices.push(...this.fireEvent(ev, progress, day));
      }
      this.checkQuests(progress);
    }
    return notices;
  }

  private fireEvent(ev: TimeEvent, progress: QuestProgress, day: number): TimeNotice[] {
    const out: TimeNotice[] = [];
    const cal = calendarAt(ev.abs);
    const weather = weatherForDay(day);
    if (ev.id === 'day') {
      this.weatherOverride = null;
      for (const q of Object.values(this.quests)) q.status = 'idle';
      out.push(this.notice(ev, `新的一天：第 ${cal.year} 年 · ${cal.season.name}季 第 ${cal.dayOfSeason + 1} 天 · ${weatherName(weather)}，委托与事件已刷新。`));
      if (cal.isFestival) out.push(this.notice(ev, `今天是${cal.season.festival}：18:00 起校园有活动，20:00 进入高潮。`));
      if (weather === 'rain') out.push(this.notice(ev, '雨天联动：同学改走连廊，校道人流变稀，天空转为灰蓝。'));
      if (weather === 'snow') out.push(this.notice(ev, '雪天联动：屋顶与地面覆雪，路灯在雪雾里晕开。'));
    } else if (ev.id === 'sunrise') out.push(this.notice(ev, `日出 · ${ev.detail}（${cal.season.name}季日出 ${formatClock(cal.season.sunrise)}）`));
    else if (ev.id === 'sunset') out.push(this.notice(ev, `日落 · ${ev.detail}`));
    else if (ev.kind === 'crowd') {
      const phase = CROWD_PHASES[ev.id.slice(6) as CrowdPhaseId];
      out.push(this.notice(ev, `作息切换 · ${phase.label}：${phase.summary}`));
    } else if (ev.id === 'festival-start') out.push(this.notice(ev, `${cal.season.festival}开始！${cal.season.festivalNote}。`));
    else if (ev.id === 'festival-peak') out.push(this.notice(ev, '夜色高潮 · 广场与校道的灯火亮到最盛。'));
    else if (ev.id === 'festival-end') out.push(this.notice(ev, `${cal.season.festival}落幕，人群散去。`));
    else if (ev.id === 'meteor') {
      out.push(this.notice(ev, '流星雨 · 夜空被银线划亮，景观山上响起轻轻的惊叹。'));
      const q = this.quests['night-sky'];
      const near = this.inZone('night-sky', progress);
      if (q.status === 'active' && q.acceptedDay === day) {
        if (near) {
          q.status = 'done'; q.completed++; this.credits += QUESTS['night-sky'].reward;
          out.push(this.notice(ev, `山巅观星 · 完成！你如约守在景观山。+${QUESTS['night-sky'].reward} 时光印记`));
        } else {
          q.status = 'missed';
          out.push(this.notice(ev, '山巅观星 · 错过。22:00 的流星雨没有等人。'));
        }
      } else if (near) {
        this.credits += 1;
        out.push(this.notice(ev, '你恰好在景观山目睹流星雨，悄悄许下心愿。+1 时光印记'));
      }
    } else if (ev.id === 'reading-deadline') {
      const q = this.quests['morning-reading'];
      if (q.status === 'active' && q.acceptedDay === day) {
        q.status = 'failed';
        out.push(this.notice(ev, '晨读打卡 · 超时。10:30 已过，图书馆的晨读席收了。'));
      }
    } else if (ev.id === 'sky-deadline') {
      const q = this.quests['night-sky'];
      if (q.status !== 'done' && q.status !== 'missed' && q.acceptedDay === day) {
        q.status = 'missed';
        out.push(this.notice(ev, '山巅观星 · 错过。22:00 已到，你没能在景观山赴约。'));
      }
    }
    return out;
  }

  private inZone(id: QuestId, progress: QuestProgress): boolean {
    if (!progress.player || !progress.onFoot) return false;
    const z = QUESTS[id].zone;
    return Math.hypot(progress.player.x - z.x, progress.player.z - z.z) <= z.radius;
  }

  /** 委托的接取、按时完成与超时失败。 */
  private checkQuests(progress: QuestProgress) {
    // 同一分钟内只结算一次，避免重复奖励。
    const minuteKey = Math.floor(this.totalHours * 60);
    if (minuteKey === this.lastQuestCheck) return;
    this.lastQuestCheck = minuteKey;
    const q = this.quests['morning-reading'];
    if (q.status === 'active') {
      if (this.inZone('morning-reading', progress) && this.totalHours <= q.deadline + 1e-6) {
        q.status = 'done'; q.completed++; this.credits += QUESTS['morning-reading'].reward;
        this.log(`晨读打卡 · 完成！准时抵达图书馆前广场。+${QUESTS['morning-reading'].reward} 时光印记`, 'quest');
      } else if (this.totalHours > q.deadline + 1e-6) {
        q.status = 'failed';
        this.log('晨读打卡 · 超时。10:30 已过，晨读席收了。', 'quest');
      }
    }
  }

  canAccept(id: QuestId): boolean {
    const q = this.quests[id], def = QUESTS[id], day = this.dayIndex;
    if (q.status !== 'idle') return false;
    if (this.hour < def.offerFrom || this.hour >= def.offerTo) return false;
    if (id === 'night-sky' && !canStargaze(day)) return false;
    return true;
  }
  acceptQuest(id: QuestId): boolean {
    if (!this.canAccept(id)) return false;
    const q = this.quests[id], def = QUESTS[id];
    q.status = 'active'; q.acceptedDay = this.dayIndex;
    q.deadline = this.dayIndex * DAY_HOURS + def.deadlineHour;
    this.log(`接下限时委托「${def.title}」：${def.objective}。`, 'quest');
    return true;
  }

  setSpeed(speed: ClockSpeed) {
    if (!TIME_SPEEDS.includes(speed)) return;
    this.speed = speed;
    this.paused = false;
  }
  togglePause() { this.paused = !this.paused; }
  setPaused(v: boolean) { this.paused = v; }
  /** 现有时间滑杆 / 白天夕阳夜晚按钮：只改当天时刻，不触发事件。 */
  manualHour(hour: number) {
    this.totalHours = this.dayIndex * DAY_HOURS + clamp(Number.isFinite(hour) ? hour : 12, 0, 23.999);
    this.lastQuestCheck = -1;
  }
  manualWeather(weather: TimeWeather | null) { this.weatherOverride = weather; }

  /** 等待至下一事件：按固定步长快进，然后自动暂停把时间交还给玩家。 */
  waitNextEvent(progress: QuestProgress): TimeNotice[] {
    const ev = this.findNextEvent();
    if (!ev) return [];
    const out = this.advance(ev.abs - this.totalHours, progress);
    this.paused = true;
    out.push(...this.pendingNotice(`等待至 ${formatClock(ev.abs)} · ${ev.title}`, '时间已暂停，按空格继续', 'day', ev.abs));
    return out;
  }
  skipTo(abs: number, progress: QuestProgress): TimeNotice[] {
    if (!(abs > this.totalHours + 1e-4)) return [];
    const ev = this.eventsForDay(Math.floor(abs / DAY_HOURS)).find(e => Math.abs(e.abs - abs) < 1e-4);
    const out = this.advance(abs - this.totalHours, progress);
    this.paused = true;
    out.push(...this.pendingNotice(`等待至 ${formatClock(abs)} · ${ev?.title ?? '指定时刻'}`, '时间已暂停，按空格继续', 'day', abs));
    return out;
  }
  private pendingNotice(title: string, text: string, kind: NoticeKind, abs: number): TimeNotice[] {
    this.log(`${title} · ${text}`, kind, abs);
    return [{
      id: 'wait', minute: Math.round(mod(abs, DAY_HOURS) * 60), abs, title, detail: text, kind, text: `${title} · ${text}`,
    }];
  }

  questView(id: QuestId): QuestView {
    const q = this.quests[id], def = QUESTS[id];
    return {
      id, title: def.title, status: q.status, objective: def.objective,
      hint: q.status === 'active'
        ? (id === 'morning-reading' ? `去${def.zone.name}（图书馆前广场）打卡` : `22:00 前留在${def.zone.name}，别走开`)
        : statusLabel(q.status),
      deadline: q.deadline, remaining: Math.max(0, q.deadline - this.totalHours),
      reward: def.reward, zone: def.zone,
    };
  }

  snapshot(): TimeSnapshot {
    const cal = this.calendar;
    const schedule = crowdScheduleAt(this.hour);
    const phase = CROWD_PHASES[crowdPhaseAt(this.hour)];
    const events = this.eventsForDay(cal.dayIndex);
    return {
      totalHours: this.totalHours, hour: this.hour, clock: formatClock(this.hour),
      calendar: cal, weather: this.weather, weatherAuto: weatherForDay(cal.dayIndex),
      weatherOverride: this.weatherOverride, tomorrow: weatherForDay(cal.dayIndex + 1),
      speed: this.speed, paused: this.paused, credits: this.credits,
      crowd: { id: phase.id, label: phase.label, period: phase.period, summary: phase.summary,
        intensity: schedule.intensity, target: schedule.target.total },
      festivalActive: cal.isFestival && this.hour >= 18 && this.hour < 22,
      quests: (Object.keys(QUESTS) as QuestId[]).map(id => this.questView(id)),
      events, nextEvent: this.findNextEvent(), logs: this.logs,
    };
  }
}

export function weatherName(weather: TimeWeather) {
  return weather === 'clear' ? '晴' : weather === 'rain' ? '雨' : '雪';
}
export function statusLabel(status: QuestStatus) {
  return ({ idle: '未接取', active: '进行中', done: '已完成', failed: '已超时', missed: '已错过' })[status];
}
