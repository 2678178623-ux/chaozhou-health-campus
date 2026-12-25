export function landscapePointer(clientX: number, clientY: number, root: {top: number;right: number}, forced: boolean) {
  return forced ? {x:clientY-root.top,y:root.right-clientX} : {x:clientX,y:clientY};
}

export function sceneGeometry(host: HTMLElement) {
  const root=host.parentElement!;
  const rect=(left: number,top: number,width: number,height: number)=>({left,top,width,height,right:left+width,bottom:top+height});
  return {page:rect(0,0,root.clientWidth,root.clientHeight),view:rect(host.offsetLeft,host.offsetTop,host.clientWidth,host.clientHeight)};
}

/** Normalize before OrbitControls and free-view handlers read pointer coordinates. */
export function bindLandscapePointer(canvas: HTMLElement, root: HTMLElement) {
  const abort=new AbortController();
  const project=(event: Event)=>{
    if (root.dataset.forcedLandscape!=='true') return;
    const pointer=event as PointerEvent;
    const point=landscapePointer(pointer.clientX,pointer.clientY,root.getBoundingClientRect(),true);
    Object.defineProperties(event,{
      clientX:{configurable:true,value:point.x},clientY:{configurable:true,value:point.y},
      pageX:{configurable:true,value:point.x},pageY:{configurable:true,value:point.y},
    });
  };
  for (const type of ['pointerdown','pointermove','pointerup','pointercancel','wheel']) canvas.addEventListener(type,project,{capture:true,signal:abort.signal});
  return ()=>abort.abort();
}
