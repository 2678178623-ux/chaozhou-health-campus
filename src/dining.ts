import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Boxes, BuildingKit } from './buildings';
import type { CampusBuilding } from './types';
import { addFacadeSign } from './facade-sign';
import { CANTEEN_HALLS, type CanteenId } from './canteen-halls';

type Finish = keyof BuildingKit['materials'];

// Both halls have a curved corner, but at opposite ends of the campus. Work in
// local coordinates with the curved glazing at +X,+Z, then turn the second hall.
export function addDiningHall(group: THREE.Group, batch: Boxes, building: CampusBuilding, kit: BuildingKit) {
  const second = building.id === 'canteen-2';
  const turn = second ? Math.PI : 0;
  const direction = second ? -1 : 1;
  const box: Boxes['box'] = (mat, x, y, z, w, h, d, ry = 0, rz = 0) =>
    batch.box(mat, x * direction, y, z * direction, w, h, d, ry + turn, rz);
  const halfW = building.width / 2 - 2, halfD = building.depth / 2 - 2;
  const radius = halfD * 0.56;
  const cx = halfW - radius, cz = halfD - radius;
  const base = 0.24;
  const level = 5;
  const roof = base + 3 * level;
  const canopy = second ? 'steel' : 'white';

  // Concentric edges keep the glazing, projecting awning and roof lip on one
  // continuous arc. Recess the ground floor to leave a real covered passage.
  function layer(name: string, material: Finish, y: number, height: number, offset: number) {
    const w = halfW + offset, d = halfD + offset;
    const shape = new THREE.Shape();
    shape.moveTo(-w, d);
    shape.lineTo(-w, -d);
    shape.lineTo(cx, -d);
    shape.absarc(cx, -cz, radius + offset, -Math.PI / 2, 0, false);
    shape.lineTo(w, d);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 12 });
    geo.rotateX(-Math.PI / 2);
    geo.rotateY(turn);
    const mesh = new THREE.Mesh(geo, kit.materials[material]);
    mesh.position.y = y;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.name = name;
    group.add(mesh);
  }
  box('paving', 0, base / 2, 0, building.width, base, building.depth);
  // 一层橱窗与入口：幕墙以内留给室内大厅（潮卫校园生活街的摊位就设在里面），
  // 仍是同名分组 dining-recessed-storefronts，外形轮廓与原来的内收玻璃体一致。
  buildHollowStorefront();
  layer('dining-arcade-canopy', canopy, base + 4.3, 0.7, 1.25);
  // 一层室内吊顶：统一顶面材质并遮住上层楼板底面（矩形范围避开圆角切角）。
  const ceilW = halfW - 2.55 - .04, ceilD = halfD - 2.55 - .04;
  const ceilCx = halfW - radius, ceilCz = halfD - radius;
  box('white', (-ceilW + ceilCx) / 2, base + 4.3 - .03, 0, ceilW + ceilCx, .06, ceilD * 2 + .08);
  box('white', (ceilCx + ceilW) / 2, base + 4.3 - .03, (ceilD - ceilCz) / 2, ceilW - ceilCx, .06, ceilD + ceilCz + .04);
  layer('dining-curved-curtain-wall', 'glass', base + level, 2 * level, 0);
  for (let floor = 1; floor <= 3; floor++)
    layer('dining-window-ribbon-sill', 'ivory', base + level * floor - (floor === 1 ? 0 : 0.88), floor === 1 ? 0.94 : 1.82, 0.35);
  layer('dining-roof', 'roof', roof + 0.94, 0.15, -0.25);

  // Piers run around the entire corner. Thinner intermediate bars follow the
  // tangent to the curved windows, preserving a rounded silhouette up close.
  function pier(x: number, z: number, yaw: number, major: boolean) {
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    if (major) {
      box(second ? 'steel' : 'ivory', x + dx * 0.32, base + 2.15, z + dz * 0.32, 0.7, 4.3, 0.75, yaw);
      box('concrete', x - dx * 2.5, base + 2.15, z - dz * 2.5, 0.58, 4.3, 0.38, yaw);
    }
    for (let floor = 1; floor <= 2; floor++) {
      const y = base + (floor + 0.5) * level;
      box(major ? 'ivory' : 'steel', x + dx * 0.08, y, z + dz * 0.08,
        major ? 0.58 : 0.11, 3.3, major ? 0.48 : 0.25, yaw);
    }
  }
  for (let i = 0; i <= 9; i++) {
    const a = Math.PI * i / 18;
    pier(cx + radius * Math.sin(a), cz + radius * Math.cos(a), a, i % 3 === 0);
  }
  const bays = Math.round((cx + halfW) / 7.6);
  const frontEntrance = CANTEEN_HALLS[building.id as CanteenId]?.entrance;
  for (let i = 0; i < bays * 3; i++) {
    const lx = -halfW + (halfW + cx) * i / (bays * 3);
    // 第一食堂生活街入口处不放落地立柱，保留完整门洞并让入口横匾不被遮挡。
    const atEntrance = frontEntrance?.facing === 'south' &&
      Math.abs(building.position[0] + lx - frontEntrance.x) < frontEntrance.width / 2 + .6;
    pier(lx, halfD, 0, i % 3 === 0 && !atEntrance);
  }
  const sideBays = Math.round((cz + halfD) / 7.6);
  for (let i = 0; i < sideBays * 3; i++)
    pier(halfW, -halfD + (halfD + cz) * i / (sideBays * 3), Math.PI / 2, i % 3 === 0);
  for (let x = -halfW + 1; x < halfW - 3; x += 6) {
    box('ivory', x, base + 10, -halfD - 0.08, 2.8, 9.8, 0.35);
    box('concrete', x, base + 2.15, -halfD, 0.75, 4.3, 0.75);
  }
  for (let z = -halfD + 1; z < halfD; z += 5) {
    box('ivory', -halfW - 0.08, base + 10, z, 2.2, 9.8, 0.35);
    box('concrete', -halfW, base + 2.15, z, 0.75, 4.3, 0.75);
  }

  // A projecting stair tower is visible in both references. Only the grey
  // tower beside the administrative block carries a confirmed inscription.
  const towerWidth = second ? 9 : 6;
  const towerHeight = second ? 18.5 : 17.1;
  const towerX = halfW + 1.65 - towerWidth / 2;
  const towerZ = -halfD + 4.6;
  box(second ? 'steel' : 'orange', towerX, base + towerHeight / 2, towerZ, towerWidth, towerHeight, 9.2);
  box('roof', towerX, base + towerHeight + 0.12, towerZ, towerWidth - 0.55, 0.24, 8.65);
  if (second) {
    addFacadeSign(group, '第二食堂', [-halfW - 1.73, 11, -towerZ], 1.65, 8.3, -Math.PI / 2, '#694c28', true);
    for (let j = 0; j < 3; j++)
      box('dark', towerX - 1.6 + j * 1.65, 9.2, -halfD - 0.09, 0.65, 13.6, 0.2);
    // Solid white wall panels alternate with punched windows on the second hall.
    for (let x = -halfW + 2.6; x < cx - 2; x += 8)
      box('ivory', x, base + 10, halfD + 0.28, 4.55, 9.9, 0.42);
  } else {
    // The orange frame wraps a recessed run of closely spaced vertical fins.
    const width = 1.25 * halfW;
    const x = -halfW + width / 2;
    for (const edge of [-1, 1]) {
      box('orange', x, base + 12.95 + edge * 2.44, halfD + 0.76, width, 1.45, 1.22);
      box('orange', x + edge * (width / 2 - 1.55), base + 12.95, halfD + 0.76, 3.1, 3.43, 1.22);
    }
    for (let i = 1; i < 16; i++)
      box('white', x + (i / 16 - 0.5) * (width - 6.2), base + 12.95, halfD + 0.57, 0.42, 3.5, 0.82);
    // Outdoor condenser units line the service ledge below the corner windows.
    for (let i = 0; i < 6; i++) {
      const z = cz - 1.5 - 1.6 * i;
      box('white', halfW + 0.76, base + 5.54, z, 0.81, 1.08, 1.27);
      box('steel', halfW + 1.19, base + 5.54, z, 0.08, 0.71, 0.93);
    }
  }
  /**
   * 一层通高玻璃橱窗 + 入口：沿主体轮廓再内收 2.55m 走一圈，分成矮墙、通透玻璃（storefront）、
   * 横档与门楣；入口处留出 3.05m 高的洞口并加钢立柱。各段按材质合并成一个网格，
   * 统一挂在分组 'dining-recessed-storefronts' 下（保留原有命名与外包尺寸）。
   */
  function buildHollowStorefront() {
    const info = CANTEEN_HALLS[building.id as CanteenId] ?? {
      x: 0, z: 0, entrance: { x: 0, z: 0, width: 8, facing: (second ? 'west' : 'south') as 'south' | 'west' },
    };
    const w = halfW - 2.55, d = halfD - 2.55, arc = radius - 2.55;
    const arcCx = halfW - radius, arcCz = halfD - radius; // 本地圆角圆心 (arcCx, -arcCz)
    const sillH = .72, glassTop = 3.42, doorTop = 3.05, wallTop = 4.3;
    const parts = new Map<Finish, THREE.BufferGeometry[]>();
    const unit = new THREE.BoxGeometry(1, 1, 1);
    const addPiece = (mat: Finish, x: number, y: number, z: number, sw: number, sh: number, sd: number, ry = 0) => {
      if (sw <= .001 || sh <= .001 || sd <= .001) return;
      const geometry = unit.clone();
      geometry.applyMatrix4(new THREE.Matrix4().compose(
        new THREE.Vector3(x * direction, y, z * direction),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry + turn, 0)),
        new THREE.Vector3(sw, sh, sd),
      ));
      const list = parts.get(mat) ?? [];
      list.push(geometry);
      parts.set(mat, list);
    };
    const run = (ax: number, az: number, bx: number, bz: number, gaps: [number, number][] = []) => {
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
      if (len < 1e-3) return;
      const ux = dx / len, uz = dz / len, ry = Math.atan2(-uz, ux);
      const at = (t: number) => [ax + ux * t, az + uz * t] as const;
      const spans: [number, number][] = [];
      let cursor = 0;
      for (const [g0, g1] of [...gaps].sort((a, b) => a[0] - b[0])) {
        if (g0 - cursor > .04) spans.push([cursor, g0]);
        cursor = Math.max(cursor, g1);
      }
      if (len - cursor > .04) spans.push([cursor, len]);
      const slab = (mat: Finish, y: number, h: number, depth: number, t0: number, t1: number) => {
        const [mx, mz] = at((t0 + t1) / 2);
        addPiece(mat, mx, y, mz, t1 - t0, h, depth, ry);
      };
      for (const [t0, t1] of spans) {
        const span = t1 - t0;
        slab('ivory', base + sillH / 2, sillH, .22, t0, t1);
        slab('storefront', base + (sillH + glassTop) / 2, glassTop - sillH, .05, t0 + .03, t1 - .03);
        slab('white', base + glassTop + .09, .18, .24, t0, t1);
        slab('ivory', base + (glassTop + .18 + wallTop) / 2, wallTop - glassTop - .18, .24, t0, t1);
        const panes = Math.max(1, Math.round(span / 3.2));
        for (let i = 1; i < panes; i++) {
          const [px, pz] = at(t0 + span * i / panes);
          addPiece('steel', px, base + 1.55, pz, .1, 3.08, .13, ry);
        }
      }
      for (const [g0, g1] of gaps) {
        slab('ivory', base + (doorTop + wallTop) / 2, wallTop - doorTop, .24, g0, g1);
        slab('dark', base + doorTop - .07, .14, .3, g0, g1);
        for (const t of [g0, g1]) {
          const [px, pz] = at(t);
          addPiece('steel', px, base + 1.52, pz, .18, 3.05, .22, ry);
        }
      }
    };
    // 沿本地轮廓走一圈：西边 → 北边 → 圆角（5 段折线）→ 东边 → 南边（入口所在）。
    run(-w, d, -w, -d);
    run(-w, -d, arcCx, -d);
    const steps = 5;
    let prevX = arcCx, prevZ = -d;
    for (let i = 1; i <= steps; i++) {
      const a = -Math.PI / 2 + (Math.PI / 2) * i / steps;
      const nx = arcCx + Math.cos(a) * arc, nz = -arcCz + Math.sin(a) * arc;
      run(prevX, prevZ, nx, nz);
      prevX = nx; prevZ = nz;
    }
    run(w, -arcCz, w, d);
    const half = info.entrance.width / 2;
    if (info.entrance.facing === 'south') {
      // 第一食堂：入口在南侧（本地 +Z 边），run 从本地 x=+w 走向 −w。
      const centre = info.entrance.x - info.x;
      run(w, d, -w, d, [[w - centre - half, w - centre + half]]);
    } else {
      // 第二食堂：整栋楼旋转 180°，本地 +X 边即世界西侧；世界 z = 中心 − 本地 z。
      const centre = info.z - info.entrance.z;
      run(w, -arcCz, w, d, [[centre + arcCz - half, centre + arcCz + half]]);
    }
    const shell = new THREE.Group();
    shell.name = 'dining-recessed-storefronts';
    for (const [mat, geometries] of parts) {
      const merged = mergeGeometries(geometries, false)!;
      geometries.forEach(geometry => geometry.dispose());
      const mesh = new THREE.Mesh(merged, kit.materials[mat]);
      mesh.name = `dining-storefront-${mat}`;
      mesh.castShadow = mat !== 'storefront';
      mesh.receiveShadow = true;
      shell.add(mesh);
    }
    unit.dispose();
    group.add(shell);
  }

  box('ivory', -halfW * 0.65, roof + 2.56, -halfD * 0.51, 7.2, 2.96, 5.5);
  box('white', -halfW * 0.65, roof + 4.13, -halfD * 0.51, 7.6, 0.25, 5.9);
  for (let i = 0; i < 5; i++) {
    box('steel', -7 + i * 3.4, roof + 1.68, -halfD * 0.55, 2.5, 1.22, 2.6);
    box('dark', -7 + i * 3.4, roof + 2.33, -halfD * 0.55, 2, 0.1, 2.1);
  }
}
