import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildings } from './data';

const hall = buildings.find(b => b.id === 'canteen-1')!;
// On the 24 cm plinth under the +Z arcade, centered between the two front piers.
export const vendingPosition: [number, number, number] = [
  hall.position[0], hall.position[1] + .24, hall.position[2] + hall.depth / 2 - 1.4,
];

const items = [
  { id: 'water', name: '山泉水', size: '550 mL', cost: 2, color: '#2687be', tint: '#e1f3fc' },
  { id: 'tea', name: '单丛乌龙茶', size: '420 mL', cost: 4, color: '#589248', tint: '#e5f3d8' },
  { id: 'juice', name: '鲜橙汁', size: '330 mL', cost: 5, color: '#f28b22', tint: '#fff0cf' },
  { id: 'snack', name: '海盐苏打饼', size: '80 g', cost: 3, color: '#d54e4a', tint: '#fce3db' },
];

export function createVendingMachine(reducedMotion: boolean) {
  const group = new THREE.Group();
  group.name = 'campus-vending-machine';
  group.position.fromArray(vendingPosition);
  const enamel = '#116256', cream = '#fff3d5', dark = '#103336', mint = '#7cdab9';
  const parts: THREE.BufferGeometry[] = [];
  const lights: THREE.BufferGeometry[] = [];

  // Batch the cabinet and all shelf stock. Only the touch key changes brightness.
  function place(shape: THREE.BufferGeometry, color: string, x: number, y: number, z: number, lit = false) {
    const geo = shape.index ? shape.toNonIndexed() : shape;
    geo.translate(x, y, z);
    const rgb = new THREE.Color(color);
    const count = geo.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) rgb.toArray(colors, i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    (lit ? lights : parts).push(geo);
  }
  function box(c: string, x: number, y: number, z: number, w: number, h: number, d: number, radius = 0, lit = false) {
    place(radius ? new RoundedBoxGeometry(w, h, d, 1, radius) : new THREE.BoxGeometry(w, h, d), c, x, y, z, lit);
  }
  function panel(name: string, text: string, x: number, y: number, z: number, width: number, height: number,
    draw: (ctx: CanvasRenderingContext2D) => void) {
    const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    let map: THREE.CanvasTexture | null = null;
    if (canvas) {
      const scale = Math.min(8, 18 / width);
      canvas.width = Math.round(width * 100 * scale);
      canvas.height = Math.round(height * 100 * scale);
      let ctx: CanvasRenderingContext2D | null = null;
      try { ctx = canvas.getContext('2d'); } catch { /* The 3D shell still works without a 2D canvas. */ }
      if (ctx) {
        ctx.scale(scale, scale);
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';
        draw(ctx);
        map = new THREE.CanvasTexture(canvas);
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 4;
      }
    }
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ map, toneMapped: false }));
    mesh.visible = !!map;
    mesh.name = name;
    mesh.userData.text = text;
    mesh.position.set(x, y, z);
    group.add(mesh);
  }

  // Curved jade shell, ivory door, four feet and a recessed dispensing hatch.
  for (const x of [-.68, .68]) for (const z of [-.35, .35])
    box(dark, x, .055, z, .17, .11, .16, .02);
  box(enamel, 0, 1.35, -.128, 1.8, 2.54, .80, .07);
  box(cream, 0, .409, .375, 1.77, .61, .3, .045);
  box(cream, 0, 2.38, .37, 1.77, .46, .3, .05);
  box(cream, -.847, 1.43, .378, .076, 1.47, .286, .02);
  box(cream, .642, 1.43, .378, .486, 1.47, .286, .02);
  box(dark, -.20, .443, .528, 1.185, .351, .026, .012);
  box('#081f27', -.20, .415, .545, 1.07, .19, .012);
  box(enamel, -.20, .535, .556, 1.085, .115, .035, .012);
  box(mint, -.20, .305, .559, 1.085, .018, .032, 0, true);
  for (let i = 0; i < 7; i++) box(dark, .628, .302 + i * .043, .526, .31, .014, .012);
  box(enamel, 0, .174, .525, 1.69, .046, .012);

  // A real shelf cavity with three rows of differently shaped bottles, cans and biscuits.
  box(dark, -.205, 1.43, .28, 1.221, 1.45, .046);
  for (const x of [-.796, .386]) box('#dcfff1', x, 1.434, .45, .016, 1.4, .011, 0, true);
  for (let row = 0; row < 3; row++) {
    const base = .777 + .468 * row;
    box('#569289', -.205, base - .04, .403, 1.188, .079, .199);
    box('#ccf8ed', -.205, base - .03, .509, 1.188, .041, .02, 0, true);
    for (let col = 0; col < 6; col++) {
      const x = -.693 + col * .195;
      const item = items[(2 - row + Math.floor(col / 3)) % 4];
      const bottle = (color: string, y: number, height: number, top: number, bottom = top) =>
        place(new THREE.CylinderGeometry(top, bottom, height, 12), color, x, base + y, .407);
      if (item.id === 'snack') {
        box(item.color, x, base + .169, .407, .156, .338, .09, .018);
        for (const h of [.025, .306]) box(cream, x, base + h, .453, .14, .015, .008);
        box('#ffcd73', x, base + .161, .455, .082, .114, .011, .005);
      } else if (item.id === 'juice') {
        bottle(item.color, .139, .278, .075);
        for (const h of [.012, .269]) bottle(cream, h, .016, .079);
        bottle('#ffd969', .155, .11, .076);
      } else {
        bottle(item.id === 'water' ? '#c8f2fc' : '#bb7722', .131, .262, .071);
        bottle(item.color, .15, .151, .073);
        bottle(item.tint, .29, .058, .037, .071);
        bottle(item.color, .339, .041, .038);
      }
      box(cream, x, base + .18, .482, .047, .024, .006);
      box(enamel, x, base - .03, .52, .063, .026, .005);
    }
  }
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.195, 1.425),
    new THREE.MeshBasicMaterial({ color: '#bcf3ff', transparent: true, opacity: .09, depthWrite: false }));
  glass.position.set(-.205, 1.43, .53);
  glass.name = 'vending-glass';
  group.add(glass);

  box(enamel, 0, 2.385, .514, 1.69, .363, .042, .02, true);
  const signText = '潮芽 · 自助售货机';
  panel('vending-sign', signText, 0, 2.385, .54, 1.62, .32, ctx => {
    ctx.fillStyle = enamel;
    ctx.fillRect(0, 0, 162, 32);
    ctx.fillStyle = '#ffc24e';
    ctx.beginPath(); ctx.arc(13, 18, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = mint;
    ctx.beginPath(); ctx.ellipse(17, 7, 5, 2.4, -.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = cream;
    ctx.font = 'bold 18px "Microsoft YaHei", sans-serif';
    ctx.fillText('潮芽', 45, 16.5);
    ctx.fillStyle = mint;
    ctx.fillRect(69, 9, .6, 14);
    ctx.fillStyle = 'white';
    ctx.font = 'bold 15px "Microsoft YaHei", sans-serif';
    ctx.fillText('自助售货机', 115, 16.5);
  });
  box(dark, .645, 1.515, .521, .357, 1.052, .041, .02);
  panel('vending-display', '校园币', .645, 1.74, .546, .30, .50, ctx => {
    ctx.fillStyle = enamel;
    ctx.fillRect(0, 0, 30, 50);
    ctx.fillStyle = '#ffcc61';
    ctx.beginPath(); ctx.arc(15, 15, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'white';
    ctx.font = 'bold 8px "Microsoft YaHei", sans-serif';
    ctx.fillText('校园币', 15, 35);
    ctx.fillStyle = mint;
    ctx.fillRect(6, 43, 18, 1);
  });
  box('#051b19', .645, 1.397, .549, .215, .036, .016);
  const key = new THREE.Mesh(new RoundedBoxGeometry(.247, .102, .041, 2, .02),
    new THREE.MeshStandardMaterial({ color: mint, emissive: mint, emissiveIntensity: .65 }));
  key.position.set(.645, 1.185, .558);
  key.name = 'vending-key';
  group.add(key);

  // A suspended wayfinding sign for the simulated shop, inside the arcade.
  for(const side of [-1,1]){
    box(dark,1.46*side,4.05,.23,.033,.48,.033);
    const x=side*2.86;
    box('#b86637',x,.31,-.07,.77,.62,.75,.064);
    box('#db915b',x,.61,-.07,.83,.13,.81,.024);
    box('#493c2b',x,.68,-.07,.715,.03,.70);
    for(let i=0;i<15;i++){
      const angle=i*2.4, lean=(i%5)*.21+.16;
      const length=.86+.15*Math.sin(3.7*i);
      const leaf=new THREE.SphereGeometry(1,7,5).scale(.113,length/2,.042)
        .rotateX(lean).translate(0,length*.46*Math.cos(lean),length*.53*Math.sin(lean))
        .rotateY(angle);
      place(leaf,['#518143','#83a848','#336645','#70974a'][i%4],x,.64,-.07);
    }
  }
  box(dark,0,3.44,.23,4.41,.93,.14,.065);
  box('#ffc462',0,3.012,.28,4.19,.046,.064,0,true);
  panel('canteen-wayfinding','第一饭堂',0,3.45,.305,4.25,.78,ctx=>{
    ctx.fillStyle=dark;ctx.fillRect(0,0,425,78);
    ctx.fillStyle='#ffd071';
    ctx.beginPath();ctx.arc(80,39,24,0,Math.PI*2);ctx.fill();
    ctx.fillStyle=dark;
    ctx.beginPath();ctx.arc(80,39,15,0,Math.PI);ctx.fill();
    ctx.fillRect(74,53,12,2);
    ctx.lineWidth=2.5;ctx.strokeStyle=dark;
    for(const x of [73,80,87]){
      ctx.beginPath();ctx.moveTo(x,35);ctx.bezierCurveTo(x-5,31,x+4,30,x,24);ctx.stroke();
    }
    ctx.font='bold 48px "Microsoft YaHei", sans-serif';
    ctx.fillStyle=cream;
    [...'第一饭堂'].forEach((c,i)=>ctx.fillText(c,154+62*i,41));
  });

  const cabinet = new THREE.Mesh(mergeGeometries(parts),
    new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .11, roughness: .44 }));
  cabinet.name = 'vending-cabinet';
  cabinet.castShadow = cabinet.receiveShadow = true;
  const trim = new THREE.Mesh(mergeGeometries(lights), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  trim.name = 'vending-light-strips';
  group.add(cabinet, trim);
  let disposed = false;
  return {
    group,
    update(elapsed: number) {
      if (!reducedMotion && !disposed) key.material.emissiveIntensity = .64 + Math.sin(elapsed * 2.5) * .25;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      for (const mesh of group.children) {
        if (!(mesh instanceof THREE.Mesh)) continue;
        mesh.geometry.dispose();
        mesh.material.map?.dispose();
        mesh.material.dispose();
      }
      group.clear();
    },
  };
}

type Product = typeof items[number];

function illustration(item: Product) {
  const outline = item.id === 'snack' ? `
    <path fill="#b83d3a" d="M12 13h56l-3 16 2 49 2 14H11l3-16 1-43Z"/>
    <path fill="currentColor" d="M13 24h54l-2 16 2 42H13l2-42Z"/>
    <path fill="#fff2cb" d="M13 19h54v4H13zM12 82h56v4H12z"/>
    <g transform="rotate(-18 40 57)">
      <rect x="22" y="41" width="29" height="32" rx="5" fill="#e28e27"/>
      <rect x="29" y="38" width="29" height="32" rx="5" fill="#ffd774" stroke="#fff0b1" stroke-width="2"/>
      <path d="M36 46h.1m7 0h.1m7 0h.1M36 54h.1m7 0h.1m7 0h.1M36 62h.1m7 0h.1m7 0h.1" stroke="#c37422" stroke-width="3" stroke-linecap="round"/>
    </g>` : item.id === 'juice' ? `
    <rect x="19" y="20" width="42" height="72" rx="7" fill="currentColor"/>
    <path d="M22 21h36M22 90h36" stroke="#d2cec7" stroke-width="5" stroke-linecap="round"/>
    <path d="M19 33q20 15 42 2v38q-24 12-42 0Z" fill="#ffbf49"/>
    <circle cx="39" cy="57" r="15" fill="#fff1bd"/>
    <circle cx="39" cy="57" r="12" fill="currentColor"/>
    <path d="M39 43v28M25 57h28M29 47l20 20M29 67l20-20" stroke="#fff1bd" stroke-width="1.5"/>
    <ellipse cx="47" cy="42" rx="8" ry="4" fill="#659544" transform="rotate(-28 47 42)"/>` : `
    <path d="M29 13h22v8c0 8 10 9 10 21v43q0 8-8 8H27q-8 0-8-8V42c0-12 10-13 10-21Z"
      fill="${item.id === 'water' ? '#a2d8ee' : '#c68432'}"/>
    <rect x="27" y="6" width="26" height="11" rx="3" fill="currentColor"/>
    <rect x="19" y="39" width="42" height="37" rx="2" fill="currentColor"/>
    ${item.id === 'water'
      ? '<path fill="white" d="M22 61l11-12 6 6 8-9 11 15Q42 56 22 61Z"/><path d="M24 65q9-3 17 0t15 0" stroke="#b5e9fd" stroke-width="3" fill="none"/>'
      : '<path fill="#edffc6" d="M29 67Q27 47 53 45Q50 68 29 67Z"/><path d="M28 68l19-17" stroke="currentColor" stroke-width="2"/>'}
    <path d="M23 81h34M23 87h34" stroke="white" stroke-opacity=".34" stroke-width="2"/>`;
  return `<svg class="cv-product" viewBox="0 0 80 100" fill="none" aria-hidden="true" style="color:${item.color}">
    ${outline}<path d="M24 32v47" stroke="white" stroke-linecap="round" stroke-width="4" opacity=".21"/>
  </svg>`;
}

export function mountVending(root: HTMLElement, onClose: () => void) {
  // Inventory belongs to the current page only, including when opened from an offline file.
  const initialBalance = 20;
  let balance = initialBalance;
  let selection: Product | null = null;
  const bag = new Map<Product, number>();
  const dialog = document.createElement('dialog');
  dialog.className = 'cv-dialog';
  dialog.setAttribute('aria-labelledby', 'cv-name');
  dialog.setAttribute('aria-describedby', 'cv-note');
  dialog.innerHTML = `
    <div class="cv-body">
      <div class="cv-header">
        <div class="cv-brand"><i aria-hidden="true"></i><div><small>第一饭堂</small><h2 id="cv-name">潮芽自助售货机</h2></div></div>
        <div class="cv-wallet"><span>余额</span><strong></strong> 校园币</div>
        <button type="button" class="cv-close" aria-label="关闭售货机">
          <svg width="18" height="18" viewBox="0 0 20 20" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 4l12 12M4 16 16 4"/></svg>
        </button>
      </div>
      <div class="cv-shelf" role="group" aria-label="选购商品">
        ${items.map(item => `<button type="button" data-cv-item="${item.id}" aria-pressed="false"
            aria-label="${item.name}，${item.size}，${item.cost} 校园币" style="--cv-tint:${item.tint}">
            <span class="cv-art">${illustration(item)}</span><strong>${item.name}</strong>
            <span class="cv-size">${item.size}</span><span class="cv-price">${item.cost} 币</span>
          </button>`).join('')}
      </div>
      <div class="cv-checkout">
        <div class="cv-chute" aria-hidden="true"></div>
        <div class="cv-message" role="status" aria-live="polite" aria-atomic="true"></div>
        <button type="button" class="cv-buy" disabled>确认购买</button>
      </div>
      <div class="cv-inventory">
        <strong>我的背包</strong><span class="cv-stock"></span>
        <button type="button" class="cv-reset">重置体验</button>
      </div>
      <p id="cv-note">校园币仅供模拟体验，不会产生真实消费。</p>
    </div>`;
  root.append(dialog);
  const wallet = dialog.querySelector('.cv-wallet strong')!;
  const stock = dialog.querySelector('.cv-stock')!;
  const message = dialog.querySelector('.cv-message')!;
  const chute = dialog.querySelector('.cv-chute')!;
  const buy = dialog.querySelector<HTMLButtonElement>('.cv-buy')!;
  const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-cv-item]'));

  function render(status?: string, dispensed?: Product) {
    wallet.textContent = String(balance);
    stock.textContent = [...bag].map(([product, count]) => product.name + ' × ' + count).join('　') || '背包还是空的';
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(selection === items[i])));
    buy.disabled = !selection || balance < selection.cost;
    buy.textContent = selection ? '确认购买 · ' + selection.cost + ' 币' : '确认购买';
    chute.innerHTML = dispensed ? illustration(dispensed) : '';
    message.textContent = status ?? (!selection ? '请选择商品' : balance < selection.cost
      ? '余额不足，可重置体验' : '已选 ' + selection.name);
  }

  buttons.forEach((button, i) => button.addEventListener('click', () => {
    selection = items[i];
    render();
  }));
  buy.addEventListener('click', () => {
    if (!selection || balance < selection.cost) return;
    const purchased = selection;
    balance -= purchased.cost;
    bag.set(purchased, (bag.get(purchased) ?? 0) + 1);
    selection = null;
    render(purchased.name + ' 已出货，已放入背包', purchased);
  });
  dialog.querySelector('.cv-reset')!.addEventListener('click', () => {
    balance = initialBalance;
    bag.clear();
    selection = null;
    render('已重置，获得 ' + initialBalance + ' 校园币');
  });
  dialog.querySelector('.cv-close')!.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  dialog.addEventListener('close', onClose);
  let disposed = false;
  return {
    contents(){
      return { balance, items: [...bag].map(([item,count])=>({name:item.name,count,art:illustration(item)})) };
    },
    open() {
      if (disposed || dialog.open) return;
      selection = null;
      render();
      dialog.showModal();
      dialog.scrollTop = 0;
      buttons[0].focus({ preventScroll: true });
    },
    dispose() {
      disposed = true;
      dialog.removeEventListener('close', onClose);
      if (dialog.open) dialog.close();
      dialog.remove();
    },
  };
}
