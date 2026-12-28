import * as T from 'three';
import type { CameraPose, Point3 } from './types';
import { createMascot, castMascotIds, type MascotId, type PlayerCharacterId } from './mascot';
import { createStudentRig } from './student-rig';
import { createScooter } from './scooter';
import { createBicycle } from './bicycle';
import { createCar } from './car';
import { createMascotRider } from './mascot-riding';
import { bicycleRig, carRig, defaultVehicle, scooterRig, vehicleSpecs, type VehicleKind } from './vehicles';
import type { Ride } from './free-view';
import { createWelcome, welcomeSpots } from './welcome';
import { createVendingMachine, vendingPosition } from './vending';
import { createPenalty } from './penalty';
import { createBasketball } from './basketball';
import { createSnowballFight } from './snowball-match';
import { createCampusDemolition, type DemolitionTarget, type DemolitionWeapon, type ShotCallback } from './campus-demolition';
import { createDormGatlingFight } from './dorm-gatling';
import { createSprintRace } from './sprint-race';
import { createWalkMap } from './walk-map';
import type { WalkingRoute } from './pedestrians';
import type { WalkStatus, Activity } from './walk-places';
import { createCampusCats } from './campus-cats';
import { createCampusAccess } from './campus-access';
import { createGateSecurity } from './gate-security';
import { createLunchTheftChallenge, lunchRackPosition } from './lunch-theft';
import { createThiefFlightScene } from './thief-flight-scene';
import { DORM_CHARACTER_DEFS, DORM_WORLD, FLIGHT, STATE_LABELS } from './thief-flight';
import { addFacadeSign } from './facade-sign';
import { createCampusFriends } from './campus-friends';
import { EMPTY_CROWD_VIEW, type CampusCrowd } from './campus-crowd';
import type { CombatEvent } from './combat-types';
import { createShuttleFleet, type Shuttle } from './shuttle';
import { createShuttleStations } from './shuttle-stations';
import { playShuttleArrivalBell, playShuttleHorn, resetShuttleSoundCooldown } from './shuttle-sound';
import { applyShuttleStepPose } from './shuttle-pose';
import { ShuttlePassengerCamera } from './shuttle-camera';
import { createChristmasGiftShow } from './christmas-gifts';
import { createChristmasTreeChime } from './christmas-sound';
import { createLifeStreet } from './life-street';
import { onHallPlinth } from './canteen-halls';
import { removeTrafficAgent, upsertTrafficAgent } from './traffic-awareness';
import { insideLibraryInterior, LIBRARY_FLOOR_Y } from './library-interior';
import { teachingFloorHeightAt } from './teaching-info';
import { gymApronHeight, gymInteriorHeight, gymNear } from './gym-interior';

const up = new T.Vector3(0,1,0);
export function entranceObstacles(){
  const boxes:T.Box3[]=[];
  function rect(x:number,z:number,w:number,d:number){
    boxes.push(new T.Box3(new T.Vector3(x-w/2,-1,z-d/2),new T.Vector3(x+w/2,14,z+d/2)));
  }
  rect(348,-135.5,4.8,8.2); rect(-264,330,8.2,4.8);
  rect(-292,323.5,31,9); rect(-319,320,27,1.2); rect(-260,320.7,9,8);
  for(const z of [-23.4,-14,14,23.4])rect(341,z-125,3.45,3.45);
  for(const side of [-1,1])rect(341.4,-125+side*32.2,10,12.7);
  rect(214,-125,7.7,12.4);
  return boxes;
}

export function pavingHeight(x:number,z:number){
  // 图书馆一层室内（中庭、自习区、休闲阅览区、入口通道）：与桥头广场齐平。
  if(insideLibraryInterior(x,z))return LIBRARY_FLOOR_Y;
  // 体育馆一层室内：地胶场地面 0.30m，四周看台按排数连续抬升。
  const gym=gymInteriorHeight(x,z);
  if(gym!==null)return gym;
  // 体育馆台基与正门三级台阶（台基顶 0.3，台阶 0.45 / 0.575 / 0.7）。
  const apron=gymApronHeight(x,z);
  if(apron!==null)return apron;
  // 教学楼一层教室场景（P1 小教室 / P3 中阶梯教室 / P4 大阶梯教室 / 大厅与入口台阶）。
  const teaching=teachingFloorHeightAt(x,z);
  if(teaching!==null)return teaching;
  if(Math.abs(z+125)<14 && x>132 && x<304){
    if(x>=165 && x<199)return 1.085;
    if(x<230 || Math.abs(z+125)>6.8)return .58;
    return .79;
  }
  if(x>145 && x<197 && [-225,-13,194].some(v=>Math.abs(v-z)<4.5))return 1.08;
  if(Math.abs(x+325)<36 && Math.abs(z-50)<65)return .21;
  if(x>=-326&&x<-250&&z>193&&z<377)return z<339?.21:.16;
  if(Math.abs(z+125)<16 && x>=304 && x<363)return .19;
  if(Math.abs(x-10)<4.2 && z>=-183 && z<=-170)return .18;
  if(x>-43&&x<63 && z>-170 && z<-98)return .17;
  // 第一 / 第二食堂的 24cm 台基与室内地面（潮卫校园生活街的摊位落位）
  if(onHallPlinth('canteen-1',x,z)||onHallPlinth('canteen-2',x,z))return .24;
  return .09;
}

export function nearbyActivity(x:number,z:number):Activity{
  if(Math.hypot(x-vendingPosition[0],z-vendingPosition[2])<=6.8 && z>vendingPosition[2])return 'vending';
  const east=welcomeSpots['main-gate'],west=welcomeSpots.gate;
  if((x>east[0] && Math.hypot(x-east[0],z-east[2])<12)||
     (z>west[2] && Math.hypot(x-west[0],z-west[2])<12))return 'welcome';
  const g=gymNear(x,z);
  if(g)return g==='enter'?'gym-enter':'gym-exit';
  return null;
}

function contactShadow(){
  const alpha = new Uint8Array(64*64*4);
  for(let y=0;y<64;y++)for(let x=0;x<64;x++){
    const r=Math.hypot((x-31.5)/32,(y-31.5)/32);
    alpha[(y*64+x)*4+3]=Math.round(160*Math.max(0,1-r*r)**2);
  }
  const texture=new T.DataTexture(alpha,64,64);
  texture.magFilter=T.LinearFilter; texture.needsUpdate=true;
  const shade=new T.Mesh(new T.PlaneGeometry(1.8,1.3),new T.MeshBasicMaterial({
    map:texture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2
  }));
  shade.rotation.x=-Math.PI/2;
  shade.raycast=()=>{};
  return shade;
}

function createMascotStudent(id: PlayerCharacterId, reduced: boolean, name: string) {
  // 最初的校服学生走独立的骨骼/动画适配；其余身份使用吉祥物模型。
  if (id === 'student') return createStudentRig(reduced, name);
  const mascot = createMascot(id, name + '-model');
  const group = new T.Group();
  group.name = name;
  mascot.group.scale.setScalar(1.16);
  mascot.group.position.y = .18;
  group.add(mascot.group);
  group.userData.importedMascot = mascot.group.userData.importedMascot;
  const arms = ['left-arm', 'right-arm'].map(part => mascot.group.getObjectByName(part) as T.Group);
  const legs = ['left-thigh', 'right-thigh'].map(part => mascot.group.getObjectByName(part) as T.Group);
  // Imported GLB arms rest in a relaxed A-pose; their bones carry the tilt so
  // every gesture below (written as an offset from a hanging arm) still lands.
  const armRest = arms.map(arm => (arm.userData.restZ as number | undefined) ?? 0);
  // The imported characters are one skinned mesh, so "close camera" hides the
  // whole body instead of only the procedural head/torso pieces.
  const bodyMesh = mascot.group.userData.bodyMesh as T.Object3D | undefined;
  const jacket = mascot.group.getObjectByName('jacket')!;
  const head = mascot.group.getObjectByName('head')!;
  const helmet = new T.Group();
  helmet.name = 'ride-helmet';
  const helmetMaterial = new T.MeshStandardMaterial({ color: '#1d8d82', roughness: .34, metalness: .18 });
  const helmetTrim = new T.MeshStandardMaterial({ color: '#fff7df', roughness: .46 });
  const helmetDark = new T.MeshStandardMaterial({ color: '#173f46', roughness: .52 });
  // Oversized open-face helmet shaped for the mascots' large round heads. The
  // crown clears the ears and the short peak sits above the eyes.
  const crownGeometry = new T.SphereGeometry(.46, 22, 12, 0, Math.PI * 2, 0, Math.PI * .46).scale(1.05, .98, .95)
    .translate(0, .065, -.035);
  const helmetShell = new T.Mesh(crownGeometry, helmetMaterial);
  helmetShell.name = 'ride-helmet-shell';
  helmetShell.castShadow = true;
  helmet.add(helmetShell);
  const helmetRim = new T.Mesh(new T.TorusGeometry(.458, .032, 8, 28), helmetTrim);
  helmetRim.rotation.x = Math.PI / 2;
  helmetRim.scale.set(1.05, .95, 1);
  helmetRim.position.set(0, .135, -.035);
  helmet.add(helmetRim);
  const helmetStripe = new T.Mesh(new T.TorusGeometry(.462, .015, 6, 26, Math.PI).rotateY(Math.PI / 2).scale(1, .98, .95), helmetTrim);
  helmetStripe.position.set(0, .065, -.035);
  helmet.add(helmetStripe);
  const helmetPeak = new T.Mesh(new T.SphereGeometry(.5, 18, 8), helmetDark);
  helmetPeak.scale.set(.52, .12, .34);
  helmetPeak.position.set(0, .155, .335);
  helmetPeak.rotation.x = .2;
  helmetPeak.castShadow = true;
  helmet.add(helmetPeak);
  for (const side of [-1, 1]) {
    const pad = new T.Mesh(new T.SphereGeometry(1, 12, 8), helmetDark);
    pad.scale.set(.035, .105, .085);
    pad.position.set(side * .452, .02, -.01);
    helmet.add(pad);
    const stud = new T.Mesh(new T.SphereGeometry(1, 10, 6), helmetTrim);
    stud.scale.set(.02, .02, .008);
    stud.position.set(side * .483, .07, .04);
    helmet.add(stud);
  }
  const rider = createMascotRider(mascot.group, helmet, reduced);
  const winterGear = new T.Group();
  winterGear.name = 'snowball-winter-gear';
  const winterMaterial = new T.MeshStandardMaterial({ color: '#e7f3fa', roughness: .8 });
  const trimMaterial = new T.MeshStandardMaterial({ color: '#6fa9c2', roughness: .76 });
  const cap = new T.Mesh(new T.SphereGeometry(.27, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), winterMaterial);
  cap.name = 'snowball-winter-cap';
  cap.position.set(0, .32, 0);
  winterGear.add(cap);
  const scarf = new T.Mesh(new T.TorusGeometry(.21, .065, 8, 18), trimMaterial);
  scarf.name = 'snowball-winter-scarf';
  scarf.position.set(0, -.36, .01);
  scarf.rotation.x = Math.PI / 2;
  winterGear.add(scarf);
  winterGear.visible = false;
  // Borrowed winter pieces (and the ride helmet in mascot-riding.ts) are sized
  // for the procedural heads; imported GLB heads bring their own fit numbers.
  const winterFit = head.userData.winterGear as { capScale?: number; capY?: number; scarfScale?: number; scarfY?: number } | undefined;
  if (winterFit) {
    if (winterFit.capScale) { cap.scale.setScalar(winterFit.capScale); if (winterFit.capY !== undefined) cap.position.y = winterFit.capY; }
    if (winterFit.scarfScale) { scarf.scale.setScalar(winterFit.scarfScale); if (winterFit.scarfY !== undefined) scarf.position.y = winterFit.scarfY; }
  }
  head.add(winterGear);
  let lureLift = 0;
  function update(elapsed: number, movement: number, waving: boolean | number, _jump = 0, _kick = 0,
    gesture: string = 'none', gestureProgress = 1, snowballThrow = 0, shoot = 0) {
    rider.dismount();
    if (reduced) { elapsed = 0; shoot = 0; }
    const moving = !reduced && movement > .12;
    mascot.animate(elapsed, moving);
    const wave = T.MathUtils.clamp(Number(waving), 0, 1);
    const progress = reduced ? 1 : T.MathUtils.clamp(gestureProgress, 0, 1);
    lureLift += ((gesture === 'lure' ? 1 : 0) - lureLift) * (reduced ? 1 : .3);
    const reach = (amount: number) => {
      arms.forEach((arm, index) => {
        const side = index === 0 ? -1 : 1;
        arm.rotation.x = T.MathUtils.lerp(arm.rotation.x, -1.12 * amount, progress);
        arm.rotation.z = T.MathUtils.lerp(arm.rotation.z, armRest[index] + side * .24 * amount, progress);
      });
    };
    arms[1].rotation.z = T.MathUtils.lerp(arms[1].rotation.z, armRest[1] - .92 * wave, reduced ? 1 : .38);
    if (gesture === 'first-person') {
      arms.forEach((arm, index) => { arm.position.y = 1.86; arm.rotation.x = -1.65; arm.rotation.z = armRest[index] + (index ? -.08 : .08); });
    } else {
      arms.forEach((arm, index) => { arm.position.y = (arm.userData.restY as number | undefined) ?? .98; if (index === 0) arm.rotation.x = 0; });
    }
    if (gesture === 'place' || gesture === 'steal' || gesture === 'reach' || gesture === 'grab') reach(gesture === 'reach' ? .72 : .95);
    else if (gesture === 'carry') {
      arms[1].rotation.x = -.56; arms[1].rotation.z = armRest[1] + .48;
      arms[0].rotation.x = -.93; arms[0].rotation.z = armRest[0] - .7;
    } else if (gesture === 'surrender') arms.forEach((arm, index) => { arm.rotation.z = armRest[index] + (index ? -2.5 : 2.5); arm.rotation.x = -.6; });
    else if (snowballThrow > 0) {
      arms[1].rotation.x = T.MathUtils.lerp(-.5, -1.45, T.MathUtils.smoothstep(snowballThrow, .1, .48));
      arms[1].rotation.z = armRest[1] - .55;
    } else if (gesture === 'lure') {
      // 举着猫条在身前轻轻晃，招呼猫咪过来舔
      arms[1].rotation.x = -1.24 + Math.sin(elapsed * 8.5) * .05;
      arms[1].rotation.z = armRest[1] + .22;
      arms[0].rotation.x = -.36;
    } else if (lureLift > .002 && gesture === 'none') {
      arms[1].rotation.x = T.MathUtils.lerp(0, -1.24, lureLift);
    }
    if (shoot > 0) {
      // 投篮：双手举球过顶 → 压腕出手 → 跟随保持 → 收回，配合球的飞行。
      const p = T.MathUtils.clamp(shoot, 0, 1);
      let right: number, left: number, rightZ: number, leftZ: number;
      if (p < .3) {
        const k = T.MathUtils.smoothstep(p, 0, .3);
        right = T.MathUtils.lerp(0, -2.05, k); left = T.MathUtils.lerp(0, -1.9, k);
        rightZ = T.MathUtils.lerp(0, .18, k); leftZ = T.MathUtils.lerp(0, -.18, k);
      } else if (p < .46) {
        const k = T.MathUtils.smoothstep(p, .3, .46);
        right = T.MathUtils.lerp(-2.05, -2.85, k); left = T.MathUtils.lerp(-1.9, -2.6, k);
        rightZ = T.MathUtils.lerp(.18, .22, k); leftZ = T.MathUtils.lerp(-.18, -.22, k);
      } else if (p < .78) {
        const k = T.MathUtils.smoothstep(p, .46, .62);
        right = T.MathUtils.lerp(-2.85, -2.78, k); left = T.MathUtils.lerp(-2.6, -2.0, k);
        rightZ = .22; leftZ = T.MathUtils.lerp(-.22, -.18, k);
      } else {
        const k = T.MathUtils.smoothstep(p, .78, 1);
        right = T.MathUtils.lerp(-2.78, 0, k); left = T.MathUtils.lerp(-2.0, 0, k);
        rightZ = T.MathUtils.lerp(.22, 0, k); leftZ = T.MathUtils.lerp(-.18, 0, k);
      }
      arms[1].rotation.x = right; arms[1].rotation.z = armRest[1] + rightZ;
      arms[0].rotation.x = left; arms[0].rotation.z = armRest[0] + leftZ;
    }
  }
  return {
    group, update,
    holdWeapon() {
      arms[0].rotation.set(-1.1, 0, armRest[0] + .54);
      arms[1].rotation.set(-1.1, 0, armRest[1] + .12);
    },
    /** One skinned GLB mesh cannot hide single limbs: when the camera sits inside
     *  the character (first person / wall-clamped chase cam) the whole body hides. */
    setBodyHidden(hidden: boolean) { if (bodyMesh) bodyMesh.visible = !hidden; },
    ride(elapsed: number, steer: number, speed: number, braking: boolean, vehicle: VehicleKind = 'scooter') {
      rider.pose(elapsed, vehicle, steer, speed, braking);
    },
    dismount() { rider.dismount(); helmet.removeFromParent(); },
    winter(active: boolean) { winterGear.visible = active; },
    dispose() { rider.dismount(); mascot.dispose(); group.clear(); },
  };
}

export function createWalkScene(routes:WalkingRoute[], blockers:T.Box3[], ground:(x:number,z:number)=>number,
  reduced:boolean, report?:(status:WalkStatus)=>void, playerCharacter: PlayerCharacterId = 'student', demolitionTargets:DemolitionTarget[]=[],
  resync?:(x:number,z:number,yaw:number)=>void, onShot?:ShotCallback,
  probeCrowd?:(origin:T.Vector3,direction:T.Vector3,weapon:DemolitionWeapon,maxDistance:number)=>number|null,
  crowd?:CampusCrowd){
  const group=new T.Group();
  group.name='campus-student-life';
  let student=createMascotStudent(playerCharacter,reduced,'student-player');
  let head=student.group.getObjectByName('head')!;
  let hand=student.group.getObjectByName('right-hand')!;
  let leftArm=student.group.getObjectByName('left-arm');
  const weaponAnchor=new T.Group();
  weaponAnchor.name='right-hand-weapon-anchor';
  weaponAnchor.position.copy(hand.position);
  hand.parent!.add(weaponAnchor);
  /* 猫条：举在右手里的奶油色小软管，使用猫条时出现 */
  const treatTube=new T.Group();
  treatTube.name='cat-treat';
  {
    const film=new T.MeshStandardMaterial({color:'#fff3dc',roughness:.5});
    const label=new T.MeshStandardMaterial({color:'#e8843c',roughness:.55});
    const cap=new T.MeshStandardMaterial({color:'#c6462c',roughness:.45});
    const body=new T.Mesh(new T.CylinderGeometry(.03,.027,.17,14),film);
    body.position.y=-.135;treatTube.add(body);
    const band=new T.Mesh(new T.CylinderGeometry(.0312,.0295,.07,14),label);
    band.position.y=-.125;treatTube.add(band);
    const stripe=new T.Mesh(new T.CylinderGeometry(.0316,.031,.012,14),film);
    stripe.position.y=-.125;treatTube.add(stripe);
    const neck=new T.Mesh(new T.TorusGeometry(.017,.008,8,16),cap);
    neck.position.y=-.223;neck.rotation.x=Math.PI/2;treatTube.add(neck);
    const spout=new T.Mesh(new T.CylinderGeometry(.012,.018,.04,12),cap);
    spout.position.y=-.246;treatTube.add(spout);
    const tip=new T.Mesh(new T.SphereGeometry(.012,10,8),film);
    tip.position.y=-.268;tip.scale.y=1.3;treatTube.add(tip);
    treatTube.traverse(node=>{if(node instanceof T.Mesh)node.castShadow=true;});
  }
  treatTube.visible=false;
  weaponAnchor.add(treatTube);
  let jacket=student.group.getObjectByName('jacket')!;
  let legs=['left-thigh','right-thigh'].map(name=>student.group.getObjectByName(name)!);
  const setJacketLayers=(enabled:boolean)=>{
    if(playerCharacter==='student'){
      // 学生的手臂、头部是躯干网格的子节点，而渲染层不随父节点继承；
      // 只切换躯干网格自身，避免把第一人称需要保留的双手一起从相机剔除。
      jacket.layers[enabled?'enable':'disable'](0);
      return;
    }
    jacket.traverse(object=>enabled?object.layers.enable(0):object.layers.disable(0));
  };
  type VehicleModel = {
    group: T.Group;
    update(distance: number, steer: number, braking: boolean, night: number): void;
    /** 可选：第一人称骑行时隐藏挡在镜头前的车头部件（电动车整流罩 / 后视镜 / 大灯壳）。 */
    setView?(firstPerson: boolean): void;
    reset?(): void;
    dispose(): void;
  };
  const vehicles: Partial<Record<VehicleKind, VehicleModel>> = {};
  function vehicleFor(kind: VehicleKind) {
    let model = vehicles[kind];
    if (!model) {
      model = kind === 'bicycle' ? createBicycle(reduced) : kind === 'car' ? createCar(reduced) : createScooter(reduced);
      model.group.visible = false;
      group.add(model.group);
      vehicles[kind] = model;
    }
    return model;
  }
  function showVehicle(kind: VehicleKind | null, resetMotion = false) {
    for (const [name, model] of Object.entries(vehicles)) {
      if (model) model.group.visible = name === kind;
    }
    if (!kind) return;
    const active = vehicleFor(kind);
    active.group.visible = true;
    if (resetMotion) active.reset?.();
  }
  // 三辆载具在搭建阶段一次建好（隐藏，随 life.group 一起预热着色器），切换载具时只切换显隐：
  // 原先第一次切到自行车 / 小汽车才现建整套几何、材质并首次编译着色器，第一次切换必然卡一下。
  (['scooter', 'bicycle', 'car'] as VehicleKind[]).forEach(kind => vehicleFor(kind));
  let riding=false, reveal=0, bank=0, rideKind:VehicleKind|null=null, selectedKind:VehicleKind=defaultVehicle;
  let rideCamHeight=vehicleSpecs.scooter.cameraHeight, rideCamDistance=vehicleSpecs.scooter.cameraDistance;
  const shadow=contactShadow();
  // 雪球小游戏内部按吉祥物骨架建角；校服学生进入时映射到形象池中的一个伙伴，避免出现已下线角色。
  const snowballCharacter: MascotId = playerCharacter === 'student' ? castMascotIds[0] : playerCharacter;
  const welcome=createWelcome(reduced), shop=createVendingMachine(reduced), soccer=createPenalty(reduced), basketball=createBasketball(reduced), snowball=createSnowballFight(reduced,snowballCharacter), sprint=createSprintRace(reduced);
  const shotRay = new T.Raycaster();
  const toThief = new T.Vector3();
  let friends: ReturnType<typeof createCampusFriends>;
  // 自由持械开火时把弹道交给合并玩法判定：命中空中的偷外卖者会削减其飞行稳定度并迫降。
  const demolition=createCampusDemolition(demolitionTargets,reduced,ground,weaponAnchor,(origin,direction,weapon,maxDistance)=>{
    // 好友、路上人群与空中的偷外卖者共用一条弹道：先探测人群，再让好友只在更近处命中，
    // 最后把剩余射程交给世界回调去命中人群并处理空中的偷外卖者。
    const crowdProbe=crowd&&probeCrowd?probeCrowd(origin,direction,weapon,maxDistance):null;
    let nearestActorDistance=crowdProbe??undefined;
    const actorLimit=Math.min(maxDistance,nearestActorDistance??maxDistance);
    const friendHit=friends.hitByWeapon(origin,direction,weapon,actorLimit);
    if(friendHit&&typeof friendHit.distance==='number')nearestActorDistance=Math.min(nearestActorDistance??Infinity,friendHit.distance);
    const shotLimit=Math.min(maxDistance,friendHit&&typeof friendHit.distance==='number'?friendHit.distance:maxDistance);
    const roadHit=onShot?.(origin,direction,weapon,shotLimit);
    if(typeof roadHit==='number'&&Number.isFinite(roadHit))nearestActorDistance=Math.min(nearestActorDistance??Infinity,roadHit);
    const s=lunchTheft.state;
    if(s.flightEnabled&&s.phase==='chasing'&&!s.thiefDowned&&s.thiefAltitude>.35&&thief.group.visible){
      thief.group.updateWorldMatrix(true,true);
      shotRay.set(origin,direction);shotRay.near=0;shotRay.far=Math.min(120,maxDistance,nearestActorDistance??maxDistance);
      const direct=shotRay.intersectObject(thief.group,true)[0];
      // 武器挂在手部、相机在眼高，第三人称下弹道会略低于准星；给飞行目标一圈擦边辅助。
      toThief.set(thief.group.position.x,thief.group.position.y+1,thief.group.position.z).sub(origin);
      const along=toThief.dot(direction);
      const near=along>0&&along<shotRay.far&&toThief.clone().addScaledVector(direction,-along).length()<=2.6;
      if(direct||near){
        lunchTheft.hitByWeapon(weapon==='gatling'?.34:1);
        const thiefDistance=direct?.distance??along;
        nearestActorDistance=Math.min(nearestActorDistance??Infinity,thiefDistance);
      }
    }
    return nearestActorDistance;
  });
  const dormGatling=createDormGatlingFight(reduced,ground,weaponAnchor);
  const cats=createCampusCats(ground,reduced,(parent,x,y,z,width,depth)=>shadeAt(parent,x,y,z,width,depth));
  const access=createCampusAccess(reduced);
  const gateSecurity=createGateSecurity(reduced);
  friends=createCampusFriends(ground,reduced);
  const fleet=createShuttleFleet(reduced,ground);
  const stations=createShuttleStations(ground,reduced,playerCharacter);
  // 每辆车的到站状态：driving → 停靠时触发响铃，到上车点或玩家在附近时补一声喇叭。
  const shuttleAudio=fleet.units.map(unit=>({
    phase:unit.phase, waiting:unit.waiting, stop:unit.stopIndex,
    lastReminder:0, honks:0,
  }));
  function syncShuttleAudioState(){
    fleet.units.forEach((unit,i)=>{
      const s=shuttleAudio[i];
      s.phase=unit.phase; s.waiting=unit.waiting; s.stop=unit.stopIndex; s.honks=0;
    });
  }
  function announceShuttleAudio(time:number, px:number, pz:number){
    fleet.units.forEach((unit,i)=>{
      if(unit.isStatic)return;
      const s=shuttleAudio[i];
      const door=unit.door();
      const distance=unit.aboard?0:Math.hypot(px-door.x,pz-door.z);
      const arrived=s.phase==='driving'&&(unit.phase==='dwelling'||unit.phase==='alighting'||unit.phase==='boarding');
      if(arrived){
        playShuttleArrivalBell(distance);
        if(distance<18||unit.waiting){
          playShuttleHorn(distance);
          s.honks=1;
        }else s.honks=0;
        s.lastReminder=time;
      }else if(unit.waiting&&unit.phase==='dwelling'&&distance<12&&!unit.aboard){
        // 车已在上车点等玩家：每隔几秒轻鸣一声喇叭提醒，最多三次。
        if(time-s.lastReminder>6.5&&s.honks<3){
          if(playShuttleHorn(distance))s.honks++;
          s.lastReminder=time;
        }
      }
      if(unit.phase==='driving')s.honks=0;
      s.phase=unit.phase; s.waiting=unit.waiting; s.stop=unit.stopIndex;
    });
  }
  const christmasGifts=createChristmasGiftShow(ground);
  // 靠近圣诞树自动响铃儿响叮当（两棵相邻则升级为双声部）；远离后重新武装。
  const christmasChime=createChristmasTreeChime();
  // 潮卫校园生活街：第一食堂与第二食堂一层室内的黄昏市集（工夫茶铺 / 甘草水果车 / 潮味粿条 / 草坪音乐角）。
  const lifeStreet=createLifeStreet(ground,reduced);
  const lunchTheft=createLunchTheftChallenge();
  const thiefFlight=createThiefFlightScene(ground,reduced);
  function setPlayerCharacter(next:PlayerCharacterId){
    if(next===playerCharacter)return false;
    const previous=student;
    const previousGroup=previous.group;
    const winterActive=previousGroup.getObjectByName('snowball-winter-gear')?.visible??false;
    const replacement=createMascotStudent(next,reduced,'student-player');
    replacement.group.position.copy(previousGroup.position);
    replacement.group.quaternion.copy(previousGroup.quaternion);
    replacement.group.scale.copy(previousGroup.scale);
    replacement.group.visible=previousGroup.visible;
    const parent=previousGroup.parent??group;
    parent.add(replacement.group);
    previousGroup.removeFromParent();
    student=replacement;
    playerCharacter=next;
    stations.setPlayerCharacter(next);
    snowball.setPlayerCharacter(next==='student'?castMascotIds[0]:next);
    head=student.group.getObjectByName('head')!;
    hand=student.group.getObjectByName('right-hand')!;
    leftArm=student.group.getObjectByName('left-arm');
    jacket=student.group.getObjectByName('jacket')!;
    legs=['left-thigh','right-thigh'].map(name=>student.group.getObjectByName(name)!);
    weaponAnchor.removeFromParent();
    hand.parent!.add(weaponAnchor);
    weaponAnchor.position.copy(hand.position);
    weaponAnchor.quaternion.copy(hand.quaternion);
    weaponAnchor.scale.copy(hand.scale);
    thiefFlight.attachWings(student.group);
    student.winter(winterActive);
    previous.dispose();
    setJacketLayers(true);
    return true;
  }
  // 午饭追捕 × 偷外卖者可以飞行：合并玩法时只显示场地与 NPC 翅膀，玩家仍是追捕者。
  let flightArenaActive=false;
  const flightXiaolin=createMascotStudent('jiaozi',reduced,'flight-student-xiaolin');
  flightXiaolin.group.visible=false;
  thiefFlight.attachWings(student.group);
  const football=soccer.group.getObjectByName('penalty-ball')!;
  const ballShadow=soccer.group.getObjectByName('penalty-shadow')!;
  // The campus-wide shadow map is too coarse to ground individual feet.
  // Share one soft contact texture and geometry across these small props.
  const shadeMaterial=shadow.material.clone();
  function shadeAt(parent:T.Object3D,x:number,y:number,z:number,width:number,depth:number){
    const shade=shadow.clone();
    shade.material=shadeMaterial;shade.raycast=shadow.raycast;
    shade.position.set(x,y,z);shade.scale.set(width/1.8,depth/1.3,1);
    parent.add(shade);
  }
  for(const stall of welcome.group.children){
    for(const x of [-1.16,0,1.16])shadeAt(stall,x,.012,1.56,1.3,1.04);
    shadeAt(stall,0,.009,-.22,6.9,2.4);
  }
  const shopShadows=new T.Group();
  shopShadows.position.copy(shop.group.position);
  shadeAt(shopShadows,0,.01,0,3.6,1.98);
  for(const x of [-2.86,2.86])shadeAt(shopShadows,x,.01,-.07,1.7,1.46);
  group.add(shopShadows);
  const lunchRack=new T.Group();
  lunchRack.name='dorm-lunch-rack';
  lunchRack.position.set(lunchRackPosition.x,ground(lunchRackPosition.x,lunchRackPosition.z),lunchRackPosition.z);
  lunchRack.rotation.y=-Math.PI/2;
  const rackMetal=new T.MeshStandardMaterial({color:'#3c6855',roughness:.68,metalness:.24});
  const rackShelf=new T.MeshStandardMaterial({color:'#d0b180',roughness:.74});
  const railGeometry=new T.BoxGeometry(.07,1.55,.07);
  for(const x of [-.76,.76])for(const z of [-.29,.29]){
    const post=new T.Mesh(railGeometry,rackMetal);
    post.position.set(x,.775,z);post.castShadow=true;lunchRack.add(post);
  }
  for(const y of [.48,1.06]){
    const shelf=new T.Mesh(new T.BoxGeometry(1.65,.09,.7),rackShelf);
    shelf.position.set(0,y,0);shelf.castShadow=shelf.receiveShadow=true;lunchRack.add(shelf);
    for(const x of [-.58,-.2,.2,.58]){
      const slat=new T.Mesh(new T.BoxGeometry(.025,.025,.64),rackMetal);
      slat.position.set(x,y+.055,0);lunchRack.add(slat);
    }
  }
  const rackTop=new T.Mesh(new T.BoxGeometry(1.86,.11,.85),rackMetal);
  rackTop.position.set(0,1.6,0);rackTop.castShadow=true;lunchRack.add(rackTop);
  const rackSignMaterial=new T.MeshStandardMaterial({color:'#fff3d5',roughness:.8});
  const rackSign=new T.Mesh(new T.BoxGeometry(1.16,.3,.055),rackSignMaterial);
  rackSign.position.set(0,1.38,.35);lunchRack.add(rackSign);
  const signStripeMaterial=new T.MeshStandardMaterial({color:'#cf6045',roughness:.7});
  for(const y of [1.45,1.37,1.29]){
    const stripe=new T.Mesh(new T.BoxGeometry(y===1.45?.7:.46,.022,.015),signStripeMaterial);
    stripe.position.set(0,y,.386);lunchRack.add(stripe);
  }
  addFacadeSign(lunchRack,'宿舍外卖架',[0,1.38,.391],.98,.23,0,'#14533e');
  function lunchBox(x:number,variant:number){
    const parcel=new T.Group();parcel.position.set(x,.56,0);
    const paper=new T.MeshStandardMaterial({color:variant===0?'#f0d6aa':variant===1?'#e7c78f':'#f6e1bc',roughness:.88});
    const box=new T.Mesh(new T.BoxGeometry(.38,.14,.3),paper);box.castShadow=true;parcel.add(box);
    const lid=new T.Mesh(new T.BoxGeometry(.39,.025,.31),new T.MeshStandardMaterial({color:'#fff0d0',roughness:.84}));
    lid.position.y=.083;parcel.add(lid);
    const band=new T.Mesh(new T.BoxGeometry(.04,.03,.315),new T.MeshStandardMaterial({color:variant===0?'#b64e3c':'#39705b',roughness:.75}));
    band.position.y=.101;parcel.add(band);
    return parcel;
  }
  const parcels=[lunchBox(-.49,0),lunchBox(0,1),lunchBox(.49,2)];
  parcels.forEach(parcel=>lunchRack.add(parcel));
  const deliveryPerson=createMascotStudent('doubao',reduced,'lunch-delivery-npc');
  deliveryPerson.group.visible=false;
  const deliveryBag=new T.Group();deliveryBag.name='lunch-delivery-bag';
  deliveryBag.position.set(0,-.13,.15);
  const deliveryBagBody=new T.Mesh(new T.BoxGeometry(.29,.32,.24),new T.MeshStandardMaterial({color:'#e8b45d',roughness:.9}));
  deliveryBag.add(deliveryBagBody);
  const deliveryBagHandle=new T.Mesh(new T.TorusGeometry(.065,.012,6,12,Math.PI),new T.MeshStandardMaterial({color:'#8c5b2b',roughness:.85}));
  deliveryBagHandle.position.set(0,.17,0);deliveryBagHandle.rotation.set(Math.PI/2,0,Math.PI);deliveryBag.add(deliveryBagHandle);
  deliveryPerson.group.getObjectByName('right-hand')!.add(deliveryBag);
  deliveryPerson.group.updateMatrixWorld(true);
  const thief=createMascotStudent('naiwa',reduced,'lunch-thief');
  thief.group.visible=false;
  thief.group.add(thiefFlight.npcWings.group);
  const satchel=new T.Mesh(new T.BoxGeometry(.4,.31,.17),new T.MeshStandardMaterial({color:'#263943',roughness:.86}));
  satchel.name='lunch-thief-satchel';satchel.position.set(0,1.07,-.285);satchel.rotation.x=-.13;thief.group.add(satchel);
  const satchelPatch=new T.Mesh(new T.BoxGeometry(.17,.075,.018),new T.MeshStandardMaterial({color:'#d95c3e',roughness:.72}));
  satchelPatch.position.set(0,1.08,-.38);thief.group.add(satchelPatch);
  if(thief.group.userData.importedMascot){
    // The imported 奶娃 is rounder than the procedural stand-in: hang the satchel
    // on the outside of the real back instead of burying it in the body.
    satchel.position.set(0,1.02,-.43);satchel.rotation.x=-.06;
    satchelPatch.position.set(0,1.03,-.525);
  }
  const stolenBag=new T.Group();stolenBag.name='lunch-thief-food';stolenBag.position.set(0,-.13,.15);
  const foodBag=new T.Mesh(new T.BoxGeometry(.29,.32,.24),new T.MeshStandardMaterial({color:'#e8b45d',roughness:.9}));
  stolenBag.add(foodBag);
  const foodHandles=new T.Mesh(new T.TorusGeometry(.065,.012,6,12,Math.PI),new T.MeshStandardMaterial({color:'#8c5b2b',roughness:.85}));
  foodHandles.position.set(0,.17,0);foodHandles.rotation.set(Math.PI/2,0,Math.PI);stolenBag.add(foodHandles);
  thief.group.getObjectByName('right-hand')!.add(stolenBag);
  const thiefShadow=shadow.clone();thiefShadow.material=shadeMaterial;thiefShadow.raycast=shadow.raycast;
  const light=new T.PointLight('#fff0ca',0,20,1.55);
  const lamp=new T.SpotLight('#ffefc6',0,18,.45,.78,1.5);
  lamp.visible=false;
  group.add(welcome.group,shop.group,soccer.group,basketball.group,snowball.group,sprint.group,demolition.group,demolition.lightRig,demolition.warmup,dormGatling.group,student.group,shadow,light,lamp,lamp.target,cats.group,access.group,friends.group,gateSecurity.group,fleet.group,stations.group,christmasGifts.group,lifeStreet.group,lunchRack,deliveryPerson.group,thief.group,thiefShadow,flightXiaolin.group,thiefFlight.group);
  shadeAt(thiefFlight.group,DORM_CHARACTER_DEFS[1].x,ground(DORM_CHARACTER_DEFS[1].x,DORM_CHARACTER_DEFS[1].z)+.018,DORM_CHARACTER_DEFS[1].z,1.4,1.2);
  const mapCanvas=document.querySelector<HTMLCanvasElement>('#walk-map');
  const map=mapCanvas ? createWalkMap(mapCanvas,routes) : null;
  const feet=new T.Vector3(),previous=new T.Vector3(),facing=new T.Vector3(),right=new T.Vector3(),aimDirection=new T.Vector3();
  const eye=new T.Vector3(),pivot=new T.Vector3(),offset=new T.Vector3(),hit=new T.Vector3(),ray=new T.Ray();
  let active=false, firstPerson=false, speed=0, jumpTime=0, wave=0, snowballThrowTime=0, shootAnimTime=0, shoulder=0, reset=true, behind=7, closeHold=false;
  let activity:Activity=null, kickTime=0, activeCatId:string|undefined, playerHeading=0, sceneTime=0, playerX=0, playerZ=0;
  let playerGesture:'none'|'reach'|'grab'|'punch'='none',playerGestureAt=0;
  /* Boarding / alighting choreography. While `anim` runs the walker is driven by
   * the animation instead of the free-view controller: it walks round to the bus
   * door, steps up inside; on the way out it steps down onto the kerb, walks a
   * couple of paces clear and waits for the stop's arrival teleport. */
  type DoorPoint={lat:number;along:number};
  type ShuttleAnim={ stage:'approach'|'climb'|'alight'|'walkOff'|'wait'; t:number; x:number; z:number; yaw:number; lift:number; lean:number; unit:Shuttle|null; path:DoorPoint[]; at:number };
  let anim:ShuttleAnim|null=null, wasAboard=false, hasCam=false, camMix=1;
  const camFromEye=new T.Vector3(), camFromPivot=new T.Vector3(), lastEye=new T.Vector3(), lastPivot=new T.Vector3();
  const shuttlePassengerCamera = new ShuttlePassengerCamera();
  const SHUTTLE_WALK=5.2, CLIMB_TIME=.52, ALIGHT_TIME=.46, WALK_OFF_TIME=.5, CAM_BLEND=.7;
  const smooth=(k:number)=>k*k*(3-2*k);
  function abortAnim(){
    if(!anim)return;
    const {x,z,yaw,stage}=anim; anim=null; wasAboard=fleet.aboard;
    if(stage==='alight'||stage==='walkOff'||stage==='wait')resync?.(x,z,yaw);
  }
  /** Waypoints (door-local: `lat` out of the door, `along` towards the bus nose)
   *  that bring the walker round the outside of the body to the open door. */
  function doorPath(d:{x:number;z:number;nx:number;nz:number;heading:number},x:number,z:number):DoorPoint[]{
    const fx=Math.sin(d.heading),fz=Math.cos(d.heading);
    const lat=(x-d.x)*d.nx+(z-d.z)*d.nz, along=(x-d.x)*fx+(z-d.z)*fz;
    const end=along>=0?1:-1, pts:DoorPoint[]=[];
    if(lat<-.2){
      // Standing on the far side of the bus: walk past the nearer end first.
      pts.push({lat,along:end*6.4},{lat:2.7,along:end*6.4});
    }else if(Math.abs(along)>3.3){
      pts.push({lat:Math.max(lat,2.7),along:end*6.4});
    }
    pts.push({lat:1.02,along:0});
    return pts;
  }
  function startBoard(){
    if(anim||!active||riding)return false;
    const unit=fleet.nearest();
    if(!unit)return false;
    const d=unit.door();
    anim={stage:'approach',t:0,x:playerX,z:playerZ,yaw:Math.atan2(facing.x,facing.z),lift:0,lean:0,unit,path:doorPath(d,playerX,playerZ),at:0};
    return true;
  }
  function advanceAnim(sdt:number){
    if(!anim)return;
    anim.t+=sdt;
    if(anim.stage==='approach'){
      const unit=anim.unit!;
      if(!unit.canBoard()){abortAnim();return;}
      const d=unit.door();
      const fx=Math.sin(d.heading),fz=Math.cos(d.heading);
      const wp=anim.path[anim.at];
      const tx=d.x+d.nx*wp.lat+fx*wp.along,tz=d.z+d.nz*wp.lat+fz*wp.along;
      const dx=tx-anim.x,dz=tz-anim.z,dist=Math.hypot(dx,dz),stride=SHUTTLE_WALK*sdt;
      if(dist>1e-4){
        const want=Math.atan2(dx,dz),turn=Math.atan2(Math.sin(want-anim.yaw),Math.cos(want-anim.yaw));
        anim.yaw+=turn*Math.min(1,sdt*9);
      }
      if(dist<=stride){
        anim.x=tx;anim.z=tz;
        if(anim.at>=anim.path.length-1){anim.stage='climb';anim.t=0;anim.yaw=Math.atan2(-d.nx,-d.nz);}
        else anim.at+=1;
      }else{anim.x+=dx/dist*stride;anim.z+=dz/dist*stride;}
      anim.lift=0;anim.lean=0;
    }else if(anim.stage==='climb'){
      const unit=anim.unit!;
      const d=unit.door();
      if(!unit.canBoard()){abortAnim();return;}
      const k=smooth(Math.min(1,anim.t/CLIMB_TIME));
      anim.x=d.x+d.nx*(1.02-2.0*k);
      anim.z=d.z+d.nz*(1.02-2.0*k);
      anim.lift=Math.max(0,(d.floor+1.02-ground(anim.x,anim.z))*k);
      anim.lean=.02+.2*Math.sin(Math.PI*Math.min(1,k));
      anim.yaw=Math.atan2(-d.nx,-d.nz);
      if(anim.t>=CLIMB_TIME){
        if(fleet.board(unit)){
          camFromEye.copy(lastEye);camFromPivot.copy(lastPivot);camMix=reduced||!hasCam?1:0;
          wasAboard=true;anim=null;
        }else abortAnim();
      }
    }else if(anim.stage==='alight'){
      const d=fleet.door();
      const k=smooth(Math.min(1,anim.t/ALIGHT_TIME));
      // From the cabin floor (-0.9, inside) out through the door to the kerb (+1.02).
      anim.x=d.x+d.nx*(-.9+1.92*k);
      anim.z=d.z+d.nz*(-.9+1.92*k);
      const base=ground(d.x+d.nx*1.02,d.z+d.nz*1.02);
      anim.lift=Math.max(0,(d.floor-base)*(1-k)*(1-k*.3));
      anim.lean=-.12*Math.sin(Math.PI*k);
      anim.yaw=Math.atan2(d.nx,d.nz);
      if(anim.t>=ALIGHT_TIME){
        anim.stage='walkOff';anim.t=0;anim.lift=0;
        anim.x=d.x+d.nx*1.02;anim.z=d.z+d.nz*1.02;
      }
    }else if(anim.stage==='walkOff'){
      const d=fleet.door();
      const k=Math.min(1,anim.t/WALK_OFF_TIME);
      anim.x=d.x+d.nx*(1.02+2.1*k);
      anim.z=d.z+d.nz*(1.02+2.1*k);
      anim.yaw=Math.atan2(d.nx,d.nz);anim.lift=0;anim.lean=0;
      if(anim.t>=WALK_OFF_TIME){anim.stage='wait';anim.t=0;}
    }else if(anim.stage==='wait'){
      // Hold on the kerb until the arrival teleport picks the walker up.
      if(anim.t>1.2)abortAnim();
    }
  }
  function stop(){
    removeTrafficAgent('local-player');
    active=false; reset=true; jumpTime=0; speed=0; wave=0; snowballThrowTime=0; shootAnimTime=0; activity=null; kickTime=0;
    playerGesture='none';playerGestureAt=0;
    basketball.reset();sprint.cancel();fleet.cancel();
    anim=null;wasAboard=false;hasCam=false;camMix=1;shuttlePassengerCamera.reset();
    riding=false;rideKind=null;reveal=bank=0;lamp.visible=false;shadow.scale.set(1,1,1);lunchTheft.cancel();friends.reset();friends.setHidden('cai',false);
    hand.visible=true;if(leftArm)leftArm.visible=true;
    thief.group.visible=false;thiefShadow.visible=false;
    thiefFlight.stop();flightXiaolin.group.visible=false;flightArenaActive=false;
    snowball.cancel();
    const carriedWeapon=demolition.state.freeCarry?demolition.state.weapon:null;
    demolition.cancel();
    // 普通漫游里直接拔出的武器不该因为换地点 / 重进漫游而被收走。
    if(carriedWeapon)demolition.arm(carriedWeapon);
    dormGatling.cancel();student.winter(false);basketball.group.visible=true;
    football.visible=ballShadow.visible=head.visible=true;
    setJacketLayers(true);
    showVehicle(null);
    student.group.rotation.set(0,0,0,'YXZ');
    student.group.visible=shadow.visible=false; light.intensity=0;
    treatTube.visible=false;cats.cancelTreat();
    lifeStreet.cancel();
    christmasChime.reset();
    syncShuttleAudioState();
    resetShuttleSoundCooldown();
  }
  stop();
  function step(pose:CameraPose|null, camera:T.PerspectiveCamera, dt:number, time:number, night:number, ride:Ride|null=null, focusCat?:string, selected:VehicleKind=defaultVehicle) {
    const poseX=pose?.position[0]??0, poseZ=pose?.position[2]??0;
    const sdt=Math.min(Math.max(dt,0),.05);
    christmasGifts.update(sdt);
    const shuttleInfo=fleet.update(dt,time,night,anim?anim.x:poseX,anim?anim.z:poseZ);
    stations.update(fleet,sdt,time,night);
    if (pose) announceShuttleAudio(time,poseX,poseZ);
    if (!pose) {
      removeTrafficAgent('local-player');
      if(active)stop();
      friends.update(0,0,null);
      cats.step(null,time);
      activeCatId=undefined;
      access.update(dt,time,null);
      gateSecurity.update(dt,time,null,night);
      welcome.update(time,camera.position);
      shopShadows.visible=shop.group.visible=camera.position.distanceToSquared(shop.group.position)<320**2;
      if(shop.group.visible)shop.update(time);
      soccer.update(dt,null);
      basketball.update(dt,null);
      lifeStreet.update(time,sdt,night);
      return null;
    }
    sceneTime=time;
    active=true;
    const aboardNow=fleet.aboard;
    if(aboardNow&&!wasAboard){
      // Stepped up through the door: glide the camera from the walker to the bus chase view.
      camFromEye.copy(lastEye);camFromPivot.copy(lastPivot);camMix=reduced||!hasCam?1:0;
      wasAboard=true;anim=null;
    }else if(!aboardNow&&wasAboard){
      // The bus has stopped for us: step out of the door while the camera eases back to the walker.
      const d0=fleet.door();
      anim={stage:'alight',t:0,x:d0.x-d0.nx*.9,z:d0.z-d0.nz*.9,yaw:Math.atan2(d0.nx,d0.nz),lift:1.02,lean:0,unit:null,path:[],at:0};
      camFromEye.copy(lastEye);camFromPivot.copy(lastPivot);camMix=reduced||!hasCam?1:0;
      wasAboard=false;reset=true;shuttlePassengerCamera.reset();
    }
    if(anim)advanceAnim(sdt);
    // While aboard, follow the bus with a chase camera instead of the walker.
    // The walking pose stays parked at the gate, so stepping off needs no teleport.
    const onShuttle=fleet.aboard;
    if(onShuttle){
      const v=fleet.view();
      if(firstPerson&&pose)pose=shuttlePassengerCamera.update(pose,v);
      else {
        shuttlePassengerCamera.reset();
        const fx=Math.sin(v.heading),fz=Math.cos(v.heading);
        pose={position:[v.x,v.floor+2.2,v.z],target:[v.x+fx*40,v.floor+2.2,v.z+fz*40]};
      }
      ride=null;
    }else if(anim){
      shuttlePassengerCamera.reset();
      const py=ground(anim.x,anim.z)+2.2+anim.lift;
      pose={position:[anim.x,py,anim.z],target:[anim.x+Math.sin(anim.yaw)*40,py,anim.z+Math.cos(anim.yaw)*40]};
      ride=null;
    }else shuttlePassengerCamera.reset();
    const currentKind:VehicleKind=ride?.kind??selected;
    selectedKind=currentKind;
    if(riding!==!!ride){
      riding=!!ride;
      if(riding){cats.cancelTreat();treatTube.visible=false;}
      if(!riding)student.dismount();
      jumpTime=wave=kickTime=speed=bank=0;
      reveal=ride && !firstPerson ? .82 : 0;
      if(ride){
        rideKind=ride.kind;
        const spec=vehicleSpecs[ride.kind];
        showVehicle(ride.kind,true);
        rideCamHeight=spec.cameraHeight;rideCamDistance=spec.cameraDistance;
        shadow.scale.set(spec.shadowWidth,spec.shadowLength,1);
      }else{
        rideKind=null;
        showVehicle(null);
        shadow.scale.set(1,1,1);
      }
      student.group.rotation.set(0,0,0,'YXZ');
      reset=true;
    }else if(ride && ride.kind!==rideKind){
      // Swap under the rider: keep world position, heading, speed and camera,
      // reset only the new vehicle's wheel/crank phase. The rider blends poses.
      rideKind=ride.kind;
      jumpTime=wave=kickTime=0;
      showVehicle(ride.kind,true);
    }
    const x=pose.position[0],z=pose.position[2],floor=pose.position[1]-2.2;
    const flightLift=thiefFlight.active ? (thiefFlight.selected?.altitude??0) : 0;
    const groundFloor=floor-flightLift;
    if(thiefFlight.active)jumpTime=0;
    playerX=x;playerZ=z;
    feet.set(x,groundFloor,z);
    lifeStreet.update(time,sdt,night,x,z);
    const friendNear=friends.update(time,dt,feet);
    facing.fromArray(pose.target).sub(eye.fromArray(pose.position)).normalize();
    const pitch=Math.asin(facing.y);
    if(ride && (firstPerson || Math.abs(ride.speed)>.05 || Math.abs(ride.steer)>.05)){
      reveal=reduced||firstPerson?0:T.MathUtils.damp(reveal,0,5,dt);
    }
    facing.y=0; facing.normalize().applyAxisAngle(up,reveal);right.crossVectors(facing,up);
    const dx=x-previous.x,dz=z-previous.z,travel=Math.hypot(dx,dz);
    if(ride)student.group.rotation.y=Math.PI-ride.heading;
    else if(reset)student.group.rotation.y=Math.atan2(facing.x,facing.z);
    else if(travel>.0001 || wave>0){
      const spot=x>0?welcomeSpots['main-gate']:welcomeSpots.gate;
      const direction=travel>.0001?Math.atan2(dx,dz):Math.atan2(spot[0]-x,spot[2]-z);
      const angle=direction-student.group.rotation.y;
      student.group.rotation.y+=Math.atan2(Math.sin(angle),Math.cos(angle))*(reduced?1:1-Math.exp(-dt*18));
    }
    previous.copy(feet);
    if (onShuttle || anim || ride) {
      removeTrafficAgent('local-player');
    } else {
      upsertTrafficAgent({
        id: 'local-player',
        kind: 'player',
        x,
        z,
        heading: student.group.rotation.y,
        speed: sdt > 0 ? Math.min(travel / sdt, 8) : 0,
        length: .75,
        width: .7,
      });
    }
    const moving=reset||travel<.0001?0:Math.min(1,travel/Math.max(dt,.001)>4.5?1:.55);
    speed=T.MathUtils.damp(speed,moving,16,dt);
    wave=Math.max(0,wave-dt);
    snowballThrowTime=Math.max(0,snowballThrowTime-dt);
    shootAnimTime=Math.max(0,shootAnimTime-dt);
    jumpTime=Math.max(0,jumpTime-dt);
    const leap=jumpTime*(.74-jumpTime)*8.5;
    student.group.position.copy(feet).y+=leap+(anim?anim.lift:0)+flightLift;
    const before=kickTime;
    kickTime=Math.max(0,kickTime-dt);
    if(before>.38 && kickTime<=.38)soccer.kick();
    const greeting=reduced?Number(wave>0):T.MathUtils.smoothstep(Math.min(wave,2.5-wave),0,.28);
    lamp.visible=false;
    if(ride){
      const vehicle=vehicleFor(ride.kind), spec=vehicleSpecs[ride.kind];
      // Ease framing and shadow footprint when changing vehicle under way.
      if(reset){
        rideCamHeight=spec.cameraHeight;rideCamDistance=spec.cameraDistance;
        shadow.scale.set(spec.shadowWidth,spec.shadowLength,1);
      }else{
        rideCamHeight=T.MathUtils.damp(rideCamHeight,spec.cameraHeight,7,dt);
        rideCamDistance=T.MathUtils.damp(rideCamDistance,spec.cameraDistance,7,dt);
        shadow.scale.x=T.MathUtils.damp(shadow.scale.x,spec.shadowWidth,7,dt);
        shadow.scale.y=T.MathUtils.damp(shadow.scale.y,spec.shadowLength,7,dt);
      }
      const leanRange=Math.min(12,spec.boostSpeed*.8);
      bank=reduced?0:T.MathUtils.damp(bank,ride.steer*spec.lean*T.MathUtils.smoothstep(Math.abs(ride.speed),1.4,leanRange),7,dt);
      student.group.rotation.z=bank;
      student.group.rotation.x=0;
      student.ride(time,ride.steer,ride.speed,ride.braking,ride.kind);
      treatTube.visible=false;
      vehicle.group.position.copy(feet);
      vehicle.group.quaternion.copy(student.group.quaternion);
      vehicle.update(ride.distance,ride.steer,ride.braking,night);
      if(night>.02){
        lamp.visible=true;
        lamp.position.set(...spec.headlamp).applyQuaternion(vehicle.group.quaternion).add(feet);
        const steerTurn=ride.kind==='car'?carRig.wheelTurn:ride.kind==='bicycle'?bicycleRig.steerTurn:scooterRig.gripTurn;
        const direction=ride.heading+steerTurn*ride.steer;
        lamp.target.position.set(x+Math.sin(direction)*8,floor,z-Math.cos(direction)*8);
        lamp.intensity=night*(ride.kind==='car'?155:ride.kind==='bicycle'?88:105);
      }
    }else {
      const treatHeld=cats.treatActive&&!demolition.state.armed&&!dormGatling.state.active&&!snowball.inMatch&&!sprint.group.visible;
      const eventGesture=time-playerGestureAt<.62?playerGesture:'none';
      const gesture=treatHeld?'lure':eventGesture!=='none'?eventGesture:firstPerson?'first-person':'none';
      student.update(time,speed,greeting,leap,kickTime>0?1-kickTime/.55:0,
        gesture,eventGesture!=='none'?T.MathUtils.clamp((time-playerGestureAt)/.62,0,1):1,
        snowballThrowTime>0?1-snowballThrowTime/.48:0,
        shootAnimTime>0?1-shootAnimTime/.82:0);
      student.group.rotation.x=anim?anim.lean:0;
      if(anim&&!reduced&&(anim.stage==='climb'||anim.stage==='alight')){
        // 玩家上车 / 下车与候车乘客使用同一套角色动作（身体前倾已由 anim.lean 控制）。
        applyShuttleStepPose(
          undefined,
          ['left-arm','right-arm'].map(n=>student.group.getObjectByName(n)).filter((o):o is T.Object3D=>!!o),
          ['left-thigh','right-thigh'].map(n=>student.group.getObjectByName(n)).filter((o):o is T.Object3D=>!!o),
          anim.stage,
          anim.t/(anim.stage==='climb'?CLIMB_TIME:ALIGHT_TIME),
        );
      }
      treatTube.visible=treatHeld;
    }
    if(demolition.state.armed||dormGatling.state.active)student.holdWeapon();
    const liftRatio=thiefFlight.active?T.MathUtils.clamp(flightLift/DORM_WORLD.maxAltitude,0,1):0;
    shadow.position.set(x,groundFloor+.028,z);
    shadow.rotation.order='YXZ';shadow.rotation.y=ride?student.group.rotation.y:0;
    shadow.material.opacity=(1-.65*leap)*(1-.55*liftRatio);
    if(thiefFlight.active&&!ride)shadow.scale.set(1-.4*liftRatio,1-.4*liftRatio,1);
    welcome.update(time,feet,wave>0);
    shopShadows.visible=shop.group.visible=feet.distanceToSquared(shop.group.position)<240**2;
    if(shop.group.visible)shop.update(time);
    soccer.update(dt,feet);
    basketball.update(dt,feet);
    const penalty=soccer.state;
    // The front wheel shares the penalty spot when mounting at the stadium.
    football.visible=ballShadow.visible=!ride || football.position.distanceToSquared(feet)>2.25;
    // 猫条拿在手里时，把猫条的实时位置与朝向同步给猫群，再让猫咪们决定是否跑过来。
    if(cats.treatActive)cats.lureAt(x,z,Math.atan2(facing.x,facing.z),firstPerson);
    const catId=cats.step(feet,time,focusCat);
    activeCatId=catId;
    const catTreat=cats.treatInfo(time);
    access.update(dt,time,feet);
    gateSecurity.update(dt,time,feet,night);
    const lunchState=lunchTheft.update(time,typeof document!=='undefined'&&!!document.querySelector('dialog[open]'));
    dormGatling.setPresence(dormGatling.state.active||(lunchState.phase==='idle'&&(x-dormGatling.home.x)**2+(z-dormGatling.home.z)**2<230**2));
    // 加特林扫射期间让宿舍④的电竞社好友暂时离开，外卖架旁只留偷餐角色，避免误认目标。
    friends.setHidden('cai',dormGatling.state.active);
    lunchRack.visible=feet.distanceToSquared(lunchRack.position)<260**2 || lunchState.phase!=='idle';
    parcels.forEach((parcel,index)=>parcel.visible=index!==0||lunchState.mealPlaced&&!lunchState.foodTaken);
    const deliveryVisible=lunchState.phase==='delivery';
    deliveryPerson.group.visible=deliveryVisible;
    deliveryBag.visible=!lunchState.mealPlaced;
    if(deliveryVisible){
      deliveryPerson.group.position.set(lunchState.courier.x,ground(lunchState.courier.x,lunchState.courier.z),lunchState.courier.z);
      deliveryPerson.group.rotation.y=lunchState.courier.heading;
      const placing=lunchState.courier.progress>=.5;
      const placementProgress=placing?(lunchState.courier.progress-.5)*2:lunchState.courier.progress*2;
      deliveryPerson.update(time,placing?0:lunchState.courier.progress,false,0,0,placing?'place':'none',placementProgress);
    }
    const thiefVisible=lunchState.phase==='stealing'||lunchState.phase==='chasing'||lunchState.phase==='caught'||lunchState.phase==='escaped';
    thief.group.visible=thiefShadow.visible=thiefVisible;
    if(thiefVisible){
      const thiefGround=ground(lunchState.thief.x,lunchState.thief.z);
      // 合并玩法：判定为偷外卖者后按规则引擎起飞，NPC 与翅膀一起抬升，影子留在地面。
      thief.group.position.set(lunchState.thief.x,thiefGround+lunchState.thiefAltitude,lunchState.thief.z);
      const thiefHeading=lunchState.thiefAction==='steal'
        ?Math.atan2(lunchRackPosition.x-lunchState.thief.x,lunchRackPosition.z-lunchState.thief.z)
        :lunchState.thief.heading;
      thief.group.rotation.y=thiefHeading;
      const thiefGesture=lunchState.thiefAction==='steal'?'steal':lunchState.thiefAction==='surrender'?'surrender'
        :lunchState.thiefAction==='run'?'carry':'none';
      thief.update(time,lunchState.thiefAction==='run'?1:0,false,0,0,thiefGesture,lunchState.thiefActionProgress,0);
      stolenBag.visible=lunchState.foodTaken;
      thiefShadow.position.set(lunchState.thief.x,thiefGround+.018,lunchState.thief.z);
      thiefShadow.rotation.y=lunchState.thief.heading;
      thiefShadow.scale.setScalar(1-Math.min(.45,lunchState.thiefAltitude/6));
    }
    // 合并玩法：飞行场地（边界 / 矮围栏 / 外卖架目标圈）与偷餐者的翅膀共用飞行场景视觉。
    const mergedFlight=flightArenaActive&&!thiefFlight.active;
    thiefFlight.group.visible=thiefFlight.active||mergedFlight;
    if(mergedFlight)thiefFlight.updateArena(sdt,time,lunchState.thiefAltitude>.3&&!lunchState.thiefDowned);
    // 飞行判定演示：未选中的两位角色作为地面参照留在场内，飞行能力判定与 HUD 完全一致。
    if(thiefFlight.active){
      thiefFlight.update(sdt,time);
      const sel=thiefFlight.selectedId;
      const defs=DORM_CHARACTER_DEFS;
      const thiefDef=defs[0], xiaolinDef=defs[1], courierDef=defs[2];
      const showThief=sel!==thiefDef.id;
      thief.group.visible=thiefShadow.visible=showThief;
      deliveryPerson.group.visible=sel!==courierDef.id;
      flightXiaolin.group.visible=sel!==xiaolinDef.id;
      deliveryBag.visible=sel!==courierDef.id;
      stolenBag.visible=showThief&&!!thiefFlight.game.getCharacter(thiefDef.id)?.judgedThief;
      for(const [def,actor] of [[thiefDef,thief],[xiaolinDef,flightXiaolin],[courierDef,deliveryPerson]] as const){
        if(!actor.group.visible)continue;
        const char=thiefFlight.game.getCharacter(def.id);
        const gy=ground(def.x,def.z);
        actor.group.position.set(def.x,gy+(char?.altitude??0),def.z);
        actor.group.rotation.y=Math.atan2(char?.facingX??1,char?.facingZ??0);
        actor.update(time,0,false,0,0,'none',1,0);
        if(actor===thief){
          thiefShadow.position.set(def.x,gy+.018,def.z);
          thiefShadow.rotation.y=actor.group.rotation.y;
        }
      }
    }
    const rackNear=Math.hypot(x-lunchRackPosition.x,z-lunchRackPosition.z)<=6.8;
    const thiefReach=lunchState.flightEnabled&&lunchState.thiefDowned?4.6:3.4;
    const thiefNear=thiefVisible&&lunchState.phase==='chasing'&&lunchState.thiefAltitude<=.8
      &&Math.hypot(x-lunchState.thief.x,z-lunchState.thief.z)<=thiefReach;
    const christmasNear=!ride&&!onShuttle&&!anim&&!!christmasGifts.near(x,z);
    if(!ride&&!onShuttle&&!anim)christmasChime.step(x,z);
    // 生活街的四组活动优先于圣诞树（两者在图书馆前广场相邻）。
    const lifeSpot=!ride&&!onShuttle&&!anim?lifeStreet.near(x,z):null;
    activity=thiefNear?'thief':catId?'cat'
      :anim?'shuttle'
      :lifeSpot?('life-'+lifeSpot) as Activity
      :basketball.state.near?'basketball':penalty.near?'penalty':access.activityAt(x,z)??(friendNear?'friend':null)??nearbyActivity(x,z)??(shuttleInfo.near?'shuttle':null)??(lunchState.phase==='idle'&&rackNear?'lunch-rack':null)??(christmasNear?'christmas':null);
    // Beside the gate shuttle's open door, the bus wins over the welcome desk behind it.
    if(shuttleInfo.near&&(activity===null||activity==='welcome')){
      const doorNow=fleet.door();
      const desk=x>0?welcomeSpots['main-gate']:welcomeSpots.gate;
      if(Math.hypot(x-doorNow.x,z-doorNow.z)<Math.hypot(x-desk[0],z-desk[2]))activity='shuttle';
    }
    if(onShuttle)activity='shuttle';
    const lateral=ride ? 0 : snowball.inMatch ? .42 : demolition.state.armed||dormGatling.state.active ? -2.45
      : activity==='vending' ? 1.05 : activity==='penalty' ? .9 : 0;
    shoulder=reset||reduced?lateral:T.MathUtils.damp(shoulder,lateral,6,dt);
    const tilt=T.MathUtils.clamp((ride ? .24 : .15)-pitch,-.33,1.12);
    // In portrait, ease back near either gate so both students fit on screen.
    const stand = x>0?welcomeSpots['main-gate']:welcomeSpots.gate;
    const nearGate=1-T.MathUtils.smoothstep(Math.hypot(x-stand[0],z-stand[2]),9,15);
    const distance=onShuttle?(camera.aspect<.85?17.5:14.5)
      :ride?(camera.aspect<.85?rideCamDistance+1.4:rideCamDistance)+Math.abs(ride.speed)*.07
      :snowball.inMatch?(camera.aspect<.85?7.3:6.35)
      :camera.aspect<.85?8.65+1.5*nearGate:7.15;
    pivot.copy(feet).addScaledVector(right,shoulder);
    pivot.y+=(onShuttle?3.9:ride?rideCamHeight:2.78)+leap*.48+flightLift;
    offset.copy(facing).multiplyScalar(-Math.cos(tilt)).addScaledVector(up,Math.sin(tilt));
    // Aim past the player's shoulder without changing the direction of travel.
    offset.addScaledVector(right,shoulder*.21).normalize();
    // Bring the camera forward before a wall, then let it ease back out.
    ray.set(pivot,offset);
    let safe=distance;
    // A bus on the open driveway has no wall to push the chase camera in;
    // gate pillars would otherwise clamp it straight through the vehicle.
    if(!onShuttle)for(const b of blockers) {
      // 贴墙 / 檐下时 pivot 可能落进遮挡盒：跳过这一盒，而不是把 safe 归零——归零会让镜头
      // 一帧内塌到人身上再弹回，贴着楼走就会反复「近身 ↔ 拉远」地闪。
      if(b.containsPoint(pivot))continue;
      if(ray.intersectBox(b,hit)) safe=Math.min(safe,hit.distanceTo(pivot)-.2);
    }
    behind=reset||reduced||safe<behind?safe:T.MathUtils.damp(behind,safe,6,dt);
    // 近身阈值带回差：收进来按 2.65，退出去要等镜头拉过 3.15 才切回第三人称，
    // 避免擦着墙角 / 柱子骑过去时视角在两三帧里来回跳。
    const wantClose=firstPerson||behind<2.65;
    const close=closeHold?firstPerson||behind<3.15:wantClose;
    closeHold=close;
    // 骑行时按「实际视角」切换车头显隐：贴墙自动收成第一人称的那段同样要藏掉整流罩，
    // 否则会出现第一人称镜头里车头糊屏的老问题。
    if(ride)vehicleFor(ride.kind).setView?.(close);
    const firstPersonOnFoot=firstPerson&&!ride;
    student.group.visible=!!ride||!close||firstPersonOnFoot;
    shadow.visible=!!ride||!close;
    if(onShuttle)student.group.visible=shadow.visible=false;
    head.visible=!close;
    legs.forEach(leg=>leg.visible=!firstPersonOnFoot);
    student.setBodyHidden(close);
    // The jacket owns the arms. Hide its geometry alone to keep both hands
    // on the handlebar in the eye-level camera.
    if(close && (ride||firstPersonOnFoot))setJacketLayers(false);
    else setJacketLayers(true);
    // 第一人称加特林：加特林是独立视模，学生自身的左右手离相机太近会糊住画面，统一隐藏。
    const gunView=dormGatling.state.active&&firstPersonOnFoot;
    hand.visible=!gunView;
    if(leftArm)leftArm.visible=!gunView;
    if(close){
      eye.fromArray(pose.position); eye.y+=leap;
      if(ride){
        eye.x+=Math.cos(ride.heading)*Math.sin(bank)*1.8;
        eye.z+=Math.sin(ride.heading)*Math.sin(bank)*1.8;
        const angle=T.MathUtils.clamp(pitch-.22,-1.38,1.22);
        pivot.copy(eye).addScaledVector(facing,Math.cos(angle)*40).addScaledVector(up,Math.sin(angle)*40);
      }else {pivot.fromArray(pose.target); pivot.y+=leap;}
    }else{
      eye.copy(pivot).addScaledVector(offset,behind);
      eye.y=Math.max(eye.y,ground(eye.x,eye.z)+.65);
    }
    // Stepping out: watch from the kerb, not from behind the walker (which would sit inside the bus body).
    if(anim && !firstPerson && (anim.stage==='alight'||anim.stage==='walkOff'||anim.stage==='wait')){
      const d=fleet.door(), bx=Math.sin(d.heading), bz=Math.cos(d.heading);
      const ex=d.x+d.nx*5.8-bx*1.5, ez=d.z+d.nz*5.8-bz*1.5;
      const floorNow=anim.lift+ground(anim.x,anim.z);
      eye.set(ex,Math.max(floorNow+2.35,ground(ex,ez)+2.35),ez);
      pivot.set(anim.x,floorNow+1.35,anim.z);
    }
    // Boarding / alighting camera hand-over: ease between the walking rig and the bus chase rig.
    if(camMix<1){
      camMix=Math.min(1,camMix+sdt/CAM_BLEND);
      const k=camMix*camMix*(3-2*camMix);
      eye.lerpVectors(camFromEye,eye,k);
      pivot.lerpVectors(camFromPivot,pivot,k);
    }
    lastEye.copy(eye);lastPivot.copy(pivot);hasCam=true;
    light.position.copy(eye).addScaledVector(up,1.65).addScaledVector(facing,close?-.35:3);
    light.intensity=4+night*41;
    let heading=onShuttle?fleet.view().heading:ride?.heading??Math.atan2(facing.x,-facing.z);
    playerHeading=heading;
    aimDirection.copy(pivot).sub(eye).normalize();
    if(demolition.state.armed||dormGatling.state.active){
      heading=Math.atan2(aimDirection.x,aimDirection.z);
      student.group.rotation.y=heading;
      playerHeading=heading;
    }
    demolition.aim(feet,aimDirection);
    dormGatling.aim(feet,aimDirection,eye,firstPerson);
    const demolitionState=demolition.update(dt,eye);
    const dormGatlingState=dormGatling.update(dt,time,eye);
    map?.update(x,z,heading);
    const snowballState=snowball.update(dt,time,feet,heading);
    const sprintState=sprint.update(dt);
    basketball.group.visible=!snowball.inMatch&&!sprint.group.visible;
    if(snowball.inMatch||sprint.group.visible||dormGatling.state.active)activity=null;
    if(sprint.group.visible)student.group.visible=shadow.visible=false;
    shuttleInfo.animating=!!anim;
    const flightEvents=thiefFlight.drainEvents();
    const flightView=(ch:typeof thiefFlight.selected)=>ch?{
      id:ch.id,name:ch.name,kind:ch.kind,kindLabel:ch.kindLabel,color:ch.color,
      carriesTakeout:ch.carriesTakeout,takeoutIsStolen:ch.takeoutIsStolen,judgedThief:ch.judgedThief,
      flight:ch.flight,stateLabel:ch.forcedLanding?'迫降中':STATE_LABELS[ch.flight],
      altitude:ch.altitude,x:ch.x,z:ch.z,forcedLanding:ch.forcedLanding,stashed:ch.stashed,moving:ch.moving,
    }:null;
    const checks=thiefFlight.selfChecks();
    const combatEvents:CombatEvent[]=[
      ...friends.drainEvents(),
      ...(crowd?.drainEvents()??[]),
    ];
    const crowdView=crowd?crowd.view(playerX,playerZ,playerHeading):EMPTY_CROWD_VIEW;
    report?.({x,z,heading,firstPerson,activity,friend:friendNear,penalty,basketball:basketball.state,snowball:snowballState,lunchTheft:lunchState,sprint:sprintState,riding,vehicle:currentKind,shuttle:shuttleInfo,catId,catTreat,
      crowd:crowdView,combatEvents,
      speedKmh:Math.round((ride?.speed??0)*2.4),braking:ride?.braking??false,demolition:demolitionState,dormGatling:dormGatlingState,
      thiefFlight:{
        active:thiefFlight.active,selectedId:thiefFlight.selectedId,world:thiefFlight.world,
        selected:flightView(thiefFlight.selected),
        characters:thiefFlight.game.characters.map(flightView).filter((c):c is NonNullable<typeof c>=>!!c),
        selfChecks:{passed:checks.filter(c=>c.pass).length,total:checks.length},
        events:flightEvents,
      }});
    reset=false;
    const sprintPose=sprint.cameraPose();
    if(sprintPose)return sprintPose;
    const frame={position:eye.toArray() as Point3,target:pivot.toArray() as Point3};
    const shake=dormGatling.cameraShake()??thiefFlight.cameraShake();
    if(shake){
      frame.position[0]+=shake.x;frame.position[1]+=shake.y;
      frame.target[0]+=shake.x*.6;frame.target[1]+=shake.y*.6;
    }
    return frame;
  }
  return {
    group,step,stop,friends,lifeStreet,setPlayerCharacter,
    get activity(){return activity;},
    get lunchTheft(){return lunchTheft.state;},
    hitLunchThiefByWeapon(damage=1){return lunchTheft.hitByWeapon(damage);},
    get flightArenaActive(){return flightArenaActive;},
    get firstPerson(){return firstPerson;},
    start(){stop();firstPerson=false;},
    teleport(){stop();},
    jump(){if(active && !riding && !anim && jumpTime===0)jumpTime=.74;},
    changeView(){firstPerson=!firstPerson;},
    greet(){wave=2.5;},
    punchFriend(){
      if(!active||riding||anim||snowball.inMatch||sprint.group.visible||dormGatling.state.active)return null;
      // 拆除挑战期间双手持械；自由持械时按 P 会先收起武器，直接用拳头。
      if(demolition.state.armed&&!demolition.state.freeCarry)return null;
      if(demolition.state.freeCarry)demolition.holster();
      const friendDistance=friends.punchDistance(playerX,playerZ,playerHeading);
      const crowdProbe=crowd?.probePunch(playerX,playerZ,playerHeading)??null;
      let result=null;
      if(crowdProbe&&(friendDistance===null||crowdProbe.distance<friendDistance)){
        result=crowd!.punch(playerX,playerZ,playerHeading)??(friendDistance!==null?friends.punch(playerX,playerZ,playerHeading):null);
      }else if(friendDistance!==null){
        result=friends.punch(playerX,playerZ,playerHeading)??(crowdProbe?crowd!.punch(playerX,playerZ,playerHeading):null);
      }
      // 即使挥空也播放出拳动作，让玩家确认拳头已经挥出。
      playerGesture='punch';playerGestureAt=sceneTime;
      return result;
    },
    greetSecurity(){access.greet();},
    petCat(){return !!activeCatId && activity==='cat' && cats.pet(activeCatId);},
    feedCat(){return !!activeCatId && activity==='cat' && cats.feed(activeCatId);},
    useCatTreat(){
      if(!active || riding || anim || snowball.inMatch || sprint.group.visible || demolition.state.armed || dormGatling.state.active)return false;
      return cats.lure(feet.x,feet.z,Math.atan2(facing.x,facing.z),firstPerson);
    },
    cancelCatTreat(){treatTube.visible=false;cats.cancelTreat();return true;},
    startLunchTheft(){playerGesture='reach';playerGestureAt=sceneTime;flightArenaActive=false;return lunchTheft.start(sceneTime);},
    /** 合并玩法：午饭追捕 + 偷外卖者可以飞行，偷餐者起飞后要用两把武器把他打下来。 */
    startMergedLunchTheft(){
      playerGesture='reach';playerGestureAt=sceneTime;
      flightArenaActive=true;thiefFlight.stop();thiefFlight.showArena(true);
      return lunchTheft.start(sceneTime,true);
    },
    cancelLunchTheft(){
      playerGesture='none';flightArenaActive=false;
      if(!thiefFlight.active)thiefFlight.showArena(false);
      return lunchTheft.cancel();
    },
    captureLunchThief(){
      const result=lunchTheft.capture(playerX,playerZ);
      if(result.phase==='caught'){playerGesture='grab';playerGestureAt=sceneTime;}
      return result;
    },
    get access(){return access;},
    get shuttleAboard(){return fleet.aboard;},
    get shuttleStatus(){return fleet.status();},
    /** Station signs, queue bays and their live queuing passengers. */
    get shuttleStations(){return stations.stations;},
    /** True while the walker is auto-walking to a door, climbing aboard or stepping out. */
    get shuttleAnimating(){return !!anim;},
    callShuttle(){return !anim&&!fleet.aboard&&active?fleet.call(playerX,playerZ):false;},
    boardShuttle(){return startBoard();},
    requestShuttleStop(){return fleet.requestStop();},
    kick(){
      if(soccer.state.near && !kickTime && !jumpTime && soccer.state.message!=='射门中'){
        if(reduced)soccer.kick();
        else kickTime=.55;
      }
    },
    shootBasketball(){
      const ok=activity==='basketball'&&basketball.shoot();
      if(ok&&!reduced)shootAnimTime=.82;
      return ok;
    },
    resetBasketball(){basketball.reset();},
    celebrateChristmas(){
      if(activity!=='christmas'||riding||fleet.aboard||anim)return false;
      if(!christmasGifts.near(playerX,playerZ))return false;
      const triggered=christmasGifts.burst(playerX,playerZ);
      if(triggered)wave=Math.max(wave,1.45);
      return triggered;
    },
    startSnowballFight(){student.winter(true);return snowball.start();},
    cancelSnowballFight(){snowball.cancel();student.winter(false);basketball.group.visible=true;},
    startDemolition(){snowball.cancel();student.winter(false);student.group.visible=true;return demolition.start();},
    cancelDemolition(){return demolition.cancel();},
    fireDemolition(){return demolition.fire();},
    setDemolitionWeapon(weapon:'rocket'|'gatling'){return demolition.setWeapon(weapon);},
    get demolitionState(){return demolition.state;},
    /** 免模式直出：不选择校园破坏模式也能拔出 / 切换 / 收起 / 开火两把武器。 */
    armFreeWeapon(weapon?:'rocket'|'gatling'){return demolition.arm(weapon);},
    holsterFreeWeapon(){return demolition.holster();},
    setFreeWeapon(weapon:'rocket'|'gatling'){return demolition.setWeapon(weapon);},
    fireFreeWeapon(){return demolition.fire();},
    get freeWeaponState(){return demolition.state;},
    startDormGatling(){return dormGatling.start();},
    cancelDormGatling(){return dormGatling.cancel();},
    fireDormGatling(){return dormGatling.fire();},
    get dormGatlingState(){return dormGatling.state;},
    startThiefFlight(id='afei'){lunchTheft.cancel();flightArenaActive=false;thiefFlight.start(id);return thiefFlight.selected;},
    cancelThiefFlight(){thiefFlight.stop();},
    toggleThiefFlight(){return thiefFlight.toggle();},
    setThiefFlightStatus(makeThief:boolean){return thiefFlight.setThiefStatus(makeThief);},
    selectThiefFlightCharacter(id:string){return thiefFlight.selectCharacter(id);},
    resetThiefFlight(){thiefFlight.reset();},
    advanceThiefFlight(dt:number,dx:number,dz:number,syncPose:(x:number,z:number,lift:number)=>void){return thiefFlight.advanceInput(dt,dx,dz,syncPose);},
    get thiefFlight(){return thiefFlight;},
    previewSprintRace(){sprint.preview();student.group.visible=false;},
    startSprintRace(){sprint.start();student.group.visible=false;},
    cancelSprintRace(){sprint.cancel();sprint.setBoost(false);student.group.visible=true;},
    setSprintBoost(active:boolean){sprint.setBoost(active);},
    selectSprintRunner(lane:number){return sprint.selectRunner(lane);},
    cycleSprintView(){return sprint.cycleView();},
    get sprintView(){return sprint.view;},
    throwSnowball(){
      const thrown=snowball.throwSnowball(playerHeading,feet);
      if(thrown)snowballThrowTime=.48;
      return thrown;
    },
    reloadSnowballs(){return snowball.reload();},
    picked(ray:T.Raycaster){
      if(activity==='cat')return cats.picked(ray);
      if(activity==='security')return access.picked(ray);
      if(activity==='friend')return friends.picked(ray);
      if(activity==='shuttle')return fleet.picked(ray);
      if(activity==='christmas')return christmasGifts.picked(ray);
      if(activity==='life-tea'||activity==='life-fruit'||activity==='life-noodle'||activity==='life-stage')return lifeStreet.picked(ray,activity);
      const target=activity==='lunch-rack'?lunchRack:activity==='thief'?thief.group:activity==='vending'?shop.group:activity==='welcome'?welcome.group:activity==='penalty'?soccer.group:activity==='basketball'?basketball.group:null;
      return !!target && !!ray.intersectObject(target,true).length;
    },
    dispose(){
      removeTrafficAgent('local-player');
      map?.dispose();student.dispose();friends.dispose();fleet.dispose();stations.dispose();christmasGifts.dispose();lifeStreet.dispose();deliveryPerson.dispose();thief.dispose();flightXiaolin.dispose();thiefFlight.dispose();welcome.dispose();shop.dispose();soccer.dispose();basketball.dispose();snowball.dispose();sprint.dispose();demolition.dispose();dormGatling.dispose();cats.dispose();access.dispose();gateSecurity.dispose();
      shadow.geometry.dispose();shadow.material.map?.dispose();shadow.material.dispose();shadeMaterial.dispose();
      treatTube.traverse(object=>{if(!(object instanceof T.Mesh))return;object.geometry.dispose();
        if(Array.isArray(object.material))object.material.forEach(material=>material.dispose());else object.material.dispose();});
      for(const model of Object.values(vehicles))model?.dispose();
      lamp.dispose();light.dispose();
      const rackGeometries=new Set<T.BufferGeometry>(),rackMaterials=new Set<T.Material>();
      lunchRack.traverse(object=>{
        if(!(object instanceof T.Mesh))return;
        rackGeometries.add(object.geometry);
        if(Array.isArray(object.material))object.material.forEach(material=>rackMaterials.add(material));
        else rackMaterials.add(object.material);
      });
      rackGeometries.forEach(geometry=>geometry.dispose());rackMaterials.forEach(material=>material.dispose());
      satchel.material.dispose();satchelPatch.material.dispose();foodBag.material.dispose();foodHandles.material.dispose();
      group.clear();
    }
  };
}
