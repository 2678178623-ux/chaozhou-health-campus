import * as T from 'three';
import { createImportedMascot } from './mascot-assets';

export const mascotIds = ['sigma-kimi', 'gaotaiming', 'xiaodaidai', 'jiaozi', 'naiwa', 'doubao', 'juzi'] as const;
export const mascotNames = ['西格玛基米', '高泰明', '小呆呆', '饺子', '奶娃', '豆包', '噜噜'] as const;
export type MascotId = typeof mascotIds[number];

// 西格玛基米、高泰明已从选角界面与校园人群中下线。全量 mascotIds 与模型仍保留，
// 以免已导入的 GLB 资源、存档或历史引用失效；但任何新的 NPC/玩法选角都应使用 castMascotIds。
const hiddenCharacterIds: readonly MascotId[] = ['sigma-kimi', 'gaotaiming'];
export const selectableMascotIds: MascotId[] =
  mascotIds.filter(id => !hiddenCharacterIds.includes(id));
/** 校园 NPC、人群、车流与小游戏统一使用的形象池（不含已下线角色）。 */
export const castMascotIds: MascotId[] = selectableMascotIds;
export const mascotNameOf = (id: MascotId): string =>
  mascotNames[mascotIds.indexOf(id)];

/** 程序化候车角色用的配色与特征，与玩家吉祥物保持一致。 */
export function mascotAppearanceOf(id: MascotId) {
  return mascotSpecs[mascotIds.indexOf(id)] ?? mascotSpecs[0];
}

/** 玩家可选身份：最初的校服学生，加上仍开放的吉祥物伙伴。 */
export const studentCharacterId = 'student' as const;
export type PlayerCharacterId = MascotId | typeof studentCharacterId;
export type CharacterChoice = { id: PlayerCharacterId; name: string };
export const characterChoices: CharacterChoice[] = [
  { id: studentCharacterId, name: '校服学生' },
  ...selectableMascotIds.map(id => ({ id: id as PlayerCharacterId, name: mascotNameOf(id) })),
];

type MascotSpec = {
  id: MascotId;
  name: string;
  skin: string;
  body: string;
  belly: string;
  scarf?: string;
  extremity?: string;
  hair?: string;
  eye: string;
  iris: string;
  detail: 'bald' | 'dark-hair' | 'pig' | 'glasses' | 'naiwa' | 'doubao' | 'hippo';
};

const mascotSpecs: MascotSpec[] = [
  { id: mascotIds[0], name: mascotNames[0], skin: '#eeece7', body: '#deddd9', belly: '#f0efeb', eye: '#d5d5ce', iris: '#5f625e', detail: 'bald' },
  { id: mascotIds[1], name: mascotNames[1], skin: '#f0d7d0', body: '#353139', belly: '#726c70', eye: '#efe2d8', iris: '#51413d', hair: '#242127', detail: 'dark-hair' },
  { id: mascotIds[2], name: mascotNames[2], skin: '#f2b6a8', body: '#e8a59d', belly: '#f5c7bc', eye: '#fcf4eb', iris: '#80513e', detail: 'pig' },
  { id: mascotIds[3], name: mascotNames[3], skin: '#f1e7d5', body: '#ddd3c2', belly: '#f6edde', eye: '#fbf9f4', iris: '#595750', detail: 'glasses' },
  { id: mascotIds[4], name: mascotNames[4], skin: '#f4ca24', body: '#f4c61d', belly: '#f7e7c7', extremity: '#4a382b', eye: '#439d42', iris: '#172723', detail: 'naiwa' },
  { id: mascotIds[5], name: mascotNames[5], skin: '#f3cfc8', body: '#252329', belly: '#353039', extremity: '#f3cfc8', hair: '#2b2328', scarf: '#a92c37', eye: '#fff9f1', iris: '#4b2b23', detail: 'doubao' },
  { id: mascotIds[6], name: mascotNames[6], skin: '#f2dc7c', body: '#f2dc7c', belly: '#f2dc7c', extremity: '#f2dc7c', eye: '#f8f4ec', iris: '#3559a8', detail: 'hippo' },
];

function smooth(parent: T.Object3D, material: T.Material, name: string,
  position: [number, number, number], scale: [number, number, number], radius = 1) {
  const mesh = new T.Mesh(new T.SphereGeometry(radius, 32, 24), material);
  mesh.name = name;
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function sculpted(parent: T.Object3D, material: T.Material, name: string,
  position: [number, number, number], scale: [number, number, number], detail: MascotSpec['detail'], surface: 'face' | 'body') {
  const geometry = new T.SphereGeometry(1, 48, 36);
  const vertices = geometry.getAttribute('position');
  for (let i = 0; i < vertices.count; i++) {
    let x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
    if (surface === 'face') {
      const cheek = 1 - Math.abs(y);
      if (detail === 'bald') {
        x *= 1 + .08 * cheek + .1 * Math.max(0, -y);
        z *= 1 + .035 * cheek;
      } else if (detail === 'dark-hair') {
        x *= 1 - .14 * Math.max(0, -y) + .035 * cheek;
        z *= 1 + .025 * cheek;
      } else if (detail === 'pig') {
        x *= 1 + .035 * cheek;
      } else if (detail === 'doubao') {
        x *= 1 + .04 * cheek;
        z *= 1 + .025 * cheek;
      }
    } else {
      if (detail === 'bald' || detail === 'pig') x *= 1 + .09 * Math.max(0, -y) - .035 * Math.max(0, y);
      else if (detail === 'dark-hair') x *= 1 + .07 * Math.max(0, -y) - .07 * Math.max(0, y);
      else if (detail === 'glasses') x *= 1 + .04 * Math.max(0, -y);
      else if (detail === 'doubao') x *= 1 + .045 * Math.max(0, -y) - .025 * Math.max(0, y);
      else if (detail === 'naiwa') x *= 1 - .045 * y;
      z *= 1 + .045 * Math.max(0, -y);
    }
    vertices.setXYZ(i, x, y, z);
  }
  geometry.computeVertexNormals();
  const mesh = new T.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function stroke(parent: T.Object3D, material: T.Material, name: string, points: [number, number, number][], radius = .009) {
  const curve = new T.CatmullRomCurve3(points.map(point => new T.Vector3(...point)));
  const mesh = new T.Mesh(new T.TubeGeometry(curve, 20, radius, 8, false), material);
  mesh.name = name;
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function taperedStroke(parent: T.Object3D, material: T.Material, name: string,
  points: [number, number, number][], radii: number[]) {
  const curve = new T.CatmullRomCurve3(points.map(point => new T.Vector3(...point)));
  const rings = 24, sides = 10;
  const frames = curve.computeFrenetFrames(rings, false);
  const positions: number[] = [], indices: number[] = [];
  const radiusAt = (t: number) => {
    const scaled = t * (radii.length - 1), segment = Math.min(radii.length - 2, Math.floor(scaled));
    return T.MathUtils.lerp(radii[segment], radii[segment + 1], scaled - segment);
  };
  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings, center = curve.getPointAt(t), radius = radiusAt(t);
    for (let side = 0; side < sides; side++) {
      const angle = side / sides * Math.PI * 2;
      const point = center.clone()
        .addScaledVector(frames.normals[ring], Math.cos(angle) * radius)
        .addScaledVector(frames.binormals[ring], Math.sin(angle) * radius);
      positions.push(point.x, point.y, point.z);
      if (ring < rings) {
        const current = ring * sides + side, nextSide = ring * sides + (side + 1) % sides;
        indices.push(current, nextSide, current + sides, nextSide, nextSide + sides, current + sides);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new T.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function part(parent: T.Object3D, geometry: T.BufferGeometry, material: T.Material, name: string,
  position: [number, number, number], scale?: [number, number, number]) {
  const mesh = new T.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(...position);
  if (scale) mesh.scale.set(...scale);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function faceEyes(head: T.Group, spec: MascotSpec, materials: Record<string, T.Material>) {
  const { eyeWhite, pupil, glint, accent, lid, cheek, iris, nostril, lip, brow } = materials;
  if (spec.detail === 'hippo') {
    // 噜噜：蓝色大眼、几乎占满下半张脸的橙色大吻部、小圆耳与头顶的橘子。
    for (const side of [-1, 1]) {
      smooth(head, eyeWhite, `hippo-eye-white-${side}`, [side * .185, .22, .335], [.075, .088, .038]);
      smooth(head, iris, `hippo-eye-iris-${side}`, [side * .182, .215, .362], [.056, .066, .028]);
      smooth(head, pupil, `hippo-eye-pupil-${side}`, [side * .18, .212, .384], [.036, .045, .02]);
      smooth(head, glint, `hippo-eye-glint-${side}`, [side * .166, .238, .398], [.014, .016, .009]);
    }
    smooth(head, materials.snout, 'hippo-orange-snout', [0, -.13, .3], [.325, .245, .18]);
    stroke(head, materials.snoutLine, 'hippo-mouth', [[-.062, -.235, .447], [0, -.228, .468], [.062, -.235, .447]], .009);
    for (const side of [-1, 1]) {
      const ear = smooth(head, materials.skin, `hippo-ear-${side}`, [side * .36, .35, -.02], [.095, .125, .075]);
      ear.rotation.z = side * -.3;
    }
    smooth(head, materials.fruit, 'head-tangerine', [0, .525, -.02], [.145, .12, .145]);
    stroke(head, materials.stem, 'head-tangerine-stem', [[0, .635, -.02], [.012, .69, -.015]], .013);
    return;
  }
  if (spec.detail === 'naiwa') {
    for (const side of [-1, 1]) {
      smooth(head, iris, `naiwa-green-eye-${side}`, [side * .155, .065, .28], [.115, .125, .06]);
      smooth(head, pupil, `naiwa-black-pupil-${side}`, [side * .158, .065, .326], [.063, .075, .028]);
      smooth(head, glint, 'naiwa-eye-glint', [side * .177, .105, .345], [.019, .024, .012]);
    }
    stroke(head, accent, 'tiny-naiwa-smile', [[-.055, -.105, .303], [0, -.12, .31], [.055, -.105, .303]], .008);
    return;
  }

  const y = spec.detail === 'pig' ? .045 : .03;
  const eyeWidth = spec.detail === 'dark-hair' || spec.detail === 'doubao' ? .12 : spec.detail === 'bald' ? .12 : .105;
  const eyeHeight = spec.detail === 'bald' ? .045 : spec.detail === 'dark-hair' ? .075 : spec.detail === 'doubao' ? .086 : .078;
  const z = spec.detail === 'doubao' ? .32 : .305;
  for (const side of [-1, 1]) {
    const x = side * .155;
    smooth(head, lid, `eye-socket-${side}`, [x, y + .002, z - .022], [eyeWidth * 1.14, eyeHeight * 1.35, .035]);
    smooth(head, eyeWhite, `eye-white-${side}`, [x, y, z], [eyeWidth, eyeHeight, .04]);
    smooth(head, iris, `eye-iris-${side}`, [x + .008, y - .003, z + .032], [eyeHeight * .66, eyeHeight * .72, .025]);
    smooth(head, pupil, `eye-pupil-${side}`, [x + .009, y - .004, z + .052], [eyeHeight * .39, eyeHeight * .48, .017]);
    smooth(head, glint, `eye-glint-${side}`, [x - .006, y + .02, z + .065], [.012, .014, .008]);
    if (spec.detail === 'dark-hair' || spec.detail === 'doubao') {
      stroke(head, accent, `eyeliner-${side}`, [[x - side * .104, y - .006, z + .025], [x, y - eyeHeight * .57, z + .039], [x + side * .103, y - .001, z + .026], [x + side * .135, y + .03, z + .004]], .011);
      for (let lash = 0; lash < 3; lash++) stroke(head, accent, 'eyelash', [
        [x + side * (.075 + lash * .016), y + .046, z + .018],
        [x + side * (.092 + lash * .016), y + .075, z + .012],
      ], .0045);
    } else if (spec.detail === 'bald') {
      stroke(head, lid, `heavy-upper-lid-${side}`, [[x - .108, y + .011, z + .018], [x, y + .036, z + .022], [x + .108, y + .012, z + .018]], .014);
    }
    if (spec.detail === 'glasses') {
      const frame = new T.Mesh(new T.TorusGeometry(.116, .018, 10, 32), accent);
      frame.name = 'round-glasses'; frame.position.set(x, y, z + .06); frame.castShadow = true; head.add(frame);
      const lowerLens = new T.Mesh(new T.TorusGeometry(.096, .006, 7, 30, Math.PI), glint);
      lowerLens.name = 'glasses-lens-highlight'; lowerLens.position.set(x, y, z + .073); head.add(lowerLens);
    }
  }
  if (spec.detail === 'glasses') stroke(head, accent, 'glasses-bridge', [[-.043, y + .012, z + .066], [0, y + .027, z + .078], [.043, y + .012, z + .066]], .011);

  if (spec.detail === 'bald') {
    for (const side of [-1, 1]) stroke(head, brow, `stern-brow-${side}`,
      [[side * .29, .17, .27], [side * .21, .195, .31], [side * .13, .158, .335]], .023);
    smooth(head, spec.skin === '#eeece7' ? materials.skin : lid, 'broad-nose', [0, -.055, .322], [.07, .055, .055]);
    for (const side of [-1, 1]) stroke(head, lid, 'nose-fold', [[side * .05, -.035, .31], [side * .09, -.082, .304]], .008);
    stroke(head, accent, 'stern-closed-mouth', [[-.105, -.178, .292], [-.05, -.168, .31], [0, -.176, .316], [.06, -.168, .31], [.105, -.178, .292]], .012);
    stroke(head, lid, 'forehead-frown-line', [[-.1, .115, .315], [0, .095, .34], [.1, .115, .315]], .006);
  } else if (spec.detail === 'dark-hair') {
    smooth(head, materials.skin, 'nose-bridge', [0, -.052, .312], [.038, .084, .045]);
    smooth(head, materials.skin, 'nose-tip', [0, -.118, .333], [.055, .042, .045]);
    smooth(head, cheek, 'soft-blush-left', [-.245, -.09, .225], [.075, .05, .025]);
    smooth(head, cheek, 'soft-blush-right', [.245, -.09, .225], [.075, .05, .025]);
    stroke(head, lip, 'feminine-lips', [[-.078, -.205, .293], [-.035, -.192, .318], [0, -.205, .32], [.035, -.192, .318], [.078, -.205, .293]], .012);
  } else if (spec.detail === 'pig') {
    smooth(head, cheek, 'pig-snout', [0, -.105, .328], [.17, .116, .075]);
    for (const side of [-1, 1]) smooth(head, nostril, `pig-nostril-${side}`, [side * .068, -.105, .393], [.025, .038, .015]);
    smooth(head, cheek, 'pig-cheek-left', [-.245, -.12, .22], [.075, .05, .03]);
    smooth(head, cheek, 'pig-cheek-right', [.245, -.12, .22], [.075, .05, .03]);
    stroke(head, lip, 'pig-smile', [[-.14, -.21, .28], [-.08, -.255, .3], [0, -.268, .31], [.08, -.255, .3], [.14, -.21, .28]], .012);
  } else if (spec.detail === 'glasses') {
    smooth(head, materials.skin, 'baby-nose', [0, -.105, .319], [.06, .07, .045]);
    stroke(head, brow, 'baby-smile', [[-.085, -.2, .292], [-.04, -.231, .31], [0, -.24, .315], [.04, -.231, .31], [.085, -.2, .292]], .009);
    smooth(head, cheek, 'baby-cheek-left', [-.255, -.115, .205], [.075, .055, .027]);
    smooth(head, cheek, 'baby-cheek-right', [.255, -.115, .205], [.075, .055, .027]);
  } else if (spec.detail === 'doubao') {
    smooth(head, materials.skin, 'doubao-nose', [0, -.105, .325], [.045, .055, .05]);
    smooth(head, cheek, 'doubao-cheek-left', [-.245, -.105, .22], [.075, .05, .028]);
    smooth(head, cheek, 'doubao-cheek-right', [.245, -.105, .22], [.075, .05, .028]);
    stroke(head, lip, 'doubao-smile', [[-.08, -.2, .298], [-.035, -.19, .32], [0, -.2, .322], [.035, -.19, .32], [.08, -.2, .298]], .01);
  }
}

/** Builds one of the six mascots as an animated Three.js model. 小呆呆 and 饺子 use the
 * imported GLB character models once `preloadMascotAssets()` has resolved; the
 * procedural sculpt below remains the stand-in (and the model for the other four). */
export function createMascot(id: MascotId, name?: string) {
  const imported = createImportedMascot(id, name);
  if (imported) return imported;
  const spec = mascotSpecs[mascotIds.indexOf(id)] ?? mascotSpecs[0];
  const root = new T.Group();
  root.name = name ?? `mascot-${id}`;
  const materials: Record<string, T.Material> = {
    skin: new T.MeshStandardMaterial({ color: spec.skin, roughness: .67 }),
    body: new T.MeshStandardMaterial({ color: spec.body, roughness: .72 }),
    belly: new T.MeshStandardMaterial({ color: spec.belly, roughness: .83 }),
    extremity: new T.MeshStandardMaterial({ color: spec.extremity ?? spec.body, roughness: .75 }),
    foot: new T.MeshStandardMaterial({ color: spec.detail === 'doubao' ? spec.body : spec.extremity ?? spec.body, roughness: .75 }),
    hair: new T.MeshStandardMaterial({ color: spec.hair ?? '#231f25', roughness: .87 }),
    scarf: new T.MeshStandardMaterial({ color: spec.scarf ?? '#8d3c45', roughness: .78 }),
    eyeWhite: new T.MeshStandardMaterial({ color: spec.eye, roughness: .38 }),
    iris: new T.MeshStandardMaterial({ color: spec.iris, roughness: .38 }),
    pupil: new T.MeshStandardMaterial({ color: '#12171b', roughness: .27 }),
    glint: new T.MeshBasicMaterial({ color: '#fffdf5' }),
    accent: new T.MeshStandardMaterial({ color: '#29262b', roughness: .61 }),
    lid: new T.MeshStandardMaterial({ color: spec.detail === 'doubao' ? '#b58d85' : spec.detail === 'pig' ? '#d99e91' : '#bca69b', roughness: .82 }),
    cheek: new T.MeshStandardMaterial({ color: spec.detail === 'pig' ? '#ec968d' : '#db9e9d', roughness: .87 }),
    nostril: new T.MeshStandardMaterial({ color: '#8d524e', roughness: .84 }),
    lip: new T.MeshStandardMaterial({ color: spec.detail === 'dark-hair' ? '#9b5861' : '#783f46', roughness: .74 }),
    brow: new T.MeshStandardMaterial({ color: spec.detail === 'bald' ? '#777a78' : '#766456', roughness: .86 }),
    snout: new T.MeshStandardMaterial({ color: '#e9993a', roughness: .74 }),
    snoutLine: new T.MeshStandardMaterial({ color: '#6b3c22', roughness: .82 }),
    shorts: new T.MeshStandardMaterial({ color: '#e6823c', roughness: .82 }),
    fruit: new T.MeshStandardMaterial({ color: '#f2a52d', roughness: .62 }),
    stem: new T.MeshStandardMaterial({ color: '#6c9c3d', roughness: .8 }),
  };

  const body = new T.Group();
  body.name = 'jacket';
  root.add(body);
  const naiwa = spec.detail === 'naiwa';
  const torsoWidth = naiwa ? .42 : spec.detail === 'doubao' ? .43 : .41;
  sculpted(body, materials.body, naiwa ? 'naiwa-single-yellow-blob-body' : 'bare-mascot-body',
    [0, naiwa ? .88 : .77, 0], [torsoWidth, naiwa ? .76 : .59, naiwa ? .34 : .33], spec.detail, 'body');
  if (!naiwa) {
    if (spec.detail !== 'hippo') {
      const bellyWidth = spec.detail === 'pig' ? .3 : spec.detail === 'doubao' ? .31 : .29;
      sculpted(body, materials.belly, 'soft-rounded-belly', [0, .7, .3], [bellyWidth, .35, .062], spec.detail, 'body');
    }
    sculpted(body, materials.body, 'rounded-lower-body', [0, .39, 0], [.35, .25, .26], spec.detail, 'body');
  } else {
    smooth(body, materials.belly, 'large-cream-yellow-belly', [0, .77, .3], [.305, .46, .058]);
  }

  if (spec.detail === 'hippo') {
    // 橙色短裤包裹下半身，腿脚从裤管里露出。
    sculpted(body, materials.shorts, 'hippo-orange-shorts', [0, .445, 0], [.372, .205, .305], 'hippo', 'body');
  }

  if (spec.detail === 'pig') {
    taperedStroke(body, materials.skin, 'pig-curled-tail', [
      [0, .48, -.265], [0, .48, -.39], [.055, .51, -.435], [.09, .585, -.435],
      [.025, .625, -.435], [-.035, .575, -.435], [.015, .535, -.445],
    ], [.032, .034, .032, .03, .027, .024, .004]);
  } else if (naiwa) {
    taperedStroke(body, materials.body, 'naiwa-long-back-tail', [
      [0, .56, -.245], [0, .53, -.43], [.015, .5, -.65], [.06, .53, -.86], [.105, .61, -1.02],
    ], [.155, .14, .115, .075, .006]);
  }

  const arms: T.Group[] = [], legs: T.Group[] = [];
  for (const side of [-1, 1]) {
    const label = side < 0 ? 'left' : 'right';
    const arm = new T.Group();
    arm.name = `${label}-arm`;
    arm.position.set(side * (naiwa ? .35 : .36), naiwa ? 1.02 : .99, 0);
    const armLength = naiwa ? .43 : .38, armRadius = naiwa ? .105 : .095;
    // The capsule lives in a stretchable skin so riding can lengthen the arm
    // toward a grip without deforming the round hand attached to the pivot.
    const armSkin = new T.Group();
    armSkin.name = `${label}-arm-skin`;
    armSkin.userData.span = armLength + 2 * armRadius;
    armSkin.userData.topOffset = armLength * .01 + armRadius;
    arm.add(armSkin);
    const armMesh = part(armSkin, new T.CapsuleGeometry(armRadius, armLength, 8, 14), materials.body,
      'rounded-arm', [0, -armLength * .49, 0]);
    armMesh.rotation.z = side * -.08;
    const handY = -(armLength + .14);
    smooth(arm, materials.extremity, `${label}-hand`, [0, handY, .018], [.104, .105, .105]);
    arm.userData.handY = handY;
    root.add(arm); arms.push(arm);

    const leg = new T.Group();
    leg.name = `${label}-thigh`;
    leg.position.set(side * (naiwa ? .15 : .18), naiwa ? .34 : .36, 0);
    const legRadius = naiwa ? .105 : .11;
    const legSkin = new T.Group();
    legSkin.name = `${label}-leg-skin`;
    legSkin.userData.span = .34 + 2 * legRadius;
    legSkin.userData.topOffset = legRadius - .03;
    leg.add(legSkin);
    part(legSkin, new T.CapsuleGeometry(legRadius, .34, 8, 14), materials.body, 'short-rounded-leg', [0, -.2, 0]);
    smooth(leg, materials.foot, 'rounded-foot', [0, -.365, .075], [.145, .082, .2]);
    leg.userData.side = side;
    root.add(leg);
    legs.push(leg);
  }

  const head = new T.Group();
  head.name = 'head';
  head.position.set(0, naiwa ? 1.35 : 1.29, 0);
  body.add(head);
  const faceScales: Record<MascotSpec['detail'], [number, number, number]> = {
    bald: [.435, .4, .35], 'dark-hair': [.405, .415, .34], pig: [.39, .39, .335],
    glasses: [.4, .41, .34], naiwa: [.4, .38, .32], doubao: [.405, .415, .34],
    hippo: [.5, .46, .44],
  };
  // 骑行头盔按头部实测尺寸缩放 / 定位（相对 head 原点）。程序化大头直接用脸型半径；
  // 导入的 GLB 角色在 mascot-assets 里按蒙皮权重量出头骨顶点包围盒，写入同一个字段。
  {
    const [fx, fy, fz] = faceScales[spec.detail];
    head.userData.helmetFit = { cx: 0, cy: 0, cz: 0, rx: fx, ry: fy, rz: fz };
  }
  if (!naiwa) {
    const [sx, sy, sz] = faceScales[spec.detail];
    if (spec.detail === 'dark-hair' || spec.detail === 'doubao') smooth(head, materials.hair, 'hair-back-volume', [0, .035, -.055], [sx * 1.09, sy * 1.1, sz * .97]);
    sculpted(head, materials.skin, 'oversized-smooth-face', [0, 0, 0], [sx, sy, sz], spec.detail, 'face');
    faceEyes(head, spec, materials);
  } else {
    faceEyes(head, spec, materials);
  }

  if (spec.detail === 'bald') {
    for (const side of [-1, 1]) {
      const ear = part(head, new T.ConeGeometry(.13, .48, 32, 5), materials.skin, 'pointed-cat-ear', [side * .385, .29, -.012]);
      ear.rotation.z = side * -.57;
      const inner = part(head, new T.ConeGeometry(.061, .30, 20, 4), materials.lid, 'inner-ear', [side * .39, .294, .06]);
      inner.rotation.z = side * -.57;
    }
  } else if (spec.detail === 'dark-hair' || spec.detail === 'doubao') {
    smooth(head, materials.hair, 'smooth-dark-hair-cap', [0, .235, -.005], [.414, .235, .354]);
    for (const side of [-1, 1]) {
      const bang = smooth(head, materials.hair, `swept-bang-${side}`, [side * .105, .235, .269], [.24, .095, .105]);
      bang.rotation.z = side * -.12;
    }
    if (spec.detail === 'doubao') {
      for (const side of [-1, 1]) {
        smooth(head, materials.skin, `doubao-ear-${side}`, [side * .39, .03, -.005], [.085, .125, .065]);
      }
      smooth(head, materials.hair, 'doubao-bob-left', [-.35, -.02, -.01], [.105, .28, .135]).rotation.z = .08;
      smooth(head, materials.hair, 'doubao-bob-right', [.35, -.02, -.01], [.105, .28, .135]).rotation.z = -.08;
      smooth(head, materials.hair, 'doubao-bob-back', [0, -.14, -.18], [.37, .22, .16]);
    } else {
      smooth(head, materials.hair, 'long-side-lock', [.335, -.03, .045], [.09, .35, .12]).rotation.z = -.12;
      smooth(head, materials.hair, 'sideburn-left', [-.36, .02, -.005], [.075, .19, .11]);
    }
  } else if (spec.detail === 'pig') {
    for (const side of [-1, 1]) {
      const ear = smooth(head, materials.skin, `floppy-pig-ear-${side}`, [side * .355, .245, -.025], [.205, .16, .13]);
      ear.rotation.z = side * .43;
    }
  }

  if (spec.detail === 'doubao') {
    // The supplied Doubao turnaround has a thick red scarf with a short front tail.
    for (const offset of [0, .105]) {
      const loop = part(body, new T.TorusGeometry(.28, .075, 12, 32), materials.scarf,
        `doubao-scarf-loop-${offset ? 'upper' : 'lower'}`, [0, 1.12 + offset, .01], [1.25, .9, 1.12]);
      loop.rotation.x = Math.PI / 2;
    }
    smooth(body, materials.scarf, 'doubao-scarf-back-band', [0, 1.12, -.285], [.28, .105, .075]);
    const scarfTail = part(body, new T.CapsuleGeometry(.072, .34, 8, 14), materials.scarf,
      'doubao-scarf-front-tail', [.115, .83, .29]);
    scarfTail.rotation.z = -.055;
    for (let i = -1; i <= 1; i++) {
      stroke(body, materials.lid, `doubao-scarf-fringe-${i + 1}`,
        [[.05 + i * .035, .61, .345], [.05 + i * .035, .57, .345]], .006);
    }
  }

  let disposed = false;
  return {
    group: root,
    animate(elapsed: number, moving: boolean) {
      if (disposed) return;
      const phase = elapsed * 8.8 + mascotIds.indexOf(spec.id) * .43;
      body.position.y = moving ? Math.abs(Math.sin(phase)) * .035 : 0;
      body.rotation.x = moving ? -.055 : 0;
      arms.forEach((arm, index) => {
        const label = index ? 'right' : 'left';
        const skin = arm.getObjectByName(`${label}-arm-skin`)!;
        const hand = arm.getObjectByName(`${label}-hand`)!;
        // Undo any riding stretch before restoring the relaxed walk pose.
        skin.scale.set(1, 1, 1); skin.position.set(0, 0, 0);
        hand.position.set(0, arm.userData.handY, .018);
        arm.rotation.set(moving ? Math.sin(phase + index * Math.PI) * .48 : 0, 0,
          moving ? (index ? -.08 : .08) : 0);
      });
      legs.forEach((leg, index) => {
        const label = index ? 'right' : 'left';
        const skin = leg.getObjectByName(`${label}-leg-skin`)!;
        const foot = leg.getObjectByName('rounded-foot')!;
        skin.scale.set(1, 1, 1); skin.position.set(0, 0, 0);
        foot.position.set(0, -.365, .075); foot.quaternion.identity();
        leg.rotation.set(moving ? Math.sin(phase + index * Math.PI) * .52 : 0, 0, 0);
      });
      head.rotation.set(0, 0, moving ? Math.sin(phase * .5) * .014 : 0);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      const geometries = new Set<T.BufferGeometry>(), usedMaterials = new Set<T.Material>();
      root.traverse(object => {
        if (!(object instanceof T.Mesh)) return;
        geometries.add(object.geometry);
        if (Array.isArray(object.material)) object.material.forEach(material => usedMaterials.add(material));
        else usedMaterials.add(object.material);
      });
      geometries.forEach(geometry => geometry.dispose());
      usedMaterials.forEach(material => material.dispose());
      root.clear();
    },
  };
}
