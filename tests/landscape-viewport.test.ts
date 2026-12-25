// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { bindLandscapePointer, landscapePointer, sceneGeometry } from '../src/landscape-viewport';

describe('virtual landscape coordinates', () => {
  it('maps a sideways phone touch to the correct logical scene point', () => {
    expect(landscapePointer(300,200,{top:0,right:390},true)).toEqual({x:200,y:90});
    expect(landscapePointer(300,200,{top:0,right:390},false)).toEqual({x:300,y:200});
  });
  it('uses layout dimensions instead of the rotated screen bounding rectangle', () => {
    const root=document.createElement('main'),host=document.createElement('div');root.append(host);
    Object.defineProperties(root,{clientWidth:{value:844},clientHeight:{value:390}});
    Object.defineProperties(host,{offsetLeft:{value:0},offsetTop:{value:44},clientWidth:{value:844},clientHeight:{value:282}});
    const geometry=sceneGeometry(host);
    expect(geometry.page.width).toBe(844);expect(geometry.page.height).toBe(390);
    expect(geometry.view).toEqual({left:0,top:44,right:844,bottom:326,width:844,height:282});
  });
  it('normalizes mouse and touch coordinates before camera handlers and releases its listeners',()=>{
    const root=document.createElement('main'),canvas=document.createElement('canvas');root.append(canvas);
    root.dataset.forcedLandscape='true';
    root.getBoundingClientRect=()=>({top:0,right:390}) as DOMRect;
    const release=bindLandscapePointer(canvas,root);
    let received:number[]=[];
    canvas.addEventListener('pointermove',event=>{received=[event.clientX,event.clientY,event.pageX,event.pageY];});
    canvas.dispatchEvent(new PointerEvent('pointermove',{clientX:300,clientY:200}));
    expect(received).toEqual([200,90,200,90]);
    release();
    canvas.dispatchEvent(new PointerEvent('pointermove',{clientX:300,clientY:200}));
    expect(received.slice(0,2)).toEqual([300,200]);
  });
});
