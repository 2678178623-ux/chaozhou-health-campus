// @vitest-environment happy-dom
import * as T from 'three';
import { describe, expect, it, vi } from 'vitest';
import { FreeView, bindFreeView } from '../src/free-view';
import { createScooter } from '../src/scooter';
import { createStudent } from '../src/student';
import type { CameraPose } from '../src/types';

const start:CameraPose={position:[0,2.2,0],target:[0,2.2,-1]};
const throttle={forward:1,right:0,up:0};
const idle={...throttle,forward:0};

describe('electric scooter handling',()=>{
  it('accelerates, coasts, brakes to a stop and turns without sliding sideways',()=>{
    const v=new FreeView(start,'walk');
    v.toggleRide();
    for(let i=0;i<30;i++)v.move(throttle,.1);
    expect(v.ride!.speed).toBeCloseTo(11.5);
    expect(v.pose.position[0]).toBe(0);
    expect(v.pose.position[2]).toBeLessThan(-20);
    v.move(idle,.1);
    expect(v.ride!.speed).toBeCloseTo(10.8);
    for(let i=0;i<10;i++)v.move(throttle,.1,true);
    expect(v.ride!.speed).toBeCloseTo(16.5);
    for(let i=0;i<6;i++)v.move({...throttle,brake:true},.1);
    expect(v.ride).toMatchObject({speed:0,braking:true});
    const stopped=v.pose.position;
    v.move({...throttle,brake:true},.1);
    expect(v.ride!.distance).toBe(0);
    for(let i=0;i<6;i++)v.move({...idle,right:1},.1);
    expect(v.pose.position).toEqual(stopped);
    expect(v.ride!.heading).toBeGreaterThan(.8);
    v.move(throttle,.1);
    expect(v.pose.position[0]).toBeGreaterThan(0);
    v.toggleRide();
    expect(v.ride).toBeNull();
    const fly=new FreeView(start,'fly');
    fly.toggleRide();
    expect(fly.ride).toBeNull();
  });

  it('keeps the front of the vehicle out of walls and allows backing away',()=>{
    const v=new FreeView(start,'walk',(_,z)=>-z*.1,(_,to)=>to[2]>=-6);
    v.toggleRide();
    for(let i=0;i<20;i++)v.move(throttle,.1,true);
    expect(v.ride!.speed).toBe(0);
    const z=v.pose.position[2];
    expect(z).toBeGreaterThan(-5);
    expect(z).toBeLessThan(-3);
    expect(v.pose.position[1]).toBeCloseTo(2.2-z*.1);
    for(let i=0;i<6;i++)v.move({...idle,forward:-1},.1);
    expect(v.pose.position[2]).toBeGreaterThan(z);
    expect(v.ride!.distance).toBeLessThan(0);
  });

  it('loses momentum on focus loss, releases the brake and clears riding on teleport',()=>{
    document.body.innerHTML='<canvas tabindex="0"></canvas><div id="pad"><button data-free-move="brake"></button></div>';
    const surface=document.querySelector('canvas')!,pad=document.querySelector<HTMLElement>('#pad')!;
    const control=bindFreeView(surface,pad,()=>{});
    control.enter(start,'walk');control.toggleRide();
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW'}));
    control.update(.1);
    expect(control.ride!.speed).toBeGreaterThan(0);
    window.dispatchEvent(new Event('blur'));control.update(.1);
    expect(control.ride!.speed).toBe(0);
    pad.querySelector('button')!.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:11}));
    control.update(.1);expect(control.ride!.braking).toBe(true);
    window.dispatchEvent(new PointerEvent('pointercancel',{pointerId:11}));
    control.update(.1);expect(control.ride!.braking).toBe(false);
    control.enter(start,'walk');expect(control.ride).toBeNull();
    control.dispose();document.body.replaceChildren();
  });
});

describe('rider and chassis',()=>{
  it('links both wheels to travel, steers the fork, lights the brake and disposes shared geometry once',()=>{
    const scooter=createScooter(false);
    const rear=scooter.group.getObjectByName('scooter-rear-wheel') as T.Mesh;
    const front=scooter.group.getObjectByName('scooter-front-wheel') as T.Mesh;
    const brake=scooter.group.getObjectByName('scooter-brake-light') as T.Mesh<T.BufferGeometry,T.MeshBasicMaterial>;
    const disposal=vi.fn();rear.geometry.addEventListener('dispose',disposal);
    const red=brake.material.color.r;
    scooter.update(.36,1,true,1);
    expect(rear.rotation.x).toBeCloseTo(1);
    expect(front.rotation.x).toBe(rear.rotation.x);
    expect(front.parent!.rotation.y).toBeCloseTo(-.23);
    expect(brake.material.color.r).toBeGreaterThan(red);
    scooter.update(-.36,0,false,0);
    expect(new T.Box3().setFromObject(scooter.group,true).min.y).toBeCloseTo(0,4);
    scooter.dispose();scooter.dispose();
    expect(disposal).toHaveBeenCalledTimes(1);
  });
  it('keeps the hands on the grips through turns and restores the walking pose on dismount',()=>{
    const player=createStudent('player',false);
    const root=player.group;
    const palm=root.getObjectByName('left-hand') as T.Mesh;
    const open=palm.geometry;
    for(const turn of [-1,0,1]){
      player.ride(1,turn,12,false);
      root.updateMatrixWorld(true);
      expect(root.getObjectByName('ride-helmet')).toBeDefined();
      for(const side of [-1,1]){
        const label=side>0?'left':'right';
        const grip=root.getObjectByName(label+'-hand')!.localToWorld(new T.Vector3(0,-.018,.089));
        const target=new T.Vector3(side*.46,0,0).applyAxisAngle(new T.Vector3(0,1,0),-.23*turn);
        target.add(new T.Vector3(0,1.65,.75));
        expect(grip.distanceTo(target)).toBeLessThan(.03);
        const shoe=root.getObjectByName(label+'-shoe')!;
        expect(new T.Box3().setFromObject(shoe,true).min.y).toBeCloseTo(.35,3);
      }
    }
    expect(palm.geometry).not.toBe(open);
    player.update(2,0,false);
    expect(root.getObjectByName('ride-helmet')).toBeUndefined();
    expect(palm.geometry).toBe(open);
    expect(new T.Box3().setFromObject(root,true).min.y).toBeCloseTo(0,4);
    player.dispose();
  });
});
