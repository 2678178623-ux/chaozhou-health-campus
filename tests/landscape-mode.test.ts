// @vitest-environment happy-dom
import { buildings } from '../src/data';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/world',()=>({createWorld:()=>({setEnvironment(){},setCategory(){},setLabels(){},dispose(){}})}));
const button=()=>document.querySelector<HTMLButtonElement>('#landscape-button')!;
const root=()=>document.querySelector<HTMLElement>('.experience')!;
function resize(width:number,height:number){
  Object.defineProperties(window,{innerWidth:{configurable:true,value:width},innerHeight:{configurable:true,value:height}});
  window.dispatchEvent(new Event('resize'));
}
beforeAll(async()=>{document.body.innerHTML='<div id="app"></div>';await import('../src/main');});
beforeEach(()=>{if(button().getAttribute('aria-pressed')==='true')button().click();resize(390,844);});
describe('mobile landscape browsing',()=>{
  it('keeps all places available and switches immediately without native APIs',()=>{
    expect(document.querySelectorAll('.building-item')).toHaveLength(buildings.length);
    button().click();
    expect(root().dataset.forcedLandscape).toBe('true');
    expect(button().getAttribute('aria-pressed')).toBe('true');
    expect(root().style.getPropertyValue('--landscape-width')).toBe('844px');
    expect(root().style.getPropertyValue('--landscape-height')).toBe('390px');
    expect(document.querySelector<HTMLElement>('#orientation-guide')!.hidden).toBe(true);
  });
  it('does not wait for fullscreen or lock promises that can remain pending forever',()=>{
    const request=vi.fn(()=>new Promise(()=>{})),lock=vi.fn(()=>new Promise(()=>{}));
    Object.defineProperty(document.documentElement,'requestFullscreen',{configurable:true,value:request});
    Object.defineProperty(screen,'orientation',{configurable:true,value:{lock}});
    button().click();
    expect(button().disabled).toBe(false);expect(request).not.toHaveBeenCalled();expect(lock).not.toHaveBeenCalled();
    button().click();expect(root().dataset.forcedLandscape).toBe('false');
  });
  it('keeps horizontal layout through physical rotation and can restore portrait',()=>{
    button().click();resize(844,390);
    expect(root().dataset.forcedLandscape).toBe('false');expect(root().dataset.landscapeBrowsing).toBe('true');
    resize(390,844);expect(root().dataset.forcedLandscape).toBe('true');
    button().click();expect(root().dataset.forcedLandscape).toBe('false');expect(button().textContent).toContain('横屏浏览');
  });
  it('announces layout changes even when logical width and height stay the same',()=>{
    const change=vi.fn();window.addEventListener('campus-layout',change);
    button().click();resize(844,390);
    expect(change).toHaveBeenCalledTimes(2);
    window.removeEventListener('campus-layout',change);
  });
});
