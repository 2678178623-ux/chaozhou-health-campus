import * as THREE from 'three';
import { bicycleRig, carRig, scooterRig, type VehicleKind } from './vehicles';

type Variant = 'player' | 'senior-boy' | 'senior-girl';
export type StudentGesture = 'none' | 'reach' | 'place' | 'steal' | 'carry' | 'grab' | 'surrender' | 'first-person' | 'punch';
type Point = [x: number, y: number, z: number];
type Section = [y: number, halfWidth: number, halfDepth: number, z?: number, x?: number];
const sides = [-1, 1] as const;
const green = '#0b6c58', forest = '#084837', ivory = '#fffcf2', gold = '#f6bc53';
const navy = '#29374d', rib = '#1b293c', red = '#df3738', wine = '#982332';
const tau = 2 * Math.PI;

// Pack all details attached to a joint into one indexed mesh. Vertex colours
// let the shoes, laces, piping, eyes and badges share a single lit material.
function part(parent: THREE.Object3D, name: string, origin: Point, material: THREE.MeshStandardMaterial) {
  const node = new THREE.Mesh(new THREE.BufferGeometry(), material);
  node.name = name;
  node.position.set(...origin);
  node.castShadow = node.receiveShadow = true;
  parent.add(node);
  const xyz: number[] = [], normals: number[] = [], rgb: number[] = [], indices: number[] = [];
  function add(g: THREE.BufferGeometry, color: string) {
    const offset = xyz.length / 3, tint = new THREE.Color(color);
    const positions = g.getAttribute('position'), normal = g.getAttribute('normal');
    for (let i = 0; i < positions.count; i++) {
      xyz.push(positions.getX(i), positions.getY(i), positions.getZ(i));
      normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      rgb.push(tint.r, tint.g, tint.b);
    }
    for (let i = 0; i < (g.index?.count ?? positions.count); i++)
      indices.push(offset + (g.index ? g.index.getX(i) : i));
    g.dispose();
  }
  // Superelliptical cross sections from bottom to top. A smaller exponent
  // gives a flat fabric panel with rounded edges, e.g. on the backpack.
  function shape(color: string, rows: Section[], exponent = 1, n = 16) {
    const points: number[] = [], faces: number[] = [];
    const power = (a: number) => Math.sign(a) * Math.abs(a) ** exponent;
    for (const [j, [y, w, d, z = 0, x = 0]] of rows.entries()) {
      for (let i = 0; i < n; i++) {
        const a = tau * i / n, p = n * j + i, q = n * j + (i + 1) % n;
        points.push(x + w * power(Math.sin(a)), y, z + d * power(Math.cos(a)));
        if (j) faces.push(p - n, q - n, p, q - n, q, p);
      }
    }
    const top = (rows.length - 1) * n;
    for (let i = 1; i < n - 1; i++) faces.push(0, i + 1, i, top, top + i, top + i + 1);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setIndex(faces);
    geometry.computeVertexNormals();
    add(geometry, color);
  }
  function oval(color: string, at: Point, radii: Point, roll = 0, pitch = 0, n = 12) {
    add(new THREE.SphereGeometry(1, n, Math.max(5, n / 2)).scale(...radii)
      .rotateX(pitch).rotateZ(roll).translate(...at), color);
  }
  function block(color: string, at: Point, size: Point, pitch = 0, yaw = 0, roll = 0) {
    add(new THREE.BoxGeometry(...size).rotateX(pitch).rotateY(yaw).rotateZ(roll).translate(...at), color);
  }
  function cord(color: string, radius: number, points: Point[], closed = false) {
    const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), closed);
    add(new THREE.TubeGeometry(path, points.length * 2, radius, 6, closed), color);
  }
  function finish() {
    node.geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
    node.geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    node.geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
    node.geometry.setIndex(indices);
    return node;
  }
  return { node, shape, oval, block, cord, finish };
}

type Part = ReturnType<typeof part>;

function backpack(body: Part) {
  const ochre = '#bd6322', leather = '#763d26', canvas = '#eda134', yellow = '#ffbf49';
  for (const s of sides) {
    body.cord(rib, .032, [[s*.21,.16,-.245], [s*.248,.205,-.09], [s*.227,.28,.078],
      [s*.19,.49,.157], [s*.18,.68,.141], [s*.172,.787,.059], [s*.17,.795,-.078], [s*.17,.708,-.22]]);
    body.block('#536573', [s*.201,.412,.161], [.062,.045,.018], 0, s*.4);
    body.block(rib, [s*.201,.412,.174], [.045,.018,.01], 0, s*.4);
  }
  body.cord(leather, .016, [[-.069,.691,-.257],[-.043,.768,-.256],[.043,.768,-.256],[.069,.691,-.257]]);
  body.shape(ochre, [[.036,.173,.091,-.277],[.049,.233,.109,-.277],[.092,.256,.122,-.277],
    [.156,.256,.123,-.277],[.167,.247,.12,-.277]], .57, 24);
  body.shape(canvas, [[.145,.253,.121,-.277],[.37,.253,.122,-.277],[.53,.246,.119,-.273],
    [.603,.224,.109,-.271],[.671,.163,.089,-.269],[.704,.089,.058,-.264],[.71,.027,.024,-.264]], .58, 24);
  const arch: Point[] = [[-.244,.159,-.347],[-.242,.48,-.338],[-.214,.601,-.326],[-.14,.675,-.313],
    [0,.705,-.3],[.14,.675,-.313],[.214,.601,-.326],[.242,.48,-.338],[.244,.159,-.347]];
  body.cord(leather, .009, arch);
  body.cord(yellow, .007, arch.map(([x,y,z]) => [x,y,z-.014]));
  body.block(leather, [-.211,.557,-.363], [.023,.069,.015], .15, .36, -.2);
  for (const s of sides) {
    body.shape(ochre, [[.105,.028,.071,-.259,s*.251],[.13,.041,.094,-.259,s*.248],
      [.293,.038,.086,-.259,s*.248],[.303,.031,.082,-.259,s*.248]], .7, 12);
    body.oval(gold, [s*.254,.295,-.263], [.038,.009,.091]);
  }
  body.shape('#8ab6b1', [[.267,.038,.049,-.264,-.248],[.383,.039,.049,-.264,-.248],
    [.401,.026,.032,-.264,-.248]], 1, 12);
  body.shape(forest, [[.396,.034,.036,-.264,-.248],[.421,.034,.036,-.264,-.248]], 1, 12);
  body.shape(yellow, [[.108,.154,.034,-.412],[.126,.199,.062,-.409],[.163,.207,.07,-.408],
    [.285,.201,.065,-.407],[.324,.167,.04,-.406],[.337,.123,.019,-.404]], .52, 20);
  body.cord(leather, .008, [[-.19,.256,-.452],[-.134,.26,-.473],[0,.263,-.477],[.134,.26,-.473],[.19,.256,-.452]]);
  body.block(leather, [.145,.23,-.477], [.016,.065,.008], 0, -.2, .24);
  body.block(ochre, [0,.184,-.479], [.109,.041,.009]);
  body.block(ivory, [0,.184,-.485], [.085,.021,.004]);
  // Enamel mountain patch centred on the upper panel.
  body.oval(leather, [0,.475,-.397], [.086,.086,.009], 0, 0, 20);
  body.oval(ivory, [0,.475,-.404], [.075,.075,.008], 0, 0, 20);
  body.oval(green, [0,.475,-.411], [.06,.06,.006], 0, 0, 18);
  body.cord(ivory, .008, [[-.044,.456,-.417],[-.01,.498,-.418],[.009,.468,-.418],[.026,.482,-.417],[.044,.457,-.417]]);
  body.oval(gold, [.022,.507,-.417], [.012,.012,.004], 0, 0, 8);
}

function jacket(body: Part, player: boolean, girl: boolean, skin: string) {
  const trim = player ? forest : wine;
  const waist = girl ? .214 : .247;
  body.shape(navy, [[-.097,.183,.10],[.005,.247,.152],[.134,.229,.147]], .87);
  body.shape(trim, [[-.011,.263,.17],[.002,.267,.175],[.065,.258,.175]], .83);
  body.shape(player ? green : red, [[.055,.249,.172],[.087,.262,.18],[.195,waist,.166],[.359,waist+.011,.178],
    [.481,.281,.19],[.527,.282,.19]], .85);
  body.shape(player ? ivory : red, [[.524,.282,.19],[.65,.292,.183],[.727,.265,.158],
    [.765,.196,.133],[.79,.106,.093]], .85);
  body.shape(skin, [[.725,.102,.099,0],[.916,.094,.095,.011]], 1, 16);
  body.shape(trim, [[.757,.142,.129],[.813,.144,.124],[.829,.125,.117]], .9);
  body.shape(player ? green : ivory, [[.812,.144,.127],[.85,.129,.117],[.854,.104,.102]], .9);
  body.cord(trim,.011, [[0,.014,.174],[0,.157,.171],[0,.32,.179],[0,.558,.192],[0,.68,.18],[0,.773,.131],[0,.843,.116]]);
  body.block('#bbbec0', [0,.749,.152], [.024,.06,.018], -.34);
  for (const s of sides) {
    body.cord(trim, .009, [[s*.142,.107,.151],[s*.18,.204,.129],[s*.209,.302,.114]]);
  }
  if (player) {
    body.shape(gold, [[.493,.284,.192],[.508,.284,.192]], .85);
    body.shape(green, [[.51,.284,.192],[.532,.284,.192]], .85);
    body.oval(green, [.102,.626,.177], [.044,.044,.009]);
    body.oval(ivory, [.102,.626,.184], [.033,.033,.008]);
    body.oval(green, [.102,.626,.191], [.019,.024,.006], -.5);
    backpack(body);
  } else {
    const trimWidth = (y: number) => THREE.MathUtils.lerp(waist + .011, .281, (y-.359)/.122) + .002;
    body.shape('#f4dfaa', [[.378,trimWidth(.378),.182],[.399,trimWidth(.399),.184]], .85);
    for (const s of sides)
      body.cord(forest, .014, [[s*.099,.815,.074],[s*.101,.719,.158],[s*.065,.598,.193],[0,.498,.206]]);
    body.block(forest, [0,.413,.208], [.143,.164,.013]);
    body.block(ivory, [0,.409,.219], [.125,.133,.011]);
    body.block(red, [0,.461,.226], [.124,.017,.004]);
    body.block('#488b80', [-.032,.404,.226], [.039,.055,.005]);
    for (const y of [.414,.398,.382]) body.block('#70868c', [.024,y,.226], [.048,.006,.004]);
    body.oval(ivory, [.157,.61,.163], [.04,.041,.011]);
    body.oval(red, [.157,.61,.172], [.022,.024,.008]);
    body.shape(ivory, [[.075,.26,.18],[.086,.264,.181]], .85);
    body.block(ivory,[0,.55,-.192],[.295,.028,.007]);
  }
}

function portrait(head: Part, variant: Variant, skin: string, hair: string) {
  const girl = variant === 'senior-girl', glasses = variant === 'senior-boy';
  const highlight = girl ? '#54302b' : '#36313b';
  head.shape(skin, [[.056,.054,.063,.077],[.074,.092,.108,.061],[.112,.129,.144,.04],
    [.178,.153,.172,.025],[.232,.159,.174,.018],[.303,.162,.179,.011],
    [.377,.146,.155,.008],[.428,.113,.13],[.457,.044,.06]], .89, 24);
  for (const s of sides) {
    head.oval(skin,[s*.16,.193,.005],[.036,.051,.032],s*.08);
    head.oval('#cf8362',[s*.174,.193,.027],[.016,.031,.01],s*.08);
    if (girl) head.oval(gold,[s*.179,.151,.025],[.009,.009,.009],0,0,8);
    head.oval('#fff5e4',[s*.071,.224,.174],[.035,.017,.011],s*.05);
    head.oval('#352521',[s*.07,.224,.18],[.015,girl ? .019 : .017,.009]);
    head.oval(ivory,[s*.07-.005,.23,.189],[.0045,.0045,.0025],0,0,8);
    head.cord(hair,.0035,[[s*.037,.227,.188],[s*.07,.24,.181],[s*.104,.231,.162]]);
    head.cord(highlight,girl ? .005 : .007,[[s*.033,.263,.186],[s*.075,.273,.174],[s*.11,.264,.15]]);
  }
  head.shape('#e8a47e', [[.164,.011,.006,.193],[.172,.018,.013,.197],[.181,.014,.016,.198],
    [.191,.012,.012,.196],[.226,.011,.008,.188]],1,10);
  head.cord('#a74e46',.004, [[-.043,.138,.185],[-.021,.13,.188],[0,.128,.188],[.021,.13,.188],[.043,.138,.185]]);
  if (glasses) {
    for (const s of sides) {
      head.cord(rib,.0045, [[s*.017,.244,.206],[s*.114,.246,.192],[s*.112,.198,.188],
        [s*.066,.181,.203],[s*.022,.196,.205]],true);
      head.cord(rib,.004, [[s*.116,.239,.193],[s*.158,.239,.124],[s*.17,.232,.013]]);
    }
    head.cord(rib,.005, [[-.016,.229,.204],[0,.236,.212],[.016,.229,.204]]);
  }
  // Offset crown and tapered hairline leave the eyes visible from above.
  head.shape(hair, [[.101,.094,.061,-.081],[.12,.135,.086,-.087],[.157,.16,.104,-.09],[.214,.176,.118,-.086],
    [.307,.187,.158,-.045],[.376,.192,.193,-.007],[.443,.161,.172,-.009],
    [.484,.097,.109,-.005],[.495,.039,.053,-.006]],.96,24);
  for (const s of sides) {
    head.oval(hair,[s*.153,.28,.078],[.029,.103,.064],s*-.12,-.22);
    if (girl) {
      head.shape(hair, [[.085,.008,.009,.069,s*.166],[.17,.019,.024,.089,s*.16],
        [.29,.023,.052,.083,s*.153],[.387,.029,.038,.051,s*.14]],1,10);
    }
  }
  const parting = girl ? -.03 : glasses ? .084 : -.072;
  for (const s of sides) for (let i = 0; i < 4; i++) {
    const x = parting + (s*.16 - parting) * (i+1) / 4;
    const z = Math.sqrt(Math.max(0, .204**2 - x*x));
    const tip = (girl ? .329 : glasses ? .324 : .30) + .018*Math.cos(i*2.7+s);
    head.shape(i === 2 ? highlight : hair, [
      [tip,.005,.005,z+.002,x],
      [tip+.021,.024,.023,z-.003,x-s*.016],
      [tip+.053,.04,.037,z-.016,x-s*.026],
      [.417,.055,.052,.12-.42*Math.abs(x),x*.74+parting*.18],
      [.467,.049,.048,.067,x*.48+parting*.27],
      [.49,.027,.033,.022,x*.3+parting*.4],
    ], 1, 10);
  }
  if (girl) {
    head.oval(hair,[0,.334,-.175],[.099,.088,.098]);
    head.oval('#bd3433',[0,.336,-.249],[.087,.082,.029]);
  }
}

function sleeve(arm: Part, lower: Part, hand: Part, player: boolean, skin: string, side: number) {
  arm.shape(ivory, [[-.284,.102,.11],[-.183,.111,.12],[-.04,.113,.129],
    [.031,.103,.118],[.071,.075,.088],[.086,.034,.046]],.96);
  arm.shape(player ? green : '#eddbbc', [[-.302,.102,.109],[-.275,.103,.111]]);
  if (player) {
    arm.shape(gold, [[-.281,.104,.112],[-.265,.105,.113]]);
    arm.shape(green, [[-.413,.079,.085],[-.39,.097,.108],[-.303,.102,.109]]);
    lower.oval(green,[0,0,0],[.106,.108,.113]);
    lower.shape(green, [[-.305,.079,.079],[-.25,.091,.095],[-.224,.087,.092],
      [-.134,.095,.104],[-.063,.104,.112],[.016,.098,.104],[.057,.056,.067]]);
    lower.shape(forest, [[-.327,.069,.07],[-.272,.078,.077]]);
    lower.shape(gold, [[-.307,.076,.074],[-.299,.076,.074]]);
  } else {
    arm.shape(skin, [[-.399,.067,.071],[-.37,.074,.081],[-.281,.084,.088]]);
    lower.oval(skin,[0,0,0],[.079,.083,.086]);
    lower.shape(skin, [[-.337,.048,.055],[-.24,.05,.064],[-.108,.074,.081],[-.035,.076,.084],[.025,.066,.071]]);
    if (side > 0) lower.shape(navy,[[-.307,.059,.063],[-.276,.059,.064]]);
  }
  hand.shape(skin, [[-.18,.031,.023,.009],[-.115,.063,.041,.005],[-.047,.056,.047],
    [.015,.043,.043]], .94, 12);
  hand.oval(skin, [side*.052,-.086,.025],[.026,.057,.025],side*.37,.36,8);
  for (let i=0;i<4;i++) hand.oval(skin,[(i-1.5)*.025,-.152,.018],
    [.015,.057-.007*Math.abs(i-1.4),.019], (i-1.5)*.045,-.19,8);
}

function trousers(thigh: Part, shin: Part, shoe: Part, side: number, player: boolean) {
  const accent = player ? green : red;
  thigh.shape(navy, [[-.577,.099,.105],[-.525,.109,.117],[-.474,.107,.117],[-.427,.116,.119],
    [-.255,.121,.134],[-.076,.132,.149],[.078,.126,.134]], .87);
  shin.shape(navy, [[-.508,.088,.093],[-.462,.105,.11],[-.435,.099,.112],
    [-.389,.105,.113],[-.306,.099,.115,-.009],[-.178,.112,.125,-.015],
    [-.075,.106,.119],[.001,.109,.113],[.043,.079,.081]], .9);
  shin.oval(navy,[0,0,0],[.111,.118,.119]);
  shin.shape(rib, [[-.531,.084,.091],[-.487,.092,.098]], .9);
  if (player) {
    thigh.cord('#475d71', .006, [[side*.127,-.04,0],[side*.122,-.247,0],[side*.108,-.488,0]]);
    shin.cord('#475d71', .006, [[side*.11,-.04,0],[side*.111,-.178,-.005],[side*.101,-.39,0]]);
  }
  shoe.shape(ivory, [[-.054,.072,.081],[.079,.074,.085]],.9);
  shoe.shape('#435765', [[-.125,.09,.174,.068],[-.113,.104,.202,.078],[-.088,.105,.206,.081]], .65);
  shoe.shape('#f2f5ee', [[-.105,.105,.207,.08],[-.07,.107,.21,.08],[-.044,.105,.203,.078]], .64);
  shoe.shape(ivory, [[-.057,.104,.202,.079],[-.013,.104,.183,.067],[.016,.092,.126,.015],
    [.045,.082,.099,-.009]], .73);
  shoe.block(accent,[0,-.005,-.116],[.103,.059,.017], .09);
  shoe.block(ivory,[0,-.004,-.127],[.047,.011,.004]);
  shoe.cord(accent,.012,[[side*.094,-.017,-.071],[side*.104,-.038,.029],[side*.102,-.024,.118]]);
  for (let i = 0; i < 3; i++) shoe.block('#c0d2cc',[0,.031-i*.015,.089+i*.037],[.105,.012,.017],.36);
}

// Open-face helmet with a deep back, soft ear pads and a short peak. Keep the
// brow above the eyes and repeat the bag's mountain motif on the reflector.
function makeHelmet(head: THREE.Mesh) {
  const enamel = '#159588', edge = '#153e42', pearl = '#fff9df';
  const shell = part(head, 'ride-helmet', [0,0,0],
    new THREE.MeshStandardMaterial({vertexColors:true, roughness:.33, metalness:.08}));
  shell.shape(edge, [[.103,.129,.07,-.113],[.129,.177,.117,-.097],[.194,.205,.142,-.087],
    [.311,.223,.17,-.066]],.93,28);
  shell.shape(enamel, [[.128,.157,.103,-.099],[.171,.203,.135,-.093],
    [.241,.218,.16,-.076],[.326,.223,.174,-.067]],.93,28);
  shell.shape(edge, [[.291,.221,.242],[.318,.231,.25],[.338,.228,.248]],1,32);
  shell.shape(gold, [[.317,.232,.251],[.335,.231,.251]],1,32);
  shell.shape(pearl, [[.334,.231,.25],[.395,.228,.247],[.451,.212,.23],
    [.504,.171,.191],[.54,.115,.143],[.558,.063,.081],[.563,.015,.028]],1,32);
  shell.oval(edge,[0,.316,.208],[.19,.017,.117],0,.05,22);
  shell.oval(enamel,[0,.328,.208],[.189,.015,.116],0,.05,22);
  for (const s of sides) {
    shell.oval(edge,[s*.191,.212,.007],[.04,.101,.081]);
    shell.oval(enamel,[s*.217,.222,.006],[.019,.089,.073]);
    shell.oval(pearl,[s*.233,.251,.023],[.01,.035,.034]);
    shell.oval(gold,[s*.242,.251,.023],[.006,.018,.018]);
    shell.cord(edge,.011, [[s*.19,.197,.039],[s*.144,.1,.08],[s*.071,.051,.098],[0,.048,.101]]);
    shell.oval(edge,[s*.08,.551,.008],[.017,.007,.066],-s*.2);
    shell.oval(edge,[s*.097,.411,-.219],[.034,.013,.012]);
  }
  shell.oval(pearl,[0,.224,-.235],[.079,.055,.012],0,0,18);
  shell.cord(forest,.007,[[-.055,.207,-.245],[-.016,.25,-.247],[.008,.221,-.247],
    [.029,.237,-.246],[.055,.207,-.245]]);
  shell.oval(gold,[.022,.253,-.246],[.01,.01,.004]);
  return shell.finish();
}

// Clasped hands replace the open palm geometry for riding. The grip axis
// passes across the fingers .089 forward and .018 below the wrist.
function gripGeometry(material: THREE.MeshStandardMaterial, skin: string, side: number) {
  const hand = part(new THREE.Group(), 'grip', [0,0,0], material);
  hand.oval(skin,[0,.016,.045],[.062,.039,.079]);
  for (let i=0;i<4;i++) {
    const x = (i-1.5)*.028;
    hand.cord(skin,.016,[[x,.037,.067],[x,.03,.115],[x,-.008,.143],[x,-.052,.132],[x,-.069,.103]]);
  }
  hand.cord(skin,.023,[[side*.041,0,.019],[side*.053,-.026,.046],[side*.039,-.06,.06],[side*.022,-.067,.083]]);
  return hand.finish().geometry;
}

// Solve in the scooter's local space, independently of its heading and bank.
// Each bone's local -Y points at its child. The palm or sole has a prescribed
// orientation even as its parent rotates. Reuse the scratch vectors per frame.
function makeLimbSolver() {
  const down = new THREE.Vector3(0,-1,0), axis = new THREE.Vector3(), joint = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  return (upper: THREE.Mesh, lower: THREE.Mesh, end: THREE.Mesh, root: THREE.Vector3,
    parent: THREE.Quaternion, goal: THREE.Vector3, bend: THREE.Vector3, endAngle: THREE.Quaternion) => {
    const a = -lower.position.y, b = -end.position.y;
    const distance = axis.subVectors(goal,root).length();
    axis.normalize();
    const along = (a*a - b*b + distance*distance)/(2*distance);
    bend.addScaledVector(axis,-bend.dot(axis)).normalize();
    joint.copy(root).addScaledVector(axis,along).addScaledVector(bend,Math.sqrt(Math.max(0,a*a-along*along)));
    rotation.setFromUnitVectors(down,axis.subVectors(joint,root).normalize());
    upper.quaternion.copy(parent).invert().multiply(rotation);
    lower.quaternion.copy(rotation).invert();
    rotation.setFromUnitVectors(down,axis.subVectors(goal,joint).normalize());
    lower.quaternion.multiply(rotation);
    end.quaternion.copy(rotation).invert().multiply(endAngle);
  };
}

/** Feet at the origin, facing +Z. The caller owns heading and world position. */
export function createStudent(variant: Variant, reducedMotion: boolean) {
  const player = variant === 'player', girl = variant === 'senior-girl';
  const skin = girl ? '#ffcbab' : player ? '#f4bb91' : '#e5a67b';
  const hair = girl ? '#37262b' : '#20212b';
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82 });
  const group = new THREE.Group(), hips = new THREE.Group();
  group.name = 'student-' + variant;
  hips.name = 'hips';
  group.add(hips);
  const torso = part(hips, 'jacket', [0,0,0], material);
  jacket(torso, player, girl, skin);
  const chest = torso.finish();
  const face = part(chest,'head',[0,.826,.015],material);
  portrait(face,variant,skin,hair);
  const head = face.finish();
  const winterGear = new THREE.Group();
  winterGear.name = 'snowball-winter-gear';
  winterGear.visible = false;
  const winterHatMaterial = new THREE.MeshStandardMaterial({ color: player ? '#3b83c3' : '#dc4b3f', roughness: .9 });
  const winterTrimMaterial = new THREE.MeshStandardMaterial({ color: '#fff5dc', roughness: .92 });
  const winterScarfMaterial = new THREE.MeshStandardMaterial({ color: player ? '#d8eff8' : '#ffe1a0', roughness: .92 });
  const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(.166,.184,.115,18),winterTrimMaterial);
  hatBand.position.y=.443;hatBand.castShadow=true;winterGear.add(hatBand);
  const hatTop = new THREE.Mesh(new THREE.SphereGeometry(.177,18,10),winterHatMaterial);
  hatTop.scale.y=.48;hatTop.position.y=.493;hatTop.castShadow=true;winterGear.add(hatTop);
  const pom = new THREE.Mesh(new THREE.SphereGeometry(.045,12,8),winterTrimMaterial);
  pom.position.y=.578;pom.castShadow=true;winterGear.add(pom);
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(.107,.038,8,18),winterScarfMaterial);
  scarf.rotation.x=Math.PI/2;scarf.position.set(0,.063,.004);scarf.castShadow=true;winterGear.add(scarf);
  const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(.062,.145,.035),winterScarfMaterial);
  scarfTail.position.set(.045,-.035,.102);scarfTail.rotation.z=-.12;scarfTail.castShadow=true;winterGear.add(scarfTail);
  let tail: THREE.Mesh | undefined;
  if (girl) {
    const ponytail = part(head, 'ponytail', [0,.336,-.229], material);
    ponytail.shape(hair, [[-.416,.017,.026,-.065],[-.317,.065,.057,-.097],
      [-.196,.076,.066,-.11],[-.086,.089,.077,-.101],[.012,.07,.057,-.067],[.031,.045,.038,-.033]]);
    tail = ponytail.finish();
  }
  const thighLength = .56, shinLength = .54;
  const limbs = sides.map(side => {
    const label = side < 0 ? 'right-' : 'left-';
    const upper = part(chest, label+'arm', [side*.289,.687,0], material);
    const lower = part(upper.node, label+'forearm', [0,-.389,0], material);
    const palm = part(lower.node, label+'hand', [0,-.325,0], material);
    sleeve(upper, lower, palm, player, skin, side);
    const hand = palm.finish();
    const shoulder = upper.finish(), elbow = lower.finish();
    const upperLeg = part(hips, label+'thigh', [side*.13,0,0], material);
    const lowerLeg = part(upperLeg.node, label+'shin', [0,-thighLength,0], material);
    const sneaker = part(lowerLeg.node, label+'shoe', [0,-shinLength,0], material);
    trousers(upperLeg, lowerLeg, sneaker, side, player);
    const thigh = upperLeg.finish(), knee = lowerLeg.finish();
    const ankle = sneaker.finish();
    thigh.rotation.order = 'ZXY';
    ankle.rotation.order = 'XZY';
    return { side, shoulder, elbow, hand, thigh, knee, ankle, openPalm:hand.geometry };
  });
  let disposed = false, phase = 0, previous = 0;
  type PoseSample = { p: THREE.Vector3; q: THREE.Quaternion };
  function ridingKit() {
    const helmet = makeHelmet(head);
    const grips = sides.map(side => gripGeometry(material, skin, side));
    const solve = makeLimbSolver();
    const root = new THREE.Vector3(), goal = new THREE.Vector3(), bend = new THREE.Vector3();
    const bar = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const downAxis = new THREE.Vector3(0, -1, 0), xAxis = new THREE.Vector3(1, 0, 0), zAxis = new THREE.Vector3(0, 0, 1);
    const steerQ = new THREE.Quaternion(), spinnerQ = new THREE.Quaternion(), handQ = new THREE.Quaternion();
    const footQ = new THREE.Quaternion(), twistQ = new THREE.Quaternion();
    const wheelCenter = new THREE.Vector3(...carRig.wheelCenter);
    // Every transform touched while riding is captured so swaps can blend from
    // the outgoing pose to the incoming one instead of popping.
    const nodes: THREE.Object3D[] = [hips, chest, head, ...limbs.flatMap(limb =>
      [limb.shoulder, limb.elbow, limb.hand, limb.thigh, limb.knee, limb.ankle])];
    if (tail) nodes.push(tail);
    let kind: VehicleKind | null = null;
    let transition: { from: PoseSample[]; start: number; duration: number } | null = null;
    let lastTime = 0, swayPhase = 0, bikePhase = 0;
    const scratchP = new THREE.Vector3(), scratchQ = new THREE.Quaternion();

    function activate(next: VehicleKind, elapsed: number) {
      kind = next;
      lastTime = elapsed;
      swayPhase = 0;
      bikePhase = 0;
      head.rotation.order = 'XYZ';
    }
    function capture(elapsed: number) {
      transition = {
        from: nodes.map(node => ({ p: node.position.clone(), q: node.quaternion.clone() })),
        start: elapsed, duration: .42,
      };
    }
    function finishTransition(elapsed: number) {
      if (!transition) return;
      const k = THREE.MathUtils.smoothstep(THREE.MathUtils.clamp((elapsed - transition.start) / transition.duration, 0, 1), 0, 1);
      nodes.forEach((node, index) => {
        const from = transition!.from[index];
        scratchP.copy(node.position); scratchQ.copy(node.quaternion);
        node.position.lerpVectors(from.p, scratchP, k);
        node.quaternion.slerpQuaternions(from.q, scratchQ, k);
      });
      // A small hop while swapping masks the seat change and keeps the rider
      // from scraping through either vehicle during the blend.
      hips.position.y += Math.sin(Math.PI * k) * .075;
      if (k >= 1) transition = null;
    }
    function dismount() {
      transition = null;
      kind = null;
      lastTime = 0;
      slopeReset();
      if (helmet.parent) helmet.removeFromParent();
      for (const limb of limbs) {
        limb.hand.geometry = limb.openPalm;
        limb.thigh.rotation.y = 0;
        limb.knee.rotation.set(0, 0, 0);
      }
    }
    function slopeReset() { swayPhase = 0; bikePhase = 0; }

    function pose(elapsed: number, next: VehicleKind, steer: number, speed: number, braking: boolean) {
      const { smoothstep, clamp, lerp } = THREE.MathUtils;
      const dt = clamp(elapsed - lastTime, 0, .1);
      lastTime = elapsed;
      const turn = clamp(steer, -1, 1);
      const absSpeed = Math.abs(speed);
      hips.quaternion.identity();
      if (next === 'car') helmet.removeFromParent();
      else if (!helmet.parent) head.add(helmet);

      if (next === 'scooter') {
        const pace = reducedMotion ? 0 : smoothstep(absSpeed, 0, 17);
        swayPhase += dt * speed * 1.15;
        const support = 1 - smoothstep(absSpeed, .08, 2.6);
        const moving = reducedMotion ? 0 : smoothstep(absSpeed, .25, 3) * (1 - support);
        // Transfer weight to the left leg at a stop. Swing the foot outside the
        // deck first, then lower it; the reverse path clears the deck on takeoff.
        const lean = .21 + .064 * pace + (braking && !reducedMotion ? .045 * (1 - support) : 0);
        const sway = Math.sin(swayPhase) * moving;
        hips.position.set(.082 * support, 1.18, 0);
        chest.position.y = .003 * Math.sin(elapsed * 2.43);
        chest.rotation.set(lean, -turn * .18, .055 * support + .012 * sway);
        head.rotation.set(-lean + .035, -turn * .16, -.055 * support - .008 * sway);
        bar.setFromAxisAngle(up, -turn * scooterRig.gripTurn);
        for (const [i, limb] of limbs.entries()) {
          const { side, thigh, knee, ankle, shoulder, elbow, hand } = limb;
          const plant = side > 0 ? support : 0;
          root.copy(thigh.position).add(hips.position);
          // Both feet stay on the deck while rolling; they slide fore/aft in a
          // gentle alternating sway driven by travel and freeze at a stop.
          goal.set(side * (.236 + .243 * plant), .475 - .35 * smoothstep(plant, .79, 1),
            .44 - .38 * plant + side * .085 * sway);
          solve(thigh, knee, ankle, root, hips.quaternion, goal, bend.set(side * (.29 + plant), 0, 1), hips.quaternion);
          hand.geometry = grips[i];
          root.copy(shoulder.position).applyQuaternion(chest.quaternion).add(chest.position).add(hips.position);
          goal.set(side * scooterRig.gripX, .018, scooterRig.gripLocalZ).applyQuaternion(bar);
          goal.y += scooterRig.gripY; goal.z += scooterRig.steeringAxis;
          solve(shoulder, elbow, hand, root, chest.quaternion, goal, bend.set(side * .62, -1, 0), bar);
        }
        if (tail) tail.rotation.set(.07 * Math.sin(elapsed * 3), .16 * sway, .02 * sway);
      } else if (next === 'bicycle') {
        const pace = reducedMotion ? 0 : smoothstep(absSpeed, 0, 13);
        bikePhase += dt * speed / (bicycleRig.radius * bicycleRig.crankRatio);
        const support = 1 - smoothstep(absSpeed, .12, 1.15);
        const moving = reducedMotion ? 0 : smoothstep(absSpeed, .2, 1.8) * (1 - support);
        const lean = .50 + .055 * pace + (braking && !reducedMotion ? .035 * (1 - support) : 0);
        const rock = Math.sin(bikePhase) * .038 * moving;
        hips.position.set(Math.sin(bikePhase) * .012 * moving, bicycleRig.hipY + Math.sin(bikePhase * 2) * .006 * moving, bicycleRig.hipZ);
        chest.position.y = .002 * Math.sin(elapsed * 2.43 + 1);
        chest.rotation.set(lean, -turn * .10, rock);
        head.rotation.set(-lean + .11, -turn * .24, -rock * .72);
        bar.setFromAxisAngle(up, -turn * bicycleRig.steerTurn);
        for (const [i, limb] of limbs.entries()) {
          const { side, thigh, knee, ankle, shoulder, elbow, hand } = limb;
          // Pedal spindle follows the same crank angle as bicycle.ts.
          const angle = bikePhase + (side > 0 ? Math.PI : 0);
          const pedalY = bicycleRig.crankY + bicycleRig.crankRadius * Math.cos(angle);
          const pedalZ = bicycleRig.crankZ + bicycleRig.crankRadius * Math.sin(angle);
          root.copy(thigh.position).add(hips.position);
          goal.set(side * bicycleRig.pedalX, pedalY + bicycleRig.footLift, pedalZ + bicycleRig.footBack);
          // Ankling keeps the toe pointing along the pedal stroke.
          footQ.setFromAxisAngle(xAxis, reducedMotion ? 0 : .07 * Math.sin(angle + .4));
          // When stopped, the left rider's foot leaves the pedal and plants on
          // the ground; it clears the crank before returning on takeoff.
          const plant = side > 0 ? support : 0;
          if (plant > 0) {
            const s = smoothstep(plant, .25, 1);
            goal.x = lerp(goal.x, side * .31, s);
            goal.y = lerp(goal.y, .125, s);
            goal.z = lerp(goal.z, .17, s);
            footQ.slerp(scratchQ.identity(), s);
          }
          solve(thigh, knee, ankle, root, hips.quaternion, goal, bend.set(side * .16, 0, 1), footQ);
          hand.geometry = grips[i];
          root.copy(shoulder.position).applyQuaternion(chest.quaternion).add(chest.position).add(hips.position);
          goal.set(side * bicycleRig.gripX, bicycleRig.gripY, bicycleRig.gripLocalZ).applyQuaternion(bar);
          goal.z += bicycleRig.steeringAxis;
          solve(shoulder, elbow, hand, root, chest.quaternion, goal, bend.set(side * .72, -1, .1), bar);
        }
        if (tail) tail.rotation.set(.09 * Math.sin(elapsed * 3), .12 * Math.sin(bikePhase) * moving, .015 * rock);
      } else {
        // Seated driver: knees apart around the wheel, feet flat on the pedals
        // and both hands tracking the spinning rim.
        const pace = reducedMotion ? 0 : smoothstep(absSpeed, 0, 26);
        const roll = reducedMotion ? 0 : -turn * .03 * pace;
        const idleBob = reducedMotion ? 0 : Math.sin(elapsed * 10.5) * .0022 * (.25 + pace);
        hips.position.set(carRig.seatX, carRig.hipY + idleBob, carRig.hipZ);
        chest.position.y = reducedMotion ? 0 : .002 * Math.sin(elapsed * 2.43 + 1.1);
        chest.rotation.set(-.035 + .018 * pace + (braking ? .018 : 0), -turn * .055, roll);
        head.rotation.set(.02, -turn * .26, -roll * .55);
        steerQ.setFromAxisAngle(xAxis, carRig.wheelTilt);
        spinnerQ.setFromAxisAngle(zAxis, turn * carRig.wheelTurn);
        for (const [i, limb] of limbs.entries()) {
          const { side, thigh, knee, ankle, shoulder, elbow, hand } = limb;
          root.copy(thigh.position).add(hips.position);
          goal.set(carRig.seatX + side * carRig.footX, carRig.footAnkleY, carRig.footZ);
          footQ.identity();
          solve(thigh, knee, ankle, root, hips.quaternion, goal, bend.set(side * .35, 1, .2), footQ);
          hand.geometry = grips[i];
          root.copy(shoulder.position).applyQuaternion(chest.quaternion).add(chest.position).add(hips.position);
          // Wheel rim point at nine or three o'clock, rotated by steering.
          goal.set(side * carRig.steeringRadius, 0, 0).applyQuaternion(spinnerQ).applyQuaternion(steerQ).add(wheelCenter);
          twistQ.setFromAxisAngle(zAxis, side * Math.PI / 2);
          handQ.copy(steerQ).multiply(spinnerQ).multiply(twistQ);
          solve(shoulder, elbow, hand, root, chest.quaternion, goal, bend.set(side * .68, -1, .14), handQ);
        }
        if (tail) tail.rotation.set(.05, turn * .12, 0);
      }
    }
    return {
      pose, finishTransition, capture, activate, dismount,
      get kind() { return kind; },
      setKind(next: VehicleKind, elapsed: number) { activate(next, elapsed); },
      dispose() {
        dismount();
        helmet.geometry.dispose(); helmet.material.dispose();
        grips.forEach(geometry => geometry.dispose());
      },
    };
  }
  let kit: ReturnType<typeof ridingKit> | undefined;
  function ride(elapsed: number, steer: number, speed: number, braking: boolean, vehicle: VehicleKind = 'scooter') {
    if (disposed || !player || !Number.isFinite(elapsed + steer + speed)) return;
    kit ??= ridingKit();
    const kind: VehicleKind = vehicle === 'bicycle' || vehicle === 'car' ? vehicle : 'scooter';
    if (kit.kind !== kind) {
      if (kit.kind !== null && !reducedMotion) kit.capture(elapsed);
      kit.activate(kind, elapsed);
    }
    previous = reducedMotion ? 0 : elapsed;
    kit.pose(elapsed, kind, steer, speed, braking);
    if (!reducedMotion) kit.finishTransition(elapsed);
  }
  // Jump is the height already applied by the scene. Kick is the normalised
  // progress of a 0.55 s shot; the instep reaches the ball at 0.17 s.
  function update(elapsed: number, movement: number, waving: boolean | number, jump = 0, kick = 0,
    gesture:StudentGesture='none', gestureProgress=1, snowballThrow=0) {
    if (disposed || !Number.isFinite(elapsed)) return;
    kit?.dismount();
    const t = reducedMotion ? 0 : elapsed;
    const speed = reducedMotion || !Number.isFinite(movement) ? 0 : THREE.MathUtils.clamp(movement, 0, 1);
    const { smoothstep, lerp } = THREE.MathUtils;
    const greeting = THREE.MathUtils.clamp(Number(waving),0,1);
    const throwProgress=THREE.MathUtils.clamp(Number.isFinite(snowballThrow)?snowballThrow:0,0,1);
    const throwWindup=smoothstep(throwProgress,0,.12)*(1-smoothstep(throwProgress,.24,.42));
    const throwRelease=smoothstep(throwProgress,.25,.4)*(1-smoothstep(throwProgress,.64,.82));
    const shot = reducedMotion || !Number.isFinite(kick) ? 0 : THREE.MathUtils.clamp(kick, 0, 1);
    const strike = smoothstep(shot, 0, .14) * (1 - smoothstep(shot, .46, 1));
    const drive = smoothstep(shot, .115, .425);
    const tuck = reducedMotion || !Number.isFinite(jump) ? 0 : smoothstep(jump, 0, 1.15) * (1 - strike);
    const gait = 1 - strike - tuck;
    const run = smoothstep(speed, .55, 1) * gait;
    // Integrate cadence instead of multiplying scene time by changing speed.
    phase = (phase + (t - previous) * (5.5 + speed * 3.9)) % tau;
    previous = t;
    const stride = Math.min(1,speed/.55) * gait, travel = Math.cos(phase) * (.36 + .16 * run) * stride;
    const sway = Math.sin(phase) * stride;
    const breath = Math.sin(t*2.43 + (girl ? 2.2 : 0)) * (1-speed) * gait;
    const twist = strike * (.31 - .62 * drive);
    hips.position.y = .125 + Math.sqrt((thighLength + shinLength - .006 - .032*run - .095*strike)**2 - travel**2);
    hips.position.x = sway * .028 + .094*strike;
    chest.position.y = breath * .006;
    chest.rotation.set(.24*run+.017*stride+.012*breath+.18*tuck+strike*(.19-.29*drive),
      -travel*.28+twist, -.036*sway-.14*strike);
    head.rotation.set(-.17*run-.009*breath-.13*tuck+.21*strike, .23*travel+.043*Math.sin(1.46*t)-twist,
      .013*sway - .07*gait*greeting);
    if (tail) tail.rotation.set(.075*Math.sin(3*t)+.28*stride*Math.cos(phase*2), .21*sway, .19*sway);
    for (const {side, shoulder, elbow, hand, thigh, knee, ankle} of limbs) {
      const swing = Math.max(0, side*sway);
      // Roll through contact rather than stopping at the ball. The right
      // ankle follows a low arc while the left stays planted throughout.
      const kicking = side < 0 ? strike : 0;
      const extension = lerp(-.52, .955, drive);
      const reach = -side*travel + kicking*extension - side*.3*tuck;
      // Two-link inverse kinematics keep the support sole on the ground.
      // During recovery the toe trails the heel before the next footfall.
      const backswing = 1 - smoothstep(shot, .15, .29);
      const pitch = swing * (.38 + .45*run) * (.83 - reach) + (.45 + side*.13)*tuck
        + kicking*(.12 + .82*backswing - .6*smoothstep(shot, .31, .48));
      const lift = swing * (.162 + .221*run) + (.39 - side*.11)*tuck
        + kicking*(.032 + .51*extension**2 + .27*backswing);
      // Counter the shift of body weight over the planted left foot.
      const lateral = side > 0 ? -.094*strike : 0;
      const vertical = hips.position.y - .125 - lift;
      const down = Math.hypot(vertical, lateral);
      thigh.rotation.z = Math.atan2(lateral, vertical);
      const cosine = (reach**2 + down**2 - thighLength**2 - shinLength**2) / (2*thighLength*shinLength);
      knee.rotation.x = Math.acos(THREE.MathUtils.clamp(cosine,-1,1));
      thigh.rotation.x = Math.atan2(-reach, down) -
        Math.atan2(shinLength*Math.sin(knee.rotation.x), thighLength+shinLength*Math.cos(knee.rotation.x));
      ankle.rotation.x = pitch - thigh.rotation.x - knee.rotation.x;
      ankle.rotation.y = .12*kicking;
      ankle.rotation.z = -thigh.rotation.z;
      const wave = side < 0 ? gait * greeting : 0;
      const swingArm = .055 - side*travel*1.02 + .31*run - (.27+side*.61)*tuck + side*twist*1.72;
      const spread = side*(.12+.043*stride+.071*run+.008*breath+.61*strike+.71*tuck);
      const tossing=side<0?throwProgress:0, windup=side<0?throwWindup:0, release=side<0?throwRelease:0;
      shoulder.rotation.set(lerp(lerp(swingArm, -.24, wave),-1.15,release), 0,
        lerp(lerp(spread, -1.36, wave),-.88,windup));
      elbow.rotation.set(lerp(lerp(-.13-.28*stride-1.04*run-.27*strike-.56*tuck, -.32, wave),-.86,release),
        0, lerp(lerp(-side*.08, -1.56+.33*Math.sin(t*5.9), wave),.16,tossing));
      hand.rotation.set(lerp(.14*wave,-.24,release),side*1.05*(1-wave),.1*Math.sin(t*5.9)*wave+.1*release);
    }
    if(gesture!=='none'){
      const mix=reducedMotion?1:smoothstep(THREE.MathUtils.clamp(gestureProgress,0,1),0,1);
      const move=(from:number,to:number)=>lerp(from,to,mix);
      for(const {side,shoulder,elbow,hand} of limbs){
        const rightArm=side<0;
        if(gesture==='place'||gesture==='steal'||gesture==='reach'||gesture==='grab'){
          const reach=gesture==='place'?.84:gesture==='steal'?1:gesture==='grab'?.97:.72;
          const forward=rightArm?reach:reach*.72;
          shoulder.rotation.set(move(shoulder.rotation.x,-1.12*forward),shoulder.rotation.y,
            move(shoulder.rotation.z,side*(rightArm?.3:.2)));
          elbow.rotation.set(move(elbow.rotation.x,-.82*forward),elbow.rotation.y,
            move(elbow.rotation.z,side*(rightArm?.16:.08)));
          hand.rotation.set(move(hand.rotation.x,-.28),move(hand.rotation.y,side*.34),move(hand.rotation.z,-side*.18));
        }else if(gesture==='punch'){
          const punchProgress=THREE.MathUtils.clamp(gestureProgress,0,1);
          const thrust=THREE.MathUtils.smoothstep(punchProgress,.12,.38)*(1-THREE.MathUtils.smoothstep(punchProgress,.58,.9));
          if(rightArm){
            shoulder.rotation.set(move(shoulder.rotation.x,-.2-1.42*thrust),shoulder.rotation.y,move(shoulder.rotation.z,.2));
            elbow.rotation.set(move(elbow.rotation.x,-.3-.95*thrust),elbow.rotation.y,move(elbow.rotation.z,-.08));
            hand.rotation.set(move(hand.rotation.x,.38*thrust),move(hand.rotation.y,-.1),move(hand.rotation.z,.08));
          }else{
            shoulder.rotation.set(move(shoulder.rotation.x,-.42),shoulder.rotation.y,move(shoulder.rotation.z,-.3));
            elbow.rotation.set(move(elbow.rotation.x,-.72),elbow.rotation.y,move(elbow.rotation.z,.1));
          }
        }else if(gesture==='carry'){
          const hold=rightArm?.48:.86;
          shoulder.rotation.set(move(shoulder.rotation.x,rightArm?-.24:-.46),shoulder.rotation.y,
            move(shoulder.rotation.z,side*hold));
          elbow.rotation.set(move(elbow.rotation.x,-.94),elbow.rotation.y,move(elbow.rotation.z,-side*.12));
          hand.rotation.set(move(hand.rotation.x,-.5),move(hand.rotation.y,side*.18),move(hand.rotation.z,-side*.1));
        }else if(gesture==='surrender'){
          shoulder.rotation.set(move(shoulder.rotation.x,-.08),shoulder.rotation.y,
            move(shoulder.rotation.z,-side*2.72));
          elbow.rotation.set(move(elbow.rotation.x,-.65),elbow.rotation.y,move(elbow.rotation.z,side*.12));
          hand.rotation.set(move(hand.rotation.x,-.28),move(hand.rotation.y,0),move(hand.rotation.z,-side*.12));
        }else if(gesture==='first-person'){
          // Relax the elbows and let the wrists follow a small alternating
          // walk swing while keeping the hands at the lower edge of view.
          const armSwing=reducedMotion?0:Math.sin(phase+side*Math.PI/2)*stride*.14;
          const idleSway=reducedMotion?0:Math.sin(t*1.3+side*.8)*.025;
          shoulder.rotation.set(move(shoulder.rotation.x,-1.05+armSwing+idleSway),shoulder.rotation.y,
            move(shoulder.rotation.z,-side*.06+side*armSwing*.3));
          elbow.rotation.set(move(elbow.rotation.x,-1.15-armSwing*.45),elbow.rotation.y,
            move(elbow.rotation.z,-side*.03));
          hand.rotation.set(move(hand.rotation.x,.4+armSwing*.3+idleSway),move(hand.rotation.y,side*.14),
            move(hand.rotation.z,side*.1));
        }
      }
      if(gesture==='steal'||gesture==='place')chest.rotation.x=move(chest.rotation.x,gesture==='steal'?.34:.22);
      if(gesture==='punch')chest.rotation.x=move(chest.rotation.x,-.08);
      if(gesture==='surrender')chest.rotation.x=move(chest.rotation.x,-.12);
    }
  }
  update(0,0,false);
  return {
    group, update, ride,
    winter(active:boolean){if(active){if(!winterGear.parent)head.add(winterGear);}else winterGear.removeFromParent();},
    dispose() {
      if (disposed) return;
      disposed = true;
      kit?.dispose();
      winterGear.removeFromParent();
      winterGear.traverse(object=>{if(object instanceof THREE.Mesh)object.geometry.dispose();});
      group.traverse(object => { if (object instanceof THREE.Mesh) object.geometry.dispose(); });
      material.dispose();
      winterHatMaterial.dispose();winterTrimMaterial.dispose();winterScarfMaterial.dispose();
      group.clear();
    },
  };
}

