/**
 * 第一食堂 / 第二食堂 一层室内空间（潮卫校园生活街的室内场馆）。
 *
 * 尺寸与 buildings.ts / dining.ts 的建模约定保持同源：
 * - 校舍外轮廓为 width × depth，addDiningHall 四周各内收 2m 得到主体轮廓（halfWidth / halfDepth）；
 * - 主体轮廓在 (+x, +z) 角做半径 radius = halfDepth × 0.56 的圆角（本地坐标）；
 * - 一层玻璃幕墙再沿轮廓内收 2.55m（wallHalfWidth / wallHalfDepth / wallRadius），幕墙以内即室内可用空间；
 * - 第二食堂在 dining.ts 中按 (x, z) → (中心 − x, 中心 − z) 旋转 180°，所以圆角分别落在
 *   第一食堂的东北角与第二食堂的西南角；
 * - 室内地面与 0.24m 高的台基齐平，吊顶底面在 0.24 + 4.27m。
 * 本模块只放纯数据与判定，供 dining.ts（开窗与吊顶）和 life-street.ts（摊位、灯光与牌匾）共用。
 */
import { buildings } from './data';

export type CanteenId = 'canteen-1' | 'canteen-2';
export const CANTEEN_IDS: readonly CanteenId[] = ['canteen-1', 'canteen-2'];

export interface CanteenEntrance {
  /** 入口中心（世界坐标，位于一层幕墙线上）。 */
  x: number; z: number;
  width: number;
  /** 入口朝向：第一食堂朝南（+Z），第二食堂朝西（−X）。 */
  facing: 'south' | 'west';
}

export interface CanteenHall {
  id: CanteenId;
  name: string;
  /** 建筑中心（世界坐标）。 */
  x: number; z: number;
  halfWidth: number; halfDepth: number; radius: number;
  wallHalfWidth: number; wallHalfDepth: number; wallRadius: number;
  /** 幕墙圆角圆心（世界坐标）与圆角被切掉的一侧（象限符号）。 */
  arcX: number; arcZ: number; cutX: 1 | -1; cutZ: 1 | -1;
  /** 室内地面 / 吊顶底面（世界 y）。 */
  floorY: number; ceilingY: number;
  entrance: CanteenEntrance;
}

const INSET = 2, RECESS = 2.55, FLOOR = .24, CLEAR = 4.27;

function buildHall(id: CanteenId): CanteenHall {
  const record = buildings.find(item => item.id === id)!;
  const second = id === 'canteen-2';
  const x = record.position[0], z = record.position[2];
  const halfWidth = record.width / 2 - INSET, halfDepth = record.depth / 2 - INSET;
  const radius = halfDepth * .56;
  const wallHalfWidth = halfWidth - RECESS, wallHalfDepth = halfDepth - RECESS, wallRadius = radius - RECESS;
  // dining.ts 的本地坐标：圆角圆心在 (halfWidth - radius, -(halfDepth - radius))。
  const localCx = halfWidth - radius, localCz = halfDepth - radius;
  const arcX = second ? x - localCx : x + localCx;
  const arcZ = second ? z + localCz : z - localCz;
  const entrance: CanteenEntrance = second
    ? { x: x - wallHalfWidth, z: -360, width: 7.5, facing: 'west' }
    // 东侧入口避开正中（10,-184.4）的售卖机与「第一饭堂」导视牌，正对馆内的甘草水果车
    : { x: x + 11, z: z + wallHalfDepth, width: 8, facing: 'south' };
  return {
    id, name: record.name, x, z, halfWidth, halfDepth, radius, wallHalfWidth, wallHalfDepth, wallRadius,
    arcX, arcZ, cutX: second ? -1 : 1, cutZ: second ? 1 : -1,
    floorY: FLOOR, ceilingY: FLOOR + CLEAR, entrance,
  };
}

export const CANTEEN_HALLS: Record<CanteenId, CanteenHall> = {
  'canteen-1': buildHall('canteen-1'),
  'canteen-2': buildHall('canteen-2'),
};

/** 点 (px, pz) 是否位于食堂一层室内；margin 为距幕墙的额外内缩量（0 表示贴幕墙也算室内）。 */
export function insideHall(id: CanteenId, px: number, pz: number, margin = 0): boolean {
  const h = CANTEEN_HALLS[id];
  const dx = px - h.x, dz = pz - h.z;
  if (Math.abs(dx) > h.wallHalfWidth - margin || Math.abs(dz) > h.wallHalfDepth - margin) return false;
  const ax = px - h.arcX, az = pz - h.arcZ;
  if (ax * h.cutX > 0 && az * h.cutZ > 0 && Math.hypot(ax, az) > h.wallRadius - margin) return false;
  return true;
}

/** 点 (px, pz) 是否落在食堂外轮廓（含 0.24m 台基）内。 */
export function onHallPlinth(id: CanteenId, px: number, pz: number): boolean {
  const h = CANTEEN_HALLS[id];
  const halfW = h.halfWidth + INSET, halfD = h.halfDepth + INSET;
  return Math.abs(px - h.x) <= halfW && Math.abs(pz - h.z) <= halfD;
}
