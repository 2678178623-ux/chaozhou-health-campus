import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { bicycleRig as rig } from './vehicles';
import { Part, disposeTree, pi, sides, type Point } from './vehicle-parts';

const amber = '#f2a532', amberDark = '#c97b1c';
const teal = '#1f7f78', mint = '#58d5ba';
const ink = '#17333c', cream = '#fff2cd';
const chrome = '#d5e2e0', steel = '#697f88', rubber = '#1a232c';
const leather = '#5c3f36', leatherLight = '#8f6148', gold = '#ffb52f';
const rearAxle = -.54, frontAxle = .56;
const radius = rig.radius, steeringAxis = rig.steeringAxis;

function wheelParts() {
  const wheel = new Part();
  wheel.add(new T.TorusGeometry(radius - .045, .045, 10, 32).rotateY(pi / 2), rubber);
  wheel.add(new T.TorusGeometry(.262, .018, 8, 28).rotateY(pi / 2), chrome);
  for (const s of sides) {
    wheel.add(new T.TorusGeometry(.292, .007, 6, 28).rotateY(pi / 2).translate(s * .026, 0, 0), cream);
    wheel.add(new T.TorusGeometry(.235, .009, 6, 28).rotateY(pi / 2).translate(s * .02, 0, 0), amberDark);
  }
  for (let i = 0; i < 12; i++) {
    const spoke = new T.BoxGeometry(.01, .252, .01).translate(0, .137, 0);
    wheel.add(spoke.rotateX(i * pi / 6).translate(i % 2 ? .012 : -.012, 0, 0), chrome);
  }
  wheel.add(new T.CylinderGeometry(.052, .052, .15, 18).rotateZ(pi / 2), steel);
  for (const s of sides) wheel.add(new T.CylinderGeometry(.03, .034, .035, 14).rotateZ(pi / 2).translate(s * .088, 0, 0), chrome);
  return wheel;
}

function frame(body: Part) {
  const bb: Point = [0, rig.crankY, rig.crankZ];
  const seatTop: Point = [0, .86, -.235];
  const headBottom: Point = [0, .88, .39];
  const headTop: Point = [0, 1.075, .332];
  // Diamond frame: head tube, top tube, down tube, seat tube and rear triangle.
  body.rod(amberDark, .05, [0, .855, .402], [0, 1.1, .325]);
  body.rod(amber, .038, [0, 1.03, .34], [0, .845, -.22]);
  body.rod(amber, .043, [0, .91, .378], bb);
  body.rod(amber, .041, bb, [0, .885, -.245]);
  body.rod(chrome, .048, [0, 1.005, .35], [0, 1.035, .34]);
  for (const s of sides) {
    body.rod(amber, .024, [s * .055, .335, -.04], [s * .075, radius, rearAxle]);
    body.rod(amber, .02, [s * .028, .815, -.215], [s * .075, radius, rearAxle]);
    body.oval(chrome, [s * .075, radius, rearAxle], [.036, .045, .045]);
    body.oval(amber, [s * .028, .82, -.21], [.034, .05, .05]);
  }
  // Seat post and leather saddle. Top of the saddle sits at y .994.
  body.rod(chrome, .024, [0, .875, -.235], [0, .95, -.272]);
  body.shell(leather, [[.948, .086, -.425, -.185], [.964, .123, -.45, -.155],
    [.982, .112, -.436, -.17], [.992, .066, -.405, -.195]], .62);
  body.shell(leatherLight, [[.964, .125, -.447, -.157], [.972, .125, -.447, -.157]], .62);
  // Chain guard on the drive side, bottle boss and head badge.
  body.box(mint, [-.105, .34, -.29], [.035, .105, .46], .025, 0, 0, .02);
  body.oval(gold, [-.124, .34, -.17], [.018, .07, .07]);
  body.oval(cream, [0, 1.005, .382], [.03, .03, .012], .24);
  // Rear mudguard, rack and red reflector.
  const fender = new T.TorusGeometry(.375, .023, 8, 24, pi * .8);
  fender.rotateZ(pi * .1).rotateY(pi / 2).translate(0, radius, rearAxle);
  body.add(fender, teal);
  for (const s of sides) {
    body.pipe(chrome, .013, [[s * .07, .78, -.28], [s * .085, .79, -.5], [s * .085, .785, -.7]]);
    body.rod(steel, .011, [s * .075, radius, rearAxle], [s * .085, .785, -.63]);
    body.rod(steel, .011, [s * .03, .8, -.25], [s * .085, .79, -.36]);
  }
  for (const z of [-.38, -.54, -.69]) body.rod(chrome, .012, [-.085, .79, z], [.085, .79, z]);
  // Kickstand tucked under the chain stay.
  body.rod(ink, .016, [-.05, .3, -.13], [-.18, .29, -.42]);
  body.oval(ink, [-.18, .29, -.42], [.022, .02, .03]);
  // Front mudguard, headlamp and woven campus basket live on the steering assembly.
}

function steeringAssembly(fork: Part) {
  const axleLocal = frontAxle - steeringAxis;
  for (const s of sides) {
    fork.rod(steel, .029, [s * .06, .93, -.015], [s * .066, radius, axleLocal]);
    fork.rod(chrome, .02, [s * .063, .62, .078], [s * .066, radius, axleLocal]);
    fork.oval(chrome, [s * .066, radius, axleLocal], [.035, .045, .045]);
  }
  fork.rod(amberDark, .04, [-.072, .935, -.02], [.072, .935, -.02]);
  const fender = new T.TorusGeometry(.378, .024, 8, 26, pi * .82);
  fender.rotateZ(pi * .09).rotateY(pi / 2).translate(0, radius, axleLocal);
  fork.add(fender, teal);
  // Stem and swept-back handlebar with rubber grips at the shared rig anchor.
  fork.rod(chrome, .026, [0, .93, -.02], [0, 1.115, 0]);
  fork.oval(ink, [0, 1.126, 0], [.055, .036, .055]);
  fork.pipe(chrome, .022, [[-.36, 1.168, -.072], [-.3, 1.151, -.036], [-rig.gripX, rig.gripY, rig.gripLocalZ],
    [-.1, rig.gripY, rig.gripLocalZ], [0, rig.gripY, rig.gripLocalZ], [.1, rig.gripY, rig.gripLocalZ],
    [rig.gripX, rig.gripY, rig.gripLocalZ], [.3, 1.151, -.036], [.36, 1.168, -.072]]);
  for (const s of sides) {
    fork.add(new T.CylinderGeometry(.035, .035, .125, 12).rotateZ(pi / 2).translate(s * rig.gripX, rig.gripY, 0), rubber);
    fork.add(new T.CylinderGeometry(.039, .039, .014, 12).rotateZ(pi / 2).translate(s * (rig.gripX + .066), rig.gripY, 0), chrome);
    fork.pipe(chrome, .012, [[s * .18, 1.14, .01], [s * .24, 1.105, .08], [s * .3, 1.085, .11]]);
    fork.oval(ink, [s * .3, 1.085, .11], [.026, .022, .018]);
  }
  fork.oval(gold, [-.155, rig.gripY + .045, .0], [.045, .038, .045]);
  fork.oval(chrome, [-.155, rig.gripY + .04, .036], [.018, .018, .018]);
  // Front basket: cream liner with amber slats and a rolled chrome rim.
  fork.box(cream, [0, .885, .29], [.34, .19, .25], .02);
  fork.box(ink, [0, .798, .29], [.3, .014, .21]);
  for (const s of sides) {
    for (const y of [.835, .875, .915, .955]) fork.box(amber, [s * .176, y, .29], [.016, .022, .27], .006);
    for (const z of [.17, .24, .31, .38, .42]) fork.box(amber, [s * .17, .885, z], [.018, .23, .018], .005);
  }
  for (const y of [.835, .895, .955]) fork.box(amber, [0, y, .422], [.36, .022, .016], .006);
  for (const x of [-.13, -.065, 0, .065, .13]) fork.box(amber, [x, .885, .424], [.018, .23, .018], .005);
  fork.pipe(chrome, .015, [[-.178, .985, .16], [-.178, .985, .422], [.178, .985, .422], [.178, .985, .16]]);
  fork.oval(gold, [.155, .855, .44], [.026, .03, .012]);
}

function pedalPart() {
  const pedal = new Part();
  pedal.box(ink, [0, 0, 0], [.115, .028, .155], .012);
  pedal.box(rubber, [0, .016, 0], [.098, .008, .132], .005);
  for (const z of [-.06, .06]) pedal.box(gold, [0, 0, z], [.118, .02, .018], .006);
  pedal.add(new T.CylinderGeometry(.018, .018, .19, 10).rotateZ(pi / 2).translate(0, 0, 0), steel);
  return pedal;
}

/** Campus bicycle. Origin on the ground, facing local +Z, sharing rig anchors with the rider. */
export function createBicycle(reducedMotion: boolean) {
  const group = new T.Group(), steering = new T.Group();
  group.name = 'bicycle';
  steering.name = 'bicycle-steering';
  steering.position.z = steeringAxis;
  group.add(steering);
  const enamel = new T.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .16 });
  const tyre = new T.MeshStandardMaterial({ vertexColors: true, roughness: .76 });
  const body = new Part(), fork = new Part();
  frame(body);
  steeringAssembly(fork);
  body.mesh(group, 'bicycle-frame', enamel);
  fork.mesh(steering, 'bicycle-fork', enamel);

  const rear = wheelParts().mesh(group, 'bicycle-rear-wheel', tyre);
  rear.position.set(0, radius, rearAxle);
  const front = rear.clone();
  front.name = 'bicycle-front-wheel';
  front.position.z = frontAxle - steeringAxis;
  steering.add(front);

  // Crankset: both arms turn around the bottom bracket while pedals stay level.
  const crank = new T.Group();
  crank.name = 'bicycle-crank';
  crank.position.set(0, rig.crankY, rig.crankZ);
  const crankPart = new Part();
  crankPart.add(new T.CylinderGeometry(.046, .046, .21, 16).rotateZ(pi / 2), steel);
  crankPart.add(new T.TorusGeometry(.105, .015, 8, 26).rotateY(pi / 2).translate(-.066, 0, 0), chrome);
  for (let i = 0; i < 5; i++)
    crankPart.add(new T.BoxGeometry(.014, .1, .026).translate(0, .052, 0).rotateX(i * 2 * pi / 5).translate(-.066, 0, 0), gold);
  crankPart.box(steel, [-.078, rig.crankRadius / 2, 0], [.03, rig.crankRadius + .025, .042], .01);
  crankPart.box(steel, [.078, -rig.crankRadius / 2, 0], [.03, rig.crankRadius + .025, .042], .01);
  crankPart.box(chrome, [-.078, rig.crankRadius, 0], [.036, .04, .05], .012);
  crankPart.box(chrome, [.078, -rig.crankRadius, 0], [.036, .04, .05], .012);
  crankPart.mesh(crank, 'bicycle-crankset', enamel);
  const pedalRight = pedalPart().mesh(crank, 'bicycle-pedal-right', tyre);
  pedalRight.position.set(-rig.pedalX, rig.crankRadius, 0);
  const pedalLeft = pedalPart().mesh(crank, 'bicycle-pedal-left', tyre);
  pedalLeft.position.set(rig.pedalX, -rig.crankRadius, 0);
  group.add(crank);

  const head = new T.Mesh(new T.SphereGeometry(1, 16, 10), new T.MeshBasicMaterial({ toneMapped: false }));
  head.name = 'bicycle-headlamp';
  head.scale.set(.075, .075, .05);
  head.position.set(0, 1.0, .125);
  steering.add(head);
  const tail = new T.Mesh(new RoundedBoxGeometry(.15, .06, .028, 2, .012), new T.MeshBasicMaterial({ toneMapped: false }));
  tail.name = 'bicycle-brake-light';
  tail.position.set(0, .61, -.712);
  group.add(tail);

  let disposed = false, crankAngle = 0;
  function update(distanceDelta: number, steer: number, braking: boolean, night: number) {
    if (disposed) return;
    steering.rotation.y = -rig.steerTurn * T.MathUtils.clamp(steer, -1, 1);
    if (!reducedMotion && Number.isFinite(distanceDelta)) {
      const travel = distanceDelta / radius;
      rear.rotation.x = (rear.rotation.x + travel) % (2 * pi);
      front.rotation.x = rear.rotation.x;
      crankAngle = (crankAngle + travel / rig.crankRatio) % (2 * pi);
    }
    crank.rotation.x = crankAngle;
    pedalRight.rotation.x = -crankAngle;
    pedalLeft.rotation.x = -crankAngle;
    const dark = T.MathUtils.clamp(night, 0, 1);
    head.material.color.setRGB(.72 + dark * .28, .79 + dark * .18, .75 + dark * .13);
    tail.material.color.setRGB(braking ? 1 : .55 + dark * .2, braking ? .12 : .03, braking ? .03 : .04);
  }
  update(0, 0, false, 0);
  return {
    group, update,
    reset() {
      crankAngle = 0;
      rear.rotation.x = front.rotation.x = 0;
      crank.rotation.x = pedalLeft.rotation.x = pedalRight.rotation.x = 0;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      disposeTree(group);
    },
  };
}
