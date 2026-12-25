/**
 * 第二饭堂 · 华姐餐厅（canteen-2 室内专属内容）
 *
 * 来源：用户提供的两段实拍视频
 *  - 外景（10s）：夜间第二食堂弧形二层玻璃上的「第二食堂」书法字、通透玻璃门厅、
 *    门前台阶、蓝色射灯，以及红色竖幅「食堂烟火气 治愈所有小情绪！/ Save food. Clean Plate Campaign」；
 *  - 内景（18s）：华姐 HUAJIE 红格纹发光灯箱 + 蓝色菜单屏 + 不锈钢自选餐台、
 *    蓝色标语墙「胃满了 心就暖了」、大理石纹圆桌与木色温莎椅 / 灰色软包椅、
 *    浅绿包柱、深色喇叭形柱、波纹格栅吊顶与筒灯。
 *
 * 纯程序化几何 + Canvas 贴图，与 life-street-parts.ts 同一套材质助手；
 * 所有子对象直接使用世界坐标，便于 canteen-halls.ts 的室内判定与测试断言。
 */
import * as T from 'three';
import type { CanteenId } from './canteen-halls';
import {
  add, B, C, SP, signTexture, menuTexture, stripeTexture, type Mats,
} from './life-street-parts';

export const HUAJIE_CANTEEN_ID: CanteenId = 'canteen-2';
export const HUAJIE_NAME = '华姐餐厅';
export const HUAJIE_LATIN = 'HUAJIE';
export const HUAJIE_SLOGAN = '胃满了 心就暖了';
export const HUAJIE_CAMPAIGN = '食堂烟火气 治愈所有小情绪！';
export const HUAJIE_CAMPAIGN_EN = 'Save food. Clean Plate Campaign';
export const HUAJIE_NOTE = '第二饭堂 · 华姐餐厅（实拍视频参考）';

export interface HuajieFeature { id: string; name: string; tag: string; desc: string }

/** 视频里可确认的环境要素（不臆造具体菜名与价格）。 */
export const HUAJIE_FEATURES: readonly HuajieFeature[] = [
  { id: 'sign', name: '华姐 HUAJIE 灯箱', tag: '红格纹 + 发光字', desc: '档口上方红色格纹底板、白色发光「华姐 HUAJIE」与蓝色菜单灯箱' },
  { id: 'line', name: '自选餐线', tag: '不锈钢保温台', desc: '一整排不锈钢保温餐台与亮灯菜单屏，现选现取' },
  { id: 'slogan', name: '蓝色标语墙', tag: '胃满了 心就暖了', desc: '蓝色墙面配绿叶红花与一碗饭卡通，是华姐餐厅的标志背景' },
  { id: 'seats', name: '就餐区', tag: '圆桌 + 木椅 / 软包椅', desc: '大理石纹圆桌、木色温莎椅与灰色软包椅，浅绿包柱与格栅吊顶' },
  { id: 'poster', name: '光盘行动竖幅', tag: '食堂烟火气', desc: '「食堂烟火气 治愈所有小情绪！」红色竖幅，Save food. Clean Plate Campaign' },
  { id: 'facade', name: '第二食堂夜景', tag: '弧形玻璃 + 蓝射灯', desc: '二层弧形玻璃上的「第二食堂」书法字、通透门厅与门前台阶' },
];

/** 三维组：挂在 life-street.group 下，坐标即世界坐标，室内地面 y=0.24。 */
export interface HuajieRestaurant { group: T.Group; dispose: () => void }

export function buildHuajieRestaurant(M: Mats): HuajieRestaurant {
  const group = new T.Group();
  group.name = 'life-huajie-restaurant';
  const FLOOR = .24;
  const textures: (T.Texture | null)[] = [];
  const emissive = (tex: T.Texture, intensity = .34) => new T.MeshStandardMaterial({
    map: tex, roughness: .82, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: intensity, side: T.DoubleSide,
  });
  const tex = (style: Parameters<typeof signTexture>[0]) => {
    const t = signTexture(style); textures.push(t); return t;
  };
  const putSign = (parent: T.Object3D, name: string, texture: T.CanvasTexture | null, w: number, h: number, x: number, y: number, z: number, ry = 0) => {
    if (!texture) return null;
    const mesh = add(parent, new T.PlaneGeometry(w, h), emissive(texture), x, y, z, 0, ry, 0, false);
    mesh.name = name;
    return mesh;
  };

  // -------- 1. 华姐档口：红格纹灯箱 + 蓝色菜单屏 + 不锈钢自选餐台 --------
  const stall = new T.Group(); stall.name = 'life-huajie-stall';
  stall.position.set(246, FLOOR, -336.8);
  stall.rotation.y = Math.PI; // 靠北墙，正面朝 −Z（大厅方向），与潮味粿条档口一致
  const stripe = stripeTexture('#b6342a', '#8f2820', 14); textures.push(stripe);
  const backMat = stripe ? new T.MeshStandardMaterial({ map: stripe, roughness: .78, emissive: '#5c140f', emissiveIntensity: .22 }) : M.red;
  add(stall, B(9.4, 2.9, .16), M.woodDark, 0, 2.35, -.22);
  const back = add(stall, B(9.1, 1.35, .06), backMat, 0, 3.05, -.12, 0, 0, 0, false);
  back.name = 'life-huajie-stall-back';
  const nameTex = tex({ title: '华姐', sub: 'HUAJIE 餐厅', w: 3.5, h: .9, bg: '#b6342a', ink: '#fff3dc', subInk: '#ffe4ad' });
  putSign(stall, 'life-huajie-stall-sign', nameTex, 3.5, .9, -2.4, 3.05, -.07);
  const menuTex = tex({ title: '自选餐线', sub: '现选现取 · 热菜例汤', w: 4.4, h: .82, bg: '#1b4f8f', ink: '#eaf4ff', subInk: '#bfe2ff' });
  putSign(stall, 'life-huajie-menu-screen', menuTex, 4.4, .82, 1.9, 3.05, -.07);
  const rows: [string, string][] = [['自选热菜', '现炒'], ['例汤', '热'], ['套餐', '实惠']];
  const boardTex = menuTexture('今日供应', rows, { bg: '#143d34', ink: '#f4e6c8', accent: '#ffd98f', w: 1.5, h: 1.7 });
  textures.push(boardTex);
  putSign(stall, 'life-huajie-menu-board', boardTex, 1.5, 1.7, -3.6, 1.72, -.06);
  // 不锈钢保温餐台 + 圆形保温盆
  add(stall, B(8.6, .12, 1.0), M.steel, 0, 1.08, .42);
  add(stall, B(8.6, .96, .9), M.steelDark, 0, .6, .42);
  for (let i = 0; i < 7; i++) {
    const x = -3.6 + i * 1.2;
    add(stall, C(.42, .42, .1, 14), M.steel, x, 1.17, .42);
    add(stall, C(.36, .36, .02, 14), M.cream, x, 1.23, .42, 0, 0, 0, false);
  }
  // 档口上方波纹格栅吊顶与筒灯
  for (let i = 0; i < 28; i++) add(stall, B(9.1, .035, .035), M.woodDark, 0, 4.24, -.9 + i * .075, 0, 0, 0, false);
  for (const x of [-3.4, 0, 3.4]) add(stall, C(.13, .13, .05, 10), M.strip, x, 4.19, .2, 0, 0, 0, false);
  group.add(stall);

  // -------- 2. 蓝色标语墙「胃满了 心就暖了」 --------
  const wall = new T.Group(); wall.name = 'life-huajie-slogan-wall';
  wall.position.set(270.7, FLOOR, -352); wall.rotation.y = -Math.PI / 2; // 贴东墙，面向 -X（大厅）
  add(wall, B(7.2, 2.15, .14), M.greenPale, 0, 1.9, 0);
  const blue = new T.MeshStandardMaterial({ color: '#1a63b8', roughness: .8 });
  const panel = add(wall, B(6.9, 1.42, .04), blue, 0, 2.18, .09, 0, 0, 0, false);
  panel.name = 'life-huajie-slogan-blue';
  const sloganTex = tex({ title: HUAJIE_SLOGAN, sub: HUAJIE_NOTE, w: 6.6, h: 1.34, bg: '#1a63b8', ink: '#f2f7ff', subInk: '#cfe3ff' });
  putSign(wall, 'life-huajie-slogan-text', sloganTex, 6.6, 1.34, 0, 2.18, .12);
  // 绿叶 / 红花 / 一碗饭卡通（几何化还原）
  for (let i = 0; i < 4; i++) {
    const leaf = add(wall, SP(.16, 8, 6), M.greenSoft, -3.0 + i * .09, 1.55 + i * .28, .14, 0, 0, .5, false);
    leaf.scale.set(1.5, .55, .3);
  }
  add(wall, SP(.2, 12, 8), M.red, -2.25, 1.9, .14, 0, 0, 0, false).scale.set(1, 1, .25);
  add(wall, C(.25, .21, .1, 14), M.ceramic, 2.75, 2.5, .14, Math.PI / 2, 0, 0, false);
  group.add(wall);

  // -------- 3. 就餐区：大理石圆桌 + 木温莎椅 / 灰软包椅 --------
  const seats = new T.Group(); seats.name = 'life-huajie-tables';
  const chairMat = new T.MeshStandardMaterial({ color: '#8a6a45', roughness: .82 });
  const softMat = new T.MeshStandardMaterial({ color: '#8d9290', roughness: .9 });
  const marble = new T.MeshStandardMaterial({ color: '#e9ece9', roughness: .42, metalness: .04 });
  const tableAt = (x: number, z: number, soft = false) => {
    const g = new T.Group(); g.position.set(x, FLOOR, z);
    add(g, C(1.02, 1.02, .09, 20), marble, 0, .76, 0);
    add(g, C(.075, .1, .72, 10), M.woodWarm, 0, .38, 0);
    add(g, C(.38, .38, .05, 14), M.steelDark, 0, .04, 0);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + .4;
      const cx = Math.cos(a) * 1.55, cz = Math.sin(a) * 1.55;
      const c = new T.Group(); c.position.set(cx, 0, cz); c.rotation.y = -a + Math.PI / 2;
      add(c, B(.52, .07, .5), soft ? softMat : chairMat, 0, .46, 0);
      add(c, B(.52, .62, .08), soft ? softMat : chairMat, 0, .78, -.22, -.12, 0, 0, false);
      for (const sx of [-.2, .2]) for (const sz of [-.18, .18]) add(c, B(.05, .44, .05), soft ? M.steelDark : chairMat, sx, .22, sz);
      g.add(c);
    }
    seats.add(g);
  };
  for (const [x, z, soft] of [[236, -348, false], [236, -357, true], [244, -348, false], [248, -363, true], [232, -365, false]] as [number, number, boolean][]) tableAt(x, z, soft);
  // 浅绿包柱与深色喇叭形柱
  const pillars = new T.Group(); pillars.name = 'life-huajie-pillars';
  for (const [x, z] of [[240, -344], [255, -344], [240, -368]]) {
    add(pillars, C(.44, .44, 4.2, 14), M.greenPale, x, FLOOR + 2.1, z);
    add(pillars, C(.5, .5, .12, 14), M.steelDark, x, FLOOR + .06, z);
  }
  for (const [x, z] of [[228, -352], [262, -344]]) {
    add(pillars, C(.34, .95, 4.2, 14, true), M.woodDark, x, FLOOR + 2.1, z);
    for (let i = 0; i < 12; i++) add(pillars, B(.06, 4.2, .06), M.woodWarm, x + Math.cos(i * Math.PI / 6) * .5, FLOOR + 2.1, z + Math.sin(i * Math.PI / 6) * .5, 0, 0, 0, false);
  }
  group.add(seats, pillars);

  // -------- 4. 光盘行动竖幅（西立面前，靠近第二食堂入口） --------
  const poster = new T.Group(); poster.name = 'life-huajie-campaign-poster';
  poster.position.set(208.25, FLOOR, -366.2); poster.rotation.y = -Math.PI / 2; // 面向 -X（到站镜头）
  add(poster, B(1.5, 3.3, .1), M.red, 0, 1.75, 0);
  const posterTex = tex({ title: HUAJIE_CAMPAIGN, sub: HUAJIE_CAMPAIGN_EN, w: 1.34, h: 3.05, bg: '#8f2820', ink: '#ffe9d0', subInk: '#f0c9a6' });
  putSign(poster, 'life-huajie-campaign-text', posterTex, 1.34, 3.05, 0, 1.75, .06);
  group.add(poster);

  return {
    group,
    dispose() { for (const t of textures) t?.dispose(); },
  };
}
