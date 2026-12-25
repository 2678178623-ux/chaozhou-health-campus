/**
 * 教学楼一层教室场景 · 平面、座位与到达点（纯数据，无 Three.js 依赖）。
 *
 * 依据用户提供的小红书笔记《广东潮州卫职院教室》（P1 小教室 / P3 中阶梯教室 /
 * P4 大阶梯教室）整理。三间教室落在教学楼组团的实际翼楼范围内：
 * - 西翼北段：P3 中阶梯教室（后区经五级楼梯与大厅相接）；
 * - 西翼中段：P1 小教室（由大厅北侧进入）；
 * - 西翼南段：教学楼一层大厅（东侧门厅面向中庭）；
 * - 东翼：P4 大阶梯教室（后区抬高，经中庭东侧的室外台阶进入）。
 *
 * 所有坐标均为校园世界坐标（X 向东、Z 向南、Y 向上），地面标高与教学楼
 * 24cm 台基衔接，取 0.32m；一层吊顶与教学楼标准层高（4.65m）衔接，取 4.92m。
 */

export type ClassroomId = 'p1' | 'p3' | 'p4';
export type TeachingZone = ClassroomId | 'hall';

export type Rect = { minX: number; maxX: number; minZ: number; maxZ: number };

export const TEACHING_FLOOR_Y = 0.32;
export const TEACHING_CEILING_Y = 4.92;
export const TEACHING_WALL_THICKNESS = 0.32;

/** 教学楼组团（academic-buildings.ts）：东西两翼夹着中央庭院。 */
export const TEACHING_SITE = {
  centerX: -105,
  centerZ: -140,
  courtyard: { minX: -134.21, maxX: -75.79, minZ: -172, maxZ: -108 },
} as const;

/** P1 小教室：6 排 × 7 列单人课桌。 */
export const P1_RECT: Rect = { minX: -156.2, maxX: -143.4, minZ: -142.2, maxZ: -131.0 };
export const P1_GEOM = {
  centerX: -149.8,
  rows: 6,
  cols: 7,
  rowPitch: 1.38,
  colPitch: 1.48,
  firstRowDeskZ: -139.95,
  deskW: 0.76,
  deskD: 0.44,
  deskTopY: TEACHING_FLOOR_Y + 0.74,
  deskDepthOffset: 0.22,
  chairOffset: 0.66,
  chairBackOffset: 0.88,
} as const;

/** P3 中阶梯教室：6 排阶梯长桌，中央过道，后区不锈钢护栏。 */
export const P3_RECT: Rect = { minX: -160.4, maxX: -136.4, minZ: -158.0, maxZ: -142.7 };
export const P3_GEOM = {
  centerX: -148.4,
  rows: 6,
  rise: 0.16,
  step: 1.37,
  tierStart0: -153.0,
  deskLead: 0.23,
  blockSeats: 14,
  seatPitch: 0.72,
  blockLStart: -159.44,
  blockRStart: -147.44,
  stageMinZ: -157.7,
  stageMaxZ: -154.3,
  stageMinX: -158.2,
  stageMaxX: -138.6,
  stageHeight: 0.16,
  railZ: -144.62,
  railMinX: -155.9,
  railMaxX: -141.35,
  /** 后区通往大厅的五级楼梯（大厅东侧走廊内）。 */
  stair: { minX: -140.75, maxX: -138.05, bottomZ: -137.0, tread: 1.0, steps: 5 },
} as const;

/** P4 大阶梯教室：13 排扇形弧排，前墙双投影幕夹绿板。 */
export const P4_RECT: Rect = { minX: -74.7, maxX: -48.6, minZ: -140.0, maxZ: -113.0 };
export const P4_GEOM = {
  centerX: -61.65,
  rows: 13,
  seatsPerRow: 28,
  rise: 0.13,
  step: 1.22,
  tierStart0: -133.75,
  deskLead: 0.24,
  seatPitch: 0.82,
  halfSpan: 11.48,
  sag: 0.9,
  stageMinZ: -139.7,
  stageMaxZ: -135.8,
  stageMinX: -71.85,
  stageMaxX: -51.45,
  stageHeight: 0.22,
  /** 东翼中庭侧的抬高入口平台与九级室外台阶。 */
  landing: { minX: -79.5, maxX: -75.79, minZ: -117.4, maxZ: -113.2 },
  entrySteps: { minX: -79.2, maxX: -76.3, startZ: -113.2, tread: 0.5, count: 9, bottomY: 0.09 },
} as const;

/** 大厅（南侧主厅 + 沿 P1 东墙通往 P3 的走廊）。 */
export const HALL_MAIN: Rect = { minX: -160.8, maxX: -135.8, minZ: -130.68, maxZ: -113.6 };
export const HALL_EAST: Rect = { minX: -143.08, maxX: -135.8, minZ: -142.4, maxZ: -130.68 };

export const P3_TOP_FLOOR = TEACHING_FLOOR_Y + (P3_GEOM.rows - 1) * P3_GEOM.rise; // 1.12
export const P4_TOP_FLOOR = TEACHING_FLOOR_Y + (P4_GEOM.rows - 1) * P4_GEOM.rise; // 1.88

/** P3 大厅楼梯：0 级为大厅地面，5 级为 P3 后区平台。 */
export function p3StairHeight(x: number, z: number): number | null {
  const s = P3_GEOM.stair;
  if (x < s.minX || x > s.maxX || z > s.bottomZ || z < P3_RECT.maxZ) return null;
  const k = Math.max(0, Math.min(s.steps, Math.ceil((s.bottomZ - z) / s.tread)));
  return TEACHING_FLOOR_Y + k * P3_GEOM.rise;
}

/** 大厅东门外两级台阶。 */
export function hallPortalHeight(x: number, z: number): number | null {
  if (z < -122.2 || z > -119.8) return null;
  if (x >= -135.6 && x < -134.21) return TEACHING_FLOOR_Y;
  if (x >= -134.21 && x < -133.55) return 0.22;
  if (x >= -133.55 && x < -132.95) return 0.15;
  return null;
}

function rampDown(top: number, bottom: number, t: number) {
  return top + (bottom - top) * Math.max(0, Math.min(1, t));
}

/** P4 东翼入口平台与室外台阶高度。 */
export function p4EntryHeight(x: number, z: number): number | null {
  const l = P4_GEOM.landing;
  const s = P4_GEOM.entrySteps;
  if (x >= l.minX && x <= l.maxX && z >= l.minZ && z <= l.maxZ) return P4_TOP_FLOOR;
  const bottomZ = s.startZ + s.count * s.tread; // -108.7
  if (x >= s.minX && x <= s.maxX && z > s.startZ && z <= bottomZ + 0.001) {
    const m = Math.min(s.count, Math.max(1, Math.ceil((z - s.startZ) / s.tread)));
    // 九级踏步 + 末级落到地面：每级下降总高差的 1/10，与室外台阶几何一致。
    return rampDown(P4_TOP_FLOOR, s.bottomY, m / (s.count + 1));
  }
  return null;
}

export function p4Sag(x: number): number {
  const t = Math.max(-1, Math.min(1, (x - P4_GEOM.centerX) / P4_GEOM.halfSpan));
  return P4_GEOM.sag * t * t;
}

/** 第 i 排前端弧线所在的 Z（未加矢高）。 */
export function p4TierStart(i: number, x = P4_GEOM.centerX): number {
  return P4_GEOM.tierStart0 + i * P4_GEOM.step + p4Sag(x);
}

/** P4 排号（0 为最前一排），越界时收敛到首/末排。 */
export function p4RowAt(x: number, z: number): number {
  const zs = z - p4Sag(x);
  return Math.max(0, Math.min(P4_GEOM.rows - 1, Math.floor((zs - P4_GEOM.tierStart0) / P4_GEOM.step)));
}

export function p3TierAt(z: number): number {
  return Math.max(0, Math.min(P3_GEOM.rows - 1, Math.floor((z - P3_GEOM.tierStart0) / P3_GEOM.step)));
}

export function p3TierStart(i: number): number {
  return P3_GEOM.tierStart0 + i * P3_GEOM.step;
}

/** 教室 / 大厅地面标高；不在教学楼室内（含入口台阶与平台）时返回 null。 */
export function teachingFloorHeightAt(x: number, z: number): number | null {
  const pad = 0.5;
  // P4 大阶梯教室
  if (x >= P4_RECT.minX - pad && x <= P4_RECT.maxX + pad && z >= P4_RECT.minZ - pad && z <= P4_RECT.maxZ + pad) {
    if (z <= P4_GEOM.stageMaxZ + 0.02 && z >= P4_GEOM.stageMinZ - 0.2 && x >= P4_GEOM.stageMinX - 0.2 && x <= P4_GEOM.stageMaxX + 0.2) {
      return TEACHING_FLOOR_Y + P4_GEOM.stageHeight;
    }
    return TEACHING_FLOOR_Y + p4RowAt(x, z) * P4_GEOM.rise;
  }
  // 大厅东侧走廊的楼梯（先于 P3 检查，保证台阶连续）
  const stair = p3StairHeight(x, z);
  if (stair !== null) return stair;
  // P3 中阶梯教室
  if (x >= P3_RECT.minX - pad && x <= P3_RECT.maxX + pad && z >= P3_RECT.minZ - pad && z <= P3_RECT.maxZ + pad) {
    if (z <= P3_GEOM.stageMaxZ + 0.02 && z >= P3_GEOM.stageMinZ - 0.2 && x >= P3_GEOM.stageMinX - 0.2 && x <= P3_GEOM.stageMaxX + 0.2) {
      return TEACHING_FLOOR_Y + P3_GEOM.stageHeight;
    }
    return TEACHING_FLOOR_Y + p3TierAt(z) * P3_GEOM.rise;
  }
  // P1 小教室
  if (x >= P1_RECT.minX - pad && x <= P1_RECT.maxX + pad && z >= P1_RECT.minZ - pad && z <= P1_RECT.maxZ + pad) {
    return TEACHING_FLOOR_Y;
  }
  // 大厅主厅与东侧走廊
  if (
    (x >= HALL_MAIN.minX - pad && x <= HALL_MAIN.maxX + pad && z >= HALL_MAIN.minZ - pad && z <= HALL_MAIN.maxZ + pad) ||
    (x >= HALL_EAST.minX - pad && x <= HALL_EAST.maxX + pad && z >= HALL_EAST.minZ - pad && z <= HALL_EAST.maxZ + pad)
  ) return TEACHING_FLOOR_Y;
  // 大厅东门外两级台阶
  const portal = hallPortalHeight(x, z);
  if (portal !== null) return portal;
  // P4 东翼入口平台与室外台阶
  const entry = p4EntryHeight(x, z);
  if (entry !== null) return entry;
  return null;
}

export function insideTeachingInterior(x: number, z: number) {
  return teachingFloorHeightAt(x, z) !== null;
}

function inRect(r: Rect, x: number, z: number) {
  return x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
}

/** 当前所在的教学楼分区：P1 / P3 / P4 / 大厅；不在室内返回 null。 */
export function teachingZoneAt(x: number, z: number): TeachingZone | null {
  if (inRect(P4_RECT, x, z)) return 'p4';
  if (inRect(P3_RECT, x, z)) return 'p3';
  if (inRect(P1_RECT, x, z)) return 'p1';
  if (inRect(HALL_MAIN, x, z) || inRect(HALL_EAST, x, z)) return 'hall';
  return null;
}

export type ClassroomMeta = {
  id: ClassroomId;
  stopId: `teaching-${ClassroomId}`;
  code: string;
  name: string;
  shortName: string;
  kind: string;
  seats: number;
  layout: string;
  photo: string;
  accent: string;
  soft: string;
  tags: string[];
  description: string;
  sourceNote: string;
};

export const CLASSROOMS: Record<ClassroomId, ClassroomMeta> = {
  p1: {
    id: 'p1',
    stopId: 'teaching-p1',
    code: 'P1',
    name: 'P1 小教室',
    shortName: '小教室',
    kind: '小班教室',
    seats: 42,
    layout: '6 排 × 7 列 · 单人课桌',
    photo: '小红书笔记 1/4',
    accent: '#b77a2e',
    soft: '#fff2dd',
    tags: ['浅黄木纹单人课桌', '灰塑壳椅 + 白色钢架', '墨绿褶皱窗帘', '推拉绿板', '悬吊 LED 灯'],
    description: '左侧整墙大窗配墨绿窗帘，浅黄木纹单人课桌配灰色塑料椅和白色钢架；前墙为木框推拉绿板与浅木讲台，吊顶悬吊多组长条 LED 灯与嵌入式空调。',
    sourceNote: '参考小红书笔记第 1 张照片（1/4）',
  },
  p3: {
    id: 'p3',
    stopId: 'teaching-p3',
    code: 'P3',
    name: 'P3 中阶梯教室',
    shortName: '中阶梯教室',
    kind: '中型阶梯教室',
    seats: 168,
    layout: '6 排 × 28 座 · 中央过道',
    photo: '小红书笔记 3/4',
    accent: '#0f6b67',
    soft: '#e3f4ef',
    tags: ['六排阶梯长桌', '中央过道', '两侧整墙墨绿窗帘', '后区不锈钢护栏', '投影幕 + 绿板'],
    description: '六排由前向后逐级升高的长条桌，中央留过道；左右两侧为整墙墨绿褶皱窗帘与白色壁柱，后区平台设不锈钢护栏；前墙挂投影幕和白板式绿板，讲台正面为暖橙色。',
    sourceNote: '参考小红书笔记第 2 张照片（3/4）',
  },
  p4: {
    id: 'p4',
    stopId: 'teaching-p4',
    code: 'P4',
    name: 'P4 大阶梯教室',
    shortName: '大阶梯教室',
    kind: '大型扇形阶梯教室',
    seats: 364,
    layout: '13 排 × 28 座 · 扇形弧排',
    photo: '小红书笔记 4/4',
    accent: '#9b5c2c',
    soft: '#f8ead9',
    tags: ['扇形弧排长桌', '浅木桌面 + 灰色钢管扶手', '木色椅背', '双投影幕夹绿板', '悬吊长条灯与嵌入式空调'],
    description: '十三排扇形弧线长桌向讲台收拢，逐级升高；浅木色桌面配灰色钢管扶手和木色椅背；前墙两块投影幕夹着绿色黑板，中央为灰橙拼色讲台，吊顶悬吊成排长条灯。',
    sourceNote: '参考小红书笔记第 3 张照片（4/4）',
  },
};

export const CLASSROOM_IDS: ClassroomId[] = ['p1', 'p3', 'p4'];
export const TOTAL_CLASSROOM_SEATS = CLASSROOMS.p1.seats + CLASSROOMS.p3.seats + CLASSROOMS.p4.seats;

const STOP_TO_CLASSROOM: Record<string, ClassroomId> = {
  'teaching-p1': 'p1',
  'teaching-p3': 'p3',
  'teaching-p4': 'p4',
};

export function classroomForStop(id: string | null | undefined): ClassroomId | null {
  return id ? STOP_TO_CLASSROOM[id] ?? null : null;
}

export function classroomAt(x: number, z: number): ClassroomId | null {
  const zone = teachingZoneAt(x, z);
  return zone === 'p1' || zone === 'p3' || zone === 'p4' ? zone : null;
}

export type ClassroomArrival = {
  position: [number, number, number];
  target: [number, number, number];
};

/** 进入每间教室时的第一人称到达机位（正对照片所见的教室纵深）。 */
export const CLASSROOM_ARRIVALS: Record<ClassroomId, ClassroomArrival> = {
  p1: {
    position: [-145.25, TEACHING_FLOOR_Y + 2.2, -131.55],
    target: [-151.4, TEACHING_FLOOR_Y + 1.72, -140.9],
  },
  p3: {
    position: [P3_GEOM.centerX, P3_TOP_FLOOR + 2.2, -143.2],
    target: [-148.05, P3_TOP_FLOOR + 0.98, -157.4],
  },
  p4: {
    position: [-50.95, P4_TOP_FLOOR + 2.2, -114.65],
    target: [-60.4, P4_TOP_FLOOR + 1.08, -136.6],
  },
};

/** `teaching-hall` 目的地：停在东门内侧，面向大厅、导览立牌与 P1 入口。 */
export const TEACHING_HALL_STOP = 'teaching-hall';
export const HALL_ARRIVAL: ClassroomArrival = {
  position: [-137.35, TEACHING_FLOOR_Y + 2.2, -121.0],
  target: [-151.6, TEACHING_FLOOR_Y + 1.62, -124.1],
};

/** 支持 `?walk=teaching-p1|p3|p4` 的到达机位；其它地点返回 null。 */
export function classroomArrival(id: string): ClassroomArrival | null {
  const room = classroomForStop(id);
  if (!room) return null;
  const pose = CLASSROOM_ARRIVALS[room];
  return { position: [...pose.position], target: [...pose.target] };
}

/** 教学楼室内目的地（含大厅）；其它地点返回 null。 */
export function teachingInteriorForStop(id: string | null | undefined): TeachingZone | null {
  if (id === TEACHING_HALL_STOP) return 'hall';
  return classroomForStop(id);
}

/** 教学楼室内到达机位：`teaching-p1|p3|p4|hall`。 */
export function teachingArrival(id: string): ClassroomArrival | null {
  if (id === TEACHING_HALL_STOP) return { position: [...HALL_ARRIVAL.position], target: [...HALL_ARRIVAL.target] };
  return classroomArrival(id);
}

/** 便于测试与 UI 展示：每个教室的平面中心、尺寸。 */
export function classroomRect(id: ClassroomId): Rect {
  return id === 'p1' ? P1_RECT : id === 'p3' ? P3_RECT : P4_RECT;
}

/**
 * 跟随镜头在教室内的遮挡盒（世界坐标 [minX, minY, minZ, maxX, maxY, maxZ]）：
 * 四周墙体与吊顶，防止第三人称镜头穿出教室或越过吊顶。
 */
export function teachingCameraBlockers(): [number, number, number, number, number, number][] {
  const boxes: [number, number, number, number, number, number][] = [];
  const y0 = TEACHING_FLOOR_Y - 0.8;
  const y1 = TEACHING_CEILING_Y + 0.4;
  function perimeter(r: Rect, inset = 0.04) {
    const t = 0.28;
    // 西 / 东
    boxes.push([r.minX - t, y0, r.minZ - t, r.minX + inset, y1, r.maxZ + t]);
    boxes.push([r.maxX - inset, y0, r.minZ - t, r.maxX + t, y1, r.maxZ + t]);
    // 北 / 南
    boxes.push([r.minX, y0, r.minZ - t, r.maxX, y1, r.minZ + inset]);
    boxes.push([r.minX, y0, r.maxZ - inset, r.maxX, y1, r.maxZ + t]);
    // 吊顶
    boxes.push([r.minX, TEACHING_CEILING_Y - 0.03, r.minZ, r.maxX, TEACHING_CEILING_Y + 0.35, r.maxZ]);
  }
  perimeter(P1_RECT);
  perimeter(P3_RECT);
  perimeter(P4_RECT);
  // 大厅：外墙 + P1 东墙/南墙 + 吊顶（保留主厅与东侧走廊之间的开口）
  boxes.push([-161.1, y0, -131.0, -160.76, y1, -113.3]);
  boxes.push([-161.1, y0, -113.64, -135.5, y1, -113.3]);
  boxes.push([-135.7, y0, -142.75, -135.3, y1, -113.3]);
  boxes.push([-143.4, y0, -142.75, -135.5, y1, -142.36]);
  boxes.push([-143.44, y0, -142.58, -143.04, y1, -130.6]);
  boxes.push([-156.6, y0, -131.04, -143.04, y1, -130.64]);
  boxes.push([HALL_MAIN.minX, TEACHING_CEILING_Y - 0.03, HALL_MAIN.minZ, HALL_MAIN.maxX, TEACHING_CEILING_Y + 0.35, HALL_MAIN.maxZ]);
  boxes.push([HALL_EAST.minX, TEACHING_CEILING_Y - 0.03, HALL_EAST.minZ, HALL_EAST.maxX, TEACHING_CEILING_Y + 0.35, HALL_EAST.maxZ]);
  return boxes;
}
