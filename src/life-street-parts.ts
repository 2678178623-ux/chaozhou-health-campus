/**
 * 潮卫校园生活街 · 三维道具库（图书馆前广场的黄昏市集）
 *
 * 全部为程序化几何 + Canvas 贴图，沿用项目既有约定：
 * - 材质使用 MeshStandardMaterial 纯色/Canvas 纹理（同 welcome.ts / christmas-tree.ts）；
 * - 招牌、菜单、气泡为 CanvasTexture，无 2D 画布（无头测试）时自动退化为纯色块；
 * - 每个摊位都在本地坐标里建模（正面朝 +Z），由 life-street.ts 摆放到广场上。
 */
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type Mats = ReturnType<typeof createLifeMats>;

/** 生活街共用材质：暖木、潮绿、金属与会在夜里亮起的灯。 */
export function createLifeMats() {
  const std = (color: string, roughness = .8, metalness = 0, extra: T.MeshStandardMaterialParameters = {}) =>
    new T.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const mats = {
    wood: std('#8a5a33', .82), woodDark: std('#5a3a22', .86), woodWarm: std('#b3763f', .8), woodLight: std('#d9b27c', .76),
    green: std('#175546', .74), greenDeep: std('#0f3d34', .78), greenSoft: std('#2f7f69', .72), greenPale: std('#e4efe6', .8),
    cream: std('#f4e7cf', .8), paper: std('#fff6e4', .86), steel: std('#c3c9cc', .32, .82), steelDark: std('#6d7578', .44, .68),
    dark: std('#232a2d', .6, .25), brass: std('#c9953f', .3, .82), ceramic: std('#fbf5e8', .55),
    red: std('#a8362b', .72), ink: std('#1d2422', .7),
    tea: std('#d98a2b', .3, 0, { emissive: '#b25f10', emissiveIntensity: .35, transparent: true, opacity: .94 }),
    soup: std('#c6893d', .28, 0, { emissive: '#8f5516', emissiveIntensity: .25 }),
    glass: new T.MeshStandardMaterial({ color: '#d9f0ee', roughness: .12, metalness: .05, transparent: true, opacity: .2, depthWrite: false }),
    bulb: std('#ffe4b8', .4, 0, { emissive: '#ffc978', emissiveIntensity: 1.2 }),
    lantern: std('#e2603c', .68, 0, { emissive: '#ff7a3c', emissiveIntensity: .35 }),
    strip: std('#ffe6bb', .5, 0, { emissive: '#ffbf6b', emissiveIntensity: .6 }),
    ring: new T.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: .8, toneMapped: false }),
    wire: std('#1c2124', .8),
    turf: std('#6f9a4e', .95), stone: std('#c9cdc6', .9),
    // 共享几何：小灯泡与灯座由多串灯共用，释放时只需一次 dispose。
    bulbGeo: new T.SphereGeometry(.062, 10, 8),
    socketGeo: new T.CylinderGeometry(.024, .03, .05, 8),
  };
  return mats;
}

// ---------------- 基础几何助手 ----------------
export const B = (w: number, h: number, d: number) => new T.BoxGeometry(w, h, d);
export const C = (rt: number, rb: number, h: number, seg = 18, open = false) => new T.CylinderGeometry(rt, rb, h, seg, 1, open);
export const SP = (r: number, w = 16, h = 12) => new T.SphereGeometry(r, w, h);
export const RB = (w: number, h: number, d: number, r = .05, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, r);

export function add<P extends T.Object3D>(parent: P, geo: T.BufferGeometry, mat: T.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, shadows = true): T.Mesh {
  const mesh = new T.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  parent.add(mesh);
  return mesh;
}

// ---------------- Canvas 贴图 ----------------
function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): T.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  let ctx: CanvasRenderingContext2D | null = null;
  let canvas: HTMLCanvasElement | null = null;
  try {
    canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    ctx = canvas.getContext('2d');
  } catch { return null; }
  if (!ctx || !canvas) return null;
  draw(ctx, width, height);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export interface SignStyle { title: string; sub?: string; w: number; h: number; bg: string; ink: string; subInk?: string; edge?: string; }

/** 摊位主招牌：底板上方大字（楷体），下方小字（黑体）。 */
export function signTexture(style: SignStyle): T.CanvasTexture | null {
  const cw = 768, ch = Math.max(96, Math.round(cw * style.h / style.w));
  return canvasTexture(cw, ch, (ctx, w, h) => {
    ctx.fillStyle = style.bg; ctx.fillRect(0, 0, w, h);
    if (style.edge) {
      ctx.strokeStyle = style.edge; ctx.lineWidth = Math.max(2, h * .024);
      ctx.strokeRect(h * .055, h * .055, w - h * .11, h - h * .11);
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const title = Array.from(style.title), sub = style.sub ? Array.from(style.sub) : [];
    const titleBox = sub.length ? .5 : .6;
    const size = Math.min(h * titleBox * 1.02, (w * .82) / (title.length * 1.1));
    const step = Math.min(size * 1.16, (w * .84) / Math.max(1, title.length));
    ctx.font = `bold ${Math.floor(size)}px "STKaiti","KaiTi","Microsoft YaHei",serif`;
    ctx.shadowColor = 'rgba(0,0,0,.34)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 2;
    ctx.fillStyle = style.ink;
    const y1 = sub.length ? h * .4 : h * .5;
    title.forEach((c, i) => ctx.fillText(c, w / 2 + (i - (title.length - 1) / 2) * step, y1));
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    if (sub.length) {
      const ss = Math.min(h * .2, (w * .8) / (sub.length * 1.08));
      ctx.font = `600 ${Math.floor(ss)}px "Microsoft YaHei","Noto Sans SC",sans-serif`;
      ctx.fillStyle = style.subInk ?? style.ink;
      const sStep = Math.min(ss * 1.12, (w * .82) / Math.max(1, sub.length));
      sub.forEach((c, i) => ctx.fillText(c, w / 2 + (i - (sub.length - 1) / 2) * sStep, h * .76));
    }
  });
}

/** 竖排菜单/价目小牌：每行「名称 …… 价格」。 */
export function menuTexture(title: string, rows: [string, string][], o: { bg: string; ink: string; accent: string; w: number; h: number }): T.CanvasTexture | null {
  const cw = 512, ch = Math.max(160, Math.round(cw * o.h / o.w));
  return canvasTexture(cw, ch, (ctx, w, h) => {
    ctx.fillStyle = o.bg; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = o.accent; ctx.lineWidth = 5; ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.textBaseline = 'middle'; ctx.fillStyle = o.accent; ctx.textAlign = 'center';
    ctx.font = `bold ${Math.floor(h * .12)}px "STKaiti","KaiTi","Microsoft YaHei",serif`;
    ctx.fillText(title, w / 2, h * .15);
    ctx.beginPath(); ctx.moveTo(w * .2, h * .235); ctx.lineTo(w * .8, h * .235); ctx.lineWidth = 2; ctx.stroke();
    const startY = h * .32, gap = (h * .64) / Math.max(1, rows.length);
    rows.forEach(([name, price], i) => {
      const y = startY + gap * (i + .32);
      ctx.fillStyle = o.ink; ctx.textAlign = 'left'; ctx.font = `600 ${Math.floor(Math.min(gap * .52, h * .085))}px "Microsoft YaHei",sans-serif`;
      ctx.fillText(name, w * .13, y);
      ctx.textAlign = 'right'; ctx.fillStyle = o.accent; ctx.fillText(price, w * .87, y);
    });
  });
}

/** 条纹雨棚 / 遮阳伞面。 */
export function stripeTexture(a: string, b: string, stripes = 8): T.CanvasTexture | null {
  const tex = canvasTexture(256, 64, (ctx, w, h) => {
    for (let i = 0; i < stripes; i++) { ctx.fillStyle = i % 2 ? b : a; ctx.fillRect(i * w / stripes, 0, w / stripes + 1, h); }
  });
  if (tex) { tex.wrapS = tex.wrapT = T.RepeatWrapping; }
  return tex;
}

/** 柔和光斑（蒸汽 / 地面暖光池共用的径向渐变，白色，由材质着色）。 */
export function radialTexture(stops: [number, string][]): T.CanvasTexture | null {
  return canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    for (const [at, color] of stops) g.addColorStop(at, color);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

/** 订单/对话气泡：白底、暖橙描边、下方小尾巴。返回贴图与宽高比。 */
export function bubbleTexture(text: string, accent = '#e2703a'): { texture: T.CanvasTexture; aspect: number } | null {
  const chars = Array.from(text);
  const font = 40, cw = Math.max(180, Math.round(60 + chars.length * font * 1.06)), ch = 128;
  const texture = canvasTexture(cw, ch, (ctx, w, h) => {
    const r = 30, top = 8, bodyH = h - 44;
    ctx.fillStyle = 'rgba(20,30,26,.22)';
    ctx.beginPath(); ctx.roundRect(6, top + 6, w - 12, bodyH, r); ctx.fill();
    ctx.fillStyle = '#fffdf6';
    ctx.beginPath(); ctx.roundRect(4, top, w - 8, bodyH, r); ctx.fill();
    ctx.lineWidth = 6; ctx.strokeStyle = accent;
    ctx.beginPath(); ctx.roundRect(4, top, w - 8, bodyH, r); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(w * .42, top + bodyH - 2); ctx.lineTo(w * .5, h - 6); ctx.lineTo(w * .58, top + bodyH - 2); ctx.closePath();
    ctx.fillStyle = '#fffdf6'; ctx.fill(); ctx.strokeStyle = accent; ctx.lineWidth = 6; ctx.stroke();
    ctx.fillStyle = '#fffdf6'; ctx.fillRect(w * .43, top + bodyH - 8, w * .14, 10);
    ctx.fillStyle = '#2a2f36'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `700 ${font}px "Microsoft YaHei","Noto Sans SC",sans-serif`;
    ctx.fillText(text, w / 2, top + bodyH / 2 + 2);
  });
  return texture ? { texture, aspect: cw / ch } : null;
}

// ---------------- 通用小道具 ----------------
/** 纸杯 / 茶杯：带杯盖、吸管与杯套，可被角色握在手里或放在柜台上。 */
export function makeCup(scale = 1, M: Mats, straw = true) {
  const g = new T.Group();
  add(g, C(.05, .037, .118, 18), M.ceramic, 0, .059, 0);
  add(g, C(.052, .046, .05, 18, true), M.greenSoft, 0, .062, 0, 0, 0, 0, false);
  add(g, C(.053, .048, .018, 18), M.cream, 0, .127, 0);
  if (straw) add(g, C(.008, .008, .16, 8), M.red, .012, .19, 0, .08, 0, -.1, false);
  g.scale.setScalar(scale);
  return g;
}

/** 一碗粿条：汤面、粿条、牛肉丸、青菜与筷子；userData.bowl 标记便于测试。 */
export function makeNoodleBowl(M: Mats) {
  const g = new T.Group();
  add(g, C(.115, .074, .085, 20), M.ceramic, 0, .0425, 0);
  add(g, C(.12, .12, .012, 20), M.greenSoft, 0, .086, 0, 0, 0, 0, false);
  const soup = add(g, C(.102, .098, .014, 18), M.soup, 0, .08, 0, 0, 0, 0, false);
  const noodles = new T.Group();
  for (let i = 0; i < 7; i++) {
    add(noodles, B(.15, .012, .022), M.cream, Math.cos(i * .9) * .025, .09 + (i % 2) * .006, Math.sin(i * .9) * .025, 0, i * .52, 0, false);
  }
  g.add(noodles);
  const meat = new T.MeshStandardMaterial({ color: '#9a6238', roughness: .62 });
  for (const [x, z] of [[-.045, .02], [.02, -.035], [.05, .035], [-.01, .045]] as const) add(g, SP(.024, 10, 8), meat, x, .098, z, 0, 0, 0, false);
  const green = new T.MeshStandardMaterial({ color: '#4d8d3f', roughness: .8 });
  for (const [x, z, ry] of [[-.03, -.03, .4], [.035, .01, -.5]] as const) add(g, B(.07, .01, .022), green, x, .108, z, 0, ry, 0, false);
  add(g, B(.055, .008, .018), M.red, .0, .112, -.012, 0, .9, 0, false);
  add(g, C(.006, .006, .21, 6), M.woodDark, .085, .1, .07, 1.25, 0, .35, false);
  add(g, C(.006, .006, .21, 6), M.woodDark, .07, .1, .085, 1.25, 0, .3, false);
  g.userData.bowl = true;
  g.userData.soup = soup;
  return g;
}

/** 小灯串：两点之间按抛物线垂坠，挂 n 个小灯泡（共用灯泡几何与材质）。 */
export function addStringBulbs(parent: T.Object3D, a: T.Vector3, b: T.Vector3, sag: number, count: number, M: Mats) {
  const pts: T.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    pts.push(new T.Vector3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t), a.z + (b.z - a.z) * t));
  }
  const curve = new T.CatmullRomCurve3(pts);
  add(parent, new T.TubeGeometry(curve, 22, .015, 5, false), M.wire, 0, 0, 0, 0, 0, 0, false);
  for (let i = 0; i < count; i++) {
    const p = curve.getPoint((i + .5) / count);
    add(parent, M.bulbGeo, M.bulb, p.x, p.y - .09, p.z, 0, 0, 0, false);
    add(parent, M.socketGeo, M.dark, p.x, p.y - .03, p.z, 0, 0, 0, false);
  }
}

/** 纸灯笼：暖橙发光灯体 + 上下木盖 + 流苏 + 吊线。 */
export function makeLantern(M: Mats, x: number, y: number, z: number, scale = 1) {
  const g = new T.Group();
  g.position.set(x, y, z); g.scale.setScalar(scale);
  const body = add(g, SP(.17, 14, 10), M.lantern, 0, 0, 0, 0, 0, 0, false);
  body.scale.y = .84;
  add(g, C(.07, .07, .04, 12), M.woodDark, 0, .15, 0, 0, 0, 0, false);
  add(g, C(.07, .07, .04, 12), M.woodDark, 0, -.15, 0, 0, 0, 0, false);
  add(g, C(.012, .012, .16, 6), M.red, 0, -.25, 0, 0, 0, 0, false);
  add(g, C(.008, .008, .5, 6), M.wire, 0, .42, 0, 0, 0, 0, false);
  return g;
}

/** 木质灯柱：顶部有横臂可挂灯串。 */
export function makePole(M: Mats, height = 5.0) {
  const g = new T.Group();
  add(g, C(.075, .095, height, 10), M.woodDark, 0, height / 2, 0);
  add(g, B(.34, .16, .34), M.stone, 0, .08, 0);
  add(g, B(.46, .08, .12), M.woodDark, 0, height - .1, 0);
  add(g, SP(.085, 10, 8), M.brass, 0, height + .03, 0, 0, 0, 0, false);
  return g;
}

/** 地面暖光池（加法混合的径向渐变薄片，夜里随灯光变亮）。 */
export function addGlowPool(parent: T.Object3D, x: number, z: number, radius: number, tex: T.Texture | null, color: string, y = .6) {
  const mat = new T.MeshBasicMaterial({ map: tex, color, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false });
  const mesh = new T.Mesh(new T.PlaneGeometry(radius * 2, radius * 2), mat);
  mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, y, z); mesh.renderOrder = 2;
  parent.add(mesh);
  return mesh;
}

// ---------------- 1. 工夫茶铺 ----------------
export function buildTeaKiosk(M: Mats) {
  const g = new T.Group(); g.name = 'life-tea-kiosk';
  // 柜台：木纹柜身 + 浅色台面
  add(g, B(4.4, .95, .72), M.wood, 0, .475, .27);
  for (let i = -2; i <= 2; i++) add(g, B(.07, .8, .04), M.woodDark, i * .86, .47, .64);
  add(g, RB(4.62, .075, .9, .03), M.woodLight, 0, .988, .27);
  add(g, B(4.62, .05, .06), M.woodDark, 0, .93, .73);
  // 侧墙、背墙与墨绿瓷砖墙裙
  for (const s of [-1, 1]) add(g, B(.09, 2.25, 2.15), M.green, s * 2.2, 1.125, -.05);
  add(g, B(4.4, 2.25, .1), M.greenDeep, 0, 1.125, -1.05);
  add(g, B(3.9, .8, .04), M.greenSoft, 0, .55, -0.99);
  // 背架与茶罐
  for (const y of [1.42, 1.86]) add(g, B(3.7, .05, .24), M.woodLight, 0, y, -.9);
  const tinColors = ['#b3472f', '#d7a13c', '#1f6a58', '#8c3b2e', '#c9803a', '#2e6f7a'];
  for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) {
    const mat = new T.MeshStandardMaterial({ color: tinColors[(i + r * 2) % tinColors.length], roughness: .5, metalness: .25 });
    add(g, C(.1, .1, .24, 14), mat, -1.5 + i * .6, 1.565 + r * .44, -.9);
    add(g, C(.105, .105, .03, 14), M.brass, -1.5 + i * .6, 1.7 + r * .44, -.9);
  }
  // 顶棚、招牌与条纹雨棚
  add(g, B(4.95, .11, 2.7), M.greenDeep, 0, 2.68, -.05);
  add(g, B(3.3, .035, .07), M.strip, 0, 2.6, .5, 0, 0, 0, false);
  add(g, B(4.5, .68, .14), M.greenDeep, 0, 3.06, .8);
  const signTex = signTexture({ title: '工夫茶铺', sub: '凤凰单丛 · 鲜萃茶饮', w: 4.5, h: .68, bg: '#143a31', ink: '#f6d188', subInk: '#efe3c8', edge: '#c99a52' });
  if (signTex) {
    const sign = add(g, new T.PlaneGeometry(4.34, .58), new T.MeshBasicMaterial({ map: signTex, toneMapped: false }), 0, 3.06, .874, 0, 0, 0, false);
    sign.name = 'life-tea-sign';
  }
  const awningTex = stripeTexture('#fff0d0', '#1f6f5a', 12);
  const awningMat = new T.MeshStandardMaterial({ color: awningTex ? '#ffffff' : '#2c7a64', map: awningTex, roughness: .85, side: T.DoubleSide });
  const awning = add(g, B(4.7, .045, .95), awningMat, 0, 2.42, 1.33, -.36, 0, 0);
  awning.name = 'life-awning';
  for (const s of [-1, 1]) add(g, C(.024, .024, 1.02, 8), M.woodDark, s * 2.22, 1.95, 1.2, -.36, 0, 0);
  // 吊灯
  for (const x of [-1.35, 0, 1.35]) {
    add(g, C(.008, .008, .3, 6), M.wire, x, 2.46, .22, 0, 0, 0, false);
    add(g, SP(.058, 10, 8), M.bulb, x, 2.27, .22, 0, 0, 0, false);
  }
  // 台面器具：茶桶、柠檬碗、杯摞、雪克杯、吸管筒
  add(g, C(.15, .17, .34, 18), M.brass, -1.5, 1.2, .08);
  add(g, C(.12, .13, .05, 18), M.steelDark, -1.5, 1.395, .08);
  add(g, SP(.045, 10, 8), M.brass, -1.5, 1.45, .08);
  add(g, C(.02, .02, .12, 8), M.brass, -1.32, 1.09, .3, 0, 0, 1.2);
  add(g, C(.155, .105, .07, 18), M.ceramic, -.68, 1.06, .4);
  const lemon = new T.MeshStandardMaterial({ color: '#f1cf42', roughness: .55 });
  for (const [x, z, y] of [[-.74, .38, 1.11], [-.62, .4, 1.11], [-.68, .44, 1.11], [-.68, .38, 1.17]] as const) add(g, SP(.052, 10, 8), lemon, x, y, z, 0, 0, 0, false);
  for (let i = 0; i < 4; i++) add(g, C(.052, .044, .1, 16), M.paper, -1.05, 1.075 + i * .035, .42, 0, 0, 0, false);
  add(g, C(.05, .05, .22, 14), M.steel, .5, 1.14, .25);
  add(g, C(.036, .042, .16, 14), M.steel, .64, 1.11, .16);
  add(g, C(.045, .045, .15, 12), M.steel, .95, 1.1, .22, 0, 0, 0, false);
  add(g, C(.03, .034, .16, 10), M.greenSoft, 1.12, 1.11, .4);
  for (let i = 0; i < 6; i++) add(g, C(.006, .006, .2, 6), M.red, 1.1 + (i % 2) * .03, 1.26, .4 + (i % 3 - 1) * .015, (i % 3 - 1) * .12, 0, (i % 2) * .1 - .05, false);
  // 雪克杯（制作动画时出现在店员手前）
  const shaker = new T.Group(); shaker.name = 'life-tea-shaker';
  add(shaker, C(.05, .042, .15, 16), M.steel, 0, 0, 0);
  add(shaker, C(.043, .05, .04, 16), M.steelDark, 0, .095, 0);
  add(shaker, C(.02, .03, .03, 12), M.brass, 0, .13, 0);
  shaker.position.set(.08, 1.32, .16); shaker.visible = false;
  g.add(shaker);
  // 主角出品杯：放在柜台右端，注入时茶汤自下而上
  const heroCup = new T.Group(); heroCup.name = 'life-tea-hero-cup';
  add(heroCup, C(.058, .044, .135, 20), M.ceramic, 0, .0675, 0);
  add(heroCup, C(.06, .052, .05, 20, true), M.greenSoft, 0, .072, 0, 0, 0, 0, false);
  const liquid = add(heroCup, C(.05, .046, .118, 18), M.tea, 0, .012, 0, 0, 0, 0, false);
  liquid.geometry.translate(0, .059, 0);
  add(heroCup, C(.061, .055, .02, 20), M.cream, 0, .145, 0);
  add(heroCup, C(.009, .009, .17, 8), M.red, .014, .215, 0, .08, 0, -.1, false);
  heroCup.position.set(.98, 1.028, .4); heroCup.rotation.y = -.35;
  g.add(heroCup);
  // 茶流：倒茶时拉长
  const stream = add(g, C(.012, .016, .34, 8), new T.MeshStandardMaterial({ color: '#e2a544', roughness: .2, transparent: true, opacity: .85, emissive: '#b2641a', emissiveIntensity: .4 }), 1.03, 1.64, .38, 0, 0, .04, false);
  stream.geometry.translate(0, -.17, 0);
  stream.visible = false; stream.name = 'life-tea-stream';
  // 柜台前菜单立牌
  const menuTex = menuTexture('工夫茶铺', [['鸭屎香柠檬茶', '12'], ['凤凰单丛奶茶', '10'], ['甘草水果茶', '11'], ['珍珠奶茶', '9']], { bg: '#fff6e2', ink: '#2a3a33', accent: '#8a5a2b', w: 1.1, h: 1.45 });
  const board = new T.Group(); board.name = 'life-tea-menu';
  add(board, B(1.06, 1.4, .05), M.woodDark, 0, .86, 0, -.14, 0, 0);
  add(board, B(1.06, 1.4, .05), M.woodDark, 0, .86, -.42, .2, 0, 0);
  if (menuTex) add(board, new T.PlaneGeometry(.96, 1.3), new T.MeshBasicMaterial({ map: menuTex, toneMapped: false }), 0, .87, .032, -.14, 0, 0, false);
  board.position.set(-2.95, 0, 1.5); board.rotation.y = .5;
  g.add(board);
  return { group: g, shaker, heroCup, liquid, stream };
}

// ---------------- 2. 甘草水果车 ----------------
export function buildFruitCart(M: Mats) {
  const g = new T.Group(); g.name = 'life-fruit-cart';
  add(g, RB(2.5, .84, 1.06, .05), M.woodWarm, 0, .74, 0);
  for (let i = -3; i <= 3; i++) add(g, B(.05, .7, .03), M.woodDark, i * .34, .74, .535);
  add(g, RB(2.56, .06, 1.12, .02), M.woodLight, 0, 1.185, 0);
  add(g, B(2.4, .09, 1.0), M.woodDark, 0, .335, 0);
  // 玻璃展示柜
  const glassCase = new T.Group();
  add(glassCase, B(2.44, .05, 1.02), M.woodLight, 0, 1.24, 0);
  add(glassCase, B(2.44, .035, 1.02), M.steel, 0, 1.86, 0);
  for (const [w, d, x, z] of [[2.42, .03, 0, .5], [2.42, .03, 0, -.5], [.03, 1.0, 1.205, 0], [.03, 1.0, -1.205, 0]] as const) {
    add(glassCase, B(w, .6, d), M.glass, x, 1.55, z, 0, 0, 0, false);
  }
  for (const x of [-1.2, 0, 1.2]) add(glassCase, B(.05, .62, .05), M.steel, x, 1.55, .5);
  for (const x of [-1.2, 0, 1.2]) add(glassCase, B(.05, .62, .05), M.steel, x, 1.55, -.5);
  g.add(glassCase);
  // 水果格：五种潮汕甘草水果
  const fruits: [string, string, number][] = [['#e9c94f', '#d9b23a', 0], ['#d9433f', '#b8322e', 1], ['#b6d36a', '#9cbd52', 2], ['#f0a23c', '#d98a2a', 3], ['#cfe0a0', '#b8cf85', 4]];
  fruits.forEach(([color, color2, i]) => {
    const x = -0.95 + i * .475;
    add(g, B(.42, .06, .86), M.paper, x, 1.3, -.02);
    const mat = new T.MeshStandardMaterial({ color, roughness: .55 });
    const mat2 = new T.MeshStandardMaterial({ color: color2, roughness: .6 });
    for (let k = 0; k < 9; k++) {
      const px = x + ((k % 3) - 1) * .115 + (k > 5 ? .03 : 0), pz = -.02 + (Math.floor(k / 3) - 1) * .24;
      const py = 1.37 + (k > 5 ? .055 : 0);
      add(g, SP(.05, 10, 8), k % 3 === 1 ? mat2 : mat, px, py, pz, 0, 0, 0, false);
    }
  });
  // 车轮、推把与价签
  for (const x of [-.9, .9]) for (const z of [-.5, .5]) {
    add(g, C(.165, .165, .07, 20), M.dark, x, .165, z, Math.PI / 2, 0, 0);
    add(g, C(.06, .06, .08, 12), M.brass, x, .165, z, Math.PI / 2, 0, 0);
  }
  for (const s of [-1, 1]) add(g, C(.022, .022, .62, 8), M.steelDark, 1.34, 1.1, s * .3, 0, 0, -.55);
  add(g, C(.028, .028, .72, 10), M.woodDark, 1.56, 1.36, 0, Math.PI / 2, 0, 0);
  for (const [x, txt, c] of [[-.78, '甘草杨桃', '#d9822b'], [-.3, '甘草草莓', '#c7362f'], [.22, '甘草青芒', '#5f8f3a'], [.74, '甘草番石榴', '#7a9a45']] as const) {
    const t = canvasTexture(212, 96, (ctx, w, h) => {
      ctx.fillStyle = '#fff9ea'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = c; ctx.lineWidth = 6; ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = '#3a3127'; ctx.font = '700 40px "Microsoft YaHei",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(txt, w / 2, h / 2 + 2);
    });
    if (t) add(g, new T.PlaneGeometry(.3, .135), new T.MeshBasicMaterial({ map: t, toneMapped: false }), x, 1.09, .547, 0, 0, 0, false);
  }
  // 遮阳伞
  add(g, C(.03, .034, 2.75, 10), M.steel, -1.18, 1.375, -.36);
  const parasolTex = stripeTexture('#fff1d6', '#d2553a', 10);
  const parasolMat = new T.MeshStandardMaterial({ color: parasolTex ? '#ffffff' : '#d2553a', map: parasolTex, roughness: .85, side: T.DoubleSide });
  add(g, new T.ConeGeometry(1.55, .5, 10, 1, true), parasolMat, -1.18, 2.95, -.36);
  // 招牌
  add(g, B(2.08, .5, .08), M.woodDark, .25, 2.42, -.42);
  const signTex = signTexture({ title: '甘草水果', sub: '现切现拌 · 酸甜开胃', w: 2.08, h: .5, bg: '#7f3127', ink: '#ffe2a8', subInk: '#f6e3c4', edge: '#d8a45c' });
  if (signTex) add(g, new T.PlaneGeometry(1.98, .4), new T.MeshBasicMaterial({ map: signTex, toneMapped: false }), .25, 2.42, -.377, 0, 0, 0, false);
  for (const s of [-1, 1]) add(g, C(.02, .02, .56, 8), M.woodDark, .25 + s * .9, 2.08, -.42);
  const lantern = makeLantern(M, 1.13, 2.2, .38, .8);
  g.add(lantern);
  // 制作中的水果杯（店员摇杯时使用）
  const cup = new T.Group(); cup.name = 'life-fruit-cup';
  add(cup, C(.06, .046, .15, 18), M.glass, 0, .075, 0, 0, 0, 0, false);
  const fcol = ['#d9433f', '#b6d36a', '#f0a23c', '#e9c94f'];
  for (let i = 0; i < 6; i++) add(cup, SP(.028, 8, 6), new T.MeshStandardMaterial({ color: fcol[i % 4], roughness: .6 }), Math.cos(i * 1.1) * .022, .035 + (i % 3) * .038, Math.sin(i * 1.1) * .022, 0, 0, 0, false);
  cup.position.set(-.55, 1.19, .18); cup.visible = true;
  g.add(cup);
  return { group: g, cup, parasol: parasolMat };
}

// ---------------- 3. 潮味粿条档口 ----------------
export function buildNoodleStall(M: Mats) {
  const g = new T.Group(); g.name = 'life-noodle-stall';
  // 不锈钢柜台与锅灶
  add(g, B(4.8, .9, .76), M.steelDark, 0, .45, .26);
  add(g, RB(5.02, .07, .94, .025), M.steel, 0, .945, .26);
  add(g, B(4.9, .08, .04), M.woodDark, 0, .06, .64);
  for (const s of [-1, 1]) add(g, B(.09, 2.3, 2.35), M.green, s * 2.45, 1.15, -.02);
  add(g, B(4.86, 2.3, .1), M.cream, 0, 1.15, -1.16);
  add(g, B(4.86, .9, .03), M.greenSoft, 0, .5, -1.1);
  // 后墙菜单与挂帘
  const menuTex = menuTexture('潮味粿条', [['牛肉丸粿条', '15'], ['猪杂粿条', '16'], ['沙茶干粿', '14'], ['紫菜牛肉丸汤', '12']], { bg: '#fff5df', ink: '#3a2a20', accent: '#9a3324', w: 1.5, h: .92 });
  if (menuTex) add(g, new T.PlaneGeometry(1.42, .86), new T.MeshBasicMaterial({ map: menuTex, toneMapped: false }), 1.25, 1.95, -1.1, 0, 0, 0, false);
  const curtainTex = stripeTexture('#1d5a4a', '#2a7360', 8);
  add(g, B(1.5, .6, .03), new T.MeshStandardMaterial({ color: curtainTex ? '#ffffff' : '#1d5a4a', map: curtainTex, roughness: .9 }), 1.25, 1.42, -1.08);
  // 顶棚、条纹雨棚、招牌
  add(g, B(5.3, .11, 2.8), M.greenDeep, 0, 2.72, -.0);
  add(g, B(4.0, .035, .07), M.strip, 0, 2.64, .55, 0, 0, 0, false);
  const awningTex = stripeTexture('#fff0d0', '#9c3b2c', 12);
  const awningMat = new T.MeshStandardMaterial({ color: awningTex ? '#ffffff' : '#9c3b2c', map: awningTex, roughness: .85, side: T.DoubleSide });
  add(g, B(5.15, .045, .95), awningMat, 0, 2.46, 1.36, -.36, 0, 0);
  add(g, B(5.0, .74, .14), M.woodDark, 0, 3.12, .84);
  const signTex = signTexture({ title: '潮味粿条', sub: '牛肉丸 · 猪杂 · 现煮汤粉', w: 5.0, h: .74, bg: '#7c2b1f', ink: '#ffe4ad', subInk: '#f7e6c6', edge: '#e0b168' });
  if (signTex) add(g, new T.PlaneGeometry(4.84, .64), new T.MeshBasicMaterial({ map: signTex, toneMapped: false }), 0, 3.12, .914, 0, 0, 0, false);
  for (const x of [-1.5, 0, 1.5]) {
    add(g, C(.008, .008, .3, 6), M.wire, x, 2.5, .25, 0, 0, 0, false);
    add(g, SP(.058, 10, 8), M.bulb, x, 2.3, .25, 0, 0, 0, false);
  }
  // 汤锅两只与汤面
  const potAt = (x: number, r: number, h: number, z = .1) => {
    add(g, C(r, r * .94, h, 22), M.steel, x, .98 + h / 2, z);
    add(g, C(r + .025, r + .025, .035, 22, true), M.steelDark, x, .98 + h - .02, z, 0, 0, 0, false);
    add(g, C(r * .9, r * .88, .02, 20), M.soup, x, .98 + h - .05, z, 0, 0, 0, false);
    for (const s of [-1, 1]) add(g, B(.07, .03, .12), M.dark, x + s * (r + .03), .98 + h - .1, z, 0, 0, 0, false);
  };
  potAt(-1.55, .36, .36); potAt(-.72, .27, .3, .2);
  // 长柄汤勺
  add(g, C(.016, .016, .46, 8), M.steelDark, -1.38, 1.38, .2, 0, 0, -.95);
  add(g, SP(.062, 10, 8), M.steel, -1.2, 1.25, .2, 0, 0, 0, false);
  // 碗摞、牛肉丸盘、粿条、青菜、调料
  for (let i = 0; i < 5; i++) add(g, C(.105, .075, .075, 18), M.ceramic, .22, 1.02 + i * .045, .1, 0, 0, 0, false);
  add(g, B(.44, .035, .32), M.paper, .82, 1.0, .12);
  const meat = new T.MeshStandardMaterial({ color: '#9a6238', roughness: .6 });
  for (const [dx, dz, dy] of [[-.12, -.08, 0], [0, -.08, 0], [.12, -.08, 0], [-.06, .04, 0], [.06, .04, 0], [0, .04, 1]] as const) add(g, SP(.045, 10, 8), meat, .82 + dx, 1.06 + dy * .04, .12 + dz, 0, 0, 0, false);
  add(g, B(.42, .03, .3), M.paper, 1.4, 1.0, .1);
  for (let i = 0; i < 5; i++) add(g, B(.34, .012, .035), M.cream, 1.4 + (i % 2 ? .02 : -.02), 1.03 + i * .012, .04 + i * .03, 0, .12 * i, 0, false);
  add(g, C(.13, .1, .07, 16), M.ceramic, 1.95, 1.015, .18);
  const veg = new T.MeshStandardMaterial({ color: '#4c8e3e', roughness: .8 });
  for (const [dx, dz] of [[-.03, .0], [.04, .03], [0, -.04]] as const) add(g, SP(.05, 8, 6), veg, 1.95 + dx, 1.08, .18 + dz, 0, 0, 0, false);
  for (const [x, c] of [[-1.95, '#c93a2c'], [-1.8, '#a82f22']] as const) {
    add(g, C(.05, .05, .11, 12), new T.MeshStandardMaterial({ color: c, roughness: .5 }), x, 1.04, .42);
    add(g, C(.055, .055, .02, 12), M.steel, x, 1.105, .42);
  }
  // 成品碗（上碗时出现，带蒸汽）
  const hero = makeNoodleBowl(M);
  hero.name = 'life-noodle-hero';
  hero.scale.setScalar(1.25);
  hero.position.set(.35, 1.006, .42); hero.rotation.y = .4; hero.visible = false;
  g.add(hero);
  // 小菜牌
  const tagTex = canvasTexture(360, 110, (ctx, w, h) => {
    ctx.fillStyle = '#a23325'; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = '#f3d08e'; ctx.lineWidth = 5; ctx.strokeRect(7, 7, w - 14, h - 14);
    ctx.fillStyle = '#ffe9bd'; ctx.font = '700 50px "STKaiti","KaiTi","Microsoft YaHei",serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('现煮现卖 · 热气腾腾', w / 2, h / 2 + 3);
  });
  if (tagTex) add(g, new T.PlaneGeometry(1.5, .46), new T.MeshBasicMaterial({ map: tagTex, toneMapped: false }), 0, .52, .645, 0, 0, 0, false);
  return { group: g, hero };
}

// ---------------- 4. 草坪音乐角 ----------------
export function buildStage(M: Mats) {
  const g = new T.Group(); g.name = 'life-lawn-stage';
  // 草坪与木舞台（本地 +Z 朝观众，台面高 0.38）
  const lawn = add(g, RB(8.8, .06, 7.6, .03), M.turf, 0, .03, .2, 0, 0, 0, false);
  lawn.receiveShadow = true;
  for (const [w, x, z] of [[8.3, 0, -3.42], [8.3, 0, 3.82], [7.2, -4.2, .2], [7.2, 4.2, .2]] as const) add(g, B(w, .07, .12), M.stone, x, .02, z, 0, w < 8 ? 0 : 0, w < 8 ? 0 : Math.PI / 2, false);
  add(g, RB(5.5, .36, 2.9, .03), M.woodWarm, 0, .18, 1.1);
  for (let i = -2; i <= 2; i++) add(g, B(.04, .37, 2.92), M.woodDark, i * 1.1, .18, 1.1);
  add(g, B(2.4, .19, .38), M.wood, 0, .095, 2.7);
  add(g, B(5.52, .05, .06), M.woodLight, 0, .375, 2.55);
  // 背板、桁架与招牌
  add(g, B(4.9, 2.05, .08), M.greenDeep, 0, 2.22, -.52);
  const signTex = signTexture({ title: '草坪音乐角', sub: '黄昏开唱 · 潮卫之夜', w: 4.4, h: 1.45, bg: '#143d34', ink: '#ffe2a8', subInk: '#f3e3c6', edge: '#d6a85c' });
  if (signTex) {
    const sign = add(g, new T.PlaneGeometry(4.36, 1.4), new T.MeshBasicMaterial({ map: signTex, toneMapped: false }), 0, 2.3, -.47, 0, 0, 0, false);
    sign.name = 'life-stage-sign';
  }
  const blockMats = [new T.MeshStandardMaterial({ color: '#e0a64a', roughness: .7 }), new T.MeshStandardMaterial({ color: '#b6502f', roughness: .7 }), new T.MeshStandardMaterial({ color: '#2d8570', roughness: .7 }), new T.MeshStandardMaterial({ color: '#f1e2c2', roughness: .7 })];
  for (const [x, y, m] of [[-1.95, 3.05, 0], [-1.3, 3.05, 2], [-.65, 3.05, 1], [0, 3.05, 3], [.65, 3.05, 0], [1.3, 3.05, 2], [1.95, 3.05, 1], [-2.25, 2.45, 2], [2.25, 2.45, 0]] as const) {
    add(g, B(.46, .36, .1), blockMats[m], x, y, -.5);
  }
  for (const s of [-1, 1]) {
    add(g, B(.08, 4.3, .08), M.steelDark, s * 2.62, 2.15, -.58);
    add(g, C(.03, .03, 4.2, 8), M.steelDark, s * 2.62, 2.15, -.5, .62, 0, 0);
    add(g, C(.03, .03, 4.2, 8), M.steelDark, s * 2.62, 2.15, -.66, -.62, 0, 0);
  }
  add(g, B(5.4, .08, .08), M.steelDark, 0, 4.34, -.58);
  add(g, B(5.2, .05, .05), M.steelDark, 0, 4.0, -.58);
  // 舞台灯（发光面朝下）与前后灯串
  const lampMats: T.MeshStandardMaterial[] = [];
  for (const x of [-1.9, -.65, .65, 1.9]) {
    add(g, C(.07, .09, .14, 12), M.dark, x, 4.22, -.42, .5, 0, 0);
    const lm = new T.MeshStandardMaterial({ color: '#fff1cf', roughness: .4, emissive: '#ffcf80', emissiveIntensity: .8 });
    lampMats.push(lm);
    add(g, C(.062, .062, .02, 12), lm, x, 4.16, -.39, .5, 0, 0, false);
  }
  addStringBulbs(g, new T.Vector3(-2.62, 4.32, -.5), new T.Vector3(2.62, 4.32, -.5), .28, 15, M);
  addStringBulbs(g, new T.Vector3(-2.62, 3.6, -.5), new T.Vector3(-2.72, 1.25, 2.5), .35, 7, M);
  addStringBulbs(g, new T.Vector3(2.62, 3.6, -.5), new T.Vector3(2.72, 1.25, 2.5), .35, 7, M);
  // 音箱与返听
  for (const s of [-1, 1]) {
    const x = s * 3.15, z = 2.95;
    add(g, B(.62, .06, .56), M.dark, x, .03, z);
    add(g, RB(.56, .82, .46, .04), M.dark, x, .47, z);
    add(g, RB(.46, .3, .38, .04), M.dark, x, 1.05, z);
    add(g, C(.2, .2, .04, 20), M.steelDark, x, .42, z + .235, Math.PI / 2, 0, 0, false);
    add(g, C(.1, .1, .04, 16), M.steelDark, x, .78, z + .235, Math.PI / 2, 0, 0, false);
    add(g, C(.075, .075, .04, 14), M.steelDark, x, 1.06, z + .195, Math.PI / 2, 0, 0, false);
  }
  for (const s of [-1, 1]) add(g, B(.58, .24, .34), M.dark, s * 1.7, .52, 2.2, -.42, 0, 0);
  // 麦克风架 ×2 + 键盘架 + 箱鼓
  const micStand = (x: number, z: number, h: number, deck: number) => {
    add(g, C(.15, .17, .035, 16), M.dark, x, deck + .018, z);
    add(g, C(.016, .016, h, 8), M.steelDark, x, deck + h / 2, z);
    add(g, C(.024, .024, .085, 8), M.steel, x, deck + h + .01, z - .04, -1.1, 0, 0);
    const head = add(g, SP(.042, 12, 8), M.dark, x, deck + h + .05, z + .04, 0, 0, 0, false);
    head.scale.set(1, 1.15, 1.15);
    add(g, C(.012, .012, .16, 6), M.wire, x, deck + h - .1, z, 0, 0, 0, false);
  };
  // 立式麦克风的高度按校服学生的身高（约 2.05m）对齐嘴部
  micStand(.55, 2.02, 1.66, .38);
  micStand(-.95, 2.12, 1.6, .38);
  // 键盘（X 架）
  const kx = -2.0, kz = 1.28;
  add(g, B(.05, 1.08, .05), M.steelDark, kx, .38 + .52, kz - .16, .32, 0, 0);
  add(g, B(.05, 1.08, .05), M.steelDark, kx, .38 + .52, kz - .16, -.32, 0, 0);
  add(g, B(.05, 1.08, .05), M.steelDark, kx, .38 + .52, kz + .16, .32, 0, 0);
  add(g, B(.05, 1.08, .05), M.steelDark, kx, .38 + .52, kz + .16, -.32, 0, 0);
  add(g, RB(1.24, .085, .34, .02), M.dark, kx, .38 + .93, kz);
  add(g, B(1.12, .02, .13), M.cream, kx, .38 + .985, kz + .07, 0, 0, 0, false);
  add(g, B(.94, .02, .12), M.greenSoft, kx, .38 + .995, kz - .09, 0, 0, 0, false);
  // 箱鼓
  add(g, RB(.36, .46, .32, .03), M.woodWarm, 1.95, .38 + .23, 1.05);
  add(g, B(.3, .05, .28), M.woodDark, 1.95, .38 + .475, 1.05);
  // 舞台前沿灯带
  add(g, B(5.3, .03, .04), M.strip, 0, .34, 2.56, 0, 0, 0, false);
  // 气球与立牌：草坪边缘的装饰
  const balloonMats = ['#e7a64a', '#c65a3a', '#2f8570', '#f2e2c0'].map(c => new T.MeshStandardMaterial({ color: c, roughness: .35 }));
  for (const [x, z, i] of [[-3.6, 2.6, 0], [-3.35, 2.95, 1], [-3.85, 3.0, 2], [3.6, 2.6, 1], [3.9, 2.95, 0], [3.35, 3.0, 3]] as const) {
    add(g, C(.01, .01, .9 + i * .08, 6), M.wire, x, .5, z, 0, 0, 0, false);
    add(g, SP(.22, 14, 10), balloonMats[i], x, 1.0 + i * .08, z, 0, 0, 0, false).scale.y = 1.18;
  }
  // 观众开唱点：发光圆环与立式麦克风
  const ring = new T.Mesh(new T.RingGeometry(.62, .74, 48), M.ring);
  ring.rotation.x = -Math.PI / 2; ring.position.set(0, .068, 3.55); ring.name = 'life-stage-ring';
  g.add(ring);
  add(g, C(.045, .05, .02, 20), M.steel, 0, .07, 3.55);
  add(g, C(.016, .016, 1.9, 8), M.steelDark, 0, 1.018, 3.55);
  add(g, SP(.048, 12, 8), M.dark, 0, 2.0, 3.47, .32, 0, 0, false);
  add(g, C(.03, .03, .05, 10), M.brass, 0, 1.93, 3.52, .32, 0, 0, false);
  return { group: g, ring, lampMats, lawn };
}
