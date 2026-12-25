import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { DormMaterials } from './textures';
import {
  box, createBook, createCardboardBox, createChair, createClothBlob, createCooker, createDoorHandle,
  createDumbbell, createHelmet, createJar, createOrangeBottle, createPaperSheet, createRedTin, createRoundFan,
  createSmallBottle, createSpray, createSuitcase, createTealBoard, createYellowCloth, cyl, rbox, shadowAll, tubeBetween,
} from './props';

export const ROOM = Object.freeze({ halfW: 1.8, halfL: 3.0, height: 3.12, eye: 1.58 });

export interface Collider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export type HotspotId = 'wardrobe' | 'balcony' | 'light' | 'helmet' | 'desk';

export interface HotspotDef {
  id: HotspotId;
  label: string;
  position: THREE.Vector3;
}

export type RoomMood = 'day' | 'dusk';

export interface DormRoomHandle {
  group: THREE.Group;
  colliders: Collider[];
  hotspots: Record<HotspotId, HotspotDef>;
  setWardrobeOpen(open: boolean): void;
  setBalconyOpen(open: boolean): void;
  setLightOn(on: boolean): void;
  setMood(mood: RoomMood): void;
  update(dt: number, elapsed: number): void;
  readonly wardrobeOpen: boolean;
  readonly balconyOpen: boolean;
  readonly lightOn: boolean;
  readonly mood: RoomMood;
}

type BeddingStyle = 'navy' | 'blue' | 'grey' | 'plaid';
type DeskStyle = 'clutter' | 'study' | 'sleepy' | 'messy';

interface LoftOptions {
  side: 1 | -1;
  centerZ: number;
  ladderSign: 1 | -1;
  bedding: BeddingStyle;
  deskStyle: DeskStyle;
  yellow?: boolean;
  helmet?: boolean;
  duffel?: boolean;
}

interface BuiltLoft {
  group: THREE.Group;
  deskC: number;
}

const EYE = ROOM.eye;

function add(parent: THREE.Object3D, object: THREE.Object3D, x = 0, y = 0, z = 0, ry = 0) {
  object.position.set(x, y, z);
  object.rotation.y = ry;
  parent.add(object);
  return object;
}

/* ------------------------------------------------------------------ */
/*  上床下桌模块（以右侧墙、墙在 local x=0、房间在 local -x 为基准）     */
/* ------------------------------------------------------------------ */

function roundedRectShape(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** 桌面板：浅木纹、封边圆角，靠走道一侧带一个内凹的弧形膝位 */
function createDeskTopGeometry(deskC: number, ladderSign: 1 | -1, mats: DormMaterials) {
  const W = 1.56;
  const zLow = deskC - W / 2;
  const zHigh = deskC + W / 2;
  const xWall = -0.04;
  const xFront = -0.675;
  const r = 0.035;
  const notchHalf = 0.27;
  const notchDepth = 0.145;
  // Shape 在 XY 平面绘制，y = -worldZ；随后 rotateX(-90°) 放平，挤出厚度沿 +Y。
  const P = (x: number, z: number): [number, number] => [x, -z];
  const shape = new THREE.Shape();
  const c = deskC - ladderSign * 0.04;
  shape.moveTo(...P(xWall, zLow + r));
  shape.quadraticCurveTo(...P(xWall, zLow), ...P(xWall - r, zLow));
  shape.lineTo(...P(xFront + r, zLow));
  shape.quadraticCurveTo(...P(xFront, zLow), ...P(xFront, zLow + r));
  shape.lineTo(...P(xFront, c - notchHalf));
  shape.quadraticCurveTo(...P(xFront + notchDepth, c), ...P(xFront, c + notchHalf));
  shape.lineTo(...P(xFront, zHigh - r));
  shape.quadraticCurveTo(...P(xFront, zHigh), ...P(xFront + r, zHigh));
  shape.lineTo(...P(xWall + r, zHigh));
  shape.quadraticCurveTo(...P(xWall, zHigh), ...P(xWall, zHigh - r));
  shape.closePath();
  const thickness = 0.036;
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 14,
  });
  geometry.rotateX(-Math.PI / 2);
  // 挤出后 y 范围约 0..0.036；封边做成更亮的米白细边，下面叠一层略大的浅木色板
  const edgeMat = mats.cream;
  const topMat = mats.oak;
  return { geometry, edgeMat, topMat, thickness };
}

function createDesk(m: DormMaterials, deskC: number, ladderSign: 1 | -1) {
  const g = new THREE.Group();
  g.name = 'desk';
  const { geometry, edgeMat, topMat, thickness } = createDeskTopGeometry(deskC, ladderSign, m);
  // 白色封边层：稍大一圈、较薄
  const edgeGeom = geometry.clone();
  edgeGeom.translate(-0.355, 0, -deskC);
  edgeGeom.scale(1.045, 1, 1.035);
  edgeGeom.translate(0.355, 0, deskC);
  const edge = new THREE.Mesh(edgeGeom, edgeMat);
  edge.position.y = 0.735;
  edge.castShadow = true;
  edge.receiveShadow = true;
  g.add(edge);
  const top = new THREE.Mesh(geometry, topMat);
  top.position.y = 0.742;
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);
  const topY = 0.742 + thickness + 0.004;
  // 桌下抽屉柜（靠内侧墙，朝走道开门）
  const pedZ = deskC - ladderSign * 0.5;
  const pedW = 0.42;
  const pedD = 0.5;
  const pedH = 0.665;
  const pedestal = rbox(pedD, pedH, pedW, 0.014, m.cabinet, 3);
  pedestal.position.set(-0.045 - pedD / 2, 0.06 + pedH / 2, pedZ);
  g.add(pedestal);
  // 抽屉缝与拉手
  for (let i = 0; i < 3; i++) {
    const dy = 0.168 + i * 0.205;
    const front = rbox(0.018, 0.175, pedW - 0.04, 0.012, m.cream, 3);
    front.position.set(-0.045 - pedD - 0.004, dy, pedZ);
    g.add(front);
    const pull = rbox(0.018, 0.014, 0.09, 0.006, m.chrome, 2);
    pull.position.set(-0.045 - pedD - 0.02, dy + 0.03, pedZ);
    g.add(pull);
  }
  // 前支腿
  const legZ = deskC + ladderSign * 0.66;
  g.add(add(g, box(0.032, 0.7, 0.032, m.cream), -0.635, 0.36, legZ));
  g.add(add(g, box(0.032, 0.7, 0.032, m.cream), -0.635, 0.36, deskC - ladderSign * 0.02));
  // 走道侧挡板（桌下挡脚板）
  const apron = box(0.022, 0.16, 1.46, m.cabinet);
  apron.position.set(-0.628, 0.68, deskC);
  g.add(apron);
  return { group: g, topY };
}

/** 书桌上方的米白多格书架（靠墙立面，开口朝走道） */
function createShelf(m: DormMaterials, deskC: number, ladderSign: 1 | -1) {
  const g = new THREE.Group();
  g.name = 'shelf';
  const zc = deskC - ladderSign * 0.08;
  const width = 1.32;
  const depth = 0.3;
  const y0 = 0.882;
  const boardY = [0.872, 1.142, 1.412, 1.69];
  const thick = 0.024;
  // 两侧立板
  for (const side of [-1, 1]) {
    const panel = rbox(depth, boardY[3] - boardY[0] + 0.06, 0.026, 0.008, m.cabinet, 2);
    panel.position.set(-0.045 - depth / 2, (boardY[0] + boardY[3]) / 2, zc + side * (width / 2));
    g.add(panel);
  }
  // 背板
  const back = box(0.018, 0.86, width + 0.02, m.creamSoft);
  back.position.set(-0.032, 1.295, zc);
  g.add(back);
  // 层板
  for (const y of boardY) {
    const board = rbox(depth + 0.012, thick, width, 0.008, m.cabinet, 2);
    board.position.set(-0.045 - depth / 2, y, zc);
    g.add(board);
  }
  // 竖向分隔：底层 3 格，中层 2 格
  for (const z of [zc - 0.22, zc + 0.22]) {
    const div = box(depth - 0.028, boardY[1] - boardY[0] - 0.02, 0.022, m.cabinet);
    div.position.set(-0.045 - depth / 2, (boardY[0] + boardY[1]) / 2, z);
    g.add(div);
  }
  const divMid = box(depth - 0.028, boardY[2] - boardY[1] - 0.02, 0.022, m.cabinet);
  divMid.position.set(-0.045 - depth / 2, (boardY[1] + boardY[2]) / 2, zc);
  g.add(divMid);
  // 层板前沿的细压条
  for (const y of boardY.slice(1)) {
    const lip = box(0.012, 0.016, width, m.cream);
    lip.position.set(-0.045 - depth - 0.004, y, zc);
    g.add(lip);
  }
  return { group: g, zc, shelfY: [boardY[0] + thick / 2, boardY[1] + thick / 2, boardY[2] + thick / 2] };
}

function decorateShelf(m: DormMaterials, shelf: THREE.Group, style: DeskStyle, zc: number, ys: number[], ladderSign: 1 | -1) {
  const x = -0.19;
  const add = (obj: THREE.Object3D, y: number, z: number, ry = 0) => {
    obj.position.set(x, y, z);
    obj.rotation.y = ry;
    shelf.add(obj);
    return obj;
  };
  const [b0, b1, b2] = ys;
  if (style === 'clutter') {
    // 顶层：红色圆罐、白色哑铃、白色小电饭煲（对齐视频 02.67s 的画面）
    add(createRedTin(m), b2 + 0.002, zc - 0.4, 0.08);
    add(createDumbbell(m), b2 + 0.002, zc - 0.04, 0.35);
    add(createCooker(m), b2 + 0.002, zc + 0.4, -0.25);
    // 中层：玻璃罐、红色盒子、喷雾瓶
    add(createJar(m, m.red), b1 + 0.002, zc - 0.47);
    add(createJar(m, m.gold), b1 + 0.002, zc - 0.33);
    add(createSpray(m, m.bluePlastic), b1 + 0.002, zc + 0.38, 0.2);
    add(createSpray(m, m.clothWhite), b1 + 0.002, zc + 0.49, -0.15);
    const redBox = rbox(0.14, 0.075, 0.19, 0.012, m.red, 2);
    add(redBox, b1 + 0.04, zc + 0.0, 0.12);
    const bowl = cyl(0.036, 0.028, 0.055, m.clothDark, 14);
    add(bowl, b1 + 0.03, zc - 0.1, 0);
    // 底层：书、纸、白色衣物/袋子
    const book1 = add(createBook(m, m.red, 0.16, 0.03, 0.22), b0 + 0.002, zc + 0.37, 0.15);
    book1.rotation.z = Math.PI / 2;
    book1.position.y = b0 + 0.075;
    const book2 = add(createBook(m, m.greenBox, 0.16, 0.026, 0.22), b0 + 0.05, zc + 0.46, -0.25);
    book2.rotation.z = Math.PI / 2;
    const pile = rbox(0.2, 0.08, 0.22, 0.025, m.clothWhite, 3);
    add(pile, b0 + 0.042, zc + 0.0, -0.12);
    const bag = createClothBlob(m, m.clothWhite, 0.11, 0.13, 0.13, 3);
    add(bag, b0 + 0.11, zc - 0.38, 0.2);
    // 白色袋子挂在层板边
    const strap = rbox(0.03, 0.1, 0.035, 0.01, m.clothWhite, 2);
    add(strap, b0 - 0.05, zc - 0.25, 0);
  } else if (style === 'study') {
    add(createJar(m, m.red), b2 + 0.002, zc - 0.42);
    add(createBook(m, m.bluePlastic, 0.17, 0.028, 0.23), b2 + 0.055, zc + 0.32, 0.12).rotation.z = Math.PI / 2;
    add(createCooker(m), b1 + 0.002, zc + 0.35, 0.2);
    add(createSpray(m, m.clothWhite), b1 + 0.002, zc - 0.35, 0.3);
    add(createSmallBottle(m, m.red, m.paper), b1 + 0.002, zc - 0.16);
    const blob = createClothBlob(m, m.clothDark, 0.14, 0.1, 0.16, 7);
    add(blob, b0 + 0.09, zc + 0.06, 0);
    add(createBook(m, m.red, 0.16, 0.026, 0.21), b0 + 0.02, zc - 0.36, -0.2);
  } else if (style === 'sleepy') {
    add(createJar(m, m.gold), b2 + 0.002, zc + 0.38);
    add(createJar(m, m.red), b2 + 0.002, zc + 0.24);
    add(createBook(m, m.red, 0.17, 0.03, 0.24), b1 + 0.03, zc - 0.34, 0.15);
    const blob = createClothBlob(m, m.pink, 0.15, 0.1, 0.18, 4);
    add(blob, b1 + 0.08, zc + 0.3, 0.1);
    add(createSpray(m, m.paper), b0 + 0.002, zc + 0.36, 0.25);
    const pile = rbox(0.18, 0.07, 0.22, 0.02, m.clothWhite, 3);
    add(pile, b0 + 0.038, zc - 0.36, 0.1);
  } else {
    add(createRedTin(m), b2 + 0.002, zc - 0.32, 0.2);
    add(createSpray(m, m.bluePlastic), b2 + 0.002, zc + 0.35, -0.2);
    add(createDumbbell(m), b1 + 0.002, zc + 0.32, -0.3);
    add(createJar(m, m.red), b1 + 0.002, zc - 0.28);
    const blob = createClothBlob(m, m.clothWhite, 0.14, 0.11, 0.16, 9);
    add(blob, b0 + 0.09, zc - 0.36, 0.2);
    add(createBook(m, m.greenBox, 0.16, 0.028, 0.22), b0 + 0.016, zc + 0.34, 0.4);
  }
  // 顶层靠墙再压一点杂物，让顶层与吊顶之间不空
  if (style === 'clutter' || style === 'messy') {
    const boxTop = rbox(0.2, 0.1, 0.26, 0.02, m.creamSoft, 2);
    add(boxTop, 1.702 + 0.05, zc - 0.32, 0.1);
  }
  void ladderSign;
}

function decorateDesk(m: DormMaterials, group: THREE.Group, deskC: number, style: DeskStyle, ladderSign: 1 | -1, topY: number) {
  const add = (obj: THREE.Object3D, x: number, z: number, ry = 0, dy = 0) => {
    obj.position.set(x, topY + dy, z);
    obj.rotation.y = ry;
    group.add(obj);
    return obj;
  };
  const seedR = (() => {
    let s = style === 'clutter' ? 27 : style === 'study' ? 41 : style === 'sleepy' ? 67 : 89;
    return () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  })();

  if (style === 'clutter') {
    // 散落草稿纸
    for (let i = 0; i < 7; i++) {
      const paper = createPaperSheet(m, 0.17 + seedR() * 0.07, 0.24 + seedR() * 0.05);
      paper.position.set(-0.28 - seedR() * 0.24, topY + 0.003 + i * 0.0022, deskC + 0.12 + seedR() * 0.56);
      paper.rotation.y = (seedR() - 0.5) * 0.9;
      group.add(paper);
    }
    // 红皮本子和白纸册
    const red = add(createBook(m, m.red, 0.19, 0.034, 0.26), -0.5, deskC + 0.38, 0.32);
    red.rotation.z = 0;
    add(createBook(m, m.paper, 0.18, 0.024, 0.25), -0.36, deskC + 0.24, -0.22);
    // 橘子汽水与小红盖饮料
    add(createOrangeBottle(m), -0.56, deskC + 0.1, 0.3);
    add(createSmallBottle(m, m.red, m.orangeLiquid), -0.32, deskC + 0.02, -0.2);
    add(createJar(m, m.red), -0.15, deskC + 0.52, 0.05);
    // 圆形木团扇
    const fan = add(createRoundFan(m), -0.45, deskC - 0.14, -0.35);
    fan.rotation.z = 0.02;
    // 绿色抽纸盒、黑色杯子、手机、笔
    add(rbox(0.105, 0.06, 0.19, 0.018, m.greenBox, 3), -0.28, deskC - 0.36, 0.25);
    add(cyl(0.042, 0.036, 0.095, m.clothDark, 18), -0.57, deskC + 0.6, 0);
    const phone = add(rbox(0.075, 0.012, 0.152, 0.012, m.black, 3), -0.36, deskC + 0.6, 0.5);
    phone.rotation.x = 0;
    add(rbox(0.012, 0.012, 0.14, 0.006, m.bluePlastic, 2), -0.42, deskC + 0.45, 0.8);
    add(rbox(0.13, 0.05, 0.1, 0.018, m.paper, 2), -0.12, deskC - 0.5, -0.2);
  } else if (style === 'study') {
    for (let i = 0; i < 3; i++) {
      const paper = createPaperSheet(m, 0.2, 0.27);
      paper.position.set(-0.38 + i * 0.02, topY + 0.003 + i * 0.002, deskC - 0.05 + i * 0.15);
      paper.rotation.y = -0.2 + i * 0.16;
      group.add(paper);
    }
    add(createBook(m, m.bluePlastic, 0.19, 0.035, 0.26), -0.5, deskC + 0.36, 0.18);
    add(createBook(m, m.red, 0.18, 0.028, 0.25), -0.49, deskC + 0.35, 0.26, 0.036);
    add(createOrangeBottle(m), -0.22, deskC + 0.56, 0.4);
    add(cyl(0.04, 0.035, 0.09, m.paper, 18), -0.57, deskC + 0.05, 0);
    add(rbox(0.1, 0.06, 0.17, 0.015, m.creamSoft, 2), -0.18, deskC - 0.3, -0.2);
    add(createRoundFan(m), -0.44, deskC - 0.28, 0.5);
  } else if (style === 'sleepy') {
    add(createOrangeBottle(m), -0.5, deskC - 0.46, 0.2);
    add(createJar(m, m.gold), -0.3, deskC - 0.52, 0.1);
    add(rbox(0.19, 0.03, 0.25, 0.015, m.paper, 3), -0.41, deskC + 0.28, 0.2);
    add(rbox(0.11, 0.07, 0.16, 0.04, m.pink, 4), -0.26, deskC + 0.02, -0.25);
    add(createRoundFan(m), -0.54, deskC + 0.52, 0.9);
    add(cyl(0.035, 0.03, 0.085, m.greenBox, 16), -0.17, deskC + 0.62, 0);
  } else {
    for (let i = 0; i < 4; i++) {
      const paper = createPaperSheet(m, 0.19, 0.26);
      paper.position.set(-0.4 + seedR() * 0.18, topY + 0.003 + i * 0.002, deskC + 0.05 + seedR() * 0.4);
      paper.rotation.y = (seedR() - 0.5) * 1.1;
      group.add(paper);
    }
    add(createBook(m, m.greenBox, 0.18, 0.03, 0.25), -0.46, deskC - 0.32, -0.4);
    add(createOrangeBottle(m), -0.24, deskC + 0.4, 0.4);
    add(rbox(0.12, 0.055, 0.17, 0.02, m.redLabel, 3), -0.52, deskC + 0.42, 0.1);
    add(createRoundFan(m), -0.45, deskC + 0.1, 0.2);
    add(cyl(0.036, 0.03, 0.085, m.clothWhite, 16), -0.58, deskC - 0.44, 0);
  }
  void ladderSign;
}

function decorateBed(m: DormMaterials, g: THREE.Group, opts: LoftOptions, xMid: number, z: number, mattressTop: number) {
  const sign = opts.ladderSign;
  const duvetMap: Record<BeddingStyle, THREE.Material> = {
    navy: m.duvetNavy,
    blue: m.duvetBlue,
    grey: m.duvetGrey,
    plaid: m.duvetPlaid,
  };
  const duvetMat = duvetMap[opts.bedding];
  // 床垫 & 床单
  const mattress = rbox(0.86, 0.14, 1.96, 0.045, m.sheet, 4);
  mattress.position.set(xMid, mattressTop + 0.07, z);
  g.add(mattress);
  const sheet = rbox(0.87, 0.035, 1.72, 0.03, m.pillow, 3);
  sheet.position.set(xMid, mattressTop + 0.145, z + sign * 0.12);
  g.add(sheet);
  // 被子：覆盖脚部三分之二
  const duvetZ = z + sign * 0.27;
  const duvet = rbox(0.9, 0.115, 1.22, 0.055, duvetMat, 4);
  duvet.position.set(xMid, mattressTop + 0.19, duvetZ);
  duvet.rotation.y = sign * 0.012;
  g.add(duvet);
  // 被子外侧垂边（朝走道）
  const drape = rbox(0.045, 0.3, 1.14, 0.02, duvetMat, 2);
  drape.position.set(xMid - 0.45, mattressTop + 0.05, duvetZ);
  g.add(drape);
  // 被子翻折的浅色被头
  const fold = rbox(0.88, 0.05, 0.18, 0.025, m.pillow, 3);
  fold.position.set(xMid, mattressTop + 0.25, duvetZ - sign * 0.58);
  g.add(fold);
  // 枕头（在靠墙的非梯子一端）
  const pillow = rbox(0.54, 0.105, 0.33, 0.05, opts.bedding === 'grey' ? m.duvetBlue : m.pillow, 4);
  pillow.position.set(xMid - 0.02, mattressTop + 0.2, z - sign * 0.64);
  pillow.rotation.y = sign * 0.04;
  pillow.rotation.z = 0.02;
  g.add(pillow);
  if (opts.bedding === 'navy' || opts.bedding === 'plaid') {
    const bluePillow = rbox(0.36, 0.07, 0.22, 0.03, m.duvetBlue, 3);
    bluePillow.position.set(xMid + 0.09, mattressTop + 0.27, z - sign * 0.61);
    bluePillow.rotation.y = -0.18;
    g.add(bluePillow);
  }
  // 脚头叠起来的小毯子
  if (opts.bedding !== 'grey') {
    const folded = rbox(0.72, 0.06, 0.25, 0.025, opts.bedding === 'plaid' ? m.duvetGrey : m.duvetBlue, 3);
    folded.position.set(xMid + 0.03, mattressTop + 0.265, z + sign * 0.75);
    folded.rotation.y = sign * -0.02;
    g.add(folded);
  }
}

function createLoftModule(m: DormMaterials, opts: LoftOptions): BuiltLoft {
  const g = new THREE.Group();
  g.name = `loft-${opts.side === 1 ? 'right' : 'left'}-${opts.centerZ > 0 ? 'north' : 'south'}`;
  g.position.set(opts.side * ROOM.halfW, 0, opts.centerZ);
  if (opts.side === -1) g.rotation.y = Math.PI;

  const xIn = -0.055; // 靠墙
  const xOut = -0.965; // 走道侧
  const xMid = (xIn + xOut) / 2;
  const zEnd = 1.01;
  const postR = 0.028;
  const topRailY = 2.41;
  const platformY = 1.72;
  const ladderZ = opts.ladderSign * 0.86;

  // ---- 立柱与顶部圆弧盖 ----
  for (const x of [xIn, xOut]) {
    for (const z of [-zEnd, zEnd]) {
      const post = cyl(postR, postR, 2.52, m.cream, 12);
      add(g, post, x, 1.26, z);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(postR * 1.02, 12, 8), m.cream);
      cap.position.set(x, 2.52, z);
      cap.castShadow = true;
      g.add(cap);
    }
  }
  // ---- 平台横梁 ----
  g.add(add(g, box(0.05, 0.075, 2.05, m.cream), xOut, platformY, 0));
  g.add(add(g, box(0.05, 0.075, 2.05, m.cream), xIn, platformY, 0));
  for (const z of [-zEnd, zEnd]) {
    g.add(add(g, box(xIn - xOut + 0.06, 0.075, 0.05, m.cream), xMid, platformY, z));
  }
  // 床板：四条沿 z 方向铺设的浅木板（从下面能清楚看到）
  for (let i = 0; i < 4; i++) {
    const plank = box(0.205, 0.022, 1.99, m.oak);
    plank.position.set(xOut + 0.115 + i * 0.222, 1.766, 0);
    g.add(plank);
  }
  // 床板中间的加固横撑
  g.add(add(g, box(0.86, 0.04, 0.04, m.cream), xMid, 1.71, -0.32));
  g.add(add(g, box(0.86, 0.04, 0.04, m.cream), xMid, 1.71, 0.48));

  // ---- 护栏 ----
  // 走道侧：上下两根圆管 + 中间米白挡板（带压槽）
  g.add(tubeBetween(new THREE.Vector3(xOut, topRailY, -zEnd), new THREE.Vector3(xOut, topRailY, zEnd), 0.026, m.cream, 12));
  g.add(tubeBetween(new THREE.Vector3(xOut, 2.0, -zEnd), new THREE.Vector3(xOut, 2.0, zEnd), 0.022, m.cream, 12));
  const guardPanel = box(0.016, 0.27, 1.58, m.cream);
  guardPanel.position.set(xOut + 0.006, 2.185, 0);
  g.add(guardPanel);
  // 挡板上的水平压槽与圆角小装饰
  for (let i = 0; i < 3; i++) {
    for (const dz of [-0.5, 0, 0.5]) {
      const slot = rbox(0.016, 0.028, 0.2, 0.012, m.creamSoft, 2);
      slot.position.set(xOut - 0.002, 2.12 + i * 0.07, dz);
      g.add(slot);
    }
  }
  // 两端护栏
  for (const z of [-zEnd, zEnd]) {
    g.add(tubeBetween(new THREE.Vector3(xIn, topRailY, z), new THREE.Vector3(xOut, topRailY, z), 0.024, m.cream, 12));
    g.add(tubeBetween(new THREE.Vector3(xIn, 2.13, z), new THREE.Vector3(xOut, 2.13, z), 0.02, m.cream, 12));
  }
  // 两端的中间竖撑（让护栏看起来不是悬空）
  g.add(tubeBetween(new THREE.Vector3(xOut, 1.78, zEnd), new THREE.Vector3(xOut, topRailY, zEnd), 0.018, m.cream, 10));
  g.add(tubeBetween(new THREE.Vector3(xOut, 1.78, -zEnd), new THREE.Vector3(xOut, topRailY, -zEnd), 0.018, m.cream, 10));

  // 床头/床尾的弯管小圆角，增强“宿舍铁架床”的辨识
  for (const z of [-zEnd, zEnd]) {
    for (const x of [xIn, xOut]) {
      g.add(tubeBetween(new THREE.Vector3(x, 2.52, z), new THREE.Vector3(x, topRailY, z), 0.026, m.cream, 12));
    }
  }

  // ---- 梯子 ----
  const railZ = 0.21;
  for (const dz of [-railZ, railZ]) {
    g.add(tubeBetween(new THREE.Vector3(-1.015, 0.02, ladderZ + dz), new THREE.Vector3(-1.015, 2.47, ladderZ + dz), 0.021, m.cream, 12));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), m.cream);
    knob.position.set(-1.015, 2.47, ladderZ + dz);
    knob.castShadow = true;
    g.add(knob);
  }
  const rungYs = [0.3, 0.57, 0.84, 1.11, 1.38, 1.65];
  for (const y of rungYs) {
    const rung = rbox(0.06, 0.032, 0.4, 0.015, m.cream, 2);
    rung.position.set(-1.012, y, ladderZ);
    g.add(rung);
  }
  // 梯子顶部与床沿的连接弯管
  g.add(tubeBetween(new THREE.Vector3(-1.015, 2.41, ladderZ + railZ), new THREE.Vector3(xOut, topRailY, ladderZ + railZ), 0.021, m.cream, 10));
  g.add(tubeBetween(new THREE.Vector3(-1.015, 2.41, ladderZ - railZ), new THREE.Vector3(xOut, topRailY, ladderZ - railZ), 0.021, m.cream, 10));

  // ---- 书桌与书架 ----
  const deskC = -opts.ladderSign * 0.18;
  const desk = createDesk(m, deskC, opts.ladderSign);
  g.add(desk.group);
  const shelf = createShelf(m, deskC, opts.ladderSign);
  g.add(shelf.group);
  decorateShelf(m, shelf.group, opts.deskStyle, shelf.zc, shelf.shelfY, opts.ladderSign);
  decorateDesk(m, g, deskC, opts.deskStyle, opts.ladderSign, desk.topY);

  // ---- 床铺 ----
  decorateBed(m, g, opts, xMid, 0, 1.777);

  // ---- 搭在床沿的亮黄色外套和挂着的黄头盔 ----
  if (opts.yellow) {
    const cloth = createYellowCloth(m, 0.38, 0.52);
    cloth.position.set(xOut, topRailY - 0.015, -opts.ladderSign * 0.3);
    cloth.rotation.y = Math.PI / 2;
    g.add(cloth);
  }
  if (opts.helmet) {
    const helmet = createHelmet(m);
    helmet.position.set(xOut - 0.045, 2.2, opts.ladderSign * 0.74);
    helmet.rotation.set(0.16, 0.35, -0.2);
    g.add(helmet);
    // 挂钩
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.008, 6, 12, Math.PI * 1.3), m.steel);
    hook.position.set(xOut, 2.39, opts.ladderSign * 0.74);
    hook.rotation.y = Math.PI / 2;
    g.add(hook);
  }
  if (opts.duffel) {
    // 视频里桌下的深绿色旅行袋
    const duffel = rbox(0.5, 0.3, 0.62, 0.13, m.greenBox, 4);
    duffel.material = new THREE.MeshStandardMaterial({ color: '#1f4d3b', roughness: 0.86 });
    duffel.position.set(-0.28, 0.17, deskC - opts.ladderSign * 0.32);
    duffel.castShadow = true;
    duffel.receiveShadow = true;
    g.add(duffel);
    const zipper = box(0.32, 0.02, 0.04, m.black);
    zipper.position.set(-0.28, 0.33, deskC - opts.ladderSign * 0.32);
    g.add(zipper);
  }

  return { group: g, deskC };
}

/* ------------------------------------------------------------------ */
/*  薄荷绿铁皮衣柜                                                      */
/* ------------------------------------------------------------------ */

interface WardrobeOptions {
  zCenter: number;
  side: 1 | -1;
  focal?: boolean;
  top?: 'plaid' | 'box' | 'none';
}

function createWardrobe(m: DormMaterials, opts: WardrobeOptions) {
  const g = new THREE.Group();
  g.name = opts.focal ? 'wardrobe-027' : 'wardrobe';
  g.position.set(opts.side * ROOM.halfW, 0, opts.zCenter);
  if (opts.side === -1) g.rotation.y = Math.PI;

  const depth = 0.58;
  const width = 0.48;
  const height = 1.94;
  const wallT = 0.022;

  // 柜体外壳（奶白喷塑钢板）
  const back = box(0.02, height - 0.1, width, m.cabinet);
  back.position.set(-0.01, height / 2 + 0.03, 0);
  g.add(back);
  for (const side of [-1, 1]) {
    const panel = rbox(depth, height - 0.08, wallT, 0.012, m.cabinet, 2);
    panel.position.set(-depth / 2, height / 2 + 0.02, side * (width / 2));
    g.add(panel);
  }
  for (const y of [0.055, height - 0.025]) {
    const board = rbox(depth, 0.05, width + 0.02, 0.012, m.cabinet, 2);
    board.position.set(-depth / 2, y, 0);
    g.add(board);
  }
  // 底部踢脚
  const plinth = box(depth - 0.06, 0.08, width - 0.05, m.creamSoft);
  plinth.position.set(-depth / 2, 0.045, 0);
  g.add(plinth);

  // 内部：层板、挂衣杆、衣物
  const innerBack = box(0.008, height - 0.16, width - 0.05, m.cream);
  innerBack.position.set(-0.022, height / 2 + 0.03, 0);
  g.add(innerBack);
  const shelfY = 1.38;
  const shelf = rbox(depth - 0.07, 0.022, width - 0.04, 0.008, m.cabinet, 2);
  shelf.position.set(-depth / 2 - 0.008, shelfY, 0);
  g.add(shelf);
  const rod = cyl(0.012, 0.012, width - 0.08, m.chrome, 12);
  rod.rotation.x = Math.PI / 2;
  rod.position.set(-depth / 2 - 0.02, 1.69, 0);
  g.add(rod);
  // 挂着的衣服
  const clothes: [THREE.Material, number, number][] = [
    [m.clothWhite, -0.16, 0.92],
    [m.duvetNavy, -0.055, 0.96],
    [m.yellowCloth, 0.06, 0.88],
    [m.duvetBlue, 0.165, 0.94],
  ];
  for (const [mat, zOff, len] of clothes) {
    const hanger = new THREE.Group();
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.006, 6, 12, Math.PI * 1.25), m.chrome);
    hook.position.set(0, 1.688, 0);
    hook.rotation.y = Math.PI / 2;
    hanger.add(hook);
    const shoulders = box(0.34, 0.022, 0.025, m.oakDark);
    shoulders.position.set(-0.02, 1.64, 0);
    hanger.add(shoulders);
    const torso = rbox(0.085, len, 0.31, 0.035, mat, 3);
    torso.position.set(-0.03, 1.62 - len / 2, 0);
    hanger.add(torso);
    for (const side of [-1, 1]) {
      const sleeve = rbox(0.07, len * 0.44, 0.1, 0.025, mat, 2);
      sleeve.position.set(-0.025, 1.44 - len * 0.18, side * 0.19);
      sleeve.rotation.x = side * 0.07;
      hanger.add(sleeve);
    }
    hanger.position.z = zOff;
    g.add(hanger);
  }
  // 层板上的叠放衣物与收纳袋
  for (let i = 0; i < 3; i++) {
    const stack = rbox(0.32, 0.055, 0.3, 0.02, i === 1 ? m.duvetBlue : m.pillow, 3);
    stack.position.set(-0.28, shelfY + 0.043 + i * 0.056, -0.02 + (i % 2) * 0.015);
    g.add(stack);
  }
  const bag = rbox(0.3, 0.26, 0.26, 0.07, m.pink, 4);
  bag.position.set(-0.27, 0.62, 0.02);
  g.add(bag);
  const bagHandle = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.01, 6, 14, Math.PI), m.pink);
  bagHandle.position.set(-0.27, 0.76, 0.02);
  g.add(bagHandle);

  // 柜门：薄荷绿 + 027 圆贴
  const doorPivot = new THREE.Group();
  doorPivot.name = opts.focal ? 'wardrobe-door-pivot' : 'wardrobe-door';
  doorPivot.position.set(-depth - 0.018, 1.0, width / 2 - 0.005);
  const slab = rbox(0.028, 1.86, width - 0.02, 0.016, m.greenMetal, 3);
  slab.position.set(0, 0, -(width - 0.02) / 2);
  doorPivot.add(slab);
  if (opts.focal) {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.026, 1.855), m.greenDoor);
    face.rotation.y = -Math.PI / 2;
    face.position.set(-0.0152, 0, -(width - 0.02) / 2);
    face.castShadow = false;
    face.receiveShadow = true;
    doorPivot.add(face);
    // 缓存原始门面材质，便于开门后关回去时保持完整
    face.name = 'door-face-027';
  }
  // 银色暗拉手
  const latchPlate = rbox(0.016, 0.1, 0.04, 0.008, m.steel, 2);
  latchPlate.position.set(-0.020, -0.02, -(width - 0.075));
  doorPivot.add(latchPlate);
  const latch = rbox(0.014, 0.062, 0.02, 0.007, m.chrome, 2);
  latch.position.set(-0.03, -0.02, -(width - 0.075));
  doorPivot.add(latch);
  // 门轴
  for (const y of [-0.62, 0.62]) {
    const hinge = cyl(0.012, 0.012, 0.09, m.steel, 8);
    hinge.position.set(0.014, y, 0.006);
    doorPivot.add(hinge);
  }
  g.add(doorPivot);

  // 柜顶的格子包 / 纸箱
  if (opts.top === 'plaid') {
    const bagTop = rbox(0.52, 0.15, 0.36, 0.06, m.duvetPlaid, 4);
    bagTop.position.set(-0.3, height + 0.08, 0.0);
    bagTop.rotation.y = 0.15;
    g.add(bagTop);
    const strap = box(0.54, 0.024, 0.035, m.black);
    strap.position.set(-0.3, height + 0.09, 0.0);
    strap.rotation.y = 0.15;
    g.add(strap);
  } else if (opts.top === 'box') {
    const carton = createCardboardBox(m, 0.44, 0.24, 0.34);
    carton.position.set(-0.28, height, 0.02);
    g.add(carton);
  }

  return { group: g, doorPivot };
}

/* ------------------------------------------------------------------ */
/*  房间主体                                                            */
/* ------------------------------------------------------------------ */

export function createDormRoom(m: DormMaterials, doors: { greenDoor027: THREE.CanvasTexture }, dayTex: THREE.CanvasTexture, duskTex: THREE.CanvasTexture): DormRoomHandle {
  void doors;
  const group = new THREE.Group();
  group.name = 'dorm-027-room';

  const colliders: Collider[] = [
    { minX: 0.7, maxX: 1.8, minZ: -2.98, maxZ: 2.98 },
    { minX: -1.8, maxX: -0.7, minZ: -2.98, maxZ: 2.98 },
  ];

  /* ---------------- 墙体 / 地面 / 天花 ---------------- */
  const floor = rbox(3.9, 0.1, 6.3, 0.025, m.floor, 2);
  floor.position.set(0, -0.05, 0);
  floor.name = 'floor-tiles';
  floor.receiveShadow = true;
  floor.castShadow = false;
  group.add(floor);

  const ceiling = box(3.9, 0.1, 6.3, m.ceiling);
  ceiling.position.set(0, ROOM.height + 0.05, 0);
  ceiling.receiveShadow = true;
  group.add(ceiling);

  for (const side of [-1, 1]) {
    const wall = box(0.12, ROOM.height + 0.12, 6.35, m.wall);
    wall.position.set(side * (ROOM.halfW + 0.06), ROOM.height / 2 + 0.02, 0);
    wall.receiveShadow = true;
    group.add(wall);
    // 深色踢脚线
    const base = box(0.028, 0.13, 6.02, m.baseboard);
    base.position.set(side * (ROOM.halfW - 0.014), 0.065, 0);
    base.receiveShadow = true;
    group.add(base);
  }

  // 入门墙（整面，带门、窗、空调）
  const entryWall = box(3.84, ROOM.height + 0.12, 0.12, m.wall);
  entryWall.position.set(0, ROOM.height / 2 + 0.02, ROOM.halfL + 0.06);
  entryWall.receiveShadow = true;
  group.add(entryWall);
  const entryBase = box(3.56, 0.13, 0.028, m.baseboard);
  entryBase.position.set(0, 0.065, ROOM.halfL - 0.014);
  group.add(entryBase);

  // 阳台墙：中间留真实门洞 x∈[-0.78,0.78]，y∈[0,2.34]
  const balconyWallZ = -ROOM.halfL - 0.06;
  for (const side of [-1, 1]) {
    const pier = box(ROOM.halfW - 0.78 + 0.02, ROOM.height + 0.12, 0.12, m.wall);
    pier.position.set(side * (0.78 + (ROOM.halfW - 0.78) / 2), ROOM.height / 2 + 0.02, balconyWallZ);
    pier.receiveShadow = true;
    group.add(pier);
    const base = box(ROOM.halfW - 0.82, 0.13, 0.028, m.baseboard);
    base.position.set(side * (0.82 + (ROOM.halfW - 0.82) / 2), 0.065, -ROOM.halfL + 0.014);
    group.add(base);
  }
  const headerH = ROOM.height - 2.34 + 0.02;
  const header = box(3.84, headerH, 0.12, m.wall);
  header.position.set(0, 2.34 + headerH / 2, balconyWallZ);
  header.receiveShadow = true;
  group.add(header);

  /* ---------------- 顶部灯管 + 吊顶附件 ---------------- */
  const fixture = rbox(0.95, 0.055, 0.26, 0.02, m.appliance, 3);
  fixture.position.set(0, ROOM.height - 0.03, 0);
  group.add(fixture);
  const tubeMat = new THREE.MeshStandardMaterial({
    color: '#f7f9ff',
    emissive: '#eef4ff',
    emissiveIntensity: 2.3,
    roughness: 0.3,
    metalness: 0,
  });
  const tube = rbox(0.82, 0.026, 0.115, 0.012, tubeMat, 2);
  tube.position.set(0, ROOM.height - 0.068, 0);
  tube.castShadow = false;
  group.add(tube);
  // 第二根细管（靠门侧），让照明更均匀
  const tube2 = rbox(0.66, 0.026, 0.1, 0.012, tubeMat, 2);
  tube2.position.set(0, ROOM.height - 0.068, 1.55);
  tube2.castShadow = false;
  group.add(tube2);
  const fixture2 = rbox(0.78, 0.045, 0.22, 0.018, m.appliance, 2);
  fixture2.position.set(0, ROOM.height - 0.035, 1.55);
  group.add(fixture2);

  /* ---------------- 四组上床下桌 ---------------- */
  const lofts: BuiltLoft[] = [
    createLoftModule(m, { side: 1, centerZ: 1.75, ladderSign: 1, bedding: 'blue', deskStyle: 'study' }),
    createLoftModule(m, { side: 1, centerZ: -1.75, ladderSign: -1, bedding: 'plaid', deskStyle: 'clutter', duffel: false }),
    createLoftModule(m, { side: -1, centerZ: 1.75, ladderSign: -1, bedding: 'navy', deskStyle: 'sleepy', yellow: true, helmet: true }),
    createLoftModule(m, { side: -1, centerZ: -1.75, ladderSign: 1, bedding: 'grey', deskStyle: 'messy', duffel: true }),
  ];
  for (const loft of lofts) group.add(loft.group);

  /* ---------------- 四组薄荷绿衣柜（中间两组贴身，两组靠外侧） ---------------- */
  const wardrobes = [
    createWardrobe(m, { side: 1, zCenter: -0.44, focal: true, top: 'plaid' }),
    createWardrobe(m, { side: 1, zCenter: 0.44, top: 'box' }),
    createWardrobe(m, { side: -1, zCenter: 0.44, top: 'plaid' }),
    createWardrobe(m, { side: -1, zCenter: -0.44, top: 'box' }),
  ];
  for (const wardrobe of wardrobes) group.add(wardrobe.group);

  // 两组衣柜之间的白色结构柱（对应视频里衣柜旁的立柱）
  for (const side of [-1, 1]) {
    const column = rbox(0.32, ROOM.height, 0.28, 0.018, m.wall, 2);
    column.position.set(side * (ROOM.halfW - 0.16), ROOM.height / 2, 0);
    column.castShadow = true;
    column.receiveShadow = true;
    group.add(column);
    const columnBase = box(0.34, 0.14, 0.3, m.baseboard);
    columnBase.position.set(side * (ROOM.halfW - 0.16), 0.07, 0);
    group.add(columnBase);
  }

  /* ---------------- 四把椅子 ---------------- */
  const chairDefs: { x: number; z: number; ry: number; collider?: Collider }[] = [
    // 右-北：推进去一点
    { x: 0.84, z: 1.47, ry: -Math.PI / 2 - 0.08 },
    // 右-南 027 书桌：斜拉出来（视频 0.33s 的椅子）
    { x: 0.58, z: -1.37, ry: -Math.PI / 2 + 0.42, collider: { minX: 0.34, maxX: 0.82, minZ: -1.64, maxZ: -1.1 } },
    // 左-北：坐着人的那把，拉出来朝床铺
    { x: -0.62, z: 1.42, ry: Math.PI / 2 - 0.3, collider: { minX: -0.88, maxX: -0.36, minZ: 1.16, maxZ: 1.68 } },
    // 左-南：基本推在桌下
    { x: -0.86, z: -1.62, ry: Math.PI / 2 + 0.1 },
  ];
  for (const def of chairDefs) {
    const chair = createChair(m);
    chair.position.set(def.x, 0, def.z);
    chair.rotation.y = def.ry;
    group.add(chair);
    if (def.collider) colliders.push(def.collider);
  }
  // 左-北椅子上挂着耳机：给“有人刚离开”的痕迹
  {
    const hp = new THREE.Group();
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.012, 8, 20, Math.PI), m.clothDark);
    band.position.y = 0.88;
    hp.add(band);
    for (const side of [-1, 1]) {
      const cup = rbox(0.045, 0.085, 0.08, 0.02, m.clothDark, 3);
      cup.position.set(side * 0.088, 0.83, 0);
      hp.add(cup);
      const pad = rbox(0.02, 0.07, 0.062, 0.018, m.black, 2);
      pad.position.set(side * 0.065, 0.83, 0);
      hp.add(pad);
    }
    hp.position.set(-0.62, 0.0, 1.62);
    hp.rotation.y = 0.18;
    group.add(shadowAll(hp));
  }

  /* ---------------- 入门墙：木门、告知单、高窗、空调与开关 ---------------- */
  const doorX = -0.55;
  const doorW = 0.92;
  const doorH = 2.08;
  const doorZ = ROOM.halfL - 0.02;
  // 门套
  for (const side of [-1, 1]) {
    const jamb = box(0.07, 2.14, 0.085, m.walnutDark);
    jamb.position.set(doorX + side * (doorW / 2 + 0.035), 1.07, doorZ - 0.015);
    group.add(jamb);
  }
  const lintel = box(doorW + 0.14, 0.08, 0.09, m.walnutDark);
  lintel.position.set(doorX, doorH + 0.04, doorZ - 0.015);
  group.add(lintel);
  // 门扇
  const doorSlab = rbox(doorW, doorH - 0.015, 0.052, 0.014, m.walnut, 3);
  doorSlab.position.set(doorX, (doorH - 0.015) / 2 + 0.012, doorZ - 0.002);
  doorSlab.receiveShadow = true;
  group.add(doorSlab);
  // 门上部的压花玻璃窗
  const doorGlassFrame = box(0.7, 0.54, 0.05, m.walnutDark);
  doorGlassFrame.position.set(doorX, 1.8, doorZ - 0.022);
  group.add(doorGlassFrame);
  const doorGlass = box(0.62, 0.46, 0.02, m.frostedEntry);
  doorGlass.position.set(doorX, 1.8, doorZ - 0.042);
  group.add(doorGlass);
  // 门板上的两道浅凹线
  for (const y of [0.42, 1.32]) {
    const groove = box(doorW - 0.2, 0.012, 0.008, m.walnutDark);
    groove.position.set(doorX, y, doorZ - 0.031);
    group.add(groove);
  }
  // 门把手
  const entryHandle = createDoorHandle(m, 1);
  entryHandle.position.set(doorX + 0.35, 1.03, doorZ - 0.036);
  entryHandle.rotation.y = Math.PI;
  group.add(entryHandle);
  // 门板上的告知单
  const notice = new THREE.Mesh(new THREE.PlaneGeometry(0.275, 0.352), m.notice);
  notice.position.set(doorX - 0.02, 1.36, doorZ - 0.036);
  notice.rotation.y = Math.PI;
  notice.rotation.z = -0.018;
  notice.castShadow = false;
  group.add(notice);

  // 两侧的高窗
  const makeHighWindow = (cx: number, cy: number, w: number, h: number) => {
    const win = new THREE.Group();
    win.name = 'entry-high-window';
    const fw = 0.055;
    for (const side of [-1, 1]) {
      const bar = box(fw, h, 0.07, m.windowFrame);
      bar.position.set(side * (w / 2 - fw / 2), 0, 0);
      win.add(bar);
    }
    for (const side of [-1, 1]) {
      const bar = box(w, fw, 0.07, m.windowFrame);
      bar.position.set(0, side * (h / 2 - fw / 2), 0);
      win.add(bar);
    }
    const mullion = box(0.035, h - fw * 2, 0.065, m.windowFrame);
    mullion.position.set(-0.02, 0, 0.003);
    win.add(mullion);
    const glass = box(w - fw * 2, h - fw * 2, 0.018, m.frostedEntry);
    glass.position.z = -0.01;
    win.add(glass);
    const sill = box(w + 0.07, 0.028, 0.09, m.windowFrame);
    sill.position.set(0, -h / 2 - 0.008, -0.025);
    win.add(sill);
    win.position.set(cx, cy, ROOM.halfL - 0.035);
    group.add(win);
    return win;
  };
  makeHighWindow(0.4, 2.17, 0.72, 0.72);
  makeHighWindow(-1.43, 2.17, 0.56, 0.72);

  // 空调线控面板（右侧窗下）
  const acPanel = new THREE.Group();
  const acBody = rbox(0.25, 0.16, 0.036, 0.03, m.appliance, 4);
  acBody.position.set(0.4, 1.755, ROOM.halfL - 0.025);
  acPanel.add(acBody);
  const lcd = box(0.09, 0.052, 0.005, new THREE.MeshStandardMaterial({ color: '#c9d8c1', emissive: '#9dbf98', emissiveIntensity: 0.4, roughness: 0.3 }));
  lcd.position.set(0.33, 1.765, ROOM.halfL - 0.046);
  acPanel.add(lcd);
  for (let i = 0; i < 3; i++) {
    const btn = cyl(0.012, 0.012, 0.014, m.whitePlastic, 10);
    btn.rotation.x = Math.PI / 2;
    btn.position.set(0.445 + (i - 1) * 0.036, 1.73, ROOM.halfL - 0.048);
    acPanel.add(btn);
  }
  group.add(acPanel);

  // 空调挂机（门上方）
  const ac = new THREE.Group();
  const acShell = rbox(0.94, 0.275, 0.235, 0.065, m.appliance, 5);
  acShell.position.set(doorX, 2.72, ROOM.halfL - 0.135);
  ac.add(acShell);
  const acVent = rbox(0.78, 0.036, 0.055, 0.016, m.black, 2);
  acVent.position.set(doorX, 2.61, ROOM.halfL - 0.238);
  ac.add(acVent);
  const acStripe = box(0.76, 0.012, 0.012, m.creamSoft);
  acStripe.position.set(doorX, 2.67, ROOM.halfL - 0.248);
  ac.add(acStripe);
  const acLight = new THREE.Mesh(new THREE.CircleGeometry(0.012, 16), new THREE.MeshStandardMaterial({ color: '#97e3c0', emissive: '#6fe0ad', emissiveIntensity: 1.6, roughness: 0.2 }));
  acLight.position.set(doorX + 0.31, 2.7, ROOM.halfL - 0.253);
  acLight.rotation.y = Math.PI;
  ac.add(acLight);
  group.add(shadowAll(ac));

  // 门口开关（可交互）
  const switchGroup = new THREE.Group();
  switchGroup.position.set(0.045, 1.32, ROOM.halfL - 0.018);
  const plate = rbox(0.09, 0.098, 0.018, 0.018, m.appliance, 3);
  plate.position.z = -0.002;
  switchGroup.add(plate);
  const rocker = rbox(0.036, 0.058, 0.012, 0.01, m.whitePlastic, 2);
  rocker.position.set(0, 0, -0.013);
  rocker.rotation.x = 0.16;
  rocker.userData.action = 'light';
  switchGroup.add(rocker);
  plate.userData.action = 'light';
  group.add(switchGroup);
  // 开关旁的一小段明线槽
  const conduit = box(0.022, 0.7, 0.014, m.appliance);
  conduit.position.set(0.045, 1.82, ROOM.halfL - 0.012);
  group.add(conduit);

  /* ---------------- 阳台门 + 阳台 ---------------- */
  const balcony = new THREE.Group();
  balcony.name = 'balcony-door';
  const openingHalf = 0.78;
  const openingTop = 2.34;
  const frameZ = -ROOM.halfL + 0.02;
  const frameMat = m.windowFrame;
  // 外框
  for (const side of [-1, 1]) {
    const bar = box(0.075, openingTop, 0.075, frameMat);
    bar.position.set(side * (openingHalf - 0.0375), openingTop / 2, frameZ);
    balcony.add(bar);
  }
  const topBar = box(openingHalf * 2, 0.075, 0.075, frameMat);
  topBar.position.set(0, openingTop - 0.0375, frameZ);
  balcony.add(topBar);
  const bottomTrack = box(openingHalf * 2, 0.032, 0.085, frameMat);
  bottomTrack.position.set(0, 0.016, frameZ - 0.005);
  balcony.add(bottomTrack);
  // 亮子横框与玻璃
  const transomY = 2.04;
  const transomBar = box(openingHalf * 2 - 0.08, 0.06, 0.07, frameMat);
  transomBar.position.set(0, transomY, frameZ);
  balcony.add(transomBar);
  const transomMullion = box(0.04, openingTop - transomY - 0.035, 0.06, frameMat);
  transomMullion.position.set(-0.12, (openingTop + transomY) / 2, frameZ);
  balcony.add(transomMullion);
  const transomGlass = box(openingHalf * 2 - 0.11, openingTop - transomY - 0.065, 0.014, m.frosted);
  transomGlass.position.set(0, (openingTop + transomY) / 2, frameZ + 0.006);
  transomGlass.castShadow = false;
  balcony.add(transomGlass);

  // 两扇推拉门：左固定、右活动
  const panelW = 0.72;
  const panelH = transomY - 0.045;
  const makeDoorPanel = (withHandle: boolean) => {
    const p = new THREE.Group();
    const barW = 0.055;
    const zOff = 0;
    const top = box(panelW, barW, 0.042, frameMat);
    top.position.set(0, panelH - barW / 2, zOff);
    p.add(top);
    const bottom = box(panelW, barW * 1.15, 0.042, frameMat);
    bottom.position.set(0, barW * 0.575, zOff);
    p.add(bottom);
    for (const side of [-1, 1]) {
      const stile = box(barW, panelH - barW * 2, 0.042, frameMat);
      stile.position.set(side * (panelW / 2 - barW / 2), panelH / 2, zOff);
      p.add(stile);
    }
    const glass = box(panelW - barW * 2 + 0.02, panelH - barW * 2.15 + 0.02, 0.014, m.frosted);
    glass.position.set(0, panelH / 2 + 0.008, zOff);
    glass.castShadow = false;
    glass.receiveShadow = false;
    p.add(glass);
    // 压花玻璃下的竖向压条阴影（视觉上像旧式塑钢门）
    for (const side of [-1, 1]) {
      const rib = box(0.024, panelH - barW * 2, 0.018, frameMat);
      rib.position.set(side * (panelW / 2 - barW - 0.012), panelH / 2, zOff + 0.004);
      p.add(rib);
    }
    if (withHandle) {
      const plateH = rbox(0.035, 0.22, 0.022, 0.01, m.steel, 2);
      plateH.position.set(-panelW / 2 + barW + 0.035, 1.05, -0.03);
      p.add(plateH);
      const grip = rbox(0.03, 0.16, 0.03, 0.012, m.chrome, 2);
      grip.position.set(-panelW / 2 + barW + 0.035, 1.05, -0.055);
      p.add(grip);
      // 锁扣
      const latch = rbox(0.02, 0.055, 0.03, 0.008, m.steel, 2);
      latch.position.set(-panelW / 2 + barW + 0.035, 1.21, -0.036);
      p.add(latch);
    }
    return p;
  };
  const fixedPanel = makeDoorPanel(false);
  fixedPanel.position.set(-0.395, 0.035, frameZ - 0.02);
  balcony.add(fixedPanel);
  const activePanel = makeDoorPanel(true);
  const activeBaseX = 0.36;
  activePanel.position.set(activeBaseX, 0.035, frameZ - 0.055);
  balcony.add(activePanel);

  // 阳台门边的明装 PVC 管
  const pipeMat = new THREE.MeshStandardMaterial({ color: '#d9d2c1', roughness: 0.7 });
  const pipe = cyl(0.019, 0.019, 2.62, pipeMat, 10);
  pipe.position.set(1.36, 1.31, -ROOM.halfL + 0.035);
  balcony.add(pipe);
  const pipeBox = rbox(0.085, 0.11, 0.045, 0.012, pipeMat, 2);
  pipeBox.position.set(1.36, 1.12, -ROOM.halfL + 0.035);
  balcony.add(pipeBox);
  group.add(balcony);

  /* ---------------- 阳台外景 ---------------- */
  const exterior = new THREE.Group();
  exterior.name = 'exterior';
  const concrete = new THREE.MeshStandardMaterial({ color: '#b9bbb4', roughness: 0.9 });
  const balconyFloor = box(3.0, 0.1, 1.6, concrete);
  balconyFloor.position.set(0, -0.06, -3.78);
  balconyFloor.receiveShadow = true;
  exterior.add(balconyFloor);
  // 阳台不锈钢栏杆
  const railZ = -4.38;
  for (const x of [-1.05, -0.36, 0.36, 1.05]) {
    exterior.add(add(exterior, cyl(0.021, 0.021, 1.02, m.steel, 10), x, 0.51, railZ));
  }
  exterior.add(tubeBetween(new THREE.Vector3(-1.22, 1.03, railZ), new THREE.Vector3(1.22, 1.03, railZ), 0.026, m.steel, 12));
  exterior.add(tubeBetween(new THREE.Vector3(-1.22, 0.55, railZ), new THREE.Vector3(1.22, 0.55, railZ), 0.016, m.steel, 10));
  for (let i = -5; i <= 5; i++) {
    if (Math.abs(i) === 2 || Math.abs(i) === 0) continue;
    exterior.add(add(exterior, cyl(0.008, 0.008, 0.72, m.steel, 8), i * 0.2, 0.58, railZ));
  }
  // 把栏杆的父子关系修正（tubeBetween 已自行定位，无需 add 的额外坐标）
  // 3D 树影（在压花玻璃后提供真实层次）
  const leafMats = [
    new THREE.MeshStandardMaterial({ color: '#496d47', roughness: 0.95 }),
    new THREE.MeshStandardMaterial({ color: '#3b5b3d', roughness: 0.95 }),
    new THREE.MeshStandardMaterial({ color: '#5c7d50', roughness: 0.95 }),
  ];
  const treeDefs: [number, number, number][] = [
    [-1.55, -5.4, 1.9],
    [1.65, -5.8, 2.2],
    [-0.55, -6.1, 1.6],
  ];
  let leafIndex = 0;
  for (const [tx, tz, th] of treeDefs) {
    const trunk = cyl(0.06, 0.075, th * 0.8, new THREE.MeshStandardMaterial({ color: '#5d4935', roughness: 0.95 }), 10);
    trunk.position.set(tx, th * 0.4, tz);
    exterior.add(trunk);
    for (let i = 0; i < 5; i++) {
      const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45 + (i % 2) * 0.14, 1), leafMats[leafIndex++ % leafMats.length]);
      blob.position.set(tx + (i - 2) * 0.26 + (i % 2) * 0.1, th * 0.74 + Math.sin(i * 1.7) * 0.25 + (i === 2 ? 0.3 : 0), tz + Math.cos(i * 1.3) * 0.22);
      blob.scale.set(1.1, 0.95, 1.0);
      exterior.add(blob);
    }
  }
  // 远景天空/树冠画片
  const backdropMat = new THREE.MeshBasicMaterial({ map: dayTex, toneMapped: false, depthWrite: false });
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(12.5, 6.6), backdropMat);
  backdrop.position.set(0, 1.7, -6.9);
  exterior.add(backdrop);
  group.add(exterior);

  /* ---------------- 门口地面杂物：行李箱、纸皮、纸箱、青绿床栏板 ---------------- */
  const clutter = new THREE.Group();
  clutter.name = 'entry-clutter';
  // 酒红色行李箱
  const maroonCase = createSuitcase(m, 0.66, 0.44, 0.27, m.maroon);
  maroonCase.position.set(-0.68, 0, 2.6);
  maroonCase.rotation.y = 0.18;
  clutter.add(maroonCase);
  colliders.push({ minX: -0.96, maxX: -0.4, minZ: 2.38, maxZ: 2.82 });
  // 白色小纸箱 + 扁纸盒
  const whiteCarton = createCardboardBox(m, 0.38, 0.3, 0.32);
  whiteCarton.position.set(-1.0, 0, 2.22);
  whiteCarton.rotation.y = -0.2;
  clutter.add(whiteCarton);
  const flatBox = createCardboardBox(m, 0.46, 0.13, 0.32);
  flatBox.position.set(-0.86, 0.3, 2.36);
  flatBox.rotation.y = 0.1;
  clutter.add(flatBox);
  // 斜靠在左侧墙边的扁平大纸皮
  const sheetDefs: [number, number, number, number][] = [
    [-1.735, 1.48, 2.36, 0.16],
    [-1.69, 1.56, 2.4, 0.1],
  ];
  for (const [cx, cy, cz, tilt] of sheetDefs) {
    const sheet = box(0.025, 1.55, 1.04, m.cardboard);
    sheet.position.set(cx, cy, cz);
    sheet.rotation.z = -0.045;
    sheet.rotation.y = Math.PI / 2;
    sheet.rotation.x = tilt;
    clutter.add(sheet);
  }
  // 青绿色折叠床栏板（视频里被拿在手上的那条）
  const tealBoard = createTealBoard(m);
  tealBoard.position.set(0.44, 0, 2.67);
  tealBoard.rotation.x = 0.19;
  tealBoard.rotation.y = -0.12;
  tealBoard.rotation.z = 0.045;
  clutter.add(tealBoard);
  colliders.push({ minX: 0.24, maxX: 0.62, minZ: 2.5, maxZ: 2.95 });
  // 地上小纸片
  const floorPaper = createPaperSheet(m, 0.13, 0.18);
  floorPaper.position.set(0.12, 0.004, 2.05);
  floorPaper.rotation.y = 0.7;
  clutter.add(floorPaper);
  group.add(clutter);

  // 黑色椅子 + 搭着的白衬衫（视频 4.67s 左侧）
  const blackChair = new THREE.Group();
  const bcSeat = rbox(0.42, 0.04, 0.4, 0.05, m.black, 3);
  bcSeat.position.y = 0.44;
  blackChair.add(bcSeat);
  const bcBack = rbox(0.42, 0.44, 0.035, 0.06, m.black, 3);
  bcBack.position.set(0, 0.76, 0.19);
  bcBack.rotation.x = -0.12;
  blackChair.add(bcBack);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      blackChair.add(add(blackChair, cyl(0.016, 0.016, 0.43, m.black, 8), sx * 0.19, 0.215, sz * 0.17));
    }
  }
  const shirt = createClothBlob(m, m.clothWhite, 0.2, 0.22, 0.15, 12);
  shirt.position.set(0, 0.68, 0.16);
  shirt.rotation.x = 0.25;
  blackChair.add(shirt);
  blackChair.position.set(-1.35, 0, 2.52);
  blackChair.rotation.y = 0.38;
  group.add(shadowAll(blackChair));

  /* ---------------- 灯光 ---------------- */
  const hemi = new THREE.HemisphereLight('#dfe9f2', '#948a78', 0.4);
  group.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1dc', 1.65);
  sun.position.set(-2.4, 4.3, -6.4);
  sun.target.position.set(0.15, 0.65, 0.9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -3.3;
  sun.shadow.camera.right = 3.3;
  sun.shadow.camera.top = 3.6;
  sun.shadow.camera.bottom = -1.2;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 16;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.022;
  group.add(sun);
  group.add(sun.target);
  const rect = new THREE.RectAreaLight('#e9f1ff', 2.8, 1.52, 1.9);
  rect.position.set(0, 1.55, -2.9);
  rect.lookAt(0, 1.25, 0.8);
  group.add(rect);
  const tubeLightA = new THREE.PointLight('#f1f6ff', 8.5, 11, 2);
  tubeLightA.position.set(0, 2.76, 0.1);
  group.add(tubeLightA);
  const tubeLightB = new THREE.PointLight('#f4f7ff', 3.4, 8, 2);
  tubeLightB.position.set(0, 2.74, 1.55);
  group.add(tubeLightB);
  // 日照时穿过磨砂门的一束柔光，增加窗边光感
  const doorGlow = new THREE.PointLight('#ffe9c9', 2.0, 5, 2);
  doorGlow.position.set(0.15, 1.7, -2.45);
  group.add(doorGlow);

  const s = {
    wardrobeTarget: 0,
    wardrobeAngle: 0,
    balconyTarget: 0,
    balconySlide: 0,
    lightTarget: 1,
    lightValue: 1,
    mood: 'day' as RoomMood,
    wardrobeOpen: false,
    balconyOpen: false,
    lightOn: true,
  };

  const base = {
    sunDay: new THREE.Color('#fff1dc'),
    sunDusk: new THREE.Color('#ffb277'),
    rectDay: new THREE.Color('#e8f1ff'),
    rectDusk: new THREE.Color('#ffc28b'),
    hemiSkyDay: new THREE.Color('#dfe9f2'),
    hemiSkyDusk: new THREE.Color('#e8d0bc'),
    hemiGroundDay: new THREE.Color('#948a78'),
    hemiGroundDusk: new THREE.Color('#7e6a57'),
    tubeA: 8.5,
    tubeB: 3.4,
    glowDay: 2.0,
    glowDusk: 3.2,
  };

  const applyMood = (mood: RoomMood) => {
    s.mood = mood;
    if (mood === 'day') {
      backdropMat.map = dayTex;
      sun.color.copy(base.sunDay);
      sun.intensity = 1.65;
      sun.position.set(-2.4, 4.3, -6.4);
      rect.color.copy(base.rectDay);
      rect.intensity = 2.8;
      hemi.color.copy(base.hemiSkyDay);
      hemi.groundColor.copy(base.hemiGroundDay);
      hemi.intensity = 0.4;
      m.frosted.color.set('#dfe7e8');
      m.frosted.emissive.set('#8f9ba0');
      m.frosted.emissiveIntensity = 0.24;
      m.frostedEntry.color.set('#c9d2d5');
      m.frostedEntry.emissiveIntensity = 0.22;
      m.frosted.opacity = 0.9;
      doorGlow.color.set('#ffe9c9');
    } else {
      backdropMat.map = duskTex;
      sun.color.copy(base.sunDusk);
      sun.intensity = 1.45;
      sun.position.set(-3.5, 2.5, -6.2);
      rect.color.copy(base.rectDusk);
      rect.intensity = 2.6;
      hemi.color.copy(base.hemiSkyDusk);
      hemi.groundColor.copy(base.hemiGroundDusk);
      hemi.intensity = 0.28;
      m.frosted.color.set('#e8d7c4');
      m.frosted.emissive.set('#b9885d');
      m.frosted.emissiveIntensity = 0.55;
      m.frostedEntry.color.set('#d9c2ad');
      m.frostedEntry.emissive.set('#a68a76');
      m.frostedEntry.emissiveIntensity = 0.35;
      m.frosted.opacity = 0.88;
      doorGlow.color.set('#ffb877');
    }
    backdropMat.needsUpdate = true;
  };

  const handle: DormRoomHandle = {
    group,
    colliders,
    hotspots: {
      wardrobe: { id: 'wardrobe', label: '027 衣柜', position: new THREE.Vector3(1.17, 1.66, -0.44) },
      balcony: { id: 'balcony', label: '阳台门', position: new THREE.Vector3(0.36, 2.2, -2.94) },
      light: { id: 'light', label: '顶灯开关', position: new THREE.Vector3(0.045, 1.365, 2.955) },
      helmet: { id: 'helmet', label: '黄头盔', position: new THREE.Vector3(-0.79, 2.27, 2.46) },
      desk: { id: 'desk', label: '书桌小物', position: new THREE.Vector3(1.17, 1.2, -1.72) },
    },
    get wardrobeOpen() {
      return s.wardrobeOpen;
    },
    get balconyOpen() {
      return s.balconyOpen;
    },
    get lightOn() {
      return s.lightOn;
    },
    get mood() {
      return s.mood;
    },
    setWardrobeOpen(open: boolean) {
      s.wardrobeOpen = open;
      s.wardrobeTarget = open ? 1.72 : 0;
    },
    setBalconyOpen(open: boolean) {
      s.balconyOpen = open;
      s.balconyTarget = open ? -0.71 : 0;
    },
    setLightOn(on: boolean) {
      s.lightOn = on;
      s.lightTarget = on ? 1 : 0;
    },
    setMood(mood: RoomMood) {
      applyMood(mood);
    },
    update(dt: number, _elapsed: number) {
      void _elapsed;
      // 027 衣柜门
      const k = 1 - Math.exp(-dt * 7.5);
      s.wardrobeAngle += (s.wardrobeTarget - s.wardrobeAngle) * k;
      if (Math.abs(s.wardrobeTarget - s.wardrobeAngle) < 0.0006) s.wardrobeAngle = s.wardrobeTarget;
      wardrobes[0].doorPivot.rotation.y = s.wardrobeAngle;
      // 阳台推拉门
      s.balconySlide += (s.balconyTarget - s.balconySlide) * (1 - Math.exp(-dt * 6.5));
      if (Math.abs(s.balconyTarget - s.balconySlide) < 0.0005) s.balconySlide = s.balconyTarget;
      activePanel.position.x = activeBaseX + s.balconySlide;
      // 顶灯亮度
      s.lightValue += (s.lightTarget - s.lightValue) * (1 - Math.exp(-dt * 10));
      tubeMat.emissiveIntensity = 0.02 + 2.3 * s.lightValue;
      tubeLightA.intensity = base.tubeA * s.lightValue;
      tubeLightB.intensity = base.tubeB * s.lightValue;
      doorGlow.intensity = (s.mood === 'day' ? base.glowDay : base.glowDusk) * (0.65 + 0.35 * s.lightValue);
    },
  };
  applyMood('day');
  return handle;
}
