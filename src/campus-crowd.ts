import * as THREE from 'three';
import { playCampusEffect } from './campus-audio';
import type { CombatEvent, CombatSource } from './combat-types';
import { sampleWalkingRoute, type WalkingRoute } from './pedestrians';
import { removeTrafficAgent, trafficAvoidanceSpeed, upsertTrafficAgent } from './traffic-awareness';
import { campusCollisionWorld } from './campus-colliders';
import { resolveAgainstCircles, trafficAgentCircles } from './actor-collision';
import type { DynamicCircle } from './collision';

/**
 * 校园人流与可交互人群。
 *
 * - 人物全部由 8 个 InstancedMesh 绘制（躯干 / 头 / 头发 / 手臂 / 腿 / 书包 / 帽子 / 影子），
 *   58 人的峰值人流也只占 8 次 draw call；所有几何体与材质全场景共享。
 * - 课程表由校园时刻驱动：上学、上课、午饭、午后返校、下午课、傍晚下课、晚自习、深夜各有
 *   不同的角色人数、路线权重、目的地流向、步行速度与停留点权重。
 * - 拳头与武器命中会带来伤害、闪白、硬直、击退、倒地恢复、粒子与 HUD 事件。
 */

export type CrowdRole = 'classmate' | 'pedestrian' | 'staff';
export type CrowdZone = 'gates' | 'teaching' | 'canteen' | 'library' | 'dorm' | 'sports';
export type CrowdPhaseId =
  | 'morning-arrival'
  | 'morning-class'
  | 'lunch'
  | 'afternoon-arrival'
  | 'afternoon-class'
  | 'evening-rush'
  | 'evening-study'
  | 'late-night';
export type CrowdScheduleId = CrowdPhaseId | 'none';
export type CrowdMode = 'walker' | 'idler';

export type RoleCounts = Record<CrowdRole, number>;
export type CrowdTotals = { classmates: number; pedestrians: number; staff: number; total: number };

export interface CrowdPhaseSpec {
  id: CrowdPhaseId;
  /** 时段名称，例如「午间下课」。 */
  label: string;
  /** 一句节奏提示，例如「下课 · 午餐高峰」。 */
  period: string;
  summary: string;
  flow: { from: CrowdZone[]; to: CrowdZone[] };
  routeBias: Record<CrowdZone, number>;
  hubBias: Record<CrowdZone, number>;
  /** 各角色当前活跃人数中，停留在广场 / 门口聊天的比例（其余沿路行走）。 */
  idleRatio: RoleCounts;
  speedScale: number;
  /** 上课时段偶有赶路的同学：按概率额外提速。 */
  hurry: number;
}

export interface CrowdSchedule extends CrowdPhaseSpec {
  /** 0–24 的归一化时刻。 */
  hour: number;
  /** 最近的 5 分钟刻度，例如 12:00。 */
  clock: string;
  /** 当前目标人数（已按桌面 / 移动端缩放并取整）。 */
  target: CrowdTotals;
  /** 当前目标人数相对全天峰值的比例（0–1）。 */
  intensity: number;
  /** 全天峰值人数，用于 HUD 人流条。 */
  peak: number;
  mobile: boolean;
}

export interface CrowdNearby {
  id: string;
  name: string;
  role: CrowdRole;
  roleLabel: string;
  detail: string;
  distance: number;
  hp: number;
  maxHp: number;
  downed: boolean;
  downLeft: number;
  /** 是否处于拳头的命中锥内。 */
  canPunch: boolean;
}

export interface CrowdView {
  schedule: {
    id: CrowdScheduleId;
    label: string;
    period: string;
    summary: string;
    clock: string;
    intensity: number;
    peak: number;
    flow: { from: CrowdZone[]; to: CrowdZone[] };
    target: CrowdTotals;
    active: CrowdTotals;
  };
  nearby: CrowdNearby | null;
}

export type CrowdCombatEvent = CombatEvent & { distance?: number };

export interface CrowdActorState {
  id: string;
  name: string;
  role: CrowdRole;
  roleLabel: string;
  detail: string;
  mode: CrowdMode;
  zone: CrowdZone;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  hp: number;
  maxHp: number;
  downed: boolean;
  downLeft: number;
  /** 0 站立 → 1 完全倒地；用于断言倒地动画确实发生。 */
  tilt: number;
  active: boolean;
}

const ZONES: CrowdZone[] = ['gates', 'teaching', 'canteen', 'library', 'dorm', 'sports'];
const ROLES: CrowdRole[] = ['classmate', 'pedestrian', 'staff'];
const DESKTOP_CAPACITY: RoleCounts = { classmate: 36, pedestrian: 14, staff: 8 };
const MOBILE_CAPACITY: RoleCounts = { classmate: 22, pedestrian: 8, staff: 5 };
const MOBILE_SCALE = .6;
const TAU = Math.PI * 2;

function zoneWeights(values: Partial<Record<CrowdZone, number>>): Record<CrowdZone, number> {
  return { gates: 0, teaching: 0, canteen: 0, library: 0, dorm: 0, sports: 0, ...values };
}

function roleRatios(classmate: number, pedestrian: number, staff: number): RoleCounts {
  return { classmate, pedestrian, staff };
}

/** 全天人数关键帧：[分钟, 同学, 行人, 教职工 NPC]。 */
const COUNT_KEYS: readonly [number, number, number, number][] = [
  [0, 2, 2, 2],
  [390, 2, 2, 2],
  [420, 10, 5, 3],
  [465, 30, 10, 6],
  [505, 32, 11, 6],
  [520, 7, 5, 6],
  [690, 7, 5, 5],
  [705, 22, 8, 6],
  [715, 34, 12, 7],
  [755, 32, 11, 6],
  [795, 20, 8, 5],
  [830, 12, 6, 4],
  [850, 28, 10, 5],
  [865, 30, 10, 5],
  [880, 7, 5, 6],
  [1025, 8, 5, 6],
  [1045, 32, 12, 6],
  [1110, 24, 11, 5],
  [1150, 13, 7, 4],
  [1260, 11, 6, 4],
  [1345, 12, 6, 3],
  [1355, 3, 2, 2],
  [1440, 2, 2, 2],
];

export const CROWD_PHASES: Record<CrowdPhaseId, CrowdPhaseSpec> = {
  'morning-arrival': {
    id: 'morning-arrival', label: '早晨返校', period: '上学高峰',
    summary: '同学们从牌楼校门、校名石和宿舍区走向教学楼，书包与早餐是清晨的主角。',
    flow: { from: ['gates', 'dorm', 'canteen'], to: ['teaching', 'library'] },
    routeBias: zoneWeights({ gates: 2.6, teaching: 2.6, dorm: 2.2, canteen: 1.2, library: 1.2, sports: .5 }),
    hubBias: zoneWeights({ gates: 2.4, teaching: 2.0, canteen: 1.2, library: 1.0, dorm: .7, sports: .25 }),
    idleRatio: roleRatios(.08, .2, .75), speedScale: 1.06, hurry: .32,
  },
  'morning-class': {
    id: 'morning-class', label: '上午上课', period: '上课中 · 校园安静',
    summary: '上课铃响过，校道安静下来；只有零星赶路的同学和值班老师、保安。',
    flow: { from: ['dorm', 'gates', 'canteen'], to: ['teaching', 'library'] },
    routeBias: zoneWeights({ gates: .9, teaching: 3.4, dorm: 1.0, canteen: 1.0, library: 2.2, sports: .5 }),
    hubBias: zoneWeights({ gates: 1.6, teaching: 3.0, canteen: 1.4, library: 2.4, dorm: .5, sports: .2 }),
    idleRatio: roleRatios(0, .05, .86), speedScale: 1.2, hurry: .72,
  },
  lunch: {
    id: 'lunch', label: '午间下课', period: '下课 · 午餐高峰',
    summary: '下课铃响，教学楼和实训楼涌出人流，第一、第二食堂与宿舍区最热闹。',
    flow: { from: ['teaching', 'library', 'gates'], to: ['canteen', 'dorm'] },
    routeBias: zoneWeights({ gates: .7, teaching: 2.4, dorm: 2.2, canteen: 3.4, library: 1.2, sports: .5 }),
    hubBias: zoneWeights({ gates: .6, teaching: 1.2, canteen: 4.2, library: 1.5, dorm: 1.5, sports: .6 }),
    idleRatio: roleRatios(.34, .28, .66), speedScale: 1.04, hurry: .08,
  },
  'afternoon-arrival': {
    id: 'afternoon-arrival', label: '午后返校', period: '午后上课前',
    summary: '宿舍区、食堂和校门迎来下午上课的人流，大家三三两两往教学区赶。',
    flow: { from: ['dorm', 'canteen', 'gates'], to: ['teaching', 'canteen'] },
    routeBias: zoneWeights({ gates: 1.0, teaching: 3.0, dorm: 2.4, canteen: 2.0, library: 1.2, sports: .5 }),
    hubBias: zoneWeights({ gates: .9, teaching: 2.2, canteen: 2.0, library: 1.4, dorm: 1.0, sports: .3 }),
    idleRatio: roleRatios(.1, .2, .75), speedScale: 1.06, hurry: .36,
  },
  'afternoon-class': {
    id: 'afternoon-class', label: '下午上课', period: '上课中 · 实训与自习',
    summary: '下午的课开始了，实训楼与图书馆附近只剩少量人影，操场边有体育课的学生。',
    flow: { from: ['dorm', 'canteen'], to: ['teaching', 'library', 'sports'] },
    routeBias: zoneWeights({ gates: .8, teaching: 3.0, dorm: 1.0, canteen: 1.0, library: 2.4, sports: 1.2 }),
    hubBias: zoneWeights({ gates: 1.4, teaching: 2.8, canteen: 1.4, library: 2.6, dorm: .5, sports: .8 }),
    idleRatio: roleRatios(0, .05, .86), speedScale: 1.18, hurry: .68,
  },
  'evening-rush': {
    id: 'evening-rush', label: '傍晚下课', period: '下课 · 社团与运动',
    summary: '放学啦！人流从教学区散向食堂、球场和宿舍，是一天里最有活力的时段。',
    flow: { from: ['teaching', 'library'], to: ['canteen', 'sports', 'dorm'] },
    routeBias: zoneWeights({ gates: .8, teaching: 2.0, dorm: 2.0, canteen: 2.8, library: 1.2, sports: 2.6 }),
    hubBias: zoneWeights({ gates: .6, teaching: .8, canteen: 2.6, library: 1.2, dorm: 1.4, sports: 3.0 }),
    idleRatio: roleRatios(.36, .32, .56), speedScale: 1.02, hurry: .06,
  },
  'evening-study': {
    id: 'evening-study', label: '晚自习', period: '晚自习 · 灯火校园',
    summary: '图书馆和自习教室亮着灯，校道上只有三两人影，晚风把脚步吹得很慢。',
    flow: { from: ['canteen', 'sports', 'dorm'], to: ['library', 'teaching'] },
    routeBias: zoneWeights({ gates: .6, teaching: 2.2, dorm: 1.4, canteen: 1.4, library: 3.4, sports: 1.0 }),
    hubBias: zoneWeights({ gates: 1.3, teaching: 1.8, canteen: 1.4, library: 4.2, dorm: 1.3, sports: .6 }),
    idleRatio: roleRatios(.26, .22, .78), speedScale: .88, hurry: 0,
  },
  'late-night': {
    id: 'late-night', label: '深夜静谧', period: '深夜 · 校园安睡',
    summary: '夜深了，只剩值班保安、宿管和晚归的人，零星脚步沿着宿舍与校门的路灯移动。',
    flow: { from: ['library', 'teaching'], to: ['dorm', 'gates'] },
    routeBias: zoneWeights({ gates: 2.0, teaching: .8, dorm: 2.8, canteen: 1.0, library: 1.0, sports: .5 }),
    hubBias: zoneWeights({ gates: 2.8, teaching: .5, canteen: 1.2, library: .8, dorm: 3.0, sports: .3 }),
    idleRatio: roleRatios(.3, .5, .95), speedScale: .82, hurry: 0,
  },
};

/** 当前时刻属于哪个校园作息阶段（按分钟判断，边界与校园铃声一致）。 */
export function crowdPhaseAt(hour: number): CrowdPhaseId {
  const minutes = THREE.MathUtils.euclideanModulo(Number.isFinite(hour) ? hour : 12, 24) * 60;
  if (minutes >= 390 && minutes < 510) return 'morning-arrival';
  if (minutes >= 510 && minutes < 705) return 'morning-class';
  if (minutes >= 705 && minutes < 835) return 'lunch';
  if (minutes >= 835 && minutes < 870) return 'afternoon-arrival';
  if (minutes >= 870 && minutes < 1040) return 'afternoon-class';
  if (minutes >= 1040 && minutes < 1150) return 'evening-rush';
  if (minutes >= 1150 && minutes < 1350) return 'evening-study';
  return 'late-night';
}

function scaledCounts(classmate: number, pedestrian: number, staff: number, mobile: boolean): RoleCounts {
  const cap = mobile ? MOBILE_CAPACITY : DESKTOP_CAPACITY;
  const factor = mobile ? MOBILE_SCALE : 1;
  return {
    classmate: Math.min(cap.classmate, Math.max(0, Math.round(classmate * factor))),
    pedestrian: Math.min(cap.pedestrian, Math.max(0, Math.round(pedestrian * factor))),
    staff: Math.min(cap.staff, Math.max(0, Math.round(staff * factor))),
  };
}

function totals(counts: RoleCounts): CrowdTotals {
  return {
    classmates: counts.classmate,
    pedestrians: counts.pedestrian,
    staff: counts.staff,
    total: counts.classmate + counts.pedestrian + counts.staff,
  };
}

const PEAK_DESKTOP = totals(scaledCounts(34, 12, 7, false)).total;
const PEAK_MOBILE = totals(scaledCounts(34, 12, 7, true)).total;

function clockLabel(minutes: number) {
  const rounded = (Math.round(minutes / 5) * 5) % 1440;
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** 根据校园时刻（0–24）给出当下的人流目标、阶段摘要、路线与停留点偏好。 */
export function crowdScheduleAt(hour: number, mobile = false): CrowdSchedule {
  const normalized = THREE.MathUtils.euclideanModulo(Number.isFinite(hour) ? hour : 12, 24);
  const minutes = normalized * 60;
  let a = COUNT_KEYS[0], b = COUNT_KEYS[COUNT_KEYS.length - 1];
  for (let i = 1; i < COUNT_KEYS.length; i++) {
    if (minutes <= COUNT_KEYS[i][0]) { a = COUNT_KEYS[i - 1]; b = COUNT_KEYS[i]; break; }
  }
  const span = Math.max(1, b[0] - a[0]);
  const t = THREE.MathUtils.clamp((minutes - a[0]) / span, 0, 1);
  const counts = scaledCounts(
    THREE.MathUtils.lerp(a[1], b[1], t),
    THREE.MathUtils.lerp(a[2], b[2], t),
    THREE.MathUtils.lerp(a[3], b[3], t),
    mobile,
  );
  const target = totals(counts);
  const peak = mobile ? PEAK_MOBILE : PEAK_DESKTOP;
  const phase = CROWD_PHASES[crowdPhaseAt(normalized)];
  return {
    ...phase,
    hour: normalized,
    clock: clockLabel(minutes),
    target,
    intensity: peak > 0 ? THREE.MathUtils.clamp(target.total / peak, 0, 1) : 0,
    peak,
    mobile,
  };
}

type Hub = { id: string; name: string; zone: CrowdZone; x: number; z: number; rx: number; rz: number };

/** 人流停留点，均放在建筑外侧的广场、校门或食堂门前，带椭圆散布范围避免走进墙体。 */
const HUBS: Hub[] = [
  { id: 'main-gate', name: '牌楼校门', zone: 'gates', x: 357, z: -135, rx: 2.6, rz: 12 },
  { id: 'stone-gate', name: '校名石校门', zone: 'gates', x: -264, z: 341, rx: 10, rz: 3 },
  { id: 'library', name: '图书馆前广场', zone: 'library', x: 151, z: -126, rx: 10, rz: 13 },
  { id: 'teaching', name: '教学楼前', zone: 'teaching', x: -105, z: -85, rx: 24, rz: 6 },
  { id: 'training', name: '实训楼前', zone: 'teaching', x: 234, z: -109, rx: 16, rz: 3.6 },
  { id: 'canteen-1', name: '第一食堂门口', zone: 'canteen', x: 8, z: -171, rx: 15, rz: 4 },
  { id: 'canteen-2', name: '第二食堂门口', zone: 'canteen', x: 192, z: -356, rx: 4.4, rz: 14 },
  { id: 'dorm-west', name: '学生宿舍④', zone: 'dorm', x: -58, z: -269, rx: 5, rz: 11 },
  { id: 'dorm-square', name: '宿舍区广场', zone: 'dorm', x: 8, z: -313, rx: 19, rz: 4 },
  { id: 'gym', name: '体育馆前', zone: 'sports', x: -350, z: 183, rx: 18, rz: 4 },
  { id: 'stadium', name: '运动场', zone: 'sports', x: -325, z: -2, rx: 19, rz: 4 },
  { id: 'courts', name: '室外球场', zone: 'sports', x: -201.5, z: -78.5, rx: 12, rz: 3.5 },
];

const CLASSMATE_NAMES = [
  '林晓彤', '陈嘉豪', '黄梓涵', '吴俊熙', '郑可欣', '许浩然', '蔡雨桐', '张子轩', '刘思琪',
  '王梓乐', '李佳宁', '杨宇航', '苏婉清', '周奕辰', '何芷晴', '罗嘉怡', '谢明轩', '曾诗雅',
  '彭俊杰', '卢欣妍', '庄泽楷', '方语桐', '洪子涵', '邱晓琳', '赖思远', '徐梦洁', '江皓宇',
  '沈心怡', '马诗涵', '叶俊宇', '姚可儿', '潘子睿', '杜雨萱', '唐嘉航', '宋佳慧', '欧阳晓彤',
];
const PEDESTRIAN_NAMES = [
  '访客 周女士', '访客 何先生', '新生家长 罗阿姨', '返校校友 梁先生', '访客 温女士',
  '摄影爱好者 老陈', '访客 邓先生', '快递员 小马', '访客 谭女士', '退休教师 郑老师',
  '访客 冯先生', '访客 白女士', '访客 孔先生', '访客 崔阿姨',
];
type StaffDef = { name: string; subtype: 'teacher' | 'security' | 'canteen' | 'caretaker'; detail: string };
const STAFF_DEFS: StaffDef[] = [
  { name: '王老师', subtype: 'teacher', detail: '任课教师' },
  { name: '李辅导员', subtype: 'teacher', detail: '辅导员' },
  { name: '周师傅', subtype: 'security', detail: '门卫保安' },
  { name: '陈师傅', subtype: 'security', detail: '巡逻保安' },
  { name: '林阿姨', subtype: 'canteen', detail: '食堂员工' },
  { name: '苏阿姨', subtype: 'canteen', detail: '食堂员工' },
  { name: '郑师傅', subtype: 'caretaker', detail: '校园绿化' },
  { name: '吴老师', subtype: 'teacher', detail: '值班教师' },
];
const STAFF_SUBTYPES: StaffDef['subtype'][] = ['teacher', 'teacher', 'security', 'security', 'canteen', 'canteen', 'caretaker', 'teacher'];

function staffSubtype(slot: number) { return STAFF_SUBTYPES[slot % STAFF_SUBTYPES.length]; }
function roleLabelFor(role: CrowdRole, slot: number) {
  if (role === 'classmate') return '同学';
  if (role === 'pedestrian') return '行人';
  return `NPC · ${STAFF_DEFS[slot % STAFF_DEFS.length].detail}`;
}
function detailFor(role: CrowdRole, slot: number) {
  if (role === 'classmate') return slot % 3 === 0 ? '赶去上课' : '校园里的同学';
  if (role === 'pedestrian') return PEDESTRIAN_NAMES[slot % PEDESTRIAN_NAMES.length].split(' ')[0];
  return STAFF_DEFS[slot % STAFF_DEFS.length].detail;
}
function nameFor(role: CrowdRole, slot: number) {
  if (role === 'classmate') return CLASSMATE_NAMES[slot % CLASSMATE_NAMES.length];
  if (role === 'pedestrian') return PEDESTRIAN_NAMES[slot % PEDESTRIAN_NAMES.length];
  return STAFF_DEFS[slot % STAFF_DEFS.length].name;
}

function makeRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(items: readonly T[], rng: () => number): T {
  return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
}

function pickWeighted<T>(items: readonly T[], weight: (item: T) => number, rng: () => number): T {
  let total = 0;
  for (const item of items) total += Math.max(0, weight(item));
  if (total <= 0) return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
  let roll = rng() * total;
  for (const item of items) {
    roll -= Math.max(0, weight(item));
    if (roll <= 0) return item;
  }
  return items[items.length - 1];
}

function nearestZone(x: number, z: number): CrowdZone {
  let zone: CrowdZone = 'teaching';
  let best = Infinity;
  for (const hub of HUBS) {
    const d = (hub.x - x) ** 2 + (hub.z - z) ** 2;
    if (d < best) { best = d; zone = hub.zone; }
  }
  return zone;
}

function distanceToZones(x: number, z: number, zones: CrowdZone[]) {
  if (!zones.length) return 0;
  let best = Infinity;
  for (const hub of HUBS) {
    if (!zones.includes(hub.zone)) continue;
    best = Math.min(best, Math.hypot(hub.x - x, hub.z - z));
  }
  return best;
}

type TaggedRoute = WalkingRoute & {
  length: number;
  zone: CrowdZone;
  start: [number, number, number];
  end: [number, number, number];
};

function tagRoutes(routes: WalkingRoute[]): TaggedRoute[] {
  const usable: TaggedRoute[] = [];
  for (const route of routes) {
    if (route.kind !== 'campus' || route.width < 5 || route.points.length < 2) continue;
    let length = 0;
    for (let i = 1; i < route.points.length; i++) {
      const a = route.points[i - 1], b = route.points[i];
      length += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    }
    if (length <= 35) continue;
    const mid = sampleWalkingRoute(route.points, length / 2).position;
    const start = route.points[0], end = route.points[route.points.length - 1];
    usable.push({ ...route, length, zone: nearestZone(mid[0], mid[2]), start: [start[0], start[1], start[2]], end: [end[0], end[1], end[2]] });
  }
  return usable;
}

type Appearance = {
  torso: THREE.Color; skin: THREE.Color; hair: THREE.Color; legs: THREE.Color;
  bag: THREE.Color; bagOn: boolean; hat: THREE.Color | null; scale: number;
  armSwing: number;
};

const TORSO_PALETTE = [
  '#c23b41', '#c23b41', '#c23b41', '#b7323b', '#cb4a4b', '#29374d', '#24705d', '#d2a23c',
];
const PEDESTRIAN_TORSO = ['#7a8fa6', '#b0614d', '#5d8a72', '#c49a5a', '#8a6f9e', '#d7cdbd', '#4f6d7a', '#a8745f', '#6b7f5c'];
const LEG_PALETTE = ['#27324a', '#232b3d', '#2e3b54', '#31343d', '#4a443d'];
const PEDESTRIAN_LEGS = ['#3b4048', '#5a544b', '#34495e', '#6b6257', '#2f3a45'];
const SKIN_PALETTE = ['#f3c5a5', '#eab793', '#f7d0b2', '#dca27e', '#f0be9c'];
const HAIR_PALETTE = ['#20212b', '#2f2622', '#3c2b25', '#1f2328', '#332b2b'];
const BAG_PALETTE = ['#bd6322', '#3f5d7a', '#5b3a36', '#486b5a', '#6f5a8c', '#2d3c52'];

function buildAppearance(role: CrowdRole, slot: number, mobile: boolean): Appearance {
  const rng = makeRng((Math.imul(slot + 11, 0x9e3779b1) ^ (role === 'classmate' ? 0x1357 : role === 'pedestrian' ? 0x2468 : 0x369c)) >>> 0);
  const skin = new THREE.Color(pick(SKIN_PALETTE, rng));
  const hair = new THREE.Color(pick(HAIR_PALETTE, rng));
  const torso = new THREE.Color();
  const legs = new THREE.Color(pick(LEG_PALETTE, rng));
  let bagOn = false;
  let hat: THREE.Color | null = null;
  let armSwing = 1;
  if (role === 'classmate') {
    torso.set(pick(TORSO_PALETTE, rng));
    legs.set(pick(LEG_PALETTE, rng));
    bagOn = slot % 10 !== 9;
  } else if (role === 'pedestrian') {
    torso.set(pick(PEDESTRIAN_TORSO, rng));
    legs.set(pick(PEDESTRIAN_LEGS, rng));
    bagOn = rng() < .32;
  } else {
    const subtype = staffSubtype(slot);
    if (subtype === 'teacher') {
      torso.set(pick(['#d8d2c5', '#aebfd4', '#c9b79d', '#8a9bae'], rng));
      legs.set(pick(['#2d3442', '#3a3f4b', '#4a443d'], rng));
      armSwing = .55;
    } else if (subtype === 'security') {
      torso.set('#243b58'); legs.set('#1d2a3d'); hat = new THREE.Color('#203552'); armSwing = .45;
    } else if (subtype === 'canteen') {
      torso.set('#f2eee2'); legs.set('#3b4048'); hat = new THREE.Color('#f4f0e5'); armSwing = .5;
    } else {
      torso.set('#3e7658'); legs.set('#4a4b42'); hat = new THREE.Color('#c9a257'); armSwing = .6;
    }
  }
  return {
    torso, skin, hair, legs,
    bag: new THREE.Color(pick(BAG_PALETTE, rng)), bagOn,
    hat, scale: (mobile ? .97 : .94) + rng() * .1, armSwing,
  };
}

interface Actor {
  id: string; name: string; role: CrowdRole; roleLabel: string; detail: string;
  slot: number; index: number; rand: () => number;
  appearance: Appearance;
  active: boolean; needsConfig: boolean; mode: CrowdMode; zone: CrowdZone;
  // walking assignment
  route: TaggedRoute | null; direction: 1 | -1; distance: number; lane: number;
  baseSpeed: number; currentSpeed: number; wait: number;
  // idle assignment
  hub: Hub | null; hubX: number; hubZ: number; hubBaseY: number; idleFacing: number;
  // current pose
  x: number; z: number; baseX: number; baseZ: number; baseY: number;
  heading: number; targetHeading: number;
  walkCycle: number; idlePhase: number; strideK: number; downK: number;
  offsetX: number; offsetZ: number; vx: number; vz: number;
  // combat
  hp: number; maxHp: number; hitFlash: number; hitStun: number; hitStunTotal: number;
  hitLocalX: number; hitLocalZ: number;
  downed: boolean; downLeft: number; downTotal: number; fallX: number; fallZ: number;
  trafficPublished: boolean;
}

function makeActor(role: CrowdRole, slot: number, index: number, mobile: boolean): Actor {
  const staffSubtypeValue = role === 'staff' ? staffSubtype(slot) : undefined;
  const maxHp = role === 'staff' ? 4 : 3;
  return {
    id: `crowd-${role}-${slot}`,
    name: nameFor(role, slot),
    role,
    roleLabel: roleLabelFor(role, slot),
    detail: role === 'staff' && staffSubtypeValue ? detailFor(role, slot) : detailFor(role, slot),
    slot, index,
    rand: makeRng((Math.imul(index + 1, 0x9e3779b1) ^ 0xa5a5a5a5) >>> 0),
    appearance: buildAppearance(role, slot, mobile),
    active: false, needsConfig: false, mode: 'idler', zone: 'teaching',
    route: null, direction: 1, distance: 0, lane: 0, baseSpeed: 1.2, currentSpeed: 0, wait: 0,
    hub: null, hubX: 0, hubZ: 0, hubBaseY: 0, idleFacing: 0,
    x: 0, z: 0, baseX: 0, baseZ: 0, baseY: 0, heading: 0, targetHeading: 0,
    walkCycle: 0, idlePhase: 0, strideK: 0, downK: 0,
    offsetX: 0, offsetZ: 0, vx: 0, vz: 0,
    hp: maxHp, maxHp, hitFlash: 0, hitStun: 0, hitStunTotal: 1, hitLocalX: 0, hitLocalZ: 0,
    downed: false, downLeft: 0, downTotal: 0, fallX: 0, fallZ: 1,
    trafficPublished: false,
  };
}

function smooth01(value: number) {
  const t = THREE.MathUtils.clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

function collidesRayCylinder(
  origin: THREE.Vector3, dir: THREE.Vector3,
  cx: number, cz: number, y0: number, y1: number, radius: number, maxDistance: number,
): number | null {
  // Clip the ray to the vertical slab first, then intersect its XZ projection with the disc.
  let tMin = 0, tMax = maxDistance;
  if (Math.abs(dir.y) > 1e-6) {
    const ty1 = (y0 - origin.y) / dir.y, ty2 = (y1 - origin.y) / dir.y;
    tMin = Math.max(tMin, Math.min(ty1, ty2));
    tMax = Math.min(tMax, Math.max(ty1, ty2));
    if (tMin > tMax) return null;
  } else if (origin.y < y0 || origin.y > y1) return null;
  const ox = origin.x - cx, oz = origin.z - cz;
  const a = dir.x * dir.x + dir.z * dir.z;
  if (a < 1e-8) return null;
  const b = 2 * (ox * dir.x + oz * dir.z);
  const c = ox * ox + oz * oz - radius * radius;
  if (c <= 0) return tMin;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const root = Math.sqrt(disc);
  let t = (-b - root) / (2 * a);
  if (t < tMin) t = (-b + root) / (2 * a);
  if (t > tMax || t < 0) return null;
  return t;
}

export const EMPTY_CROWD_VIEW: CrowdView = {
  schedule: {
    id: 'none', label: '自由漫步', period: '校园此刻很安静', summary: '人流尚未布置。', clock: '--:--',
    intensity: 0, peak: 0, flow: { from: [], to: [] },
    target: { classmates: 0, pedestrians: 0, staff: 0, total: 0 },
    active: { classmates: 0, pedestrians: 0, staff: 0, total: 0 },
  },
  nearby: null,
};

export interface CampusCrowdOptions {
  mobile?: boolean;
  reduced?: boolean;
  ground?: (x: number, z: number) => number;
  hour?: number;
}

const SPARK_CAPACITY = 40;
const RING_CAPACITY = 3;

export function createCampusCrowd(routes: WalkingRoute[], options: CampusCrowdOptions = {}) {
  const mobile = !!options.mobile;
  const reduced = !!options.reduced;
  const ground = options.ground ?? (() => .08);
  const group = new THREE.Group();
  group.name = 'campus-crowd';
  const capacityByRole = mobile ? MOBILE_CAPACITY : DESKTOP_CAPACITY;
  const typedRoutes = tagRoutes(routes);
  const collision = campusCollisionWorld();

  // ---- pools -------------------------------------------------------------
  const actors: Actor[] = [];
  const actorsByRole: Record<CrowdRole, Actor[]> = { classmate: [], pedestrian: [], staff: [] };
  for (const role of ROLES) {
    for (let slot = 0; slot < capacityByRole[role]; slot++) {
      const actor = makeActor(role, slot, actors.length, mobile);
      actors.push(actor);
      actorsByRole[role].push(actor);
    }
  }
  const capacity = actors.length;

  // ---- shared instanced rendering ---------------------------------------
  const maxCount = capacity;
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .84, metalness: 0 });
  const torsoGeometry = new THREE.CapsuleGeometry(.205, .2, 4, 10);
  const headGeometry = new THREE.SphereGeometry(.148, 12, 9);
  const hairGeometry = new THREE.SphereGeometry(.153, 12, 8);
  const armGeometry = new THREE.CapsuleGeometry(.062, .4, 3, 8).translate(0, -.262, 0);
  const legGeometry = new THREE.CapsuleGeometry(.088, .6, 3, 8).translate(0, -.39, 0);
  const bagGeometry = new THREE.SphereGeometry(.18, 10, 8);
  const hatGeometry = new THREE.CylinderGeometry(.158, .17, .095, 12);
  const shadowGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shadowMaterial = new THREE.MeshBasicMaterial({ color: '#10221d', transparent: true, opacity: .2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });

  function instanced(geometry: THREE.BufferGeometry, mat: THREE.Material, name: string, shadows: boolean) {
    const mesh = new THREE.InstancedMesh(geometry, mat, maxCount);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.castShadow = shadows;
    mesh.receiveShadow = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    return mesh;
  }
  const torsoMesh = instanced(torsoGeometry, material, 'crowd-torsos', true);
  const headMesh = instanced(headGeometry, material, 'crowd-heads', true);
  const hairMesh = instanced(hairGeometry, material, 'crowd-hair', false);
  const armMesh = instanced(armGeometry, material, 'crowd-arms', false);
  const legMesh = instanced(legGeometry, material, 'crowd-legs', true);
  const bagMesh = instanced(bagGeometry, material, 'crowd-bags', false);
  const hatMesh = instanced(hatGeometry, material, 'crowd-hats', false);
  const shadowMesh = instanced(shadowGeometry, shadowMaterial, 'crowd-shadows', false);
  shadowMesh.renderOrder = 1;
  const meshes = [torsoMesh, headMesh, hairMesh, armMesh, legMesh, bagMesh, hatMesh];

  const hiddenMatrix = new THREE.Matrix4().compose(new THREE.Vector3(0, -100, 0), new THREE.Quaternion(), new THREE.Vector3(0, 0, 0));
  const white = new THREE.Color('#fff6e6');
  const farDim = new THREE.Color('#d7d1c2');
  for (const mesh of meshes) {
    for (let i = 0; i < maxCount; i++) {
      mesh.setMatrixAt(i, hiddenMatrix);
      mesh.setColorAt(i, farDim);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  for (let i = 0; i < maxCount; i++) shadowMesh.setMatrixAt(i, hiddenMatrix);
  shadowMesh.instanceMatrix.needsUpdate = true;

  // hit sparks: one instanced mesh of tiny additive diamonds
  const sparkGeometry = new THREE.OctahedronGeometry(.075, 0);
  const sparkMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false });
  const sparkMesh = new THREE.InstancedMesh(sparkGeometry, sparkMaterial, SPARK_CAPACITY);
  sparkMesh.name = 'crowd-hit-sparks';
  sparkMesh.frustumCulled = false;
  group.add(sparkMesh);
  type Spark = { life: number; maxLife: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; gravity: number; color: THREE.Color };
  const sparks: Spark[] = Array.from({ length: SPARK_CAPACITY }, () => ({
    life: 0, maxLife: 1, x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0, size: 0, gravity: 0, color: new THREE.Color(),
  }));
  for (let i = 0; i < SPARK_CAPACITY; i++) { sparkMesh.setMatrixAt(i, hiddenMatrix); sparkMesh.setColorAt(i, farDim); }
  sparkMesh.instanceMatrix.needsUpdate = true;
  if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
  const sparkDark = new THREE.Color('#22160a');

  const ringGeometry = new THREE.RingGeometry(.55, .68, 28).rotateX(-Math.PI / 2);
  type Ring = { mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>; life: number; maxLife: number; from: number; to: number };
  const rings: Ring[] = Array.from({ length: RING_CAPACITY }, (_, i) => {
    const ringMaterial = new THREE.MeshBasicMaterial({ color: '#ffe1a0', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(ringGeometry, ringMaterial);
    mesh.name = `crowd-hit-ring-${i}`;
    mesh.visible = false;
    mesh.frustumCulled = false;
    group.add(mesh);
    return { mesh, life: 0, maxLife: .3, from: .3, to: 2, };
  });

  // ---- runtime state -----------------------------------------------------
  let disposed = false;
  let currentSchedule: CrowdSchedule = crowdScheduleAt(options.hour ?? 12, mobile);
  let lastPhaseId: CrowdPhaseId | null = null;
  const activeCount: RoleCounts = { classmate: 0, pedestrian: 0, staff: 0 };
  const events: CrowdCombatEvent[] = [];
  let lastElapsed = 0;
  let lastHitSoundAt = -1;
  let lastPlayer: { x: number; z: number } | null = null;

  // scratch objects reused every frame
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _rootM = new THREE.Matrix4();
  const _partM = new THREE.Matrix4();
  const _localM = new THREE.Matrix4();
  const _headM = new THREE.Matrix4();
  const _outM = new THREE.Matrix4();
  const _hairOutM = new THREE.Matrix4();
  const _bagOutM = new THREE.Matrix4();
  const _shadowM = new THREE.Matrix4();
  const _color = new THREE.Color();
  const _color2 = new THREE.Color();
  const _identityQ = new THREE.Quaternion();
  const _shadowScale = new THREE.Vector3();

  function emit(actor: Actor, source: CombatSource, damage: number, knockedDown: boolean, distance?: number): CrowdCombatEvent {
    const event: CrowdCombatEvent = {
      id: actor.id, name: actor.name, role: actor.role, roleLabel: actor.roleLabel,
      source, damage, hp: actor.hp, maxHp: actor.maxHp, downed: actor.downed, knockedDown,
      x: actor.x, z: actor.z,
      ...(distance === undefined ? {} : { distance }),
    };
    events.push(event);
    if (events.length > 48) events.shift();
    return event;
  }

  function setActorTraffic(actor: Actor, published: boolean) {
    if (published) {
      upsertTrafficAgent({
        id: actor.id, kind: 'pedestrian', x: actor.x, z: actor.z, heading: actor.heading,
        speed: actor.downed ? 0 : actor.currentSpeed, length: .72, width: .68,
      });
    } else {
      removeTrafficAgent(actor.id);
    }
    actor.trafficPublished = published;
  }

  function routeLeg(actor: Actor): 1 | -1 {
    const route = actor.route!;
    const cycle = THREE.MathUtils.euclideanModulo(actor.distance, route.length * 2);
    return ((actor.direction > 0) === (cycle < route.length)) ? 1 : -1;
  }

  function sampleActorRoute(actor: Actor) {
    const route = actor.route!;
    let along = THREE.MathUtils.euclideanModulo(actor.distance, route.length * 2);
    if (actor.direction < 0) along = route.length * 2 - along;
    const walk = sampleWalkingRoute(route.points, along);
    return {
      x: walk.position[0] + Math.cos(walk.heading) * actor.lane,
      y: walk.position[1],
      z: walk.position[2] - Math.sin(walk.heading) * actor.lane,
      heading: walk.heading,
    };
  }

  function expectedMode(actor: Actor, schedule: CrowdSchedule): CrowdMode {
    const wanted = schedule.target[actor.role === 'classmate' ? 'classmates' : actor.role === 'pedestrian' ? 'pedestrians' : 'staff'];
    const idleSlots = Math.round(wanted * schedule.idleRatio[actor.role]);
    if (!typedRoutes.length) return 'idler';
    return actor.slot < idleSlots ? 'idler' : 'walker';
  }

  function chooseDirection(route: TaggedRoute, schedule: CrowdSchedule): 1 | -1 {
    const to = schedule.flow.to;
    if (!to.length) return (Math.floor(route.start[0] * 13 + route.start[2] * 7) & 1) ? 1 : -1;
    const toEnd = distanceToZones(route.end[0], route.end[2], to);
    const toStart = distanceToZones(route.start[0], route.start[2], to);
    if (Math.abs(toEnd - toStart) < 2.5) return (Math.floor(route.start[0] * 13 + route.start[2] * 7 + schedule.hour * 5) & 1) ? 1 : -1;
    return toEnd < toStart ? 1 : -1;
  }

  function placeAtHub(actor: Actor, schedule: CrowdSchedule) {
    const centerAngle = actor.slot * 2.399963229728653 + actor.index * .37;
    const radial = Math.sqrt((actor.slot * .61803398875 + actor.index * .173) % 1) * .86 + .08;
    const hub = pickWeighted(HUBS, candidate => schedule.hubBias[candidate.zone], actor.rand);
    const scatterX = Math.cos(centerAngle) * hub.rx * radial;
    const scatterZ = Math.sin(centerAngle) * hub.rz * radial;
    actor.mode = 'idler';
    actor.hub = hub;
    actor.zone = hub.zone;
    actor.route = null;
    actor.hubX = hub.x + scatterX;
    actor.hubZ = hub.z + scatterZ;
    actor.hubBaseY = ground(actor.hubX, actor.hubZ) + .015;
    const facingCenter = Math.abs(scatterX) + Math.abs(scatterZ) > .4;
    actor.idleFacing = (facingCenter ? Math.atan2(hub.x - actor.hubX, hub.z - actor.hubZ) : actor.heading) + (actor.rand() - .5) * .65;
    actor.baseX = actor.hubX; actor.baseZ = actor.hubZ; actor.baseY = actor.hubBaseY;
    actor.x = actor.baseX; actor.z = actor.baseZ;
    actor.heading = actor.targetHeading = actor.idleFacing;
    actor.currentSpeed = 0; actor.baseSpeed = 0; actor.lane = 0; actor.distance = 0; actor.wait = 0;
    actor.strideK = 0;
  }

  function configureActor(actor: Actor, mode: CrowdMode, schedule: CrowdSchedule) {
    actor.needsConfig = false;
    actor.active = true; actor.mode = mode;
    actor.downed = false; actor.downLeft = 0; actor.downTotal = 0; actor.downK = 0;
    actor.hp = actor.maxHp; actor.hitFlash = 0; actor.hitStun = 0; actor.hitStunTotal = 1;
    actor.offsetX = actor.offsetZ = actor.vx = actor.vz = 0;
    actor.hitLocalX = 0; actor.hitLocalZ = 1; actor.fallX = 0; actor.fallZ = 1;
    actor.wait = 0; actor.strideK = 0;
    actor.walkCycle = actor.rand() * TAU;
    actor.idlePhase = actor.rand() * TAU;

    if (mode === 'walker' && typedRoutes.length) {
      const route = pickWeighted(typedRoutes, candidate => schedule.routeBias[candidate.zone] + .2, actor.rand);
      actor.mode = 'walker';
      actor.route = route;
      actor.zone = route.zone;
      actor.direction = chooseDirection(route, schedule);
      actor.lane = (actor.rand() * 2 - 1) * Math.min(2.3, Math.max(.55, route.width * .26));
      const base = actor.role === 'classmate' ? 1.26 + actor.rand() * .28
        : actor.role === 'pedestrian' ? 1.06 + actor.rand() * .3
        : 1.0 + actor.rand() * .22;
      const hurry = actor.role === 'classmate' && actor.rand() < schedule.hurry ? 1.42 : 1;
      actor.baseSpeed = base * schedule.speedScale * hurry;
      actor.currentSpeed = actor.baseSpeed;
      actor.distance = .02 + actor.rand() * Math.max(.1, route.length * 2 - .04);
      actor.wait = 0;
      actor.hub = null;
      const sample = sampleActorRoute(actor);
      actor.baseX = sample.x; actor.baseZ = sample.z; actor.baseY = sample.y;
      actor.x = actor.baseX; actor.z = actor.baseZ;
      actor.heading = actor.targetHeading = sample.heading;
    } else {
      placeAtHub(actor, schedule);
    }
    setActorTraffic(actor, actor.mode === 'walker');
  }

  function deactivateActor(actor: Actor) {
    actor.active = false;
    actor.needsConfig = false;
    actor.downed = false; actor.downLeft = 0; actor.downK = 0;
    actor.vx = actor.vz = actor.offsetX = actor.offsetZ = 0;
    actor.hitFlash = 0; actor.hitStun = 0;
    if (actor.trafficPublished) { removeTrafficAgent(actor.id); actor.trafficPublished = false; }
  }

  function moveActor(actor: Actor, dt: number, elapsed: number, player: { x: number; z: number } | null, circles: DynamicCircle[]) {
    if (dt > 0) {
      actor.hitFlash = Math.max(0, actor.hitFlash - dt);
      actor.hitStun = Math.max(0, actor.hitStun - dt);
      if (actor.downed) actor.downLeft = Math.max(0, actor.downLeft - dt);

      // Knockback impulse decays quickly; the displacement drifts back once upright.
      actor.offsetX += actor.vx * dt; actor.offsetZ += actor.vz * dt;
      const friction = Math.exp(-(actor.downed ? 3.3 : 7.5) * dt);
      actor.vx *= friction; actor.vz *= friction;
      if (Math.abs(actor.vx) + Math.abs(actor.vz) < .02) { actor.vx = 0; actor.vz = 0; }
      const settle = Math.exp(-(actor.downed ? .25 : 1.15) * dt);
      actor.offsetX *= settle; actor.offsetZ *= settle;
    }

    if (actor.downed && actor.downLeft <= 0) {
      actor.downed = false; actor.downLeft = 0; actor.downTotal = 0;
      actor.hp = actor.maxHp; actor.hitStun = 0;
      if (actor.mode === 'walker') actor.wait = Math.max(actor.wait, .35);
    }

    if (actor.mode === 'walker' && actor.route) {
      const yieldLimit = dt > 0 && !actor.downed && actor.wait <= 0 && actor.hitStun <= 0 && actor.currentSpeed > .05
        ? trafficAvoidanceSpeed({
            id: actor.id, kind: 'pedestrian', x: actor.x, z: actor.z, heading: actor.heading,
            speed: actor.currentSpeed, length: .72, width: .68,
          }, { bumper: .3, timeHeadway: .7, brake: 2.2, sideMargin: .14, perception: 6.5 })
        : null;
      const cruise = yieldLimit === null ? actor.baseSpeed : Math.min(actor.baseSpeed, yieldLimit);
      const targetSpeed = actor.downed || actor.wait > 0 || actor.hitStun > 0 ? 0 : cruise;
      if (dt > 0) {
        const response = targetSpeed < actor.currentSpeed ? 6.5 : 3.1;
        actor.currentSpeed = THREE.MathUtils.damp(actor.currentSpeed, targetSpeed, response, dt);
        if (actor.currentSpeed < .02 && targetSpeed === 0) actor.currentSpeed = 0;
        if (actor.wait > 0) actor.wait = Math.max(0, actor.wait - dt);
        if (actor.currentSpeed > 0 && !actor.downed) {
          const before = routeLeg(actor);
          actor.distance += actor.currentSpeed * dt;
          if (routeLeg(actor) !== before) {
            actor.wait = .8 + actor.rand() * 1.5;
            actor.currentSpeed *= .35;
          }
        }
      } else {
        actor.currentSpeed = actor.baseSpeed;
      }
      const sample = sampleActorRoute(actor);
      actor.baseX = sample.x; actor.baseZ = sample.z; actor.baseY = sample.y;
      actor.targetHeading = sample.heading;
    } else {
      actor.baseX = actor.hubX; actor.baseZ = actor.hubZ; actor.baseY = actor.hubBaseY;
      actor.currentSpeed = 0;
      let facing = actor.idleFacing;
      if (player && !actor.downed && actor.hitStun <= 0) {
        const dx = player.x - actor.x, dz = player.z - actor.z;
        if (dx * dx + dz * dz < 81) facing = Math.atan2(dx, dz);
      }
      actor.targetHeading = facing;
    }

    if (dt > 0) {
      const diff = Math.atan2(Math.sin(actor.targetHeading - actor.heading), Math.cos(actor.targetHeading - actor.heading));
      const response = actor.downed || actor.hitStun > 0 ? 2.4 : actor.mode === 'walker' ? 9 : 4.2;
      actor.heading += diff * (1 - Math.exp(-response * dt));
    } else {
      actor.heading = actor.targetHeading;
    }

    actor.x = actor.baseX + actor.offsetX;
    actor.z = actor.baseZ + actor.offsetZ;
    if (actor.mode === 'walker') {
      // Keep walkers out of building shells, props and other live road users.
      // During a punch / weapon knockback the scripted displacement wins for
      // a few frames, otherwise a neighbour's circle would cancel the hit.
      const solid = collision.resolveCircle(actor.x, actor.z, .34, undefined, 2);
      const knocked = Math.abs(actor.vx) + Math.abs(actor.vz) > .04;
      const settled = knocked
        ? { x: solid.x, z: solid.z }
        : resolveAgainstCircles(solid.x, solid.z, .34, circles, actor.id);
      actor.x = settled.x; actor.z = settled.z;
    }

    const strideTarget = !actor.downed && actor.hitStun <= 0
      ? THREE.MathUtils.clamp(actor.currentSpeed / Math.max(.9, actor.baseSpeed * .95), 0, 1.15)
      : 0;
    actor.strideK = dt > 0 ? THREE.MathUtils.damp(actor.strideK, strideTarget, 9, Math.min(dt, .08)) : strideTarget;
    actor.walkCycle = (actor.walkCycle + dt * (4.4 + actor.currentSpeed * 2.6) * (reduced ? .45 : 1)) % TAU;

    if (actor.downed) {
      const fallen = smooth01((actor.downTotal - actor.downLeft) / .34);
      const rising = smooth01(actor.downLeft / .72);
      actor.downK = Math.min(fallen, rising);
    } else {
      actor.downK = 0;
    }

    if (actor.mode === 'walker' && actor.route) {
      if (dt > 0 || !actor.trafficPublished) setActorTraffic(actor, true);
    } else if (actor.trafficPublished) {
      removeTrafficAgent(actor.id); actor.trafficPublished = false;
    }
    void elapsed;
  }

  // ---- renderer ----------------------------------------------------------
  function writeLocal(target: THREE.Matrix4, px: number, py: number, pz: number, rx: number, ry: number, rz: number, sx: number, sy: number, sz: number) {
    _p.set(px, py, pz);
    _q.setFromEuler(_e.set(rx, ry, rz));
    _s.set(sx, sy, sz);
    return target.compose(_p, _q, _s);
  }

  function renderActor(actor: Actor, elapsed: number) {
    const i = actor.index;
    const s = actor.appearance.scale;
    const downK = actor.downK;
    const stunK = Math.min(1, actor.hitStun > 0 ? actor.hitStun / Math.max(.12, actor.hitStunTotal * .55) : 0);
    const moving = actor.currentSpeed > .06 && !actor.downed;
    const idleK = 1 - Math.min(1, actor.strideK);
    const bob = actor.downed ? 0 : Math.abs(Math.sin(actor.walkCycle)) * .028 * actor.strideK;
    const breath = actor.downed ? 0 : Math.sin(elapsed * 1.35 + actor.idlePhase) * .006 * idleK;
    const rootY = actor.baseY + downK * .2;
    const yaw = actor.heading;
    const pitch = stunK * actor.fallZ * .5 + downK * actor.fallZ * 1.48;
    const roll = -stunK * actor.fallX * .36 - downK * actor.fallX * 1.48;

    _p.set(actor.x, rootY, actor.z);
    _q.setFromEuler(_e.set(pitch, yaw, roll, 'YXZ'));
    _s.set(s, s, s);
    _rootM.compose(_p, _q, _s);

    const swing = Math.sin(actor.walkCycle) * actor.strideK;
    const torsoPitch = .055 * actor.strideK + .6 * stunK * Math.abs(actor.fallZ) * 0 - downK * .04;
    const torsoYaw = Math.sin(actor.walkCycle) * .075 * actor.strideK + Math.sin(elapsed * .9 + actor.idlePhase) * .055 * idleK;
    const torsoRoll = Math.sin(elapsed * 1.25 + actor.idlePhase) * .018 * idleK;

    // torso + schoolbag
    writeLocal(_partM, 0, 1.135 + bob * .55 + breath, 0, torsoPitch, torsoYaw, torsoRoll, 1.04, 1, .76);
    _outM.multiplyMatrices(_rootM, _partM);
    torsoMesh.setMatrixAt(i, _outM);
    if (actor.appearance.bagOn) {
      writeLocal(_localM, 0, .015, -.208, 0, 0, 0, .95, 1.12, .58);
      _bagOutM.multiplyMatrices(_outM, _localM);
      bagMesh.setMatrixAt(i, _bagOutM);
    } else {
      bagMesh.setMatrixAt(i, hiddenMatrix);
    }

    // head + hair (+ optional cap)
    const headY = 1.585 + bob * .8 + breath;
    const idleLook = Math.sin(elapsed * .62 + actor.idlePhase * 1.7) * .2 * idleK;
    const headPitch = -.035 * actor.strideK + Math.sin(elapsed * 1.8 + actor.idlePhase) * .025 * idleK + .26 * downK;
    writeLocal(_headM, 0, headY, .012 + .015 * actor.strideK, headPitch, idleLook - torsoYaw * .7, 0, 1, 1, 1);
    _outM.multiplyMatrices(_rootM, _headM);
    headMesh.setMatrixAt(i, _outM);
    writeLocal(_localM, 0, .06, -.034, 0, 0, 0, 1.06, .86, 1.04);
    _hairOutM.multiplyMatrices(_outM, _localM);
    hairMesh.setMatrixAt(i, _hairOutM);
    if (actor.appearance.hat) {
      writeLocal(_localM, 0, .145, .005, 0, 0, 0, 1, 1, 1.03);
      _hairOutM.multiplyMatrices(_outM, _localM);
      hatMesh.setMatrixAt(i, _hairOutM);
    } else {
      hatMesh.setMatrixAt(i, hiddenMatrix);
    }

    // arms (shoulder pivots) — right-arm index 0 by x<0, left-arm index 1
    const gestureWave = Math.sin(elapsed * .5 + actor.idlePhase * 2.1);
    const chatPulse = actor.mode === 'idler' && idleK > .7 && stunK === 0 && !actor.downed && gestureWave > .83
      ? smooth01((gestureWave - .83) / .15) : 0;
    for (let k = 0; k < 2; k++) {
      const side = k === 0 ? -1 : 1;
      const index = i * 2 + k;
      let armX = -side * swing * .56 * actor.appearance.armSwing + .05;
      let armZ = side * (.095 + .045 * actor.strideK);
      armX += Math.sin(elapsed * 1.2 + actor.idlePhase + side) * .035 * idleK;
      if (chatPulse > 0 && side > 0) {
        armX = THREE.MathUtils.lerp(armX, -1.05, chatPulse);
        armZ = side * (.095 - .22 * chatPulse);
      }
      armX += (-.85 - armX) * stunK * .55;
      armZ += side * (.75 * stunK + .95 * downK);
      const armY = 1.38 + bob * .85 + breath + (chatPulse > 0 && side > 0 ? .03 * chatPulse : 0);
      writeLocal(_partM, side * .272, armY, 0, armX, 0, armZ, 1, 1, 1);
      _outM.multiplyMatrices(_rootM, _partM);
      armMesh.setMatrixAt(index, _outM);
    }

    // legs (hip pivots), alternating with the arms
    for (let k = 0; k < 2; k++) {
      const side = k === 0 ? -1 : 1;
      const index = i * 2 + k;
      const legX = side * swing * .7 + downK * side * .12 + stunK * .22;
      const legZ = side * (.018 + .085 * downK + .07 * stunK);
      writeLocal(_partM, side * .108, .842, 0, legX, 0, legZ, 1, 1, 1);
      _outM.multiplyMatrices(_rootM, _partM);
      legMesh.setMatrixAt(index, _outM);
    }

    // soft contact shadow stays flat on the pavement, stretching sideways when downed
    const shadowW = s * (1.18 + .22 * downK);
    const shadowD = s * (1.02 + 1.15 * downK);
    _p.set(actor.x, actor.baseY - .045, actor.z);
    _shadowScale.set(shadowW, 1, shadowD);
    _shadowM.compose(_p, _identityQ, _shadowScale);
    shadowMesh.setMatrixAt(i, _shadowM);

    // colours: hit targets flash toward warm white
    const flash = actor.hitFlash > 0 ? Math.min(1, actor.hitFlash / .22) * .82 : 0;
    const a = actor.appearance;
    _color.copy(a.torso).lerp(white, flash); torsoMesh.setColorAt(i, _color); armMesh.setColorAt(i * 2, _color); armMesh.setColorAt(i * 2 + 1, _color);
    _color.copy(a.skin).lerp(white, flash); headMesh.setColorAt(i, _color);
    _color.copy(a.hair).lerp(white, flash); hairMesh.setColorAt(i, _color);
    _color.copy(a.legs).lerp(white, flash); legMesh.setColorAt(i * 2, _color); legMesh.setColorAt(i * 2 + 1, _color);
    _color.copy(a.bag).lerp(white, flash); bagMesh.setColorAt(i, _color);
    if (a.hat) { _color.copy(a.hat).lerp(white, flash); hatMesh.setColorAt(i, _color); }
    void moving;
  }

  function hideActor(actor: Actor) {
    const i = actor.index;
    torsoMesh.setMatrixAt(i, hiddenMatrix);
    headMesh.setMatrixAt(i, hiddenMatrix);
    hairMesh.setMatrixAt(i, hiddenMatrix);
    bagMesh.setMatrixAt(i, hiddenMatrix);
    hatMesh.setMatrixAt(i, hiddenMatrix);
    armMesh.setMatrixAt(i * 2, hiddenMatrix);
    armMesh.setMatrixAt(i * 2 + 1, hiddenMatrix);
    legMesh.setMatrixAt(i * 2, hiddenMatrix);
    legMesh.setMatrixAt(i * 2 + 1, hiddenMatrix);
    shadowMesh.setMatrixAt(i, hiddenMatrix);
  }

  // ---- hit particles -----------------------------------------------------
  function spawnHitFeedback(actor: Actor, source: CombatSource, dirX: number, dirZ: number, pointX: number, pointY: number, pointZ: number) {
    const count = source === 'rocket' ? 9 : source === 'gatling' ? 4 : 3;
    const colors = source === 'rocket' ? ['#ffb75e', '#ff7b45', '#ffe6a8'] : source === 'gatling' ? ['#9befff', '#e8fbff', '#6bd9f2'] : ['#ffe4a6', '#fff3d6', '#ffc970'];
    const baseSpeed = source === 'rocket' ? 3.4 : 1.9;
    const sizeBase = source === 'rocket' ? .85 : source === 'gatling' ? .55 : .5;
    let spawned = 0;
    for (const spark of sparks) {
      if (spawned >= count) break;
      if (spark.life > 0) continue;
      const angle = actor.rand() * TAU;
      const lateral = baseSpeed * (.35 + actor.rand() * .65);
      spark.maxLife = (source === 'rocket' ? .34 : .22) + actor.rand() * .12;
      spark.life = spark.maxLife;
      spark.x = pointX + (actor.rand() - .5) * .22;
      spark.y = pointY + (actor.rand() - .5) * .26;
      spark.z = pointZ + (actor.rand() - .5) * .22;
      spark.vx = -dirX * (.6 + actor.rand() * 1.6) + Math.cos(angle) * lateral;
      spark.vy = 1.0 + actor.rand() * (source === 'rocket' ? 2.6 : 1.7);
      spark.vz = -dirZ * (.6 + actor.rand() * 1.6) + Math.sin(angle) * lateral;
      spark.size = sizeBase * (.65 + actor.rand() * .65);
      spark.gravity = 6.5;
      spark.color.set(pick(colors, actor.rand));
      spawned++;
    }
    const ring = rings.find(candidate => candidate.life <= 0) ?? rings[0];
    ring.maxLife = source === 'rocket' ? .42 : source === 'gatling' ? .22 : .26;
    ring.life = ring.maxLife;
    ring.from = source === 'rocket' ? .45 : .25;
    ring.to = source === 'rocket' ? 3.4 : 1.55;
    ring.mesh.position.set(pointX, ground(pointX, pointZ) + .07, pointZ);
    ring.mesh.material.color.set(source === 'rocket' ? '#ffb35c' : source === 'gatling' ? '#8fe6ff' : '#ffe3a1');
    ring.mesh.visible = true;
    if (lastElapsed - lastHitSoundAt > .085) {
      lastHitSoundAt = lastElapsed;
      playCampusEffect('hit');
    }
  }

  function updateEffects(dt: number) {
    for (const ring of rings) {
      if (ring.life <= 0) { ring.mesh.visible = false; continue; }
      ring.life = Math.max(0, ring.life - dt);
      const t = 1 - ring.life / ring.maxLife;
      const scale = THREE.MathUtils.lerp(ring.from, ring.to, 1 - (1 - t) ** 2);
      ring.mesh.scale.setScalar(scale);
      ring.mesh.material.opacity = (1 - t) * .85;
      if (ring.life <= 0) ring.mesh.visible = false;
    }
    for (let i = 0; i < sparks.length; i++) {
      const spark = sparks[i];
      if (spark.life <= 0) { sparkMesh.setMatrixAt(i, hiddenMatrix); continue; }
      spark.life = Math.max(0, spark.life - dt);
      if (spark.life > 0) {
        spark.vy -= spark.gravity * dt;
        spark.x += spark.vx * dt; spark.y += spark.vy * dt; spark.z += spark.vz * dt;
      }
      const k = spark.life / spark.maxLife;
      _p.set(spark.x, spark.y, spark.z);
      _q.setFromEuler(_e.set(spark.x * 3, spark.z * 3, spark.life * 12));
      _s.setScalar(spark.size * (.35 + k * .85));
      _rootM.compose(_p, _q, _s);
      sparkMesh.setMatrixAt(i, _rootM);
      _color.copy(spark.color).multiplyScalar(.25 + .75 * k).lerp(sparkDark, 1 - k);
      sparkMesh.setColorAt(i, _color);
    }
    sparkMesh.instanceMatrix.needsUpdate = true;
    if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
  }

  // ---- schedule + frame update ------------------------------------------
  function syncSchedule(schedule: CrowdSchedule) {
    if (schedule.id !== lastPhaseId) {
      lastPhaseId = schedule.id;
      for (const role of ROLES) {
        for (let slot = 0; slot < activeCount[role]; slot++) actorsByRole[role][slot].needsConfig = true;
      }
    }
    currentSchedule = schedule;
    for (const role of ROLES) {
      const wanted = schedule.target[role === 'classmate' ? 'classmates' : role === 'pedestrian' ? 'pedestrians' : 'staff'];
      const pool = actorsByRole[role];
      while (activeCount[role] < wanted && activeCount[role] < pool.length) {
        const actor = pool[activeCount[role]];
        actor.active = true; actor.needsConfig = true;
        activeCount[role]++;
      }
      while (activeCount[role] > wanted && activeCount[role] > 0) {
        activeCount[role]--;
        deactivateActor(pool[activeCount[role]]);
      }
      for (let slot = 0; slot < activeCount[role]; slot++) {
        const actor = pool[slot];
        const mode = expectedMode(actor, schedule);
        if (actor.needsConfig || actor.mode !== mode) configureActor(actor, mode, schedule);
      }
    }
  }

  function update(elapsed: number, dt: number, hour: number, player: { x: number; z: number } | null = null) {
    if (disposed) return;
    const safeDt = Number.isFinite(dt) ? THREE.MathUtils.clamp(dt, 0, .1) : 0;
    lastElapsed = Number.isFinite(elapsed) ? elapsed : lastElapsed;
    lastPlayer = player;
    syncSchedule(crowdScheduleAt(hour, mobile));

    let anyActive = false;
    const circles = safeDt > 0 ? trafficAgentCircles() : [];
    for (const actor of actors) {
      if (!actor.active) {
        hideActor(actor);
        continue;
      }
      anyActive = true;
      if (safeDt > 0 || actor.needsConfig) moveActor(actor, safeDt, lastElapsed, player, circles);
      renderActor(actor, lastElapsed);
    }
    for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
    shadowMesh.instanceMatrix.needsUpdate = true;
    for (const mesh of meshes) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    updateEffects(safeDt);
    void anyActive;
  }

  // ---- combat ------------------------------------------------------------
  function applyHit(actor: Actor, source: CombatSource, dirX: number, dirZ: number, distance?: number): CrowdCombatEvent {
    const len = Math.hypot(dirX, dirZ) || 1;
    dirX /= len; dirZ /= len;
    const wasDowned = actor.downed;
    const damage = wasDowned ? 0 : source === 'rocket' ? 3 : 1;
    actor.hp = Math.max(0, actor.hp - damage);

    // Direction in the target's local frame: +Z is where the target is facing.
    const cos = Math.cos(actor.heading), sin = Math.sin(actor.heading);
    const localX = dirX * cos - dirZ * sin;
    const localZ = dirX * sin + dirZ * cos;

    actor.hitFlash = .22;
    actor.hitStun = source === 'rocket' ? .52 : source === 'gatling' ? .27 : .38;
    actor.hitStunTotal = actor.hitStun;
    actor.hitLocalX = localX; actor.hitLocalZ = localZ;

    const impulse = source === 'rocket' ? 7.6 : source === 'gatling' ? 2.15 : 2.65;
    actor.vx += dirX * impulse; actor.vz += dirZ * impulse;
    if (actor.mode === 'walker' && !wasDowned) actor.wait = Math.max(actor.wait, .12);

    let knockedDown = false;
    if (!wasDowned && (source === 'rocket' || actor.hp <= 0)) {
      actor.downed = true;
      actor.downTotal = actor.downLeft = source === 'rocket' ? 5.4 : source === 'gatling' ? 4.2 : 4.6;
      actor.fallX = localX; actor.fallZ = localZ;
      actor.wait = 0;
      actor.currentSpeed = 0;
      knockedDown = true;
    } else if (wasDowned) {
      actor.downLeft = Math.max(actor.downLeft, 1.1);
    }

    const event = emit(actor, source, damage, knockedDown, distance);
    const hitX = actor.x - dirX * .28, hitZ = actor.z - dirZ * .28;
    spawnHitFeedback(actor, source, dirX, dirZ, hitX, actor.baseY + 1.12 * actor.appearance.scale, hitZ);
    return event;
  }

  /** 只探测最近的可命中目标，不改变状态；武器与好友/人群的最近命中裁决共用。 */
  function probeWeapon(origin: THREE.Vector3, direction: THREE.Vector3, weapon: CombatSource | 'punch' = 'gatling', maxDistance = 220): { id: string; distance: number } | null {
    if (disposed) return null;
    const dir = _p.copy(direction);
    if (dir.lengthSq() < 1e-8) return null;
    dir.normalize();
    let best: { id: string; distance: number } | null = null;
    for (const actor of actors) {
      if (!actor.active || actor.downed) continue;
      const s = actor.appearance.scale;
      const radius = (weapon === 'rocket' ? .52 : .44) * s;
      const y0 = actor.baseY + .08;
      const y1 = actor.baseY + 1.74 * s;
      const t = collidesRayCylinder(origin, dir, actor.x, actor.z, y0, y1, radius, maxDistance);
      if (t !== null && (!best || t < best.distance)) best = { id: actor.id, distance: t };
    }
    return best;
  }

  function actorById(id: string) { return actors.find(actor => actor.id === id) ?? null; }

  /** 沿武器射线命中最近的同学 / 行人 / NPC，并返回命中事件（含距离）。 */
  function hitByWeapon(origin: THREE.Vector3, direction: THREE.Vector3, weapon: 'rocket' | 'gatling', maxDistance = 220): CrowdCombatEvent | null {
    if (disposed) return null;
    const probe = probeWeapon(origin, direction, weapon, maxDistance);
    if (!probe) return null;
    const actor = actorById(probe.id);
    if (!actor) return null;
    return applyHit(actor, weapon, direction.x, direction.z, probe.distance);
  }

  function probePunch(playerX: number, playerZ: number, heading: number): { id: string; distance: number } | null {
    if (disposed) return null;
    const forwardX = Math.sin(heading), forwardZ = Math.cos(heading);
    let best: { id: string; distance: number } | null = null;
    for (const actor of actors) {
      if (!actor.active || actor.downed) continue;
      const dx = actor.x - playerX, dz = actor.z - playerZ;
      const distance = Math.hypot(dx, dz);
      const forward = dx * forwardX + dz * forwardZ;
      const side = Math.abs(dx * forwardZ - dz * forwardX);
      if (distance <= 2.6 && forward > -.1 && side < .95 && (!best || distance < best.distance)) {
        best = { id: actor.id, distance };
      }
    }
    return best;
  }

  /** 挥拳：命中前方扇形内最近的同学 / 行人 / NPC，造成 1 点伤害、硬直与击退，累计 3 次倒地。 */
  function punch(playerX: number, playerZ: number, heading: number): CrowdCombatEvent | null {
    if (disposed) return null;
    const probe = probePunch(playerX, playerZ, heading);
    if (!probe) return null;
    const actor = actorById(probe.id);
    if (!actor) return null;
    const dx = actor.x - playerX, dz = actor.z - playerZ;
    return applyHit(actor, 'fist', dx, dz, probe.distance);
  }

  // ---- views / lifecycle -------------------------------------------------
  function activeTotals(): CrowdTotals {
    return totals({ classmate: activeCount.classmate, pedestrian: activeCount.pedestrian, staff: activeCount.staff });
  }

  function view(playerX: number, playerZ: number, heading: number): CrowdView {
    let nearby: CrowdNearby | null = null;
    let best = Infinity;
    const forwardX = Math.sin(heading), forwardZ = Math.cos(heading);
    for (const actor of actors) {
      if (!actor.active) continue;
      const dx = actor.x - playerX, dz = actor.z - playerZ;
      const distance = Math.hypot(dx, dz);
      if (distance >= best || distance > 6.5) continue;
      best = distance;
      const forward = dx * forwardX + dz * forwardZ;
      const side = Math.abs(dx * forwardZ - dz * forwardX);
      nearby = {
        id: actor.id, name: actor.name, role: actor.role, roleLabel: actor.roleLabel, detail: actor.detail,
        distance, hp: actor.hp, maxHp: actor.maxHp, downed: actor.downed, downLeft: actor.downLeft,
        canPunch: !actor.downed && distance <= 2.6 && forward > -.1 && side < .95,
      };
    }
    return {
      schedule: {
        id: currentSchedule.id, label: currentSchedule.label, period: currentSchedule.period, summary: currentSchedule.summary,
        clock: currentSchedule.clock, intensity: currentSchedule.intensity, peak: currentSchedule.peak,
        flow: currentSchedule.flow, target: currentSchedule.target, active: activeTotals(),
      },
      nearby,
    };
  }

  function stateOf(actor: Actor): CrowdActorState {
    return {
      id: actor.id, name: actor.name, role: actor.role, roleLabel: actor.roleLabel, detail: actor.detail,
      mode: actor.mode, zone: actor.zone, x: actor.x, y: actor.baseY, z: actor.z, heading: actor.heading,
      speed: actor.currentSpeed, hp: actor.hp, maxHp: actor.maxHp, downed: actor.downed, downLeft: actor.downLeft,
      tilt: actor.downK, active: actor.active,
    };
  }

  update(0, 0, currentSchedule.hour, null);

  return {
    group,
    /** 预分配的全部角色名额（桌面上限 58，移动端 35）。 */
    capacity,
    get count() { return capacity; },
    get activeCount() { return activeTotals(); },
    get schedule() { return currentSchedule; },
    update,
    view,
    probeWeapon,
    hitByWeapon,
    probePunch,
    punch,
    drainEvents() { return events.splice(0, events.length); },
    /** 当前活跃角色的只读快照，供调试、HUD 辅助与自动化测试使用。 */
    states() { return actors.filter(actor => actor.active).map(stateOf); },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const actor of actors) {
        if (actor.trafficPublished) removeTrafficAgent(actor.id);
        actor.active = false; actor.trafficPublished = false;
      }
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      for (const object of [torsoMesh, headMesh, hairMesh, armMesh, legMesh, bagMesh, hatMesh, shadowMesh, sparkMesh, ...rings.map(ring => ring.mesh)]) {
        geometries.add(object.geometry);
        const mat = object.material;
        if (Array.isArray(mat)) mat.forEach(item => materials.add(item)); else materials.add(mat);
      }
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(mat => mat.dispose());
      group.clear();
    },
  };
}

export type CampusCrowd = ReturnType<typeof createCampusCrowd>;
