/**
 * 潮卫校园生活街 · 食堂室内黄昏市集
 *
 * 把成片《潮卫校园生活街》里的四处场景分别复刻进两座食堂一层室内：
 *   第一食堂：1. 工夫茶铺（点单 → 摇杯 → 倒茶 → 出杯，小超举杯道谢）
 *             2. 甘草水果车（选果 → 现切现拌 → 出杯）
 *   第二食堂：3. 潮味粿条档口（下单 → 下锅现煮 → 上碗，热气腾腾）
 *             4. 草坪音乐角（开唱 / 鼓掌 / 欢呼，乐队与观众一起把黄昏唱热）
 *   另有小红书笔记《潮卫职一饭篇 · 只拍了二楼》的第一饭堂二楼档口内容
 *   （潮州粉花甲汤 / 百鱼百味 / 美味拌饭 / 原味汤粉王 / 特色套餐），
 *   以三维菜单牌 + 漫游信息卡的形式归属第一饭堂，数据源见 canteen-menu.ts。
 *   第二食堂另有实拍视频里的「华姐餐厅」室内内容（灯箱 / 标语墙 / 就餐区 / 光盘行动竖幅），
 *   由 huajie-restaurant.ts 建模并挂在本模块 group 下，归属 canteen-2。
 *
 * 约定与项目现有模块一致：
 * - 自包含：只依赖 three、student/mascot、canteen-halls 与同目录的 parts / sound；
 * - 不介入步行状态机：由 walk-scene 在每帧调用 update() 并把 near() 结果并入 activity；
 * - 所有随机/时间动画在 reducedMotion 下退化为静态姿态；
 * - 无 WebGL / 无 2D 画布（无头测试）时可安全创建与释放。
 */
import * as T from 'three';
import { createStudent } from './student';
import { createMascot, castMascotIds } from './mascot';
import { playLifeCue, type LifeCue } from './life-street-sound';
import { CANTEEN_HALLS, type CanteenId } from './canteen-halls';
import {
  createLifeMats, buildTeaKiosk, buildFruitCart, buildNoodleStall, buildStage,
  makeCup, makeNoodleBowl, addStringBulbs, makeLantern, addGlowPool,
  radialTexture, bubbleTexture, signTexture, menuTexture, B, C, SP, RB, add, type Mats,
} from './life-street-parts';
import { FIRST_CANTEEN_MENU, FIRST_CANTEEN_NAME, FIRST_CANTEEN_NOTE, firstCanteenMenuRows } from './canteen-menu';
import { buildHuajieRestaurant } from './huajie-restaurant';

// ---------------- 数据（UI 与三维共用） ----------------
export type LifeSpot = 'tea' | 'fruit' | 'noodle' | 'stage';
export type LifeStallSpot = 'tea' | 'fruit' | 'noodle';
export type LifeActivity = 'life-tea' | 'life-fruit' | 'life-noodle' | 'life-stage';

export const LIFE_ACTIVITIES: readonly LifeActivity[] = ['life-tea', 'life-fruit', 'life-noodle', 'life-stage'];

export function lifeSpotOf(activity: string | null | undefined): LifeSpot | null {
  return activity === 'life-tea' ? 'tea' : activity === 'life-fruit' ? 'fruit'
    : activity === 'life-noodle' ? 'noodle' : activity === 'life-stage' ? 'stage' : null;
}
export function lifeActivityOf(spot: LifeSpot): LifeActivity {
  return ('life-' + spot) as LifeActivity;
}

export interface LifeOption { id: string; label: string }
export interface LifeChoiceRow { key: string; label: string; multi?: boolean; options: LifeOption[]; defaults: string[] }
export interface LifeSpec {
  spot: LifeSpot; activity: LifeActivity; title: string; sub: string; action: string; item: string;
  rows: LifeChoiceRow[]; steps: string[]; doneLabel: string; againLabel: string; tip: string;
}
const opts = (...names: string[]): LifeOption[] => names.map(name => ({ id: name, label: name }));

export const LIFE_SPECS: Record<LifeSpot, LifeSpec> = {
  tea: {
    spot: 'tea', activity: 'life-tea', title: '工夫茶铺', sub: '凤凰单丛 · 现点现摇', action: '点一杯工夫茶', item: '鸭屎香柠檬茶',
    rows: [{ key: 'ice', label: '冰量', options: opts('正常冰', '少冰', '去冰'), defaults: ['少冰'] }],
    steps: ['点单', '摇杯', '倒茶', '出杯'], doneLabel: '已出杯', againLabel: '再点一杯',
    tip: '选好冰量后点「点单」，看店员摇杯、倒茶、出杯；小超会在柜台前举杯道谢。',
  },
  fruit: {
    spot: 'fruit', activity: 'life-fruit', title: '甘草水果车', sub: '现切现拌 · 酸甜开胃', action: '买一杯甘草水果', item: '甘草水果杯',
    rows: [{ key: 'fruit', label: '水果', options: opts('甘草杨桃', '甘草草莓', '甘草青芒', '甘草番石榴'), defaults: ['甘草草莓'] }],
    steps: ['选果', '现切现拌', '出杯'], doneLabel: '已出杯', againLabel: '再来一杯',
    tip: '挑一种水果，店员会现切现拌，最后撒上甘草汁与酸梅粉。',
  },
  noodle: {
    spot: 'noodle', activity: 'life-noodle', title: '潮味粿条', sub: '牛肉丸 · 猪杂 · 现煮汤粉', action: '来一碗粿条', item: '牛肉丸粿条',
    rows: [
      { key: 'main', label: '主食', options: opts('牛肉丸粿条', '猪杂粿条', '沙茶干粿'), defaults: ['牛肉丸粿条'] },
      { key: 'extra', label: '加料', multi: true, options: opts('加辣', '不要香菜', '加牛肉丸'), defaults: ['加辣'] },
    ],
    steps: ['下单', '下锅现煮', '上碗'], doneLabel: '已上碗', againLabel: '再来一碗',
    tip: '选主食和口味，师傅下锅现煮，起锅后热气腾腾地端到你面前。',
  },
  stage: {
    spot: 'stage', activity: 'life-stage', title: '草坪音乐角', sub: '黄昏开唱 · 潮卫之夜', action: '开唱', item: '草坪音乐会',
    rows: [], steps: [], doneLabel: '演出结束', againLabel: '再唱一首',
    tip: '站在发光圆环的麦克风前按 E 或点「开唱」，主唱、吉他手、键盘手和箱鼓手会一起开演；点「鼓掌」「欢呼」给乐队加油。',
  },
};

/** 根据已选项目拼出订单摘要（点单气泡 / 结果条共用）。 */
export function lifeSummary(spot: LifeSpot, choices: Record<string, string[] | undefined>): string {
  if (spot === 'tea') { const ice = choices.ice?.[0]; return `${LIFE_SPECS.tea.item}${ice ? ' · ' + ice : ''}`; }
  if (spot === 'fruit') return `${choices.fruit?.[0] ?? '甘草水果杯'} · 现切现拌`;
  if (spot === 'noodle') {
    const main = choices.main?.[0] ?? LIFE_SPECS.noodle.item;
    const extras = choices.extra ?? [];
    return [main, ...extras].join(' · ');
  }
  return LIFE_SPECS.stage.item;
}

// ---------------- 布局（世界坐标，位于两座食堂一层室内） ----------------
export interface LifePlace { x: number; z: number; ry: number; ax: number; az: number; r: number }
/** 每个对象所属的食堂：工夫茶铺与甘草水果车在第一食堂，潮味粿条与草坪音乐角在第二食堂。 */
export const LIFE_SPOT_CANTEEN: Record<LifeSpot, CanteenId> = {
  tea: 'canteen-1', fruit: 'canteen-1', noodle: 'canteen-2', stage: 'canteen-2',
};
/** 舞台整体缩放（4.38m 桁架在 4.27m 净高的室内留出余量）。 */
export const LIFE_STAGE_SCALE = .94;
/**
 * 摊位 / 舞台落位（世界坐标，室内地面 y=0.24）：
 * - 第一食堂（中心 10,-200）：工夫茶铺在西北角朝南、甘草水果车在中部偏东朝南，均面向南侧入口；
 * - 第二食堂（中心 240,-354）：潮味粿条靠南墙朝北、草坪音乐角在东端朝西，面向西侧入口与观众。
 * ax/az 为玩家触发交互的站位（对应柜台前 / 开唱圆环），r 为交互半径。
 */
export const LIFE_LAYOUT: Record<LifeSpot, LifePlace> = {
  tea: { x: 1.5, z: -209.3, ry: 0, ax: 1.5, az: -206.2, r: 4.6 },
  fruit: { x: 24.0, z: -203.5, ry: 0, ax: 24.0, az: -201.2, r: 4.4 },
  noodle: { x: 227.0, z: -336.6, ry: Math.PI, ax: 227.0, az: -339.0, r: 5.0 },
  stage: { x: 259.5, z: -356.5, ry: -Math.PI / 2, ax: 256.16, az: -356.5, r: 3.3 },
};

/** 把对象本地坐标 (lx, lz) 按摊位朝向换算到世界坐标与朝向。 */
function local(spot: LifeSpot, lx: number, lz: number, localYaw = 0) {
  const p = LIFE_LAYOUT[spot], c = Math.cos(p.ry), s = Math.sin(p.ry);
  return { x: p.x + lx * c + lz * s, z: p.z - lx * s + lz * c, ry: p.ry + localYaw };
}

const STALLS: LifeStallSpot[] = ['tea', 'fruit', 'noodle'];
const DURATIONS: Record<LifeStallSpot, number[]> = {
  tea: [.7, 1.9, 1.7, .8],
  fruit: [.6, 1.8, .8],
  noodle: [.7, 2.4, 1.0],
};
const CUES: Record<LifeStallSpot, LifeCue[]> = {
  tea: ['order', 'shake', 'pour', 'serve'],
  fruit: ['order', 'fruit', 'serve'],
  noodle: ['order', 'sizzle', 'serve'],
};
export const LIFE_SHOW_DURATION = 16;

// ---------------- 状态视图（UI 读取） ----------------
export type LifePhase = 'idle' | 'running' | 'done';
export interface LifeOrderView { phase: LifePhase; step: number; steps: number; stepProgress: number; progress: number; summary: string; done: boolean }
export type LifeShowPhase = 'idle' | 'playing' | 'ending';
export interface LifeShowView { phase: LifeShowPhase; t: number; duration: number; progress: number; claps: number; cheers: number; active: boolean }
export interface LifeSnapshot { tea: LifeOrderView; fruit: LifeOrderView; noodle: LifeOrderView; show: LifeShowView }

interface OrderState {
  phase: LifePhase; step: number; t: number; age: number; cue: number; announced: boolean;
  summary: string; choices: Record<string, string[]>;
}
function blankOrder(): OrderState {
  return { phase: 'idle', step: 0, t: 0, age: 0, cue: -1, announced: false, summary: '', choices: {} };
}

// ---------------- 人物骨架助手 ----------------
interface Actor {
  model: ReturnType<typeof createStudent>;
  group: T.Group;
  lArm: T.Object3D | null; rArm: T.Object3D | null; lFore: T.Object3D | null; rFore: T.Object3D | null;
  lHand: T.Object3D | null; rHand: T.Object3D | null; head: T.Object3D | null;
}

/** 场景内的通用人物（店员 / 乐手 / 顾客 / 主唱），关节名沿用 student.ts。 */
function makeActor(variant: 'senior-boy' | 'senior-girl', parent: T.Object3D, x: number, y: number, z: number, ry: number, reduced: boolean, name: string): Actor {
  const model = createStudent(variant, reduced);
  const group = model.group;
  group.name = `life-actor-${name}`;
  group.position.set(x, y, z);
  group.rotation.y = ry;
  parent.add(group);
  const joint = (n: string) => group.getObjectByName(n) ?? null;
  return {
    model, group,
    lArm: joint('left-arm'), rArm: joint('right-arm'), lFore: joint('left-forearm'), rFore: joint('right-forearm'),
    lHand: joint('left-hand'), rHand: joint('right-hand'), head: joint('head'),
  };
}
/** 在 student.update() 之后覆盖手臂姿态（肩 x/y/z，肘 x/z，腕 x）。 */
function arm(a: Actor, side: 'l' | 'r', sx: number, sy: number, sz: number, ex: number, ez = 0, hx?: number) {
  const shoulder = side === 'l' ? a.lArm : a.rArm;
  const fore = side === 'l' ? a.lFore : a.rFore;
  const hand = side === 'l' ? a.lHand : a.rHand;
  if (shoulder) shoulder.rotation.set(sx, sy, sz);
  if (fore) fore.rotation.set(ex, 0, ez);
  if (hand && hx !== undefined) hand.rotation.set(hx, 0, 0);
}
function nod(a: Actor, x: number, y = 0) { if (a.head) a.head.rotation.set(x, y, 0); }
function hideLegs(a: Actor) {
  for (const name of ['left-thigh', 'right-thigh', 'left-shin', 'right-shin', 'left-shoe', 'right-shoe']) {
    const part = a.group.getObjectByName(name); if (part) part.visible = false;
  }
}
/** 简笔木吉他：共鸣箱 + 音孔 + 琴颈 + 三根弦，挂在吉他手身前。 */
function makeGuitar(M: Mats) {
  const g = new T.Group(); g.name = 'life-guitar';
  add(g, RB(.34, .4, .1, .07), M.woodWarm, 0, 0, 0);
  add(g, RB(.28, .3, .08, .06), M.woodLight, 0, 0, .014);
  add(g, C(.068, .068, .012, 18), M.woodDark, 0, .035, .06, Math.PI / 2, 0, 0, false);
  add(g, B(.13, .028, .02), M.woodDark, 0, -.11, .066, 0, 0, 0, false);
  add(g, B(.055, .52, .05), M.woodDark, 0, .45, 0);
  add(g, B(.07, .12, .04), M.ink, 0, .76, 0, 0, 0, 0, false);
  for (const x of [-.02, 0, .02]) add(g, C(.004, .004, .5, 5), M.cream, x, .45, .03, 0, 0, 0, false);
  return g;
}

// ---------------- 主入口 ----------------
export function createLifeStreet(ground: (x: number, z: number) => number, reduced = false) {
  const group = new T.Group();
  group.name = 'campus-life-street';
  const M = createLifeMats();

  const glowTex = radialTexture([[0, 'rgba(255,255,255,.95)'], [.32, 'rgba(255,255,255,.5)'], [.7, 'rgba(255,255,255,.12)'], [1, 'rgba(255,255,255,0)']]);
  const steamTex = radialTexture([[0, 'rgba(255,255,255,.92)'], [.45, 'rgba(255,255,255,.4)'], [1, 'rgba(255,255,255,0)']]);
  const bubbleTextures = new Map<string, { texture: T.CanvasTexture; aspect: number }>();

  // -------- 1. 摊位与舞台（按所属食堂的室内地台落位） --------
  const groundAt = (x: number, z: number) => ground(x, z);
  const teaY = groundAt(LIFE_LAYOUT.tea.x, LIFE_LAYOUT.tea.z);
  const fruitY = groundAt(LIFE_LAYOUT.fruit.x, LIFE_LAYOUT.fruit.z);
  const noodleY = groundAt(LIFE_LAYOUT.noodle.x, LIFE_LAYOUT.noodle.z);
  const stageY = groundAt(LIFE_LAYOUT.stage.x, LIFE_LAYOUT.stage.z);
  const tea = buildTeaKiosk(M);
  tea.group.position.set(LIFE_LAYOUT.tea.x, teaY, LIFE_LAYOUT.tea.z);
  tea.group.rotation.y = LIFE_LAYOUT.tea.ry;
  const fruit = buildFruitCart(M);
  fruit.group.position.set(LIFE_LAYOUT.fruit.x, fruitY, LIFE_LAYOUT.fruit.z);
  fruit.group.rotation.y = LIFE_LAYOUT.fruit.ry;
  fruit.cup.position.y = 1.215;
  const noodle = buildNoodleStall(M);
  noodle.group.position.set(LIFE_LAYOUT.noodle.x, noodleY, LIFE_LAYOUT.noodle.z);
  noodle.group.rotation.y = LIFE_LAYOUT.noodle.ry;
  const stage = buildStage(M);
  stage.group.position.set(LIFE_LAYOUT.stage.x, stageY, LIFE_LAYOUT.stage.z);
  stage.group.rotation.y = LIFE_LAYOUT.stage.ry;
  stage.group.scale.setScalar(LIFE_STAGE_SCALE);
  group.add(tea.group, fruit.group, noodle.group, stage.group);
  const stallGroups: Record<LifeSpot, T.Group> = { tea: tea.group, fruit: fruit.group, noodle: noodle.group, stage: stage.group };
  // 第二饭堂 · 华姐餐厅：实拍视频里的档口灯箱、标语墙、就餐区与光盘行动竖幅（世界坐标建模）。
  const huajie = buildHuajieRestaurant(M);
  group.add(huajie.group);

  // 出品状态复位
  tea.heroCup.visible = false; tea.stream.visible = false; tea.shaker.visible = false; tea.liquid.scale.y = 0;
  noodle.hero.visible = false;
  const heroScale = 1.25;

  // -------- 2. 室内氛围：吊挂灯串、灯笼、入口横匾、导览牌、光池、点光源 --------
  const c1 = CANTEEN_HALLS['canteen-1'], c2 = CANTEEN_HALLS['canteen-2'];
  const signMeshes: T.Object3D[] = [];
  const emissiveSignMat = (tex: T.CanvasTexture, intensity = .35) => new T.MeshStandardMaterial({
    map: tex, roughness: .8, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: intensity, side: T.DoubleSide,
  });
  // 入口横匾：挂在两座食堂一层入口门楣上，面向各自到站镜头
  const hallSign = (id: CanteenId, x: number, y: number, z: number, ry: number, width: number, title: string, sub: string) => {
    const g = new T.Group(); g.name = `life-hall-sign-${id}`;
    g.position.set(x, y, z); g.rotation.y = ry;
    add(g, B(width + .12, .86, .1), M.greenDeep, 0, 0, 0, 0, 0, 0, false);
    const tex = signTexture({ title, sub, w: width, h: .76, bg: '#143d34', ink: '#ffd98f', subInk: '#f4e6c8', edge: '#d6a85c' });
    if (tex) {
      const sign = add(g, new T.PlaneGeometry(width, .76), emissiveSignMat(tex), 0, 0, .056, 0, 0, 0, false);
      sign.name = `life-hall-sign-${id}-text`;
      signMeshes.push(sign);
    }
    group.add(g);
  };
  hallSign('canteen-1', c1.entrance.x, 4.02, c1.entrance.z + .16, 0, 6.8, '潮卫校园生活街', `${FIRST_CANTEEN_NAME} · 工夫茶 · 甘草水果`);
  hallSign('canteen-2', c2.entrance.x - .16, 4.02, c2.entrance.z, -Math.PI / 2, 6.6, '潮卫校园生活街', '第二食堂 · 潮味粿条 · 草坪音乐角');

  // 导览牌：各食堂入口内侧一块，标注本食堂的摊位与互动
  const hallBoard = (id: CanteenId, x: number, y: number, z: number, ry: number, sub: string, list: string) => {
    const b = new T.Group(); b.name = `life-street-board-${id}`;
    b.position.set(x, y, z); b.rotation.y = ry;
    for (const px of [-1.08, 1.08]) add(b, C(.045, .06, 2.15, 8), M.woodDark, px, 1.075, 0);
    add(b, B(1.9, 1.16, .07), M.greenDeep, 0, 1.58, 0);
    add(b, B(1.92, .36, .06), M.greenDeep, 0, .82, 0);
    add(b, B(2.56, .08, .09), M.woodDark, 0, 2.13, 0);
    for (const px of [-1.08, 1.08]) add(b, SP(.055, 10, 8), M.brass, px, 2.2, 0, 0, 0, 0, false);
    const main = signTexture({ title: '潮卫校园生活街', sub, w: 1.8, h: 1.08, bg: '#143d34', ink: '#ffd98f', subInk: '#f4e6c8', edge: '#d6a85c' });
    if (main) {
      const sign = add(b, new T.PlaneGeometry(1.78, 1.04), emissiveSignMat(main, .3), 0, 1.58, .04, 0, 0, 0, false);
      signMeshes.push(sign);
    }
    const listTex = signTexture({ title: list, w: 1.8, h: .3, bg: '#7c2b1f', ink: '#ffe4ad' });
    if (listTex) {
      const sign = add(b, new T.PlaneGeometry(1.8, .3), emissiveSignMat(listTex, .3), 0, .82, .034, 0, 0, 0, false);
      signMeshes.push(sign);
    }
    for (const px of [-1.08, 1.08]) b.add(makeLantern(M, px, 1.42, .14, .72));
    group.add(b);
  };
  hallBoard('canteen-1', 14.5, teaY, -190.4, -1.0, `${FIRST_CANTEEN_NAME} · 一层`, '工夫茶 · 甘草水果');
  hallBoard('canteen-2', 214.5, noodleY, -349.5, -2.2, '第二食堂 · 一层', '潮味粿条 · 草坪音乐角');

  // 第一饭堂二楼档口菜单牌（参考小红书《潮卫职一饭篇 · 只拍了二楼》）：
  // 立在入口内侧偏东，向进来的人说明「这是第一饭堂的二楼美食」，与一层生活街摊位区分。
  const canteenMenuBoard = () => {
    const b = new T.Group(); b.name = 'life-canteen-menu-board';
    b.position.set(26.5, teaY, -191.6); b.rotation.y = -.55;
    for (const px of [-1.16, 1.16]) add(b, C(.045, .06, 2.35, 8), M.woodDark, px, 1.175, 0);
    add(b, B(2.5, 2.5, .08), M.greenDeep, 0, 1.68, 0);
    add(b, B(2.62, .12, .1), M.woodDark, 0, 2.96, 0);
    const tex = menuTexture('第一饭堂 · 二楼美食', firstCanteenMenuRows(), {
      bg: '#143d34', ink: '#f4e6c8', accent: '#ffd98f', w: 2.34, h: 2.34,
    });
    if (tex) {
      const sign = add(b, new T.PlaneGeometry(2.34, 2.34), emissiveSignMat(tex, .3), 0, 1.68, .046, 0, 0, 0, false);
      sign.name = 'life-canteen-menu-board-text';
      signMeshes.push(sign);
    }
    const note = signTexture({ title: FIRST_CANTEEN_NOTE, w: 2.5, h: .34, bg: '#7c2b1f', ink: '#ffe4ad' });
    if (note) {
      const strip = add(b, new T.PlaneGeometry(2.5, .34), emissiveSignMat(note, .3), 0, .62, .05, 0, 0, 0, false);
      signMeshes.push(strip);
    }
    for (const px of [-1.16, 1.16]) b.add(makeLantern(M, px, 1.6, .14, .72));
    group.add(b);
  };
  canteenMenuBoard();

  // 吊挂灯串与灯笼（挂在吊顶下方，避开摊位招牌与舞台桁架）
  const hangString = (a: T.Vector3, b: T.Vector3, sag: number, count: number) => {
    addStringBulbs(group, a, b, sag, count, M);
    for (const p of [a, b]) add(group, C(.006, .006, .1, 6), M.wire, p.x, p.y + .05, p.z, 0, 0, 0, false);
  };
  const c1StringY = c1.ceilingY - .06, c2StringY = c2.ceilingY - .06;
  for (const z of [-194.5, -200.0, -206.3]) hangString(new T.Vector3(-12.5, c1StringY, z), new T.Vector3(27, c1StringY, z), .45, 18);
  for (const [x, z] of [[4, -194.5], [22, -200.0], [12, -206.3]]) group.add(makeLantern(M, x, c1StringY - .45, z, 1));
  for (const x of [213.5, 221.5, 234, 245.5]) hangString(new T.Vector3(x, c2StringY, -372), new T.Vector3(x, c2StringY, -336), .55, 20);
  for (const [x, z] of [[213.5, -356], [234, -350], [245.5, -366]]) group.add(makeLantern(M, x, c2StringY - .55, z, 1));

  // 室内吊灯：自带发光灯条，白天也点亮室内
  const ceilingLamp = (x: number, z: number, y: number) => {
    for (const dx of [-.5, .5]) add(group, C(.006, .006, .22, 6), M.wire, x + dx, y + .14, z, 0, 0, 0, false);
    add(group, B(1.36, .07, .16), M.woodDark, x, y, z, 0, 0, 0, false);
    add(group, B(1.24, .025, .11), M.strip, x, y - .045, z, 0, 0, 0, false);
  };
  const c1LampY = c1.ceilingY - .28, c2LampY = c2.ceilingY - .28;
  for (const [x, z] of [[-5, -205], [8, -199.5], [21, -195], [28, -204], [9, -210.5]]) ceilingLamp(x, z, c1LampY);
  for (const [x, z] of [[213.5, -352], [213.5, -366], [224, -337.5], [225, -357], [227, -371], [240, -342], [240, -365], [250, -340], [250, -370], [264, -344]]) ceilingLamp(x, z, c2LampY);

  // 地面暖光池（摊位 / 舞台 / 入口）
  const pools: { mesh: T.Mesh; material: T.MeshBasicMaterial; base: number; show: boolean }[] = [];
  const pool = (x: number, z: number, radius: number, color: string, base: number, show = false) => {
    const mesh = addGlowPool(group, x, z, radius, glowTex, color, groundAt(x, z) + .02);
    const material = mesh.material as T.MeshBasicMaterial;
    pools.push({ mesh, material, base, show });
  };
  const poolAt = (spot: LifeSpot, lx: number, lz: number, radius: number, color: string, base: number, show = false) => {
    const p = local(spot, lx, lz);
    pool(p.x, p.z, radius, color, base, show);
  };
  poolAt('tea', 0, 2.3, 3.1, '#ffc070', .95);
  poolAt('fruit', 0, 2.3, 2.8, '#ffb060', .85);
  poolAt('noodle', 0, 2.6, 3.7, '#ffb870', 1);
  poolAt('stage', 0, 3.9, 5.5, '#ffc070', 1, true);
  pool(c1.entrance.x, c1.entrance.z - 1.2, 3.6, '#ffc98a', .7);
  pool(26.5, -191.6, 2.3, '#ffc98a', .55);
  pool(c2.entrance.x + 1.5, c2.entrance.z, 3.6, '#ffc98a', .7);
  pool(246, -340.5, 4.4, '#ffc98a', .8);

  // 点光源（室内白天也开，夜里与演出时更亮）
  const lights: T.PointLight[] = [];
  const light = (x: number, y: number, z: number, base: number, distance: number, onShow = false) => {
    const l = new T.PointLight('#ffcf8a', 0, distance, 2);
    l.position.set(x, y, z); l.userData.base = base; l.userData.onShow = onShow;
    group.add(l); lights.push(l);
  };
  const lightAt = (spot: LifeSpot, lx: number, lz: number, y: number, base: number, distance: number, onShow = false) => {
    const p = local(spot, lx, lz * (spot === 'stage' ? LIFE_STAGE_SCALE : 1));
    light(p.x, y, p.z, base, distance, onShow);
  };
  lightAt('tea', 0, 1.7, teaY + 2.7, 42, 12);
  lightAt('fruit', 0, 1.6, fruitY + 2.8, 36, 11);
  lightAt('noodle', 0, 2.0, noodleY + 2.7, 54, 14);
  lightAt('stage', 0, 2.6, stageY + 3.6, 74, 20, true);
  light(c1.x - 10, c1.ceilingY - .55, c1.z - 3, 46, 22);
  light(c1.x + 10, c1.ceilingY - .55, c1.z + 4, 46, 22);
  light(c2.entrance.x + 5, c2.ceilingY - .55, c2.entrance.z, 52, 24);
  light(c2.x - 16, c2.ceilingY - .55, c2.z - 16, 52, 24);
  light(c2.x + 6, c2.ceilingY - .55, c2.z + 14, 52, 24);
  light(246, c2.ceilingY - .55, -340, 48, 20);

  // -------- 3. 气泡与蒸汽 --------
  let now = 0;
  interface BubbleSlot {
    sprite: T.Sprite; material: T.SpriteMaterial; aspect: number; born: number; until: number;
    baseHeight: number; bob: number; baseY: number;
  }
  const bubbles: BubbleSlot[] = [];
  function makeBubble(parent: T.Object3D, x: number, y: number, z: number, height = .46): BubbleSlot {
    const material = new T.SpriteMaterial({ transparent: true, depthWrite: false, opacity: 0, toneMapped: false });
    const sprite = new T.Sprite(material);
    sprite.position.set(x, y, z); sprite.visible = false; sprite.renderOrder = 6; sprite.name = 'life-bubble';
    parent.add(sprite);
    const slot: BubbleSlot = { sprite, material, aspect: 1, born: -99, until: -99, baseHeight: height, bob: bubbles.length * .9, baseY: y };
    bubbles.push(slot);
    return slot;
  }
  function say(slot: BubbleSlot, text: string, seconds: number, accent = '#e2703a') {
    if (typeof document === 'undefined') return;
    const key = accent + '|' + text;
    let hit = bubbleTextures.get(key);
    if (!hit) {
      const made = bubbleTexture(text, accent);
      if (!made) return;
      hit = made; bubbleTextures.set(key, made);
    }
    if (slot.material.map !== hit.texture) { slot.material.map = hit.texture; slot.material.needsUpdate = true; }
    slot.aspect = hit.aspect; slot.born = now; slot.until = now + seconds;
    slot.sprite.visible = true; slot.material.opacity = 0;
    slot.sprite.scale.set(slot.baseHeight * hit.aspect, slot.baseHeight, 1);
  }
  function hush(slot: BubbleSlot) { slot.sprite.visible = false; slot.material.opacity = 0; slot.until = -99; }

  const bubbleTeaAt = local('tea', 2.05, 2.25);
  const bubbleGirlAt = local('tea', 3.0, 2.68);
  const bubbleFruitAt = local('fruit', -.2, 1.1);
  const bubbleNoodleAt = local('noodle', 0, 1.6);
  const bubbleGuestAt = local('noodle', 1.75, 1.95);
  const bubbleTeaXiaochao = makeBubble(group, bubbleTeaAt.x, teaY + 2.42, bubbleTeaAt.z);
  const bubbleTeaGirl = makeBubble(group, bubbleGirlAt.x, teaY + 2.36, bubbleGirlAt.z, .42);
  const bubbleFruit = makeBubble(group, bubbleFruitAt.x, fruitY + 3.12, bubbleFruitAt.z);
  const bubbleNoodle = makeBubble(group, bubbleNoodleAt.x, noodleY + 3.92, bubbleNoodleAt.z, .5);
  const bubbleNoodleCustomer = makeBubble(group, bubbleGuestAt.x, noodleY + 2.4, bubbleGuestAt.z);
  const bubbleSinger = makeBubble(stage.group, .55, 2.86, 1.86);
  // 观众在舞台本地坐标里面向 +Z（舞台正面朝西），换算到第二食堂室内世界坐标
  const audienceLocal: [number, number][] = [[-3.3, 7.6], [-2.3, 6.0], [2.3, 6.0], [3.3, 7.6]];
  const audienceWorld = audienceLocal.map(([lx, lz]) => local('stage', lx * LIFE_STAGE_SCALE, lz * LIFE_STAGE_SCALE));
  const audienceBubbles: BubbleSlot[] = [];
  for (const p of audienceWorld) audienceBubbles.push(makeBubble(group, p.x, stageY + 2.32, p.z, .44));

  interface SteamSlot { group: T.Group; sprites: T.Sprite[]; materials: T.SpriteMaterial[]; offsets: [number, number][]; seed: number }
  const steams: SteamSlot[] = [];
  function makeSteam(parent: T.Object3D, x: number, y: number, z: number, count: number, spread: number, seed: number, size = 1): SteamSlot {
    const holder = new T.Group(); holder.position.set(x, y, z); holder.name = 'life-steam';
    parent.add(holder);
    const slot: SteamSlot = { group: holder, sprites: [], materials: [], offsets: [], seed };
    for (let i = 0; i < count; i++) {
      const material = new T.SpriteMaterial({ map: steamTex ?? null, color: '#fff8ec', transparent: true, depthWrite: false, opacity: 0, toneMapped: false });
      const sprite = new T.Sprite(material); sprite.visible = false; sprite.renderOrder = 4;
      const a = i * 2.4 + seed, r = spread * (i ? 1 : 0);
      slot.offsets.push([Math.cos(a) * r, Math.sin(a) * r]);
      holder.add(sprite); slot.sprites.push(sprite); slot.materials.push(material);
      sprite.scale.set(.3 * size, .3 * size, 1);
    }
    steams.push(slot);
    return slot;
  }
  const steamHero = makeSteam(noodle.group, .35, 1.12, .42, 4, .1, .3);
  const steamPotA = makeSteam(noodle.group, -1.55, 1.36, .1, 3, .12, 1.7, 1.25);
  const steamPotB = makeSteam(noodle.group, -.72, 1.31, .2, 2, .08, 2.9, .95);

  // -------- 4. 人物 --------
  // 工夫茶铺：店员（身后）+ 小超与女伴（柜台前，保留原镜头中的相对站位与朝向）
  const baristaAt = local('tea', .2, -.58, 0);
  const xiaochaoAt = local('tea', 2.05, 2.25, .5 - Math.PI);
  const teaGirlAt = local('tea', 3.0, 2.68, .32 - Math.PI);
  const barista = makeActor('senior-girl', group, baristaAt.x, teaY, baristaAt.z, baristaAt.ry, reduced, 'tea-barista');
  const xiaochao = makeActor('senior-boy', group, xiaochaoAt.x, teaY, xiaochaoAt.z, xiaochaoAt.ry, reduced, 'xiaochao');
  const teaGirl = makeActor('senior-girl', group, teaGirlAt.x, teaY, teaGirlAt.z, teaGirlAt.ry, reduced, 'xiaochao-girl');
  // 小超举杯时手里的成品杯（跟着人物根节点，位置对齐举起的右手）
  const xiaochaoCup = makeCup(.95, M);
  xiaochaoCup.position.set(-.294, 2.44, .56); xiaochaoCup.rotation.y = .5; xiaochaoCup.visible = false;
  xiaochao.group.add(xiaochaoCup);

  // 甘草水果车：店员在车后
  const vendorAt = local('fruit', -.2, .55, 0);
  const vendor = makeActor('senior-girl', group, vendorAt.x, fruitY, vendorAt.z, vendorAt.ry, reduced, 'fruit-vendor');

  // 潮味粿条：师傅在锅后 + 等餐的女生
  const chefAt = local('noodle', -1.1, .42, 0);
  const guestAt = local('noodle', 1.75, 1.95, Math.PI);
  const chef = makeActor('senior-boy', group, chefAt.x, noodleY, chefAt.z, chefAt.ry, reduced, 'noodle-chef');
  const noodleGirl = makeActor('senior-girl', group, guestAt.x, noodleY, guestAt.z, guestAt.ry, reduced, 'noodle-guest');
  const guestBowl = makeNoodleBowl(M);
  guestBowl.scale.setScalar(.82); guestBowl.position.set(0, 1.47, .36); guestBowl.visible = false;
  noodleGirl.group.add(guestBowl);

  // 食堂里驻足排队 / 闲聊的同学
  const onlooker = makeActor('senior-girl', group, 20.2, fruitY, -200.6, 2.22, reduced, 'street-onlooker');
  const loiterer = makeActor('senior-boy', group, 5.8, teaY, -205.0, -2.35, reduced, 'street-loiterer');
  const queueGirl = makeActor('senior-girl', group, 229.8, noodleY, -340.6, -.86, reduced, 'noodle-queue');

  // 草坪音乐角：主唱、吉他手、键盘手、箱鼓手（都在舞台本地坐标里）
  const DECK_STAGE_Y = .36;
  const singer = makeActor('senior-girl', stage.group, .55, DECK_STAGE_Y, 1.86, 0, reduced, 'singer');
  const guitarist = makeActor('senior-boy', stage.group, -.95, DECK_STAGE_Y, 1.95, -.08, reduced, 'guitarist');
  const guitar = makeGuitar(M);
  guitar.position.set(-.1, 1.2, .3); guitar.rotation.set(-.24, .1, -1.02);
  guitarist.group.add(guitar);
  const keyboardist = makeActor('senior-girl', stage.group, -2.0, DECK_STAGE_Y, .72, 0, reduced, 'keyboardist');
  const drummer = makeActor('senior-boy', stage.group, 1.95, DECK_STAGE_Y - .62, .5, 0, reduced, 'drummer');
  hideLegs(drummer);

  // 观众：四个吉祥物（面向舞台）
  interface Fan { holder: T.Group; mascot: ReturnType<typeof createMascot>; arms: (T.Object3D | undefined)[]; rest: number[]; baseY: number; phase: number; id: string }
  const fans: Fan[] = [];
  const fanIds = castMascotIds.slice(0, audienceWorld.length);
  audienceWorld.forEach((p, i) => {
    const id = fanIds[i % fanIds.length];
    const mascot = createMascot(id, `life-audience-${i}-${id}`);
    mascot.group.scale.setScalar(1.16); mascot.group.position.y = .18;
    const holder = new T.Group(); holder.name = `life-fan-${i}`;
    holder.position.set(p.x, stageY, p.z);
    holder.rotation.y = Math.PI + (i < 2 ? -.16 : .16);
    holder.add(mascot.group); group.add(holder);
    const arms = ['left-arm', 'right-arm'].map(name => mascot.group.getObjectByName(name) as T.Object3D | undefined);
    fans.push({ holder, mascot, arms, rest: arms.map(a => (a?.userData.restZ as number | undefined) ?? 0), baseY: stageY, phase: i * 1.3, id });
  });

  // -------- 5. 状态 --------
  const orders: Record<LifeStallSpot, OrderState> = { tea: blankOrder(), fruit: blankOrder(), noodle: blankOrder() };
  const show = { phase: 'idle' as LifeShowPhase, t: 0, claps: 0, cheers: 0, clapUntil: -99, cheerUntil: -99, nextBubbleAt: 1.0, beat: 0 };
  let ambientAt = 8;

  function stepProgress(spot: LifeStallSpot): number {
    const o = orders[spot]; const dur = DURATIONS[spot];
    if (o.phase === 'idle') return 0;
    if (o.phase === 'done') return 1;
    return T.MathUtils.clamp(o.t / dur[Math.min(o.step, dur.length - 1)], 0, 1);
  }
  function overallProgress(spot: LifeStallSpot): number {
    const o = orders[spot]; const dur = DURATIONS[spot];
    const total = dur.reduce((a, b) => a + b, 0);
    if (o.phase === 'idle') return 0;
    if (o.phase === 'done') return 1;
    let done = 0; for (let i = 0; i < o.step; i++) done += dur[i];
    return T.MathUtils.clamp((done + Math.min(o.t, dur[o.step])) / total, 0, 1);
  }
  function view(spot: LifeStallSpot): LifeOrderView {
    const o = orders[spot];
    return {
      phase: o.phase, step: o.step, steps: DURATIONS[spot].length, stepProgress: stepProgress(spot),
      progress: overallProgress(spot), summary: o.phase === 'idle' ? '' : o.summary, done: o.phase === 'done',
    };
  }
  function snapshot(): LifeSnapshot {
    return {
      tea: view('tea'), fruit: view('fruit'), noodle: view('noodle'),
      show: {
        phase: show.phase, t: show.t, duration: LIFE_SHOW_DURATION, progress: Math.min(1, show.t / LIFE_SHOW_DURATION),
        claps: show.claps, cheers: show.cheers, active: show.phase !== 'idle',
      },
    };
  }

  /** 下单：记录选择并把对应摊位切到制作流程（step0 起播）。 */
  function order(spot: LifeStallSpot, choices: Record<string, string[] | undefined> = {}): boolean {
    const spec = LIFE_SPECS[spot];
    const clean: Record<string, string[]> = {};
    for (const row of spec.rows) {
      const picked = (choices[row.key] ?? row.defaults).filter(v => row.options.some(o => o.id === v));
      const values = picked.length ? picked : [...row.defaults];
      clean[row.key] = row.multi ? values : [values[0]];
    }
    const o = orders[spot];
    o.phase = 'running'; o.step = 0; o.t = 0; o.age = 0; o.cue = -1; o.announced = false;
    o.choices = clean; o.summary = lifeSummary(spot, clean);
    // 复位该摊位的成品与气泡
    if (spot === 'tea') {
      tea.heroCup.visible = false; tea.liquid.scale.y = 0; tea.stream.visible = false; tea.shaker.visible = false;
      xiaochaoCup.visible = false; hush(bubbleTeaXiaochao); hush(bubbleTeaGirl);
    } else if (spot === 'fruit') {
      fruit.cup.position.set(-.55, 1.215, .18); fruit.cup.rotation.set(0, 0, 0); fruit.cup.scale.setScalar(1);
      hush(bubbleFruit);
    } else {
      noodle.hero.visible = false; noodle.hero.scale.setScalar(heroScale);
      guestBowl.visible = false; hush(bubbleNoodle); hush(bubbleNoodleCustomer);
    }
    return true;
  }

  function startShow(): boolean {
    if (show.phase === 'playing') return false;
    show.phase = 'playing'; show.t = 0; show.claps = 0; show.cheers = 0; show.nextBubbleAt = 1.0; show.beat = 0;
    show.clapUntil = -99; show.cheerUntil = -99;
    for (const b of audienceBubbles) hush(b);
    hush(bubbleSinger);
    playLifeCue('applause');
    return true;
  }
  function clap(): boolean {
    if (show.phase === 'idle') return false;
    show.claps += 1; show.clapUntil = now + 1.5;
    playLifeCue('applause');
    const texts = ['好听！', '太棒了！', '唱得真好！'];
    const i = (show.claps + show.beat) % audienceBubbles.length;
    say(audienceBubbles[i], texts[show.claps % texts.length], 1.7);
    return true;
  }
  function cheer(): boolean {
    if (show.phase === 'idle') return false;
    show.cheers += 1; show.cheerUntil = now + 2.2;
    playLifeCue('cheer');
    say(audienceBubbles[0], '再来一首！', 2.3, '#d2553a');
    say(audienceBubbles[3], '潮卫之夜！', 2.3, '#1f6f5a');
    return true;
  }
  /** 离开漫游 / 重置场景时把演出与制作流程收尾。 */
  function cancel() {
    show.phase = 'idle'; show.t = 0; show.claps = 0; show.cheers = 0; show.clapUntil = -99; show.cheerUntil = -99;
    for (const b of bubbles) hush(b);
    for (const s of steams) { s.group.visible = true; }
    for (const spot of STALLS) { orders[spot] = blankOrder(); }
    tea.heroCup.visible = false; tea.liquid.scale.y = 0; tea.stream.visible = false; tea.shaker.visible = false;
    xiaochaoCup.visible = false; guestBowl.visible = false; fruit.cup.position.set(-.55, 1.215, .18); fruit.cup.rotation.set(0, 0, 0);
    noodle.hero.visible = false; noodle.hero.scale.setScalar(heroScale);
  }

  // -------- 6. 近场判定与点击 --------
  function near(x: number, z: number): LifeSpot | null {
    let best: LifeSpot | null = null, bestD = Infinity;
    for (const spot of ['tea', 'fruit', 'noodle', 'stage'] as LifeSpot[]) {
      const p = LIFE_LAYOUT[spot];
      const d = (x - p.ax) ** 2 + (z - p.az) ** 2;
      if (d <= p.r * p.r && d < bestD) { best = spot; bestD = d; }
    }
    return best;
  }
  function picked(ray: T.Raycaster, activity: string | null | undefined): boolean {
    const spot = lifeSpotOf(activity);
    if (!spot) return false;
    // 只对实体网格求交：气泡 Sprite 需要 Raycaster.camera 且不应挡住点击。
    const meshes: T.Mesh[] = [];
    stallGroups[spot].traverse(obj => { if ((obj as T.Mesh).isMesh) meshes.push(obj as T.Mesh); });
    return ray.intersectObjects(meshes, false).length > 0;
  }

  // -------- 7. 每帧动画 --------
  function animateTea(time: number) {
    const o = orders.tea; const p = stepProgress('tea');
    barista.model.update(time, 0, false);
    if (o.phase === 'idle') {
      nod(barista, .04 + .03 * Math.sin(time * 1.1), .22 * Math.sin(time * .37));
    } else if (o.phase === 'running' && o.step === 0) {
      arm(barista, 'r', -.42, 0, -.22, -.75, .12); arm(barista, 'l', -.22, 0, .16, -.5, -.08);
      nod(barista, .1 + .04 * Math.sin(time * 6));
    } else if (o.phase === 'running' && o.step === 1) {
      const w = reduced ? 0 : Math.sin(time * 26), w2 = reduced ? 0 : Math.sin(time * 26 + 2.1);
      arm(barista, 'l', -.95, 0, .24 + w * .06, -1.45 + w2 * .07, -.1);
      arm(barista, 'r', -.95, 0, -.22 - w * .12, -1.45 + w * .17, .1);
      nod(barista, .16, .05 * w);
    } else if (o.phase === 'running' && o.step === 2) {
      arm(barista, 'l', -1.08, 0, .74, -.42, 0, -.4); arm(barista, 'r', -.72, 0, -.26, -1.15, .1);
      nod(barista, .2);
    } else if (o.phase === 'running') {
      arm(barista, 'r', -.62, 0, -.4, -.95, .18); nod(barista, -.05, -.08);
    } else if (o.age < 1.8) {
      arm(barista, 'r', -.62, 0, -.42, -.95, .2); nod(barista, -.05);
    } else {
      nod(barista, .04 + .03 * Math.sin(time * 1.2), .2 * Math.sin(time * .4 + 1));
    }
    const shakeOn = o.phase === 'running' && o.step === 1;
    const pourOn = o.phase === 'running' && o.step === 2;
    tea.shaker.visible = shakeOn || pourOn;
    if (shakeOn) {
      const k = reduced ? 0 : 1, t = time * 26;
      tea.shaker.position.set(.2 + Math.sin(t) * .03 * k, 1.56 + Math.abs(Math.sin(t)) * .07 * k, .05 + Math.cos(t) * .04 * k);
      tea.shaker.rotation.set(.15 * Math.sin(t) * k, 0, .3 * Math.sin(t + 1) * k);
    } else if (pourOn) {
      tea.shaker.position.set(1.0, 1.6, .3);
      tea.shaker.rotation.set(0, 0, -.95 * Math.min(1, p * 4));
    }
    tea.stream.visible = pourOn;
    if (pourOn) tea.stream.scale.y = reduced ? 1 : .86 + .14 * Math.sin(time * 18);
    tea.heroCup.visible = (o.phase === 'running' && o.step >= 2) || o.phase === 'done';
    if (pourOn) tea.liquid.scale.y = Math.max(.02, Math.min(1, p * 1.06));
    else tea.liquid.scale.y = tea.heroCup.visible ? 1 : 0;

    // 小超与女伴
    xiaochao.model.update(time, 0, false);
    teaGirl.model.update(time, 0, false);
    const served = o.phase === 'done';
    xiaochaoCup.visible = served && o.age < 4.6;
    if (served && o.age < 4.6) {
      arm(xiaochao, 'r', -2.15, 0, -.12, -.32, 0, .1);
      nod(xiaochao, -.08, -.12);
      if (!reduced) {
        const c = Math.sin(time * 15);
        arm(teaGirl, 'r', -1.0, 0, -.26 - .1 * c, -1.35, .2);
        arm(teaGirl, 'l', -1.0, 0, .26 + .1 * c, -1.35, -.2);
      }
      nod(teaGirl, -.05, .2);
    } else {
      nod(xiaochao, .03 * Math.sin(time * .9 + .4), .1 * Math.sin(time * .31));
      nod(teaGirl, .03 * Math.sin(time * .8), .25 * Math.sin(time * .27 + .8));
    }
  }

  function animateFruit(time: number) {
    const o = orders.fruit; const p = stepProgress('fruit');
    vendor.model.update(time, 0, false);
    if (o.phase === 'idle') {
      nod(vendor, .08 + .03 * Math.sin(time * 1.2), .25 * Math.sin(time * .33));
    } else if (o.phase === 'running' && o.step === 0) {
      arm(vendor, 'r', -.9, -.2, -.25, -.5, .1); arm(vendor, 'l', -.2, 0, .14, -.45, -.08);
      nod(vendor, .22, .1);
    } else if (o.phase === 'running' && o.step === 1) {
      const w = reduced ? 0 : Math.sin(time * 17);
      arm(vendor, 'l', -.92, 0, .25, -1.3 + w * .07, -.15);
      arm(vendor, 'r', -.92, 0, -.25, -1.3 - w * .07, .15);
      nod(vendor, .14, .04 * w);
    } else if (o.phase === 'running') {
      arm(vendor, 'r', -.75, 0, -.35, -.55, .2); nod(vendor, -.05);
    } else if (o.age < 1.6) {
      arm(vendor, 'r', -.72, 0, -.38, -.6, .2); nod(vendor, -.05);
    } else {
      nod(vendor, .08 + .03 * Math.sin(time * 1.2), .22 * Math.sin(time * .3 + 2));
    }
    // 制作中的水果杯：选果时在托盘上方，现切现拌时被举起摇匀，出杯后落回台面
    const cup = fruit.cup;
    if (o.phase === 'running' && o.step === 1) {
      const k = reduced ? 0 : 1, t = time * 9;
      cup.position.set(-.38, 1.44 + Math.abs(Math.sin(t)) * .1 * k, .06 + Math.cos(t) * .03 * k);
      cup.rotation.set(.18 * Math.sin(t) * k, 0, .32 * Math.sin(t + .8) * k);
    } else if (o.phase === 'running' && o.step === 2) {
      const lift = Math.sin(Math.min(1, p * 1.15) * Math.PI);
      cup.position.set(-.55, 1.215 + lift * .38, .18); cup.rotation.set(0, lift * .8, 0);
    } else {
      cup.position.set(-.55, 1.215, .18); cup.rotation.set(0, 0, 0);
    }
  }

  function animateNoodle(time: number) {
    const o = orders.noodle; const p = stepProgress('noodle');
    chef.model.update(time, 0, false);
    if (o.phase === 'idle') {
      arm(chef, 'r', -.5, 0, -.3, -.9, .12);
      nod(chef, .12 + .03 * Math.sin(time * 1.1), .18 * Math.sin(time * .36));
    } else if (o.phase === 'running' && o.step === 0) {
      arm(chef, 'r', -.6, 0, -.28, -1.05, .14); arm(chef, 'l', -.2, 0, .16, -.5, -.08);
      nod(chef, .08 + .06 * Math.sin(time * 7));
    } else if (o.phase === 'running' && o.step === 1) {
      const w = reduced ? 0 : Math.sin(time * 4.2);
      arm(chef, 'r', -.95, w * .3, -.5, -.45 + w * .14, 0);
      arm(chef, 'l', -.55, 0, .55, -.6, -.25);
      nod(chef, .2, .08 * Math.sin(time * 2.1));
    } else if (o.phase === 'running' && o.step === 2) {
      const carry = Math.sin(Math.min(1, p * 1.2) * Math.PI);
      arm(chef, 'r', -1.05, 0, -.2, -1.0 - carry * .15, .15);
      arm(chef, 'l', -1.05, 0, .2, -1.0 - carry * .15, -.15);
      nod(chef, .16);
    } else if (o.age < 1.8) {
      arm(chef, 'r', -.7, 0, -.35, -.75, .15); arm(chef, 'l', -.4, 0, .3, -.5, -.12);
      nod(chef, .05);
    } else {
      arm(chef, 'r', -.5, 0, -.3, -.9, .12);
      nod(chef, .12 + .03 * Math.sin(time * 1.1), .18 * Math.sin(time * .36 + 1));
    }
    // 成品碗：上碗时"当"地一下落在台面
    if (o.phase === 'running' && o.step === 2) {
      const pop = reduced ? 1 : Math.min(1, p * 3.2), over = Math.sin(pop * Math.PI) * .12;
      noodle.hero.visible = true;
      noodle.hero.scale.setScalar(heroScale * (.55 + .45 * pop + over));
    } else if (o.phase === 'done') {
      noodle.hero.visible = true;
      noodle.hero.scale.setScalar(heroScale * (reduced || o.age > .35 ? 1 : 1 + .08 * Math.sin(o.age / .35 * Math.PI)));
    }
    // 等餐女生
    noodleGirl.model.update(time, 0, false);
    const served = o.phase === 'done';
    guestBowl.visible = served && o.age < 5.2;
    if (served && o.age < 5.2) {
      arm(noodleGirl, 'l', -.95, 0, .18, -1.25, -.2); arm(noodleGirl, 'r', -.95, 0, -.18, -1.25, .2);
      nod(noodleGirl, .2, .05 * Math.sin(time * 1.4));
    } else {
      nod(noodleGirl, .03 * Math.sin(time * .8 + .5), .18 * Math.sin(time * .3 + 2));
    }
    void p;
  }

  function animatePerformers(time: number) {
    const b = reduced ? 0 : time * 1.733; // 104 BPM
    const beat = Math.sin(b * Math.PI); // 每拍一次的起伏
    const on = show.phase !== 'idle';
    const ending = show.phase === 'ending';

    // 主唱：右手持麦贴近嘴边，左手随拍向观众挥起；收尾时鞠躬
    singer.model.update(time, 0, false);
    if (ending) {
      arm(singer, 'r', -.5, .3, -.16, -1.5, .1); arm(singer, 'l', -.35, 0, .22, -.6, 0);
      nod(singer, .42);
      singer.group.position.y = DECK_STAGE_Y;
    } else if (on) {
      arm(singer, 'r', -1.02, .35, -.35, -2.05, .12);
      arm(singer, 'l', -.32, 0, 1.55 + .6 * beat, -.38 - .25 * Math.max(0, beat), 0, -.2);
      nod(singer, -.06 + .07 * Math.abs(beat), .1 * Math.sin(b * Math.PI * .5));
      singer.group.position.y = DECK_STAGE_Y + .035 * Math.abs(beat);
      singer.group.rotation.z = .05 * Math.sin(b * Math.PI * .5);
    } else {
      singer.group.position.y = DECK_STAGE_Y; singer.group.rotation.z = 0;
      nod(singer, .03 * Math.sin(time * 1.2), .2 * Math.sin(time * .32));
    }

    // 吉他手：左手按弦、右手扫弦
    guitarist.model.update(time, 0, false);
    if (ending) {
      arm(guitarist, 'l', -.3, 0, .2, -.5, -.1); arm(guitarist, 'r', -.3, 0, -.2, -.5, .1); nod(guitarist, .3);
      guitarist.group.position.y = DECK_STAGE_Y;
    } else if (on) {
      const strum = Math.sin(b * Math.PI * 2);
      arm(guitarist, 'r', -.62, -.05, -.42, -1.1 + .22 * strum, .18, -.2);
      arm(guitarist, 'l', -.86, .3, .52, -1.0, -.35);
      nod(guitarist, .06 + .06 * beat, -.1);
      guitarist.group.position.y = DECK_STAGE_Y + .02 * Math.abs(beat);
    } else {
      arm(guitarist, 'r', -.3, 0, -.26, -.85, .1); arm(guitarist, 'l', -.55, .15, .38, -.9, -.2);
      guitarist.group.position.y = DECK_STAGE_Y;
      nod(guitarist, .05 + .03 * Math.sin(time * 1.1), .15 * Math.sin(time * .3 + 1));
    }

    // 键盘手：双手在琴键上交替起落
    keyboardist.model.update(time, 0, false);
    if (ending) {
      arm(keyboardist, 'l', -.25, 0, .2, -.4, -.1); arm(keyboardist, 'r', -.25, 0, -.2, -.4, .1); nod(keyboardist, .3);
    } else if (on) {
      arm(keyboardist, 'l', -.85 + .06 * Math.sin(b * Math.PI * 2), 0, -.06, -.25 - .1 * Math.max(0, Math.sin(b * Math.PI * 2)), 0, -.2);
      arm(keyboardist, 'r', -.85 - .06 * Math.sin(b * Math.PI * 2), 0, .06, -.25 - .1 * Math.max(0, -Math.sin(b * Math.PI * 2)), 0, -.2);
      nod(keyboardist, .08 + .06 * beat, 0);
      keyboardist.group.rotation.z = .035 * Math.sin(b * Math.PI * .5);
    } else {
      arm(keyboardist, 'l', -.78, 0, -.04, -.3, 0); arm(keyboardist, 'r', -.78, 0, .04, -.3, 0);
      keyboardist.group.rotation.z = 0;
      nod(keyboardist, .06 * Math.sin(time * 1.3), .16 * Math.sin(time * .28 + 2));
    }

    // 箱鼓手（坐姿，双腿隐藏）：双手交替拍鼓面
    drummer.model.update(time, 0, false);
    if (ending) {
      arm(drummer, 'l', -.35, 0, .2, -.5, -.1); arm(drummer, 'r', -.35, 0, -.2, -.5, .1); nod(drummer, .3);
    } else if (on) {
      const d = Math.sin(b * Math.PI * 2);
      arm(drummer, 'r', -.6 + .1 * Math.max(0, d), 0, -.1, -.35 - .16 * Math.max(0, d), 0, .1);
      arm(drummer, 'l', -.6 + .1 * Math.max(0, -d), 0, .1, -.35 - .16 * Math.max(0, -d), 0, .1);
      nod(drummer, .08 + .07 * beat, .05 * d);
    } else {
      arm(drummer, 'r', -.56, 0, -.1, -.4, 0); arm(drummer, 'l', -.56, 0, .1, -.4, 0);
      nod(drummer, .12 + .03 * Math.sin(time * 1.2), .15 * Math.sin(time * .3));
    }
  }

  function animateFans(time: number) {
    const b = reduced ? 0 : time * 1.733;
    const beat = Math.sin(b * Math.PI);
    const on = show.phase !== 'idle' && show.phase !== 'ending';
    const cheerBoost = reduced ? 0 : Math.max(0, Math.min(1, (show.cheerUntil - time) / 2.2));
    const clapAmt = reduced ? 0 : Math.max(0, Math.min(1, (show.clapUntil - time) / 1.5));
    fans.forEach((fan, i) => {
      const moving = on && !reduced;
      fan.mascot.animate(time + i * .7, false);
      const bounce = on ? (reduced ? 0 : .06 + .07 * Math.abs(Math.sin(b * Math.PI + fan.phase))) + cheerBoost * .12 * Math.abs(Math.sin(time * 9 + i)) : 0;
      fan.holder.position.y = fan.baseY + bounce;
      const [la, ra] = fan.arms;
      if (la) {
        if (clapAmt > .05) {
          const c = reduced ? 0 : Math.sin(time * 16 + i);
          la.rotation.set(-1.15, 0, fan.rest[0] + .1 - .06 * c);
        } else if (on) {
          const amt = .72 + .28 * Math.sin(b * Math.PI + i * .8);
          la.rotation.set(-.35, 0, fan.rest[0] + 2.3 * amt);
        } else {
          la.rotation.set(.05 * Math.sin(time * .9 + i), 0, fan.rest[0] + .05 * Math.sin(time * 1.2 + i));
        }
      }
      if (ra) {
        if (clapAmt > .05) {
          const c = reduced ? 0 : Math.sin(time * 16 + i);
          ra.rotation.set(-1.15, 0, fan.rest[1] - .1 + .06 * c);
        } else if (on) {
          const amt = .72 + .28 * Math.sin(b * Math.PI + i * .8 + Math.PI);
          ra.rotation.set(-.35, 0, fan.rest[1] - 2.3 * amt);
        } else {
          ra.rotation.set(.05 * Math.sin(time * .9 + i + 1), 0, fan.rest[1] - .05 * Math.sin(time * 1.2 + i));
        }
      }
    });
  }

  function update(time: number, dt: number, night: number, px?: number, pz?: number) {
    now = time;
    const sdt = Math.min(Math.max(dt, 0), .05);

    // 1) 订单状态机
    for (const spot of STALLS) {
      const o = orders[spot]; const dur = DURATIONS[spot];
      if (o.phase === 'running') {
        o.t += sdt;
        while (o.step < dur.length - 1 && o.t >= dur[o.step]) { o.t -= dur[o.step]; o.step += 1; }
        if (o.cue !== o.step) { o.cue = o.step; playLifeCue(CUES[spot][o.step]); }
        if (o.step === dur.length - 1 && o.t >= dur[o.step]) {
          o.phase = 'done'; o.t = dur[o.step]; o.age = 0;
        }
      } else if (o.phase === 'done') {
        o.age += sdt;
      }
      // 出杯 / 上碗时的一次性播报
      if (o.phase === 'done' && !o.announced) {
        o.announced = true;
        if (spot === 'tea') {
          say(bubbleTeaXiaochao, `${o.summary}，谢谢！`, 3.8);
          say(bubbleTeaGirl, '好喝！', 2.8, '#d2553a');
        } else if (spot === 'fruit') {
          say(bubbleFruit, `${o.summary}`, 3.6);
        } else {
          say(bubbleNoodle, `${o.summary}`, 4.2);
          say(bubbleNoodleCustomer, '好香啊！', 3.2, '#d2553a');
        }
      }
    }

    // 2) 演出状态机
    if (show.phase === 'playing') {
      show.t += sdt;
      if (show.t >= show.nextBubbleAt && show.t < LIFE_SHOW_DURATION - 1.4) {
        const even = show.beat % 2 === 0;
        say(audienceBubbles[0], even ? '好听！' : '唱得真好！', 2.2);
        say(audienceBubbles[2], even ? '再来一首！' : '潮卫之夜！', 2.2, even ? '#d2553a' : '#1f6f5a');
        if (show.beat % 2 === 1) say(audienceBubbles[3], '好听！', 2.0);
        show.beat += 1; show.nextBubbleAt += 2.9;
      }
      if (show.t >= LIFE_SHOW_DURATION) {
        show.phase = 'ending'; show.t = 0;
        say(bubbleSinger, '谢谢大家！', 2.6);
        playLifeCue('applause');
      }
    } else if (show.phase === 'ending') {
      show.t += sdt;
      if (show.t >= 2.6) { show.phase = 'idle'; show.t = 0; }
    }

    // 3) 人物动画
    animateTea(time);
    animateFruit(time);
    animateNoodle(time);
    animatePerformers(time);
    animateFans(time);

    // 4) 闲时招呼：玩家走近时，小超会隔一会儿喊一单
    if (px !== undefined && pz !== undefined && orders.tea.phase === 'idle' && time >= ambientAt) {
      const d2 = (px - LIFE_LAYOUT.tea.ax) ** 2 + (pz - LIFE_LAYOUT.tea.az) ** 2;
      if (d2 < 13 * 13 && d2 > 2) {
        say(bubbleTeaXiaochao, `老板，来一杯${LIFE_SPECS.tea.item}！`, 3.2);
        ambientAt = time + 14;
      } else ambientAt = time + 3;
    }

    // 5) 蒸汽：汤锅常开，成品碗与等餐同学手里的大碗更浓
    const potStrength = .24 + .2 * night;
    steamUpdate(steamPotA, time, potStrength);
    steamUpdate(steamPotB, time, potStrength * .85);
    steamUpdate(steamHero, time, noodle.hero.visible ? .5 + .2 * night : 0);
    void guestBowl;

    // 6) 灯光与夜景色调（室内灯白天也开，入夜与演出时更暖更亮）
    const showBoost = show.phase === 'playing' ? 1 : show.phase === 'ending' ? .55 : 0;
    const indoorOn = .42 + .58 * night;
    for (const l of lights) {
      const flicker = reduced ? 1 : .95 + .05 * Math.sin(time * 6.3 + l.position.x * .7);
      l.intensity = indoorOn * (l.userData.base as number) * (1 + showBoost * (l.userData.onShow ? .55 : .18)) * flicker;
    }
    M.bulb.emissiveIntensity = 1.1 + night * 2.1 + (reduced ? 0 : showBoost * .5 * (.82 + .18 * Math.sin(time * 7)));
    M.lantern.emissiveIntensity = .6 + night * 1.7;
    M.strip.emissiveIntensity = .9 + night * 1.7 + (reduced ? 0 : showBoost * 1.2 * (.8 + .2 * Math.sin(time * 5)));
    const ringMat = stage.ring.material as T.MeshBasicMaterial;
    ringMat.opacity = .5 + (reduced ? 0 : .2 * Math.sin(time * 2.4)) + showBoost * .22 + (onStageProximity(px, pz) ? .15 : 0);
    for (const lm of stage.lampMats) lm.emissiveIntensity = .75 + night * 1.4 + showBoost * (reduced ? 1.1 : 1.1 + .6 * Math.sin(time * 6));
    for (const p of pools) p.material.opacity = (.14 + night * .3 + (p.show ? showBoost * .1 : 0)) * p.base;
    for (const lm of signMats()) lm.emissiveIntensity = .35 + night * .5;

    // 7) 气泡与蒸汽的淡入淡出
    for (const b of bubbles) {
      if (!b.sprite.visible) continue;
      const rem = b.until - time;
      if (rem <= 0) { b.sprite.visible = false; b.material.opacity = 0; continue; }
      const fadeIn = Math.min(1, Math.max(0, (time - b.born) / .16));
      b.material.opacity = Math.min(fadeIn, Math.min(1, rem / .35));
      const pop = 1 + (reduced ? 0 : .07 * Math.sin(Math.min(1, (time - b.born) / .2) * Math.PI));
      b.sprite.scale.set(b.baseHeight * b.aspect * pop, b.baseHeight * pop, 1);
      b.sprite.position.y = b.baseY + (reduced ? 0 : Math.sin(time * 2.1 + b.bob) * .035);
    }
  }

  function steamUpdate(s: SteamSlot, time: number, strength: number) {
    for (let i = 0; i < s.sprites.length; i++) {
      const sp = s.sprites[i], mat = s.materials[i];
      if (strength <= .001) { sp.visible = false; mat.opacity = 0; continue; }
      sp.visible = true;
      const ph = (time * (.26 + i * .03) + i * .37 + s.seed) % 1;
      const spread = i ? 1 + ph * .7 : 0;
      sp.position.set(s.offsets[i][0] * spread + (reduced ? 0 : Math.sin(time * 1.3 + i) * .05), ph * 1.2, s.offsets[i][1] * spread);
      const size = .24 + ph * .66;
      sp.scale.set(size, size, 1);
      mat.opacity = strength * Math.pow(Math.sin(Math.PI * ph), 1.4);
    }
  }
  function onStageProximity(px?: number, pz?: number) {
    if (px === undefined || pz === undefined) return false;
    const p = LIFE_LAYOUT.stage;
    return (px - p.ax) ** 2 + (pz - p.az) ** 2 < 9;
  }
  function signMats(): T.MeshStandardMaterial[] {
    const list: T.MeshStandardMaterial[] = [];
    for (const obj of signMeshes) {
      if (obj instanceof T.Mesh && obj.material instanceof T.MeshStandardMaterial && obj.material.emissiveMap) list.push(obj.material);
    }
    return list;
  }

  // 初始呈静止态
  cancel();

  function dispose() {
    huajie.dispose();
    for (const a of [barista, xiaochao, teaGirl, vendor, chef, noodleGirl, onlooker, loiterer, queueGirl, singer, guitarist, keyboardist, drummer]) a.model.dispose();
    for (const f of fans) f.mascot.dispose();
    for (const b of bubbles) { b.sprite.removeFromParent(); b.material.dispose(); }
    for (const t of bubbleTextures.values()) t.texture.dispose();
    bubbleTextures.clear();
    for (const l of lights) l.dispose();
    for (const p of pools) { p.mesh.geometry.dispose(); p.material.dispose(); }
    glowTex?.dispose(); steamTex?.dispose();
    const geometries = new Set<T.BufferGeometry>(), materials = new Set<T.Material>();
    group.traverse(object => {
      if (!(object instanceof T.Mesh)) return;
      geometries.add(object.geometry);
      if (Array.isArray(object.material)) object.material.forEach(m => materials.add(m)); else materials.add(object.material);
    });
    geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose());
    for (const k of Object.keys(M)) {
      const value = (M as Record<string, unknown>)[k];
      if (value instanceof T.Material) value.dispose();
      else if (value instanceof T.BufferGeometry) value.dispose();
    }
    group.clear();
  }

  return {
    group,
    update, near, picked, order, startShow, clap, cheer, cancel, snapshot,
    get orders() { return orders; },
    get show() { return show; },
    dispose,
  };
}

export type LifeStreet = ReturnType<typeof createLifeStreet>;
