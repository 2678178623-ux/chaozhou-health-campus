// @vitest-environment happy-dom
import { afterAll, describe, expect, it } from 'vitest';
import * as T from 'three';
import {
  createLifeStreet, LIFE_LAYOUT, LIFE_SHOW_DURATION, LIFE_SPECS, LIFE_SPOT_CANTEEN,
  lifeActivityOf, lifeSpotOf, lifeSummary, type LifeSpot,
} from '../src/life-street';
import { CANTEEN_HALLS, insideHall } from '../src/canteen-halls';
import {
  FIRST_CANTEEN_ID, FIRST_CANTEEN_MENU, FIRST_CANTEEN_NAME, FIRST_CANTEEN_NOTE, FIRST_CANTEEN_OTHER,
  firstCanteenMenuRows,
} from '../src/canteen-menu';
import {
  HUAJIE_CANTEEN_ID, HUAJIE_FEATURES, HUAJIE_NAME, HUAJIE_NOTE, HUAJIE_SLOGAN,
} from '../src/huajie-restaurant';
import { mountLifeStreetUI } from '../src/life-street-ui';
import { createWalkScene, pavingHeight } from '../src/walk-scene';
import { FreeView } from '../src/free-view';

const street = createLifeStreet(pavingHeight, false);
afterAll(() => { street.dispose(); });

function run(seconds: number, dt = .05, time0 = 100) {
  let t = time0;
  for (let elapsed = 0; elapsed < seconds; elapsed += dt) { t += dt; street.update(t, dt, 0, LIFE_LAYOUT.tea.ax, LIFE_LAYOUT.tea.az); }
  return t;
}

describe('潮卫校园生活街：食堂归属与布局', () => {
  it('creates each attraction inside its assigned canteen on the 24cm floor', () => {
    expect(LIFE_SPOT_CANTEEN).toEqual({
      tea: 'canteen-1', fruit: 'canteen-1', noodle: 'canteen-2', stage: 'canteen-2',
    });
    for (const spot of ['tea', 'fruit', 'noodle', 'stage'] as LifeSpot[]) {
      const id = LIFE_SPOT_CANTEEN[spot], p = LIFE_LAYOUT[spot];
      expect(insideHall(id, p.x, p.z, 1.5), `${spot} 应完整位于 ${id} 室内`).toBe(true);
      expect(insideHall(id, p.ax, p.az, .5), `${spot} 交互点应位于 ${id} 室内`).toBe(true);
      expect(pavingHeight(p.x, p.z)).toBeCloseTo(CANTEEN_HALLS[id].floorY);
    }
    expect(CANTEEN_HALLS['canteen-1'].entrance).toMatchObject({ x: 21, z: -187.55, facing: 'south' });
    expect(CANTEEN_HALLS['canteen-2'].entrance).toMatchObject({ x: 208.55, z: -360, facing: 'west' });
    expect(insideHall('canteen-1', 10, -190)).toBe(true);
    expect(insideHall('canteen-2', 214, -360)).toBe(true);
    expect(insideHall('canteen-1', 145, -118.8)).toBe(false);
  });

  it('keeps every actor, audience fan and guide board inside the canteen halls', () => {
    const actors = street.group.children.filter(child => child.name.startsWith('life-actor-'));
    expect(actors.length).toBeGreaterThanOrEqual(9);
    for (const actor of actors) {
      expect(insideHall('canteen-1', actor.position.x, actor.position.z) || insideHall('canteen-2', actor.position.x, actor.position.z), actor.name).toBe(true);
    }
    for (let i = 0; i < 4; i++) {
      const fan = street.group.getObjectByName(`life-fan-${i}`)!;
      expect(insideHall('canteen-2', fan.position.x, fan.position.z), fan.name).toBe(true);
    }
    for (const id of ['canteen-1', 'canteen-2'] as const) {
      const board = street.group.getObjectByName(`life-street-board-${id}`)!;
      expect(insideHall(id, board.position.x, board.position.z), board.name).toBe(true);
    }
  });

  it('builds the four attractions with their signs and indoor lighting', () => {
    const names = street.group.children.map(child => child.name);
    expect(names).toEqual(expect.arrayContaining([
      'life-tea-kiosk', 'life-fruit-cart', 'life-noodle-stall', 'life-lawn-stage',
      'life-hall-sign-canteen-1', 'life-hall-sign-canteen-2',
      'life-street-board-canteen-1', 'life-street-board-canteen-2',
    ]));
    const tea = street.group.getObjectByName('life-tea-kiosk')!;
    expect(tea.position.x).toBeCloseTo(LIFE_LAYOUT.tea.x);
    expect(tea.position.y).toBeCloseTo(pavingHeight(LIFE_LAYOUT.tea.x, LIFE_LAYOUT.tea.z));
    // happy-dom 没有 2D 画布时，Canvas 贴图（招牌/牌匾/菜单）按约定退化为不带贴图的底板。
    const has2d = !!document.createElement('canvas').getContext('2d');
    expect(tea.getObjectByName('life-awning')).toBeDefined();
    expect(tea.children.length).toBeGreaterThan(15);
    expect(!!tea.getObjectByName('life-tea-sign')).toBe(has2d);
    const stage = street.group.getObjectByName('life-lawn-stage')!;
    expect(!!stage.getObjectByName('life-stage-sign')).toBe(has2d);
    expect(stage.getObjectByName('life-stage-ring')).toBeDefined();
    expect(!!street.group.getObjectByName('life-hall-sign-canteen-1-text')).toBe(has2d);
    expect(!!street.group.getObjectByName('life-hall-sign-canteen-2-text')).toBe(has2d);
  });

  it('reports the nearest attraction around each approach point and nothing at the entrances', () => {
    expect(street.near(LIFE_LAYOUT.tea.ax, LIFE_LAYOUT.tea.az)).toBe('tea');
    expect(street.near(LIFE_LAYOUT.fruit.ax, LIFE_LAYOUT.fruit.az)).toBe('fruit');
    expect(street.near(LIFE_LAYOUT.noodle.ax, LIFE_LAYOUT.noodle.az)).toBe('noodle');
    expect(street.near(LIFE_LAYOUT.stage.ax, LIFE_LAYOUT.stage.az)).toBe('stage');
    expect(street.near(CANTEEN_HALLS['canteen-1'].entrance.x, -190)).toBeNull();
    expect(street.near(214, CANTEEN_HALLS['canteen-2'].entrance.z)).toBeNull();
    expect(street.near(145, -118.8)).toBeNull();
    expect(lifeSpotOf('life-noodle')).toBe('noodle');
    expect(lifeSpotOf('christmas')).toBeNull();
    expect(lifeActivityOf('stage')).toBe('life-stage');
  });

  it('clicks only when the ray hits the matching attraction', () => {
    const tea = street.group.getObjectByName('life-tea-kiosk')!;
    const centre = new T.Vector3();
    new T.Box3().setFromObject(tea).getCenter(centre);
    const ray = new T.Raycaster(new T.Vector3(centre.x, centre.y + 6, centre.z + 6), new T.Vector3(0, -.7, -.7).normalize());
    expect(street.picked(ray, 'life-tea')).toBe(true);
    expect(street.picked(ray, 'life-noodle')).toBe(false);
    expect(street.picked(new T.Raycaster(new T.Vector3(0, 50, 0), new T.Vector3(0, 1, 0)), 'life-stage')).toBe(false);
  });
});

describe('潮卫校园生活街：点单流程', () => {
  it('runs the tea kiosk steps: order → shake → pour → serve', () => {
    street.order('tea', { ice: ['去冰'] });
    expect(street.snapshot().tea).toMatchObject({ phase: 'running', step: 0, summary: '鸭屎香柠檬茶 · 去冰' });
    const shaker = street.group.getObjectByName('life-tea-shaker')!;
    const stream = street.group.getObjectByName('life-tea-stream')!;
    const cup = street.group.getObjectByName('life-tea-hero-cup')!;
    expect(shaker.visible).toBe(false);
    expect(stream.visible).toBe(false);
    expect(cup.visible).toBe(false);
    run(.8, .05, 100);
    expect(street.snapshot().tea.step).toBe(1);
    expect(shaker.visible).toBe(true);
    run(1.8, .05, 110);
    expect(street.snapshot().tea.step).toBe(2);
    expect(stream.visible).toBe(true);
    expect(cup.visible).toBe(true);
    run(.85, .05, 120);
    const liquid = street.group.getObjectByName('life-tea-hero-cup')!.children.find(c => c instanceof T.Mesh && c.geometry.type === 'CylinderGeometry' && (c.material as T.MeshStandardMaterial).transparent);
    expect(liquid).toBeDefined();
    expect((liquid as T.Mesh).scale.y).toBeGreaterThan(.2);
    run(1.0, .05, 130);
    expect(street.snapshot().tea.step).toBe(3);
    expect(stream.visible).toBe(false);
    expect(cup.visible).toBe(true);
    run(.85, .05, 140);
    expect(street.snapshot().tea.phase).toBe('done');
    expect(street.snapshot().tea.progress).toBe(1);
    expect(shaker.visible).toBe(false);
    expect(liquid).toBeDefined();
    expect((liquid as T.Mesh).scale.y).toBe(1);
    expect(street.snapshot().tea.summary).toBe('鸭屎香柠檬茶 · 去冰');
  });

  it('summarises noodle extras and shows the steaming bowl when served', () => {
    expect(lifeSummary('noodle', { main: ['猪杂粿条'], extra: ['加辣', '不要香菜'] })).toBe('猪杂粿条 · 加辣 · 不要香菜');
    street.order('noodle', { main: ['牛肉丸粿条'], extra: ['加辣', '不要香菜'] });
    expect(street.snapshot().noodle.summary).toBe('牛肉丸粿条 · 加辣 · 不要香菜');
    const hero = street.group.getObjectByName('life-noodle-hero')!;
    expect(hero.visible).toBe(false);
    run(2.0, .05, 200);
    expect(street.snapshot().noodle.step).toBe(1);
    run(1.2, .05, 210);
    expect(street.snapshot().noodle.step).toBe(2);
    expect(hero.visible).toBe(true);
    run(1.0, .05, 220);
    expect(street.snapshot().noodle.phase).toBe('done');
    expect(hero.scale.x).toBeGreaterThan(1.24);
    expect(hero.scale.x).toBeLessThan(1.36);
    run(1.0, .05, 230);
    expect(hero.scale.x).toBeCloseTo(1.25, 2);
  });

  it('serves fruit with the chosen fruit and resets the cart cup', () => {
    street.order('fruit', { fruit: ['甘草青芒'] });
    run(1.0, .05, 300);
    expect(street.snapshot().fruit.step).toBe(1);
    run(1.6, .05, 310);
    expect(street.snapshot().fruit.step).toBe(2);
    run(1.0, .05, 320);
    const fruit = street.snapshot().fruit;
    expect(fruit.phase).toBe('done');
    expect(fruit.summary).toBe('甘草青芒 · 现切现拌');
  });
});

describe('潮卫校园生活街：草坪音乐角', () => {
  it('ignores claps before the show and plays, finishes and resets after one', () => {
    expect(street.clap()).toBe(false);
    expect(street.cheer()).toBe(false);
    expect(street.startShow()).toBe(true);
    expect(street.startShow()).toBe(false);
    expect(street.snapshot().show).toMatchObject({ phase: 'playing', active: true });
    let t = 400;
    for (let i = 0; i < 20; i++) { t += .05; street.update(t, .05, 0, LIFE_LAYOUT.stage.ax, LIFE_LAYOUT.stage.az); }
    expect(street.clap()).toBe(true);
    expect(street.cheer()).toBe(true);
    expect(street.snapshot().show).toMatchObject({ claps: 1, cheers: 1 });
    for (let i = 0; i < Math.ceil(LIFE_SHOW_DURATION / .05) + 2; i++) { t += .05; street.update(t, .05, 0, LIFE_LAYOUT.stage.ax, LIFE_LAYOUT.stage.az); }
    expect(street.snapshot().show.phase).toBe('ending');
    for (let i = 0; i < 70; i++) { t += .05; street.update(t, .05, 0); }
    expect(street.snapshot().show.phase).toBe('idle');
    expect(street.startShow()).toBe(true);
    street.cancel();
    expect(street.snapshot().show.phase).toBe('idle');
  });

  it('exposes the three stage actions and the four stall specs to the HUD', () => {
    expect(LIFE_SPECS.tea.steps).toHaveLength(4);
    expect(LIFE_SPECS.fruit.steps).toHaveLength(3);
    expect(LIFE_SPECS.noodle.steps).toHaveLength(3);
    expect(LIFE_SPECS.stage.rows).toHaveLength(0);
  });
});

describe('第一饭堂 · 二楼美食（小红书笔记内容）', () => {
  it('keeps the five second-floor stalls from the note as first-canteen-only data', () => {
    expect(FIRST_CANTEEN_ID).toBe('canteen-1');
    expect(FIRST_CANTEEN_NAME).toBe('第一饭堂');
    expect(FIRST_CANTEEN_NOTE).toContain('只拍了二楼');
    expect(FIRST_CANTEEN_MENU.map(d => d.name)).toEqual([
      '潮州粉花甲汤', '百鱼百味', '美味拌饭', '原味汤粉王', '特色套餐',
    ]);
    const rows = firstCanteenMenuRows();
    expect(rows).toHaveLength(5);
    expect(rows[0]).toEqual(['潮州粉花甲汤', '潮汕人DNA动了']);
    for (const dish of FIRST_CANTEEN_MENU) expect(dish.desc.length).toBeGreaterThan(4);
  });

  it('puts the note menu board inside the first canteen hall', () => {
    const board = street.group.getObjectByName('life-canteen-menu-board')!;
    expect(board).toBeDefined();
    expect(insideHall('canteen-1', board.position.x, board.position.z)).toBe(true);
    expect(insideHall('canteen-2', board.position.x, board.position.z)).toBe(false);
    expect(board.children.length).toBeGreaterThan(3);
    const has2d = !!document.createElement('canvas').getContext('2d');
    expect(!!street.group.getObjectByName('life-canteen-menu-board-text')).toBe(has2d);
  });

  it('shows the note card only at the first canteen and marks panels with their canteen', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const ui = mountLifeStreetUI(root, () => street, { refocus: () => {} });
    const card = root.querySelector<HTMLElement>('.ls-canteen')!;
    ui.update(null, 10, -200);
    expect(card.hidden).toBe(false);
    expect(card.querySelectorAll('[data-ls-dish]')).toHaveLength(5);
    expect(card.textContent).toContain(FIRST_CANTEEN_NAME);
    expect(card.textContent).toContain(FIRST_CANTEEN_NOTE);
    expect(card.textContent).toContain('潮州粉花甲汤');
    expect(card.textContent).toContain(FIRST_CANTEEN_OTHER);
    const toggle = root.querySelector<HTMLButtonElement>('[data-ls-card-toggle]')!;
    toggle.click();
    expect(card.classList.contains('is-collapsed')).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    expect(card.classList.contains('is-collapsed')).toBe(false);
    ui.update(null, 145, -118.8);
    expect(card.hidden).toBe(true);
    ui.open('life-tea');
    expect(root.querySelector('[data-ls-canteen]')?.getAttribute('data-ls-canteen')).toBe('canteen-1');
    expect(root.querySelector('.ls-badge')?.textContent).toBe('第一饭堂');
    ui.open('life-noodle');
    expect(root.querySelector('[data-ls-canteen]')?.getAttribute('data-ls-canteen')).toBe('canteen-2');
    expect(root.querySelector('.ls-badge')?.textContent).toBe('第二食堂');
    ui.close();
    expect(card.hidden).toBe(true);
    ui.dispose();
    root.remove();
  });
});

describe('第二饭堂 · 华姐餐厅（实拍视频内容）', () => {
  it('keeps the video features as second-canteen-only data', () => {
    expect(HUAJIE_CANTEEN_ID).toBe('canteen-2');
    expect(HUAJIE_NAME).toBe('华姐餐厅');
    expect(HUAJIE_SLOGAN).toBe('胃满了 心就暖了');
    expect(HUAJIE_NOTE).toContain('第二饭堂');
    expect(HUAJIE_FEATURES.map(f => f.id)).toEqual(['sign', 'line', 'slogan', 'seats', 'poster', 'facade']);
    expect(HUAJIE_FEATURES.some(f => f.tag === '胃满了 心就暖了')).toBe(true);
  });

  it('builds the Huajie stall, slogan wall and seating inside the second canteen', () => {
    const restaurant = street.group.getObjectByName('life-huajie-restaurant')!;
    expect(restaurant).toBeDefined();
    for (const name of ['life-huajie-stall', 'life-huajie-slogan-wall']) {
      const part = restaurant.getObjectByName(name)!;
      expect(part, name).toBeDefined();
      expect(insideHall('canteen-2', part.position.x, part.position.z), name).toBe(true);
      expect(insideHall('canteen-1', part.position.x, part.position.z), name).toBe(false);
    }
    // 餐桌组与柱子组以世界坐标摆放子对象，逐个核对都在第二食堂室内。
    for (const name of ['life-huajie-tables', 'life-huajie-pillars']) {
      const part = restaurant.getObjectByName(name)!;
      expect(part, name).toBeDefined();
      expect(part.children.length).toBeGreaterThan(0);
      for (const child of part.children) {
        expect(insideHall('canteen-2', child.position.x, child.position.z), `${name} ${child.name || child.type}`).toBe(true);
      }
    }
    // 光盘行动竖幅按视频挂在西立面外侧，不属于室内空间。
    const poster = restaurant.getObjectByName('life-huajie-campaign-poster')!;
    expect(poster).toBeDefined();
    expect(insideHall('canteen-2', poster.position.x, poster.position.z)).toBe(false);
    const has2d = !!document.createElement('canvas').getContext('2d');
    expect(!!restaurant.getObjectByName('life-huajie-stall-sign')).toBe(has2d);
    expect(!!restaurant.getObjectByName('life-huajie-slogan-text')).toBe(has2d);
    // 新增装饰不抢占四个既有交互点的 activity。
    expect(street.near(246, -340.5)).toBeNull();
  });

  it('shows the Huajie card only at the second canteen', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const ui = mountLifeStreetUI(root, () => street, { refocus: () => {} });
    const c1 = root.querySelector<HTMLElement>('[data-ls-canteen-card="canteen-1"]')!;
    const c2 = root.querySelector<HTMLElement>('[data-ls-canteen-card="canteen-2"]')!;
    ui.update(null, 240, -354);
    expect(c1.hidden).toBe(true);
    expect(c2.hidden).toBe(false);
    expect(c2.querySelectorAll('[data-ls-dish]')).toHaveLength(6);
    expect(c2.textContent).toContain('第二饭堂 · 华姐餐厅');
    expect(c2.textContent).toContain(HUAJIE_SLOGAN);
    const toggle = c2.querySelector<HTMLButtonElement>('[data-ls-card-toggle]')!;
    toggle.click();
    expect(c2.classList.contains('is-collapsed')).toBe(true);
    ui.update(null, 10, -200);
    expect(c1.hidden).toBe(false);
    expect(c2.hidden).toBe(true);
    ui.update(null, 145, -118.8);
    expect(c1.hidden).toBe(true);
    expect(c2.hidden).toBe(true);
    ui.dispose();
    root.remove();
  });
});

describe('潮卫校园生活街：漫游浮层与场景接入', () => {
  it('opens the stall panel, applies choices and submits an order', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const ui = mountLifeStreetUI(root, () => street, { refocus: () => {} });
    ui.open('life-tea');
    expect(ui.isOpenFor('life-tea')).toBe(true);
    const chip = root.querySelector<HTMLButtonElement>('[data-ls-chip="ice"][data-value="去冰"]')!;
    chip.click();
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    root.querySelector<HTMLButtonElement>('[data-ls-go]')!.click();
    expect(street.snapshot().tea).toMatchObject({ phase: 'running', summary: '鸭屎香柠檬茶 · 去冰' });
    ui.update('life-tea', LIFE_LAYOUT.tea.ax, LIFE_LAYOUT.tea.az);
    ui.update(null, LIFE_LAYOUT.tea.ax + 12, LIFE_LAYOUT.tea.az);
    expect(ui.openSpot).toBeNull();
    ui.open('life-stage');
    root.querySelector<HTMLButtonElement>('[data-ls-act="sing"]')!.click();
    expect(street.snapshot().show.phase).toBe('playing');
    root.querySelector<HTMLButtonElement>('[data-ls-act="clap"]')!.click();
    expect(street.snapshot().show.claps).toBe(1);
    street.cancel();
    ui.dispose();
    root.remove();
  });

  it('surfaces life-street activities through walk-scene and resets on stop', () => {
    const scene = createWalkScene([], [], pavingHeight, true);
    scene.start();
    const camera = new T.PerspectiveCamera(58, 16 / 9, .13, 5500);
    const stepAt = (x: number, z: number, time: number) => {
      const pose = new FreeView({ position: [x, 2.2, z], target: [x, 2.2, z - 6] }, 'walk', pavingHeight).pose;
      scene.step(pose, camera, .016, time, 0);
      return scene.activity;
    };
    expect(stepAt(LIFE_LAYOUT.tea.ax, LIFE_LAYOUT.tea.az, 1)).toBe('life-tea');
    expect(stepAt(LIFE_LAYOUT.fruit.ax, LIFE_LAYOUT.fruit.az, 1.2)).toBe('life-fruit');
    expect(stepAt(LIFE_LAYOUT.noodle.ax, LIFE_LAYOUT.noodle.az, 1.4)).toBe('life-noodle');
    expect(stepAt(LIFE_LAYOUT.stage.ax, LIFE_LAYOUT.stage.az, 1.6)).toBe('life-stage');
    expect(scene.lifeStreet.near(145, -118.8)).toBeNull();
    scene.lifeStreet.startShow();
    expect(scene.lifeStreet.snapshot().show.phase).toBe('playing');
    scene.teleport();
    expect(scene.lifeStreet.snapshot().show.phase).toBe('idle');
    scene.dispose();
  });
});
