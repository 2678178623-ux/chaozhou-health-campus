import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createBackdropTexture, createDormMaterials } from './textures';
import { createDormRoom, ROOM, type DormRoomHandle, type HotspotId, type RoomMood } from './room';

const qs = new URLSearchParams(location.search);
// 作为校园漫游的内嵌场景（iframe）打开时：隐藏自己的品牌角标，由校园页提供「返回校园」按钮
const embedded = qs.get('embed') === '1';
if (embedded) document.body.classList.add('embed');
const canvas = document.getElementById('scene') as HTMLCanvasElement;
const stage = document.getElementById('stage') as HTMLDivElement;
const overlay = document.getElementById('loading') as HTMLDivElement;
const pinLayer = document.getElementById('pins') as HTMLDivElement;
const toast = document.getElementById('toast') as HTMLDivElement;
const toastTitle = document.getElementById('toast-title') as HTMLDivElement;
const toastBody = document.getElementById('toast-body') as HTMLDivElement;

/* ------------------------------------------------------------------ */
/*  渲染器                                                              */
/* ------------------------------------------------------------------ */
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.86;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#cfd8d6');

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.04, 60);
camera.rotation.order = 'YXZ';

/* 室内日光/灯光已经由房间自身的灯组承担，这里只补一层很轻的环境反射 */
const pmrem = new THREE.PMREMGenerator(renderer);
const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
scene.environment = envRT.texture;
scene.environmentIntensity = 0.2;
pmrem.dispose();

/* ------------------------------------------------------------------ */
/*  房间                                                                */
/* ------------------------------------------------------------------ */
const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
const { mats, doors } = createDormMaterials(anisotropy);
const dayTex = createBackdropTexture('day', anisotropy);
const duskTex = createBackdropTexture('dusk', anisotropy);
const room: DormRoomHandle = createDormRoom(mats, doors, dayTex, duskTex);
room.group.traverse((o) => {
  const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
  if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true));
  else if (m) m.needsUpdate = true;
});
scene.add(room.group);

/* ------------------------------------------------------------------ */
/*  第一人称相机：拖动转头，WASD / 方向键在走道里挪动                      */
/* ------------------------------------------------------------------ */
interface Pose {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  eye: number;
  fov: number;
}

function lookPose(x: number, z: number, tx: number, ty: number, tz: number, eye: number = ROOM.eye, fov = 60): Pose {
  const dx = tx - x;
  const dz = tz - z;
  const yaw = Math.atan2(-dx, -dz);
  const pitch = Math.atan2(ty - eye, Math.hypot(dx, dz));
  return { x, z, yaw, pitch, eye, fov };
}

const PRESETS: Record<string, Pose> = {
  // 站在门口往阳台看：整条走道、两侧上床下桌、正前方磨砂玻璃阳台门
  door: lookPose(-0.18, 2.42, 0.12, 1.08, -2.8, 1.58, 62),
  // 027 书桌：弧角桌板 + 圆风扇 + 红色铁盒
  desk: lookPose(-0.38, -0.3, 1.38, 0.98, -1.5, 1.5, 58),
  // 书桌与搁架细节
  detail: lookPose(0.08, -0.98, 1.34, 1.2, -1.86, 1.44, 46),
  // 回头看入门墙：胡桃木门、告知单、黄头盔、青绿床栏板
  entry: lookPose(-0.08, 0.42, 0.08, 1.06, 3.0, 1.56, 62),
  // 全景：略高一点看整个房间
  overview: lookPose(-0.32, 2.6, 0.1, 0.86, -1.4, 1.86, 74),
};

let pose: Pose = { ...(PRESETS[qs.get('view') ?? 'door'] ?? PRESETS.door) };
if (qs.has('yaw')) pose.yaw = THREE.MathUtils.degToRad(Number(qs.get('yaw')));
if (qs.has('pitch')) pose.pitch = THREE.MathUtils.degToRad(Number(qs.get('pitch')));
if (qs.has('x')) pose.x = Number(qs.get('x'));
if (qs.has('z')) pose.z = Number(qs.get('z'));
if (qs.has('eye')) pose.eye = Number(qs.get('eye'));
if (qs.has('fov')) pose.fov = Number(qs.get('fov'));

const camPos = new THREE.Vector3(pose.x, pose.eye, pose.z);
const camVel = new THREE.Vector2();

function applyCamera() {
  camPos.x = pose.x;
  camPos.z = pose.z;
  camera.position.set(camPos.x, pose.eye, camPos.z);
  camera.rotation.set(pose.pitch, pose.yaw, 0);
  if (Math.abs(camera.fov - pose.fov) > 0.01) {
    camera.fov = pose.fov;
    camera.updateProjectionMatrix();
  }
}

function collide(nx: number, nz: number): [number, number] {
  const r = 0.2;
  let x = THREE.MathUtils.clamp(nx, -ROOM.halfW + r + 0.06, ROOM.halfW - r - 0.06);
  let z = THREE.MathUtils.clamp(nz, -ROOM.halfL + r + 0.05, ROOM.halfL - r - 0.08);
  for (let pass = 0; pass < 2; pass++) {
    for (const c of room.colliders) {
      const minX = c.minX - r;
      const maxX = c.maxX + r;
      const minZ = c.minZ - r;
      const maxZ = c.maxZ + r;
      if (x > minX && x < maxX && z > minZ && z < maxZ) {
        const dLeft = x - minX;
        const dRight = maxX - x;
        const dUp = z - minZ;
        const dDown = maxZ - z;
        const m = Math.min(dLeft, dRight, dUp, dDown);
        if (m === dLeft) x = minX;
        else if (m === dRight) x = maxX;
        else if (m === dUp) z = minZ;
        else z = maxZ;
      }
    }
  }
  return [x, z];
}

/* ------------------------------------------------------------------ */
/*  交互状态                                                            */
/* ------------------------------------------------------------------ */
let wardrobeOpen = qs.get('wardrobe') === 'open';
let balconyOpen = qs.get('balcony') === 'open';
let lightOn = qs.get('light') !== 'off';
let mood: RoomMood = qs.get('mood') === 'dusk' ? 'dusk' : 'day';
room.setWardrobeOpen(wardrobeOpen);
room.setBalconyOpen(balconyOpen);
if (!lightOn) room.setLightOn(false);
room.setMood(mood);

const moodButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-mood]'));
const actButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-action]'));
const viewButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-view]'));

function syncHud() {
  moodButtons.forEach((b) => b.classList.toggle('on', b.dataset.mood === mood));
  document.body.classList.toggle('is-dusk', mood === 'dusk');
  actButtons.forEach((b) => {
    const a = b.dataset.action;
    if (a === 'wardrobe') b.classList.toggle('on', wardrobeOpen);
    else if (a === 'balcony') b.classList.toggle('on', balconyOpen);
    else if (a === 'light') b.classList.toggle('on', lightOn);
  });
}

const NOTES: Record<HotspotId, { title: string; body: string }> = {
  wardrobe: { title: '027 号衣柜', body: '薄荷绿铁皮柜 + 圆形门牌，拉开能挂衣服、塞行李箱。' },
  balcony: { title: '阳台推拉门', body: '磨砂玻璃 + 冷灰铝合金框，推开就是晾衣阳台和树影。' },
  light: { title: '顶灯开关', body: '入门墙上的白色翘板开关，啪的一声，整间宿舍亮起来。' },
  helmet: { title: '黄色头盔', body: '挂在左边床栏的黄色头盔，旁边还搭着一条黄抹布。' },
  desk: { title: '027 书桌', body: '浅木弧角桌板：红色铁盒、木质圆风扇、哑铃、小电锅、橙汁和一堆书。' },
};

let toastTimer = 0;
function showToast(id: HotspotId | null) {
  if (!toast) return;
  if (!id) {
    toast.classList.remove('show');
    return;
  }
  const note = NOTES[id];
  toastTitle.textContent = note.title;
  toastBody.textContent = note.body;
  toast.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('show'), 3600);
}

function act(id: HotspotId) {
  if (id === 'wardrobe') {
    wardrobeOpen = !wardrobeOpen;
    room.setWardrobeOpen(wardrobeOpen);
  } else if (id === 'balcony') {
    balconyOpen = !balconyOpen;
    room.setBalconyOpen(balconyOpen);
  } else if (id === 'light') {
    lightOn = !lightOn;
    room.setLightOn(lightOn);
  }
  showToast(id);
  syncHud();
}

function setMood(next: RoomMood) {
  mood = next;
  room.setMood(mood);
  syncHud();
}

function goView(name: string, instant = false) {
  const target = PRESETS[name];
  if (!target) return;
  if (instant) {
    pose = { ...target };
  } else {
    // 平滑靠过去：只改目标，由循环里的阻尼推进
    fly.target = target;
  }
  viewButtons.forEach((b) => b.classList.toggle('on', b.dataset.view === name));
}

const fly: { target: Pose | null } = { target: null };

moodButtons.forEach((b) => b.addEventListener('click', () => setMood(b.dataset.mood === 'dusk' ? 'dusk' : 'day')));
actButtons.forEach((b) => {
  const a = b.dataset.action;
  if (a === 'wardrobe' || a === 'balcony' || a === 'light') {
    b.addEventListener('click', () => act(a));
  }
});
viewButtons.forEach((b) => b.addEventListener('click', () => goView(b.dataset.view ?? 'door')));

/* 热点图钉：投影到屏幕上，跟着视角走 */
const pinDefs: { id: HotspotId; el: HTMLButtonElement; pos: THREE.Vector3 }[] = (Object.keys(room.hotspots) as HotspotId[]).map((id) => {
  const el = document.createElement('button');
  el.className = 'pin';
  el.type = 'button';
  el.dataset.id = id;
  el.innerHTML = `<span class="pin-dot"></span><span class="pin-label">${room.hotspots[id].label}</span>`;
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    act(id);
  });
  pinLayer.appendChild(el);
  return { id, el, pos: room.hotspots[id].position };
});

const projV = new THREE.Vector3();
function updatePins() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  for (const pin of pinDefs) {
    projV.copy(pin.pos).project(camera);
    const visible = projV.z > -1 && projV.z < 1 && Math.abs(projV.x) < 1.02 && Math.abs(projV.y) < 1.02;
    pin.el.style.opacity = visible ? '1' : '0';
    pin.el.style.pointerEvents = visible ? 'auto' : 'none';
    pin.el.style.transform = `translate(${((projV.x * 0.5 + 0.5) * w).toFixed(1)}px, ${((-projV.y * 0.5 + 0.5) * h).toFixed(1)}px)`;
  }
}

/* ------------------------------------------------------------------ */
/*  鼠标 / 触摸拖动 + 键盘                                              */
/* ------------------------------------------------------------------ */
let dragging = false;
let lastX = 0;
let lastY = 0;
let dragDistance = 0;

canvas.addEventListener('pointerdown', (e) => {
  dragging = true;
  dragDistance = 0;
  lastX = e.clientX;
  lastY = e.clientY;
  fly.target = null;
  canvas.setPointerCapture(e.pointerId);
  stage.classList.add('grabbing');
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  dragDistance += Math.abs(dx) + Math.abs(dy);
  pose.yaw -= dx * 0.0031;
  pose.pitch = THREE.MathUtils.clamp(pose.pitch - dy * 0.0027, -1.15, 1.15);
});
const endDrag = (e: PointerEvent) => {
  if (!dragging) return;
  dragging = false;
  stage.classList.remove('grabbing');
  try {
    canvas.releasePointerCapture(e.pointerId);
  } catch {
    /* 指针已释放 */
  }
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    pose.fov = THREE.MathUtils.clamp(pose.fov + e.deltaY * 0.02, 36, 82);
  },
  { passive: false },
);

const keys = new Set<string>();
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const code = e.code;
  if (code === 'KeyW' || code === 'ArrowUp' || code === 'KeyS' || code === 'ArrowDown' || code === 'KeyA' || code === 'ArrowLeft' || code === 'KeyD' || code === 'ArrowRight') {
    keys.add(code);
    fly.target = null;
    e.preventDefault();
  } else if (code === 'KeyQ') act('wardrobe');
  else if (code === 'KeyE') act('balcony');
  else if (code === 'KeyF') act('light');
  else if (code === 'KeyT') setMood(mood === 'day' ? 'dusk' : 'day');
  else if (code === 'Digit1') goView('door');
  else if (code === 'Digit2') goView('desk');
  else if (code === 'Digit3') goView('detail');
  else if (code === 'Digit4') goView('entry');
  else if (code === 'Digit5') goView('overview');
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

if (embedded) {
  const hint = document.querySelector('.hint');
  if (hint) {
    hint.innerHTML =
      '<span>拖动画面转头</span><span>W A S D 走动</span><span>Q 衣柜 · E 阳台门 · F 顶灯 · T 昼夜</span><span>Esc 返回校园</span>';
  }
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      window.parent.postMessage({ type: 'dorm-027:exit' }, window.location.origin);
    }
  });
}

/* URL 快捷参数：?ui=0 隐藏界面（用于截图/对比），?view= 直接到机位 */
if (qs.get('ui') === '0') document.body.classList.add('no-ui');
const startView = qs.get('view');
if (startView && PRESETS[startView]) {
  viewButtons.forEach((b) => b.classList.toggle('on', b.dataset.view === startView));
}

/* ------------------------------------------------------------------ */
/*  循环                                                                */
/* ------------------------------------------------------------------ */
const clock = new THREE.Clock();
let elapsed = 0;

function tick() {
  const rawDt = clock.getDelta();
  const dt = Math.min(rawDt, 0.05);
  elapsed += dt;

  // 键盘移动（相对朝向）
  let ix = 0;
  let iz = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) iz += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) iz -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
  const speed = 1.55;
  const fwdX = -Math.sin(pose.yaw);
  const fwdZ = -Math.cos(pose.yaw);
  const rightX = Math.cos(pose.yaw);
  const rightZ = -Math.sin(pose.yaw);
  let vx = 0;
  let vz = 0;
  if (ix !== 0 || iz !== 0) {
    const len = Math.hypot(ix, iz);
    vx = ((fwdX * iz + rightX * ix) / len) * speed;
    vz = ((fwdZ * iz + rightZ * ix) / len) * speed;
  }
  camVel.x += (vx - camVel.x) * (1 - Math.exp(-dt * 10));
  camVel.y += (vz - camVel.y) * (1 - Math.exp(-dt * 10));
  if (Math.abs(camVel.x) > 0.0005 || Math.abs(camVel.y) > 0.0005) {
    const [nx, nz] = collide(pose.x + camVel.x * dt, pose.z + camVel.y * dt);
    pose.x = nx;
    pose.z = nz;
  }

  // 机位飞过去
  if (fly.target) {
    // 机位过渡按真实帧间隔推进，低帧率设备上也不会拖沓
    const k = 1 - Math.exp(-Math.min(rawDt, 0.25) * 4.2);
    let dyaw = fly.target.yaw - pose.yaw;
    dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
    pose.yaw += dyaw * k;
    pose.pitch += (fly.target.pitch - pose.pitch) * k;
    pose.x += (fly.target.x - pose.x) * k;
    pose.z += (fly.target.z - pose.z) * k;
    pose.eye += (fly.target.eye - pose.eye) * k;
    pose.fov += (fly.target.fov - pose.fov) * k;
    const done =
      Math.abs(dyaw) < 0.002 &&
      Math.abs(fly.target.pitch - pose.pitch) < 0.002 &&
      Math.abs(fly.target.x - pose.x) < 0.003 &&
      Math.abs(fly.target.z - pose.z) < 0.003 &&
      Math.abs(fly.target.eye - pose.eye) < 0.003 &&
      Math.abs(fly.target.fov - pose.fov) < 0.03;
    if (done) {
      pose = { ...fly.target };
      fly.target = null;
    }
  }

  applyCamera();
  room.update(dt, elapsed);
  updatePins();
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

applyCamera();
syncHud();
resize();
renderer.render(scene, camera);
requestAnimationFrame(() => {
  overlay?.classList.add('hidden');
  tick();
});

// 调试钩子：方便在控制台查状态或驱动截图
declare global {
  interface Window {
    __dorm027?: { room: DormRoomHandle; camera: THREE.PerspectiveCamera; pose: Pose; PRESETS: Record<string, Pose>; goView: (name: string) => void; setMood: (m: RoomMood) => void };
  }
}
window.__dorm027 = { room, camera, pose, PRESETS, goView: (name: string) => goView(name, true), setMood };
