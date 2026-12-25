/**
 * 图书馆一层室内 · 可步入的「知识与健康交汇」阅览关卡。
 *
 * 依据用户提供的小红书参考帖（《潮卫图书馆大揭秘2.0》与《知识与健康交汇的场所》）建模：
 * - 入口：通透玻璃幕墙 + 红绿防撞条、闸机、绿帘；
 * - 中庭：两层通高、满顶筒灯、二层玻璃栏板连廊、圆白柱、总服务台、电梯、大屏、自助借还机、
 *   期刊架、白色休闲椅 + 圆几，木饰面标语墙；
 * - 安静自习区（北侧）：深灰裸顶 + 悬吊长条灯、白柱上的「自由 平等」等宣传画、木桌木椅、成排书架；
 * - 休闲阅览区（南侧）：木色格子书架墙、白色桶椅 + 圆桌、浅木长桌 + 黑钢腿、拱形门洞里的「书吧」与吊灯；
 * - 标识文案：入馆须知、开放时间、分区牌、还书点、卫生间、保持安静等。
 *
 * 坐标使用世界坐标（图书馆中心 95,-125，正门朝东 +X，地面标高 0.58 与桥头广场齐平）。
 * 全部为程序几何 + Canvas 贴图，无外部资源；无 WebGL / 无 2D 画布环境（单元测试）下可安全创建。
 */
import * as THREE from 'three';
import {
  LIBRARY_HOURS, LIBRARY_ORG, LIBRARY_POSTERS, LIBRARY_RULES, LIBRARY_SLOGANS,
  LIBRARY_ZONE_LABELS, type LibraryZone,
} from './library-info';
import { SECURITY_NOTICES, drawAutoDoorSign, drawSecurityNotice } from './security-notice';

export const LIBRARY_FLOOR_Y = 0.58;
export const LIBRARY_ATRIUM_CEILING_Y = 9.55;
export const LIBRARY_MEZZANINE_Y = 4.96;
export const LIBRARY_ROOM_CEILING_Y = 4.9;

/**
 * 平面范围（世界坐标）。正门在 +X 一侧，x 越小越深入馆内。
 *
 * 建筑本体是沿椭圆弧展开的环形楼体（library.ts 的 crescent 幕墙）：
 * 外圈半径 .726–.99 为弧形玻璃幕墙，内圈围出一座椭圆中庭（长轴 92.9m、短轴 91.5m），
 * 正面底层留出直通入口通道。室内一层即落在该椭圆的庭院里，东侧以弧形幕墙内缘为界，
 * 入口通道（x≥117.3）穿过楼体接玻璃门厅。
 */
export const LIBRARY_PLAN = {
  frontX: 135.1,
  westX: 106,
  /** 入口通道（穿过弧形楼体的门厅）半宽。 */
  slotHalf: 8.7,
  /** 弧形玻璃幕墙内缘椭圆：中心 (cx, cz)，沿世界 X 的半轴 a、沿世界 Z 的半轴 b。 */
  shell: { cx: 72.04, cz: -125, a: 46.43, b: 45.74 },
  /** 二层连廊围合的通高挑空：x 从 voidMinX 到 voidMaxX。 */
  voidMinX: 110.5,
  voidMaxX: 134.4,
  voidHalf: 7.6,
  /** 安静自习区（北侧）：南、北墙 与 弧形楼体之内。 */
  quiet: { minX: 64.45, maxX: 106, minZ: -156, maxZ: -122.2 },
  /** 休闲阅览区（南侧）。 */
  leisure: { minX: 64.45, maxX: 106, minZ: -117.8, maxZ: -93.9 },
  /** 休闲阅览区里的书吧内室（隔墙 x=82 以西）。 */
  nook: { minX: 64.45, maxX: 81.85, minZ: -112.4, maxZ: -93.9 },
  partitionX: 82,
  portal: { minZ: -106.2, maxZ: -98.2 },
  /** 西墙（x=106）上的门洞。 */
  doorQuiet: { minZ: -153, maxZ: -141.5 },
  doorLeisure: { minZ: -106.5, maxZ: -97.5 },
  turnstileX: 131.6,
  /** 总服务台（中庭北侧、自习区入口前）。 */
  serviceDesk: { x: 112.6, z: -135.6 },
} as const;

const CENTER_Z = -125;
const SHELL = LIBRARY_PLAN.shell;

/** 弧形幕墙内缘在给定 x 处的半宽（|z+125| 的上限）。 */
export function shellHalfWidth(x: number) {
  const t = (x - SHELL.cx) / SHELL.a;
  return Math.abs(t) >= 1 ? 0 : SHELL.b * Math.sqrt(1 - t * t);
}

/** 一层中庭（椭圆庭院东半部 + 入口通道）在 x 处的半宽。 */
export function atriumHalfWidth(x: number) {
  return Math.max(LIBRARY_PLAN.slotHalf, shellHalfWidth(x));
}

export function insideLibraryAtrium(x: number, z: number) {
  const { frontX, westX } = LIBRARY_PLAN;
  return x >= westX && x <= frontX && Math.abs(z - CENTER_Z) <= atriumHalfWidth(x);
}

/** 通高挑空在 x 处的半宽：贴着弧形幕墙留 0.6m 连廊边带，入口通道两侧留 1.1m 连廊。 */
export function voidHalfWidth(x: number) {
  const { voidMinX, voidMaxX, voidHalf } = LIBRARY_PLAN;
  if (x < voidMinX || x > voidMaxX) return -1;
  return Math.max(voidHalf, shellHalfWidth(x) - .6);
}

export function insideLibraryVoid(x: number, z: number) {
  return Math.abs(z - CENTER_Z) <= voidHalfWidth(x);
}

function inRect(r: { minX: number; maxX: number; minZ: number; maxZ: number }, x: number, z: number) {
  return x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
}

export type { LibraryZone };

/** 角色所在分区：中庭 / 安静自习区 / 休闲阅览区；不在馆内返回 null。 */
export function libraryZoneAt(x: number, z: number): LibraryZone | null {
  if (inRect(LIBRARY_PLAN.quiet, x, z)) return 'quiet';
  if (inRect(LIBRARY_PLAN.leisure, x, z)) return 'leisure';
  if (insideLibraryAtrium(x, z)) return 'atrium';
  return null;
}

export function libraryZoneLabel(x: number, z: number): string | null {
  const zone = libraryZoneAt(x, z);
  return zone ? LIBRARY_ZONE_LABELS[zone] : null;
}

/** 室内地面范围（含墙内区域），用于步行高度判定。 */
export function insideLibraryInterior(x: number, z: number) {
  return libraryZoneAt(x, z) !== null;
}

/** 角色头顶的室内吊顶标高；室外返回 null。用于跟随镜头避免穿出吊顶。 */
export function libraryInteriorCeilingAt(x: number, z: number): number | null {
  const zone = libraryZoneAt(x, z);
  if (zone === 'quiet' || zone === 'leisure') return LIBRARY_ROOM_CEILING_Y;
  if (zone === 'atrium') return insideLibraryVoid(x, z) ? LIBRARY_ATRIUM_CEILING_Y : LIBRARY_MEZZANINE_Y;
  return null;
}

// ---------------------------------------------------------------------------
// Canvas 贴图（牌示、海报、标语、屏幕）
// ---------------------------------------------------------------------------
type Ctx = CanvasRenderingContext2D;
const SANS = '"Microsoft YaHei","PingFang SC","Noto Sans SC","Hiragino Sans GB",sans-serif';
const KAI = '"STKaiti","KaiTi","Kaiti SC","Microsoft YaHei",serif';

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function spacedText(ctx: Ctx, text: string, cx: number, y: number, spacing: number) {
  const chars = Array.from(text);
  const widths = chars.map(ch => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, chars.length - 1);
  let x = cx - total / 2;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  chars.forEach((ch, i) => { ctx.fillText(ch, x + widths[i] / 2, y); x += widths[i] + spacing; });
}

function verticalText(ctx: Ctx, text: string, cx: number, top: number, step: number) {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  Array.from(text).forEach((ch, i) => ctx.fillText(ch, cx, top + i * step));
}

function wrapLines(ctx: Ctx, text: string, maxWidth: number) {
  const lines: string[] = [];
  let line = '';
  for (const ch of Array.from(text)) {
    if (ch === '\n') { lines.push(line); line = ''; continue; }
    if (line && ctx.measureText(line + ch).width > maxWidth) { lines.push(line); line = ch; }
    else line += ch;
  }
  if (line) lines.push(line);
  return lines;
}

/** 入馆须知牌（参考帖两则文案合并）。 */
function drawNoticeBoard(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = '#f5f0e3'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#175247'; ctx.lineWidth = 12; ctx.strokeRect(18, 18, w - 36, h - 36);
  ctx.strokeStyle = '#b99253'; ctx.lineWidth = 2; ctx.strokeRect(34, 34, w - 68, h - 68);
  ctx.fillStyle = '#134a3f'; ctx.fillRect(36, 36, w - 72, 128);
  ctx.fillStyle = '#f6e6b8'; ctx.font = `600 24px ${SANS}`;
  spacedText(ctx, LIBRARY_ORG, w / 2, 70, 4);
  ctx.fillStyle = '#ffffff'; ctx.font = `700 62px ${SANS}`;
  spacedText(ctx, '入馆须知', w / 2, 126, 18);
  ctx.fillStyle = '#175247'; ctx.fillRect(18, 170, w - 36, 5);

  let y = 214;
  const left = 70, maxWidth = w - 150;
  LIBRARY_RULES.forEach((rule, index) => {
    ctx.fillStyle = '#134a3f';
    ctx.beginPath(); ctx.arc(left - 8, y - 4, 17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = `700 21px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(index + 1), left - 8, y - 3);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#134a3f'; ctx.font = `700 29px ${SANS}`;
    ctx.fillText(rule.title, left + 22, y + 5);
    y += 38;
    ctx.fillStyle = '#39342c'; ctx.font = `500 23px ${SANS}`;
    for (const line of wrapLines(ctx, rule.text, maxWidth)) { ctx.fillText(line, left + 22, y); y += 31; }
    y += 15;
  });
  ctx.fillStyle = '#8a7a5a'; ctx.font = `500 19px ${SANS}`; ctx.textAlign = 'center';
  ctx.fillText('潮州卫生健康职业学院图书馆 · 请自觉遵守，共建安静整洁的阅读环境', w / 2, h - 52);
}

function drawOpenHours(ctx: Ctx, w: number, h: number) {
  // 640 × 420：开放时间牌（周二至周日 8:30—21:30，周一闭馆）
  ctx.fillStyle = '#1c3f36'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#d7b56d'; ctx.lineWidth = 8; ctx.strokeRect(12, 12, w - 24, h - 24);
  ctx.fillStyle = '#f2d48f'; ctx.font = `700 46px ${SANS}`; spacedText(ctx, '开放时间', w / 2, 68, 14);
  ctx.fillStyle = '#fffaf0'; ctx.font = `600 54px ${SANS}`; spacedText(ctx, '周二至周日', w / 2, 150, 8);
  // “8:30—21:30” 用宽字距大字突出
  ctx.font = `700 86px ${SANS}`; spacedText(ctx, '8:30—21:30', w / 2, 246, 4);
  ctx.fillStyle = '#2c4f63'; roundRect(ctx, w / 2 - 190, 310, 380, 58, 29); ctx.fill();
  ctx.fillStyle = '#ffe6ad'; ctx.font = `600 30px ${SANS}`; spacedText(ctx, '每周一闭馆 · 请刷校园卡过闸', w / 2, 341, 2);
}

/** 入口通道展板：竖向大字 + 副题（参考帖入口两侧的宣传展板）。 */
function drawExhibitPanel(ctx: Ctx, w: number, h: number, title: string, sub: string, color: string) {
  ctx.fillStyle = color; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255,255,255,.10)';
  ctx.beginPath(); ctx.moveTo(0, h * .62); ctx.quadraticCurveTo(w * .5, h * .44, w, h * .66); ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(250,236,200,.85)'; ctx.lineWidth = 5; ctx.strokeRect(16, 16, w - 32, h - 32);
  ctx.fillStyle = '#fff7e2'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const chars = Array.from(title);
  const step = Math.min(h * .19, (h * .68) / chars.length);
  ctx.font = `700 ${Math.round(step * .84)}px ${KAI}`;
  chars.forEach((ch, i) => ctx.fillText(ch, w / 2, h * .1 + step * (i + .5)));
  ctx.font = `600 24px ${SANS}`;
  ctx.fillStyle = 'rgba(255,240,210,.88)';
  spacedText(ctx, sub, w / 2, h - 44, 6);
}

function drawValuePoster(ctx: Ctx, w: number, h: number, title: string, theme: string) {
  const red = theme === 'red';
  const back = red ? ['#a52c2b', '#711a1c'] : ['#2a567f', '#173252'];
  const grad = ctx.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, back[0]); grad.addColorStop(1, back[1]);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
  // 水墨远山
  ctx.fillStyle = red ? 'rgba(255,214,170,.16)' : 'rgba(190,226,255,.16)';
  ctx.beginPath(); ctx.moveTo(0, h * .82);
  ctx.quadraticCurveTo(w * .22, h * .62, w * .42, h * .76);
  ctx.quadraticCurveTo(w * .62, h * .56, w * .82, h * .74);
  ctx.quadraticCurveTo(w * .93, h * .68, w, h * .78);
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(246,224,170,.75)'; ctx.lineWidth = 3; ctx.strokeRect(14, 14, w - 28, h - 28);
  const [a, b] = title.split(' ');
  ctx.fillStyle = '#fff8e8'; ctx.font = `700 104px ${KAI}`;
  verticalText(ctx, a ?? title, w * .68, 150, 112);
  if (b) verticalText(ctx, b, w * .36, 206, 112);
  // 印章
  ctx.fillStyle = '#c8402f'; roundRect(ctx, w * .56, h - 108, 58, 58, 6); ctx.fill();
  ctx.fillStyle = '#fff2df'; ctx.font = `700 22px ${SANS}`;
  ctx.fillText('潮卫', w * .56 + 29, h - 88); ctx.fillText('图宣', w * .56 + 29, h - 64);
}

function drawGreenReadingPoster(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = '#f3f7ee'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#1f6b4a'; ctx.lineWidth = 12; ctx.strokeRect(10, 10, w - 20, h - 20);
  ctx.fillStyle = '#1f6b4a'; ctx.font = `700 40px ${KAI}`;
  verticalText(ctx, '读书点亮心灵', w * .62, 108, 50);
  ctx.fillStyle = '#57795b'; ctx.font = `600 26px ${KAI}`;
  verticalText(ctx, '书香浸润校园', w * .3, 132, 40);
  // 翻开的书
  ctx.fillStyle = '#3d86a8'; ctx.beginPath();
  ctx.moveTo(w * .5, h * .78); ctx.lineTo(w * .2, h * .71); ctx.lineTo(w * .2, h * .86); ctx.lineTo(w * .5, h * .93); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2b6f8f'; ctx.beginPath();
  ctx.moveTo(w * .5, h * .78); ctx.lineTo(w * .8, h * .71); ctx.lineTo(w * .8, h * .86); ctx.lineTo(w * .5, h * .93); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#eaf3f5'; ctx.beginPath();
  ctx.moveTo(w * .5, h * .77); ctx.lineTo(w * .24, h * .715); ctx.lineTo(w * .24, h * .84); ctx.lineTo(w * .5, h * .9); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.beginPath();
  ctx.moveTo(w * .5, h * .77); ctx.lineTo(w * .76, h * .715); ctx.lineTo(w * .76, h * .84); ctx.lineTo(w * .5, h * .9); ctx.closePath(); ctx.fill();
}

function drawRoomSign(ctx: Ctx, w: number, h: number, text: string, sub?: string) {
  ctx.fillStyle = '#143f36'; roundRect(ctx, 0, 0, w, h, 26); ctx.fill();
  ctx.strokeStyle = '#d8b56c'; ctx.lineWidth = 5; roundRect(ctx, 9, 9, w - 18, h - 18, 20); ctx.stroke();
  ctx.fillStyle = '#fff7e4'; ctx.font = `700 ${Math.round(h * (sub ? .4 : .5))}px ${SANS}`;
  spacedText(ctx, text, w / 2, sub ? h * .4 : h * .52, 8);
  if (sub) { ctx.fillStyle = '#e8cc8e'; ctx.font = `600 ${Math.round(h * .2)}px ${SANS}`; spacedText(ctx, sub, w / 2, h * .74, 3); }
}

function drawWoodSloganWall(ctx: Ctx, w: number, h: number) {
  // 木饰面 + 壁龛 + 竖排标语（参考帖大厅木格壁龛）
  const grad = ctx.createLinearGradient(0, 0, w, 0); grad.addColorStop(0, '#c79f68'); grad.addColorStop(.5, '#d2ac76'); grad.addColorStop(1, '#c39a62');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(120,85,45,.25)'; ctx.lineWidth = 2;
  for (let x = 26; x < w; x += 38) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 6, h); ctx.stroke(); }
  const cols = LIBRARY_SLOGANS.feature;
  cols.forEach((text, i) => {
    const cx = w * (0.2 + i * 0.3);
    ctx.fillStyle = '#6a4a28'; ctx.fillRect(cx - 72, 34, 144, 122);
    ctx.fillStyle = '#4d341b'; ctx.fillRect(cx - 62, 44, 124, 102);
    ctx.fillStyle = '#e7cfa3'; ctx.fillRect(cx - 62, 128, 124, 18);
    ctx.fillStyle = '#2b2117'; ctx.font = `700 92px ${KAI}`;
    const cs = Array.from(text);
    const size = cs.length === 2 ? 78 : 56;
    ctx.font = `700 ${size}px ${KAI}`;
    verticalText(ctx, text, cx, 118 + (cs.length === 2 ? 0 : 0), size + 6);
  });
}

function drawScroll(ctx: Ctx, w: number, h: number) {
  ctx.clearRect(0, 0, w, h);
  const paper = ctx.createLinearGradient(0, 0, 0, h); paper.addColorStop(0, '#f3e9d2'); paper.addColorStop(1, '#e6d7b6');
  ctx.fillStyle = paper; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#7a5a36'; ctx.lineWidth = 10; ctx.strokeRect(6, 6, w - 12, h - 12);
  ctx.fillStyle = '#23201b'; ctx.font = `700 104px ${KAI}`;
  verticalText(ctx, LIBRARY_SLOGANS.scroll, w / 2, 118, 122);
  ctx.fillStyle = '#b8382a'; roundRect(ctx, w / 2 - 26, h - 100, 52, 52, 4); ctx.fill();
  ctx.fillStyle = '#f7ead2'; ctx.font = `700 19px ${SANS}`; ctx.fillText('潮卫', w / 2, h - 82); ctx.fillText('图宣', w / 2, h - 60);
}

function drawVerticalMotto(ctx: Ctx, w: number, h: number, text: string) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#f0e6cf'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#8f6f45'; ctx.lineWidth = 8; ctx.strokeRect(4, 4, w - 8, h - 8);
  const n = Array.from(text).length;
  const step = Math.min(78, (h - 90) / Math.max(1, n - 1));
  ctx.fillStyle = '#26211a'; ctx.font = `700 ${Math.min(76, step * .92)}px ${KAI}`;
  verticalText(ctx, text, w / 2, 60, step);
}

function drawFeatureShelfHeader(ctx: Ctx, w: number, h: number, text: string) {
  ctx.fillStyle = '#143f36'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f5d98f'; ctx.font = `700 ${Math.round(h * .58)}px ${SANS}`;
  spacedText(ctx, text, w / 2, h * .53, 10);
}

function drawQuietRules(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = '#f7f4ec'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#2c5f55'; ctx.lineWidth = 10; ctx.strokeRect(12, 12, w - 24, h - 24);
  ctx.fillStyle = '#235248'; ctx.font = `700 52px ${SANS}`; spacedText(ctx, '安静自习区公约', w / 2, 96, 6);
  ctx.fillStyle = '#b58d4d'; ctx.fillRect(70, 136, w - 140, 4);
  const lines = [
    ['保持安静', '不大声说话、朗读、追逐打闹；手机请调至静音。'],
    ['文明阅读', '不长期占座、不占位；个人物品请自行保管，丢失责任自负。'],
    ['爱护公物', '不在书刊上涂画、批注、撕页，阅后请及时归位或放入「还书点」。'],
    ['违禁物品', '食品、饮料（瓶装水除外）及易燃易爆、管制刀具等危险物品不得入馆。'],
  ];
  let y = 196;
  lines.forEach(([title, body]) => {
    ctx.fillStyle = '#1c4a41'; ctx.font = `700 34px ${SANS}`; ctx.textAlign = 'left'; ctx.fillText(title, 72, y);
    y += 44;
    ctx.fillStyle = '#3b372f'; ctx.font = `500 27px ${SANS}`;
    for (const line of wrapLines(ctx, body, w - 148)) { ctx.fillText(line, 72, y); y += 38; }
    y += 20;
  });
  ctx.fillStyle = '#8a7c62'; ctx.font = `600 23px ${SANS}`; ctx.textAlign = 'center'; ctx.fillText('静心 · 专注 · 共享', w / 2, h - 48);
}

function drawLadderBoard(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = '#efe4cb'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 10; ctx.strokeRect(5, 5, w - 10, h - 10);
  ctx.fillStyle = '#2a241c'; ctx.font = `700 60px ${KAI}`;
  verticalText(ctx, LIBRARY_SLOGANS.ladder, w / 2, 58, 70);
}

function drawLedScreen(ctx: Ctx, w: number, h: number) {
  const grad = ctx.createLinearGradient(0, 0, w, h); grad.addColorStop(0, '#10223a'); grad.addColorStop(1, '#0a141f');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(120,180,220,.18)'; ctx.lineWidth = 2;
  for (let x = 0; x < w; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
  for (let y = 0; y < h; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  ctx.fillStyle = '#f0d18a'; ctx.font = `700 74px ${SANS}`; spacedText(ctx, '书香潮卫 · 智慧图书馆', w / 2, h * .34, 4);
  ctx.fillStyle = '#d8e8f2'; ctx.font = `600 34px ${SANS}`; spacedText(ctx, '欢迎使用自助借还与查询服务', w / 2, h * .55, 4);
  ctx.fillStyle = '#8fc7e8'; ctx.font = `600 30px ${SANS}`; spacedText(ctx, `开放时间  ${LIBRARY_HOURS.label} · ${LIBRARY_HOURS.closedLabel}`, w / 2, h * .72, 2);
  ctx.fillStyle = '#e9b96e'; ctx.font = `600 26px ${SANS}`; spacedText(ctx, '保持安静 · 手机静音 · 阅后归位', w / 2, h * .86, 3);
}

function drawKioskScreen(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = '#f3f8fb'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#1e6c66'; ctx.fillRect(0, 0, w, h * .2);
  ctx.fillStyle = '#ffffff'; ctx.font = `700 ${Math.round(h * .09)}px ${SANS}`; spacedText(ctx, '自助借还书', w / 2, h * .1, 4);
  const tiles = ['借 书', '还 书', '续 借', '查 询'];
  tiles.forEach((label, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = w * (.08 + col * .45), y = h * (.26 + row * .25), tw = w * .39, th = h * .2;
    ctx.fillStyle = i === 0 ? '#2c8a80' : '#d9ecec'; roundRect(ctx, x, y, tw, th, 16); ctx.fill();
    ctx.fillStyle = i === 0 ? '#ffffff' : '#1e5d57'; ctx.font = `700 ${Math.round(h * .07)}px ${SANS}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, x + tw / 2, y + th / 2);
  });
  ctx.fillStyle = '#5e747a'; ctx.font = `500 ${Math.round(h * .045)}px ${SANS}`; spacedText(ctx, '请将校园卡或图书放置于感应区', w / 2, h * .88, 1);
}

function drawSmallPlaque(ctx: Ctx, w: number, h: number, text: string, bg = '#173f36', fg = '#f6dfa6', border = '#d9b56a') {
  ctx.fillStyle = bg; roundRect(ctx, 0, 0, w, h, 18); ctx.fill();
  if (border) { ctx.strokeStyle = border; ctx.lineWidth = 6; roundRect(ctx, 8, 8, w - 16, h - 16, 12); ctx.stroke(); }
  ctx.fillStyle = fg; ctx.font = `700 ${Math.round(h * .5)}px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const spacing = Math.min(h * .16, Math.max(0, (w - 60 - Array.from(text).length * h * .5) / Math.max(1, Array.from(text).length)));
  spacedText(ctx, text, w / 2, h * .52, spacing);
}

function drawFloorMat(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = '#4a4c4a'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,.1)'; ctx.lineWidth = 3;
  for (let x = 12; x < w; x += 18) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
  ctx.fillStyle = '#e8dfc6'; ctx.font = `700 ${Math.round(h * .2)}px ${SANS}`; spacedText(ctx, '保持安静 · 手机静音 · 请勿占座', w / 2, h * .52, 6);
}

// ---------------------------------------------------------------------------
// 室内几何
// ---------------------------------------------------------------------------
const FLOOR = LIBRARY_FLOOR_Y;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BOOK_COLORS = [
  '#f4f0e3', '#ece6d6', '#faf7ee', '#dfd9c8', '#f1ead8', '#e7e0cf',
  '#b93c32', '#9a2c2b', '#c4523d', '#2d5c89', '#3e77aa', '#24466b',
  '#2e6b4f', '#5a8a5c', '#d7a23e', '#c67d35', '#6a4a8c', '#4a4f58',
  '#7c2d3c', '#2b3d51', '#e3c98c', '#a8c4b6', '#d98c8c', '#8fa9c9',
];

interface Item { matrix: THREE.Matrix4; color: THREE.Color }

export interface LibraryInteriorHandle {
  group: THREE.Group;
  /** 正门自动感应门：每帧传入漫游玩家位置（世界坐标；不在漫游传 null）。走近滑开、离开自动关上。 */
  updateEntrance(dt: number, px?: number | null, pz?: number | null): void;
  /** 自动门开启程度：0 关闭，1 全开。 */
  readonly entranceOpen: number;
  dispose(): void;
}

/** 图书馆正门自动感应门的触发半径（以门洞中心 (frontX, -125) 为圆心，米）。 */
export const LIBRARY_AUTO_DOOR_RADIUS = 5.4;

export function createLibraryInterior(): LibraryInteriorHandle {
  const group = new THREE.Group();
  group.name = 'library-interior';

  const batch = {
    surf: [] as Item[], prop: [] as Item[], metal: [] as Item[], glow: [] as Item[], clear: [] as Item[],
    cyl: [] as Item[], metalCyl: [] as Item[], glowCyl: [] as Item[], ball: [] as Item[], glowBall: [] as Item[], shell: [] as Item[],
  };
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  function push(list: Item[], color: THREE.ColorRepresentation, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0) {
    dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz, 'YXZ'); dummy.scale.set(sx, sy, sz); dummy.updateMatrix();
    list.push({ matrix: dummy.matrix.clone(), color: tint.set(color).clone() });
  }
  // 建筑表面（墙、地、木作）
  const sb = (c: THREE.ColorRepresentation, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => push(batch.surf, c, x, y, z, w, h, d, rx, ry, rz);
  // 小道具与书
  const pb = (c: THREE.ColorRepresentation, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => push(batch.prop, c, x, y, z, w, h, d, rx, ry, rz);
  const mb = (c: THREE.ColorRepresentation, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => push(batch.metal, c, x, y, z, w, h, d, rx, ry, rz);
  const gb = (c: THREE.ColorRepresentation, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => push(batch.glow, c, x, y, z, w, h, d, rx, ry, rz);
  const cb = (c: THREE.ColorRepresentation, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => push(batch.clear, c, x, y, z, w, h, d, rx, ry, rz);
  const sc = (c: THREE.ColorRepresentation, r: number, h: number, x: number, y: number, z: number, rx = 0, rz = 0) => push(batch.cyl, c, x, y, z, r, h, r, rx, 0, rz);
  const mc = (c: THREE.ColorRepresentation, r: number, h: number, x: number, y: number, z: number, rx = 0, rz = 0) => push(batch.metalCyl, c, x, y, z, r, h, r, rx, 0, rz);
  const gc = (c: THREE.ColorRepresentation, r: number, h: number, x: number, y: number, z: number, rx = 0, rz = 0) => push(batch.glowCyl, c, x, y, z, r, h, r, rx, 0, rz);
  const sball = (c: THREE.ColorRepresentation, rx: number, ry: number, rz: number, x: number, y: number, z: number) => push(batch.ball, c, x, y, z, rx, ry, rz);
  const gball = (c: THREE.ColorRepresentation, rx: number, ry: number, rz: number, x: number, y: number, z: number) => push(batch.glowBall, c, x, y, z, rx, ry, rz);
  const shell = (c: THREE.ColorRepresentation, sx: number, sy: number, sz: number, x: number, y: number, z: number, ry = 0) => push(batch.shell, c, x, y, z, sx, sy, sz, 0, ry, 0);

  /** 局部坐标（沿 yaw 旋转）→ 世界 XZ。 */
  function place(cx: number, cz: number, yaw: number, lx: number, lz: number): [number, number] {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return [cx + lx * c + lz * s, cz - lx * s + lz * c];
  }

  const textures: THREE.Texture[] = [];
  const materials = new Set<THREE.Material>();
  const geometries: THREE.BufferGeometry[] = [];

  function board(name: string, text: string | undefined, draw: (ctx: Ctx, w: number, h: number) => void, wpx: number, hpx: number,
    worldW: number, worldH: number, x: number, y: number, z: number, yaw: number, opts: { transparent?: boolean; bg?: string } = {}) {
    let texture: THREE.CanvasTexture | null = null;
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas'); canvas.width = wpx; canvas.height = hpx;
      let ctx: Ctx | null = null;
      try { ctx = canvas.getContext('2d'); } catch { /* headless geometry tests */ }
      if (ctx) {
        if (opts.transparent) ctx.clearRect(0, 0, wpx, hpx);
        draw(ctx, wpx, hpx);
        texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
        textures.push(texture);
      }
    }
    const material = new THREE.MeshBasicMaterial({
      color: texture ? '#ffffff' : (opts.bg ?? '#d8cfb8'), map: texture ?? undefined, toneMapped: false,
      transparent: !!opts.transparent, side: opts.transparent ? THREE.DoubleSide : THREE.FrontSide,
    });
    materials.add(material);
    const geometry = new THREE.PlaneGeometry(worldW, worldH); geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name; mesh.position.set(x, y, z); mesh.rotation.y = yaw; mesh.raycast = () => {};
    if (text) mesh.userData.text = text;
    mesh.userData.signboard = true;
    group.add(mesh);
    return mesh;
  }

  /** 在牌示四周加边框（以牌示中心、朝向 yaw 定位）。 */
  function border(cx: number, cy: number, cz: number, yaw: number, w: number, h: number, t = .07, depth = .08, color = '#2c2119') {
    const n: [number, number] = [Math.sin(yaw), Math.cos(yaw)];
    for (const side of [-1, 1]) {
      sb(color, w + t * 2, t, depth, cx + n[0] * depth * .3, cy + side * (h / 2 + t / 2), cz + n[1] * depth * .3, yaw);
      const [px, pz] = place(cx, cz, yaw, side * (w / 2 + t / 2), 0);
      sb(color, t, h, depth, px + n[0] * depth * .3, cy, pz + n[1] * depth * .3, yaw);
    }
  }

  // =========================================================================
  // 地面 / 墙体 / 吊顶（中庭 + 两个阅览区）
  // =========================================================================
  const { frontX: FRONT, westX: WEST, slotHalf: SLOT } = LIBRARY_PLAN;
  const { quiet: QUIET, leisure: LEISURE, nook: NOOK, partitionX: PART, portal: PORTAL } = LIBRARY_PLAN;
  /** 入口通道西口（椭圆幕墙内缘与通道侧墙相交处）。 */
  const SLOT_MOUTH_X = SHELL.cx + SHELL.a * Math.sqrt(1 - (SLOT / SHELL.b) ** 2);
  const C = {
    wall: '#e9e4d8', wallWarm: '#ebe4d6', floorGap: '#b9b5ab', base: '#3c3f42',
    ceiling: '#f7f5ef', charcoal: '#3a3d42', oak: '#c9a36e', oakDark: '#a67c4b', oakLight: '#dcbd8d', wood: '#bd9160',
    black: '#23262a', steel: '#b9bfc3', darkSteel: '#4b5158', grey: '#8d9296', greyLight: '#c6c8c7',
    cream: '#efe8d9', white: '#f5f2e9', brown: '#8b5a3c', brownDark: '#6a432c', green: '#2f4a3e', greenLight: '#3d6354',
    plant: '#4f7a52', plantLight: '#6b9a62', trunk: '#6f5338', brass: '#c9a45a',
  };

  // 中庭多边形（世界 XZ）：西端起自 x=106 直边，东侧沿椭圆弧墙收拢并折入入口通道。
  const atriumPoly: [number, number][] = [];
  {
    const steps = 44;
    for (let i = 0; i <= steps; i++) {
      const x = WEST + (SLOT_MOUTH_X - WEST) * (i / steps);
      atriumPoly.push([x, CENTER_Z - atriumHalfWidth(x)]);
    }
    atriumPoly.push([FRONT, CENTER_Z - SLOT], [FRONT, CENTER_Z + SLOT]);
    for (let i = steps; i >= 0; i--) {
      const x = WEST + (SLOT_MOUTH_X - WEST) * (i / steps);
      atriumPoly.push([x, CENTER_Z + atriumHalfWidth(x)]);
    }
  }
  // 挑空多边形（二层连廊楼板开洞）：西端随弧墙展开，向东收束成通道上方的长条。
  const voidPoly: [number, number][] = [];
  {
    const steps = 42;
    const x0 = LIBRARY_PLAN.voidMinX, x1 = LIBRARY_PLAN.voidMaxX;
    for (let i = 0; i <= steps; i++) {
      const x = x0 + (x1 - x0) * (i / steps);
      voidPoly.push([x, CENTER_Z - voidHalfWidth(x)]);
    }
    for (let i = steps; i >= 0; i--) {
      const x = x0 + (x1 - x0) * (i / steps);
      voidPoly.push([x, CENTER_Z + voidHalfWidth(x)]);
    }
  }
  const toShape = (points: [number, number][]) => points.map(([x, z]) => new THREE.Vector2(x, -z));

  // 地砖贴图（1.5m 方砖）
  let floorTexture: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
    let ctx: Ctx | null = null; try { ctx = canvas.getContext('2d'); } catch { /* no 2d */ }
    if (ctx) {
      ctx.fillStyle = '#d3cfc5'; ctx.fillRect(0, 0, 256, 256);
      const rng = mulberry32(7);
      for (let i = 0; i < 70; i++) {
        ctx.fillStyle = `rgba(${rng() > .5 ? '255,255,255' : '150,146,138'},${(.03 + rng() * .05).toFixed(3)})`;
        ctx.fillRect(rng() * 256, rng() * 256, 20 + rng() * 70, 2 + rng() * 5);
      }
      ctx.strokeStyle = '#b8b3a8'; ctx.lineWidth = 3; ctx.strokeRect(0, 0, 256, 256);
      floorTexture = new THREE.CanvasTexture(canvas);
      floorTexture.colorSpace = THREE.SRGBColorSpace;
      floorTexture.wrapS = floorTexture.wrapT = THREE.RepeatWrapping;
      floorTexture.repeat.set(1 / 1.5, 1 / 1.5);
      floorTexture.anisotropy = 4;
      textures.push(floorTexture);
    }
  }
  const floorMat = new THREE.MeshStandardMaterial({
    color: floorTexture ? '#ffffff' : '#dcd9d1', map: floorTexture ?? undefined,
    emissive: '#fff3e2', emissiveMap: floorTexture ?? undefined, emissiveIntensity: .13, roughness: .38, metalness: .04,
  });
  materials.add(floorMat);

  // 中庭地面
  {
    const geo = new THREE.ShapeGeometry(new THREE.Shape(toShape(atriumPoly)));
    geo.rotateX(-Math.PI / 2); geometries.push(geo);
    const floor = new THREE.Mesh(geo, floorMat);
    floor.name = 'library-atrium-floor'; floor.position.y = FLOOR + .012; floor.raycast = () => {};
    group.add(floor);
  }
  // 两个阅览区地面
  for (const [name, r] of [['library-quiet-study-floor', QUIET], ['library-leisure-floor', LEISURE]] as const) {
    const w = r.maxX - r.minX, d = r.maxZ - r.minZ;
    const shape = new THREE.Shape(toShape([[r.minX, r.minZ], [r.maxX, r.minZ], [r.maxX, r.maxZ], [r.minX, r.maxZ]]));
    const geo = new THREE.ShapeGeometry(shape); geo.rotateX(-Math.PI / 2); geometries.push(geo);
    const floor = new THREE.Mesh(geo, floorMat);
    floor.name = name; floor.position.y = FLOOR + .012; floor.raycast = () => {};
    group.add(floor);
    void w; void d;
  }

  // 中庭吊顶（高位）+ 中庭二层连廊楼板（带挑空）
  const ceilingMat = new THREE.MeshStandardMaterial({ color: '#f0ece2', emissive: '#fff3e0', emissiveIntensity: .2, roughness: .92, side: THREE.DoubleSide });
  materials.add(ceilingMat);
  {
    const geo = new THREE.ShapeGeometry(new THREE.Shape(toShape(atriumPoly))); geo.rotateX(-Math.PI / 2); geometries.push(geo);
    const ceiling = new THREE.Mesh(geo, ceilingMat);
    ceiling.name = 'library-atrium-ceiling'; ceiling.position.y = LIBRARY_ATRIUM_CEILING_Y; ceiling.raycast = () => {};
    group.add(ceiling);
  }
  {
    const shape = new THREE.Shape(toShape(atriumPoly));
    shape.holes.push(new THREE.Path(toShape(voidPoly)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: .38, bevelEnabled: false, curveSegments: 1 });
    // ExtrudeGeometry 已自动整理轮廓绕向；旋转后沿 +Y 拉伸
    geo.rotateX(-Math.PI / 2); geometries.push(geo);
    const slabMat = new THREE.MeshStandardMaterial({ color: '#ece8dd', emissive: '#fff3e0', emissiveIntensity: .16, roughness: .86 });
    materials.add(slabMat);
    const slab = new THREE.Mesh(geo, slabMat);
    slab.name = 'library-mezzanine'; slab.position.y = LIBRARY_MEZZANINE_Y; slab.raycast = () => {};
    group.add(slab);
    // 挑空边缘深色收边线脚（参考帖连廊白色栏板下的深色线条）
    for (let i = 0; i < voidPoly.length; i++) {
      const a = voidPoly[i], b = voidPoly[(i + 1) % voidPoly.length];
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz);
      sb('#5a5f63', .08, .05, len, (a[0] + b[0]) / 2, LIBRARY_MEZZANINE_Y + .16, (a[1] + b[1]) / 2, yaw);
      gb('#ffe8bf', .05, .04, len, (a[0] + b[0]) / 2, LIBRARY_MEZZANINE_Y + .05, (a[1] + b[1]) / 2, yaw);
    }
  }

  // 西墙（x=106，厚 0.3）：朝中庭的东面在 x=106.3，朝阅览区的西面在 x=106.0
  const wallX = WEST + .15; // 墙中心
  const FACE = WEST + .3;   // 中庭侧墙面
  const lintelBottom = FLOOR + 3.62;
  const wallTop = LIBRARY_ATRIUM_CEILING_Y;
  const westSegments: [number, number][] = [
    [-156.35, LIBRARY_PLAN.doorQuiet.minZ],
    [LIBRARY_PLAN.doorQuiet.maxZ, LIBRARY_PLAN.doorLeisure.minZ],
    [LIBRARY_PLAN.doorLeisure.maxZ, -93.75],
  ];
  for (const [z0, z1] of westSegments) {
    sb(C.wall, .3, wallTop - FLOOR, z1 - z0, wallX, (FLOOR + wallTop) / 2, (z0 + z1) / 2);
    sb(C.base, .34, .14, z1 - z0, wallX, FLOOR + .07, (z0 + z1) / 2);
  }
  for (const [z0, z1] of [[LIBRARY_PLAN.doorQuiet.minZ, LIBRARY_PLAN.doorQuiet.maxZ], [LIBRARY_PLAN.doorLeisure.minZ, LIBRARY_PLAN.doorLeisure.maxZ]]) {
    sb(C.wall, .3, wallTop - lintelBottom, z1 - z0, wallX, (lintelBottom + wallTop) / 2, (z0 + z1) / 2);
    // 洞口木饰门套
    for (const z of [z0 - .08, z1 + .08]) sb(C.oak, .4, lintelBottom - FLOOR + .12, .16, wallX, (FLOOR + lintelBottom) / 2, z);
    sb(C.oak, .4, .18, z1 - z0 + .32, wallX, lintelBottom + .02, (z0 + z1) / 2);
  }
  // 阅览区与中庭之间的门洞上方分区牌（挂在中庭侧墙面上）
  {
    const zq = (LIBRARY_PLAN.doorQuiet.minZ + LIBRARY_PLAN.doorQuiet.maxZ) / 2;
    const zl = (LIBRARY_PLAN.doorLeisure.minZ + LIBRARY_PLAN.doorLeisure.maxZ) / 2;
    board('library-quiet-room-sign', LIBRARY_SLOGANS.quietRoom, (ctx, w, h) => drawRoomSign(ctx, w, h, LIBRARY_SLOGANS.quietRoom, '请保持安静 · 手机静音'), 760, 200, 3.4, .8, FACE + .02, lintelBottom + .52, zq, Math.PI / 2);
    border(FACE + .035, lintelBottom + .52, zq, Math.PI / 2, 3.4, .8, .07, .06, C.oakDark);
    board('library-leisure-room-sign', LIBRARY_SLOGANS.leisureRoom, (ctx, w, h) => drawRoomSign(ctx, w, h, LIBRARY_SLOGANS.leisureRoom, '新书 · 期刊 · 书吧'), 760, 200, 3.4, .8, FACE + .02, lintelBottom + .52, zl, Math.PI / 2);
    border(FACE + .035, lintelBottom + .52, zl, Math.PI / 2, 3.4, .8, .07, .06, C.oakDark);
  }

  // =========================================================================
  // 入口通道（穿过弧形楼体的门厅）：侧墙、防撞条、绿帘、闸机、地垫
  // =========================================================================
  // 通道侧墙（包覆楼体底层开口的切口）
  {
    const x0 = SLOT_MOUTH_X - .3, len = FRONT - x0, mx = (x0 + FRONT) / 2;
    for (const side of [-1, 1]) {
      const zFace = CENTER_Z + side * SLOT;
      sb(C.wall, len, LIBRARY_ATRIUM_CEILING_Y - FLOOR, .26, mx, (FLOOR + LIBRARY_ATRIUM_CEILING_Y) / 2, zFace + side * .13);
      sb(C.base, len, .14, .3, mx, FLOOR + .07, zFace + side * .14);
      // 墙顶暗藏灯带
      gb('#ffe9c4', len - .8, .05, .08, mx, LIBRARY_ATRIUM_CEILING_Y - .14, zFace - side * .06);
      // 与玻璃防撞条同高的红绿腰线，形成通长的视觉线索
      sb('#d43a30', len - .4, .05, .03, mx, FLOOR + 1.12, zFace - side * .015);
      sb('#35a866', len - .4, .05, .03, mx, FLOOR + 1.0, zFace - side * .015);
    }
  }
  // 入口通道墙面：入馆须知（北墙）、开放时间与四块宣传展板（南墙）
  {
    const zN = CENTER_Z - SLOT + .02, zS = CENTER_Z + SLOT - .02;
    board('library-notice-board', '入馆须知', drawNoticeBoard, 900, 940, 2.36, 2.46, 128.0, FLOOR + 2.18, zN, 0);
    border(128.0, FLOOR + 2.18, zN + .015, 0, 2.36, 2.46, .08, .06, '#134a3f');
    board('library-open-hours', LIBRARY_HOURS.label, drawOpenHours, 640, 420, 1.56, 1.02, 124.6, FLOOR + 2.42, zN, 0);
    border(124.6, FLOOR + 2.42, zN + .015, 0, 1.56, 1.02, .07, .06, '#1c3f36');
    const exhibits: [string, string, string][] = [
      ['书香潮卫', '阅读推广', '#2f6d4f'], ['健康阅读', '卫生健康', '#a83a32'],
      ['以书为伴', '终身学习', '#356f8f'], ['悦读悦美', '文明阅览', '#3f7d5a'],
    ];
    exhibits.forEach(([title, sub, color], i) => {
      const x = 130.3 - i * 1.24;
      board('library-exhibit-board', `${title} · ${sub}`, (ctx, w, h) => drawExhibitPanel(ctx, w, h, title, sub, color), 300, 420, .92, 1.3, x, FLOOR + 1.95, zS, Math.PI);
      border(x, FLOOR + 1.95, zS - .015, Math.PI, .92, 1.3, .06, .05, '#6d5030');
    });
  }
  // 入口玻璃幕墙内侧红绿防撞条 + 不锈钢竖梃（玻璃门厅在 x≥135.1 一侧）
  sb('#d43a30', .05, .1, SLOT * 2 - .06, FRONT - .05, FLOOR + 1.14, CENTER_Z);
  sb('#35a866', .05, .1, SLOT * 2 - .06, FRONT - .05, FLOOR + 1.0, CENTER_Z);
  // 正中三根竖梃（i=-1,0,1）让位给自动感应门，其余竖梃照旧。
  for (let i = -5; i <= 5; i++) {
    if (Math.abs(i) <= 1) continue;
    mb(C.steel, .1, LIBRARY_ATRIUM_CEILING_Y - FLOOR, .1, FRONT - .07, (FLOOR + LIBRARY_ATRIUM_CEILING_Y) / 2, CENTER_Z + i * (SLOT / 5.5));
  }
  // 入口内侧上方横梁封板（闸机上方至门楣）
  sb(C.wall, .26, 1.0, SLOT * 2 + .1, FRONT - .12, lintelBottom + .95 - .48, CENTER_Z);
  // 入口绿帘（两角）
  for (const side of [-1, 1]) {
    const zc = CENTER_Z + side * (SLOT - 1.5);
    for (let i = 0; i < 9; i++) {
      const z = zc - 1.3 + i * .325;
      sb(i % 2 ? C.green : C.greenLight, .16 + (i % 2) * .04, 3.9, .3, FRONT - .34, FLOOR + 1.95, z, (i % 2 ? .12 : -.12) * (i - 4));
    }
    sb(C.darkSteel, .12, .08, 3.1, FRONT - .34, FLOOR + 3.92, zc);
  }
  // 地垫
  {
    const texture = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    let mat: THREE.MeshStandardMaterial;
    if (texture) {
      texture.width = 1024; texture.height = 256;
      let ctx: Ctx | null = null; try { ctx = texture.getContext('2d'); } catch { /* no 2d */ }
      if (ctx) drawFloorMat(ctx, 1024, 256);
      const map = new THREE.CanvasTexture(texture); map.colorSpace = THREE.SRGBColorSpace; textures.push(map);
      mat = new THREE.MeshStandardMaterial({ map, roughness: .95 });
    } else mat = new THREE.MeshStandardMaterial({ color: '#4a4c4a', roughness: .95 });
    materials.add(mat);
    const geo = new THREE.PlaneGeometry(11.5, 2.9); geo.rotateX(-Math.PI / 2); geometries.push(geo);
    const matMesh = new THREE.Mesh(geo, mat); matMesh.name = 'library-entrance-mat'; matMesh.position.set(FRONT - 1.9, FLOOR + .035, CENTER_Z); matMesh.raycast = () => {};
    group.add(matMesh);
  }
  // 闸机：7 根不锈钢机箱 + 透明翼门 + 通行指示灯
  {
    const zStart = CENTER_Z - 5.4, step = 1.8;
    for (let i = 0; i < 7; i++) {
      const z = zStart + i * step;
      mb(C.steel, .32, 1.02, 1.46, LIBRARY_PLAN.turnstileX, FLOOR + .51, z);
      sb(C.darkSteel, .34, .08, 1.4, LIBRARY_PLAN.turnstileX, FLOOR + 1.04, z);
      gb('#4be18b', .2, .03, .3, LIBRARY_PLAN.turnstileX, FLOOR + 1.09, z);
      // 刷卡区
      sb('#20262b', .36, .16, .3, LIBRARY_PLAN.turnstileX, FLOOR + .86, z + .42);
      if (i < 6) cb('#bfe4ea', .05, .66, .82, LIBRARY_PLAN.turnstileX + .12, FLOOR + .78, z + step / 2);
    }
  }

  // =========================================================================
  // 正门自动感应门：门框 + 红外感应器 + 门楣「自动门」标牌 + 两扇可滑动玻璃门扇
  // 玩家走到门口（< LIBRARY_AUTO_DOOR_RADIUS）门扇向两侧滑开，离开后自动关上。
  // =========================================================================
  const DOOR_X = FRONT + .16;
  const autoDoorLeaves = { left: null as THREE.Group | null, right: null as THREE.Group | null };
  let autoDoorOpen = 0;
  let entranceDoorUpdate: (dt: number, px?: number | null, pz?: number | null) => void = () => {};
  {
    const leafW = 2.38, leafH = 2.9, slide = 2.3;
    const frameMat = new THREE.MeshStandardMaterial({ color: '#2b343c', metalness: .7, roughness: .32 });
    const glassMat = new THREE.MeshPhysicalMaterial({ color: '#bfe0e8', roughness: .08, metalness: .05, transparent: true, opacity: .34, depthWrite: false, side: THREE.DoubleSide });
    const stripeRed = new THREE.MeshBasicMaterial({ color: '#d43a30', toneMapped: false });
    const stripeGreen = new THREE.MeshBasicMaterial({ color: '#35a866', toneMapped: false });
    materials.add(frameMat); materials.add(glassMat); materials.add(stripeRed); materials.add(stripeGreen);

    // 门框：两根立柱 + 门楣机箱 + 门外红外感应器与指示灯 + 门槛导轨（静态，进合批）
    for (const side of [-1, 1]) sb('#2b343c', .22, 3.0, .14, DOOR_X, FLOOR + 1.5, CENTER_Z + side * 2.42);
    sb('#2b343c', .34, .5, 5.16, DOOR_X, FLOOR + 3.25, CENTER_Z);
    sb('#14181c', .12, .1, .34, DOOR_X + .2, FLOOR + 3.02, CENTER_Z);
    gb('#5ff09a', .03, .03, .12, DOOR_X + .27, FLOOR + 2.99, CENTER_Z);
    sb(C.steel, .3, .025, 4.84, DOOR_X, FLOOR + .012, CENTER_Z);
    // 立柱与既有竖梃之间的固定玻璃侧亮
    for (const side of [-1, 1]) cb('#cfe6ea', .04, 2.9, .58, DOOR_X, FLOOR + 1.52, CENTER_Z + side * 2.78);

    // 门楣标牌（内外双面）
    board('library-auto-door-sign', '自动门 · 感应开启', (ctx, w, h) => drawAutoDoorSign(ctx, w, h, 'library'), 720, 150, 2.3, .48, DOOR_X + .18, FLOOR + 3.25, CENTER_Z, Math.PI / 2);
    board('library-auto-door-sign-in', '自动门 · 感应开启', (ctx, w, h) => drawAutoDoorSign(ctx, w, h, 'library'), 720, 150, 2.3, .48, DOOR_X - .18, FLOOR + 3.25, CENTER_Z, -Math.PI / 2);

    const leafPart = (leaf: THREE.Group, name: string, w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const geo = new THREE.BoxGeometry(w, h, d); geometries.push(geo);
      const mesh = new THREE.Mesh(geo, mat); mesh.name = name; mesh.position.set(x, y, z); mesh.raycast = () => {};
      leaf.add(mesh);
    };
    /** side = -1 北扇（z 负半侧）、+1 南扇；两扇在中缝相接，开门时各自向本侧滑开 slide 米。 */
    const makeLeaf = (side: -1 | 1) => {
      const leaf = new THREE.Group();
      leaf.name = side < 0 ? 'library-auto-door-leaf-left' : 'library-auto-door-leaf-right';
      leafPart(leaf, `${leaf.name}-glass`, .028, leafH - .26, leafW - .2, 0, .02, 0, glassMat);
      leafPart(leaf, `${leaf.name}-top`, .07, .1, leafW, 0, leafH / 2 - .05, 0, frameMat);
      leafPart(leaf, `${leaf.name}-bottom`, .07, .14, leafW, 0, -leafH / 2 + .07, 0, frameMat);
      leafPart(leaf, `${leaf.name}-stile-a`, .07, leafH, .09, 0, 0, -leafW / 2 + .045, frameMat);
      leafPart(leaf, `${leaf.name}-stile-b`, .07, leafH, .09, 0, 0, leafW / 2 - .045, frameMat);
      // 红绿防撞腰线（与幕墙腰线同高），让关着的玻璃门一眼可见
      leafPart(leaf, `${leaf.name}-stripe-red`, .012, .085, leafW - .18, .024, -0.39, 0, stripeRed);
      leafPart(leaf, `${leaf.name}-stripe-green`, .012, .085, leafW - .18, .024, -0.53, 0, stripeGreen);
      // 拉手：装在中缝一侧
      leafPart(leaf, `${leaf.name}-pull`, .05, .82, .045, .05, -.15, -side * (leafW / 2 - .09), frameMat);
      leaf.position.set(DOOR_X, FLOOR + .08 + leafH / 2, CENTER_Z + side * leafW / 2);
      group.add(leaf);
      return leaf;
    };
    autoDoorLeaves.left = makeLeaf(-1);
    autoDoorLeaves.right = makeLeaf(1);
    const left = autoDoorLeaves.left, right = autoDoorLeaves.right;
    const closedZ = { left: left.position.z, right: right.position.z };
    const setOpen = (value: number) => {
      autoDoorOpen = Math.max(0, Math.min(1, value));
      const eased = autoDoorOpen * autoDoorOpen * (3 - 2 * autoDoorOpen);
      left.position.z = closedZ.left - slide * eased;
      right.position.z = closedZ.right + slide * eased;
    };
    setOpen(0);
    entranceDoorUpdate = (dt: number, px?: number | null, pz?: number | null) => {
      const near = typeof px === 'number' && typeof pz === 'number' && Number.isFinite(px) && Number.isFinite(pz)
        && Math.hypot(px - FRONT, pz - CENTER_Z) < LIBRARY_AUTO_DOOR_RADIUS;
      const d = Number.isFinite(dt) ? Math.max(0, Math.min(dt, .12)) : 0;
      const target = near ? 1 : 0;
      const speed = near ? 1 / .42 : 1 / .62;
      setOpen(target > autoDoorOpen ? Math.min(target, autoDoorOpen + d * speed) : Math.max(target, autoDoorOpen - d * speed));
    };
  }

  // =========================================================================
  // 安检提示（入口通道北墙，入馆须知东侧、正对闸机）：牌示 + 边框
  // =========================================================================
  {
    const zN = CENTER_Z - SLOT + .02;
    const notice = SECURITY_NOTICES.library;
    board('library-security-notice', `${notice.title}：${notice.rules.join(' ')}`, (ctx, w, h) => drawSecurityNotice(ctx, w, h, 'library'), 900, 660, 2.6, 1.9, 131.9, FLOOR + 2.15, zN, 0);
    border(131.9, FLOOR + 2.15, zN, 0, 2.6, 1.9, .075, .06, '#14395c');
  }

  // =========================================================================
  // 中庭顶面与连廊底面的筒灯（“满天星”）
  // =========================================================================
  {
    const rng = mulberry32(11);
    for (let x = 108.4; x < FRONT - .6; x += 2.55) {
      for (let z = CENTER_Z - 44.8; z <= CENTER_Z + 44.8; z += 2.55) {
        if (!insideLibraryAtrium(x, z)) continue;
        const warm = rng() < .16 ? '#ffe6b8' : '#fff7e6';
        gc(warm, .14, .05, x, LIBRARY_ATRIUM_CEILING_Y - .06, z);
        if (!insideLibraryVoid(x, z)) gc('#fff2dc', .1, .05, x + 1.0, LIBRARY_MEZZANINE_Y - .05, z + 1.1);
      }
    }
  }

  // 连廊玻璃栏板 + 扶手（沿挑空四边形）
  {
    const railY = LIBRARY_MEZZANINE_Y + .38; // 楼板完成面
    for (let i = 0; i < voidPoly.length; i++) {
      const a = voidPoly[i], b = voidPoly[(i + 1) % voidPoly.length];
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      cb('#cfe4ea', .04, 1.0, len, mx, railY + .55, mz, yaw);
      mb(C.steel, .07, .07, len, mx, railY + 1.08, mz, yaw);
      sb('#e9e6df', .12, .16, len, mx, railY + .05, mz, yaw);
      const posts = Math.max(1, Math.round(len / 1.9));
      for (let k = 0; k <= posts; k++) {
        const t = k / posts;
        mc(C.steel, .035, 1.04, a[0] + dx * t, railY + .55, a[1] + dz * t);
      }
    }
  }

  // 一层圆白柱（参考帖大厅白色圆柱）
  {
    const px = 121.6, pz = CENTER_Z + .4;
    sc(C.white, .62, LIBRARY_ATRIUM_CEILING_Y - FLOOR, px, (FLOOR + LIBRARY_ATRIUM_CEILING_Y) / 2, pz);
    sc('#b9b5ad', .7, .16, px, FLOOR + .08, pz);
    sc('#e6e1d6', .68, .14, px, LIBRARY_ATRIUM_CEILING_Y - .08, pz);
  }

  // =========================================================================
  // 西墙功能带（由北向南，挂在朝中庭的墙面 FACE=106.3 上）：卫生间、竖幅、大屏、电梯、
  // 标语墙、自助借还书机、书吧入口
  // =========================================================================
  const sign = (name: string, text: string, draw: (ctx: Ctx, w: number, h: number) => void, wpx: number, hpx: number, w: number, h: number, y: number, z: number, x = FACE + .03, yaw = Math.PI / 2) =>
    board(name, text, draw, wpx, hpx, w, h, x, y, z, yaw);

  // —— 卫生间（西墙北端，紧邻安静自习区门洞）——
  for (const [z, label, name] of [[-155.35, '男卫生间', 'library-toilet-m'], [-153.85, '女卫生间', 'library-toilet-w']] as const) {
    sb('#2c4f63', .1, 2.2, 1.06, FACE + .04, FLOOR + 1.1, z);
    sb('#3f6a80', .1, 1.98, .94, FACE + .07, FLOOR + 1.04, z);
    mc(C.steel, .03, .28, FACE + .14, FLOOR + 1.0, z + .33, 0, Math.PI / 2);
    sign(`${name}-sign`, label, (ctx, w, h) => drawSmallPlaque(ctx, w, h, label, '#234c5e', '#f3ead2', '#d9c89a'), 420, 140, .8, .27, FLOOR + 2.92, z);
  }
  sign('library-restroom-wayfinding', '卫生间 · 饮水处', (ctx, w, h) => drawSmallPlaque(ctx, w, h, '卫生间 · 饮水处', '#234c5e', '#f3ead2', '#d9c89a'), 680, 150, 2.3, .5, FLOOR + 3.5, -154.6);

  // —— 木饰面竖幅「书籍是人类进步的阶梯」（自习区门洞北侧）——
  sign('library-ladder-scroll', LIBRARY_SLOGANS.ladder, drawLadderBoard, 300, 940, 1.0, 3.1, FLOOR + 2.2, -140.0, FACE + .07);
  border(FACE + .08, FLOOR + 2.2, -140.0, Math.PI / 2, 1.0, 3.1, .07, .07, '#6d5030');

  // —— 木格壁龛标语墙「读书 读好书 好读书」（电梯以南）——
  sign('library-slogan-wall', LIBRARY_SLOGANS.feature.join(' '), drawWoodSloganWall, 920, 620, 4.9, 3.2, FLOOR + 1.85, -119.05, FACE + .05);
  border(FACE + .06, FLOOR + 1.85, -119.05, Math.PI / 2, 4.9, 3.2, .09, .12, C.oakDark);

  // —— 电梯厅（两台）——
  {
    const wy = FLOOR;
    for (const z of [-128.6, -123.4]) {
      // 电梯门套、门扇、门缝、呼梯盒、层显
      sb('#7d6a56', .12, 2.5, 2.3, FACE + .05, wy + 1.3, z);
      mb('#aeb4b9', .08, 2.3, 1.04, FACE + .1, wy + 1.19, z - .53);
      mb('#a3a9ae', .08, 2.3, 1.04, FACE + .1, wy + 1.19, z + .53);
      sb('#3f454b', .08, 2.3, .035, FACE + .13, wy + 1.19, z);
      gb('#ffb84d', .12, .07, .3, FACE + .14, wy + 2.62, z);
      sb('#22272c', .08, .3, .14, FACE + .12, wy + 1.12, z + 1.42);
      gb('#59d98b', .05, .05, .06, FACE + .17, wy + 1.16, z + 1.42);
    }
    sign('library-elevator-plaque', '客梯 · 2—5F 阅览区', (ctx, w, h) => drawSmallPlaque(ctx, w, h, '客梯 · 2—5F 阅览区', '#3c2f24', '#f1d594', '#c9a45a'), 640, 140, 3.4, .42, wy + 3.34, -126.0);
  }

  // —— 自助借还书机（电梯以南、书吧入口以北）——
  sign('library-self-service-sign', '自助借还书机', (ctx, w, h) => drawSmallPlaque(ctx, w, h, '自助借还书机', '#173f36', '#f6dfa6', '#d9b56a'), 620, 140, 2.9, .56, FLOOR + 3.32, -111.25);
  for (const [z, name] of [[-113.6, 'library-kiosk-a'], [-109.0, 'library-kiosk-b']] as const) {
    const kx = FACE + .36;
    sb(C.white, .62, 1.42, .8, kx, FLOOR + .71, z);
    sb('#d8d4cb', .66, .08, .86, kx, FLOOR + .04, z);
    // 倾斜屏
    sb('#20262c', .1, .56, .74, kx + .08, FLOOR + 1.42, z, 0, 0, -.32);
    const tex = boardKioskScreen();
    if (tex) {
      const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }); materials.add(mat);
      const geo = new THREE.PlaneGeometry(.64, .46); geometries.push(geo);
      const screenMesh = new THREE.Mesh(geo, mat); screenMesh.name = `${name}-screen`;
      screenMesh.position.set(kx + .105, FLOOR + 1.5, z); screenMesh.rotation.set(-.32, Math.PI / 2, 0, 'YXZ'); screenMesh.raycast = () => {};
      group.add(screenMesh);
    }
    // 出卡口 / 感应区
    sb('#2c3238', .1, .1, .34, kx - .34, FLOOR + .96, z);
    gb('#8fd3ff', .02, .04, .16, kx + .02, FLOOR + .86, z, 0, Math.PI / 2);
  }

  // —— 大屏（自习区入口与电梯之间）——
  {
    const sx = FACE + .12, sy = FLOOR + 3.2, sz = -136.3;
    sb('#161a1f', .12, 2.86, 4.94, FACE + .04, sy, sz);
    board('library-led-screen', '书香潮卫 · 智慧图书馆', drawLedScreen, 960, 540, 4.6, 2.58, sx, sy, sz, Math.PI / 2);
    // 屏下矮柜
    sb(C.oakLight, .5, .82, 4.2, FACE + .26, FLOOR + .41, sz);
    sb('#3a3f45', .52, .06, 4.26, FACE + .26, FLOOR + .84, sz);
  }

  // =========================================================================
  // 总服务台 + 还书点 + 背景木墙 + 绿植（中庭北侧，自习区入口前）
  // =========================================================================
  {
    const dx = LIBRARY_PLAN.serviceDesk.x, dz = LIBRARY_PLAN.serviceDesk.z;
    // 柜台：白色柜体 + 木饰面 + 台面（长 8.6m，面向入口来向）
    sb(C.white, 1.3, 1.06, 8.6, dx, FLOOR + .53, dz);
    sb(C.oak, 1.38, .1, 8.7, dx, FLOOR + 1.1, dz);
    for (let i = -4; i <= 4; i++) sb(C.oakLight, 1.34, .62, .12, dx + .02, FLOOR + .5, dz + i * .96);
    sb(C.greyLight, 1.0, .05, 8.0, dx + .1, FLOOR + 1.17, dz);
    board('library-service-desk-sign', '总服务台 · 借还书处', (ctx, w, h) => drawSmallPlaque(ctx, w, h, '总服务台 · 借还书处', '#173f36', '#f6dfa6', '#d9b56a'), 980, 140, 4.2, .6, dx + .695, FLOOR + .74, dz, Math.PI / 2);
    // 台后木饰屏风墙（紧贴连廊挑空边）+ 卷轴「书香满园」
    const wx = LIBRARY_PLAN.voidMinX + .05;
    sb(C.oak, .2, 4.36, 8.9, wx, FLOOR + 2.18, dz);
    sb(C.oakDark, .26, .12, 9.0, wx, FLOOR + 4.36, dz);
    for (const z of [dz - 4.4, dz + 4.4]) sb(C.oakDark, .26, 4.36, .1, wx, FLOOR + 2.18, z);
    board('library-service-scroll', LIBRARY_SLOGANS.scroll, drawScroll, 300, 880, 1.0, 2.9, wx + .12, FLOOR + 2.3, dz - 1.9, Math.PI / 2);
    border(wx + .13, FLOOR + 2.3, dz - 1.9, Math.PI / 2, 1.0, 2.9, .06, .05, '#5a3f24');
    // 服务台前还书点箱（南端）
    const rb = dz + 5.4;
    sb(C.oakLight, .7, 1.04, .96, dx + 1.3, FLOOR + .52, rb);
    sb(C.oakDark, .76, .07, 1.02, dx + 1.3, FLOOR + 1.07, rb);
    board('library-desk-return-sign', '还书点', (ctx, w, h) => drawSmallPlaque(ctx, w, h, '还书点', '#173f36', '#f6dfa6', '#d9b56a'), 420, 150, .8, .3, dx + 1.66, FLOOR + .56, rb, Math.PI / 2);
    // 绿植（台内北端一株，台外南侧一株）
    plantTree(dx - .55, dz - 4.75, 1.9, 1.3);
    plantTree(dx + 2.3, dz + 4.2, 1.2, .95);
    // 服务台小物：电脑屏、绿萝、台签
    for (const off of [-2.6, 2.4]) {
      sb('#23282e', .08, .42, .56, dx - .25, FLOOR + 1.38, dz + off);
      sb('#3c4249', .26, .04, .34, dx - .1, FLOOR + 1.2, dz + off);
    }
    sball(C.plantLight, .2, .16, .22, dx + .1, FLOOR + 1.32, dz - .3);
    sball(C.plant, .17, .14, .2, dx + .16, FLOOR + 1.38, dz - .24);
  }

  // 绿植函数（中庭、角落通用）
  function plantTree(x: number, z: number, height: number, spread: number) {
    // 花盆
    sc(C.cream, .42, .62, x, FLOOR + .31, z);
    sc('#d9d4c8', .46, .08, x, FLOOR + .6, z);
    sc(C.trunk, .09, height * .62, x, FLOOR + .55 + height * .3, z);
    const rng = mulberry32(Math.round((x + 200) * 31 + (z + 300) * 17));
    for (let i = 0; i < 7; i++) {
      const a = rng() * Math.PI * 2, r = rng() * spread * .55;
      sball(i % 3 === 0 ? C.plantLight : C.plant, spread * (.42 + rng() * .2), spread * (.34 + rng() * .16), spread * (.4 + rng() * .2),
        x + Math.cos(a) * r, FLOOR + .7 + height * (.55 + rng() * .35), z + Math.sin(a) * r);
    }
  }

  // =========================================================================
  // 中庭家具：休闲椅、圆桌、期刊架、自助查询机
  // =========================================================================
  function bucketChair(x: number, z: number, face: number, color = C.cream, legs = C.oakLight) {
    // face：椅子正面朝向（0 = +Z 朝南，π/2 = +X 朝东）
    shell(color, .6, .5, .6, x, FLOOR + .73, z, face);
    sc(color, .27, .09, x, FLOOR + .46, z);
    for (const [lx, lz] of [[-.22, -.2], [.22, -.2], [-.22, .2], [.22, .2]] as const) {
      const [px, pz] = place(x, z, face, lx, lz);
      sc(legs, .026, .42, px, FLOOR + .21, pz);
    }
  }
  function armchair(x: number, z: number, face: number, body = C.brown, pad = C.cream) {
    const [sx, sz] = place(x, z, face, 0, 0);
    sb(body, .74, .32, .72, sx, FLOOR + .34, sz, face);
    const [cx, cz] = place(x, z, face, 0, .05);
    pb(pad, .54, .12, .54, cx, FLOOR + .56, cz, face);
    const [bx, bz] = place(x, z, face, 0, -.32);
    sb(body, .78, .66, .18, bx, FLOOR + .78, bz, face);
    const [pcx, pcz] = place(x, z, face, 0, -.24);
    pb(pad, .56, .34, .1, pcx, FLOOR + .84, pcz, face);
    for (const side of [-1, 1]) {
      const [ax, az] = place(x, z, face, side * .38, -.02);
      sb(body, .12, .3, .7, ax, FLOOR + .62, az, face);
    }
    for (const [lx, lz] of [[-.3, -.28], [.3, -.28], [-.3, .28], [.3, .28]] as const) {
      const [px, pz] = place(x, z, face, lx, lz);
      sc('#2b2724', .028, .2, px, FLOOR + .1, pz);
    }
  }
  function roundTable(x: number, z: number, top = C.white, base = '#e6e2d8', radius = .42, height = .74) {
    sc(top, radius, .05, x, FLOOR + height, z);
    sc(base, .05, height - .05, x, FLOOR + (height - .05) / 2, z);
    sc(base, .26, .035, x, FLOOR + .02, z);
  }
  function magazineRack(x: number, z: number, yaw: number) {
    const rng = mulberry32(Math.round(x * 13 + z * 7));
    sb(C.oak, 2.2, .56, .84, x, FLOOR + .28, z, yaw);
    // 正面四个格子
    for (let i = -2; i <= 2; i++) {
      const [px, pz] = place(x, z, yaw, i, 0);
      sb(C.oakDark, .05, .56, .86, px, FLOOR + .28, pz, yaw);
    }
    for (let i = 0; i < 4; i++) {
      const [px, pz] = place(x, z, yaw, -.82 + i * .55, .42);
      sb('#3b342c', .42, .4, .03, px, FLOOR + .3, pz, yaw);
      pb(['#f3efe4', '#c4523d', '#3e77aa', '#d7a23e'][i], .3, .3, .02, px, FLOOR + .3, pz + .0, yaw);
    }
    sb(C.oakDark, 2.26, .06, .92, x, FLOOR + .58, z, yaw);
    // 三级斜面展台 + 杂志封面
    for (let tier = 0; tier < 3; tier++) {
      const lift = .62 + tier * .2, back = .22 - tier * .26;
      const [tx, tz] = place(x, z, yaw, 0, back);
      sb(C.oakLight, 2.2, .04, .34, tx, FLOOR + lift + .04, tz, yaw, -1.02);
      sb(C.oak, 2.2, .07, .05, tx, FLOOR + lift + .16, tz + .31, yaw);
      for (let k = 0; k < 7; k++) {
        const lx = -0.9 + k * .3;
        const [mx, mz] = place(x, z, yaw, lx, back + .02);
        const color = ['#f5f1e6', '#c4523d', '#3e77aa', '#d7a23e', '#5a8a5c', '#b93c32', '#f3ead8'][Math.floor(rng() * 7)];
        pb(color, .25, .02, .34, mx, FLOOR + lift + .1, mz, yaw, -1.02);
      }
    }
  }
  // 休闲区（入口大厅两侧 + 中庭南、北两端）
  roundTable(126.7, -131.3); bucketChair(125.5, -132.0, .3); bucketChair(127.5, -132.5, -.3); bucketChair(127.6, -130.2, Math.PI + .25);
  roundTable(126.7, -118.7); bucketChair(125.5, -118.0, -.3); bucketChair(127.5, -117.5, .3); bucketChair(127.6, -119.8, Math.PI - .25);
  roundTable(112.6, -143.2, C.cream, '#d9d2c2', .4); bucketChair(111.4, -144.0, .5); bucketChair(113.9, -143.5, -1.3, C.cream);
  roundTable(112.2, -116.4, C.cream, '#d9d2c2', .38); armchair(111.1, -117.4, .8); armchair(113.2, -115.5, -2.3);
  roundTable(112.4, -107.4, C.cream, '#d9d2c2', .38); armchair(111.2, -108.3, .7); armchair(113.5, -106.4, -2.2);
  // 期刊架
  magazineRack(128.6, -122.6, -.42);
  magazineRack(124.6, -120.2, .38);
  magazineRack(114.3, -125.6, Math.PI / 2 + .15);

  // =========================================================================
  // 安静自习区（北侧）：深灰裸顶 + 长条灯 + 白柱宣传画 + 木桌木椅 + 书架墙
  // =========================================================================
  {
    // 围合墙体
    const t = .3, wy = FLOOR, cy = LIBRARY_ROOM_CEILING_Y;
    sb(C.charcoal, QUIET.maxX - QUIET.minX + .3, .14, QUIET.maxZ - QUIET.minZ + .3, (QUIET.minX + QUIET.maxX) / 2, cy + .02, (QUIET.minZ + QUIET.maxZ) / 2); // 深灰吊顶
    sb(C.wall, t, cy - wy, QUIET.maxZ - QUIET.minZ + .3, QUIET.minX - .02, (wy + cy) / 2, (QUIET.minZ + QUIET.maxZ) / 2); // 西墙
    sb(C.wall, QUIET.maxX - QUIET.minX + .3, cy - wy, t, (QUIET.minX + QUIET.maxX) / 2, (wy + cy) / 2, QUIET.minZ - .02); // 北墙
    sb(C.wall, QUIET.maxX - QUIET.minX + .3, cy - wy, t, (QUIET.minX + QUIET.maxX) / 2, (wy + cy) / 2, QUIET.maxZ + .02); // 南墙（与休闲区之间核心筒）
    sb(C.base, QUIET.maxX - QUIET.minX, .14, t + .04, (QUIET.minX + QUIET.maxX) / 2, wy + .07, QUIET.maxZ + .02);
    // 墙面白色护墙（北墙、南墙内侧略亮）
    sb('#f7f5f0', QUIET.maxX - QUIET.minX - .4, 3.2, .03, (QUIET.minX + QUIET.maxX) / 2, wy + 1.6, QUIET.minZ + .14);
    sb('#f7f5f0', QUIET.maxX - QUIET.minX - .4, 3.2, .03, (QUIET.minX + QUIET.maxX) / 2, wy + 1.6, QUIET.maxZ - .14);

    // 悬吊长条灯（5 × 5）
    for (const x of [71.5, 79, 86.5, 94, 101.5]) {
      for (const z of [-127.4, -134.0, -140.6, -147.2, -153.8]) {
        gb('#fffdf6', 2.5, .07, .4, x, cy - .34, z);
        sb('#e9e7e2', 2.6, .05, .46, x, cy - .29, z);
        for (const dx of [-1.05, 1.05]) sc('#8e8e8b', .012, .3, x + dx, cy - .17, z);
      }
    }
    // 裸顶管线（深灰圆管）
    for (const z of [-133, -147]) mc('#2f3236', .12, QUIET.maxX - QUIET.minX - .6, (QUIET.minX + QUIET.maxX) / 2, cy - .22, z, 0, Math.PI / 2);

    // 白色方柱 + 核心价值观宣传画（红蓝底竖幅）
    const columns: [number, number][] = [[75.6, -135.4], [75.6, -145.4], [89.4, -135.4], [89.4, -145.4]];
    columns.forEach(([x, z], i) => {
      const poster = LIBRARY_POSTERS[i % LIBRARY_POSTERS.length];
      sb(C.white, .72, cy - FLOOR, .72, x, (FLOOR + cy) / 2, z);
      sb(C.base, .78, .14, .78, x, FLOOR + .07, z);
      board('library-value-poster', poster.title, (ctx, w, h) => drawValuePoster(ctx, w, h, poster.title, poster.theme), 340, 500, .64, .94, x + .375, FLOOR + 1.78, z, Math.PI / 2);
      border(x + .36, FLOOR + 1.78, z, Math.PI / 2, .64, .94, .05, .05, '#2a2622');
    });
    // 「立身以立学为先，立学以读书为本」竖幅挂在白柱西面
    board('library-quiet-motto', LIBRARY_SLOGANS.study, (ctx, w, h) => drawVerticalMotto(ctx, w, h, LIBRARY_SLOGANS.study), 220, 1100, .5, 2.4, 89.4 - .375, FLOOR + 2.52, -145.4, -Math.PI / 2);
    border(89.4 - .37, FLOOR + 2.52, -145.4, -Math.PI / 2, .5, 2.4, .05, .05, '#6d5030');

    // 自习桌 + 木椅
    for (const x of [71.6, 79.0, 86.4, 93.8, 101.2]) {
      for (const z of [-130.4, -140.4, -150.4]) studyTable(x, z);
    }

    // 靠墙书架（西墙 + 北墙）
    const rng = mulberry32(23);
    for (let i = 0; i < 16; i++) shelfUnit(65.05, -154.8 + i * 2.05, Math.PI / 2, 'study', rng);
    for (let i = 0; i < 17; i++) shelfUnit(67.9 + i * 2.12, QUIET.minZ + .5, 0, 'study', rng);

    // 墙面标识：绿框阅读海报（东墙北段朝向室内）、静・保持安静、自习区公约
    board('library-reading-poster', '读书点亮心灵 书香浸润校园', drawGreenReadingPoster, 360, 520, .86, 1.24, WEST - .17, FLOOR + 2.3, -126.2, -Math.PI / 2);
    border(WEST - .18, FLOOR + 2.3, -126.2, -Math.PI / 2, .86, 1.24, .05, .05, '#1f6b4a');
    board('library-quiet-sign', '静 · 保持安静 手机静音', (ctx, w, h) => drawSmallPlaque(ctx, w, h, '静 · 保持安静 手机静音', '#f4ecd9', '#2a4d43', '#b58d4d'), 760, 160, 2.2, .46, WEST - .17, FLOOR + 2.95, -138.6, -Math.PI / 2);
    board('library-quiet-rules', '安静自习区公约', drawQuietRules, 760, 720, 1.68, 1.6, WEST - .17, FLOOR + 1.95, -131.8, -Math.PI / 2);
    border(WEST - .18, FLOOR + 1.95, -131.8, -Math.PI / 2, 1.68, 1.6, .06, .06, '#235248');
  }

  function studyTable(x: number, z: number) {
    const topH = FLOOR + .76, w = 1.08, d = 2.2;
    sb('#d9b787', w, .055, d, x, topH, z);
    sb('#c5a06c', w + .04, .04, d + .04, x, topH - .04, z);
    // 灰色金属桌腿
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) mb(C.grey, .06, .72, .06, x + sx * (w / 2 - .08), FLOOR + .36, z + sz * (d / 2 - .1));
    for (const sz of [-1, 1]) mb(C.grey, w - .12, .05, .05, x, topH - .12, z + sz * (d / 2 - .1));
    // 桌下书立/隔板
    sb('#c9c6bf', .04, .22, d - .5, x, topH - .16, z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) studyChair(x + sx * .86, z + sz * .62, sx < 0 ? Math.PI / 2 : -Math.PI / 2);
    // 桌上小物：两三本书/水杯
    pb('#f3efe4', .22, .035, .3, x - .18, topH + .05, z + .5, .2);
    pb('#3e77aa', .2, .03, .28, x - .17, topH + .085, z + .52, -.1);
    sc('#e8e4da', .045, .15, x + .25, topH + .1, z - .45);
  }
  function studyChair(x: number, z: number, face: number) {
    const seatY = FLOOR + .45;
    sb('#c79a63', .42, .05, .42, x, seatY, z, face);
    sb('#b88752', .42, .05, .05, x, seatY + .36, z, face); // 靠背横板（简化：居中，通过局部偏移修正）
    const [bx, bz] = place(x, z, face, 0, -.2);
    pb('#c79a63', .42, .38, .05, bx, seatY + .22, bz, face);
    for (const [lx, lz] of [[-.18, -.18], [.18, -.18], [-.18, .18], [.18, .18]] as const) {
      const [px, pz] = place(x, z, face, lx, lz);
      sc('#b0824f', .022, .45, px, FLOOR + .225, pz);
    }
  }

  // 书架单元（style: study 灰层板密集图书 / cubby 木格 + 封面展示）
  function shelfUnit(x: number, z: number, yaw: number, style: 'study' | 'cubby', rng: () => number, width = 2.0, height = 2.12, depth = .42, fill = .88) {
    const frame = C.oak, shelfColor = style === 'study' ? '#aeb1b0' : C.oakLight;
    const back = style === 'study' ? '#8f7560' : C.oakDark;
    // 侧板、顶底、背板
    for (const sx of [-1, 1]) { const [px, pz] = place(x, z, yaw, sx * (width / 2 - .03), 0); sb(frame, .06, height, depth, px, FLOOR + height / 2, pz, yaw); }
    for (const sy of [0, 1]) { const [px, pz] = place(x, z, yaw, 0, 0); sb(frame, width, .06, depth, px, FLOOR + sy * (height - .06) + .03, pz, yaw); }
    { const [px, pz] = place(x, z, yaw, 0, -depth / 2 + .02); sb(back, width - .08, height - .08, .03, px, FLOOR + height / 2, pz, yaw); }
    const tiers = style === 'study' ? 6 : 5;
    const inner = height - .12, gap = inner / tiers;
    // 层板
    for (let t = 1; t < tiers; t++) {
      const [px, pz] = place(x, z, yaw, 0, .02);
      sb(shelfColor, width - .1, .035, depth - .06, px, FLOOR + .06 + t * gap, pz, yaw);
    }
    const dividers = style === 'study' ? 1 : 4; // cubby 竖向分格
    for (let d = 1; d < dividers; d++) {
      const [px, pz] = place(x, z, yaw, -width / 2 + d * (width / dividers), .02);
      sb(frame, .045, inner, depth - .05, px, FLOOR + .06 + inner / 2, pz, yaw);
    }
    // 图书 / 封面
    for (let t = 0; t < tiers; t++) {
      const baseY = FLOOR + .06 + t * gap + .02;
      const cells = dividers;
      for (let cIdx = 0; cIdx < cells; cIdx++) {
        const cellW = width / cells;
        const left = -width / 2 + cIdx * cellW + .07, right = -width / 2 + (cIdx + 1) * cellW - .07;
        let lx = left;
        let guard = 0;
        while (lx < right - .05 && guard++ < 80) {
          if (rng() > fill) { lx += .05 + rng() * .14; continue; }
          const bw = .035 + rng() * .05, bh = Math.min(gap - .05, .2 + rng() * .09), bd = .2 + rng() * .07;
          if (style === 'cubby' && rng() < .2) {
            // 封面朝外展示的绘本 / 新书
            const [px, pz] = place(x, z, yaw, lx + .14, depth / 2 - .11);
            pb(BOOK_COLORS[Math.floor(rng() * BOOK_COLORS.length)], .28, .34, .035, px, baseY + .19, pz, yaw);
            pb('#f7f3e8', .22, .08, .045, px, baseY + .3, pz, yaw);
            lx += .34;
            continue;
          }
          const color = BOOK_COLORS[Math.floor(Math.pow(rng(), 1.3) * BOOK_COLORS.length)];
          const [px, pz] = place(x, z, yaw, lx + bw / 2, .02 + (rng() - .5) * .03);
          pb(color, bw, bh, bd, px, baseY + bh / 2, pz, yaw + (rng() - .5) * .03);
          lx += bw + .004;
        }
      }
    }
  }

  // =========================================================================
  // 休闲阅览区（南侧）：木格书架墙 + 桶椅圆桌 + 浅木长桌 + 书吧 + 吊灯 + 新书墙
  // =========================================================================
  {
    const wy = FLOOR, cy = LIBRARY_ROOM_CEILING_Y;
    // 吊顶（白）+ 围合墙
    sb(C.ceiling, LEISURE.maxX - LEISURE.minX + .3, .14, LEISURE.maxZ - LEISURE.minZ + .3, (LEISURE.minX + LEISURE.maxX) / 2, cy + .02, (LEISURE.minZ + LEISURE.maxZ) / 2);
    sb(C.wall, .3, cy - wy, LEISURE.maxZ - LEISURE.minZ + .3, LEISURE.minX - .02, (wy + cy) / 2, (LEISURE.minZ + LEISURE.maxZ) / 2);
    sb(C.wall, LEISURE.maxX - LEISURE.minX + .3, cy - wy, .3, (LEISURE.minX + LEISURE.maxX) / 2, (wy + cy) / 2, LEISURE.maxZ + .02);
    sb(C.wall, LEISURE.maxX - LEISURE.minX + .3, cy - wy, .3, (LEISURE.minX + LEISURE.maxX) / 2, (wy + cy) / 2, LEISURE.minZ - .02);
    // 书吧隔墙（x=82，中间留 8m 门洞）
    const px = PART + .15;
    sb(C.wall, .3, cy - wy, PORTAL.minZ - LEISURE.minZ + .3, px, (wy + cy) / 2, (LEISURE.minZ + PORTAL.minZ) / 2 - .15);
    sb(C.wall, .3, cy - wy, LEISURE.maxZ - PORTAL.maxZ + .3, px, (wy + cy) / 2, (PORTAL.maxZ + LEISURE.maxZ) / 2 + .15);
    // 门洞木拱套 + 上方横梁 + 「书吧」牌
    sb(C.oak, .44, .22, PORTAL.maxZ - PORTAL.minZ + .3, PART, cy - 1.02, (PORTAL.minZ + PORTAL.maxZ) / 2);
    for (const z of [PORTAL.minZ, PORTAL.maxZ]) sb(C.oak, .44, cy - FLOOR - 1.0, .22, PART, (FLOOR + cy - 1.0) / 2, z);
    board('library-nook-plaque', '书吧 · 休闲阅览', (ctx, w, h) => drawRoomSign(ctx, w, h, '书吧', '休闲阅览 · 新书期刊'), 680, 210, 2.9, .82, PART + .33, cy - .52, (PORTAL.minZ + PORTAL.maxZ) / 2, Math.PI / 2);

    // 书架墙：隔墙两侧 + 书吧三面墙
    const rng = mulberry32(41);
    // 隔墙东面（主区）与西面（书吧）各 5 组（门洞以北）与 2 组（门洞以南）
    for (let i = 0; i < 5; i++) {
      const z = LEISURE.minZ + .9 + i * 1.7 + .3;
      if (z + .95 > PORTAL.minZ) break;
      shelfUnit(PART + .52, z + .2, Math.PI / 2, 'cubby', rng, 1.9, 2.5, .42, .8);
      shelfUnit(PART - .28, z + .2, Math.PI / 2 + Math.PI, 'cubby', rng, 1.9, 2.5, .42, .62);
    }
    for (let i = 0; i < 6; i++) {
      const z = PORTAL.maxZ + .6 + i * 1.78;
      if (z + 1.0 > LEISURE.maxZ - .2) break;
      shelfUnit(PART + .52, z + .35, Math.PI / 2, 'cubby', rng, 1.9, 2.5, .42, .8);
      shelfUnit(PART - .28, z + .35, Math.PI / 2 + Math.PI, 'cubby', rng, 1.9, 2.5, .42, .62);
    }
    // 书吧西墙、北墙、南墙（高书架，围合出木格书墙内室）
    for (let i = 0; i < 12; i++) shelfUnit(NOOK.minX + .24, LEISURE.minZ + 1.1 + i * 2.06, Math.PI / 2, 'cubby', rng, 2.0, 3.3, .42, .6);
    for (let i = 0; i < 7; i++) shelfUnit(NOOK.minX + .95 + i * 2.1, LEISURE.minZ + .3, 0, 'cubby', rng, 2.0, 3.3, .42, .58);
    for (let i = 0; i < 7; i++) shelfUnit(NOOK.minX + .95 + i * 2.1, LEISURE.maxZ - .3, Math.PI, 'cubby', rng, 2.0, 3.3, .42, .58);

    // 主区家具
    // 白桶椅 + 浅木圆桌（北、中两组）
    roundTable(88.9, -111.6, '#f1e6d2', C.white, .4, .72); bucketChair(87.7, -112.3, .45); bucketChair(90.1, -112.5, -.45); bucketChair(90.0, -110.4, Math.PI + .2);
    roundTable(88.9, -99.4, '#f1e6d2', C.white, .4, .72); bucketChair(87.7, -98.6, .45); bucketChair(90.1, -98.4, -.45); bucketChair(90.0, -100.6, Math.PI + .2);
    // 浅木长桌 + 黑钢腿 + 灰色壳椅（×4）
    for (const [x, z] of [[95.0, -111.4], [101.4, -111.4], [95.0, -100.2], [101.4, -100.2]] as const) longTable(x, z);
    // 圆地毯 + 懒人沙发角（主区东南角）
    sc('#cfd8d2', 1.45, .025, 100.6, FLOOR + .025, -96.6);
    armchair(99.6, -96.5, Math.PI * .7, '#c9c3b6', '#f0eadf');
    armchair(101.6, -96.7, -Math.PI * .7, '#c9c3b6', '#f0eadf');
    roundTable(100.6, -98.0, C.oakLight, C.oak, .3, .5);

    // 书吧内室：长桌 + 8 椅 + 3 盏藤编吊灯
    {
      const tx = 73.2, tz = -101.8;
      sb('#dcbd8f', 2.9, .07, 1.05, tx, FLOOR + .76, tz);
      sb('#c8a470', 1.9, .08, .12, tx, FLOOR + .7, tz);
      for (const sx of [-1, 1]) { mb(C.black, .07, .72, .07, tx + sx * 1.15, FLOOR + .36, tz - .38); mb(C.black, .07, .72, .07, tx + sx * 1.15, FLOOR + .36, tz + .38); mb(C.black, .07, .06, .84, tx + sx * 1.15, FLOOR + .7, tz); }
      for (const lx of [-.95, -.32, .32, .95]) {
        bucketChair(tx + lx, tz - .86, 0, '#e9e2d2', C.oakLight);
        bucketChair(tx + lx * .96, tz + .86, Math.PI, '#e9e2d2', C.oakLight);
      }
      for (const lx of [-.9, 0, .9]) {
        sc('#c7a26b', .015, 1.35, tx + lx, cy - .95, tz - .15);
        gball('#ffe2ad', .3, .22, .3, tx + lx, cy - .48, tz - .15);
        sc('#b78d57', .3, .16, tx + lx, cy - .38, tz - .15);
        gc('#fff0cf', .16, .04, tx + lx, cy - .62, tz - .15);
      }
    }
    // 主区吊顶筒灯 + 书架轨道射灯
    for (let x = 84.2; x < LEISURE.maxX; x += 2.6) for (let z = LEISURE.minZ + 1.6; z < LEISURE.maxZ; z += 2.6) {
      gc('#fff6e2', .13, .05, x, cy - .05, z);
    }
    for (let z = LEISURE.minZ + 2.4; z < LEISURE.maxZ - 1; z += 3.2) {
      sb('#23262a', 1.2, .05, .06, 86.0, cy - .08, z);
      gb('#fff3d6', .16, .1, .16, 86.5, cy - .16, z);
      gb('#fff3d6', .16, .1, .16, 87.3, cy - .16, z);
    }
    // 入口内侧墙面标识（东墙内侧，x=105.83 朝西）
    board('library-leisure-motto', '阅读是最美的姿态', (ctx, w, h) => drawSmallPlaque(ctx, w, h, '阅读是最美的姿态', '#f4ecd9', '#2a4d43', '#b58d4d'), 720, 150, 2.1, .44, WEST - .17, FLOOR + 2.95, -114.8, -Math.PI / 2);
    board('library-shelve-tip', '有序取放 · 阅后归位 · 还书点', (ctx, w, h) => drawSmallPlaque(ctx, w, h, '有序取放 · 阅后归位 · 还书点', '#f4ecd9', '#2a4d43', '#b58d4d'), 760, 150, 2.3, .46, WEST - .17, FLOOR + 2.95, -96.0, -Math.PI / 2);

    // 新书推荐展示墙（南墙）+ 还书点（木箱 + 投书口 + 标识）
    {
      const xc = 89.6, w = 7.6, h = 3.4, yc = FLOOR + 1.98;
      sb(C.oak, w + .3, h + .2, .3, xc, yc, LEISURE.maxZ - .28);
      board('library-new-books-wall', '新书推荐', (ctx, pw, ph) => drawNewBooksWall(ctx, pw, ph), 980, 460, w, h, xc, yc, LEISURE.maxZ - .12, Math.PI);
      border(xc, yc, LEISURE.maxZ - .14, Math.PI, w, h, .08, .05, '#6d5030');
      const bx = 96.6, bz = LEISURE.maxZ - .8;
      sb(C.oakLight, .78, 1.04, .7, bx, FLOOR + .52, bz);
      sb(C.oakDark, .84, .07, .76, bx, FLOOR + 1.07, bz);
      sb('#2b2622', .58, .09, .05, bx, FLOOR + .9, bz - .36);
      board('library-return-box-sign', '还书点', (ctx, pw, ph) => drawSmallPlaque(ctx, pw, ph, '还书点', '#173f36', '#f6dfa6', '#d9b56a'), 420, 150, .72, .27, bx, FLOOR + .58, bz - .36, Math.PI);
    }
  }

  function longTable(x: number, z: number) {
    const topH = FLOOR + .75, w = 2.3, d = .98;
    sb('#e2c999', w, .06, d, x, topH, z);
    sb('#c8a977', w - .1, .05, d - .1, x, topH - .05, z);
    for (const sx of [-.95, .95]) {
      mb(C.black, .07, .72, .07, x + sx, FLOOR + .36, z - .38);
      mb(C.black, .07, .72, .07, x + sx, FLOOR + .36, z + .38);
      mb(C.black, .07, .07, .84, x + sx, topH - .12, z);
      mb(C.black, .08, .04, .84, x + sx, FLOOR + .02, z);
    }
    mb(C.black, w - 1.86, .06, .07, x, topH - .14, z);
    for (const dx of [-.62, .62]) {
      bucketChair(x + dx, z - .82, 0, '#d8d5cd', C.oakLight);
      bucketChair(x + dx, z + .82, Math.PI, '#d8d5cd', C.oakLight);
    }
    // 桌上：绿植与书立
    if (Math.abs(z + 111.4) < .1) { sc('#e6e1d5', .09, .14, x - .5, topH + .07, z); sball(C.plantLight, .13, .11, .13, x - .5, topH + .18, z); }
    pb('#c4523d', .3, .04, .22, x + .45, topH + .05, z + .12, .25);
    pb('#3e77aa', .28, .04, .2, x + .48, topH + .09, z + .1, -.1);
  }

  // 新书墙绘制（木格 + 封面）
  function drawNewBooksWall(ctx: Ctx, w: number, h: number) {
    ctx.fillStyle = '#c9a36e'; ctx.fillRect(0, 0, w, h);
    const rng = mulberry32(63);
    const cols = 7, rows = 3;
    const cw = w / cols, ch = h / (rows + .55);
    // 顶部标题带
    ctx.fillStyle = '#173f36'; ctx.fillRect(0, 0, w, ch * .55);
    ctx.fillStyle = '#f5d98f'; ctx.font = `700 ${Math.round(ch * .36)}px ${SANS}`; spacedText(ctx, '新书推荐 · NEW ARRIVALS', w / 2, ch * .29, 6);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = c * cw + cw * .1, y = ch * .55 + r * ch + ch * .1, iw = cw * .8, ih = ch * .8;
      ctx.fillStyle = '#5d4227'; ctx.fillRect(x, y, iw, ih);
      const cover = BOOK_COLORS[Math.floor(rng() * BOOK_COLORS.length)];
      ctx.fillStyle = cover; ctx.fillRect(x + iw * .1, y + ih * .06, iw * .8, ih * .88);
      ctx.fillStyle = 'rgba(255,255,255,.82)'; ctx.fillRect(x + iw * .18, y + ih * .14, iw * .64, ih * .14);
      ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(x + iw * .2, y + ih * .5, iw * .56, ih * .06);
      ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(x + iw * .28, y + ih * .64, iw * .4, ih * .05);
    }
  }

  function boardKioskScreen() {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas'); canvas.width = 360; canvas.height = 480;
    let ctx: Ctx | null = null; try { ctx = canvas.getContext('2d'); } catch { return null; }
    if (!ctx) return null;
    drawKioskScreen(ctx, 360, 480);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; textures.push(texture);
    return texture;
  }

  // =========================================================================
  // 合并为少量 InstancedMesh
  // =========================================================================
  const boxGeo = new THREE.BoxGeometry(1, 1, 1); geometries.push(boxGeo);
  const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 14); geometries.push(cylGeo);
  const ballGeo = new THREE.SphereGeometry(1, 14, 10); geometries.push(ballGeo);
  // 桶椅壳：只保留后半圈靠背与扶手弧面（thetaStart 从 +Z 起算，故绕到背面）
  const shellGeo = new THREE.CylinderGeometry(.84, 1, 1, 18, 1, true, Math.PI * .38, Math.PI * 1.24); geometries.push(shellGeo);

  const surfMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .82, emissive: '#fff1de', emissiveIntensity: .34 });
  const propMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .72, emissive: '#fff3e2', emissiveIntensity: .26 });
  const metalMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .3, metalness: .62, emissive: '#fff1de', emissiveIntensity: .08 });
  const glowMat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
  const clearMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: .06, metalness: 0, transparent: true, opacity: .24, depthWrite: false, side: THREE.DoubleSide });
  const shellMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .68, emissive: '#fff1de', emissiveIntensity: .3, side: THREE.DoubleSide });
  for (const material of [surfMat, propMat, metalMat, glowMat, clearMat, shellMat]) materials.add(material);

  function instanced(name: string, geometry: THREE.BufferGeometry, material: THREE.Material, items: Item[], order = 0) {
    if (!items.length) return;
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    mesh.name = name;
    for (let i = 0; i < items.length; i++) {
      mesh.setMatrixAt(i, items[i].matrix);
      mesh.setColorAt(i, items[i].color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.castShadow = false; mesh.receiveShadow = false; mesh.raycast = () => {};
    if (order) mesh.renderOrder = order;
    group.add(mesh);
  }
  instanced('library-interior-surfaces', boxGeo, surfMat, batch.surf);
  instanced('library-interior-props', boxGeo, propMat, batch.prop);
  instanced('library-interior-metal', boxGeo, metalMat, batch.metal);
  instanced('library-interior-lights', boxGeo, glowMat, batch.glow);
  instanced('library-interior-glass', boxGeo, clearMat, batch.clear, 2);
  instanced('library-interior-columns', cylGeo, surfMat, batch.cyl);
  instanced('library-interior-steel-posts', cylGeo, metalMat, batch.metalCyl);
  instanced('library-interior-downlights', cylGeo, glowMat, batch.glowCyl);
  instanced('library-interior-foliage', ballGeo, propMat, batch.ball);
  instanced('library-interior-lamps', ballGeo, glowMat, batch.glowBall);
  instanced('library-interior-chairs', shellGeo, shellMat, batch.shell);

  group.userData.stats = {
    faces: batch.surf.length + batch.prop.length + batch.metal.length + batch.glow.length + batch.clear.length + batch.cyl.length + batch.metalCyl.length + batch.glowCyl.length + batch.ball.length + batch.glowBall.length + batch.shell.length,
    signs: group.children.filter(child => child.userData.signboard).length,
  };

  return {
    group,
    updateEntrance(dt: number, px?: number | null, pz?: number | null) { entranceDoorUpdate(dt, px, pz); },
    get entranceOpen() { return autoDoorOpen; },
    dispose() {
      textures.forEach(texture => texture.dispose());
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(material => material.dispose());
      group.clear();
    },
  };
}
