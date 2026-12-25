import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createStudent } from '../src/student';

function vertexBounds(root: THREE.Object3D) {
  root.updateWorldMatrix(true, true);
  return new THREE.Box3().setFromObject(root, true);
}

describe('articulated students', () => {
  it.each(['player', 'senior-boy', 'senior-girl'] as const)('builds a grounded, forward-facing %s at pedestrian scale', variant => {
    const student = createStudent(variant, false);
    const { group } = student;
    const bounds = vertexBounds(group);
    expect(bounds.min.y).toBeCloseTo(0);
    expect(bounds.max.y).toBeGreaterThan(2.52);
    expect(bounds.max.y).toBeLessThan(2.57);
    const shoe = vertexBounds(group.getObjectByName('right-shoe')!);
    expect(shoe.max.z).toBeGreaterThan(-shoe.min.z + .12);
    expect(bounds.min.z < -.45).toBe(variant === 'player');
    expect(!!group.getObjectByName('ponytail')).toBe(variant === 'senior-girl');

    const materials = new Set<THREE.Material>(), meshes: THREE.Mesh[] = [];
    let triangles = 0;
    group.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      meshes.push(object);
      materials.add(object.material);
      triangles += object.geometry.index!.count / 3;
      const {position, normal, color} = object.geometry.attributes;
      expect(position.count).toEqual(normal.count);
      expect(position.count).toEqual(color.count);
      for (const attr of [position, normal, color]) expect(attr.array.every(Number.isFinite)).toBe(true);
    });
    expect(meshes.length).toBeLessThanOrEqual(15);
    expect(materials.size).toBe(1);
    expect(triangles).toBeLessThan(15000);
    const released = vi.fn();
    for (const mesh of meshes) mesh.geometry.addEventListener('dispose', released);
    materials.forEach(m => m.addEventListener('dispose', released));
    student.dispose();
    student.dispose();
    student.update(1, 1, true);
    expect(released).toHaveBeenCalledTimes(meshes.length + 1);
    expect(group.children).toHaveLength(0);
  });

  it.each([.55, 1])('alternates foot contact without letting a planted shoe slide below the floor at speed %s', speed => {
    const { group, update, dispose } = createStudent('player', false);
    const shoes = ['left-shoe', 'right-shoe'].map(name => group.getObjectByName(name)!);
    const raised = [0, 0];
    for (let frame = 0; frame < 64; frame++) {
      update(frame / 60, speed, false);
      const bases = shoes.map(shoe => vertexBounds(shoe).min.y);
      expect(Math.min(...bases)).toBeCloseTo(0, 5);
      bases.forEach((value, i) => { raised[i] = Math.max(raised[i], value); });
    }
    expect(Math.min(...raised)).toBeGreaterThan(speed === 1 ? .17 : .05);
    update(2, 0, false);
    for (const shoe of shoes) expect(vertexBounds(shoe).min.y).toBeCloseTo(0, 5);
    dispose();
  });

  it('waves above shoulder height and preserves the world placement supplied by the scene', () => {
    const { group, update, dispose } = createStudent('senior-girl', false);
    group.position.set(22, 0, -9);
    group.rotation.y = Math.PI / 2;
    const hand = group.getObjectByName('right-hand')!;
    const low = vertexBounds(hand).max.y;
    update(.28, 0, true);
    expect(vertexBounds(hand).max.y).toBeGreaterThan(low + 1);
    const a = hand.getWorldPosition(new THREE.Vector3());
    update(.8, 0, true);
    expect(a.distanceTo(hand.getWorldPosition(new THREE.Vector3()))).toBeGreaterThan(.12);
    expect(vertexBounds(group).max.y).toBeLessThan(2.65);
    expect(group.position.toArray()).toEqual([22, 0, -9]);
    expect(group.rotation.y).toBe(Math.PI / 2);
    dispose();
  });

  it('cocks the right leg, contacts the ball at 0.17 s and recovers with the left foot planted', () => {
    const { group, update, dispose } = createStudent('player', false);
    const right = group.getObjectByName('right-shoe')!;
    const left = group.getObjectByName('left-shoe')!;
    const rest = vertexBounds(right);
    const support = left.getWorldPosition(new THREE.Vector3());
    for (let i = 0; i <= 55; i++) {
      update(i/100, 0, false, 0, i/55);
      const shoe = vertexBounds(right);
      expect(shoe.min.y).toBeGreaterThan(-1e-5);
      expect(vertexBounds(left).min.y).toBeCloseTo(0, 5);
      expect(left.getWorldPosition(new THREE.Vector3()).distanceTo(support)).toBeLessThan(1e-5);
      if (i === 8) expect(shoe.max.z).toBeLessThan(0);
      if (i === 17) {
        const ball = new THREE.Vector3(0, .23, 1);
        expect(shoe.distanceToPoint(ball)).toBeCloseTo(.23, 2);
      }
      if (i === 25) expect(shoe.max.z).toBeGreaterThan(1.2);
      if (i === 55) expect(shoe.equals(rest)).toBe(true);
    }
    dispose();
  });

  it('tucks the legs and spreads both arms in the air without reapplying the scene jump height', () => {
    const { group, update, dispose } = createStudent('player', false);
    const right = group.getObjectByName('right-shoe')!;
    const left = group.getObjectByName('left-shoe')!;
    group.position.set(3, 1.16, 7);
    update(.37, .7, false, 1.16);
    expect(group.position.toArray()).toEqual([3, 1.16, 7]);
    const planted = vertexBounds(left);
    expect(planted.min.y).toBeGreaterThan(1.26);
    expect(planted.min.y).toBeLessThan(1.65);
    expect(vertexBounds(right).min.y).toBeGreaterThan(planted.min.y + .15);
    expect(vertexBounds(group).getSize(new THREE.Vector3()).x).toBeGreaterThan(1.45);
    group.position.y = 0;
    update(.74, 0, false);
    for (const foot of [left, right]) expect(vertexBounds(foot).min.y).toBeCloseTo(0, 5);
    dispose();
  });

  it('keeps a still pose with reduced motion, including a stationary greeting', () => {
    const { group, update, dispose } = createStudent('senior-girl', true);
    function pose() {
      group.updateMatrixWorld(true);
      const transforms: number[][] = [];
      group.traverse(node => transforms.push(node.matrixWorld.toArray()));
      return transforms;
    }
    const neutral = pose();
    update(.3, 1, false, 1.15, .31);
    expect(pose()).toEqual(neutral);
    update(.6, 0, true);
    const greeting = pose();
    expect(greeting).not.toEqual(neutral);
    update(100, 1, true);
    expect(pose()).toEqual(greeting);
    dispose();
  });

  it('animates a low reach for the meal rack and raises both hands when caught',()=>{
    const {group,update,dispose}=createStudent('senior-boy',false);
    const rightArm=group.getObjectByName('right-arm')!;
    const leftArm=group.getObjectByName('left-arm')!;
    update(0,0,false);
    const neutral={right:rightArm.rotation.clone(),left:leftArm.rotation.clone()};

    update(.4,0,false,0,0,'place',1);
    expect(rightArm.rotation.x).toBeLessThan(neutral.right.x-.5);
    expect(rightArm.rotation.z).not.toBeCloseTo(neutral.right.z);
    update(.8,0,false,0,0,'surrender',1);
    expect(Math.abs(rightArm.rotation.z)).toBeGreaterThan(2);
    expect(Math.abs(leftArm.rotation.z)).toBeGreaterThan(2);
    dispose();
  });

  it.each([390/844,16/9])('keeps both palms in the lower first-person view at aspect %s',(aspect)=>{
    const {group,update,dispose}=createStudent('player',false);
    const camera=new THREE.PerspectiveCamera(65,aspect,.13,100);
    camera.position.set(0,2.2,0);
    camera.lookAt(0,2.2,10);
    camera.updateMatrixWorld();
    update(.2,.35,false,0,0,'first-person',1);
    group.updateMatrixWorld(true);
    const projectedCenters:THREE.Vector3[]=[];
    for(const name of ['right-hand','left-hand']){
      const bounds=new THREE.Box3().setFromObject(group.getObjectByName(name)!);
      projectedCenters.push(bounds.getCenter(new THREE.Vector3()).project(camera));
      const corners=[
        new THREE.Vector3(bounds.min.x,bounds.min.y,bounds.min.z),
        new THREE.Vector3(bounds.min.x,bounds.min.y,bounds.max.z),
        new THREE.Vector3(bounds.min.x,bounds.max.y,bounds.min.z),
        new THREE.Vector3(bounds.min.x,bounds.max.y,bounds.max.z),
        new THREE.Vector3(bounds.max.x,bounds.min.y,bounds.min.z),
        new THREE.Vector3(bounds.max.x,bounds.min.y,bounds.max.z),
        new THREE.Vector3(bounds.max.x,bounds.max.y,bounds.min.z),
        new THREE.Vector3(bounds.max.x,bounds.max.y,bounds.max.z),
      ].map(point=>point.project(camera));
      expect(corners.some(point=>point.x>=-1&&point.x<=1&&point.y>=-1&&point.y<=1&&point.z>=-1&&point.z<=1),name).toBe(true);
    }
    expect(Math.abs(projectedCenters[0].x-projectedCenters[1].x)).toBeGreaterThan(.18);
    for(const center of projectedCenters)expect(center.y).toBeGreaterThan(-.9);
    dispose();
  });
});
