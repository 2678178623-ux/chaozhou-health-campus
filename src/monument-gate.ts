import * as THREE from 'three';
import type { BuildingKit } from './buildings';
import type { CampusBuilding } from './types';

const SCHOOL_NAME = '广东潮州卫生健康职业学院';

/** Local +Z faces the public approach; the campus owns the open driveway surface. */
export function createMonumentGate(group: THREE.Group, building: CampusBuilding, kit: BuildingKit): void {
  const architecture = new THREE.Group();
  architecture.name = 'monument-gate-architecture';
  architecture.scale.x = building.width / 78;
  group.add(architecture);

  type Box = [x: number, y: number, z: number, width: number, height: number, depth: number];
  const boxes = (parent: THREE.Group, name: string, material: THREE.Material, dimensions: Box[]) => {
    const mesh = new THREE.InstancedMesh(kit.box, material, dimensions.length);
    const matrix = new THREE.Matrix4(), quaternion = new THREE.Quaternion();
    dimensions.forEach(([x, y, z, width, height, depth], index) => {
      matrix.compose(new THREE.Vector3(x, y, z), quaternion, new THREE.Vector3(width, height, depth));
      mesh.setMatrixAt(index, matrix);
    });
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    parent.add(mesh);
    return mesh;
  };

  const pillarPositions = [-23.4, -14, 14, 23.4];
  const pillarHeights = [10.6, 13, 13, 10.6];
  boxes(architecture, 'monument-gate-pillars', kit.materials.concrete,
    pillarPositions.map((x, index) => {
      const width = index === 0 || index === 3 ? 2 : 2.4;
      return [x, 0.15 + pillarHeights[index] / 2, 0, width, pillarHeights[index], width];
    }));
  boxes(architecture, 'monument-gate-pillar-bases', kit.materials.roof,
    pillarPositions.map((x, index) => [x, 0.65, 0, index === 0 || index === 3 ? 2.25 : 2.65, 1, index === 0 || index === 3 ? 2.25 : 2.65]));
  boxes(architecture, 'monument-gate-pillar-caps', kit.materials.ivory,
    pillarPositions.map((x, index) => {
      const width = index === 0 || index === 3 ? 2.2 : 2.6;
      return [x, pillarHeights[index] + 0.2, 0, width, 0.3, width];
    }));
  // Shallow paired grooves emphasize the tall rectangular stone piers.
  boxes(architecture, 'monument-gate-pillar-inlays', kit.materials.ivory,
    pillarPositions.flatMap((x, index) => [-1, 1].map(side => {
      const width = index === 0 || index === 3 ? 2 : 2.4;
      return [x + side * width * 0.28, pillarHeights[index] / 2 + 0.1, width / 2 + 0.035,
        0.11, pillarHeights[index] - 1.4, 0.09] as Box;
    })));

  boxes(architecture, 'school-name-beam', kit.materials.ivory, [[0, 10.85, 0, 30.4, 2.1, 2]]);
  boxes(architecture, 'school-name-beam-moulding', kit.materials.roof,
    [[0, 12.04, 0, 30.7, 0.28, 2.35], [0, 9.72, 0, 30.5, 0.2, 2.15]]);
  boxes(architecture, 'monument-gate-side-beams', kit.materials.concrete,
    [-1, 1].map(side => [side * 18.7, 9, 0, 9.4, 1.3, 1.65]));
  boxes(architecture, 'monument-gate-side-beam-insets', kit.materials.ivory,
    [-1, 1].map(side => [side * 18.7, 9, 0.855, 7.1, 0.55, 0.12]));

  const lettering = new THREE.MeshStandardMaterial({ color: '#f0efdf', roughness: 0.82, side: THREE.DoubleSide });
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 160;
    let context: CanvasRenderingContext2D | null = null;
    // DOM emulators can expose canvas without implementing its rendering context.
    try { context = canvas.getContext('2d'); } catch { /* Structural model also runs without canvas. */ }
    if (context) {
      context.fillStyle = '#525354';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = '#efce83';
      context.font = 'bold 129px "KaiTi", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(SCHOOL_NAME, canvas.width / 2, canvas.height / 2 + 2, canvas.width - 64);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      lettering.color.set('#ffffff');
      lettering.map = texture;
      let released = false;
      lettering.addEventListener('dispose', () => {
        if (released) return;
        released = true;
        texture.dispose();
      });
    }
  }
  const signGeometry = new THREE.PlaneGeometry(25.6, 1.8);
  for (const side of [-1, 1]) {
    const sign = new THREE.Mesh(signGeometry, lettering);
    sign.name = side === 1 ? 'school-name-lettering' : 'school-name-lettering-rear';
    sign.userData.text = SCHOOL_NAME;
    sign.position.set(0, 10.85, side * 1.015);
    sign.rotation.y = side === 1 ? 0 : Math.PI;
    architecture.add(sign);
  }

  for (const side of [-1, 1]) {
    const house = new THREE.Group();
    house.name = 'gate-guardhouse';
    house.position.set(side * 32.2, 0, 0.4);
    architecture.add(house);
    boxes(house, 'guardhouse-walls', kit.materials.ivory, [[0, 3.3, 0, 11.6, 6.3, 8.8]]);
    boxes(house, 'guardhouse-flat-roof', kit.materials.roof, [[0, 6.6, 0, 12.1, 0.3, 9.3]]);
    boxes(house, 'guardhouse-roof-parapet', kit.materials.concrete,
      [[0, 6.96, 4.55, 12.1, 0.42, 0.22], [0, 6.96, -4.55, 12.1, 0.42, 0.22],
        [-5.94, 6.96, 0, 0.22, 0.42, 9.1], [5.94, 6.96, 0, 0.22, 0.42, 9.1]]);
    boxes(house, 'guardhouse-front-windows', kit.materials.glass, [[-0.7, 3.45, 4.44, 8.1, 3.5, 0.12]]);
    boxes(house, 'guardhouse-vertical-window-bars', kit.materials.white,
      Array.from({ length: 12 }, (_, index) => [-4.7 + index * 0.73, 3.45, 4.53, 0.13, 3.55, 0.12]));
    boxes(house, 'guardhouse-window-crossbar', kit.materials.white,
      [[-0.7, 3.45, 4.54, 8.25, 0.12, 0.13], [-0.7, 1.68, 4.54, 8.25, 0.16, 0.13]]);
    boxes(house, 'guardhouse-side-windows', kit.materials.glass,
      [[-side * 5.84, 3.8, -0.4, 0.12, 2.2, 4.8]]);
    boxes(house, 'guardhouse-door', kit.materials.dark, [[4.55, 2.3, 4.46, 1.3, 4.2, 0.12]]);
    boxes(house, 'guardhouse-plinth', kit.materials.concrete, [[0, 0.4, 0, 11.9, 0.5, 9.1]]);
  }

  // Side aprons stop outside the central bay, preserving the continuous approach road.
  const apronDepth = building.depth;
  boxes(architecture, 'monument-gate-side-aprons', kit.materials.paving,
    [-1, 1].map(side => [side * 31.1, 0.015, 0, 15.8, 0.24, apronDepth]));
  boxes(architecture, 'monument-gate-apron-drains', kit.materials.roof,
    [-1, 1].map(side => [side * 28, 0.145, apronDepth * 0.37, 21, 0.035, 0.22]));
}
