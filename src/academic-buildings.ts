import type { Group } from 'three';
import type { Boxes, BuildingKit } from './buildings';
import type { CampusBuilding, Point3 } from './types';
import { addFacadeSign, addSchoolSeal } from './facade-sign';

type Box = Boxes['box'];
const storey = 4.65;
const plinth = 0.3;
const ink = '#911d32';
const bronze = '#80612d';

// Coordinates on a wall run left to right when viewed from outside. Keep every
// wing in the building's shared instance batches, even for the turning blocks.
function wall(box: Box, x: number, z: number, yaw: number): Box {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return (material, u, y, v, w, h, d, ry = 0, rz = 0) =>
    box(material, x + c * u + s * v, y, z - s * u + c * v, w, h, d, yaw + ry, rz);
}

// Narrow transoms, grey louvres and a projecting sill divide the continuous
// classroom windows. The first three labs have ochre piers, visible in daily 09.
function classroomWindows(face: Box, length: number, floors: number, ochre: boolean, entrance = false) {
  const count = Math.max(1, Math.round(length / 10));
  const bay = length / count;
  for (let f = 0; f < floors; f++) {
    const y = plinth + f * storey;
    const center = y + 2.3;
    const split = f === 0 && entrance;
    const glass = (u: number, width: number) => {
      face('glass', u, center, 0.08, width, 2.52, 0.18);
      face('steel', u, center + 0.69, 0.22, width, 0.095, 0.12);
      face(ochre ? 'stone' : 'concrete', u, y + 0.9, 0.24, width + 0.28, 0.24, 0.56);
    };
    if (split) {
      for (const side of [-1, 1]) glass(side * (length + 10) / 4, (length - 10) / 2);
      face('dark', 0, y + 1.95, 0.16, 9.8, 3.9, 0.36);
      face('glass', 0, y + 1.77, 0.4, 7.7, 3.54, 0.16);
      for (const u of [-3.9, -1.3, 1.3, 3.9]) face('steel', u, y + 1.8, 0.52, 0.16, 3.6, 0.18);
      face('concrete', 0, y + 4, 1.14, 11.2, 0.38, 2.4);
    } else glass(0, length);
    for (let i = 0; i <= count; i++) {
      const u = i * bay - length / 2;
      if (!split || Math.abs(u) > 6) {
        face(ochre ? 'orange' : 'steel', u, center, 0.27, 1.3, 2.7, 0.43);
        face('dark', u - 0.43, center, 0.51, 0.14, 2.55, 0.08);
      }
      if (i < count) for (let j = 1; j <= 3; j++) {
        const mullion = u + bay * j / 4;
        if (!split || Math.abs(mullion) > 5.25)
          face('concrete', mullion, center, 0.21, 0.11, 2.6, 0.13);
      }
    }
    if (ochre && f > 0) face('ivory', 0, y + 3.77, 0.26, length + 1.5, 0.3, 0.65);
  }
}

// Low open service racks, risers and grouped units from orbit 16 and the
// library approach in upload 057s. Keep a walking strip around each rack.
function roofServices(box: Box, x: number, roof: number, wing: number, start: number, end: number) {
  const deck = roof + 0.46;
  const half = wing * 0.32;
  const length = Math.min(25, (end - start) * 0.4);
  const center = end - 4.2 - length / 2;
  const rise = 1.65;
  const spacing = length / 4;
  for (const side of [-1, 1]) {
    const legX = x + side * half;
    box('steel', legX, deck + rise, center, 0.24, 0.2, length + 0.4);
    box('steel', legX, deck + 0.15, (end + start) / 2, 0.33, 0.3, end - start - 4);
    for (let row = -2; row <= 2; row++)
      box('steel', legX, deck + rise / 2, center + row * spacing, 0.2, rise, 0.2);
  }
  const brace = Math.hypot(half * 2, spacing);
  for (let row = -2; row <= 2; row++) {
    const z = center + row * spacing;
    box('steel', x, deck + rise, z, 2 * half, 0.21, 0.19);
    if (row < 2)
      box('steel', x, deck + rise - 0.09, z + spacing / 2, brace, 0.15, 0.16,
        (row % 2 === 0 ? 1 : -1) * Math.atan2(spacing, half * 2));
  }
  const mechanical = start + (center - length / 2 - start) / 2;
  box('steel', x, deck + 0.23, mechanical, 8.4, 0.46, 12.8);
  for (const row of [-1, 0, 1]) {
    const z = mechanical + row * 4.1;
    box('concrete', x, deck + 1.41, z, 6.2, 1.9, 3.32);
    box('white', x, deck + 2.46, z, 6.35, 0.21, 3.47);
    for (const side of [-1, 1]) {
      box('dark', x + side * 1.42, deck + 2.6, z, 2.1, 0.12, 2.1);
      box('steel', x + side * 3.13, deck + 1.48, z, 0.14, 1.14, 2.55);
    }
  }
}

function gallery(face: Box, length: number, floors: number, stair = false) {
  for (let f = 0; f < floors; f++) {
    const y = plinth + f * storey;
    face('glass', 0, y + 2.2, 0.07, length - 1, 2.8, 0.17);
    for (let u = -length / 2 + 4; u < length / 2; u += 7.8)
      face('ivory', u, y + 2.2, 0.16, 0.55, 3.1, 0.36);
    if (f === 0) continue;
    face('concrete', 0, y - 0.18, 1.36, length, 0.36, 2.72);
    const parapet = (start: number, end: number) => {
      face('white', (start + end) / 2, y + 0.56, 2.54, end - start, 1.12, 0.36);
      face('stone', (start + end) / 2, y + 1.18, 2.54, end - start, 0.12, 0.4);
    };
    if (stair) {
      parapet(-length / 2, -4.7);
      parapet(-2.8, length / 2);
    } else parapet(-length / 2, length / 2);
  }
  face('white', 0, plinth + floors * storey - 0.08, 1.36, length, 0.44, 2.72);
}

// An exposed return stair sits between the two galleries. Each pair of flights
// terminates on a landing at the next corridor level.
function returnStair(box: Box, z: number, floors: number, teaching: boolean) {
  const finish = teaching ? 'orange' : 'ivory';
  const h = floors * storey;
  for (const side of [-1, 1]) box(finish, side * 4.85, plinth + h / 2, z + 2.5, 0.65, h, 5.5);
  for (let f = 0; f < floors - 1; f++) {
    const y = plinth + f * storey;
    for (const dir of [1, -1]) {
      const base = y + (dir === 1 ? 0 : storey / 2);
      const centerZ = z + (dir === 1 ? 1.25 : 3.75);
      for (let step = 0; step < 8; step++)
        box('concrete', dir * (step - 3.5) * 0.72, base + (step + 1) * storey / 16 - 0.16, centerZ, 0.72, 0.32, 2.5);
      box(finish, 0, base + storey / 4 + 0.53, centerZ - dir * 1.14, 6.18, 1.3, 0.22, 0, dir * Math.atan(storey / 11.52));
      box(finish, dir * 3.72, base + storey / 2 - 0.2, z + 2.5, 1.74, 0.4, 5);
      box(finish, dir * 3.72, base + storey / 2 + 0.54, z + 4.88, 1.74, 1.08, 0.24);
    }
  }
  box('white', 0, plinth + h + 0.15, z + 2.5, 10.8, 0.42, 5.8);
}

export function addAcademicBuilding(group: Group, batch: Boxes, building: CampusBuilding, _kit: BuildingKit) {
  const { id, floors } = building;
  const teaching = id === 'teaching';
  const hillside = ['training-1', 'training-2', 'training-3'].includes(id);
  const canal = ['training-4', 'training-5', 'training-6', 'admin'].includes(id);
  const plaza = id === 'training-5' || id === 'training-6';
  // Top-down reference: the hillside courts face the slope, and the four
  // opposite-bank courts open in pairs. Keep the original rectangular bounds.
  const yaw = hillside ? -Math.PI / 2 : id === 'training-4' || id === 'training-6' ? Math.PI : 0;
  const w = hillside ? building.depth : building.width;
  const d = hillside ? building.width : building.depth;
  const box = wall(batch.box.bind(batch), 0, 0, yaw);
  const wing = w * (teaching ? 0.246 : 0.236);
  const inner = w / 2 - wing;
  const cross = teaching ? 0 : 15;
  const h = floors * storey, roof = plinth + h;
  const head = d / 2;
  const back = -head + cross;
  const canalSide = yaw === 0 ? -1 : 1;
  const name = id === 'admin' ? '行政楼' : building.name;
  const sign = (text: string, x: number, y: number, z: number, width: number, height: number, normal: number, color: string, vertical = true) => {
    const pos: Point3 = [x * Math.cos(yaw) + z * Math.sin(yaw), y, z * Math.cos(yaw) - x * Math.sin(yaw)];
    addFacadeSign(group, text, pos, width, height, normal + yaw, color, vertical);
  };

  // Single paving plane and solid podium under every wing, with an inset
  // rooftop and intermittent equipment on both sides of the courtyard.
  box('paving', 0, plinth / 2, 0, w + 2, plinth, d + 2);
  function block(x: number, z: number, width: number, depth: number) {
    const base = canal ? storey : 0;
    if (base) box('dark', x, plinth + base / 2, z, width, base, depth);
    box('ivory', x, plinth + (h + base) / 2, z, width, h - base, depth);
    if (canal) {
      box('dark', x, roof - 0.25, z, width + 1.16, 0.5, depth);
      box('steel', x, roof + 0.1, z, width + 1.52, 0.2, depth);
    }
    box('roof', x, roof + 0.23, z, width, 0.46, depth);
    for (const side of [-1, 1]) {
      box(canal ? 'steel' : 'white', x + side * (width - 0.4) / 2, roof + 0.91, z, 0.4, 0.9, depth);
      box(canal ? 'steel' : 'white', x, roof + 0.91, z + side * (depth - 0.4) / 2, width - 0.8, 0.9, 0.4);
    }
  }
  if (!teaching) {
    block(0, -head + cross / 2, w, cross);
    classroomWindows(wall(box, 0, -head, Math.PI), w - 18, floors, hillside, true);
    if (canal) {
      box('dark', 0, roof - 0.25, -head - 0.36, w + 1.16, 0.5, 0.72);
      box('steel', 0, roof + 0.1, -head - 0.45, w + 1.52, 0.2, 0.9);
    }
    if (plaza) {
      // The two rear wings face the library axis. Their outside corners carry
      // the paired ⑤ / ⑥ plaques seen through the gate, both facing world +X.
      const outer = -canalSide;
      const face = wall(box, outer * w / 2, 0, outer * Math.PI / 2);
      const slit = outer * (head - 7);
      for (let f = 1; f < floors; f++) {
        const y = plinth + f * storey;
        face('glass', slit, y + 2.32, 0.08, 0.82, 4.36, 0.18);
        face('steel', slit, y + 2.66, 0.22, 0.84, 0.15, 0.14);
      }
      face('dark', 0, plinth + storey, 0.14, d, 0.39, 0.42);
      face('dark', 0, roof - 0.64, 0.18, d, 0.32, 0.52);
      face('dark', 0, roof + 0.31, 0.14, d + 1.8, 0.19, 0.65);
      sign(name, outer * (w / 2 + 0.08), 16.05, -head + 3.36, 2.24, 10.1, outer * Math.PI / 2, '#9c7136');
      // The bridge-side end on ⑥ is legible in the library flyover.
      if (id === 'training-6')
        sign(name, canalSide * (w / 2 - 4.3), 15.9, -head - 0.08, 2.16, 9.8, Math.PI, bronze);
      for (const side of [-1, 1]) {
        const rack = side * (w / 2 - 9);
        for (let i = -2; i <= 2; i++)
          box('steel', rack + i * 2.55, roof + 1.02, -head + 7.5, 0.18, 0.16, 8.3);
        for (const end of [-1, 1]) {
          box('steel', rack, roof + 0.91, -head + 7.5 + end * 3.8, 11.6, 0.2, 0.28);
          for (const leg of [-1, 1])
            box('steel', rack + leg * 5.1, roof + 0.68, -head + 7.5 + end * 3.8, 0.21, 0.5, 0.21);
        }
      }
    }
    gallery(wall(box, 0, back, 0), 2 * inner - 5.44, floors, true);
    returnStair(box, back + 2.72, floors, false);
    box('ivory', 0, roof + 1.8, back - 3.5, 8, 2.7, 6);
    box('white', 0, roof + 3.3, back - 3.5, 8.6, 0.3, 6.6);
    box('concrete', 0, plinth + 0.09, 5, 12.6, 0.18, 15.6);
    box('plant', 0, plinth + 0.26, 5, 11.8, 0.16, 14.8);
  }
  for (const side of [-1, 1]) {
    const x = side * (w - wing) / 2;
    block(x, cross / 2, wing, d - cross);
    const exterior = wall(box, side * w / 2, 0, side * Math.PI / 2);
    const sealWall = teaching && side === 1;
    classroomWindows(wall(exterior, sealWall ? -7.5 : 0, 0, 0), d - (sealWall ? 24 : 17), floors, hillside);
    gallery(wall(box, side * inner, cross / 2, -side * Math.PI / 2), d - cross, floors);
    roofServices(box, x, roof, wing, back, head);
    if (teaching) {
      for (let f = 0; f < floors; f++) {
        const y = plinth + storey * f;
        const edge = side * (w / 2 - 3.35);
        box('glass', edge, y + 2.36, head + 0.08, 5.5, 2.32, 0.2);
        box('white', edge, y + 1.08, head + 0.22, 5.8, 0.24, 0.52);
      }
    } else if (canal) {
      classroomWindows(wall(box, x, head, 0), wing - 4, floors, false);
      box('dark', x, roof - 0.25, head + 0.34, wing + 1.16, 0.5, 0.68);
      box('steel', x, roof + 0.1, head + 0.43, wing + 1.52, 0.2, 0.86);
    } else {
      for (let f = 0; f < floors; f += 2)
        box('glass', x + side * 4.1, plinth + storey * f + 2.55, head + 0.08, 1.05, 1.7, 0.2);
    }
  }

  if (teaching) {
    // An open five-level link leaves a clear passage under the first bridge.
    const z = d * 0.14;
    const span = 2 * inner - 5.44;
    for (const side of [-1, 1]) {
      box('ivory', side * span / 6, plinth + h / 2, z, 1.05, h, 5.8);
      box('white', side * span / 6, plinth + h / 2, z + 3.05, 1.16, h, 0.45);
    }
    for (let f = 1; f <= floors; f++) {
      const y = plinth + f * storey;
      box('concrete', 0, y - 0.19, z, span, 0.38, 5.8);
      box('white', 0, y + 0.47, z + 2.75, span, 1.6, 0.34);
      for (const side of [-1, 1])
        box('ivory', side * (span / 4 + 2.5), y + 0.47, z - 2.75, span / 2 - 5, 1.6, 0.34);
    }
    returnStair(wall(box, 0, z - 2.9, Math.PI), 0, floors, true);
    sign('教学楼', 0, roof + 0.44, z + 2.97, 11, 1.46, 0, bronze, false);
    const edge = (w - wing) / 2;
    sign('立大志 明大德', -edge + 1.5, 15.2, head + 0.08, 1.8, 12, 0, ink);
    sign('成大才 担大任', -edge - 1.5, 12.4, head + 0.08, 1.8, 12, 0, ink);
    sign('培养德智体美劳全面发展的', edge + 1.5, 14.8, head + 0.08, 1.46, 17.6, 0, ink);
    sign('社会主义建设者和接班人', edge - 1.5, 12.4, head + 0.08, 1.46, 16.1, 0, ink);
    const end = w / 2 + 0.08;
    addSchoolSeal(group, [end, 21.2, -head + 12.8], 2.65, Math.PI / 2);
    for (const [i, text] of ['树新人新风', '育仁心仁术', '助健康完美'].entries())
      sign(text, end, 17 - i * 2.28, -head + 3.2 + 4.8 * i, 2.1, 10.2, Math.PI / 2, ink);
    sign('教学楼', end, roof - 0.5, 7.5, 10, 1.42, Math.PI / 2, bronze, false);
    sign('业精于勤 荒于嬉  行成于思 毁于随', -end, plinth + storey * 2, 0, 36, 1.04, -Math.PI / 2, ink, false);
  } else if (hillside || canal) {
    if (hillside) {
      sign(name, inner + 5.6, 17, head + 0.08, 2.08, 9.5, 0, bronze);
      if (id === 'training-1') {
        sign('培养医德高尚 医术精湛的', -inner - 3.3, 15, head + 0.08, 1.33, 16, 0, ink);
        sign('人民健康守护者', -inner - 5.6, 14.4, head + 0.08, 1.33, 9, 0, ink);
      }
    } else {
      sign(name, canalSide * (w / 2 + 0.08), 15.8, -head + 4.3, 2.05, name.length * 2.44, canalSide * Math.PI / 2, bronze);
    }
  }
}
