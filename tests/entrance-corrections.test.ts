import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createCampus } from '../src/campus';
import { buildings } from '../src/data';

const down = (object: THREE.Object3D,x:number,z:number) => new THREE.Raycaster(new THREE.Vector3(x,50,z),new THREE.Vector3(0,-1,0)).intersectObject(object,true)[0];

describe('video-backed campus entrances',()=>{
  it('carries the existing gate lane through its threshold into the inner campus road',()=>{
    const campus=createCampus(buildings); campus.group.updateMatrixWorld(true);
    const roads=campus.group.getObjectByName('entrance-road-network')!;
    for(const [x,z] of [[-274,302],[-274,315],[-274,335],[-284,286],[-284,250],[-284,194],[-257,193]]) {
      const hit=down(roads,x,z);
      expect(hit,`continuous gate approach ${x},${z}`).toBeDefined();
      expect(hit.point.y).toBeGreaterThan(.07);
    }
    campus.dispose();
  });
  it('places the library flag dais on the convex bridge forecourt and connects the bridge to the new entrance',()=>{
    const campus=createCampus(buildings); campus.group.updateMatrixWorld(true);
    const platform=campus.group.getObjectByName('library-flag-platform');
    expect(platform).toBeDefined();
    const poles:THREE.Object3D[]=[];
    platform!.traverse(object=>{if(object.name==='library-flagpole')poles.push(object);});
    expect(poles).toHaveLength(3);
    expect(platform!.position.x).toBeGreaterThan(140);
    expect(platform!.position.z).toBe(-125);
    const network=campus.group.getObjectByName('entrance-road-network')!;
    for(const x of [224,240,270,300,320,341,360]) expect(down(network,x,-125),`bridge entrance road ${x}`).toBeDefined();
    campus.dispose();
  });
  it('adds a separate selectable formal gate with roads extending on both sides',()=>{
    const record=buildings.find(b=>b.id==='main-gate');
    expect(record).toBeDefined();
    expect(record!.planNumber).toBeUndefined();
    expect(record!.image).toBe('/media/main-gate-real.webp');
    const campus=createCampus(buildings); campus.group.updateMatrixWorld(true);
    expect(campus.buildingObjects.get('main-gate')?.getObjectByName('school-name-beam')).toBeDefined();
    const roads=campus.group.getObjectByName('entrance-road-network')!;
    for(const z of [-400,-200,0,200,275]) expect(down(roads,363,z),`gate road extension ${z}`).toBeDefined();
    campus.dispose();
  });
  it('keeps two paved passages clear of the flag dais instead of routing the bridge road through it',()=>{
    const campus=createCampus(buildings); campus.group.updateMatrixWorld(true);
    const platform=campus.group.getObjectByName('library-flag-platform')!;
    for(const name of ['library-flag-bypass-north','library-flag-bypass-south']) {
      const bypass=campus.group.getObjectByName(name);
      expect(bypass).toBeDefined();
      const points=bypass!.userData.pathPoints as [number,number,number][];
      for(let i=1;i<points.length;i++) for(let t=0;t<=1;t+=.1) {
        const p=new THREE.Vector3(...points[i-1]).lerp(new THREE.Vector3(...points[i]),t);
        expect(down(platform,p.x,p.z),`clear passage ${name} at ${p.toArray()}`).toBeUndefined();
        expect(down(bypass!,p.x,p.z),`paved bypass ${name}`).toBeDefined();
      }
    }
    campus.dispose();
  });
});
