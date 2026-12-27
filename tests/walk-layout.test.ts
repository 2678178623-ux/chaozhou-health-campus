import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/walk.css', import.meta.url), 'utf8');
const walkUi = readFileSync(new URL('../src/walk-ui.ts', import.meta.url), 'utf8');
const walkScene = readFileSync(new URL('../src/walk-scene.ts', import.meta.url), 'utf8');
const hud = '.experience[data-navigation=walk][data-demolition=true] .wk-demolition-hud';

function ruleAfter(selector: string, startAt: number) {
  const index = css.indexOf(selector, startAt);
  if (index < 0) throw new Error(`Missing layout rule for ${selector}`);
  const open = css.indexOf('{', index);
  const close = css.indexOf('}', open);
  if (open < 0 || close < 0) throw new Error(`Unclosed layout rule for ${selector}`);
  return css.slice(open + 1, close);
}

function topOffset(rule: string) {
  const match = rule.match(/top:\s*calc\(var\(--wk-top\)\s*\+\s*(\d+)px\)/);
  if (!match) throw new Error(`Expected a measured HUD top offset in ${rule}`);
  return Number(match[1]);
}

describe('demolition HUD layout', () => {
  it('sits below the environment selector and stays away from the centered crosshair', () => {
    const base = ruleAfter(hud, 0);
    expect(topOffset(base)).toBeGreaterThanOrEqual(78);
    expect(base).toContain('left:var(--wk-side)');
    expect(base).toContain('transform:none');
    expect(base).toContain('width:min(350px');
  });

  it('keeps the same separation in short landscape windows', () => {
    const compact = css.indexOf('@container walk (max-height:510px)');
    expect(compact).toBeGreaterThanOrEqual(0);
    expect(topOffset(ruleAfter(hud, compact))).toBeGreaterThanOrEqual(78);
  });

  it('moves the panel below the taller environment selector on narrow screens', () => {
    const compact = css.lastIndexOf('@container walk (max-width:690px){');
    expect(compact).toBeGreaterThanOrEqual(0);
    expect(topOffset(ruleAfter(hud, compact))).toBeGreaterThanOrEqual(120);
    const both = css.lastIndexOf('@container walk (max-width:690px) and (max-height:510px)');
    expect(both).toBeGreaterThanOrEqual(0);
    expect(topOffset(ruleAfter(hud, both))).toBeGreaterThanOrEqual(120);
  });

  it('hides the map overlay where it would cover the left-side HUD', () => {
    const selector = '.experience[data-navigation=walk][data-demolition=true] .wk-map';
    expect(css).toContain(`${selector}{display:none}`);
  });

  it('exposes both weapon choices and uses the active gun cadence for held fire', () => {
    expect(walkUi).toContain('data-weapon="rocket"');
    expect(walkUi).toContain('data-weapon="gatling"');
    expect(walkUi).toContain("event.code==='Digit1'||event.code==='Digit2'");
    expect(walkUi).toContain('performance.now()+demolitionFireInterval*1000');
    expect(walkUi).toContain("game.weapon==='gatling'?'加特林开火':'发射火箭'");
  });

  it('repeats shots while the scene is held and stops on pointer release or cancellation', () => {
    expect(walkUi).toContain("if(activeQuest==='demolition')startRocketFire();");
    expect(walkUi).toContain("else if(activeQuest==='gatling')startGatlingFire();");
    expect(walkUi).toContain("command(activeQuest==='demolition'?'fire-rocket':'fire-free-weapon')");
    expect(walkUi).toContain("window.addEventListener('pointerup',event=>");
    expect(walkUi).toContain("window.addEventListener('pointercancel',()=>");
  });

  it('keeps free-carry hold-to-fire alive outside the demolition quest and retries through cooldown frames', () => {
    // 普通漫游 / 飞行 / 午饭追捕里走的是 else 分支，不能再无条件 stopRocketFire 把长按状态清掉。
    expect(walkUi).toContain('if(!freeWeaponArmed)stopRocketFire();');
    expect(walkUi).not.toContain('stopSnowFire();\n      stopRocketFire();\n      stopGatlingFire();');
    expect(walkUi).toContain('function pumpHeldFire(now:number)');
    expect(walkUi).toContain('nextRocketFireAt=fired?now+demolitionFireInterval*1000:now+12;');
    expect(walkUi).toContain("if(rocketFireHeld&&activeQuest!=='demolition')pumpHeldFire(performance.now());");
    expect(walkUi).toContain('pumpHeldFire(performance.now());');
  });

  it('keeps the desktop minimap at the lower right while preserving the rotating camera heading', () => {
    expect(css).toContain('.wk-map{left:auto;right:var(--wk-side)}');
    expect(css).toContain('.wk-map{left:var(--wk-side);right:auto;top:auto;bottom:calc(var(--wk-bottom) + 124px)');
    expect(walkScene).toContain('Math.atan2(facing.x,-facing.z)');
    expect(walkScene).toContain('map?.update(x,z,heading)');
  });

  it('labels the flag entry as 游戏 and collapses the label on narrow containers', () => {
    expect(walkUi).toContain('<button class="wk-games-button" data-walk="quests"');
    expect(walkUi).toContain("icon('flag')}<span>游戏</span></button>");
    expect(css).toContain('.wk-games-button{');
    expect(css).toContain('.wk-games-button span{font-size:12px;font-weight:700}');
    expect(css).toContain('.wk-cat-guide-button span,.wk-games-button span{display:none}');
  });

  it('collapses environment labels before the top bars collide on laptop widths', () => {
    expect(css).toContain('@container walk (max-width:1240px)');
    expect(css).toContain('.experience[data-navigation=walk] .header .environment-switch button span{display:none}');
  });

  it('reserves a lane for the audio button and keeps the top groups on separate rows', () => {
    expect(css).toContain('.wk-tools{right:calc(var(--wk-side) + 42px)}');
    expect(css).toContain('@container walk (max-width:1500px)');
    expect(css).toContain('@container walk (max-width:1280px)');
    expect(css).toContain('.wk-vehicle{top:calc(var(--wk-top) + 110px)}');
    expect(css).toContain('@container walk (max-height:580px)');
    expect(css).toContain('.walk-hud .wk-activity{left:50%;right:auto;transform:translateX(-50%);bottom:var(--wk-bottom)}');
  });
});
