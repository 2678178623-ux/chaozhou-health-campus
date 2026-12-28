// @vitest-environment happy-dom
import { afterAll, describe, expect, it } from 'vitest';
import * as T from 'three';
import { createCampus } from '../src/campus';
import { buildings } from '../src/data';
import { FreeView } from '../src/free-view';
import { vendingPosition } from '../src/vending';
import { securityGuardPosition, stoneGateBarrierPosition, stoneGateDoorPosition, stoneGateGuardPosition } from '../src/campus-access';
import { arrival, nearestWalkPlace, walkPlaces } from '../src/walk-places';
import { createWalkScene, entranceObstacles, pavingHeight } from '../src/walk-scene';

const campus = createCampus(buildings);
campus.group.updateMatrixWorld(true);
const blockers = buildings.filter(b => !['gate','stadium','courts'].includes(b.kind)).map(b =>
  new T.Box3().setFromObject(campus.buildingObjects.get(b.id)!).expandByScalar(.7));
blockers.push(...entranceObstacles());
const scene = createWalkScene([], blockers, pavingHeight, false);
afterAll(() => {scene.dispose();campus.dispose();});

function arrive(id:string, aspect:number, first=false) {
  scene.start();
  if(first) scene.changeView();
  const camera=new T.PerspectiveCamera(first?65:58,aspect,.13,5500);
  const pose=new FreeView(arrival(id,()=>true),'walk',pavingHeight).pose;
  const frame=scene.step(pose,camera,.016,1,0)!;
  camera.position.fromArray(frame.position);
  camera.lookAt(...frame.target);
  camera.updateMatrixWorld();
  scene.group.updateMatrixWorld(true);
  return camera;
}

describe('walk arrivals and direct interaction',()=>{
  it('moves to an over-shoulder framing while aiming a demolition weapon',()=>{
    const isolated=createWalkScene([],[],pavingHeight,false);
    const pose=new FreeView(arrival('main-gate',()=>true),'walk',pavingHeight).pose;
    const camera=new T.PerspectiveCamera(58,16/9,.13,5500);
    isolated.start();
    let ordinary=isolated.step(pose,camera,.1,1,0)!;
    for(let i=0;i<8;i++)ordinary=isolated.step(pose,camera,.1,1+i*.1,0)!;
    isolated.startDemolition();
    let armed=isolated.step(pose,camera,.1,2,0)!;
    for(let i=0;i<8;i++)armed=isolated.step(pose,camera,.1,2+i*.1,0)!;
    expect(new T.Vector3(...armed.position).distanceTo(new T.Vector3(...ordinary.position))).toBeGreaterThan(.5);
    isolated.dispose();
  });

  it('mounts demolition weapons beside the hand without inheriting the tiny hand-mesh scale',()=>{
    const isolated=createWalkScene([],[],pavingHeight,false);
    const pose=new FreeView(arrival('main-gate',()=>true),'walk',pavingHeight).pose;
    const camera=new T.PerspectiveCamera(58,16/9,.13,5500);
    isolated.start();
    isolated.startDemolition();
    isolated.step(pose,camera,.016,1,0);
    const weapon=isolated.group.getObjectByName('campus-demolition-weapon')!;
    const bounds=new T.Box3().setFromObject(weapon);
    expect(weapon.parent?.name).toBe('right-hand-weapon-anchor');
    expect(bounds.getSize(new T.Vector3()).z).toBeGreaterThan(1);
    isolated.dispose();
  });

  it('turns the character to face the demolition aim direction',()=>{
    const isolated=createWalkScene([],[],pavingHeight,false);
    const pose=new FreeView(arrival('main-gate',()=>true),'walk',pavingHeight).pose;
    const camera=new T.PerspectiveCamera(58,16/9,.13,5500);
    isolated.start();
    isolated.startDemolition();
    const frame=isolated.step(pose,camera,.016,1,0)!;
    const player=isolated.group.getObjectByName('student-player')!;
    const playerForward=new T.Vector3(0,0,1).applyQuaternion(player.getWorldQuaternion(new T.Quaternion()));
    const aimDirection=new T.Vector3(...frame.target).sub(new T.Vector3(...frame.position));
    aimDirection.y=0;
    aimDirection.normalize();
    expect(playerForward.dot(aimDirection)).toBeGreaterThan(.98);
    isolated.dispose();
  });

  it('places an outdoor meal rack beside dorm four and starts the lunch theft chase there',()=>{
    const rack=scene.group.getObjectByName('dorm-lunch-rack');
    expect(rack).toBeDefined();
    expect(rack?.getObjectByName('facade-lettering')?.userData.text).toBe('宿舍外卖架');
    const camera=arrive('dorm-4',16/9);
    expect(scene.activity).toBe('lunch-rack');

    scene.startLunchTheft();
    const pose=new FreeView(arrival('dorm-4',()=>true),'walk',pavingHeight).pose;
    scene.step(pose,camera,3.016,5,0);
    expect(scene.lunchTheft).toMatchObject({ phase: 'chasing', foodTaken: true });
    expect(scene.group.getObjectByName('lunch-thief')?.visible).toBe(true);

    const thief=scene.lunchTheft.thief;
    document.body.insertAdjacentHTML('beforeend','<dialog open></dialog>');
    scene.step({position:[thief.x,2.2,thief.z],target:[thief.x+1,2.2,thief.z]},camera,0,20,0);
    expect(scene.lunchTheft.elapsed).toBeCloseTo(4);
    expect(scene.activity).toBe('thief');
    expect(scene.captureLunchThief().phase).toBe('caught');
    document.querySelector('dialog')?.remove();
    scene.cancelLunchTheft();
  });

  it('releases the meal rack meshes and materials once',()=>{
    const isolated=createWalkScene([],blockers,pavingHeight,false);
    const rack=isolated.group.getObjectByName('dorm-lunch-rack')!;
    const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>();
    rack.traverse(object=>{
      if(!(object instanceof T.Mesh))return;
      geometries.add(object.geometry);
      if(Array.isArray(object.material))object.material.forEach(material=>materials.add(material));
      else materials.add(object.material);
    });
    const geometryReleases=[...geometries].map(geometry=>{let count=0;geometry.addEventListener('dispose',()=>count++);return()=>count;});
    const materialReleases=[...materials].map(material=>{let count=0;material.addEventListener('dispose',()=>count++);return()=>count;});
    isolated.dispose();
    expect(geometryReleases.map(count=>count())).toEqual(geometryReleases.map(()=>1));
    expect(materialReleases.map(count=>count())).toEqual(materialReleases.map(()=>1));
  });

  it('animates the courier placing lunch and the thief reaching before running off',()=>{
    const camera=arrive('dorm-4',16/9);
    const pose=new FreeView(arrival('dorm-4',()=>true),'walk',pavingHeight).pose;
    scene.startLunchTheft();
    scene.step(pose,camera,0,2.2,0);
    expect(scene.lunchTheft).toMatchObject({phase:'delivery',mealPlaced:false});
    expect(scene.group.getObjectByName('lunch-delivery-npc')?.visible).toBe(true);
    expect(scene.group.getObjectByName('lunch-delivery-bag')?.visible).toBe(true);

    scene.step(pose,camera,0,3.5,0);
    expect(scene.lunchTheft).toMatchObject({phase:'waiting',mealPlaced:true});
    expect(scene.group.getObjectByName('lunch-delivery-npc')?.visible).toBe(false);
    expect(scene.group.getObjectByName('dorm-lunch-rack')?.children.some(item=>item instanceof T.Group&&item.visible)).toBe(true);

    scene.step(pose,camera,0,4.6,0);
    expect(scene.lunchTheft).toMatchObject({phase:'stealing',thiefAction:'steal',foodTaken:false});
    const thief=scene.group.getObjectByName('lunch-thief')!;
    expect(thief.visible).toBe(true);
    expect(thief.getObjectByName('right-arm')!.rotation.x).toBeLessThan(-.5);

    scene.step(pose,camera,0,5.1,0);
    expect(scene.lunchTheft).toMatchObject({phase:'chasing',thiefAction:'run',foodTaken:true});
    expect(scene.group.getObjectByName('lunch-thief-food')?.visible).toBe(true);
    scene.cancelLunchTheft();
  });

  it('shows the player hands in first-person walking while hiding the head and torso',()=>{
    const camera=arrive('dorm-4',16/9,true);
    const player=scene.group.getObjectByName('student-player')!;
    const torso=player.getObjectByName('jacket')!;
    const head=player.getObjectByName('head')!;
    const rightHand=player.getObjectByName('right-hand')!;
    expect(scene.firstPerson).toBe(true);
    expect(player.visible).toBe(true);
    expect(torso.layers.test(new T.PerspectiveCamera().layers)).toBe(false);
    expect(head.visible).toBe(false);
    expect(rightHand.visible).toBe(true);
    expect(player.getObjectByName('left-thigh')!.visible).toBe(false);
    expect(player.getObjectByName('right-thigh')!.visible).toBe(false);
    for(const name of ['right-hand','left-hand']){
      const bounds=new T.Box3().setFromObject(player.getObjectByName(name)!);
      const corners=[];
      for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z])
        corners.push(new T.Vector3(x,y,z).project(camera));
      expect(corners.some(point=>point.x>=-1&&point.x<=1&&point.y>=-1&&point.y<=1&&point.z>=-1&&point.z<=1),name).toBe(true);
    }
  });

  it('shows the bars and hands in first person and restores the avatar on foot',()=>{
    const camera=arrive('stadium',16/9);
    const v=new FreeView(arrival('stadium',()=>true),'walk',pavingHeight);
    const tick=()=>scene.step(v.pose,camera,.016,1,1,v.ride);
    const rider=scene.group.getObjectByName('student-player')!;
    const chest=rider.getObjectByName('jacket')!;
    v.toggleRide();tick();
    const bike=scene.group.getObjectByName('electric-scooter')!;
    expect(bike.visible).toBe(true);
    expect(rider.getObjectByName('ride-helmet')).toBeDefined();
    scene.changeView();tick();
    expect(chest.layers.test(camera.layers)).toBe(false);
    const hand=rider.getObjectByName('right-hand')!;
    expect(hand.layers.test(camera.layers)).toBe(true);
    hand.traverseAncestors(parent=>expect(parent.visible).toBe(true));
    expect(rider.getObjectByName('head')!.visible).toBe(false);
    scene.changeView();v.toggleRide();tick();
    expect(bike.visible).toBe(false);
    expect(rider.getObjectByName('ride-helmet')).toBeUndefined();
    expect(rider.getObjectByName('head')!.visible).toBe(true);
    expect(chest.layers.test(camera.layers)).toBe(true);
  });
  it('keeps first-person look and cabin movement responsive during a shuttle ride',()=>{
    const isolated=createWalkScene([],[],pavingHeight,false);
    const view=new FreeView(arrival('main-gate',()=>true),'walk',pavingHeight);
    const camera=new T.PerspectiveCamera(65,16/9,.13,5500);
    isolated.start();
    isolated.changeView();
    isolated.step(view.pose,camera,.05,1,0);
    expect(isolated.boardShuttle()).toBe(true);
    for(let i=0;i<160&&!isolated.shuttleAboard;i++)isolated.step(view.pose,camera,.05,1+i*.05,0);
    expect(isolated.shuttleAboard).toBe(true);
    for(let i=0;i<20;i++)isolated.step(view.pose,camera,.05,9+i*.05,0);

    const beforeLook=isolated.step(view.pose,camera,.05,10,0)!;
    view.look(-.55,.12);
    const afterLook=isolated.step(view.pose,camera,.05,10.05,0)!;
    const beforeHeading=Math.atan2(beforeLook.target[0]-beforeLook.position[0],beforeLook.target[2]-beforeLook.position[2]);
    const afterHeading=Math.atan2(afterLook.target[0]-afterLook.position[0],afterLook.target[2]-afterLook.position[2]);
    expect(Math.abs(Math.atan2(Math.sin(afterHeading-beforeHeading),Math.cos(afterHeading-beforeHeading)))).toBeGreaterThan(.4);

    view.move({forward:1,right:0,up:0},.1);
    const afterMove=isolated.step(view.pose,camera,.05,10.1,0)!;
    expect(Math.hypot(afterMove.position[0]-afterLook.position[0],afterMove.position[2]-afterLook.position[2])).toBeGreaterThan(.1);
    let previous=afterMove, largestStep=0;
    for(let i=0;i<24;i++){
      const next=isolated.step(view.pose,camera,.05,10.15+i*.05,0)!;
      largestStep=Math.max(largestStep,Math.hypot(next.position[0]-previous.position[0],next.position[2]-previous.position[2]));
      previous=next;
    }
    expect(largestStep).toBeLessThan(1.2);
    isolated.dispose();
  });
  it('also accepts a tap on the ball at the stadium',()=>{
    const camera=arrive('stadium',16/9);
    const ball=scene.group.getObjectByName('penalty-ball')!;
    expect(scene.activity).toBe('penalty');
    const direction=ball.getWorldPosition(new T.Vector3()).sub(camera.position).normalize();
    expect(scene.picked(new T.Raycaster(camera.position,direction))).toBe(true);
  });
  it('opens the entry barrier and canteen sensor door automatically without replacing nearby activities',()=>{
    arrive('main-gate',16/9);
    expect(scene.activity).toBe('welcome');
    expect(scene.access.barrierOpen).toBeGreaterThan(0);
    arrive('canteen-1',16/9);
    expect(scene.activity).toBe('vending');
    expect(scene.access.doorOpen).toBeGreaterThan(0);
  });
  it('opens the stone-gate barrier and sensor door while keeping the new guard interactive',()=>{
    arrive('gate',16/9);
    expect(scene.activity).toBe('welcome');
    expect(scene.access.stoneBarrierOpen).toBeGreaterThan(0);
    expect(scene.access.stoneDoorOpen).toBeGreaterThan(0);

    scene.start();
    const [x,,z]=stoneGateGuardPosition;
    const camera=new T.PerspectiveCamera(58,16/9,.13,5500);
    const pose={position:[x,2.2,z] as [number,number,number],target:[x,2.2,z+8] as [number,number,number]};
    scene.step(pose,camera,.016,2,0);
    expect(scene.activity).toBe('security');
    expect(scene.group.getObjectByName('campus-security-guard-stone-gate')).toBeDefined();
  });
  it('offers the security guard as a separate interaction at the main entrance',()=>{
    scene.start();
    const [x,,z]=securityGuardPosition;
    const camera=new T.PerspectiveCamera(58,16/9,.13,5500);
    const pose={position:[x,2.2,z] as [number,number,number],target:[x+8,2.2,z] as [number,number,number]};
    scene.step(pose,camera,.016,1,0);
    expect(scene.activity).toBe('security');
    scene.group.updateMatrixWorld(true);
    const head=scene.group.getObjectByName('guard-head')!;
    const point=head.getWorldPosition(new T.Vector3());
    expect(scene.picked(new T.Raycaster(point.clone().add(new T.Vector3(3,0,0)),new T.Vector3(-1,0,0)))).toBe(true);
  });
  it('places every handbook destination on a clear approach to the selected place',()=>{
    expect(new Set(walkPlaces.map(p=>p.id))).toEqual(new Set([...buildings.map(b=>b.id),'hill','badminton-court']));
    for(const {start:[x,,z],id} of walkPlaces){
      expect(nearestWalkPlace(x,z).place.id).toBe(id);
      expect(blockers.some(b=>b.containsPoint(new T.Vector3(x,0,z))),id).toBe(false);
    }
  });
  for (const aspect of [390/844,16/9]) for (const first of [false,true]){
    const mode=(first?'eye':'follow')+' '+aspect.toFixed(2);
    it.each(['main-gate','gate'])('supports clicking both volunteers at %s in '+mode, id=>{
      const camera=arrive(id,aspect,first);
      expect(scene.activity).toBe('welcome');
      const stall=scene.group.getObjectByName('welcome-'+id)!;
      for(const role of ['senior-girl','senior-boy']){
        const greeter=stall.getObjectByName('welcome-'+role)!;
        const head=greeter.localToWorld(new T.Vector3(0,1.7,0));
        expect(Math.abs(head.clone().project(camera).x)).toBeLessThan(.95);
        const ray=new T.Raycaster(camera.position,head.sub(camera.position).normalize());
        expect(scene.picked(ray)).toBe(true);
        expect(ray.intersectObject(greeter).length).toBeGreaterThan(0);
      }
    });
    it('keeps the canteen shelves visible, clear of trees and selectable in '+mode, ()=>{
      const camera=arrive('canteen-1',aspect,first);
      expect(scene.activity).toBe('vending');
      const trunks=campus.group.getObjectByName('tree-trunks')!;
      for(const dx of [-.82,0,.82]) for(const dy of [.8,2.2]){
        const shelf=new T.Vector3(...vendingPosition).add(new T.Vector3(dx,dy,.53));
        expect(Math.abs(shelf.clone().project(camera).x)).toBeLessThan(.93);
        const dir=shelf.sub(camera.position);
        const ray=new T.Raycaster(camera.position,dir.clone().normalize(),0,dir.length()+.25);
        expect(ray.intersectObject(trunks)).toHaveLength(0);
        expect(scene.picked(ray)).toBe(true);
      }
    });
  }
it('skips a blocker the pivot stands inside instead of collapsing the camera onto the player',()=>{
    const pose0=arrival('stadium',()=>true);
    const [px,,pz]=pose0.position;
    const around=[new T.Box3(new T.Vector3(px-6,0,pz-6),new T.Vector3(px+6,20,pz+6))];
    const s=createWalkScene([],around,pavingHeight,false);
    s.start();
    const camera=new T.PerspectiveCamera(58,16/9,.13,5500);
    const v=new FreeView(arrival('stadium',()=>true),'walk',pavingHeight);
    const frame=s.step(v.pose,camera,.016,1,0)!;
    const dist=new T.Vector3(...frame.position).distanceTo(new T.Vector3(px,3.94,pz));
    expect(dist).toBeGreaterThan(4);
    s.dispose();
  });
  it('hides the scooter cowl when a wall squeezes the chase camera into the rider view',()=>{
    // 遮挡盒在后，骑行第三人称镜头被压到 2.65 m 以内时实际视角会切成第一人称（eye = pose.position），
    // 这段同样要把整流罩 / 后视镜收起来，否则又会回到「第一人称里车头糊屏」。
    const blocks:T.Box3[]=[];
    const s=createWalkScene([],blocks,pavingHeight,false);
    s.start();
    const camera=new T.PerspectiveCamera(58,16/9,.13,5500);
    const v=new FreeView(arrival('stadium',()=>true),'walk',pavingHeight);
    const tick=()=>s.step(v.pose,camera,.016,1,1,v.ride);
    v.toggleRide();
    const first=tick()!;
    const px=v.pose.position[0], pz=v.pose.position[2];
    const dx=first.position[0]-px, dz=first.position[2]-pz, len=Math.hypot(dx,dz);
    expect(len).toBeGreaterThan(4);
    const bx=px+(dx/len)*4.5, bz=pz+(dz/len)*4.5;
    blocks.push(new T.Box3(new T.Vector3(bx-2,0,bz-2),new T.Vector3(bx+2,14,bz+2)));
    const squeezed=tick()!;
    expect(Math.hypot(squeezed.position[0]-px,squeezed.position[2]-pz)).toBeLessThan(1);
    const cowl=s.group.getObjectByName('scooter-cowl')!;
    expect(cowl.visible).toBe(false);
    expect(s.group.getObjectByName('student-player')!.getObjectByName('ride-helmet')).toBeDefined();
    blocks.length=0;
    for(let i=0;i<30;i++)tick();
    expect(cowl.visible).toBe(true);
    s.dispose();
  });
});