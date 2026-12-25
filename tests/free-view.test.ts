// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { advanceOrbitPose } from '../src/camera';
import { FreeView, bindFreeView } from '../src/free-view';
import type { CameraPose } from '../src/types';

const start: CameraPose = { position: [0, 30, 80], target: [0, 30, 0] };
describe('selected target orbit', () => {
  it('circles the exact target at fixed distance and height', () => {
    const pose = advanceOrbitPose(start, 1);
    expect(pose.target).toEqual(start.target);
    expect(pose.position[0]).toBeGreaterThan(10);
    expect(pose.position[1]).toBe(30);
    expect(new Vector3(...pose.position).distanceTo(new Vector3(...pose.target))).toBeCloseTo(80);
  });
});
describe('free outdoor camera', () => {
  it('moves relative to heading and normalizes diagonal speed', () => {
    const straight = new FreeView(start), diagonal = new FreeView(start);
    straight.move({ forward: 1, right: 0, up: 0 }, .1);
    diagonal.move({ forward: 1, right: 1, up: 0 }, .1);
    expect(straight.pose.position[2]).toBeLessThan(80);
    expect(new Vector3(...straight.pose.position).distanceTo(new Vector3(...start.position))).toBeCloseTo(new Vector3(...diagonal.pose.position).distanceTo(new Vector3(...start.position)));
    const turned = new FreeView(start);
    turned.look(-Math.PI / 2, 0);
    turned.move({ forward: 1, right: 0, up: 0 }, .1);
    expect(turned.pose.position[0]).toBeGreaterThan(0);
    expect(turned.pose.position[2]).toBeCloseTo(80);
  });
  it('keeps walking at eye height over terrain and prevents entering obstacles', () => {
    const walk = new FreeView(start, 'walk', (x) => x > 0 ? 10 : 0, (_from,to) => to[2] >= 75);
    expect(walk.pose.position[1]).toBeCloseTo(2.2);
    walk.move({forward:0,right:1,up:1}, .1);
    expect(walk.pose.position[1]).toBeCloseTo(12.2);
    for (let i=0;i<20;i++) walk.move({forward:1,right:0,up:0}, .1);
    expect(walk.pose.position[2]).toBeGreaterThanOrEqual(75);
  });
  it('limits pitch and terrain clearance without a map-edge air wall, and ignores invalid time', () => {
    const view = new FreeView({ position: [499, 4, 499], target: [499, 4, 490] }, 'fly', () => 28);
    view.look(0, 100);
    for (let i=0;i<100;i++) view.move({forward:-1,right:1,up:-1}, .1, true);
    expect(view.pose.position[0]).toBeGreaterThan(500);
    expect(view.pose.position[2]).toBeGreaterThan(500);
    expect(view.pose.position[1]).toBeGreaterThanOrEqual(31);
    expect(view.pose.position[1]).toBeLessThanOrEqual(35);
    const saved = view.pose;
    view.move({forward:1,right:0,up:0}, NaN);
    expect(view.pose).toEqual(saved);
    expect(view.pose.target.every(Number.isFinite)).toBe(true);
  });
  it('releases keyboard and touch movement on blur, cancel, UI focus and disposal', () => {
    document.body.innerHTML = '<canvas tabindex="0"></canvas><div id="pad"><button data-free-move="forward">前进</button></div><input id="search">';
    const canvas=document.querySelector('canvas')!, panel=document.querySelector<HTMLElement>('#pad')!;
    const input=bindFreeView(canvas,panel,()=>{});
    input.enter(start,'fly');
    const press = () => window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW',bubbles:true}));
    press(); input.update(.1); const moved=input.pose!;
    window.dispatchEvent(new Event('blur')); input.update(.1);
    expect(input.pose).toEqual(moved);
    canvas.focus(); press(); document.querySelector<HTMLInputElement>('#search')!.focus(); input.update(.1);
    expect(input.pose).toEqual(moved);
    const button=panel.querySelector('button')!;
    button.dispatchEvent(new PointerEvent('pointerdown',{pointerId:1,bubbles:true})); input.update(.1);
    const touched=input.pose!;
    button.dispatchEvent(new PointerEvent('pointercancel',{pointerId:1,bubbles:true})); input.update(.1);
    expect(input.pose).toEqual(touched);
    canvas.focus(); press();
    const dialog=document.createElement('dialog'); document.body.append(dialog); dialog.showModal();
    input.update(.1); const reading=input.pose!; dialog.close(); input.update(.1);
    expect(input.pose).toEqual(reading);
    input.dispose(); canvas.focus(); press(); input.update(.1);
    expect(input.pose).toBeNull();
  });
});
