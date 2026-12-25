import type { Group } from 'three';
import type { Boxes, BuildingKit } from './buildings';
import { addFacadeSign } from './facade-sign';
import type { CampusBuilding } from './types';

type Finish = keyof BuildingKit['materials'];

// Work in elevation coordinates, keeping all four faces in the building's
// existing instance batches. Positive relief projects out from the wall.
function elevation(b: Boxes, normal: 'x' | 'z', face: number, direction: -1 | 1) {
  function panel(material: Finish, start: number, end: number, bottom: number, top: number, relief: number, depth: number) {
    const centre = (start + end) / 2, y = (bottom + top) / 2;
    const plane = face + direction * (relief + depth / 2);
    if (normal === 'x') b.box(material, plane, y, centre, depth, top - bottom, end - start);
    else b.box(material, centre, y, plane, end - start, top - bottom, depth);
  }
  function glass(start: number, end: number, bottom: number, top: number, columns: number, rows: number) {
    panel('glass', start, end, bottom, top, 0, 0.16);
    for (let i = 1; i < columns; i++) {
      const u = start + i * (end - start) / columns;
      panel('steel', u - 0.075, u + 0.075, bottom, top, 0.16, 0.22);
    }
    for (let i = 1; i < rows; i++) {
      const y = bottom + i * (top - bottom) / rows;
      panel('steel', start, end, y - 0.075, y + 0.075, 0.16, 0.15);
    }
  }
  function blades(start: number, end: number, count: number, bottom: number, top: number, depth: number) {
    for (let i = 1; i < count; i++) {
      const u = start + i * (end - start) / count;
      panel('white', u - 0.25, u + 0.25, bottom, top, 0, depth);
    }
  }
  return { panel, glass, blades };
}

// campus 0–9 s, 35–40 s and upload 33/68 s show the L opening towards
// the hill. The smaller two-storey volume stands on the far side of its court.
export function addTrainingCenter(group: Group, b: Boxes, building: CampusBuilding, _kit: BuildingKit) {
  group.scale.set(building.width / 110, 1, building.depth / 80);
  b.box('paving', 0, 0.1, 0, 110, 0.4, 80);
  b.box('roseStone', 0, 15.5, 20.5, 94, 31, 23);
  b.box('roseStone', -35.5, 15.5, -12.5, 23, 31, 43);

  const front = elevation(b, 'z', 32, 1);
  const side = elevation(b, 'x', -47, -1);
  for (const [start, end] of [[-49, -41], [-24, -22], [-16, -14], [41, 47]]) {
    front.panel('roseStone', start, end, 0.3, 31, 0, 2);
  }
  for (const [start, end] of [[-41, -24], [-22, -16], [-14, 41]]) {
    front.panel('roseStone', start, end, 28, 31, 0, 2);
    front.panel('roseStone', start, end, 5.4, 6.7, 0, 2);
  }
  front.glass(-41, -24, 6.7, 28, 8, 12);
  front.glass(-41, -24, 0.9, 5.4, 8, 2);
  front.glass(-22, -16, 0.3, 28, 2, 5);
  front.glass(-14, 41, 0.3, 5.4, 24, 2);
  front.glass(-14, 41, 6.7, 28, 40, 8);
  front.blades(-14, 41, 20, 6.7, 28, 2.35);
  for (let i = 1; i < 4; i++) {
    const x = -14 + i * 55 / 4;
    front.panel('roseStone', x - 0.65, x + 0.65, 0.3, 28, 0, 2.4);
  }
  for (let i = 1; i < 4; i++) {
    const y = 6.7 + i * 5.325;
    front.panel('dark', -14, 41, y - 0.65, y + 0.65, 0.16, 0.3);
    front.panel('concrete', -22, -16, y - 0.4, y + 0.4, 0.16, 0.6);
  }
  // The entrance canopy and its perimeter beams project over the stairs.
  b.box('zincRoof', -32.5, 5.45, 35.5, 18, 0.24, 5.5);
  for (let i = 0; i <= 8; i++) b.box('steel', -41.5 + i * 2.25, 5.22, 35.5, 0.15, 0.23, 5.5);
  for (let i = 0; i < 4; i++) {
    const depth = 6.5 - i * 0.75;
    b.box('concrete', -32.5, 0.38 + i * 0.08, 32 + depth / 2, 18, 0.16 * (i + 1), depth);
  }
  addFacadeSign(group, '培训中心', [-45, 22.5, 34.09], 2.65, 10.8, 0, '#8d642d', true);

  for (const [start, end] of [[-34, -28], [6, 12], [16, 18], [27, 32]]) {
    side.panel('roseStone', start, end, 0.3, 31, 0, 2);
  }
  for (const [start, end] of [[-28, 6], [12, 16], [18, 27]]) {
    side.panel('roseStone', start, end, 28, 31, 0, 2);
    side.panel('roseStone', start, end, 5.4, 6.7, 0, 2);
  }
  side.glass(-28, 6, 0.3, 5.4, 18, 2);
  side.glass(12, 16, 0.3, 5.4, 2, 2);
  side.glass(18, 27, 0.3, 5.4, 4, 2);
  side.glass(18, 27, 6.7, 28, 5, 12);
  for (let floor = 0; floor < 4; floor++) {
    const y = 7.45 + floor * 5.325;
    side.glass(-28, 6, y, y + 3.55, 30, 2);
    side.glass(12, 16, y, y + 3.55, 3, 2);
  }
  for (let i = 0; i < 3; i++) {
    const start = -28 + i * 34 / 3;
    side.blades(start, start + 34 / 3, 5, 6.7, 28, 2.25);
    if (i) side.panel('roseStone', start - 0.55, start + 0.55, 0.3, 28, 0, 2.05);
  }
  addFacadeSign(group, '培训中心', [-49.09, 22.5, -31], 2.65, 10.8, -Math.PI / 2, '#8d642d', true);

  // Inner faces, service ends and the recessed roof inside the parapet.
  const yard = elevation(b, 'z', 9, -1), wing = elevation(b, 'x', -24, 1);
  yard.glass(-22.5, 44, 0.3, 28.4, 36, 10);
  wing.glass(-31, 8, 0.3, 28.4, 20, 10);
  yard.blades(-22.5, 44, 15, 0.3, 28.4, 1.25);
  wing.blades(-31, 8, 9, 0.3, 28.4, 1.25);
  const end = elevation(b, 'x', 47, 1), rear = elevation(b, 'z', -34, -1);
  for (let i = 0; i < 5; i++) {
    const y = 1.45 + i * 5.55;
    end.glass(18, 19.5, y, y + 3.5, 1, 2);
    end.glass(22, 23.5, y, y + 3.5, 1, 2);
    rear.glass(-42, -29, y, y + 3.45, 6, 2);
  }
  b.box('roof', 0, 31.1, 20.5, 92.8, 0.2, 21.8);
  b.box('roof', -35.5, 31.1, -11.9, 21.8, 0.2, 43);
  b.box('ivory', -35.5, 32.4, -4, 6.8, 2.4, 30);
  b.box('concrete', -35.5, 33.63, -4, 6, 0.12, 29);
  b.box('roseStone', -1, 31.65, 33.7, 96, 1.3, 0.6);
  b.box('roseStone', 11.5, 31.65, 9.3, 71, 1.3, 0.6);
  b.box('roseStone', -48.7, 31.65, -0.3, 0.6, 1.3, 67.4);
  b.box('roseStone', -24.3, 31.65, -12.2, 0.6, 1.3, 43.6);
  b.box('roseStone', -36.5, 31.65, -33.7, 23.8, 1.3, 0.6);
  b.box('roseStone', 46.7, 31.65, 21.5, 0.6, 1.3, 23.8);
  for (let i = 0; i < 13; i++) b.box('steel', -36 + i * 6, 33.6, 32.4, 0.13, 5.2, 0.14);
  for (const y of [33.1, 35.6]) b.box('steel', 0, y, 32.52, 74, 0.11, 0.13);
  addFacadeSign(group, '广东潮州卫生健康职业学院', [0, 34.65, 32.7], 73, 4.1, 0, '#ba1037');

  // Low annex, attached by a glazed link, with three planted flights to the court.
  b.box('roseStone', 25.5, 6, -15.5, 33, 12, 33);
  b.box('roseStone', 30, 4.9, 5, 14, 9.8, 8);
  elevation(b, 'x', 23, -1).glass(1, 9, 0.3, 9.4, 4, 4);
  elevation(b, 'x', 37, 1).glass(1, 9, 0.3, 9.4, 4, 4);
  const annex = elevation(b, 'x', 9, -1);
  annex.glass(-28, -21, 2.8, 10, 4, 3);
  annex.glass(-10, -3, 2.8, 10, 4, 3);
  const garden = elevation(b, 'z', -32, -1), parking = elevation(b, 'x', 42, 1);
  for (let i = 0; i < 9; i++) {
    garden.glass(12 + i * 3.1, 13.7 + i * 3.1, 3, 10.8, 1, 2);
    parking.glass(-29 + i * 3.1, -27.3 + i * 3.1, 1, 10.8, 1, 2);
  }
  for (let i = 0; i < 12; i++) {
    const h = (i + 1) * 2.5 / 12;
    const x = 9 - (11.5 - i) * 0.65;
    b.box('concrete', x, 0.3 + h / 2, -15.5, 0.65, h, 28);
    for (const z of [-20, -11]) b.box('plant', x, h + 0.56, z, 0.65, 0.6, 1.8);
  }
  b.box('roof', 25.5, 12.12, -15.5, 31.6, 0.24, 31.6);
  for (const x of [15, 22, 29, 36]) for (const z of [-25, -7]) {
    b.box('concrete', x, 12.9, z, 2.6, 1.4, 1.85);
    b.box('dark', x, 13.65, z, 1.4, 0.12, 1.4);
  }
  for (const x of [0, 22, 40]) b.box('plant', x, 0.85, 36.5, 14, 1.15, 2.6);
}

// upload 162/172 s and orbit 14 s show a continuous high window, three
// narrow slots, a recessed entrance and a separate outer frame on the plaza.
export function addGym(group: Group, b: Boxes, building: CampusBuilding, _kit: BuildingKit) {
  group.scale.set(building.width / 100, 1, building.depth / 75);
  b.box('paving', 0, 0.1, 0, 100, 0.4, 75);
  // 中空的大厅外壳（室内由 gym-interior.ts 建模）：外轮廓、玻璃分格、竖缝与屋面保持原样，
  // 内部拆成 0.6m 厚的四面墙板 + 挑檐底面 + 一层内收 2.5m 的门廊墙。正面（z=−26.5，
  // 面向足球场与漫游到达点）中间留出 11.8m 宽的入口门洞，玩家可从中直接走进室内。
  b.box('roseStone', -3, 15.5, 28.7, 86, 22, 0.6);
  b.box('roseStone', -3, 15.5, -28.7, 86, 22, 0.6);
  b.box('roseStone', 39.7, 15.5, 0, 0.6, 22, 56.8);
  b.box('roseStone', -45.7, 15.5, 0, 0.6, 22, 56.8);
  for (const side of [-1, 1]) {
    b.box('roseStone', -3, 4.35, side * 27.75, 86, 0.3, 2.5); // 挑檐 / 门廊顶板底面
    // 一层外墙（z=±26.5）：背面整面实墙，正面中间留出 11.8m 门洞 x∈[−8.4, 3.4]。
    if (side === 1) b.box('roseStone', -3, 2.4, 26.2, 86, 4.2, 0.6);
    else {
      b.box('roseStone', -27.2, 2.4, -26.2, 37.6, 4.2, 0.6);
      b.box('roseStone', 21.7, 2.4, -26.2, 36.6, 4.2, 0.6);
      b.box('roseStone', -2.5, 4.35, -26.2, 11.8, 0.3, 0.6); // 门洞过梁
    }
  }
  b.box('roseStone', 39.7, 2.4, 0, 0.6, 4.2, 51.8);
  b.box('roseStone', -45.7, 2.4, 0, 0.6, 4.2, 51.8);
  for (const direction of [-1, 1] as const) {
    const wall = elevation(b, 'z', direction * 29, direction);
    const entry = elevation(b, 'z', direction * 26.5, direction);
    const centre = direction * 13, windowStart = centre - 25, windowEnd = centre + 25;
    wall.glass(windowStart, windowEnd, 8.4, 24, 26, 8);
    wall.blades(windowStart, windowEnd, 13, 8.4, 24, 1.2);
    for (const y of [12.3, 20.1]) wall.panel('steel', windowStart, windowEnd, y - 0.35, y + 0.35, 0.16, 0.3);
    for (const u of [23, 28, 33]) wall.glass(-direction * u - 1, -direction * u + 1, 6.4, 24, 1, 8);
    // 正面（−z）中间一跨留给敞开的入口门洞（x −8.4..3.4），两侧与背面照旧做通高玻璃。
    if (direction === -1) {
      entry.glass(-35, -8.4, 0.7, 4.5, 13, 2);
      entry.glass(3.4, 30, 0.7, 4.5, 13, 2);
    } else entry.glass(-35, 30, 0.7, 4.5, 32, 2);
    for (let i = 0; i <= 5; i++) entry.panel('roseStone', -35.6 + 13 * i, -34.4 + 13 * i, 0.3, 4.5, 0, 2.5);
    // 入口平台三级台阶（自外向内 0.45 → 0.575 → 0.7，顶级与室内楼面齐平；正面门洞处照常通行）。
    for (let i = 0; i < 3; i++) entry.panel('concrete', -36, 31, 0.3, 0.45 + i * 0.125, 0, 5.2 - i * 0.75);
    b.box('roseStone', 45.25, 5.25, direction * 28, 1.5, 10.5, 2);
  }
  addFacadeSign(group, '体育馆', [-40.7, 20.4, 29.1], 2.85, 8, 0, '#936c26', true);
  b.box('zincRoof', -18, 4.44, 30, 21, 0.18, 6.5);
  for (const x of [-28, -23, -18, -13, -8]) b.box('steel', x, 4.25, 30, 0.2, 0.24, 6.4);

  // The plaza-side elevation has a two-level open gallery below a solid
  // screen. The strip of tall slots is confined to the entrance end.
  const plaza = elevation(b, 'x', 46, 1), west = elevation(b, 'x', -46, -1);
  elevation(b, 'x', 40, 1).glass(-24, 23, 0.7, 4.4, 20, 2);
  west.glass(-24, 24, 9, 23, 16, 5);
  west.blades(-24, 24, 8, 9, 23, 1.25);
  for (const z of [-19, -9.5, 0, 9.5, 19]) b.box('roseStone', 45.25, 5.25, z, 1, 10.5, 1);
  b.box('roseStone', 43, 7.25, 0, 6, 1.5, 54);
  b.box('roseStone', 43, 18.5, 0, 6, 16, 58);
  for (let i = 0; i < 6; i++) plaza.glass(3 + i * 3, 4.5 + i * 3, 12.4, 24, 1, 6);
  addFacadeSign(group, '体育馆', [46.1, 20.4, 23.5], 2.65, 7.8, Math.PI / 2, '#936c26', true);

  // Standing seams and a raised ridge run across the large-span sheet roof.
  b.box('zincRoof', 0, 26.7, 0, 89.8, 0.4, 56.6);
  for (let x = -43; x <= 43; x += 1.6) b.box('zincRoof', x, 27.02, 0, 0.18, 0.28, 56.6);
  b.box('concrete', 0, 27.23, 0, 90, 0.22, 0.55);
  for (const side of [-1, 1]) {
    b.box('roseStone', 0, 27.25, side * 28.65, 92, 1.5, 0.7);
    b.box('roseStone', side * 45.45, 27.25, 0, 1.1, 1.5, 56.6);
  }
}
