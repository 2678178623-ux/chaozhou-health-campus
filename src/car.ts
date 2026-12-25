import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { carRig as rig } from './vehicles';
import { Part, disposeTree, pi, sides, type Point } from './vehicle-parts';

const coral = '#e8614b', coralDark = '#c34535', cream = '#fff1d2', ivory = '#fff9e9';
const ink = '#21353e', rubber = '#1a232b', leather = '#5a3d35', leatherLight = '#8b5d49';
const chrome = '#d6e2e0', steel = '#6e8189', gold = '#ffb52f', lamp = '#fff3c4';

function wheelParts() {
  const wheel = new Part();
  const r = rig.wheelRadius, tube = .075;
  wheel.add(new T.TorusGeometry(r - tube, tube, 10, 30).rotateY(pi / 2), rubber);
  for (const s of sides) {
    wheel.add(new T.TorusGeometry(r - tube - .012, .012, 6, 30).rotateY(pi / 2).translate(s * .04, 0, 0), cream);
    wheel.add(new T.TorusGeometry(.21, .018, 8, 26).rotateY(pi / 2).translate(s * .06, 0, 0), chrome);
  }
  wheel.add(new T.CylinderGeometry(.205, .205, .14, 24).rotateZ(pi / 2), steel);
  for (let i = 0; i < 5; i++) {
    wheel.add(new T.BoxGeometry(.145, .085, .038).translate(0, .115, 0).rotateX(i * 2 * pi / 5), chrome);
  }
  wheel.add(new T.CylinderGeometry(.085, .085, .19, 18).rotateZ(pi / 2), ink);
  for (const s of sides) wheel.add(new T.CylinderGeometry(.045, .05, .025, 14).rotateZ(pi / 2).translate(s * .102, 0, 0), gold);
  return wheel;
}

function plateMap(text: string) {
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  let map: T.CanvasTexture | null = null;
  if (canvas) {
    canvas.width = 384; canvas.height = 136;
    const c = canvas.getContext('2d');
    if (c) {
      c.fillStyle = '#fff7e3'; c.fillRect(0, 0, 384, 136);
      c.strokeStyle = c.fillStyle = coralDark; c.lineWidth = 8; c.strokeRect(8, 8, 368, 120);
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = 'bold 76px "Microsoft YaHei", sans-serif';
      c.fillText(text, 192, 72, 330);
      map = new T.CanvasTexture(canvas);
      map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
    }
  }
  const mesh = new T.Mesh(new T.PlaneGeometry(.46, .16), new T.MeshBasicMaterial({
    map, color: map ? 'white' : cream, toneMapped: false,
  }));
  return { mesh, map };
}

function bodywork(body: Part) {
  const seatXs = [rig.seatX, rig.passengerX];
  // Low hull, open cockpit floor and the two solid body masses front and rear.
  body.box(coralDark, [0, .30, 0], [1.66, .16, 3.16], .07);
  body.box(ink, [0, .385, -.04], [1.66, .035, 1.0], .015);
  body.box(coral, [0, .63, 1.065], [1.62, .48, 1.10], .11);
  body.box(coral, [0, .635, -1.06], [1.62, .50, 1.10], .11);
  // Bonnet stripes and rounded nose.
  body.box(cream, [0, .875, 1.05], [.26, .025, .98], .012);
  for (const s of sides) body.box(cream, [s * .22, .873, 1.05], [.04, .022, .98], .01);
  body.box(coralDark, [0, .56, 1.60], [1.34, .25, .12], .055);
  body.box(cream, [0, .405, 1.615], [1.74, .16, .16], .07);
  body.box(chrome, [0, .385, 1.67], [1.5, .05, .07], .025);
  body.box(ink, [0, .685, 1.605], [.62, .15, .04], .025);
  for (const y of [.645, .685, .725]) body.box(chrome, [0, y, 1.63], [.54, .018, .018], .008);
  body.oval(gold, [0, .565, 1.63], [.072, .072, .025]);
  body.oval(cream, [0, .565, 1.652], [.043, .043, .012]);
  // Rear bumper, plate recess and twin exhaust-free EV diffuser.
  body.box(cream, [0, .425, -1.615], [1.74, .17, .16], .07);
  body.box(chrome, [0, .40, -1.67], [1.48, .05, .07], .025);
  body.box(ink, [0, .59, -1.615], [.56, .19, .05], .02);
  for (let i = -2; i <= 2; i++) body.box(steel, [i * .085, .59, -1.646], [.025, .13, .015], .006);
  // Door pods with cream belt trim, dark inner cards and chrome handles.
  for (const s of sides) {
    body.box(coral, [s * .925, .62, -.02], [.15, .50, 1.08], .055);
    body.box(cream, [s * .925, .857, -.02], [.17, .055, 1.1], .022);
    body.box(ink, [s * .853, .64, -.02], [.022, .40, .96], .012);
    body.box(leatherLight, [s * .868, .70, -.02], [.026, .20, .72], .018);
    body.oval(chrome, [s * .997, .765, -.12], [.03, .04, .095]);
    body.box(coralDark, [s * .928, .405, -.02], [.13, .055, 1.1], .018);
  }
  // Dashboard cowl, padded top and instrument binnacle.
  body.box(ink, [0, .885, .47], [1.66, .15, .15], .035);
  body.box(cream, [0, .962, .475], [1.66, .032, .135], .022);
  body.box(ink, [rig.seatX, .925, .405], [.34, .11, .09], .035);
  body.oval(cream, [rig.seatX, .93, .365], [.105, .045, .012], 0, -.25);
  body.oval(coral, [rig.seatX, .931, .358], [.046, .02, .008], 0, -.25);
  body.rod(ink, .026, [rig.seatX, .91, .43], [rig.seatX, 1.08, .24]);
  for (const x of [rig.seatX + rig.footX, rig.seatX - rig.footX]) {
    body.box(steel, [x, .408, .22], [.11, .026, .17], .012);
    body.box(rubber, [x, .425, .22], [.095, .012, .15], .008);
  }
  for (const x of seatXs) {
    body.box(ink, [x, .60, -.19], [.46, .42, .42], .04);
    body.box(leather, [x, .815, -.20], [.50, .11, .56], .045);
    for (const s of sides) body.box(leatherLight, [x + s * .225, .835, -.2], [.075, .09, .5], .03);
    body.box(leather, [x, 1.13, -.50], [.50, .58, .14], .05, -.10);
    body.box(leatherLight, [x, 1.13, -.438], [.34, .40, .055], .04, -.10);
    body.box(leather, [x, 1.47, -.555], [.30, .18, .12], .045, -.10);
    for (const s of sides) body.rod(steel, .018, [x + s * .08, 1.36, -.535], [x + s * .08, 1.42, -.55]);
  }
  // Padded roll hoop behind the seats.
  for (const s of sides) {
    body.rod(chrome, .045, [s * .79, .87, -.57], [s * .75, 1.6, -.61]);
    body.rod(chrome, .04, [s * .75, 1.6, -.61], [s * .82, .89, -1.02]);
    body.oval(ink, [s * .79, .88, -.58], [.075, .075, .075]);
  }
  body.rod(chrome, .045, [-.75, 1.6, -.61], [.75, 1.6, -.61]);
  body.rod(leather, .066, [-.37, 1.6, -.61], [.37, 1.6, -.61]);
  for (const s of sides) body.box(cream, [s * .4, 1.6, -.61], [.035, .11, .11], .02);
  // Rear cabin bulkhead padding.
  body.box(ink, [0, .70, -.555], [1.66, .36, .08], .025);
  body.box(leather, [0, .885, -.565], [1.66, .075, .11], .035);
  // Bulging hot-rod wheel arches over all four wheels.
  for (const s of sides) for (const z of [rig.axleFront, rig.axleRear]) {
    const arch = new T.TorusGeometry(.412, .056, 8, 24, pi);
    arch.rotateY(pi / 2).translate(s * .938, rig.wheelRadius, z);
    body.add(arch, coral);
    const lip = new T.TorusGeometry(.468, .014, 6, 24, pi);
    lip.rotateY(pi / 2).translate(s * .995, rig.wheelRadius, z);
    body.add(lip, cream);
  }
  // Chrome headlamp bezels and tail lamp housings.
  for (const s of sides) {
    body.oval(chrome, [s * .53, .70, 1.61], [.14, .14, .045]);
    body.oval(ink, [s * .53, .70, 1.625], [.122, .122, .032]);
    body.oval(cream, [s * .56, .74, -1.60], [.12, .078, .04]);
  }
  // Wing mirrors on slender stalks.
  for (const s of sides) {
    body.rod(chrome, .018, [s * .8, 1.02, .48], [s * .97, 1.115, .47]);
    body.oval(coral, [s * 1.0, 1.125, .47], [.105, .078, .035]);
    body.oval(chrome, [s * 1.0, 1.125, .49], [.082, .058, .02]);
  }
}

function steeringColumn(fork: Part) {
  fork.add(new T.TorusGeometry(rig.steeringRadius, rig.wheelTube, 10, 34), leather);
  fork.add(new T.TorusGeometry(rig.steeringRadius - .004, .007, 6, 34), cream);
  fork.box(ink, [0, 0, 0], [rig.steeringRadius * 1.86, .04, .026], .01);
  fork.box(ink, [0, -.085, 0], [.042, .17, .024], .01);
  fork.oval(chrome, [0, 0, .012], [.06, .06, .028]);
  fork.oval(gold, [0, 0, .036], [.034, .034, .012]);
  // Top-centre marker makes the steering angle readable at a glance.
  fork.oval(cream, [0, rig.steeringRadius, 0], [.032, .02, .012]);
}

/** Open-top campus roadster. Origin on the ground, facing local +Z. */
export function createCar(reducedMotion: boolean) {
  const group = new T.Group();
  group.name = 'campus-car';
  const enamel = new T.MeshStandardMaterial({ vertexColors: true, roughness: .38, metalness: .2 });
  const rubberMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .74 });
  const body = new Part();
  bodywork(body);
  body.mesh(group, 'car-body', enamel);

  // Wheels: rear pair fixed, front pair on steering pivots.
  const wheelGeometry = wheelParts();
  const wheels: T.Mesh[] = [];
  const rearLeft = wheelGeometry.mesh(group, 'car-rear-left-wheel', rubberMat);
  rearLeft.position.set(rig.trackX, rig.wheelRadius, rig.axleRear);
  wheels.push(rearLeft);
  const rearRight = wheelGeometry.mesh(group, 'car-rear-right-wheel', rubberMat);
  rearRight.position.set(-rig.trackX, rig.wheelRadius, rig.axleRear);
  wheels.push(rearRight);
  const frontPivots: T.Group[] = [];
  for (const [side, label] of [[1, 'left'], [-1, 'right']] as const) {
    const pivot = new T.Group();
    pivot.name = `car-front-${label}-pivot`;
    pivot.position.set(side * rig.trackX, rig.wheelRadius, rig.axleFront);
    const wheel = wheelGeometry.mesh(pivot, `car-front-${label}-wheel`, rubberMat);
    wheels.push(wheel);
    frontPivots.push(pivot);
    group.add(pivot);
  }

  // Tilted steering wheel with hand anchors and a spinner for steering input.
  const steering = new T.Group();
  steering.name = 'car-steering';
  steering.position.set(...rig.wheelCenter);
  steering.rotation.x = rig.wheelTilt;
  const spinner = new T.Group();
  spinner.name = 'car-steering-spinner';
  steering.add(spinner);
  const wheel = new Part();
  steeringColumn(wheel);
  wheel.mesh(spinner, 'car-steering-wheel', enamel);
  // Match the mascot rig: its 'left' limb lives on -X.
  for (const [side, label] of [[-1, 'left'], [1, 'right']] as const) {
    const grip = new T.Object3D();
    grip.name = `car-grip-${label}`;
    grip.position.set(side * rig.steeringRadius, 0, 0);
    spinner.add(grip);
  }
  group.add(steering);

  // Tinted windscreen in a cream frame.
  const glassMaterial = new T.MeshStandardMaterial({
    color: '#bfeaf4', transparent: true, opacity: .3, roughness: .08, metalness: .08,
    side: T.DoubleSide, depthWrite: false,
  });
  const glass = new T.Mesh(new T.PlaneGeometry(1.48, .735), glassMaterial);
  glass.name = 'car-windshield';
  glass.position.set(0, 1.285, .375);
  glass.rotation.x = -.339;
  glass.renderOrder = 2;
  group.add(glass);
  const frame = new Part();
  for (const s of sides) {
    frame.rod(cream, .034, [s * .78, .945, .495], [s * .74, 1.64, .25]);
    frame.rod(steel, .024, [s * .765, 1.02, .43], [s * .735, 1.55, .27]);
    frame.oval(ink, [s * .735, 1.55, .27], [.038, .038, .038]);
  }
  frame.rod(cream, .036, [-.74, 1.64, .25], [.74, 1.64, .25]);
  frame.rod(chrome, .03, [-.79, .94, .5], [.79, .94, .5]);
  frame.mesh(group, 'car-windshield-frame', enamel);

  // Lamps are separate so night and braking feedback stay cheap.
  const lampMaterial = new T.MeshBasicMaterial({ toneMapped: false });
  const headlamps: T.Mesh[] = [];
  for (const [side, label] of [[1, 'left'], [-1, 'right']] as const) {
    const head = new T.Mesh(new T.SphereGeometry(1, 18, 10), lampMaterial);
    head.name = `car-headlamp-${label}`;
    head.scale.set(.108, .108, .042);
    head.position.set(side * .53, .70, 1.635);
    group.add(head);
    headlamps.push(head);
  }
  const brakeMaterial = new T.MeshBasicMaterial({ toneMapped: false });
  for (const [side, label] of [[1, 'left'], [-1, 'right']] as const) {
    const tail = new T.Mesh(new RoundedBoxGeometry(.18, .095, .04, 2, .018), brakeMaterial);
    tail.name = `car-brake-light-${label}`;
    tail.position.set(side * .56, .74, -1.625);
    group.add(tail);
  }
  const rearPlate = plateMap('潮卫·A3');
  rearPlate.mesh.name = 'car-plate';
  rearPlate.mesh.position.set(0, .36, -1.705);
  rearPlate.mesh.rotation.y = pi;
  group.add(rearPlate.mesh);

  let disposed = false;
  function update(distanceDelta: number, steer: number, braking: boolean, night: number) {
    if (disposed) return;
    const turn = T.MathUtils.clamp(steer, -1, 1);
    // Positive steer turns right: wheels yaw toward -X, the wheel spins clockwise.
    frontPivots[0].rotation.y = frontPivots[1].rotation.y = -rig.wheelTurn * turn;
    spinner.rotation.z = rig.wheelTurn * turn;
    if (!reducedMotion && Number.isFinite(distanceDelta)) {
      const spin = distanceDelta / rig.wheelRadius;
      for (const mesh of wheels) mesh.rotation.x = (mesh.rotation.x + spin) % (2 * pi);
    }
    const dark = T.MathUtils.clamp(night, 0, 1);
    lampMaterial.color.setRGB(.72 + dark * .28, .79 + dark * .18, .75 + dark * .13);
    brakeMaterial.color.setRGB(braking ? 1 : .52 + dark * .2, braking ? .12 : .025, braking ? .035 : .03);
  }
  update(0, 0, false, 0);
  return {
    group, update,
    reset() {
      spinner.rotation.z = 0;
      for (const pivot of frontPivots) pivot.rotation.y = 0;
      for (const mesh of wheels) mesh.rotation.x = 0;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      disposeTree(group, () => rearPlate.map?.dispose());
    },
  };
}
