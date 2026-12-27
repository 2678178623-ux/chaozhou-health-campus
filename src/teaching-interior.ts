/**
 * 教学楼一层教室场景（可步入）· P1 小教室 / P3 中阶梯教室 / P4 大阶梯教室 + 一层大厅。
 *
 * 参考：用户提供的小红书笔记《广东潮州卫职院教室》（P1 小教室、P3 中阶梯教室、P4 大阶梯教室）
 * 及三张实拍照片。全部为程序几何 + Canvas 贴图，无外部资源；无 WebGL / 无 2D 画布环境下可安全创建。
 *
 * 坐标：世界坐标，教学楼中心 (-105, -140)。西翼自北向南为 P3、P1、大厅；东翼为 P4。
 * 房间净高 4.6m（地面 0.32 → 吊顶 4.92），与教学楼标准层高衔接。详情见 teaching-info.ts。
 */
import * as THREE from 'three';
import {
  CLASSROOMS, P1_GEOM, P1_RECT, P3_GEOM, P3_RECT, P3_TOP_FLOOR, P4_GEOM, P4_RECT, P4_TOP_FLOOR,
  HALL_EAST, HALL_MAIN, TEACHING_FLOOR_Y, TEACHING_CEILING_Y, p4Sag, p4TierStart, p3TierStart,
  type ClassroomId, type Rect,
} from './teaching-info';
import { drawAutoDoorSign } from './security-notice';

export interface TeachingInteriorHandle {
  group: THREE.Group;
  /** P3 中阶梯教室自动感应门：每帧传入漫游玩家位置（世界坐标；不在漫游传 null）。走近滑开、离开自动关上。 */
  updateEntrance(dt: number, px?: number | null, pz?: number | null): void;
  /** 自动门开启程度：0 关闭，1 全开。 */
  readonly entranceOpen: number;
  dispose(): void;
}

/** P3 中阶梯教室自动感应门的触发半径（以楼梯顶门洞中心为圆心，米）。 */
export const TEACHING_AUTO_DOOR_RADIUS = 5.4;
/** P3 门洞中心（世界坐标）：五级楼梯上到后区平台正对的门。 */
export const P3_DOOR_CENTER = { x: -139.0, z: -142.54 } as const;

const FLOOR = TEACHING_FLOOR_Y;
const CEIL = TEACHING_CEILING_Y;
const WALL_T = 0.32;
const SANS = '"Microsoft YaHei","PingFang SC","Noto Sans SC","Hiragino Sans GB",sans-serif';
const SERIF = '"STZhongsong","SimSun","Songti SC","Microsoft YaHei",serif';

const PALETTE = {
  wall: '#f2f0ea', wallShade: '#e7e4dc', ceiling: '#f8f7f3',
  trim: '#dfe1dd', base: '#7e878b', stone: '#cbc9c3', riser: '#bbb8b1',
  teal: '#0c6663', tealDark: '#09514f', bronze: '#8d6b3a', bronzeDark: '#5f4727',
  board: '#204b3d', steel: '#8d969b', whiteSteel: '#e9eae5', chairGrey: '#8f979c',
  woodLight: '#d7b370', woodSeat: '#b67941', woodP1: '#d7c47c',
};

type Ctx = CanvasRenderingContext2D;

interface Item { matrix: THREE.Matrix4; color: THREE.Color }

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

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ===========================================================================
// Canvas 图稿：标识、门牌、黑板、屏幕与公告
// ===========================================================================
function drawPlaque(code: string, name: string, sub: string) {
  return (ctx: Ctx, w: number, h: number) => {
    ctx.fillStyle = '#1e473c'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d8b775'; ctx.lineWidth = 8; ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.strokeStyle = 'rgba(255,241,206,.35)'; ctx.lineWidth = 2; ctx.strokeRect(22, 22, w - 44, h - 44);
    ctx.fillStyle = '#e8c987'; ctx.fillRect(24, h * .28, w * .26, h * .44);
    ctx.fillStyle = '#1e473c'; ctx.font = `800 ${Math.round(h * .42)}px ${SANS}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(code, 24 + w * .13, h * .52);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff7e4'; ctx.font = `700 ${Math.round(h * .42)}px ${SANS}`;
    ctx.fillText(name, w * .32, h * .42);
    ctx.fillStyle = '#e5cd9a'; ctx.font = `500 ${Math.round(h * .17)}px ${SANS}`;
    ctx.fillText(sub, w * .32, h * .74);
  };
}

function drawPortalP4(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = '#173d35'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#d9b977'; ctx.lineWidth = 7; ctx.strokeRect(9, 9, w - 18, h - 18);
  ctx.fillStyle = '#e3c17d'; roundRect(ctx, 28, 34, 128, h - 68, 14); ctx.fill();
  ctx.fillStyle = '#173d35'; ctx.font = `800 58px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('P4', 92, h * .52);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff8e8'; ctx.font = `700 58px ${SANS}`; ctx.fillText('P4 大阶梯教室', 186, h * .44);
  ctx.fillStyle = '#e6cf9f'; ctx.font = `500 24px ${SANS}`; ctx.fillText('LECTURE HALL  ·  13 排 × 28 座  ·  扇形弧排', 190, h * .76);
}

function drawPortalHall(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = '#173d35'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#d9b977'; ctx.lineWidth = 7; ctx.strokeRect(9, 9, w - 18, h - 18);
  ctx.fillStyle = '#fff8e8'; ctx.font = `700 56px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  spacedText(ctx, '教学楼 · 教室入口', w / 2, h * .42, 6);
  ctx.fillStyle = '#e6cf9f'; ctx.font = `500 24px ${SANS}`;
  ctx.fillText('P1 小教室  ·  P3 中阶梯教室  ·  一层大厅', w / 2, h * .76);
}

function drawPylon(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = '#f7f3e7'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#18453b'; ctx.fillRect(0, 0, w, 150);
  ctx.fillStyle = '#f4d99f'; ctx.font = `600 22px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  spacedText(ctx, '广东潮州卫生健康职业学院', w / 2, 42, 3);
  ctx.fillStyle = '#fffdf5'; ctx.font = `700 58px ${SANS}`; spacedText(ctx, '教学楼 · 教室导览', w / 2, 101, 5);
  const rows: [string, string, string, string][] = [
    ['P1', '小教室', '6 排 × 7 列 · 42 座', '← 西翼一层大厅北侧'],
    ['P3', '中阶梯教室', '6 排 × 28 座 · 168 座', '← 西翼北段（上五级台阶）'],
    ['P4', '大阶梯教室', '13 排 × 28 座 · 364 座', '→ 东翼抬高门厅（九级台阶）'],
  ];
  rows.forEach(([code, name, meta, dir], i) => {
    const top = 186 + i * 205;
    ctx.fillStyle = i === 0 ? '#fdf1dc' : i === 1 ? '#e6f3ee' : '#f7ebde'; roundRect(ctx, 34, top, w - 68, 172, 18); ctx.fill();
    ctx.fillStyle = ['#b7772a', '#0f6b67', '#98521f'][i]; roundRect(ctx, 54, top + 26, 112, 120, 16); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `800 62px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(code, 110, top + 88);
    ctx.textAlign = 'left'; ctx.fillStyle = '#173f36'; ctx.font = `700 40px ${SANS}`; ctx.fillText(name, 192, top + 62);
    ctx.fillStyle = '#4b685e'; ctx.font = `600 25px ${SANS}`; ctx.fillText(meta, 194, top + 106);
    ctx.fillStyle = '#8b5a27'; ctx.font = `600 24px ${SANS}`; ctx.fillText(dir, 194, top + 143);
  });
  ctx.fillStyle = '#18453b'; ctx.fillRect(0, h - 64, w, 64);
  ctx.fillStyle = '#f6ebd2'; ctx.font = `600 24px ${SANS}`; ctx.textAlign = 'center';
  ctx.fillText('一层平面 · 东翼 P4 / 西翼 P1 · P3 · 中庭两侧门厅均可进入', w / 2, h - 31);
}

function drawDirectory(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = '#f8f5ea'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#18453b'; ctx.fillRect(0, 0, w, 112);
  ctx.fillStyle = '#fff9ea'; ctx.font = `700 48px ${SANS}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('教学楼 · 一层导览', 46, 58);
  ctx.fillStyle = '#e8cd99'; ctx.font = `600 23px ${SANS}`; ctx.textAlign = 'right';
  ctx.fillText('TEACHING BUILDING · FLOOR 1', w - 44, 60);

  // 平面示意（北在上：P3 / P1 靠上，往南是阶梯与大厅）
  const px = 54, py = 160, pw = 384, ph = 380;
  ctx.fillStyle = '#e9efe7'; ctx.strokeStyle = '#9cb4a8'; ctx.lineWidth = 4; ctx.strokeRect(px, py, pw, ph);
  // 西翼
  ctx.fillStyle = '#d9efe8'; ctx.fillRect(px + 30, py + 26, 138, 116);
  ctx.fillStyle = '#f6e2c6'; ctx.fillRect(px + 30, py + 150, 138, 96);
  ctx.fillStyle = '#efe6cf'; ctx.fillRect(px + 30, py + 256, 138, 98);
  // 东翼
  ctx.fillStyle = '#f5dcc4'; ctx.fillRect(px + 258, py + 76, 102, 268);
  // 标注
  ctx.textAlign = 'center'; ctx.font = `700 28px ${SANS}`; ctx.fillStyle = '#0f5b51';
  ctx.fillText('P3', px + 99, py + 72); ctx.font = `500 17px ${SANS}`; ctx.fillText('中阶梯教室', px + 99, py + 104);
  ctx.fillStyle = '#8b4d17'; ctx.font = `700 28px ${SANS}`; ctx.fillText('P1', px + 99, py + 190);
  ctx.font = `500 17px ${SANS}`; ctx.fillText('小教室', px + 99, py + 220);
  ctx.fillStyle = '#3d5a4e'; ctx.font = `700 25px ${SANS}`; ctx.fillText('一层大厅', px + 99, py + 298);
  ctx.font = `500 16px ${SANS}`; ctx.fillText('导览 · 公告', px + 99, py + 327);
  ctx.fillStyle = '#8b4d17'; ctx.font = `700 36px ${SANS}`; ctx.fillText('P4', px + 309, py + 186);
  ctx.font = `500 18px ${SANS}`; ctx.fillText('大阶梯教室', px + 309, py + 220);
  ctx.fillStyle = '#687d73'; ctx.font = `500 16px ${SANS}`; ctx.fillText('中 庭', px + 212, py + 206);
  // 当前位置
  ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(px + 148, py + 302, 9, 0, Math.PI * 2); ctx.fill();
  ctx.font = `700 16px ${SANS}`; ctx.textAlign = 'left'; ctx.fillText('您在此处', px + 162, py + 307);
  ctx.strokeStyle = '#b98b4a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(px + 24, py + 244); ctx.lineTo(px + 24, py + 360); ctx.stroke();

  // 列表
  const lx = 478;
  const list: [string, string, string, string, string][] = [
    ['#b7772a', 'P1', '小教室', '42 座', '大厅北侧 · 6 排 × 7 列单人课桌'],
    ['#0f6b67', 'P3', '中阶梯教室', '168 座', '东侧走廊上五级台阶 · 后区不锈钢护栏'],
    ['#98521f', 'P4', '大阶梯教室', '364 座', '中庭东侧室外台阶 · 13 排扇形弧排'],
  ];
  list.forEach(([color, code, name, seats, note], i) => {
    const y = 158 + i * 116;
    ctx.fillStyle = color; roundRect(ctx, lx, y, 74, 74, 14); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `800 36px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(code, lx + 37, y + 39);
    ctx.textAlign = 'left'; ctx.fillStyle = '#173f36'; ctx.font = `700 31px ${SANS}`; ctx.fillText(name, lx + 92, y + 25);
    ctx.fillStyle = color; ctx.font = `700 22px ${SANS}`; ctx.textAlign = 'right'; ctx.fillText(seats, w - 42, y + 24);
    ctx.textAlign = 'left'; ctx.fillStyle = '#597166'; ctx.font = `500 20px ${SANS}`; ctx.fillText(note, lx + 92, y + 59);
  });
  ctx.fillStyle = '#e9e2cf'; ctx.fillRect(44, h - 74, w - 88, 42);
  ctx.fillStyle = '#3d5a4e'; ctx.font = `600 21px ${SANS}`; ctx.textAlign = 'center';
  ctx.fillText('三间教室共 574 个座位 · 推门即可进入参观', w / 2, h - 52);
}

function drawChalkboard(title: string, subtitle: string, bullets: string[], accent: string, seed: number) {
  return (ctx: Ctx, w: number, h: number) => {
    ctx.fillStyle = PALETTE.board; ctx.fillRect(0, 0, w, h);
    // 粉笔擦痕
    const rng = mulberry32(seed);
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(255,255,255,${(0.012 + rng() * 0.028).toFixed(3)})`;
      const sw = 60 + rng() * 280, sy = 24 + rng() * (h - 48);
      ctx.beginPath(); ctx.ellipse(rng() * w, sy, sw, 8 + rng() * 26, rng() * .3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(w * .64, 40); ctx.lineTo(w * .64, h - 44); ctx.stroke();
    ctx.fillStyle = '#f2f4e9'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = `700 ${Math.round(h * .165)}px ${SERIF}`; ctx.fillText(title, 54, h * .3);
    ctx.fillStyle = accent; ctx.fillRect(56, h * .35, Math.min(w * .32, 360), 5);
    ctx.fillStyle = '#e8ecdf'; ctx.font = `600 ${Math.round(h * .1)}px ${SANS}`; ctx.fillText(subtitle, 56, h * .5);
    ctx.font = `500 ${Math.round(h * .082)}px ${SANS}`; ctx.fillStyle = '#dbe3d7';
    bullets.forEach((line, i) => ctx.fillText(line, 56, h * .64 + i * h * .115));
    // 粉笔小图
    ctx.strokeStyle = 'rgba(244,245,232,.78)'; ctx.lineWidth = 5;
    const gx = w * .75, gy = h * .42;
    ctx.beginPath(); ctx.arc(gx, gy, h * .13, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(gx, gy - h * .21); ctx.lineTo(gx, gy + h * .21); ctx.moveTo(gx - h * .16, gy); ctx.lineTo(gx + h * .16, gy); ctx.stroke();
    ctx.beginPath(); ctx.arc(gx, gy, h * .055, 0, Math.PI * 2); ctx.stroke();
    ctx.font = `500 ${Math.round(h * .065)}px ${SERIF}`; ctx.fillStyle = 'rgba(244,245,232,.8)'; ctx.textAlign = 'center';
    ctx.fillText('厚德 · 博学 · 精医 · 济世', gx, h - h * .08);
  };
}

function drawScreenSlide(title: string, subtitle: string, hint: string) {
  return (ctx: Ctx, w: number, h: number) => {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#f6fafb'); g.addColorStop(.55, '#eef5f8'); g.addColorStop(1, '#e3eef3');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1c8a8a'; ctx.fillRect(0, 0, w, 14);
    ctx.fillStyle = '#6d8a92'; ctx.font = `600 ${Math.round(h * .045)}px ${SANS}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('广东潮州卫生健康职业学院', 54, 58);
    ctx.fillStyle = '#b7d3d7'; ctx.fillRect(54, 88, w - 108, 3);
    ctx.fillStyle = '#155e63'; ctx.font = `700 ${Math.round(h * .13)}px ${SANS}`; ctx.textAlign = 'center';
    ctx.fillText(title, w / 2, h * .46);
    ctx.fillStyle = '#527079'; ctx.font = `500 ${Math.round(h * .06)}px ${SANS}`;
    ctx.fillText(subtitle, w / 2, h * .63);
    ctx.fillStyle = '#7d9aa1'; ctx.font = `500 ${Math.round(h * .042)}px ${SANS}`;
    ctx.fillText(hint, w / 2, h * .82);
    ctx.strokeStyle = '#9bc2c7'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(w * .36, h * .72); ctx.lineTo(w * .64, h * .72); ctx.stroke();
  };
}

function drawClockFace(ctx: Ctx, w: number, h: number) {
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2, r = w * .46;
  ctx.fillStyle = '#3d4a48'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fcfbf6'; ctx.beginPath(); ctx.arc(cx, cy, r * .88, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#263532'; ctx.lineWidth = 5;
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * .74, cy + Math.sin(a) * r * .74);
    ctx.lineTo(cx + Math.cos(a) * r * .83, cy + Math.sin(a) * r * .83);
    ctx.stroke();
  }
  ctx.lineCap = 'round';
  ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx - r * .34, cy - r * .2); ctx.stroke();
  ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + r * .38, cy - r * .44); ctx.stroke();
  ctx.fillStyle = '#b34834'; ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI * 2); ctx.fill();
}

function drawMotto(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = PALETTE.wall; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#3f6b5d'; ctx.font = `600 ${Math.round(h * .16)}px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  spacedText(ctx, '广东潮州卫生健康职业学院', w / 2, h * .2, 6);
  ctx.fillStyle = '#b08a45'; ctx.fillRect(w * .18, h * .34, w * .64, 4);
  ctx.fillStyle = '#174c40'; ctx.font = `700 ${Math.round(h * .38)}px ${SERIF}`;
  spacedText(ctx, '向上 · 向善 · 从严 · 从实', w / 2, h * .6, 8);
  ctx.fillStyle = '#6e897e'; ctx.font = `500 ${Math.round(h * .12)}px ${SANS}`;
  spacedText(ctx, 'TEACHING BUILDING · CHAOZHOU HEALTH VOCATIONAL COLLEGE', w / 2, h * .87, 2);
}

function drawPoster(title: string, lines: string[], accent: string, badge?: string) {
  return (ctx: Ctx, w: number, h: number) => {
    ctx.fillStyle = '#fbf8ef'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent; ctx.fillRect(0, 0, w, h * .22);
    if (badge) {
      ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.beginPath(); ctx.arc(w - 72, h * .11, 38, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `800 38px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(badge, w - 72, h * .115);
    }
    ctx.fillStyle = '#fffdf5'; ctx.font = `700 ${Math.round(h * .095)}px ${SANS}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(title, 34, h * .115);
    ctx.fillStyle = '#3e564d'; ctx.font = `500 ${Math.round(h * .056)}px ${SANS}`;
    lines.forEach((line, i) => {
      ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(44, h * .33 + i * h * .13, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3e564d'; ctx.fillText(line, 64, h * .33 + i * h * .13);
    });
    ctx.strokeStyle = '#d8cfb8'; ctx.lineWidth = 6; ctx.strokeRect(8, 8, w - 16, h - 16);
  };
}

function drawWashPoster(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = '#f3f9fb'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#1d7f93'; ctx.fillRect(0, 0, w, 86);
  ctx.fillStyle = '#fff'; ctx.font = `700 42px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('七步洗手法 · 健康从手开始', w / 2, 45);
  const steps = ['内', '外', '夹', '弓', '大', '立', '腕'];
  steps.forEach((s, i) => {
    const col = i % 4, row = Math.floor(i / 4);
    const cx = 74 + col * 122, cy = 164 + row * 128;
    ctx.fillStyle = i % 2 ? '#d8eef3' : '#e5f4f6'; ctx.beginPath(); ctx.arc(cx, cy, 44, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3e97aa'; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = '#155f72'; ctx.font = `700 38px ${SANS}`; ctx.fillText(s, cx, cy + 2);
  });
  ctx.fillStyle = '#2f6372'; ctx.font = `500 24px ${SANS}`;
  ctx.fillText('掌心相对 · 手心对手背 · 掌心相对十指交叉', w / 2, 396);
  ctx.fillText('弯曲手指 · 拇指旋转 · 指尖并拢 · 清洗手腕', w / 2, 432);
}

function drawTimetable(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = '#fdfdf8'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f0e6ce'; ctx.fillRect(0, 0, w, 76);
  ctx.fillStyle = '#5f4a27'; ctx.font = `700 36px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('2026 秋季学期 · 课程安排', w / 2, 39);
  const days = ['周一', '周二', '周三', '周四', '周五'];
  ctx.strokeStyle = '#bcae8d'; ctx.lineWidth = 2;
  ctx.font = `600 22px ${SANS}`; ctx.fillStyle = '#5e523c';
  days.forEach((d, i) => ctx.fillText(d, 78 + i * 100, 106));
  const subjects = [['护理学基础', '人体解剖学', '英语', '体育', '班会'], ['生理学', '护理学基础', '计算机', '思政', '自习'], ['人体解剖学', '药理基础', '英语', '护理实训', '社团'], ['语文', '生理学', '体育', '计算机', '自习']];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) {
    const x = 20 + c * 100, y = 126 + r * 68;
    ctx.strokeStyle = '#d8ceb7'; ctx.strokeRect(x, y, 94, 60);
    ctx.fillStyle = ['#f4e7cb', '#e2f0ef', '#f3e2dc', '#e8eedb'][(r + c) % 4];
    ctx.fillRect(x + 2, y + 2, 90, 56);
    ctx.fillStyle = '#4a4a3e'; ctx.font = `500 19px ${SANS}`; ctx.fillText(subjects[r][c], x + 47, y + 31);
  }
  ctx.fillStyle = '#7d725d'; ctx.font = `500 20px ${SANS}`; ctx.fillText('上课时间  08:30 — 11:50    14:30 — 17:10', w / 2, 428);
}

function drawLightbox(id: ClassroomId) {
  const meta = CLASSROOMS[id];
  return (ctx: Ctx, w: number, h: number) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, meta.accent); g.addColorStop(1, '#173f36');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.beginPath(); ctx.arc(w * .82, h * .18, 150, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,242,214,.65)'; ctx.lineWidth = 6; ctx.strokeRect(16, 16, w - 32, h - 32);
    ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.font = `800 ${Math.round(h * .27)}px ${SANS}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(meta.code, 42, h * .22);
    ctx.fillStyle = '#fff7e6'; ctx.font = `700 ${Math.round(h * .085)}px ${SANS}`; ctx.fillText(meta.shortName, 44, h * .42);
    ctx.fillStyle = '#f1d9a7'; ctx.font = `500 ${Math.round(h * .042)}px ${SANS}`; ctx.fillText(meta.layout, 46, h * .52);
    // 简化平面示意
    const bx = 46, by = h * .6, bw = w - 92, bh = h * .24;
    ctx.fillStyle = 'rgba(255,255,255,.14)'; roundRect(ctx, bx, by, bw, bh, 14); ctx.fill();
    ctx.fillStyle = 'rgba(255,244,220,.82)';
    if (id === 'p1') {
      for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) ctx.fillRect(bx + 26 + c * 42, by + 22 + r * 28, 30, 12);
    } else if (id === 'p3') {
      for (let r = 0; r < 4; r++) { ctx.fillRect(bx + 24, by + 22 + r * 28, 110, 12); ctx.fillRect(bx + 166, by + 22 + r * 28, 110, 12); }
    } else {
      for (let r = 0; r < 4; r++) { ctx.beginPath(); ctx.ellipse(bx + bw / 2, by + 24 + r * 30, 140 - r * 12, 10, 0, Math.PI, 0); ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(255,244,220,.82)'; ctx.stroke(); }
    }
    ctx.fillStyle = '#fff'; ctx.font = `700 ${Math.round(h * .07)}px ${SANS}`; ctx.textAlign = 'center';
    ctx.fillText(`${meta.seats} 座`, w / 2, h * .89);
    ctx.fillStyle = '#f6e5c4'; ctx.font = `500 ${Math.round(h * .038)}px ${SANS}`; ctx.fillText('推门进入 · 第一人称参观', w / 2, h * .945);
  };
}

function drawExitSign(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = '#0b7d5b'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 5; ctx.strokeRect(8, 8, w - 16, h - 16);
  ctx.fillStyle = '#fff'; ctx.font = `700 ${Math.round(h * .5)}px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('安全出口  EXIT  →', w / 2, h * .55);
}

function drawMat(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = '#2f5a51'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#d9c495'; ctx.lineWidth = 10; ctx.strokeRect(18, 18, w - 36, h - 36);
  ctx.fillStyle = '#f6ecd4'; ctx.font = `700 ${Math.round(h * .27)}px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  spacedText(ctx, '教学楼 · 欢迎', w / 2, h * .5, 8);
}

function drawRoomTag(name: string, sub: string) {
  return (ctx: Ctx, w: number, h: number) => {
    ctx.fillStyle = '#f5f1e4'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#2f5a4c'; ctx.lineWidth = 8; ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = '#234f42'; ctx.font = `700 ${Math.round(h * .44)}px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(name, w / 2, h * .42);
    ctx.fillStyle = '#7a6a4a'; ctx.font = `500 ${Math.round(h * .2)}px ${SANS}`; ctx.fillText(sub, w / 2, h * .78);
  };
}

// ===========================================================================
// 室内几何创建
// ===========================================================================
export function createTeachingInterior(): TeachingInteriorHandle {
  const group = new THREE.Group();
  group.name = 'teaching-interior';

  const batch = {
    surf: [] as Item[], prop: [] as Item[], wood: [] as Item[], metal: [] as Item[], glow: [] as Item[], clear: [] as Item[],
    cyl: [] as Item[], metalCyl: [] as Item[],
  };
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  function push(list: Item[], color: THREE.ColorRepresentation, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0) {
    dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz, 'YXZ'); dummy.scale.set(sx, sy, sz); dummy.updateMatrix();
    list.push({ matrix: dummy.matrix.clone(), color: tint.set(color).clone() });
  }
  // 墙体 / 地面 / 吊顶 / 石材
  const sb = (c: THREE.ColorRepresentation, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => push(batch.surf, c, x, y, z, w, h, d, rx, ry, rz);
  // 塑料 / 软包 / 标识底板
  const pb = (c: THREE.ColorRepresentation, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => push(batch.prop, c, x, y, z, w, h, d, rx, ry, rz);
  // 木作（桌面、椅背）
  const wb = (c: THREE.ColorRepresentation, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => push(batch.wood, c, x, y, z, w, h, d, rx, ry, rz);
  // 钢架 / 钢管 / 护栏
  const mb = (c: THREE.ColorRepresentation, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => push(batch.metal, c, x, y, z, w, h, d, rx, ry, rz);
  // 自发光（灯具、窗玻璃、亮面）
  const gb = (c: THREE.ColorRepresentation, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => push(batch.glow, c, x, y, z, w, h, d, rx, ry, rz);
  const cb = (c: THREE.ColorRepresentation, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => push(batch.clear, c, x, y, z, w, h, d, rx, ry, rz);
  // 圆柱：默认竖直；rz=π/2 沿 X；rx 沿 Z 倾斜
  const mc = (c: THREE.ColorRepresentation, r: number, h: number, x: number, y: number, z: number, rx = 0, rz = 0, ry = 0) => push(batch.metalCyl, c, x, y, z, r, h, r, rx, ry, rz);

  const textures: THREE.Texture[] = [];
  const materials = new Set<THREE.Material>();
  const geometries: THREE.BufferGeometry[] = [];
  const curtainMaterials: THREE.Material[] = [];

  // P3 教室自动感应门：与图书馆 / 体育馆正门同款配置（两扇玻璃推拉门 + 感应器 + 门楣标牌）。
  let autoDoorOpen = 0;
  let entranceDoorUpdate: (dt: number, px?: number | null, pz?: number | null) => void = () => {};

  function canvasTexture(wpx: number, hpx: number, draw: (ctx: Ctx, w: number, h: number) => void) {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas'); canvas.width = wpx; canvas.height = hpx;
    let ctx: Ctx | null = null;
    try { ctx = canvas.getContext('2d'); } catch { /* headless */ }
    if (!ctx) return null;
    draw(ctx, wpx, hpx);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
    textures.push(texture);
    return texture;
  }

  function board(name: string, draw: (ctx: Ctx, w: number, h: number) => void, wpx: number, hpx: number,
    worldW: number, worldH: number, x: number, y: number, z: number, yaw: number, opts: { transparent?: boolean; bg?: string; rx?: number; rz?: number } = {}) {
    const texture = canvasTexture(wpx, hpx, draw);
    const material = new THREE.MeshBasicMaterial({
      color: texture ? '#ffffff' : (opts.bg ?? '#d8cfb8'), map: texture ?? undefined, toneMapped: false,
      transparent: !!texture || !!opts.transparent, side: opts.transparent ? THREE.DoubleSide : THREE.FrontSide,
    });
    materials.add(material);
    const geometry = new THREE.PlaneGeometry(worldW, worldH); geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name; mesh.position.set(x, y, z); mesh.rotation.set(opts.rx ?? 0, yaw, opts.rz ?? 0, 'YXZ'); mesh.raycast = () => {};
    group.add(mesh);
    return mesh;
  }

  // 地砖贴图（0.6m 方砖，世界坐标对齐）
  const tileTexture = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#d6d5d1'; ctx.fillRect(0, 0, w, h);
    const rng = mulberry32(11);
    for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
      ctx.fillStyle = `rgba(${rng() > .5 ? '255,255,255' : '120,120,118'},${(0.02 + rng() * 0.035).toFixed(3)})`;
      ctx.fillRect(tx * 128, ty * 128, 128, 128);
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = `rgba(255,255,255,${(0.03 + rng() * 0.05).toFixed(3)})`;
        ctx.fillRect(tx * 128 + rng() * 90, ty * 128 + rng() * 110, 30 + rng() * 50, 2 + rng() * 4);
      }
    }
    ctx.strokeStyle = '#bab8b2'; ctx.lineWidth = 3;
    for (const p of [0, 128, 256]) { ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 256); ctx.moveTo(0, p); ctx.lineTo(256, p); ctx.stroke(); }
  });
  if (tileTexture) {
    tileTexture.wrapS = tileTexture.wrapT = THREE.RepeatWrapping;
    tileTexture.repeat.set(1 / 1.2, 1 / 1.2);
    tileTexture.anisotropy = 4;
  }
  const floorMat = new THREE.MeshStandardMaterial({
    color: tileTexture ? '#ffffff' : '#d6d5d1', map: tileTexture ?? undefined,
    emissive: '#fff2e0', emissiveMap: tileTexture ?? undefined, emissiveIntensity: .3, roughness: .42, metalness: .04,
  });
  materials.add(floorMat);

  function toShape(points: [number, number][]) {
    return points.map(([x, z]) => new THREE.Vector2(x, -z));
  }
  function addFloorShape(name: string, points: [number, number][], y: number, material: THREE.Material = floorMat) {
    const geo = new THREE.ShapeGeometry(new THREE.Shape(toShape(points)));
    geo.rotateX(-Math.PI / 2); geometries.push(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = name; mesh.position.y = y; mesh.raycast = () => {};
    group.add(mesh);
    return mesh;
  }
  function addFloorRect(name: string, r: Rect, y: number, material: THREE.Material = floorMat) {
    return addFloorShape(name, [[r.minX, r.minZ], [r.maxX, r.minZ], [r.maxX, r.maxZ], [r.minX, r.maxZ]], y, material);
  }

  // 墙体（可留门洞）：axis='x' 沿 Z 方向延伸、位于 x=center；axis='z' 沿 X 方向延伸、位于 z=center。
  type Opening = { from: number; to: number; bottom?: number; top: number };
  function wall(axis: 'x' | 'z', center: number, from: number, to: number, openings: Opening[] = [], color = PALETTE.wall, thickness = WALL_T) {
    const a = Math.min(from, to), b = Math.max(from, to);
    const pieces: [number, number, number, number][] = []; // [from, to, y0, y1]
    const ops = [...openings].sort((p, q) => p.from - q.from);
    let cursor = a;
    for (const op of ops) {
      const o0 = Math.max(a, op.from), o1 = Math.min(b, op.to);
      if (o1 <= cursor) continue;
      if (o0 > cursor) pieces.push([cursor, o0, FLOOR, CEIL]);
      const bottom = op.bottom ?? FLOOR;
      if (bottom > FLOOR + .001) pieces.push([o0, o1, FLOOR, bottom]);
      if (op.top < CEIL - .001) pieces.push([o0, o1, op.top, CEIL]);
      cursor = Math.max(cursor, o1);
    }
    if (cursor < b) pieces.push([cursor, b, FLOOR, CEIL]);
    for (const [p0, p1, y0, y1] of pieces) {
      const len = p1 - p0, mid = (p0 + p1) / 2, h = y1 - y0, cy = (y0 + y1) / 2;
      if (len <= .001 || h <= .001) continue;
      if (axis === 'z') sb(color, len, h, thickness, mid, cy, center);
      else sb(color, thickness, h, len, center, cy, mid);
    }
  }
  function baseboardZ(zFace: number, x0: number, x1: number, dir: 1 | -1, color = PALETTE.base) {
    sb(color, Math.abs(x1 - x0), .11, .035, (x0 + x1) / 2, FLOOR + .055, zFace + dir * .018);
  }
  function baseboardX(xFace: number, z0: number, z1: number, dir: 1 | -1, color = PALETTE.base) {
    sb(color, .035, .11, Math.abs(z1 - z0), xFace + dir * .018, FLOOR + .055, (z0 + z1) / 2);
  }

  function windowOnX(xFace: number, dir: 1 | -1, z0: number, z1: number, y0: number, y1: number, frameColor = '#eef0ec', glassColor = '#d7e9ee') {
    const xg = xFace + dir * .028;
    gb(glassColor, .04, y1 - y0, z1 - z0, xg, (y0 + y1) / 2, (z0 + z1) / 2);
    const xf = xFace + dir * .055;
    // 外框
    for (const z of [z0, z1]) mb(frameColor, .09, y1 - y0 + .14, .075, xf, (y0 + y1) / 2, z);
    for (const y of [y0, y1]) mb(frameColor, .09, .075, z1 - z0 + .1, xf, y, (z0 + z1) / 2);
    // 竖梃与横梃
    const n = Math.max(1, Math.round((z1 - z0) / .82));
    for (let i = 1; i < n; i++) mb(frameColor, .07, y1 - y0, .05, xf + dir * .005, (y0 + y1) / 2, z0 + (z1 - z0) * i / n);
    mb(frameColor, .07, .05, z1 - z0, xf + dir * .005, y0 + (y1 - y0) * .64, (z0 + z1) / 2);
  }
  function windowOnZ(zFace: number, dir: 1 | -1, x0: number, x1: number, y0: number, y1: number, frameColor = '#eef0ec', glassColor = '#d7e9ee') {
    const zg = zFace + dir * .028;
    gb(glassColor, x1 - x0, y1 - y0, .04, (x0 + x1) / 2, (y0 + y1) / 2, zg);
    const zf = zFace + dir * .055;
    for (const x of [x0, x1]) mb(frameColor, .075, y1 - y0 + .14, .09, x, (y0 + y1) / 2, zf);
    for (const y of [y0, y1]) mb(frameColor, x1 - x0 + .1, .075, .09, (x0 + x1) / 2, y, zf);
    const n = Math.max(1, Math.round((x1 - x0) / .82));
    for (let i = 1; i < n; i++) mb(frameColor, .05, y1 - y0, .07, x0 + (x1 - x0) * i / n, (y0 + y1) / 2, zf + dir * .005);
    mb(frameColor, x1 - x0, .05, .07, (x0 + x1) / 2, y0 + (y1 - y0) * .64, zf + dir * .005);
  }

  // 墨绿褶皱窗帘：竖向正弦褶皱的平面网格
  function curtain(name: string, width: number, height: number, pleats: number, x: number, y: number, z: number, yaw: number, dark = false) {
    const segs = Math.max(12, pleats * 6);
    const geo = new THREE.PlaneGeometry(width, height, segs, 4);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) / width + .5;
      const v = pos.getY(i) / height + .5;
      const wave = Math.sin(u * pleats * Math.PI * 2);
      const pinch = .72 + .28 * Math.pow(Math.abs(v - .48) * 2, 1.4);
      const amp = (.062 + .014 * Math.sin(u * Math.PI * 3.1)) * pinch;
      pos.setZ(i, wave * amp + .01 * Math.sin(u * 9.3 + v * 2.1));
    }
    geo.computeVertexNormals(); geometries.push(geo);
    const mat = new THREE.MeshStandardMaterial({
      color: dark ? PALETTE.tealDark : PALETTE.teal, roughness: .94, metalness: 0,
      emissive: dark ? '#073f3d' : '#0a4d4a', emissiveIntensity: .3, side: THREE.DoubleSide,
    });
    materials.add(mat); curtainMaterials.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name; mesh.position.set(x, y, z); mesh.rotation.y = yaw; mesh.raycast = () => {};
    group.add(mesh);
    return mesh;
  }

  // 吸顶嵌入式空调（四面出风）
  function cassetteAC(x: number, z: number, y = CEIL) {
    sb('#dfe0dc', 1.02, .1, 1.02, x, y - .055, z);
    sb('#f4f3ef', .92, .065, .92, x, y - .125, z);
    sb('#9da2a3', .84, .04, .84, x, y - .16, z);
    pb('#f7f6f2', .62, .03, .62, x, y - .185, z);
    for (const s of [-1, 1]) {
      for (const axis of [0, 1]) {
        const w = axis === 0 ? .58 : .04, d = axis === 0 ? .04 : .58;
        for (let k = -2; k <= 2; k++) {
          pb('#c7cac8', axis === 0 ? .58 : .022, .02, axis === 0 ? .022 : .58, x + (axis === 0 ? 0 : k * .1), y - .202, z + (axis === 0 ? k * .1 : 0));
        }
        void w; void d;
      }
    }
  }

  // 吊装长条 LED 灯（沿 X 或 Z 向）
  function suspendedLight(x: number, z: number, alongX: boolean, length = 1.55, drop = .48, y = CEIL) {
    const w = alongX ? length : .2, d = alongX ? .2 : length;
    const fy = y - drop;
    // 吊杆
    const rOff = .38 * length;
    for (const s of [-1, 1]) {
      if (alongX) mc('#b8bab6', .011, drop - .06, x + s * rOff, y - (drop - .06) / 2, z);
      else mc('#b8bab6', .011, drop - .06, x, y - (drop - .06) / 2, z + s * rOff);
    }
    sb('#d9dbd7', w, .07, d, x, fy + .028, z);
    gb('#fff8ea', w - .05, .026, d - .05, x, fy - .022, z);
  }

  function boardFrame(x: number, y: number, z: number, yaw: number, w: number, h: number, color: string, t = .06, depth = .07) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    // 边框：沿牌面局部 X 延伸
    for (const side of [-1, 1]) {
      sb(color, w + t * 2, t, depth, x, y + side * (h / 2 + t / 2), z, yaw);
      sb(color, t, h, depth, x + c * side * (w / 2 + t / 2), y, z - s * side * (w / 2 + t / 2), yaw);
    }
  }
  function clock(x: number, y: number, z: number, yaw: number, size = .5) {
    return board('teaching-clock', drawClockFace, 256, 256, size, size, x, y, z, yaw, { transparent: true });
  }
  function exitSign(x: number, y: number, z: number, yaw: number, w = 1.05, h = .3) {
    return board('teaching-exit-sign', drawExitSign, 512, 160, w, h, x, y, z, yaw);
  }
  function curtainTrack(x: number, z: number, len: number, alongX: boolean) {
    if (alongX) sb('#d9dad6', len, .05, .07, x, CEIL - .065, z);
    else sb('#d9dad6', .07, .05, len, x, CEIL - .065, z);
  }

  // 吊顶黑色线槽
  function cableTray(x: number, z: number, lenX: number, lenZ: number) {
    sb('#4a5052', lenX, .055, lenZ, x, CEIL - .05, z);
  }

  // =========================================================================
  // P1 小教室
  // =========================================================================
  function buildP1() {
    const { minX, maxX, minZ, maxZ } = P1_RECT;
    const cx = P1_GEOM.centerX;
    const cz = (minZ + maxZ) / 2;
    const w = maxX - minX, d = maxZ - minZ;
    addFloorRect('p1-floor', P1_RECT, FLOOR + .012);
    sb(PALETTE.ceiling, w + .7, .14, d + .7, cx, CEIL + .07, cz);

    const door = { from: -150.8, to: -149.0, top: FLOOR + 2.72 };
    // 墙体
    wall('x', minX - WALL_T / 2, minZ - WALL_T / 2, maxZ + WALL_T / 2);
    wall('x', maxX + WALL_T / 2, minZ - WALL_T / 2, maxZ + WALL_T / 2);
    wall('z', minZ - WALL_T / 2, minX - WALL_T, maxX + WALL_T);
    wall('z', maxZ + WALL_T / 2, minX - WALL_T, maxX + WALL_T, [door]);
    // 墙裙踢脚
    baseboardX(minX, minZ, maxZ, 1);
    baseboardX(maxX, minZ, maxZ, -1);
    baseboardZ(minZ, minX, maxX, 1);
    baseboardZ(maxZ, minX, door.from, -1);
    baseboardZ(maxZ, door.to, maxX, -1);

    // 门套与门扇（洞开向大厅，门扇为灰木色）
    const doorH = door.top - FLOOR;
    for (const x of [door.from, door.to]) mb(PALETTE.bronzeDark, .075, doorH + .06, .4, x, FLOOR + doorH / 2, maxZ + WALL_T / 2);
    mb(PALETTE.bronzeDark, door.to - door.from + .15, .08, .4, (door.from + door.to) / 2, door.top + .02, maxZ + WALL_T / 2);
    // 门扇（半开 62°，朝大厅一侧）
    const leafW = 1.72, ang = -1.08;
    wb('#b9a98c', leafW, doorH - .08, .055, door.from + Math.cos(ang) * leafW / 2 * .95, FLOOR + doorH / 2, maxZ + WALL_T / 2 + Math.abs(Math.sin(ang)) * leafW / 2, ang);
    mb('#7d7f7b', .3, .28, .03, door.from + Math.cos(ang) * leafW * .8, FLOOR + 1.1, maxZ + WALL_T / 2 + Math.abs(Math.sin(ang)) * leafW * .8, ang);

    // 左墙（西墙）三樘大窗，白框 + 明亮玻璃
    const winY0 = FLOOR + .92, winY1 = 3.42;
    const bays = [-140.2, -136.6, -133.0];
    for (const bz of bays) windowOnX(minX, 1, bz - 1.25, bz + 1.25, winY0, winY1, '#edf0ec', '#cfe4ea');
    // 后墙（南墙）右侧窗
    windowOnZ(maxZ, -1, -146.55, -143.8, winY0, winY1, '#edf0ec', '#cfe4ea');

    // 墨绿窗帘：左墙每樘窗两侧收拢，中间露出明亮窗景；后墙右角一束
    const curTop = CEIL - .11, curBottom = FLOOR + .045, curH = curTop - curBottom, curY = (curTop + curBottom) / 2;
    for (const bz of bays) {
      curtainTrack(minX + .16, bz, 2.6, false);
      curtain('p1-curtain-west', 1.16, curH, 9, minX + .2, curY, bz - .74, Math.PI / 2, false);
      curtain('p1-curtain-west', .96, curH, 8, minX + .2, curY, bz + .8, Math.PI / 2, true);
      // 窗帘绑带
      sb('#d9c18f', .06, .08, .34, minX + .22, curY - .25, bz - .74);
      sb('#d9c18f', .06, .08, .3, minX + .22, curY - .25, bz + .8);
    }
    curtainTrack(-144.5, maxZ - .16, 2.4, true);
    curtain('p1-curtain-rear', 1.55, curH, 11, -145.55, curY, maxZ - .2, Math.PI, false);

    // 前墙黑板（木框推拉绿板）
    const bx = -149.45, by = FLOOR + 1.78, bz = minZ + .055;
    board('p1-blackboard', drawChalkboard('护理学基础', '第二章  生命体征的评估与护理',
      ['一、体温的测量与观察', '二、脉搏与呼吸的评估', '三、血压测量操作要点'], '#9ec4b3', 31), 1200, 380, 4.7, 1.45, bx, by, bz, 0, { bg: PALETTE.board });
    boardFrame(bx, by, bz + .015, 0, 4.7, 1.45, '#6e4e2e', .075, .075);
    // 推拉板接缝与滑轨
    mb('#8d8f8b', 4.95, .055, .16, bx, by - 1.45 / 2 - .07, bz + .1);
    sb('#2c332f', .035, 1.38, .02, bx - .4, by, bz + .035);
    sb('#2c332f', .035, 1.38, .02, bx + .35, by, bz + .035);
    // 粉笔与板擦
    wb('#f4f2e8', .08, .025, .025, bx - .9, by - 1.45 / 2 - .03, bz + .12);
    wb('#f3c6a8', .08, .025, .025, bx - .72, by - 1.45 / 2 - .03, bz + .12);
    pb('#5d6670', .2, .055, .085, bx + .55, by - 1.45 / 2 - .02, bz + .12);

    // 前墙其余：左侧七步洗手法海报、右侧课程表与班牌，上方时钟与音箱
    board('p1-wash-poster', drawWashPoster, 512, 480, 1.05, .98, -155.05, FLOOR + 2.25, minZ + .045, 0, { bg: '#e8f3f6' });
    boardFrame(-155.05, FLOOR + 2.25, minZ + .04, 0, 1.05, .98, '#b7c8cc', .04, .035);
    board('p1-timetable', drawTimetable, 512, 460, 1.15, 1.03, -146.45, FLOOR + 2.28, minZ + .045, 0, { bg: '#f3eddc' });
    boardFrame(-146.45, FLOOR + 2.28, minZ + .04, 0, 1.15, 1.03, '#b7a173', .04, .035);
    board('p1-tag', drawRoomTag('P1 小教室', '小班授课 · 42 座'), 640, 180, 1.5, .42, -144.05, FLOOR + 2.3, minZ + .045, 0, { bg: '#e8e0cd' });
    clock(-147.7, FLOOR + 3.12, minZ + .05, 0, .42);
    for (const sx of [-152.4, -146.5]) pb('#33393c', .28, .2, .16, sx, FLOOR + 3.14, minZ + .1);
    // 左墙柱面小海报
    board('p1-health-poster', drawPoster('健康小贴士', ['勤洗手 · 常通风', '规律作息 · 适量运动', '身体不适及时报告'], '#2c8a7a', 'P1'), 512, 360, .72, .52, minX + .045, FLOOR + 2.25, -138.4, Math.PI / 2, { bg: '#f5f1e6' });

    // 课桌椅：6 排 × 7 列单人课桌
    const topY = FLOOR + .74;
    for (let row = 0; row < P1_GEOM.rows; row++) {
      const dz = P1_GEOM.firstRowDeskZ + row * P1_GEOM.rowPitch;
      for (let col = 0; col < P1_GEOM.cols; col++) {
        const x = cx + (col - (P1_GEOM.cols - 1) / 2) * P1_GEOM.colPitch;
        // 桌面与包边
        wb(PALETTE.woodP1, .76, .045, .44, x, topY - .0225, dz, 0, 0, 0);
        pb('#b3b6b2', .78, .022, .46, x, topY - .056, dz);
        // 桌下灰色书网篮
        mb('#8f979b', .54, .12, .3, x, FLOOR + .555, dz + .02);
        mb('#b5bbbd', .56, .022, .32, x, FLOOR + .62, dz + .02);
        // 白色钢架桌腿 + 底横撑
        for (const sx of [-1, 1]) {
          mb(PALETTE.whiteSteel, .035, .69, .035, x + sx * .32, FLOOR + .37, dz + .16);
          mb(PALETTE.whiteSteel, .035, .69, .035, x + sx * .32, FLOOR + .37, dz - .16);
          mb(PALETTE.whiteSteel, .035, .035, .46, x + sx * .32, FLOOR + .028, dz);
          mb('#3c4244', .05, .045, .07, x + sx * .32, FLOOR + .024, dz + .2);
          mb('#3c4244', .05, .045, .07, x + sx * .32, FLOOR + .024, dz - .2);
        }
        mb(PALETTE.whiteSteel, .62, .03, .03, x, FLOOR + .24, dz + .16);
        mb(PALETTE.whiteSteel, .62, .03, .03, x, FLOOR + .5, dz - .17);
        // 灰色塑料椅
        const sz = dz + P1_GEOM.chairOffset;
        pb(PALETTE.chairGrey, .45, .055, .42, x, FLOOR + .445, sz);
        pb('#9ea6aa', .46, .34, .055, x, FLOOR + .78, sz + .215, 0, .09, 0);
        pb('#7f888d', .34, .045, .1, x, FLOOR + .69, sz + .165, 0, -.16, 0);
        for (const sx of [-1, 1]) {
          mb(PALETTE.whiteSteel, .034, .43, .034, x + sx * .2, FLOOR + .215, sz - .12);
          mb(PALETTE.whiteSteel, .034, .37, .034, x + sx * .2, FLOOR + .185, sz + .16, 0, -.18, 0);
          mb(PALETTE.whiteSteel, .034, .034, .46, x + sx * .2, FLOOR + .025, sz + .02);
        }
        mb(PALETTE.whiteSteel, .43, .03, .03, x, FLOOR + .2, sz - .12);
      }
    }

    // 讲台：浅木讲桌（左前）与教师桌（右前）
    const pz = -140.85;
    // 主讲台：浅木台面 + 米白柜体 + 橙木前饰面
    wb('#e2cf9e', 1.02, .055, .7, -152.05, FLOOR + 1.04, pz);
    pb('#e9e2d2', .86, .98, .54, -152.05, FLOOR + .52, pz - .02);
    wb('#d39a4d', .62, .62, .035, -152.05, FLOOR + .62, pz + .28);
    pb('#3e4749', .5, .34, .05, -152.05, FLOOR + .62, pz - .23);
    // 显示器与麦克风
    pb('#252b2e', .44, .27, .035, -152.25, FLOOR + 1.27, pz - .1, 0, -.08, 0);
    mb('#2e3437', .06, .16, .06, -152.25, FLOOR + 1.12, pz - .1);
    mb('#8e9497', .016, .34, .016, -151.72, FLOOR + 1.2, pz - .02, 0, 0, .25);
    mc('#2f3538', .022, .08, -151.63, FLOOR + 1.39, pz - .02, 0, 0);
    wb('#f4eedb', .26, .025, .32, -151.82, FLOOR + 1.08, pz + .08);
    // 教师桌（浅灰）与椅子
    const tz = -140.95;
    wb('#d7d8d3', 1.35, .045, .55, -147.1, FLOOR + .74, tz);
    mb('#b3b7b7', 1.2, .06, .05, -147.1, FLOOR + .68, tz - .22);
    for (const sx of [-1, 1]) mb('#bfc4c3', .05, .72, .05, -147.1 + sx * .58, FLOOR + .36, tz - .2);
    for (const sx of [-1, 1]) mb('#bfc4c3', .05, .72, .05, -147.1 + sx * .58, FLOOR + .36, tz + .2);
    pb('#2d3437', .42, .26, .035, -147.35, FLOOR + .94, tz + .02, 0, -.08, 0);
    mb('#2f3639', .05, .14, .05, -147.35, FLOOR + .82, tz);
    pb('#5e676c', .45, .06, .42, -146.55, FLOOR + .46, tz + .62);
    pb('#727b80', .44, .36, .055, -146.55, FLOOR + .78, tz + .82, 0, .08, 0);
    mb('#c7c9c5', .035, .44, .035, -146.55, FLOOR + .22, tz + .62);

    // 吊顶：三列悬吊长条灯 + 两台嵌入式空调 + 线槽
    const rowsZ = [-140.6, -137.8, -135.0, -132.2];
    for (const lx of [-154.2, -145.4]) for (const lz of rowsZ) suspendedLight(lx, lz, false, 1.28, .52);
    for (const lz of [-136.35, -133.4, -131.7]) suspendedLight(cx, lz, false, 1.22, .46);
    // 居中的两条较长灯带（与照片里纵横交错的灯管呼应）
    suspendedLight(cx - 2.2, -138.9, true, 2.1, .62);
    suspendedLight(cx + 2.4, -134.2, true, 1.9, .58);
    cassetteAC(cx, -135.15);
    cassetteAC(cx, -131.95);
    cableTray(cx, -136.2, .1, 7.2);
    cableTray(cx - 2.6, -134.0, 4.6, .08);

    // 后墙入口上方班牌（大厅侧亦可看到）
    board('p1-entry-tag', drawRoomTag('P1 小教室', '6 排 × 7 列 · 42 座'), 640, 180, 1.35, .38, -149.9, FLOOR + 2.96, maxZ + WALL_T + .025, Math.PI, { bg: '#e8e0cd' });
    // 门内地垫
    board('p1-door-mat', drawMat, 512, 256, 1.35, .7, -149.9, FLOOR + .02, maxZ - .55, 0, { rx: -Math.PI / 2 });
  }

  // =========================================================================
  // P3 中阶梯教室
  // =========================================================================
  function buildP3() {
    const { minX, maxX, minZ, maxZ } = P3_RECT;
    const cx = P3_GEOM.centerX;
    const cz = (minZ + maxZ) / 2;
    const w = maxX - minX, d = maxZ - minZ;
    addFloorRect('p3-floor', P3_RECT, FLOOR + .012);
    sb(PALETTE.ceiling, w + .7, .14, d + .7, cx, CEIL + .07, cz);

    const door = { from: -139.9, to: -138.1, top: FLOOR + 2.66 };
    wall('x', minX - WALL_T / 2, minZ - WALL_T / 2, maxZ + WALL_T / 2);
    wall('x', maxX + WALL_T / 2, minZ - WALL_T / 2, maxZ + WALL_T / 2);
    wall('z', minZ - WALL_T / 2, minX - WALL_T, maxX + WALL_T);
    wall('z', maxZ + WALL_T / 2, minX - WALL_T, -135.48, [door]);
    baseboardX(minX, minZ, maxZ, 1);
    baseboardX(maxX, minZ, maxZ, -1);
    baseboardZ(minZ, minX, maxX, 1);

    // 门套
    const doorH = door.top - FLOOR;
    for (const x of [door.from, door.to]) mb(PALETTE.bronzeDark, .08, doorH + .06, .42, x, FLOOR + doorH / 2, maxZ + .16);
    mb(PALETTE.bronzeDark, door.to - door.from + .16, .085, .42, (door.from + door.to) / 2, door.top + .02, maxZ + .16);
    // P3 教室自动感应门：与图书馆 / 体育馆正门同款配置。原先是铰接的半开木门，
    // 玩家沿五级楼梯上到门洞仍像被门板挡住；改成走近自动滑开、离开自动关上（常开可用）。
    {
      const doorZ = maxZ + .16, leafW = (door.to - door.from) / 2, leafH = doorH - .06, travel = leafW + .02;
      const frameMat = new THREE.MeshStandardMaterial({ color: '#2b343c', metalness: .7, roughness: .32 });
      const glassMat = new THREE.MeshPhysicalMaterial({ color: '#bfe0e8', roughness: .08, metalness: .05, transparent: true, opacity: .34, depthWrite: false, side: THREE.DoubleSide });
      const bandMat = new THREE.MeshBasicMaterial({ color: '#f0c14a', toneMapped: false });
      const sensorMat = new THREE.MeshStandardMaterial({ color: '#15191d', metalness: .4, roughness: .5 });
      const ledMat = new THREE.MeshBasicMaterial({ color: '#5ff09a', toneMapped: false });
      for (const m of [frameMat, glassMat, bandMat, sensorMat, ledMat]) materials.add(m);
      const leafPart = (leaf: THREE.Group, name: string, w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
        const geo = new THREE.BoxGeometry(w, h, d); geometries.push(geo);
        const mesh = new THREE.Mesh(geo, mat); mesh.name = name; mesh.position.set(x, y, z); mesh.raycast = () => {};
        leaf.add(mesh);
      };
      /** side = -1 西门扇（x 负半侧）、+1 东门扇；关门时两扇在中缝相接。 */
      const makeLeaf = (side: -1 | 1) => {
        const leaf = new THREE.Group();
        leaf.name = side < 0 ? 'p3-auto-door-leaf-left' : 'p3-auto-door-leaf-right';
        leafPart(leaf, `${leaf.name}-glass`, leafW - .12, leafH - .14, .025, 0, 0, 0, glassMat);
        leafPart(leaf, `${leaf.name}-top`, leafW, .07, .05, 0, leafH / 2 - .035, 0, frameMat);
        leafPart(leaf, `${leaf.name}-bottom`, leafW, .09, .05, 0, -leafH / 2 + .045, 0, frameMat);
        leafPart(leaf, `${leaf.name}-stile-a`, .07, leafH, .05, -leafW / 2 + .035, 0, 0, frameMat);
        leafPart(leaf, `${leaf.name}-stile-b`, .07, leafH, .05, leafW / 2 - .035, 0, 0, frameMat);
        leafPart(leaf, `${leaf.name}-band`, leafW - .12, .085, .012, 0, 1.1 - leafH / 2, 0, bandMat);
        leaf.position.set(side < 0 ? door.from + leafW / 2 : door.to - leafW / 2, FLOOR + .03 + leafH / 2, doorZ);
        group.add(leaf);
        return leaf;
      };
      const left = makeLeaf(-1), right = makeLeaf(1);
      const closed = { left: left.position.x, right: right.position.x };
      // 门楣红外感应器 + 指示灯（走廊一侧）
      const sensor = new THREE.Mesh(new THREE.BoxGeometry(.34, .1, .12), sensorMat);
      geometries.push(sensor.geometry);
      sensor.name = 'p3-auto-door-sensor'; sensor.position.set(P3_DOOR_CENTER.x, door.top + .12, doorZ + .22); sensor.raycast = () => {};
      const led = new THREE.Mesh(new THREE.BoxGeometry(.1, .035, .02), ledMat);
      geometries.push(led.geometry);
      led.name = 'p3-auto-door-sensor-led'; led.position.set(0, 0, -.062); led.raycast = () => {};
      sensor.add(led); group.add(sensor);
      // 门楣「自动门」标牌（走廊与教室内双面）
      for (const [name, z, yaw] of [['p3-auto-door-sign', doorZ + .26, 0], ['p3-auto-door-sign-in', doorZ - .24, Math.PI]] as const) {
        const sign = board(name, (ctx, cw, ch) => drawAutoDoorSign(ctx, cw, ch, 'gym'), 720, 150, 1.8, .38,
          P3_DOOR_CENTER.x, door.top + .36, z, yaw, { bg: '#1b2127' });
        sign.userData.text = '自动门 · 感应开启';
        sign.userData.signboard = true;
      }
      const setOpen = (value: number) => {
        autoDoorOpen = Math.max(0, Math.min(1, value));
        const eased = autoDoorOpen * autoDoorOpen * (3 - 2 * autoDoorOpen);
        left.position.x = closed.left - travel * eased;
        right.position.x = closed.right + travel * eased;
      };
      setOpen(0);
      entranceDoorUpdate = (dt: number, px?: number | null, pz?: number | null) => {
        const near = typeof px === 'number' && typeof pz === 'number' && Number.isFinite(px) && Number.isFinite(pz)
          && Math.hypot(px - P3_DOOR_CENTER.x, pz - P3_DOOR_CENTER.z) < TEACHING_AUTO_DOOR_RADIUS;
        const d = Number.isFinite(dt) ? Math.max(0, Math.min(dt, .12)) : 0;
        const target = near ? 1 : 0;
        const speed = near ? 1 / .42 : 1 / .62;
        setOpen(target > autoDoorOpen ? Math.min(target, autoDoorOpen + d * speed) : Math.max(target, autoDoorOpen - d * speed));
      };
    }

    // 两侧高窗（大部分被墨绿窗帘遮挡，仅留缝隙透光）
    const winY0 = FLOOR + .55, winY1 = 4.2;
    for (const wz of [-155.6, -150.2, -145.4]) {
      windowOnX(minX, 1, wz - 2.2, wz + 2.2, winY0, winY1, '#dfe5e1', '#cfe3e8');
      windowOnX(maxX, -1, wz - 2.2, wz + 2.2, winY0, winY1, '#dfe5e1', '#cfe3e8');
    }
    // 墨绿窗帘：整墙分三跨垂挂，每跨两幅；右后留一条窗缝
    const curTop = CEIL - .12, curBottom = FLOOR + .05, curH = curTop - curBottom, curY = (curTop + curBottom) / 2;
    const bays: [number, number][] = [[-157.55, -153.45], [-152.85, -146.55], [-145.95, -143.05]];
    for (const [z0, z1] of bays) {
      const mid = (z0 + z1) / 2, half = (z1 - z0) / 2;
      curtainTrack(minX + .26, mid, z1 - z0 + .1, false);
      curtainTrack(maxX - .26, mid, z1 - z0 + .1, false);
      curtain('p3-curtain-west', half - .03, curH, Math.round((half - .03) / .17), minX + .32, curY, z0 + half / 2, Math.PI / 2, false);
      curtain('p3-curtain-west', half - .03, curH, Math.round((half - .03) / .17), minX + .32, curY, mid + half / 2, Math.PI / 2, true);
      curtain('p3-curtain-east', half - .03, curH, Math.round((half - .03) / .17), maxX - .32, curY, z0 + half / 2, -Math.PI / 2, true);
      curtain('p3-curtain-east', half - .05, curH, Math.round((half - .05) / .17), maxX - .32, curY, mid + half / 2 - .03, -Math.PI / 2, false);
      // 窗帘绑带
      for (const s of [-1, 1]) {
        sb('#d5bb86', .07, .09, .42, minX + .34, curY - .3, mid + s * half / 2);
        sb('#d5bb86', .07, .09, .42, maxX - .34, curY - .3, mid + s * half / 2);
      }
    }
    // 右后窗的明亮缝隙（在窗帘与后墙之间）
    windowOnX(maxX, -1, -147.4, -145.6, FLOOR + 1.0, FLOOR + 3.1, '#e9ece8', '#d3e7ec');
    // 白色壁柱（打破窗帘的节奏，与照片右侧大柱呼应）
    for (const side of [-1, 1]) {
      for (const pz of [-153.0, -146.15]) {
        const px = side < 0 ? minX + .06 : maxX - .06;
        sb(PALETTE.wall, .3, CEIL - FLOOR, .52, px, (FLOOR + CEIL) / 2, pz);
      }
    }
    sb(PALETTE.wall, .42, CEIL - FLOOR, .7, maxX - .12, (FLOOR + CEIL) / 2, -143.35);
    sb(PALETTE.wallShade, .5, .3, .8, maxX - .12, FLOOR + .15, -143.35);

    // 阶梯平台（i=1..4 条带 + 第 5 级后区平台）
    const rows = P3_GEOM.rows, rise = P3_GEOM.rise, step = P3_GEOM.step;
    for (let i = 1; i < rows; i++) {
      const s0 = p3TierStart(i), s1 = p3TierStart(i + 1);
      const yTop = FLOOR + i * rise;
      const sEnd = i === rows - 1 ? maxZ + .4 : s1;
      addFloorShape(`p3-tier-${i}`, [[minX - .12, s0], [maxX + .12, s0], [maxX + .12, sEnd], [minX - .12, sEnd]], yTop + .007);
      // 踢面
      sb(PALETTE.riser, w + .24, rise + .012, .085, cx, yTop - rise / 2 + .004, s0 - .02);
      sb('#8b8882', w, .022, .03, cx, yTop - .006, s0 + .016);
    }
    // 前区讲台
    const stage = P3_GEOM;
    sb('#cfcdc8', stage.stageMaxX - stage.stageMinX, stage.stageHeight, stage.stageMaxZ - stage.stageMinZ,
      (stage.stageMinX + stage.stageMaxX) / 2, FLOOR + stage.stageHeight / 2, (stage.stageMinZ + stage.stageMaxZ) / 2);
    addFloorRect('p3-stage-top', { minX: stage.stageMinX, maxX: stage.stageMaxX, minZ: stage.stageMinZ, maxZ: stage.stageMaxZ }, FLOOR + stage.stageHeight + .008);
    sb('#a9a6a0', stage.stageMaxX - stage.stageMinX, .035, .05, (stage.stageMinX + stage.stageMaxX) / 2, FLOOR + stage.stageHeight - .01, stage.stageMaxZ - .025);

    // 长条桌：6 排 × 2 块 × 14 座
    for (let i = 0; i < rows; i++) {
      const tierY = FLOOR + i * rise;
      const zFront = p3TierStart(i) + P3_GEOM.deskLead;
      for (const startX of [P3_GEOM.blockLStart, P3_GEOM.blockRStart]) {
        const bw = P3_GEOM.blockSeats * P3_GEOM.seatPitch;
        const mid = startX + bw / 2;
        // 桌面、前挡板、前沿灰钢管
        wb(PALETTE.woodLight, bw + .08, .05, .48, mid, tierY + .765, zFront + .24);
        wb('#c99f5b', bw + .03, .22, .035, mid, tierY + .63, zFront + .025);
        mb(PALETTE.steel, bw + .09, .055, .055, mid, tierY + .805, zFront + .018);
        // 金属桌腿与横梁
        const frames = [0, 3.5, 7, 10.5, P3_GEOM.blockSeats];
        for (const f of frames) {
          const fx = Math.min(startX + bw - .06, Math.max(startX + .06, startX + f * P3_GEOM.seatPitch));
          mb(PALETTE.steel, .055, .74, .055, fx, tierY + .37, zFront + .22);
          mb(PALETTE.steel, .055, .72, .055, fx, tierY + .36, zFront + .89);
          mb(PALETTE.steel, .05, .055, .68, fx, tierY + .69, zFront + .56);
          mb('#6a7276', .07, .03, .09, fx, tierY + .015, zFront + .22);
        }
        // 木质靠背与坐垫
        for (let j = 0; j < P3_GEOM.blockSeats; j++) {
          const sx = startX + (j + .5) * P3_GEOM.seatPitch;
          wb(PALETTE.woodSeat, .675, .35, .048, sx, tierY + .845, zFront + 1.015, 0, .085, 0);
          wb('#aa6f3a', .655, .06, .42, sx, tierY + .455, zFront + .81);
          // 靠背连接件
          mb('#7e878c', .04, .28, .04, sx - .3, tierY + .58, zFront + 1.0);
        }
      }
    }
    // 后区不锈钢护栏（顶部圆弧扶手 + 上下横杆 + 竖栏）
    {
      const railBase = FLOOR + (rows - 1) * rise; // 1.12
      const zR = P3_GEOM.railZ, x0 = P3_GEOM.railMinX, x1 = P3_GEOM.railMaxX;
      const topY = railBase + 1.06;
      mc('#cfd3d5', .04, x1 - x0 + .24, (x0 + x1) / 2, topY, zR, 0, Math.PI / 2);
      mc('#c8ccce', .028, x1 - x0, (x0 + x1) / 2, railBase + .52, zR, 0, Math.PI / 2);
      mc('#c8ccce', .028, x1 - x0, (x0 + x1) / 2, railBase + .1, zR, 0, Math.PI / 2);
      // 端柱与中间立柱
      const posts = 7;
      for (let k = 0; k <= posts; k++) {
        const px = x0 + (x1 - x0) * k / posts;
        mc('#c9cdd0', .034, 1.05, px, railBase + .525, zR);
        mc('#b9bdbf', .075, .025, px, railBase + .014, zR);
      }
      // 顶部弯头（端部稍向下的圆角以两段短斜杆示意）
      for (const ex of [x0, x1]) {
        mc('#cfd3d5', .04, .24, ex + (ex === x0 ? -.08 : .08), topY - .055, zR, 0, Math.PI / 2 + (ex === x0 ? -.75 : .75));
      }
      // 竖栏
      const spacing = .17;
      for (let x = x0 + spacing; x < x1 - .05; x += spacing) {
        mc('#c5c9cc', .016, .94, x, railBase + .56, zR);
      }
    }

    // 前墙：投影幕（左） + 绿板（右） + 时钟 + 讲台
    const fz = minZ + .06;
    const scrX = -151.35, scrY = FLOOR + 2.5;
    board('p3-screen', drawScreenSlide('新学期 · 新起点', '—— 开学第一课 ——', '广东潮州卫生健康职业学院'), 1024, 576, 3.65, 2.05, scrX, scrY, fz, 0, { bg: '#eef4f6' });
    boardFrame(scrX, scrY, fz - .005, 0, 3.65, 2.05, '#242b2d', .055, .06);
    sb('#2a3032', 3.86, .1, .13, scrX, scrY + 2.05 / 2 + .085, fz + .02);
    sb('#2a3032', .04, .22, .03, scrX, scrY + 2.05 / 2 + .22, fz + .02);
    // 绿色黑板
    const gbX = -145.5, gbY = FLOOR + 2.02;
    board('p3-board', drawChalkboard('人体解剖学', '第一章  运动系统',
      ['一、骨的形态与构造', '二、关节的基本结构', '三、骨骼肌的配布'], '#9ec4b3', 43), 900, 420, 2.9, 1.42, gbX, gbY, fz, 0, { bg: PALETTE.board });
    boardFrame(gbX, gbY, fz - .005, 0, 2.9, 1.42, '#8a9294', .055, .06);
    mb('#8f979a', 3.05, .05, .12, gbX, gbY - .71 - .055, fz + .06);
    wb('#f5f1df', .09, .025, .025, gbX - .7, gbY - .71 - .025, fz + .08);
    clock(-142.35, FLOOR + 2.62, fz + .02, 0, .46);
    board('p3-poster', drawPoster('教学楼文明公约', ['轻声慢步 · 保持安静', '课间通风 · 爱护公物', '离开教室 · 随手关灯'], '#1f756c', 'P3'), 512, 360, .62, .46, -142.35, FLOOR + 1.95, fz + .01, 0, { bg: '#f2efe4' });
    for (const sx of [-153.85, -143.15]) pb('#33393c', .26, .2, .15, sx, FLOOR + 3.25, fz + .08);
    // 讲台：橙木前板 + 灰白柜体
    const podX = -148.55, podZ = -155.75, podBase = FLOOR + P3_GEOM.stageHeight;
    pb('#545b5e', .78, .9, .56, podX, podBase + .45, podZ);
    wb('#cf8b3d', .62, .58, .045, podX, podBase + .56, podZ + .3);
    wb('#eadbbd', .86, .05, .64, podX, podBase + .95, podZ);
    pb('#2b3134', .42, .25, .035, podX - .12, podBase + 1.16, podZ - .08, 0, -.08, 0);
    mb('#2e3437', .05, .16, .05, podX - .12, podBase + 1.0, podZ - .08);
    mb('#8e9598', .016, .36, .016, podX + .22, podBase + 1.14, podZ, 0, 0, -.25);
    mc('#2c3235', .022, .075, podX + .31, podBase + 1.32, podZ, 0, 0);
    // 教师桌（左前角）与椅子
    wb('#d8d8d2', 1.5, .05, .56, -155.7, FLOOR + .74 + P3_GEOM.stageHeight, -156.3);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) mb('#b9bebd', .05, .74, .05, -155.7 + sx * .66, FLOOR + .37 + P3_GEOM.stageHeight, -156.3 + sz * .2);
    board('p3-teacher-tag', drawRoomTag('P3 中阶梯教室', '6 排 × 28 座 · 168 座'), 640, 180, 1.4, .39, -142.9, FLOOR + 3.25, fz + .01, 0, { bg: '#e6ddc8' });
    exitSign(-138.95, door.top + .27, maxZ - .02, Math.PI, 1.05, .3);

    // 吊顶：5 列 × 4 排悬吊长条灯 + 2 台居中嵌入式空调 + 黑色线槽
    for (const lz of [-155.5, -151.2, -147.4, -143.65]) {
      for (const lx of [-157.4, -152.75, -148.4, -144.05, -139.4]) {
        suspendedLight(lx, lz, true, 1.62, lz === -143.65 ? .34 : .5);
      }
    }
    cassetteAC(cx, -153.35, CEIL - .02);
    cassetteAC(cx, -149.35, CEIL - .02);
    cassetteAC(cx, -145.55, CEIL - .02);
    cableTray(cx, -149.5, .11, 11.6);
    cableTray(cx - 4.5, -152.6, 7.2, .07);
    // 后区平台上方额外一组短灯，供到达时取景
    for (const lx of [-153.0, -148.4, -143.8]) suspendedLight(lx, -143.6, true, 1.5, .3);
  }

  // =========================================================================
  // P4 大阶梯教室
  // =========================================================================
  function buildP4() {
    const { minX, maxX, minZ, maxZ } = P4_RECT;
    const cx = P4_GEOM.centerX;
    const cz = (minZ + maxZ) / 2;
    const w = maxX - minX, d = maxZ - minZ;
    addFloorRect('p4-floor', P4_RECT, FLOOR + .012);
    sb(PALETTE.ceiling, w + .7, .14, d + .7, cx, CEIL + .07, cz);

    const door = { from: -115.65, to: -113.75, top: FLOOR + P4_GEOM.rows * P4_GEOM.rise - P4_GEOM.rise + 2.6 };
    wall('x', minX - WALL_T / 2, minZ - WALL_T / 2, maxZ + WALL_T / 2, [{ from: door.from, to: door.to, bottom: P4_TOP_FLOOR, top: door.top }]);
    wall('x', maxX + WALL_T / 2, minZ - WALL_T / 2, maxZ + WALL_T / 2);
    wall('z', minZ - WALL_T / 2, minX - WALL_T, maxX + WALL_T);
    wall('z', maxZ + WALL_T / 2, minX - WALL_T, maxX + WALL_T);
    baseboardX(minX, minZ, door.from, 1);
    baseboardX(minX, door.to, maxZ, 1);
    baseboardX(maxX, minZ, maxZ, -1);
    baseboardZ(minZ, minX, maxX, 1);
    baseboardZ(maxZ, minX, maxX, -1);
    // 门洞门套（取自顶层平台标高）
    const doorBase = P4_TOP_FLOOR, doorH = door.top - doorBase;
    for (const z of [door.from, door.to]) mb(PALETTE.bronzeDark, .42, doorH + .06, .085, minX - .12, doorBase + doorH / 2, z);
    mb(PALETTE.bronzeDark, .42, .09, door.to - door.from + .17, minX - .12, door.top + .02, (door.from + door.to) / 2);

    // 两侧壁柱（白色，按 4.2m 节奏）
    for (let z = minZ + 4.0; z < maxZ - 2; z += 4.4) {
      for (const side of [-1, 1]) {
        const px = side < 0 ? minX + .12 : maxX - .12;
        sb(PALETTE.wall, .28, CEIL - FLOOR, .54, px, (FLOOR + CEIL) / 2, z);
      }
    }
    // 右墙前段灰色疏散门（常闭）、消防箱、海报
    const sideDoorZ = -134.6;
    sb('#8a9195', .06, 2.25, 1.06, maxX - .055, FLOOR + 1.14, sideDoorZ);
    sb('#6f767a', .075, 2.36, .08, maxX - .06, FLOOR + 1.19, sideDoorZ - .57);
    sb('#6f767a', .075, 2.36, .08, maxX - .06, FLOOR + 1.19, sideDoorZ + .57);
    sb('#6f767a', .075, .08, 1.22, maxX - .06, FLOOR + 2.4, sideDoorZ);
    mb('#c7cbcd', .07, .16, .14, maxX - .11, FLOOR + 1.08, sideDoorZ - .38);
    exitSign(maxX - .07, FLOOR + 2.72, sideDoorZ, -Math.PI / 2, 1.0, .28);
    // 灭火器箱（红）
    pb('#bd3d2f', .16, .62, .46, maxX - .12, FLOOR + .62, sideDoorZ - 1.7);
    pb('#f3ede0', .02, .22, .3, maxX - .205, FLOOR + .7, sideDoorZ - 1.7);
    board('p4-side-poster', drawPoster('健康校园', ['勤洗手 · 常通风', '注意用眼卫生', '坚持体育锻炼'], '#b7662f', 'P4'), 512, 360, .92, .66, maxX - .05, FLOOR + 2.25, sideDoorZ - 2.9, -Math.PI / 2, { bg: '#f4efe4' });

    // 阶梯平台：12 级弧形（第 i 级从 s_i 到 s_{i+1}，第 12 级为后区平台）
    const rows = P4_GEOM.rows, rise = P4_GEOM.rise, step = P4_GEOM.step;
    const xL = minX + .5, xR = maxX - .5, segs = 46;
    const sagTier = (x: number) => p4Sag(x);
    for (let i = 1; i < rows; i++) {
      const yTop = FLOOR + i * rise;
      const s0 = P4_GEOM.tierStart0 + i * step;
      const s1 = P4_GEOM.tierStart0 + (i + 1) * step;
      const front: [number, number][] = [];
      const back: [number, number][] = [];
      for (let k = 0; k <= segs; k++) {
        const x = xL + (xR - xL) * k / segs;
        front.push([x, s0 + sagTier(x)]);
        if (i === rows - 1) back.push([x, maxZ + .35]);
        else back.push([x, s1 + sagTier(x)]);
      }
      addFloorShape(`p4-tier-${i}`, [...front, ...back.reverse()], yTop + .008);
      // 弧形踢面
      for (let k = 0; k < segs; k++) {
        const xa = xL + (xR - xL) * k / segs, xb = xL + (xR - xL) * (k + 1) / segs;
        const za = s0 + sagTier(xa), zb = s0 + sagTier(xb);
        const dx = xb - xa, dz = zb - za, len = Math.hypot(dx, dz), midX = (xa + xb) / 2, midZ = (za + zb) / 2;
        sb(PALETTE.riser, len + .025, rise + .012, .085, midX, yTop - rise / 2 + .004, midZ - .025, -Math.atan2(dz, dx));
        sb('#8f8c86', len + .02, .02, .03, midX, yTop - .005, midZ + .017, -Math.atan2(dz, dx));
      }
    }

    // 扇形弧排课桌椅：13 排 × 28 座
    const pitch = P4_GEOM.seatPitch, half = P4_GEOM.halfSpan;
    const left = cx - half;
    for (let i = 0; i < rows; i++) {
      const tierY = FLOOR + i * rise;
      const sRow = P4_GEOM.tierStart0 + i * step + P4_GEOM.deskLead;
      // 两端金属端架
      for (const endX of [left - .06, cx + half + .06]) {
        const zB = sRow + p4Sag(endX);
        const slope = 2 * P4_GEOM.sag * ((endX - cx) / half) / half;
        const ry = -Math.atan(slope);
        mb('#8b9398', .075, .82, .62, endX, tierY + .4, zB + .52, ry);
      }
      for (let j = 0; j < P4_GEOM.seatsPerRow; j++) {
        const x = left + (j + .5) * pitch;
        const xr = (x - cx) / half;
        const sag = p4Sag(x);
        const zB = sRow + sag;
        const ry = -Math.atan(2 * P4_GEOM.sag * xr / half);
        // 桌面、前沿灰钢管、前挡板
        wb(PALETTE.woodLight, pitch + .022, .05, .47, x, tierY + .77, zB + .24, ry);
        mb(PALETTE.steel, pitch + .02, .058, .058, x, tierY + .806, zB + .018, ry);
        wb('#c9a05d', pitch + .012, .21, .035, x, tierY + .63, zB + .03, ry);
        // 靠背、坐垫、座下支架
        wb(PALETTE.woodSeat, .63, .37, .055, x, tierY + .845, zB + .96, ry, .085, 0);
        wb('#ab6f39', .64, .06, .41, x, tierY + .45, zB + .77, ry);
        mb('#7c858a', .055, .42, .055, x, tierY + .23, zB + .72, ry);
        // 靠背连接钢管
        mb('#7f888d', .04, .3, .04, x - .29, tierY + .6, zB + .95, ry);
        // 每三座一组落地桌腿
        if (j % 3 === 0) {
          mb('#8b9398', .055, .75, .055, x - .31, tierY + .375, zB + .22, ry);
          mb('#8b9398', .055, .7, .055, x - .31, tierY + .35, zB + .86, ry);
          mb('#6c7579', .08, .03, .1, x - .31, tierY + .015, zB + .22, ry);
        }
      }
    }

    // 前区讲台（抬高 0.22m）
    const st = P4_GEOM;
    sb('#cccac5', st.stageMaxX - st.stageMinX, st.stageHeight, st.stageMaxZ - st.stageMinZ,
      (st.stageMinX + st.stageMaxX) / 2, FLOOR + st.stageHeight / 2, (st.stageMinZ + st.stageMaxZ) / 2);
    addFloorRect('p4-stage-top', { minX: st.stageMinX, maxX: st.stageMaxX, minZ: st.stageMinZ, maxZ: st.stageMaxZ }, FLOOR + st.stageHeight + .008);
    sb('#a7a49e', st.stageMaxX - st.stageMinX, .04, .06, (st.stageMinX + st.stageMaxX) / 2, FLOOR + st.stageHeight - .01, st.stageMaxZ - .03);
    // 讲台前墙裙（灰蓝色）
    sb('#cfd5d5', w, .95, .035, cx, FLOOR + .475, minZ + .03);

    // 前墙：左投影幕 + 中央绿板 + 右投影幕
    const fz = minZ + .06;
    const lScr = { x: -68.1, y: FLOOR + 2.72, w: 4.45, h: 2.42 };
    board('p4-screen-left', drawScreenSlide('开学第一课', '新学期 · 新起点 · 一起向未来', '广东潮州卫生健康职业学院'), 1024, 576, lScr.w, lScr.h, lScr.x, lScr.y, fz, 0, { bg: '#edf4f6' });
    boardFrame(lScr.x, lScr.y, fz - .005, 0, lScr.w, lScr.h, '#2a3032', .06, .06);
    sb('#262c2e', lScr.w + .24, .11, .14, lScr.x, lScr.y + lScr.h / 2 + .09, fz + .02);
    clock(lScr.x + lScr.w / 2 + 1.0, lScr.y + lScr.h / 2 + .82, fz + .03, 0, .46);

    const bX = -63.05, bY = FLOOR + 2.02;
    board('p4-board', drawChalkboard('基础护理学', '无菌技术操作原则',
      ['一、无菌物品的存放与取用', '二、无菌操作前的准备', '三、操作中的无菌观念'], '#a8cbb9', 57), 1000, 420, 3.15, 1.4, bX, bY, fz, 0, { bg: PALETTE.board });
    boardFrame(bX, bY, fz - .005, 0, 3.15, 1.4, '#7d8486', .055, .06);
    mb('#8f979a', 3.3, .05, .12, bX, bY - .7 - .055, fz + .07);
    wb('#f5f1df', .09, .025, .025, bX - .7, bY - .7 - .025, fz + .09);
    pb('#5d6670', .2, .055, .085, bX + .5, bY - .7 - .02, fz + .09);

    const rScr = { x: -58.75, y: FLOOR + 2.52, w: 2.9, h: 1.92 };
    board('p4-screen-right', drawScreenSlide('健康所系 · 生命相托', '护理与健康专题', '广东潮州卫生健康职业学院'), 1024, 576, rScr.w, rScr.h, rScr.x, rScr.y, fz, 0, { bg: '#edf4f6' });
    boardFrame(rScr.x, rScr.y, fz - .005, 0, rScr.w, rScr.h, '#2a3032', .055, .06);
    sb('#262c2e', rScr.w + .2, .1, .13, rScr.x, rScr.y + rScr.h / 2 + .08, fz + .02);

    for (const sx of [-71.2, -61.4, -52.0]) pb('#32383b', .3, .22, .17, sx, FLOOR + 3.42, fz + .1);

    // 讲台区家具：灰橙拼色讲台、教师椅、多媒体桌、黑色设备柜
    const sbBase = FLOOR + st.stageHeight;
    const podX = -61.35, podZ = -137.25;
    pb('#6e7577', .82, .92, .58, podX, sbBase + .47, podZ);
    wb('#d08a39', .7, .56, .05, podX, sbBase + .58, podZ + .3);
    wb('#eadcc0', .94, .05, .68, podX, sbBase + .97, podZ);
    pb('#272e31', .46, .27, .035, podX - .1, sbBase + 1.2, podZ - .06, 0, -.08, 0);
    mb('#2c3336', .055, .17, .055, podX - .1, sbBase + 1.03, podZ - .06);
    mb('#8d9497', .016, .38, .016, podX + .24, sbBase + 1.16, podZ, 0, 0, -.24);
    mc('#2b3134', .023, .08, podX + .33, sbBase + 1.35, podZ);
    // 教师椅（左）
    const tChairX = -65.1, tChairZ = -137.65;
    pb('#aeb5b8', .48, .07, .46, tChairX, sbBase + .48, tChairZ);
    pb('#9ca4a8', .45, .42, .06, tChairX, sbBase + .84, tChairZ - .22, 0, -.1, 0);
    mb('#9aa1a4', .06, .42, .06, tChairX, sbBase + .21, tChairZ);
    mb('#b5bbbd', .5, .05, .5, tChairX, sbBase + .03, tChairZ);
    // 多媒体桌（灰）+ 主机
    wb('#c9ccc9', 1.35, .05, .58, -66.7, sbBase + .76, -138.25);
    pb('#d7d9d5', 1.15, .68, .48, -66.7, sbBase + .39, -138.25);
    pb('#2b3134', .42, .26, .035, -66.95, sbBase + .96, -138.28, 0, -.08, 0);
    // 黑椅（右）与黑色设备柜
    pb('#30373a', .45, .06, .42, -58.7, sbBase + .46, -137.7);
    pb('#3b4346', .43, .36, .055, -58.7, sbBase + .79, -137.48, 0, .08, 0);
    for (const sx of [-1, 1]) mb('#2e3538', .035, .45, .035, -58.7 + sx * .2, sbBase + .225, -137.65);
    sb('#1f2426', .62, 1.1, .68, -55.65, sbBase + .55, -138.9);
    sb('#2d3437', .65, .06, .71, -55.65, sbBase + 1.12, -138.9);
    // 讲台上的花盆点缀
    mc('#b9b3a3', .11, .24, -54.75, sbBase + .12, -137.2);
    mc('#4d7d55', .22, .36, -54.75, sbBase + .42, -137.2);

    // 后墙：校训木刻与疏散牌
    board('p4-rear-motto', (ctx, cw, ch) => {
      ctx.fillStyle = PALETTE.wall; ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = '#c9aa6a'; ctx.lineWidth = 5; ctx.strokeRect(16, 16, cw - 32, ch - 32);
      ctx.fillStyle = '#1c5546'; ctx.font = `700 ${Math.round(ch * .48)}px ${SERIF}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      spacedText(ctx, '明德 · 博学 · 笃行 · 济世', cw / 2, ch * .52, 10);
    }, 1024, 190, 6.2, 1.12, -60.8, FLOOR + 3.24, maxZ - .045, Math.PI, { bg: PALETTE.wall });
    board('p4-rear-tag', drawRoomTag('P4 大阶梯教室', '13 排 × 28 座 · 364 座'), 640, 180, 1.7, .47, -68.2, FLOOR + 3.24, maxZ - .045, Math.PI, { bg: '#e8dfca' });
    exitSign(door.to + .82, door.top + .3, maxZ - .04, Math.PI, 1.0, .28);
    board('p4-door-tag', drawRoomTag('P4 大阶梯教室', '东翼 · 后区平台'), 640, 180, 1.25, .35, minX + .05, doorBase + doorH + .34, (door.from + door.to) / 2, Math.PI / 2, { bg: '#e8dfca' });
    // 门内防滑地垫
    board('p4-door-mat', drawMat, 512, 256, 1.5, .78, -73.35, P4_TOP_FLOOR + .012, -114.7, 0, { rx: -Math.PI / 2 });

    // 吊顶：七排 × 四列悬吊长条灯 + 三台居中嵌入式空调 + 线槽
    const lightRows = [-138.6, -134.6, -132.0, -127.2, -124.6, -119.6, -117.2];
    for (const lz of lightRows) for (const lx of [-71.7, -65.15, -58.1, -51.6]) suspendedLight(lx, lz, true, 1.7, .46);
    cassetteAC(cx, -135.2, CEIL - .02);
    cassetteAC(cx, -127.8, CEIL - .02);
    cassetteAC(cx, -120.6, CEIL - .02);
    cableTray(cx, -126.6, .11, 20.0);
    cableTray(cx - 5.0, -133.2, 10.0, .08);
    cableTray(cx + 5.2, -121.4, 10.0, .08);
  }

  // =========================================================================
  // 一层大厅（南侧主厅 + 东侧走廊与通往 P3 的五级楼梯）
  // =========================================================================
  function buildHall() {
    const M = HALL_MAIN, E = HALL_EAST;
    addFloorRect('hall-main-floor', M, FLOOR + .012);
    addFloorRect('hall-east-floor', E, FLOOR + .012);
    // 吊顶
    sb(PALETTE.ceiling, M.maxX - M.minX + .6, .14, M.maxZ - M.minZ + .6, (M.minX + M.maxX) / 2, CEIL + .07, (M.minZ + M.maxZ) / 2);
    sb(PALETTE.ceiling, E.maxX - E.minX + .3, .14, E.maxZ - E.minZ + .5, (E.minX + E.maxX) / 2 + .1, CEIL + .07, (E.minZ + E.maxZ) / 2);

    // 大厅外围墙体
    wall('x', M.minX - WALL_T / 2, -131.0, M.maxZ + WALL_T, [], PALETTE.wall, WALL_T);
    wall('z', M.maxZ + WALL_T / 2, M.minX - WALL_T, M.maxX + WALL_T);
    const hallDoor = { from: -122.2, to: -119.8, top: FLOOR + 2.85 };
    wall('x', M.maxX + WALL_T / 2, E.minZ - WALL_T / 2, M.maxZ + WALL_T, [hallDoor]);
    // 东侧走廊北墙（P3 南墙的延伸段，P3 门洞在其西侧由 P3 墙体开出）
    wall('z', E.minZ - WALL_T / 2, E.minX - WALL_T / 2, M.maxX + WALL_T);
    baseboardX(M.minX, -131.0, M.maxZ, 1);
    baseboardZ(M.maxZ, M.minX, M.maxX, -1);
    baseboardX(M.maxX, E.minZ, hallDoor.from, -1);
    baseboardX(M.maxX, hallDoor.to, M.maxZ, -1);
    baseboardZ(E.minZ, E.minX, M.maxX, 1);

    // 通往 P3 的五级楼梯（大厅东侧走廊内）
    const st = P3_GEOM.stair;
    const stairW = st.maxX - st.minX, stairCx = (st.minX + st.maxX) / 2;
    // 顶层连接平台（与 P3 后区同高）
    const landingStart = P3_RECT.maxZ, landingEnd = st.bottomZ - st.steps * st.tread; // -142.7 .. -142.0
    sb('#c9c7c2', stairW, P3_TOP_FLOOR - FLOOR, landingStart - landingEnd, stairCx, FLOOR + (P3_TOP_FLOOR - FLOOR) / 2, (landingStart + landingEnd) / 2);
    addFloorShape('hall-p3-landing-top', [[st.minX, landingStart], [st.maxX, landingStart], [st.maxX, landingEnd], [st.minX, landingEnd]], P3_TOP_FLOOR + .009);
    for (let k = 1; k <= st.steps; k++) {
      const topY = FLOOR + k * P3_GEOM.rise;
      const zNear = st.bottomZ - (k - 1) * st.tread, zFar = zNear - st.tread;
      sb('#c9c7c2', stairW, topY - FLOOR, st.tread, stairCx, FLOOR + (topY - FLOOR) / 2, (zNear + zFar) / 2);
      sb('#8d8a84', stairW, .024, .045, stairCx, topY - .004, zNear - .026);
      // 踏步前缘亮色防滑条
      sb('#d9d6ce', stairW, .014, .08, stairCx, topY + .003, zFar + .045);
    }
    // 楼梯两侧不锈钢扶手
    for (const hx of [st.minX - .03, st.maxX + .03]) {
      // 斜扶手
      const run = st.steps * st.tread, rise = st.steps * P3_GEOM.rise;
      const slope = Math.atan2(rise, run), len = Math.hypot(run, rise);
      mc('#cfd3d5', .032, len + .1, hx, FLOOR + rise / 2 + .95, (st.bottomZ + landingEnd) / 2, -slope);
      // 立柱
      for (let k = 0; k <= st.steps; k++) {
        const pz = st.bottomZ - k * st.tread;
        const baseY = FLOOR + Math.min(st.steps, k) * P3_GEOM.rise;
        mc('#cbd0d2', .028, .95, hx, baseY + .475, pz);
      }
    }

    // 门厅东门：两级外部台阶 + 门套 + 开启的玻璃门
    // 室内一侧的门垫
    board('hall-door-mat', (ctx, cw, ch) => {
      ctx.fillStyle = '#2f5a51'; ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = '#d9c495'; ctx.lineWidth = 12; ctx.strokeRect(22, 22, cw - 44, ch - 44);
      ctx.fillStyle = '#f6ecd4'; ctx.font = `700 ${Math.round(ch * .25)}px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      spacedText(ctx, '教学楼 · 教室入口', cw / 2, ch * .5, 6);
    }, 640, 320, 2.0, 2.6, -136.85, FLOOR + .02, -121.0, 0, { rx: -Math.PI / 2, bg: '#2f5a51' });
    // 室外台阶与门廊
    sb('#cfcdc6', .48, .23, 2.3, -133.82, .115, -121.0); // 第一级
    sb('#c6c4bd', .5, .14, 2.2, -133.38, .07, -121.0);   // 第二级
    sb('#cfcdc6', .42, .23, 2.3, -134.0, .115, -121.0);
    // 门套（黄铜色）
    const portInfX = -134.21, portX = -133.68;
    for (const z of [-122.28, -119.72]) {
      sb('#cbb28a', .64, 3.05, .16, -133.95, FLOOR + 1.525, z);
      mb(PALETTE.bronzeDark, .1, 2.9, .12, portX, FLOOR + 1.45, z - (z < -121 ? -.1 : .1));
    }
    sb('#cbb28a', .66, .42, 2.76, -133.95, FLOOR + 3.03, -121.0);
    sb('#7d6845', .84, .1, 3.05, -133.88, FLOOR + 3.3, -121.0);
    // 隧道顶与内侧门洞（与大厅东墙洞对齐）
    sb(PALETTE.ceiling, .9, .08, 2.4, -134.6, FLOOR + 2.9, -121.0);
    for (const z of [-122.2, -119.8]) sb(PALETTE.wall, 1.0, 2.9, .1, -134.7, FLOOR + 1.45, z + (z < -121 ? -.05 : .05));
    // 开启的玻璃门扇（沿 +X 方向打开 90°）
    for (const [hz, dir] of [[-122.18, 1], [-119.82, -1]] as const) {
      const lx = -133.66 + .52, leafLen = 1.04;
      void dir;
      sb('#263c39', leafLen, 2.62, .055, lx, FLOOR + 1.31, hz);
      gb('#d7ebee', leafLen - .2, 2.2, .02, lx, FLOOR + 1.38, hz + .02);
      mb('#b9c0c2', .7, .05, .08, lx, FLOOR + 1.12, hz);
    }
    // 门楣标识（面向中庭）
    board('teaching-portal-sign', drawPortalHall, 1024, 160, 3.75, .585, portX - .015, FLOOR + 3.06, -121.0, Math.PI / 2, { bg: '#173d35' });

    // 大厅主厅内部
    // 南墙校训
    board('hall-motto', drawMotto, 1400, 250, 10.6, 1.42, -148.6, FLOOR + 2.62, M.maxZ - .045, Math.PI, { bg: PALETTE.wall });
    // 西墙三幅展板
    const posters: [number, string, string[], string, string][] = [
      [-128.0, '立德树人', ['德技并修 · 知行合一', '做有温度的健康守护者'], '#1d6d5c', '01'],
      [-124.2, '健康所系', ['性命相托 · 敬佑生命', '把每一项操作做到细致规范'], '#2a6f8e', '02'],
      [-120.4, '砺技精业', ['勤学善思 · 笃行致远', '在实训中锤炼专业本领'], '#a8662c', '03'],
    ];
    for (const [pz, title, lines, accent, badge] of posters) {
      board('hall-poster', drawPoster(title, lines, accent, badge), 512, 360, 1.42, .98, M.minX + .05, FLOOR + 2.22, pz, Math.PI / 2, { bg: '#f6f1e4' });
      boardFrame(M.minX + .04, FLOOR + 2.22, pz, Math.PI / 2, 1.42, .98, '#b8b09b', .045, .04);
    }
    // 北墙（P1 南墙外侧）三块竖幅灯箱：P3、P4 分列 P1 门两侧，P1 灯箱在走廊西墙
    const p1Door = { from: -150.8, to: -149.0 };
    board('hall-lightbox-p3', drawLightbox('p3'), 360, 640, 1.08, 1.92, -154.15, FLOOR + 2.12, -130.42, 0, { bg: '#0f6b67' });
    boardFrame(-154.15, FLOOR + 2.12, -130.44, 0, 1.08, 1.92, '#1b3a34', .055, .06);
    board('hall-lightbox-p4', drawLightbox('p4'), 360, 640, 1.08, 1.92, -145.25, FLOOR + 2.12, -130.42, 0, { bg: '#9b5c2c' });
    boardFrame(-145.25, FLOOR + 2.12, -130.44, 0, 1.08, 1.92, '#3d3024', .055, .06);
    board('hall-p1-door-sign', drawRoomTag('P1 小教室', '42 座 · 请由此进入'), 640, 180, 1.72, .48, (p1Door.from + p1Door.to) / 2, FLOOR + 2.98, -130.42, 0, { bg: '#e8dfca' });
    // P1 东墙外侧（走廊西墙）的 P1 灯箱
    board('hall-lightbox-p1', drawLightbox('p1'), 360, 640, 1.08, 1.92, -142.95, FLOOR + 2.12, -135.7, Math.PI / 2, { bg: '#b7772a' });
    boardFrame(-142.93, FLOOR + 2.12, -135.7, Math.PI / 2, 1.08, 1.92, '#4a3622', .055, .06);
    // 走廊北端 P3 门洞标识
    board('hall-p3-door-sign', drawRoomTag('P3 中阶梯教室', '沿楼梯上行 · 168 座'), 640, 180, 1.72, .48, -139.0, P3_TOP_FLOOR + 2.98, -142.36, 0, { bg: '#dcebe4' });

    // 导览立牌（面向东门，稍偏南）
    const dirX = -148.9, dirZ = -125.2;
    wb('#c9ad7c', 2.72, .055, .92, dirX + .1, FLOOR + .06, dirZ + .1, Math.PI / 2 + .2);
    board('hall-directory', drawDirectory, 1024, 640, 2.56, 1.6, dirX, FLOOR + 1.58, dirZ, Math.PI / 2 + .2, { bg: '#f7f3e7' });
    boardFrame(dirX - Math.sin(.2) * .03, FLOOR + 1.58, dirZ - Math.cos(.2) * .03, Math.PI / 2 + .2, 2.56, 1.6, '#8a6a3c', .055, .085);
    for (const s of [-1, 1]) {
      const px = dirX - Math.cos(.2) * s * 1.1, pz = dirZ + Math.sin(.2) * s * 1.1;
      wb('#8a6a3c', .1, .78, .1, px, FLOOR + .4, pz - .02, .2);
    }

    // 长凳、绿植、饮水机与垃圾桶
    // 长凳（南墙下，偏向东侧）
    const benchX = -144.6, benchZ = -115.0;
    wb('#c79a5f', 3.0, .08, .56, benchX, FLOOR + .47, benchZ);
    for (const s of [-1, 0, 1]) wb('#b3854d', .9, .055, .48, benchX + s * .98, FLOOR + .42, benchZ + .02);
    for (const sx of [-1.25, 1.25]) mb('#4d5658', .08, .44, .46, benchX + sx, FLOOR + .22, benchZ);
    // 绿植函数（简易散尾葵/绿萝盆栽）
    function planter(x: number, z: number, scale = 1) {
      mc('#d9d4c8', .3 * scale, .46 * scale, x, FLOOR + .23 * scale, z);
      mc('#8c8678', .27 * scale, .06 * scale, x, FLOOR + .47 * scale, z);
      mc('#6c533b', .045 * scale, .95 * scale, x, FLOOR + .92 * scale, z);
      const leaves = [[0, 1.55, 0], [-.28, 1.36, .12], [.3, 1.4, -.1], [.08, 1.62, .26], [-.14, 1.48, -.26], [.34, 1.56, .2], [-.34, 1.6, -.08]];
      for (const [dx, h, dz] of leaves) {
        push(batch.prop, '#3f7a55', x + dx * scale, FLOOR + h * scale, z + dz * scale, .34 * scale, .52 * scale, .16 * scale, 0.5, dx * .9, dz * 1.2);
      }
    }
    planter(-159.55, -114.6, 1.05);
    planter(-159.55, -129.55, .95);
    planter(-136.9, -129.55, .95);
    planter(-141.85, -141.55, .85);
    // 饮水机（走廊东墙）
    sb('#e9ebe7', .42, 1.28, .62, -136.15, FLOOR + .64, -128.2);
    sb('#c7dbe6', .3, .42, .3, -136.15, FLOOR + 1.42, -128.2);
    pb('#5d7f95', .12, .16, .06, -136.4, FLOOR + .92, -128.2);
    // 垃圾桶
    sb('#5b6a63', .32, .62, .32, -136.5, FLOOR + .31, -116.2);
    sb('#3d4a45', .35, .06, .35, -136.5, FLOOR + .65, -116.2);

    // 吊顶灯具与空调
    for (const lx of [-155.8, -148.3, -140.8]) {
      for (const lz of [-127.4, -121.6, -116.0]) suspendedLight(lx, lz, true, 2.1, .44, CEIL - .01);
    }
    for (const lz of [-139.8, -135.6, -131.8]) suspendedLight(-139.45, lz, true, 1.5, .36, CEIL - .01);
    cassetteAC(-148.3, -119.2, CEIL - .01);
    cassetteAC(-148.3, -125.4, CEIL - .01);
    // 大厅装饰线槽与消防喷淋小圆点
    cableTray(-148.3, -121.2, .1, 12.5);
    for (let x = -158; x < -137; x += 3.4) for (let z = -128; z < -115; z += 3.2) {
      mc('#b8bdbe', .035, .025, x, CEIL - .02, z);
    }
  }

  // =========================================================================
  // 教学楼中庭：入口门廊（P4 东翼抬高入口）与导览立牌
  // =========================================================================
  function buildExteriorWayfinding() {
    // —— P4 东翼抬高入口平台与九级室外台阶 ——
    const L = P4_GEOM.landing, S = P4_GEOM.entrySteps;
    const topY = P4_TOP_FLOOR, bottomY = S.bottomY, totalRise = topY - bottomY;
    const stepRise = totalRise / (S.count + 1);
    // 平台实体
    sb('#d6d3cc', L.maxX - L.minX, topY - bottomY, L.maxZ - L.minZ, (L.minX + L.maxX) / 2, bottomY + (topY - bottomY) / 2, (L.minZ + L.maxZ) / 2);
    addFloorRect('p4-entry-landing-top', { minX: L.minX, maxX: L.maxX, minZ: L.minZ, maxZ: L.maxZ }, topY + .01);
    sb('#b9b6af', L.maxX - L.minX + .04, .12, L.maxZ - L.minZ + .04, (L.minX + L.maxX) / 2, topY - .08, (L.minZ + L.maxZ) / 2);
    // 平台压顶石
    sb('#e3e0d8', L.maxX - L.minX, .05, .16, (L.minX + L.maxX) / 2, topY + .015, L.maxZ);
    // 九级台阶
    for (let m = 1; m <= S.count; m++) {
      const zNear = S.startZ + (m - 1) * S.tread, zFar = zNear + S.tread;
      const stepTop = topY - m * stepRise;
      const height = stepTop - bottomY;
      sb('#cfccc5', S.maxX - S.minX, height, S.tread, (S.minX + S.maxX) / 2, bottomY + height / 2, (zNear + zFar) / 2);
      sb('#8e8b85', S.maxX - S.minX, .022, .045, (S.minX + S.maxX) / 2, stepTop - .002, zNear + .03);
      sb('#dedbd3', S.maxX - S.minX, .012, .07, (S.minX + S.maxX) / 2, stepTop + .004, zFar - .04);
    }
    // 台阶两侧不锈钢扶手
    for (const hx of [S.minX - .04, S.maxX + .04]) {
      const bottomZ = S.startZ + S.count * S.tread;
      const yBottom = topY - S.count * stepRise + 1.0;
      const yTop = topY + 1.0;
      const run = bottomZ - S.startZ, rise = yTop - yBottom, slope = Math.atan2(rise, run), len = Math.hypot(run, rise);
      mc('#cfd3d5', .036, len + .14, hx, (yBottom + yTop) / 2, (S.startZ + bottomZ) / 2, -slope);
      for (let k = 0; k <= 4; k++) {
        const pz = S.startZ + run * k / 4;
        const py = topY - k * totalRise / (S.count + 1) + .02;
        mc('#c9cdd0', .03, 1.0, hx, py + .5, pz);
      }
      // 平台段护栏
      mc('#cfd3d5', .036, (L.maxZ - S.startZ) + .1, hx < -78 ? L.minX + .04 : L.maxX - .04, topY + 1.0, (L.maxZ + S.startZ) / 2);
      for (const pz of [L.minZ + .1, (L.minZ + S.startZ) / 2, S.startZ - .04]) {
        mc('#c9cdd0', .03, 1.0, hx < -78 ? L.minX + .04 : L.maxX - .04, topY + .5, pz);
      }
    }
    // 平台上的盆栽点缀
    for (const [px, pz] of [[-79.0, -116.9], [-76.4, -116.9]]) {
      mc('#d5d0c4', .24, .42, px, topY + .21, pz);
      mc('#6b533b', .04, .7, px, topY + .7, pz);
      for (const [dx, h, dz] of [[0, 1.08, 0], [-.22, 1.0, .1], [.24, 1.02, -.08], [.06, 1.14, .2]]) {
        push(batch.prop, '#3f7a55', px + dx, topY + h, pz + dz, .26, .38, .14, .45, dx * 1.2, dz * 1.1);
      }
    }
    // 入口门廊：黄铜色门套、顶棚、标识与开启的玻璃门
    const z0 = -116.0, z1 = -113.4, faceX = -76.24, wallFaceX = -74.86;
    for (const z of [z0, z1]) {
      sb('#dfdacd', faceX - (-76.02), 4.78 - topY, .16, -76.02, (4.78 + topY) / 2, z);
      sb('#dfdacd', 1.18, 4.48 - topY, .12, -75.25, (4.48 + topY) / 2, z);
    }
    // 门廊顶板与地面（与后区平台同高，直接连通室内）
    sb('#d6d3cc', 1.36, .28, z1 - z0 + .32, -75.52, 4.62, (z0 + z1) / 2);
    addFloorRect('p4-portal-floor', { minX: -75.79, maxX: -74.86, minZ: -115.75, maxZ: -113.65 }, topY + .014);
    sb('#7d6845', .9, .09, z1 - z0 + .5, -76.08, 4.8, (z0 + z1) / 2);
    // 铜色门框
    for (const z of [-115.72, -113.68]) mb(PALETTE.bronzeDark, .12, 2.7, .085, -76.2, topY + 1.32, z);
    mb(PALETTE.bronzeDark, .12, .1, 2.15, -76.2, topY + 2.66, (z0 + z1) / 2);
    // 开启的玻璃门扇（分别转向两侧，沿 -X 伸出）
    for (const hz of [-115.73, -113.67]) {
      const lx = faceX - .46, h = 2.5;
      sb('#2b4843', 1.02, h, .055, lx, topY + h / 2 + .02, hz + (hz < -115 ? -.02 : .02));
      gb('#d8ebee', .8, 2.06, .02, lx, topY + h / 2 + .07, hz + (hz < -115 ? -.05 : .05));
      mb('#b8bfc1', .62, .05, .08, lx, topY + 1.02, hz + (hz < -115 ? -.06 : .06));
    }
    board('p4-portal-sign', drawPortalP4, 1024, 160, 3.85, .6, -76.255, 4.27, (z0 + z1) / 2, -Math.PI / 2, { bg: '#173d35' });
    // 门廊两侧壁灯
    for (const lz of [z0 - .25, z1 + .25]) {
      sb('#2c3335', .14, .3, .14, -76.16, topY + 2.35, lz);
      gb('#ffe6b4', .16, .2, .16, -76.16, topY + 2.35, lz);
    }

    // —— 教学楼中庭导览立牌（面向南侧入口，供从 ?walk=teaching 进入时识别） ——
    const px = -100.4, pz = -117.3, by = .09;
    // 底座
    sb('#c9c6bf', 1.8, .12, .58, px, by + .06, pz);
    // 两根深色立柱
    for (const s of [-1, 1]) sb('#234a40', .12, 2.68, .14, px + s * .62, by + 1.34, pz);
    // 牌面（略带斜角朝向中庭入口）
    board('teaching-pylon', drawPylon, 640, 900, 1.46, 2.02, px, by + 1.66, pz + .085, 0, { bg: '#f7f3e7' });
    boardFrame(px, by + 1.66, pz + .07, 0, 1.46, 2.02, '#234a40', .07, .09);
    sb('#234a40', 1.74, .08, .16, px, by + 2.74, pz + .03);
    // 立牌底部小射灯
    gb('#ffe6b8', 1.2, .035, .07, px, by + 2.68, pz + .25);
  }

  // 构建顺序：先室内，后室外标识
  buildP1();
  buildP3();
  buildP4();
  buildHall();
  buildExteriorWayfinding();

  // =========================================================================
  // 实例化合并
  // =========================================================================
  const boxGeo = new THREE.BoxGeometry(1, 1, 1); geometries.push(boxGeo);
  const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 14); geometries.push(cylGeo);

  const surfMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .86, emissive: '#fff1dd', emissiveIntensity: .34 });
  const propMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .68, emissive: '#fff1df', emissiveIntensity: .26 });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .5, metalness: .02, emissive: '#fff0dc', emissiveIntensity: .25 });
  const metalMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .32, metalness: .5, emissive: '#fff1de', emissiveIntensity: .12 });
  const glowMat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
  const clearMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: .06, metalness: 0, transparent: true, opacity: .22, depthWrite: false, side: THREE.DoubleSide });
  for (const material of [surfMat, propMat, woodMat, metalMat, glowMat, clearMat]) materials.add(material);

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
  instanced('teaching-interior-surfaces', boxGeo, surfMat, batch.surf);
  instanced('teaching-interior-props', boxGeo, propMat, batch.prop);
  instanced('teaching-interior-wood', boxGeo, woodMat, batch.wood);
  instanced('teaching-interior-metal', boxGeo, metalMat, batch.metal);
  instanced('teaching-interior-lights', boxGeo, glowMat, batch.glow);
  instanced('teaching-interior-glass', boxGeo, clearMat, batch.clear, 2);
  instanced('teaching-interior-columns', cylGeo, surfMat, batch.cyl);
  instanced('teaching-interior-steel-posts', cylGeo, metalMat, batch.metalCyl);

  group.userData.stats = {
    instances: Object.values(batch).reduce((sum, list) => sum + list.length, 0),
    signs: group.children.filter(child => child.name.startsWith('teaching') || child.name.startsWith('p') || child.name.startsWith('hall')).length,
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
