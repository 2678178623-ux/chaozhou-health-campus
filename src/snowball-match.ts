import * as THREE from 'three';
import { createMascot, castMascotIds, type MascotId } from './mascot';
import type { Point3 } from './types';

export const snowballCourt: Point3 = [-304.5, .2, -98];
const matchLength = 90;
const ballsPerHand = 5;
const scoreLimit = 12;

export type SnowballPhase = 'idle' | 'playing' | 'blue-win' | 'orange-win' | 'draw';
export type SnowballState = {
  phase: SnowballPhase;
  blue: number;
  orange: number;
  timeLeft: number;
  ammo: number;
  reloading: boolean;
  message: string;
  hitsTaken: number;
};

type Team = 'blue' | 'orange';
type Bot = {
  team: Team;
  student: ReturnType<typeof createMascot>;
  anchor: THREE.Vector3;
  phase: number;
  cooldown: number;
  invulnerable: number;
  hitTime: number;
  stunTime: number;
  knockback: THREE.Vector3;
  throwTime: number;
  marker: THREE.Mesh;
};
type Shot = { mesh: THREE.Mesh; velocity: THREE.Vector3; team: Team; life: number };
type Flake = { mesh: THREE.Mesh; velocity: THREE.Vector3; life: number; duration: number; material: THREE.MeshBasicMaterial; ring: boolean; flash?: boolean };

/** A short 2v2 snowball match on the west basketball court. */
export function createSnowballFight(reducedMotion: boolean, playerCharacter: MascotId = castMascotIds[0]) {
  const group = new THREE.Group();
  group.name = 'campus-snowball-fight';
  group.visible = false;

  const snowGeometry = new THREE.PlaneGeometry(38, 38, 24, 24);
  const vertices = snowGeometry.getAttribute('position');
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), y = vertices.getY(i);
    vertices.setZ(i, (Math.sin(x * 1.8) * Math.cos(y * 1.3) + Math.sin((x + y) * 2.7) * .42) * .018);
  }
  vertices.needsUpdate = true;
  snowGeometry.computeVertexNormals();
  const snowMaterial = new THREE.MeshStandardMaterial({ color: '#f0f6f7', roughness: .99 });
  const snow = new THREE.Mesh(snowGeometry, snowMaterial);
  snow.name = 'snowball-court-snow';
  snow.rotation.x = -Math.PI / 2;
  snow.position.set(snowballCourt[0], .285, snowballCourt[2]);
  snow.receiveShadow = true;
  group.add(snow);

  const markerGeometry = new THREE.TorusGeometry(.48, .045, 7, 24);
  const blueMarkerMaterial = new THREE.MeshBasicMaterial({ color: '#71d4ff', depthWrite: false });
  const orangeMarkerMaterial = new THREE.MeshBasicMaterial({ color: '#ff9d68', depthWrite: false });
  const ballGeometry = new THREE.IcosahedronGeometry(.17, 1);
  const ballMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#9eddf2', emissiveIntensity: .22, roughness: .86 });
  const flakeGeometry = new THREE.SphereGeometry(.075, 9, 7);
  const ringGeometry = new THREE.TorusGeometry(.3, .025, 6, 20);
  const flakeBase = new THREE.MeshBasicMaterial({ color: '#f5fbff', transparent: true, opacity: .95, depthWrite: false });
  const ringBase = new THREE.MeshBasicMaterial({ color: '#b9edff', transparent: true, opacity: .8, depthWrite: false });

  const opponents = castMascotIds.filter(id => id !== playerCharacter);
  const roles = [playerCharacter, opponents[0], opponents[1]];
  const bots: Bot[] = [
    { team: 'blue', student: createMascot(roles[0], 'student-snowball-blue'), anchor: new THREE.Vector3(-309, .2, -100), phase: 1.2, cooldown: 2.2, invulnerable: 0, hitTime: 0, stunTime: 0, knockback: new THREE.Vector3(), throwTime: 0, marker: new THREE.Mesh(markerGeometry, blueMarkerMaterial) },
    { team: 'orange', student: createMascot(roles[1], 'student-snowball-orange-1'), anchor: new THREE.Vector3(-300.5, .2, -88), phase: .3, cooldown: 4.2, invulnerable: 0, hitTime: 0, stunTime: 0, knockback: new THREE.Vector3(), throwTime: 0, marker: new THREE.Mesh(markerGeometry, orangeMarkerMaterial) },
    { team: 'orange', student: createMascot(roles[2], 'student-snowball-orange-2'), anchor: new THREE.Vector3(-308.5, .2, -89.5), phase: 2.8, cooldown: 5.6, invulnerable: 0, hitTime: 0, stunTime: 0, knockback: new THREE.Vector3(), throwTime: 0, marker: new THREE.Mesh(markerGeometry, orangeMarkerMaterial) },
  ];
  function addWinterGear(character: THREE.Group) {
    const head = character.getObjectByName('head');
    if (!head) return;
    const winterGear = new THREE.Group();
    winterGear.name = 'snowball-winter-gear';
    const cap = new THREE.Mesh(new THREE.SphereGeometry(.25, 14, 9, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#e9f3f5', roughness: .82 }));
    cap.name = 'snowball-winter-cap'; cap.position.set(0, .31, 0);
    const fit = head.userData.winterGear as { capScale?: number; capY?: number } | undefined;
    if (fit) {
      if (fit.capScale) cap.scale.setScalar(fit.capScale);
      if (fit.capY !== undefined) cap.position.y = fit.capY;
    }
    winterGear.add(cap); head.add(winterGear);
  }
  for (const [i, bot] of bots.entries()) {
    bot.student.group.position.copy(bot.anchor);
    addWinterGear(bot.student.group);
    bot.marker.position.set(bot.anchor.x, .32, bot.anchor.z);
    bot.marker.rotation.x = Math.PI / 2;
    bot.marker.raycast = () => {};
    group.add(bot.student.group, bot.marker);
  }

  const shots: Shot[] = [];
  const flakes: Flake[] = [];
  let phase: SnowballPhase = 'idle';
  let blue = 0, orange = 0, timeLeft = matchLength, ammo = ballsPerHand;
  let reloadRemaining = 0, message = '', hitsTaken = 0, playerInvulnerable = 0;
  const player = new THREE.Vector3();

  function state(): SnowballState {
    return { phase, blue, orange, timeLeft, ammo, reloading: reloadRemaining > 0, message, hitsTaken };
  }
  let selectedPlayerCharacter = roles[0];
  function setPlayerCharacter(next: MascotId) {
    if (next === selectedPlayerCharacter) return false;
    selectedPlayerCharacter = next;
    const bot = bots[0], previous = bot.student;
    const replacement = createMascot(next, 'student-snowball-blue');
    replacement.group.position.copy(previous.group.position);
    replacement.group.quaternion.copy(previous.group.quaternion);
    replacement.group.scale.copy(previous.group.scale);
    replacement.group.visible = previous.group.visible;
    (previous.group.parent ?? group).add(replacement.group);
    previous.group.removeFromParent();
    addWinterGear(replacement.group);
    bot.student = replacement;
    previous.dispose();
    return true;
  }
  function clearShots() {
    for (const shot of shots) shot.mesh.removeFromParent();
    shots.length = 0;
  }
  function clearFlakes() {
    for (const flake of flakes) { flake.mesh.removeFromParent(); flake.material.dispose(); }
    flakes.length = 0;
  }
  function impact(at: THREE.Vector3) {
    const ringMaterial = ringBase.clone();
    const ring = new THREE.Mesh(ringGeometry, ringMaterial);
    ring.name = 'snowball-impact-ring';
    ring.rotation.x = Math.PI / 2;
    ring.position.copy(at).setY(.34);
    ring.scale.setScalar(.34);
    group.add(ring);
    flakes.push({ mesh: ring, velocity: new THREE.Vector3(), life: .42, duration: .42, material: ringMaterial, ring: true });
    if (reducedMotion) return;

    const flashMaterial = flakeBase.clone();
    const flash = new THREE.Mesh(flakeGeometry, flashMaterial);
    flash.name = 'snowball-impact-flash';
    flash.position.copy(at);
    flash.scale.setScalar(2.5);
    group.add(flash);
    flakes.push({ mesh: flash, velocity: new THREE.Vector3(), life: .2, duration: .2, material: flashMaterial, ring: false, flash: true });

    for (let i = 0; i < 16; i++) {
      const angle = i * Math.PI * (3 - Math.sqrt(5));
      const material = flakeBase.clone();
      const mesh = new THREE.Mesh(flakeGeometry, material);
      mesh.name = 'snowball-impact-flake';
      mesh.position.copy(at);
      mesh.scale.setScalar(.78 + (i % 4) * .2);
      group.add(mesh);
      flakes.push({
        mesh,
        velocity: new THREE.Vector3(Math.cos(angle) * (1.7 + (i % 4) * .48), 1.55 + (i % 4) * .36, Math.sin(angle) * (1.7 + (i % 4) * .48)),
        life: .5 + (i % 3) * .04,
        duration: .54,
        material,
        ring: false,
      });
    }
  }
  function updateEffects(delta: number) {
    for (let i = flakes.length - 1; i >= 0; i--) {
      const flake = flakes[i];
      flake.life -= delta;
      const progress = THREE.MathUtils.clamp(1 - flake.life / flake.duration, 0, 1);
      if (flake.ring) flake.mesh.scale.setScalar(.34 + progress * 2.7);
      else if (flake.flash) flake.mesh.scale.setScalar(2.5 + progress * 4.2);
      else if (!reducedMotion) {
        flake.velocity.y -= 5.2 * delta;
        flake.mesh.position.addScaledVector(flake.velocity, delta);
        flake.mesh.rotation.x += delta * 4.5;
        flake.mesh.rotation.z += delta * 3.2;
      }
      flake.material.opacity = (flake.flash ? .98 : .95) * (1 - progress);
      if (flake.life <= 0) {
        flake.mesh.removeFromParent();
        flake.material.dispose();
        flakes.splice(i, 1);
      }
    }
  }
  function finish() {
    clearShots();
    phase = blue === orange ? 'draw' : blue > orange ? 'blue-win' : 'orange-win';
    message = phase === 'draw' ? '时间到，平局！' : phase === 'blue-win' ? '青队赢得雪仗！' : '橙队赢得雪仗！';
  }
  function start() {
    clearShots();
    clearFlakes();
    phase = 'playing';
    blue = orange = hitsTaken = 0;
    timeLeft = matchLength;
    ammo = ballsPerHand;
    reloadRemaining = playerInvulnerable = 0;
    message = '瞄准对手，按 X 投雪球 · 按 R 补雪球';
    bots.forEach((bot, i) => {
      bot.student.group.position.copy(bot.anchor);
      bot.student.group.rotation.set(0, i === 0 ? Math.PI : 0, 0);
      bot.student.group.scale.setScalar(1);
      bot.marker.position.set(bot.anchor.x, .32, bot.anchor.z);
      bot.cooldown = [2.2, 4.2, 5.6][i];
      bot.invulnerable = bot.hitTime = bot.stunTime = bot.throwTime = 0;
      bot.knockback.set(0, 0, 0);
    });
    group.visible = true;
    return state();
  }
  function cancel() {
    clearShots();
    clearFlakes();
    phase = 'idle';
    blue = orange = hitsTaken = 0;
    timeLeft = matchLength;
    ammo = ballsPerHand;
    reloadRemaining = playerInvulnerable = 0;
    message = '';
    group.visible = false;
    return state();
  }
  function toss(from: THREE.Vector3, to: THREE.Vector3, team: Team) {
    const mesh = new THREE.Mesh(ballGeometry, ballMaterial);
    mesh.name = 'snowball-projectile';
    mesh.position.copy(from);
    mesh.castShadow = false;
    mesh.frustumCulled = false;
    group.add(mesh);
    const dx = to.x - from.x, dz = to.z - from.z;
    const flight = Math.max(.18, Math.hypot(dx, dz) / 17.5);
    const rise = (to.y - from.y + 4.9 * flight * flight) / flight;
    shots.push({ mesh, velocity: new THREE.Vector3(dx / flight, THREE.MathUtils.clamp(rise, .7, 5.8), dz / flight), team, life: 2.5 });
  }
  function throwSnowball(heading: number, position: THREE.Vector3) {
    if (phase !== 'playing' || reloadRemaining > 0 || ammo <= 0) return false;
    const origin = position.clone().add(new THREE.Vector3(Math.sin(heading) * .22, 1.42, -Math.cos(heading) * .22));
    const direction = new THREE.Vector3(Math.sin(heading), 0, -Math.cos(heading)).normalize();
    let target: Bot | undefined, bestAngle = .48;
    for (const bot of bots) {
      if (bot.team !== 'orange' || bot.invulnerable > 0) continue;
      const aim = bot.student.group.position.clone().add(new THREE.Vector3(0, 1.05, 0)).sub(origin);
      aim.y = 0;
      const angle = direction.angleTo(aim);
      if (angle < bestAngle && aim.length() < 24) { target = bot; bestAngle = angle; }
    }
    const to = target
      ? target.student.group.position.clone().add(new THREE.Vector3(0, 1.05, 0))
      : origin.clone().addScaledVector(direction, 18);
    toss(origin, to, 'blue');
    ammo--;
    message = ammo ? '雪球出手！' : '雪球用完了，按 R 补充';
    return true;
  }
  function reload() {
    if (phase !== 'playing' || reloadRemaining > 0 || ammo === ballsPerHand) return false;
    reloadRemaining = 1.25;
    message = '正在捏雪球…';
    return true;
  }
  function update(dt: number, elapsed: number, playerPosition: THREE.Vector3 | null, _heading = 0) {
    if (!Number.isFinite(dt) || dt <= 0) return state();
    const delta = Math.min(dt, .2);
    updateEffects(delta);
    if (phase !== 'playing') return state();
    timeLeft = Math.max(0, timeLeft - delta);
    playerInvulnerable = Math.max(0, playerInvulnerable - delta);
    if (reloadRemaining > 0) {
      reloadRemaining = Math.max(0, reloadRemaining - delta);
      if (reloadRemaining === 0) { ammo = ballsPerHand; message = '雪球补好了！'; }
    }
    if (playerPosition) player.copy(playerPosition);

    for (const [i, bot] of bots.entries()) {
      bot.invulnerable = Math.max(0, bot.invulnerable - delta);
      bot.hitTime = Math.max(0, bot.hitTime - delta);
      bot.stunTime = Math.max(0, bot.stunTime - delta);
      const t = elapsed * (bot.team === 'blue' ? .75 : .62) + bot.phase;
      const target = bot.anchor.clone().add(new THREE.Vector3(Math.sin(t) * 2.3, 0, Math.cos(t * .83) * 1.65));
      const offset = target.sub(bot.student.group.position);
      const travel = reducedMotion || bot.stunTime > 0 ? 0 : Math.min(offset.length(), delta * (i === 0 ? 1.7 : 1.35));
      if (travel > 1e-5) {
        bot.student.group.position.addScaledVector(offset.normalize(), travel);
        bot.student.group.rotation.y = Math.atan2(offset.x, offset.z);
      }
      if (bot.hitTime > 0 && !reducedMotion) bot.student.group.position.addScaledVector(bot.knockback, delta);
      bot.knockback.multiplyScalar(Math.exp(-delta * 5.5));
      bot.throwTime = Math.max(0, bot.throwTime - delta);
      bot.student.animate(elapsed, travel > .015);
      const throwingArm = bot.student.group.getObjectByName('right-arm');
      if (throwingArm) throwingArm.rotation.x = bot.throwTime > .15 ? -1.18 : 0;
      const recoil = bot.hitTime > 0 ? Math.sin((1 - bot.hitTime / .55) * Math.PI) * .095 : 0;
      bot.student.group.scale.setScalar(1 + recoil);
      bot.student.group.rotation.z = bot.hitTime > 0 ? Math.sin((1 - bot.hitTime / .55) * Math.PI) * Math.sign(bot.knockback.x || 1) * .15 : 0;
      bot.marker.position.set(bot.student.group.position.x, .32, bot.student.group.position.z);
      bot.cooldown -= delta;
      if (bot.cooldown <= 0 && playerPosition && bot.stunTime === 0) {
        const teammate = bot.team === 'blue'
          ? bots.filter(b => b.team === 'orange').sort((a, b) => a.student.group.position.distanceToSquared(bot.student.group.position) - b.student.group.position.distanceToSquared(bot.student.group.position))[0]
          : undefined;
        const to = teammate
          ? teammate.student.group.position.clone().add(new THREE.Vector3(0, 1.1, 0))
          : player.clone().add(new THREE.Vector3(0, 1.12, 0));
        toss(bot.student.group.position.clone().add(new THREE.Vector3(0, 1.18, 0)), to, bot.team);
        bot.throwTime = .48;
        bot.cooldown = bot.team === 'blue' ? 4 : i === 1 ? 5.4 : 6.2;
      }
    }

    for (let i = shots.length - 1; i >= 0; i--) {
      const shot = shots[i];
      shot.life -= delta;
      shot.velocity.y -= 9.8 * delta;
      shot.mesh.position.addScaledVector(shot.velocity, delta);
      if (!reducedMotion) shot.mesh.rotation.x += delta * 7;
      let scored = false;
      if (shot.team === 'blue') {
        for (const bot of bots) {
          if (bot.team !== 'orange' || bot.invulnerable > 0) continue;
          const at = bot.student.group.position.clone().add(new THREE.Vector3(0, 1.05, 0));
          if (shot.mesh.position.distanceTo(at) < .9) {
            blue++;
            bot.invulnerable = .75;
            bot.hitTime = .55;
            bot.stunTime = .32;
            bot.throwTime = 0;
            bot.cooldown = Math.max(bot.cooldown, .8);
            bot.knockback.subVectors(at, shot.mesh.position).setY(0).normalize().multiplyScalar(2.35);
            impact(shot.mesh.position.clone());
            message = '漂亮！命中对手，青队得分';
            scored = true;
            break;
          }
        }
      } else if (playerPosition && playerInvulnerable === 0 && shot.mesh.position.distanceTo(player.clone().add(new THREE.Vector3(0, 1.05, 0))) < .9) {
        orange++;
        hitsTaken++;
        playerInvulnerable = 1.65;
        impact(shot.mesh.position.clone());
        message = '被雪球击中，橙队得分';
        scored = true;
      }
      if (scored || shot.life <= 0 || shot.mesh.position.y < .2) {
        shot.mesh.removeFromParent();
        shots.splice(i, 1);
      }
    }
    if (blue >= scoreLimit || orange >= scoreLimit || timeLeft <= 0) finish();
    return state();
  }

  return {
    group,
    setPlayerCharacter,
    start,
    cancel,
    update,
    throwSnowball,
    reload,
    get state() { return state(); },
    get inMatch() { return phase !== 'idle'; },
    dispose() {
      cancel();
      bots.forEach(bot => bot.student.dispose());
      for (const geometry of [snowGeometry, markerGeometry, ballGeometry, flakeGeometry, ringGeometry]) geometry.dispose();
      for (const material of [snowMaterial, blueMarkerMaterial, orangeMarkerMaterial, ballMaterial, flakeBase, ringBase]) material.dispose();
      group.clear();
    },
  };
}
