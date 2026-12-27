import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createMascot, castMascotIds } from './mascot';
import type { Point3 } from './types';

// The two platforms face the public approaches. Leave the ten-unit library
// approach and the eleven-unit driveway beside the name stone unobstructed.
export const welcomeSpots = {
  'main-gate': [348, .18, -135.5],
  gate: [-264, .18, 330],
} satisfies Record<string, Point3>;

type Gate = keyof typeof welcomeSpots;
type Part = [colour: string, x: number, y: number, z: number, w: number, h: number, d: number, roll?: number];
const cream = '#fff4ce', scarlet = '#d82b38', jade = '#008b79', gold = '#ffb733', ink = '#293948';

// Both the fabric and the lettering belong to the 3D stand. Nothing is a
// screen-space label, so the students can walk in front of the table skirt.
function sign(text: string, banner: boolean, colour: string) {
  const width = banner ? 6.9 : 3.42, height = banner ? .85 : .72;
  let map: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.height = 160;
    canvas.width = Math.round(160 * width / height);
    let g: CanvasRenderingContext2D | null = null;
    try { g = canvas.getContext('2d'); } catch { /* Geometry tests have no canvas. */ }
    if (g) {
      const w = canvas.width, h = canvas.height;
      g.fillStyle = colour;
      g.fillRect(0, 0, w, h);
      g.fillStyle = banner ? '#fff1aa' : '#fef9db';
      for (const y of [8, h - 11]) g.fillRect(0, y, w, 3);
      if (banner) {
        // Two golden sunbursts at the hems of the welcome banner.
        for (const x of [w * .115, w * .885]) {
          g.save();
          g.translate(x, h / 2);
          for (let i = 0; i < 8; i++) {
            g.rotate(Math.PI / 4);
            g.fillRect(-3, -45, 6, 17);
          }
          g.beginPath();
          g.arc(0, 0, 19, 0, Math.PI * 2);
          g.fill();
          g.restore();
        }
      }
      g.fillStyle = '#fffdeb';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'bold 104px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
      const step = (banner ? .63 : .81) * w / text.length;
      for (let i = 0; i < text.length; i++) g.fillText(text[i], w / 2 + (i - (text.length - 1) / 2) * step, h / 2 + 4);
      map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
    }
  }
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ color: map ? '#ffffff' : colour, map, toneMapped: false }));
  panel.name = banner ? 'welcome-banner' : 'welcome-desk';
  panel.userData.text = text;
  if (banner) panel.position.set(0, 3.25, 1.205);
  else panel.position.set(0, .623, .306);
  return panel;
}

function canopy(colour: string) {
  const positions: number[] = [], colours: number[] = [];
  const triangle = (a: Point3, b: Point3, c: Point3, fill: string) => {
    positions.push(...a, ...b, ...c);
    const rgb = new THREE.Color(fill).toArray();
    colours.push(...rgb, ...rgb, ...rgb);
  };
  const h = 3.68, peak = 4.56;
  for (const side of [-1, 1]) {
    const eave = (i: number): Point3 => [side * (i / 9 - .5) * 7, h, side * 1.6 - .4];
    const ridge = (i: number): Point3 => [side * (i / 9 - .5) * 3.8, peak, -.4];
    for (let i = 0; i < 9; i++) {
      const fill = i % 2 ? cream : colour;
      triangle(eave(i), eave(i + 1), ridge(i), fill);
      triangle(ridge(i), eave(i + 1), ridge(i + 1), fill);
    }
    triangle(eave(9), [side * 3.5, h, -side * 1.6 - .4], ridge(9), colour);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.name = 'striped-welcome-canopy';
  mesh.castShadow = true;
  return mesh;
}

export function createWelcome(reducedMotion: boolean) {
  const group = new THREE.Group();
  group.name = 'campus-welcome';
  const box = new THREE.BoxGeometry();
  const rounded = new RoundedBoxGeometry(1, 1, 1, 2, .12);
  const sphere = new THREE.SphereGeometry(1, 16, 12);
  const paint = new THREE.MeshStandardMaterial({ roughness: .78 });
  const latex = new THREE.MeshStandardMaterial({ roughness: .26 });
  const batches: THREE.InstancedMesh[] = [];
  function batch(parent: THREE.Group, name: string, parts: Part[], shape: THREE.BufferGeometry = box) {
    const mesh = new THREE.InstancedMesh(shape, shape === sphere ? latex : paint, parts.length);
    const transform = new THREE.Object3D();
    mesh.name = name;
    parts.forEach(([colour, x, y, z, w, h, d, roll = 0], index) => {
      transform.position.set(x, y, z);
      transform.scale.set(w, h, d);
      transform.rotation.z = roll;
      transform.updateMatrix();
      mesh.setMatrixAt(index, transform.matrix);
      mesh.setColorAt(index, new THREE.Color(colour));
    });
    mesh.receiveShadow = mesh.castShadow = true;
    mesh.computeBoundingSphere();
    parent.add(mesh);
    batches.push(mesh);
  }

  function makeSpot(id: Gate) {
    const east = id === 'main-gate';
    const stall = new THREE.Group();
    stall.name = 'welcome-' + id;
    stall.position.fromArray(welcomeSpots[id]);
    stall.rotation.y = east ? Math.PI / 2 : 0;
    group.add(stall);
    const colour = east ? jade : '#e89136';
    const roof = canopy(colour);
    const banner = sign(east ? '欢迎新同学' : '潮卫欢迎你', true, scarlet);
    const desk = sign(east ? '新生咨询' : '迎新服务', false, '#167572');
    stall.add(roof, banner, desk);
    const fixtures: Part[] = [
      // Level plinth bridging the outer apron at the monumental gate.
      ['#b2b5ae', 0, -.2, .17, 7.74, .4, 4.58],
      [scarlet, 0, 3.25, 1.17, 6.91, .86, .05],
      [colour, 0, 3.55, -1.96, 6.94, .25, .07],
      ['#12716d', 0, .57, -.22, 4.45, 1.12, 1.02],
      [cream, 0, 1.16, -.22, 4.6, .09, 1.09],
      [gold, 0, .09, .301, 4.46, .046, .02],
    ];
    for (const side of [-1, 1]) {
      fixtures.push([colour, side * 3.44, 3.55, -.4, .07, .25, 3.14]);
      for (const z of [-1.8, 1.02]) {
        fixtures.push([cream, side * 3.26, 1.83, z, .072, 3.66, .072],
          [ink, side * 3.26, .07, z, .27, .14, .27]);
      }
      // Stacks of folded campus maps with a coloured cover sheet.
      fixtures.push(['#fff9ef', side * 1.62, 1.258, -.08, .56, .105, .4],
        [side > 0 ? '#78dac1' : '#efbf5c', side * 1.62, 1.32, -.08, .56, .02, .4]);
    }

    // 金色行李箱统一摆在展台的 +x 端。牌楼校门的 -x 端站着摄影社好友王凯山
    // （main-gate 到达点偏移 [-4.8, 2.6]），箱子放在那一端会整只埋进他的身体里。
    const caseX = 2.62;
    const shell = east ? gold : '#42b8ac';
    for (const offset of [-1, 1]) {
      fixtures.push([ink, caseX + offset * .255, .082, 1.49, .11, .164, .15],
        ['#bdc5cb', caseX + offset * .129, 1.26, 1.39, .034, .59, .034]);
    }
    fixtures.push([ink, caseX, 1.54, 1.39, .34, .078, .075],
      [scarlet, caseX + .14, .94, 1.701, .109, .2, .021, -.26]);
    for (let i = -2; i <= 2; i++) fixtures.push([shell, caseX + i * .11, .61, 1.693, .04, .67, .024]);
    batch(stall, 'welcome-equipment', fixtures);
    batch(stall, 'welcome-suitcase', [[shell, caseX, .634, 1.49, .77, .992, .396]], rounded);

    // All three strings rotate about the same tie point on the tent leg.
    const bouquet = new THREE.Group();
    bouquet.name = 'welcome-bouquet';
    bouquet.position.set((east ? 1 : -1) * 3.26, 1.42, 1.08);
    stall.add(bouquet);
    const balloons: Part[] = [], strings: Part[] = [];
    for (const [fill, x, y] of [[scarlet, -.34, 1.34], [gold, .34, 1.03], [jade, .13, 1.86]] as const) {
      const end = y - .31;
      balloons.push([fill, x, y, .31, .284, .361, .284, -.18 * x]);
      strings.push([cream, x / 2, end / 2, .31, .014, Math.hypot(x, end), .014, -Math.atan2(x, end)]);
    }
    strings.push([cream, 0, 0, .15, .045, .045, .34]);
    batch(bouquet, 'welcome-balloons', balloons, sphere);
    batch(bouquet, 'welcome-ribbons', strings);

    // 迎新志愿者统一使用仍开放的形象池，不再出现已下线的西格玛基米/高泰明。
    const roles = east
      ? [castMascotIds[0], castMascotIds[1], castMascotIds[2]]
      : [castMascotIds[1], castMascotIds[2], castMascotIds[3]];
    const legacyNames = east ? ['senior-girl', 'senior-boy', 'mascot-volunteer'] : ['senior-boy', 'senior-girl', 'mascot-volunteer'];
    const students = roles.map((role, i) => {
      const student = createMascot(role, `welcome-${role}`);
      student.group.position.y = .18;
      const pivot = new THREE.Group();
      pivot.name = `welcome-${legacyNames[i]}`;
      pivot.position.set((i - 1) * 1.16, 0, 1.55);
      pivot.add(student.group);
      stall.add(pivot);
      return { student, pivot };
    });
    return { stall, bouquet, students, roof, banner, desk, greetingSince: -Infinity };
  }
  const spots = [makeSpot('main-gate'), makeSpot('gate')];
  const local = new THREE.Vector3();
  let disposed = false;
  function update(elapsed: number, position?: THREE.Vector3, replying = false) {
    if (disposed) return;
    const time = reducedMotion || !Number.isFinite(elapsed) ? 0 : elapsed;
    for (const spot of spots) {
      const { stall, bouquet, students } = spot;
      const distance = position ? position.distanceTo(stall.position) : Infinity;
      if(distance >= 65) spot.greetingSince = -Infinity;
      stall.visible = distance < 350;
      if (!stall.visible) continue;
      const greeting = distance < 65;
      if (greeting && !Number.isFinite(spot.greetingSince)) spot.greetingSince = time;
      if (position && greeting) stall.worldToLocal(local.copy(position));
      bouquet.rotation.z = reducedMotion ? 0 : .047 * Math.sin(time * 1.47) + .025 * Math.sin(time * 2.71);
      students.forEach(({ student, pivot }, i) => {
        pivot.visible = distance < 120;
        if (!pivot.visible) {
          // 远处剔除时把招呼姿态归位，避免残留抬臂。
          pivot.position.y = 0;
          const idleArm = student.group.getObjectByName('right-arm');
          if (idleArm) idleArm.rotation.set(0, 0, (idleArm.userData.restZ as number | undefined) ?? 0);
          const idleHead = student.group.getObjectByName('head');
          if (idleHead) idleHead.rotation.z = 0;
          return;
        }
        // Avoid snapping through 180 degrees when the visitor passes behind the stand.
        const dx = position && greeting ? local.x - pivot.position.x : -pivot.position.x;
        const dz = position && greeting ? Math.max(1.2, local.z - pivot.position.z) : 8;
        pivot.rotation.y = THREE.MathUtils.clamp(Math.atan2(dx, dz), -1.05, 1.05);
        // 轮流向来访者挥手；玩家主动打招呼时，所有志愿者一起举手回应。
        // 抬臂窗口内持续左右摆动，让「打招呼」在远处也一眼可辨。
        const since = Number.isFinite(spot.greetingSince) ? time - spot.greetingSince : 0;
        const t = (since + i * 1.7 + .5) % 5.8;
        const turn = !greeting ? 0 : reducedMotion ? 1 :
          THREE.MathUtils.smoothstep(t, 0, .35) * (1 - THREE.MathUtils.smoothstep(t, 3.6, 4.15));
        const gesture = greeting && replying && !reducedMotion ? 1 : turn;
        student.animate(time + i * .51, false);
        const wavingArm = student.group.getObjectByName('right-arm');
        if (wavingArm) {
          const restZ = (wavingArm.userData.restZ as number | undefined) ?? 0;
          const swing = reducedMotion ? 0 : Math.sin(time * 10.5 + i * 1.3);
          // +z 把垂下的右臂抬到头侧；叠加上下来回摆动和轻微前伸，
          // 避免像旧版那样把 -(0.85) 加到 restZ 上、手反被躯干挡住。
          wavingArm.rotation.set(
            (-.26 + swing * .12) * gesture,
            0,
            restZ + (1.92 + swing * .3) * gesture,
          );
          const head = student.group.getObjectByName('head');
          if (head) head.rotation.z = reducedMotion ? 0 : Math.sin(time * 5.2 + i * 1.7) * .055 * gesture;
          pivot.position.y = reducedMotion ? 0 : Math.abs(Math.sin(time * 5.2 + i * 1.7)) * .032 * gesture;
        }
      });
    }
  }
  update(0);
  return {
    group, update,
    dispose() {
      if (disposed) return;
      disposed = true;
      batches.forEach(mesh => mesh.dispose());
      for (const resource of [box, rounded, sphere, paint, latex]) resource.dispose();
      for (const { students, roof, banner, desk } of spots) {
        students.forEach(({ student }) => student.dispose());
        roof.geometry.dispose();
        roof.material.dispose();
        for (const panel of [banner, desk]) {
          panel.material.map?.dispose();
          panel.material.dispose();
          panel.geometry.dispose();
        }
      }
      group.clear();
    },
  };
}
