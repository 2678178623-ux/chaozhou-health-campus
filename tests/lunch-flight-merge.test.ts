// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { createWalkScene, pavingHeight } from '../src/walk-scene';
import { FreeView } from '../src/free-view';
import { arrival } from '../src/walk-places';

const scene = createWalkScene([], [], pavingHeight, false);
const camera = new T.PerspectiveCamera(58, 16 / 9, .13, 5500);
const step = (dt: number, time: number, at?: { x: number; z: number }) => scene.step(
  at
    ? new FreeView({ position: [at.x, 2.2, at.z], target: [at.x + 1, 2.2, at.z] }, 'walk', pavingHeight).pose
    : new FreeView(arrival('dorm-4', () => true), 'walk', pavingHeight).pose,
  camera, dt, time, 0);

describe('午饭追捕 × 会飞的小偷 · 场景接入', () => {
  it('两把武器不进入校园破坏模式也能拔出、切换、开火与收起', () => {
    expect(scene.armFreeWeapon('rocket')).toMatchObject({ active: false, freeCarry: true, armed: true, weapon: 'rocket' });
    expect(scene.setFreeWeapon('gatling')).toMatchObject({ active: false, weapon: 'gatling', fireInterval: .115 });
    expect(scene.freeWeaponState.freeCarry).toBe(true);
    expect(scene.group.getObjectByName('campus-demolition-weapon')?.visible).toBe(true);
    expect(scene.holsterFreeWeapon()).toMatchObject({ armed: false, freeCarry: false });
    expect(scene.group.getObjectByName('campus-demolition-weapon')?.visible).toBe(false);
  });

  it('合并模式启动后偷外卖者起飞，场地与翅膀同步显示', () => {
    scene.cancelLunchTheft();
    scene.startMergedLunchTheft();
    expect(scene.flightArenaActive).toBe(true);
    expect(scene.lunchTheft).toMatchObject({ flightEnabled: true, thiefFlight: 'grounded' });
    expect(scene.group.getObjectByName('thief-flight-arena')?.visible).toBe(true);
    step(.05, 5);
    for (let i = 1; i <= 12; i++) step(.05, 5 + i * .05);
    const state = scene.lunchTheft;
    expect(state).toMatchObject({ phase: 'chasing', thiefFlight: 'flying', thiefAltitude: 2.6, judgedThief: true });
    const thief = scene.group.getObjectByName('lunch-thief')!;
    expect(thief.visible).toBe(true);
    expect(thief.position.y).toBeGreaterThan(2);
    expect(thief.getObjectByName('thief-flight-wings')?.visible).toBe(true);
  });

  it('空中抓不到，武器击落后迫降才能完成追捕', () => {
    const state = scene.lunchTheft;
    expect(scene.captureLunchThief().phase).toBe('chasing');
    const thief = scene.group.getObjectByName('lunch-thief')!;
    expect(scene.hitLunchThiefByWeapon(1)).toMatchObject({ thiefHp: 2 });
    expect(scene.hitLunchThiefByWeapon(1)).toMatchObject({ thiefHp: 1 });
    expect(scene.hitLunchThiefByWeapon(1)).toMatchObject({ thiefHp: 0, thiefDowned: true, thiefFlight: 'landing' });
    for (let i = 0; i < 12; i++) step(.05, 6.6 + i * .05);
    expect(scene.lunchTheft).toMatchObject({ thiefFlight: 'grounded', thiefAltitude: 0 });
    const grounded = scene.lunchTheft;
    step(.05, 7.3, { x: grounded.thief.x, z: grounded.thief.z - 1 });
    expect(scene.captureLunchThief().phase).toBe('caught');
    expect(state.phase).toBe('chasing'); // 快照不随状态变化，report 每帧生成新对象
  });

  it('结束合并模式后场地隐藏且飞行规则复位', () => {
    scene.cancelLunchTheft();
    expect(scene.flightArenaActive).toBe(false);
    expect(scene.lunchTheft).toMatchObject({ phase: 'idle', flightEnabled: false, thiefAltitude: 0, thiefHp: 3 });
    expect(scene.group.getObjectByName('thief-flight-arena')?.visible).toBe(false);
    scene.dispose();
  });
});
