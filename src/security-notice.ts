/**
 * 图书馆 / 体育馆正门 · 安检提示与自动门文案。
 *
 * 两馆入口共用同一套「安检提示」牌示与 HUD 卡片文案：三维牌示由各室内模块的
 * board() 贴图调用 drawSecurityNotice() 绘制，HUD 卡片直接读取 SECURITY_NOTICES。
 * 本模块只依赖 Canvas 2D 接口（无 WebGL / DOM 要求），单元测试可直接调用。
 */

export type SecurityVenue = 'library' | 'gym';

export interface SecurityNotice {
  venue: SecurityVenue;
  /** 场所名（牌示右上角标签与 HUD 卡片用）。 */
  place: string;
  title: string;
  /** 安检提示正文（四条，牌示与卡片共用）。 */
  rules: string[];
  /** 一句话提示（HUD 卡片、无障碍说明用）。 */
  hint: string;
  footer: string;
  /** 自动门门楣标牌文字。 */
  doorSign: string;
  doorSub: string;
}

export const SECURITY_NOTICES: Record<SecurityVenue, SecurityNotice> = {
  library: {
    venue: 'library',
    place: '图书馆',
    title: '安检提示',
    rules: [
      '请自觉接受安全检查，有序通过安检门与闸机。',
      '严禁携带易燃、易爆、管制刀具等危险物品入馆。',
      '随身箱包、大件包裹请主动放入安检机过检。',
      '发现可疑物品请及时告知安检人员。',
    ],
    hint: '请主动接受安检，严禁携带易燃易爆、管制刀具等危险物品入馆',
    footer: '请自觉配合安检 · 感谢您的理解与支持',
    doorSign: '自动门',
    doorSub: 'AUTOMATIC DOOR · 感应开启',
  },
  gym: {
    venue: 'gym',
    place: '体育馆',
    title: '安检提示',
    rules: [
      '请自觉接受安全检查，有序通过安检门入场。',
      '严禁携带易燃、易爆、管制刀具等危险物品入场。',
      '随身箱包、大件包裹请主动放入安检机过检。',
      '场内活动请听从工作人员引导，文明健身。',
    ],
    hint: '请主动接受安检，严禁携带易燃易爆、管制刀具等危险物品入场',
    footer: '请自觉配合安检 · 感谢您的理解与支持',
    doorSign: '自动门',
    doorSub: 'AUTOMATIC DOOR · 感应开启',
  },
};

export function securityNoticeFor(venue: SecurityVenue): SecurityNotice {
  return SECURITY_NOTICES[venue];
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of text) {
    const next = line + ch;
    const width = ctx.measureText(next)?.width ?? 0;
    if (line && width > maxWidth) { lines.push(line); line = ch; } else line = next;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [text];
}

/** 安检提示牌（900×660 ≈ 2.6m×1.9m）：深蓝标题带 + 盾牌徽记 + 四条编号提示。 */
export function drawSecurityNotice(ctx: CanvasRenderingContext2D, w: number, h: number, venue: SecurityVenue) {
  const notice = SECURITY_NOTICES[venue];
  const navy = '#14395c', navyLight = '#1d4f7c', gold = '#f2c14e';
  ctx.fillStyle = '#f4f6f8'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = navy; ctx.fillRect(0, 0, w, 156);
  ctx.fillStyle = gold; ctx.fillRect(0, 156, w, 7);
  ctx.strokeStyle = navyLight; ctx.lineWidth = 6; ctx.strokeRect(3, 3, w - 6, h - 6);

  // 盾牌徽记
  const sx = 92, sy = 78;
  ctx.fillStyle = gold;
  ctx.beginPath();
  ctx.moveTo(sx, sy - 44);
  ctx.lineTo(sx + 38, sy - 28);
  ctx.lineTo(sx + 34, sy + 8);
  ctx.quadraticCurveTo(sx + 26, sy + 34, sx, sy + 46);
  ctx.quadraticCurveTo(sx - 26, sy + 34, sx - 34, sy + 8);
  ctx.lineTo(sx - 38, sy - 28);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = navy; ctx.lineWidth = 9; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(sx - 17, sy);
  ctx.lineTo(sx - 4, sy + 14);
  ctx.lineTo(sx + 19, sy - 13);
  ctx.stroke();
  ctx.lineCap = 'butt';

  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff'; ctx.font = '700 70px "Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif';
  ctx.fillText(notice.title, 156, 96);
  ctx.fillStyle = 'rgba(255,255,255,.72)'; ctx.font = '600 19px "Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif';
  ctx.fillText('SECURITY CHECK', 160, 131);

  // 场所标签
  ctx.font = '700 34px "Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif';
  const labelW = Math.max(132, (ctx.measureText(notice.place)?.width ?? 100) + 56);
  ctx.fillStyle = gold; roundRectPath(ctx, w - labelW - 44, 48, labelW, 60, 30); ctx.fill();
  ctx.fillStyle = navy; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(notice.place, w - 44 - labelW / 2, 79);

  // 四条提示
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  let y = 232;
  const left = 86, maxWidth = w - left - 40;
  notice.rules.forEach((rule, index) => {
    ctx.fillStyle = navy; ctx.beginPath(); ctx.arc(left - 10, y - 10, 25, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = gold; ctx.font = '700 30px "Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(index + 1), left - 10, y - 9);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#1f2b38'; ctx.font = '600 33px "Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif';
    const lines = wrapText(ctx, rule, maxWidth);
    for (const line of lines) { ctx.fillText(line, left + 34, y); y += 44; }
    y += 32;
  });

  ctx.fillStyle = navyLight; ctx.fillRect(56, h - 86, w - 112, 2);
  ctx.fillStyle = '#4c6178'; ctx.textAlign = 'center'; ctx.font = '600 26px "Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif';
  ctx.fillText(notice.footer, w / 2, h - 40);
}

/**
 * 体育馆旁「快递站」字牌（960×300 ≈ 2.6m×0.82m）：深绿底 + 白字 + 金色包裹图标。
 * 由 gym-interior.ts 挂在快递站自动门旁的玻璃前廊外侧，与校园标识牌同一套配色。
 */
export function drawCourierStationSign(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = '#173f36'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f2c14e'; ctx.fillRect(0, 0, w, 10);
  ctx.strokeStyle = '#d9b56a'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, w - 6, h - 6);
  // 包裹图标
  const ix = 116, iy = h / 2;
  ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 8;
  ctx.strokeRect(ix - 46, iy - 42, 92, 84);
  ctx.beginPath(); ctx.moveTo(ix - 46, iy - 12); ctx.lineTo(ix + 46, iy - 12); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(ix, iy - 42); ctx.lineTo(ix, iy - 12); ctx.stroke();
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff'; ctx.font = '700 108px "Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif';
  ctx.fillText('快递站', 210, iy - 16);
  ctx.fillStyle = '#c8e2d8'; ctx.font = '600 30px "Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif';
  ctx.fillText('PARCEL STATION · 寄件 / 取件', 214, iy + 62);
}

/** 门楣「自动门」标牌（720×150 ≈ 2.3m×0.48m）：深色底 + 白字 + 金色感应波纹。 */
export function drawAutoDoorSign(ctx: CanvasRenderingContext2D, w: number, h: number, venue: SecurityVenue) {
  const notice = SECURITY_NOTICES[venue];
  ctx.fillStyle = '#1b2127'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#3a444e'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, w - 6, h - 6);
  // 左侧感应波纹
  ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 8; ctx.lineCap = 'round';
  for (const r of [16, 32, 48]) {
    ctx.beginPath(); ctx.arc(84, h / 2, r, -Math.PI * .32, Math.PI * .32); ctx.stroke();
  }
  ctx.fillStyle = '#f2c14e'; ctx.beginPath(); ctx.arc(84, h / 2, 8, 0, Math.PI * 2); ctx.fill();
  ctx.lineCap = 'butt';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff'; ctx.font = '700 68px "Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif';
  ctx.fillText(notice.doorSign, 158, h / 2 - 4);
  ctx.fillStyle = '#9fb4c6'; ctx.font = '600 22px "Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif';
  ctx.fillText(notice.doorSub, 336, h / 2 + 4);
}
