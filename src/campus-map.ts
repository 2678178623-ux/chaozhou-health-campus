import { buildings } from './data';
import { catSpots, findCatSpot } from './cat-spots';
import { catZones, type CatZone } from './cat-data';
import { portrait } from './cat-guide';
import { icon } from './icons';
import { matchesName, escapeHtml as esc } from './ui';
import { campusAtlas, paintCampus } from './walk-map';
import { walkPlaces, nearestWalkPlace, type WalkStatus } from './walk-places';
import type { WalkingRoute } from './pedestrians';
import './campus-map.css';

type Position = Pick<WalkStatus, 'x' | 'z'> & {heading?: number};
const clamp = (n:number, lo:number, hi:number) => Math.min(hi, Math.max(lo,n));
const centres = new Map(buildings.map(b=>[b.id,b]));
const places = walkPlaces.map(p=>{
  const b=centres.get(p.id);
  const [x,,z]=b?.position ?? p.start;
  return {...p, x, z, short:b && /^dorm-\d+$/.test(b.id) ? b.shortName : p.name,
    terms:[p.name,p.activity,b?.name,b?.shortName,...(b?.aliases??[])].filter(Boolean).join(' ')};
});
const groups = (Object.keys(catZones) as CatZone[]).map(zone=>{
  const spots=catSpots.filter(s=>s.cat.zone===zone);
  const x=spots.reduce((v,s)=>v+s.x,0)/spots.length;
  const z=spots.reduce((v,s)=>v+s.z,0)/spots.length;
  return {zone, name:catZones[zone], spots, x, z};
});
const home = {x:-48,z:-48};
const paw = '<svg class="cm-paw" aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><ellipse cx="4" cy="10" rx="2.4" ry="3.3" transform="rotate(-25 4 10)"/><ellipse cx="9" cy="6" rx="2.4" ry="3.4"/><ellipse cx="15" cy="6" rx="2.4" ry="3.4"/><ellipse cx="20" cy="10" rx="2.4" ry="3.3" transform="rotate(25 20 10)"/><path d="M12 10.5c3.3 0 4.5 3.4 6.1 5.3 3.1 3.8-.6 7-4.1 5.3a5 5 0 0 0-4 0c-3.5 1.7-7.2-1.5-4.1-5.3 1.6-1.9 2.8-5.3 6.1-5.3Z"/></svg>';

function markup() {
  return `<dialog class="cm-dialog" id="campus-map" aria-labelledby="cm-title">
    <header class="cm-header">
      <h2 id="cm-title" autofocus tabindex="-1">${icon('map')}全校地图</h2>
      <span class="cm-school">广东潮州卫生健康职业学院</span>
      <button class="cm-current" data-cm-me hidden title="回到我的位置"><i></i>我在<strong class="cm-current-label"></strong></button>
      <button class="cm-close" data-cm-close aria-label="关闭全校地图">${icon('close')}</button>
    </header>
    <div class="cm-layout">
      <section class="cm-map-frame" aria-label="校园平面图，可拖动和缩放">
        <canvas class="cm-canvas" aria-hidden="true"></canvas>
        <div class="cm-marker-layer">
          ${places.map(p=>`<button class="cm-marker cm-place" data-cm-place="${p.id}" aria-label="前往${esc(p.name)}" title="${esc(p.name)}${p.activity?' · '+p.activity:''}">${icon(p.symbol)}${p.id.startsWith('dorm-')?`<span class="cm-dorm-number">宿${p.name.slice(-1)}</span>`:''}<span>${esc(p.short)}</span></button>`).join('')}
          ${groups.map(g=>`<button class="cm-marker cm-group" data-cm-group="${g.zone}" aria-label="展开${g.name}的 ${g.spots.length} 只猫咪" title="${g.name} · ${g.spots.length} 只猫咪">${paw}${g.spots.length}</button>`).join('')}
          ${catSpots.map(({cat})=>`<button class="cm-marker cm-cat" data-cm-cat="${cat.id}" aria-label="${esc(cat.name)}">${paw}${esc(cat.name)}</button>`).join('')}
          <div class="cm-player" role="img" aria-label="我的位置" hidden><svg viewBox="0 0 32 32"><path d="M16 3 27 27 16 22 5 27Z" stroke-linejoin="round" fill="#126de2" stroke="#fff" stroke-width="3"/></svg></div>
        </div>
        <div class="cm-north" aria-label="示意北向">N<i></i></div>
        <div class="cm-zoom">
          <button data-cm-zoom="1" aria-label="放大地图">${icon('plus')}</button>
          <button data-cm-zoom="-1" aria-label="缩小地图">${icon('minus')}</button>
          <button data-cm-home aria-label="查看全校">${icon('expand')}<span>全校</span></button>
        </div>
        <div class="cm-key">${paw} 点猫爪查看猫咪</div>
      </section>
      <aside class="cm-sidebar">
        <label class="cm-search">${icon('search')}<input type="search" placeholder="搜猫咪、别名或校园地点" aria-label="搜索猫咪或地点" autocomplete="off"></label>
        <div class="cm-tabs">
          <button data-cm-tab="cats" aria-pressed="true">${paw}猫咪 <span>${catSpots.length}</span></button>
          <button data-cm-tab="places" aria-pressed="false">${icon('pin')}地点 <span>${places.length}</span></button>
        </div>
        <div class="cm-scroll">
          <div class="cm-cat-directory">${groups.map(g=>`<section data-cm-zone="${g.zone}">
            <button class="cm-zone" data-cm-group="${g.zone}">${icon('pin')}${g.name}<small>${g.spots.length} 只</small>${icon('chevron')}</button>
            <div class="cm-names">${g.spots.map(({cat})=>`<button data-cm-cat="${cat.id}" title="定位${esc(cat.name)}">${portrait(cat,'cm-list')}${esc(cat.name)}</button>`).join('')}</div>
          </section>`).join('')}</div>
          <div class="cm-place-list" hidden>${places.map(p=>`<button data-cm-place="${p.id}">${icon(p.symbol)}<strong>${esc(p.name)}</strong><small>${esc(p.activity??'')}</small>${icon('arrow')}</button>`).join('')}</div>
          <p class="cm-empty" hidden>没有找到，试试其他名字或楼号。</p>
        </div>
        <div class="cm-selection" aria-live="polite" hidden>
          <div class="cm-selection-icon"></div><div><strong class="cm-selected-name"></strong><small class="cm-selected-copy"></small></div>
          <button class="cm-direct" data-cm-direct disabled>去找它 ${icon('arrow')}</button>
        </div>
        <div class="cm-note">猫咪位置为漫游场景设定，点击地点可直达。</div>
      </aside>
    </div>
  </dialog>`;
}

// Labels may move for readability. Each leader ends at the model coordinate.
type Box = {x:number;y:number;w:number;h:number};
function placeLabel(pin:Box, used:Box[], width:number, height:number) {
  const {x,y,w,h}=pin;
  for(let r=0;r<=112;r+=7){
    const steps=r===0?1:16;
    for(let i=0;i<steps;i++){
      const a=i*Math.PI*2/steps;
      const px=clamp(x+r*Math.cos(a),w/2+3,width-w/2-3);
      const py=clamp(y+r*Math.sin(a),h/2+3,height-h/2-3);
      if(used.every(b=>Math.abs(px-b.x)>=(w+b.w)/2+3||Math.abs(py-b.y)>=(h+b.h)/2+3))
        return {x:px,y:py,w,h};
    }
  }
  return pin;
}

export function mountCampusMap(root:HTMLElement, routes:WalkingRoute[]|(()=>WalkingRoute[]),
  travel:(destination:string)=>void, pause=()=>{}, resume=()=>{}) {
  root.insertAdjacentHTML('beforeend',markup());
  const dialog=root.querySelector<HTMLDialogElement>('#campus-map')!;
  const get=<T extends HTMLElement=HTMLElement>(s:string)=>dialog.querySelector<T>(s)!;
  const all=(s:string)=>Array.from(dialog.querySelectorAll<HTMLElement>(s));
  const canvas=get<HTMLCanvasElement>('.cm-canvas'), frame=get('.cm-map-frame');
  const player=get('.cm-player'), current=get('.cm-current'), selection=get('.cm-selection');
  const direct=get<HTMLButtonElement>('.cm-direct'), search=get<HTMLInputElement>('.cm-search input');
  const list=get('.cm-scroll'), key=get('.cm-key');
  const catRows=catSpots.map(spot=>({...spot, row:get(`.cm-names [data-cm-cat="${spot.cat.id}"]`)}));
  const placeRows=places.map(p=>({...p,row:get(`.cm-place-list [data-cm-place="${p.id}"]`)}));
  const pins=[
    ...groups.map(g=>({...g,kind:'group',el:get(`.cm-marker[data-cm-group="${g.zone}"]`)})),
    ...catSpots.map(s=>({...s,kind:'cat',el:get(`.cm-marker[data-cm-cat="${s.cat.id}"]`)})),
    ...places.map(p=>({...p,kind:'place',el:get(`.cm-marker[data-cm-place="${p.id}"]`)})),
  ];
  let latest:Position|null=null, selected:string|undefined, disposed=false;
  let center={...home}, zoom=1, scale=1, fit=1;
  let focusedZone:CatZone|undefined;
  let ctx:CanvasRenderingContext2D|null=null;
  const placeTab=get('[data-cm-tab=places]'), catTab=get('[data-cm-tab=cats]');
  const available=()=>!root.classList.contains('fallback');
  const abort=new AbortController(), events={signal:abort.signal};

  function draw(){
    if(!dialog.open||disposed)return;
    const width=frame.clientWidth||720, height=frame.clientHeight||720;
    const span=latest?Math.max(950,2*Math.abs(latest.x-home.x)+90,2*Math.abs(latest.z-home.z)+90):950;
    const nextFit=Math.min(width,height)/span;
    if(zoom>1&&nextFit!==fit)zoom=clamp(scale/nextFit,1,9/nextFit);
    fit=nextFit;
    scale=fit*zoom;
    const project=({x,z}:Position)=>({x:width/2+(x-center.x)*scale,y:height/2+(z-center.z)*scale});
    const detail=scale>=3;
    const compact=scale<.60, tiny=scale<.45;
    frame.classList.toggle('cm-compact',compact);
    frame.classList.toggle('cm-tiny',tiny);
    get<HTMLButtonElement>('[data-cm-zoom="-1"]').disabled=zoom<=1;
    get<HTMLButtonElement>('[data-cm-zoom="1"]').disabled=scale>=9;
    key.hidden=zoom>1&&!(detail&&focusedZone);
    const keyText=detail&&focusedZone?catZones[focusedZone]:'点猫爪查看猫咪';
    if(key.lastChild!.textContent!==keyText)key.lastChild!.textContent=keyText;
    const ratio=Math.min(2,window.devicePixelRatio||1);
    if(ctx){
      const w=Math.round(width*ratio),h=Math.round(height*ratio);
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
      ctx.setTransform(ratio,0,0,ratio,0,0);
      ctx.clearRect(0,0,width,height);
      const corner=project({x:-campusAtlas.origin,z:-campusAtlas.origin});
      ctx.save();
      ctx.translate(corner.x,corner.y);
      ctx.scale(scale/campusAtlas.scale,scale/campusAtlas.scale);
      paintCampus(ctx,typeof routes==='function'?routes():routes);
      ctx.restore();
    }
    // Reserve the controls and the player first. A label can never hide the blue arrow.
    const used:Box[]=[{x:width-25,y:height-68,w:50,h:136},{x:27,y:30,w:50,h:55}];
    if(!key.hidden)used.push({x:75,y:height-22,w:150,h:39});
    player.hidden=!latest;
    if(latest){
      const p=project(latest);
      player.style.left=p.x+'px'; player.style.top=p.y+'px';
      player.style.transform=`translate(-50%,-50%) rotate(${latest.heading??0}rad)`;
      used.push({...p,w:26,h:26});
    }
    // Read sizes in a single batch after changing visibility.
    const visible=pins.filter(p=>{
      const at=project(p);
      p.el.hidden=(p.kind==='group'&&detail)||(p.kind==='cat'&&!detail)
        ||at.x<0||at.x>width||at.y<0||at.y>height;
      return !p.el.hidden;
    });
    const measured=visible.map(p=>({...project(p),kind:p.kind,el:p.el,w:p.el.offsetWidth,h:p.el.offsetHeight}));
    for(const pin of measured){
      const box=placeLabel(pin,used,width,height);
      used.push(box);
      pin.el.style.left=box.x+'px';pin.el.style.top=box.y+'px';
      const displaced=Math.hypot(pin.x-box.x,pin.y-box.y)>5;
      if(!ctx||!displaced)continue;
      const color=pin.kind==='place'?'#17544b':'#a63c10';
      ctx.beginPath();ctx.moveTo(pin.x,pin.y);ctx.lineTo(box.x,box.y);
      ctx.strokeStyle='#fffdf0';ctx.lineWidth=3;ctx.stroke();
      ctx.strokeStyle=color;ctx.lineWidth=1.4;ctx.stroke();
      ctx.beginPath();ctx.arc(pin.x,pin.y,3.6,0,Math.PI*2);
      ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#fffdf0';ctx.lineWidth=1.5;ctx.stroke();
    }
  }
  function view(position:Position=home, level=1){
    zoom=clamp(level,1,9/fit);
    center=zoom===1?{...home}:{x:clamp(position.x,-650,500),z:clamp(position.z,-600,500)};
    draw();
  }
  function filter(tab='cats'){
    const query=search.value.trim();
    let cats=0, locations=0;
    for(const {cat,row} of catRows){
      row.hidden=![cat.name,cat.alias??'',catZones[cat.zone]].some(name=>matchesName(name,query));
      if(!row.hidden)cats++;
    }
    for(const group of groups){
      const section=get(`[data-cm-zone="${group.zone}"]`);
      const count=section.querySelectorAll('.cm-names button:not([hidden])').length;
      section.hidden=!count;
      section.querySelector('small')!.textContent=count+' 只';
    }
    for(const p of placeRows){
      p.row.hidden=!matchesName(p.terms,query);
      if(!p.row.hidden)locations++;
    }
    const showCats=tab==='cats' ? !!cats||!locations : !locations&&!!cats;
    catTab.setAttribute('aria-pressed',String(showCats));
    placeTab.setAttribute('aria-pressed',String(!showCats));
    catTab.querySelector('span')!.textContent=String(cats);
    placeTab.querySelector('span')!.textContent=String(locations);
    get('.cm-cat-directory').hidden=!showCats;
    get('.cm-place-list').hidden=showCats;
    get('.cm-empty').hidden=!!(cats||locations);
    list.scrollTop=0;
  }
  function clearSelection(){
    selected=undefined;
    focusedZone=undefined;
    selection.hidden=true;
    direct.disabled=true;
    for(const el of all('.is-selected'))el.classList.remove('is-selected');
  }
  function focusGroup(zone:CatZone,id?:string){
    const group=groups.find(g=>g.zone===zone)!;
    const spot=id?findCatSpot(id):undefined;
    clearSelection();
    focusedZone=zone;
    search.value='';filter();
    const section=get(`[data-cm-zone="${zone}"]`);
    section.classList.add('is-selected');
    if(spot){
      selected=spot.cat.id;
      selection.hidden=false;
      get('.cm-selected-name').textContent=spot.cat.name;
      const distance=latest?Math.round(Math.hypot(latest.x-spot.x,latest.z-spot.z)/1.5):null;
      get('.cm-selected-copy').textContent=group.name+(distance===null?'':' · 约 '+distance+' 米');
      get('.cm-selection-icon').innerHTML=portrait(spot.cat,'cm-picked');
      direct.disabled=!available();
      all(`[data-cm-cat="${id}"]`).forEach(el=>el.classList.add('is-selected'));
    }
    list.scrollTop=section.offsetTop;
    const size=Math.min(frame.clientWidth||720,frame.clientHeight||720);
    view(group,clamp(size/90,4.25,6)/fit);
  }

  let raf=0;
  function scheduleDraw(){
    if(!raf&&dialog.open)raf=requestAnimationFrame(()=>{raf=0;draw();});
  }
  function zoomBy(mult:number,dx=0,dy=0){
    focusedZone=undefined;
    const next=clamp(zoom*mult,1,9/fit);
    const amount=1/scale-1/(next*fit);
    view({x:center.x+dx*amount,z:center.z+dy*amount},next);
  }
  const rotated=()=>root.dataset.forcedLandscape==='true';
  frame.addEventListener('wheel',e=>{
    e.preventDefault();
    const r=frame.getBoundingClientRect(), dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2;
    zoomBy(e.deltaY<0?1.5:1/1.5,rotated()?dy:dx,rotated()?-dx:dy);
  },{...events,passive:false});
  let drag: {id:number;px:number;py:number;x:number;z:number}|undefined;
  frame.addEventListener('pointerdown',e=>{
    if(zoom<=1||e.button||drag||(e.target as Element).closest('button'))return;
    drag={id:e.pointerId,px:e.clientX,py:e.clientY,...center};
    frame.setPointerCapture(e.pointerId);
  },events);
  frame.addEventListener('pointermove',e=>{
    if(drag?.id!==e.pointerId)return;
    const dx=e.clientX-drag.px,dy=e.clientY-drag.py;
    focusedZone=undefined;
    center={x:clamp(drag.x-(rotated()?dy:dx)/scale,-650,500),z:clamp(drag.z-(rotated()?-dx:dy)/scale,-600,500)};
    scheduleDraw();
  },events);
  frame.addEventListener('lostpointercapture',()=>{drag=undefined;},events);
  search.addEventListener('input',()=>{
    if(selected||focusedZone){clearSelection();view();}
    filter(placeTab.getAttribute('aria-pressed')==='true'?'places':'cats');
  },events);
  dialog.addEventListener('click',event=>{
    const target=(event.target as Element).closest('button');
    if(!target)return;
    const data=target.dataset;
    if(data.cmClose!==undefined)close();
    else if(data.cmTab){
      search.value='';clearSelection();filter(data.cmTab);view();
    }else if(data.cmGroup)focusGroup(data.cmGroup as CatZone);
    else if(data.cmCat){
      const s=findCatSpot(data.cmCat);
      if(s)focusGroup(s.cat.zone,s.cat.id);
    }else if(data.cmDirect!==undefined&&selected){
      const dest='cat-'+selected;close();travel(dest);
    }else if(data.cmPlace){
      if(available()){close();travel(data.cmPlace);}
      else view(places.find(p=>p.id===data.cmPlace),2);
    }else if(data.cmZoom)zoomBy(data.cmZoom==='1'?1.75:1/1.75);
    else if(data.cmHome!==undefined){clearSelection();view();}
    else if(data.cmMe!==undefined&&latest){clearSelection();view(latest,3.5/fit);}
  },events);
  dialog.addEventListener('keydown',e=>{
    if(e.code==='KeyM'&&e.target!==search&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
      e.preventDefault();if(!e.repeat)close();
    }
  },events);
  dialog.addEventListener('close',()=>{drag=undefined;if(!dialog.open)resume();},events);
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(scheduleDraw):null;
  observer?.observe(frame);
  window.addEventListener('resize',scheduleDraw,events);

  function open(catId?:string){
    if(disposed||document.querySelector('dialog[open]'))return;
    pause();
    search.value='';clearSelection();filter();
    get('.cm-note').textContent=available()?'猫咪位置为漫游场景设定，点击地点可直达。':'猫咪位置为漫游场景设定。三维漫游暂不可用。';
    dialog.showModal();
    if(!ctx){try{ctx=canvas.getContext('2d');}catch{/* Keep the directory usable. */}}
    view();
    const spot=catId&&findCatSpot(catId);
    if(spot)focusGroup(spot.cat.zone,spot.cat.id);
  }
  function close(){if(dialog.open)dialog.close();}
  function update(status:Position|null){
    if(disposed||status&&!Number.isFinite(status.x+status.z))return;
    if(latest?.x===status?.x&&latest?.z===status?.z&&latest?.heading===status?.heading)return;
    const moved=latest?.x!==status?.x||latest?.z!==status?.z;
    latest=status;
    current.hidden=player.hidden=!status;
    if(status&&moved)get('.cm-current-label').textContent=nearestWalkPlace(status.x,status.z).place.name;
    scheduleDraw();
  }
  return {open,close,update,get isOpen(){return dialog.open;},dispose(){
    if(disposed)return;
    disposed=true;abort.abort();observer?.disconnect();if(raf)cancelAnimationFrame(raf);
    close();dialog.remove();
  }};
}

