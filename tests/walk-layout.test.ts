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

  it('keeps the desktop minimap at the lower right while preserving the rotating camera heading', () => {
    expect(css).toContain('.wk-map{left:auto;right:var(--wk-side)}');
    expect(css).toContain('.wk-map{top:calc(var(--wk-top) + 60px);bottom:auto;right:var(--wk-side)');
    expect(walkScene).toContain('Math.atan2(facing.x,-facing.z)');
    expect(walkScene).toContain('map?.update(x,z,heading)');
  });

  it('collapses environment labels before the top bars collide on laptop widths', () => {
    expect(css).toContain('@container walk (max-width:1240px)');
    expect(css).toContain('.experience[data-navigation=walk] .header .environment-switch button span{display:none}');
  });
});
