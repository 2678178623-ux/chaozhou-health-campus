import './style.css';
import { buildings, tourStops } from './data';
import { TourMachine } from './experience';
import { icon } from './icons';
import { $, bindCharacterPicker, matchesName, mountUI, renderDetail, renderDirectory } from './ui';
import type { World } from './world';
import { timeOfDay, formatCampusTime, environmentPalette, type EnvironmentState } from './environment';
import { createLandscapeBrowsing } from './orientation';
import { bindTimeSlider } from './time-slider';
import type { FreeMode } from './free-view';
import { viewpoints } from './viewpoints';
import { mediaUrl } from './media';
import { mountWalkUI } from './walk-ui';
import { mountCampusAudioSettings, startCampusMusic } from './campus-audio';
import { walkPlaces } from './walk-places';
import { teachingInteriorForStop } from './teaching-info';
import { catSpotFor } from './cat-spots';
import { selectableMascotIds, studentCharacterId, type PlayerCharacterId } from './mascot';
import { defaultVehicle, isVehicleKind } from './vehicles';

function startAmbientTrack() { startCampusMusic(); }
window.addEventListener('click', startAmbientTrack, { once: true });
window.addEventListener('keydown', startAmbientTrack, { once: true });

function readPlayerCharacter(): PlayerCharacterId {
  try {
    const saved = localStorage.getItem('chaozhou-campus-mascot');
    if (saved === studentCharacterId) return studentCharacterId;
    // 仍开放的吉祥物偏好继续沿用；已下线角色（西格玛基米、高泰明）或无存档时回到校服学生。
    if (saved && (selectableMascotIds as readonly string[]).includes(saved)) {
      return saved as PlayerCharacterId;
    }
    return studentCharacterId;
  } catch { return studentCharacterId; }
}
let playerCharacter: PlayerCharacterId = readPlayerCharacter();
mountUI(playerCharacter);
let world: World | null = null;
let selectedId: string | null = null;
let category = 'all';
let query = '';
let labelsEnabled = true;
let fallback = false;
let toastTimer: ReturnType<typeof setTimeout>;
const experience = $('.experience');
mountCampusAudioSettings($('.header-right'));
experience.dataset.playerCharacter = playerCharacter;
let changingCharacter = false;
bindCharacterPicker(experience, chosen => {
  const changed = chosen !== playerCharacter;
  playerCharacter = chosen;
  world?.setPlayerCharacter(chosen);
  if (changingCharacter) {
    closeCharacterSwitcher();
    toast(changed ? '已在当前位置切换角色' : '当前已经是这个角色');
  }
});
const tour = new TourMachine(tourStops, 10);
const params = new URLSearchParams(location.search);
if (params.get('view') === 'aerial') {
  $('#character-start').hidden = true;
}
let snowballMode = params.get('game') === 'snowball';
function isGameParam(value: string | null): value is 'kart' | 'badminton' | 'referee' | 'football' {
  return value === 'kart' || value === 'badminton' || value === 'referee' || value === 'football';
}
let demolitionMode = params.get('game') === 'demolition';
let gatlingMode = params.get('game') === 'gatling';
let flightMode = params.get('game') === 'flight';
let mergedLunchMode = params.get('game') === 'lunch-flight';
let environment: EnvironmentState = { hour: 12, weather: params.get('weather') === 'snow' || snowballMode ? 'snow' : 'clear' };
const findBuilding = (id: string) => buildings.find(building => building.id === id);
let shotIndex = -1;
let previousEnvironment: EnvironmentState;
let walkDestination:string|null=null;
const walkUI=mountWalkUI(experience,()=>world,travel,syncSceneAddress,
  ()=>setEnvironment({ ...environment, weather:'snow' }),active=>{snowballMode=active;syncSceneAddress();});

function syncSceneAddress() {
  const url = new URL(location.href);
  if(walkUI.isMapOpen)url.searchParams.set('map','1');
  else url.searchParams.delete('map');
  // 正身处 027 寝室时保留 ?walk=dorm-027，分享出去的链接能直接推进宿舍
  if(walkDestination && shotIndex<0)url.searchParams.set('walk',walkUI.isDorm027Open?'dorm-027':walkDestination);
  else url.searchParams.delete('walk');
  if(walkDestination && world?.riding && shotIndex<0)url.searchParams.set('ride','1');
  else url.searchParams.delete('ride');
  const chosenVehicle=world?.vehicleKind??defaultVehicle;
  if(walkDestination && shotIndex<0 && chosenVehicle!==defaultVehicle)url.searchParams.set('vehicle',chosenVehicle);
  else url.searchParams.delete('vehicle');
  if(walkUI.isMergedLunchActive&&walkDestination)url.searchParams.set('game','lunch-flight');
  else if(walkUI.isThiefFlightActive&&walkDestination)url.searchParams.set('game','flight');
  else if(walkUI.isDormGatlingActive&&walkDestination)url.searchParams.set('game','gatling');
  else if(walkUI.isDemolitionActive&&walkDestination)url.searchParams.set('game','demolition');
  else if(snowballMode&&walkDestination)url.searchParams.set('game','snowball');
  else if(walkUI.activeGame&&walkDestination)url.searchParams.set('game',walkUI.activeGame);
  else url.searchParams.delete('game');
  if (shotIndex >= 0) url.searchParams.set('shot', viewpoints[shotIndex].id);
  else url.searchParams.delete('shot');
  if (environment.weather === 'snow') url.searchParams.set('weather', 'snow');
  else url.searchParams.delete('weather');
  if (url.href === location.href) return;
  try { history.replaceState(history.state, '', url); } catch { /* Some in-app browsers limit history changes. */ }
}

function showShot(index: number) {
  if (!world) return;
  if (shotIndex === -1) {
    previousEnvironment = environment;
    stopTour();
    selectedId = null;
    delete experience.dataset.selectedBuilding;
    $('#detail-panel').hidden = true;
    experience.classList.remove('directory-open', 'detail-open');
    experience.classList.add('shot-mode');
    $('.shot-controls').hidden = false;
    world.clearSelection();
    world.setLabels(false);
  }
  shotIndex = (index + viewpoints.length) % viewpoints.length;
  const shot = viewpoints[shotIndex];
  $<HTMLSelectElement>('#shot-select').value = String(shotIndex);
  $('#shot-number').textContent = `${String(shotIndex + 1).padStart(2,'0')} / ${viewpoints.length}`;
  // Snow is a shareable scene option. Other shots retain their authored clear weather.
  setEnvironment({ hour: shot.hour, weather: environment.weather === 'snow' ? 'snow' : 'clear' });
  world.showShot(shot);
  syncSceneAddress();
}

function leaveShots() {
  if (shotIndex === -1) return;
  shotIndex = -1;
  experience.classList.remove('shot-mode');
  $('.shot-controls').hidden = true;
  world?.showShot(null);
  world?.setLabels(labelsEnabled);
  setEnvironment(previousEnvironment);
  syncSceneAddress();
  goOverview();
}

function toast(message: string, duration = 3200) {
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, duration);
}

function closeCharacterSwitcher() {
  changingCharacter = false;
  $('#character-start').hidden = true;
  $('#character-start-title').textContent = '选择你的校园伙伴';
  $('#character-start').querySelector('p')!.textContent = `从${selectableMascotIds.length + 1}位角色中选一位，陪你漫游潮卫校园。`;
  $<HTMLButtonElement>('.character-start-button').hidden = false;
  $<HTMLButtonElement>('.character-picker-close').hidden = true;
}

function openCharacterSwitcher() {
  if (!world || fallback) { toast('校园正在打开，请稍候'); return; }
  changingCharacter = true;
  $('#character-start-title').textContent = '切换校园伙伴';
  $('#character-start').querySelector('p')!.textContent = '选择新角色，当前位置和视角会保留。';
  $<HTMLButtonElement>('.character-start-button').hidden = true;
  $<HTMLButtonElement>('.character-picker-close').hidden = false;
  $('#character-start').hidden = false;
}
const landscapeBrowsing = createLandscapeBrowsing(experience, $<HTMLButtonElement>('#landscape-button'), $('#orientation-guide'), toast);

function updateDirectory() { renderDirectory(category, query, selectedId); }
function setCategory(next: string) {
  category = next;
  document.querySelectorAll<HTMLButtonElement>('[data-category]').forEach(button => {
    const active = button.dataset.category === category;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  world?.setCategory(category);
  updateDirectory();
}

function selectBuilding(id: string, fromTour = false) {
  const building = findBuilding(id);
  if (!building) return;
  if (!fromTour) stopTour();
  selectedId = id;
  experience.dataset.selectedBuilding = id;
  if (category !== 'all' && category !== building.category) setCategory('all');
  if (query && !matchesName(building.name, query)) { query = ''; $<HTMLInputElement>('#building-search').value = ''; }
  updateDirectory();
  renderDetail(building);
  $('#scene-caption').textContent = building.name;
  world?.focusBuilding(building, fromTour);
  experience.classList.remove('directory-open');
}

function updateTourUI() {
  const active = tour.status !== 'idle';
  $('#tour-dock').classList.toggle('is-touring', active);
  $('.tour-exit').hidden = !active;
  experience.dataset.tourStatus = tour.status;
  $('#tour-button').innerHTML = icon(tour.status === 'playing' ? 'pause' : 'play');
  $('#tour-button').setAttribute('aria-label', tour.status === 'playing' ? '暂停校园漫游' : tour.status === 'paused' ? '继续校园漫游' : '开始校园漫游');
  if (active) {
    $('#tour-title').textContent = `${String(tour.currentIndex + 1).padStart(2, '0')} / ${String(tourStops.length).padStart(2, '0')}　${findBuilding(tour.currentId)?.name ?? ''}`;
    $('#tour-subtitle').textContent = tour.status === 'paused' ? '旅程已暂停，随时可以继续' : '慢一点，发现校园的每一面';
  } else {
    $('#tour-title').textContent = fallback ? '从航拍里，重新认识校园' : '让校园带你走一走';
    $('#tour-subtitle').textContent = fallback ? '选择目录中的地点，了解校园建筑' : '一段穿过山水与书香的旅程';
    $('#tour-progress').style.width = '0';
  }
}
function stopTour() {
  tour.interrupt();
  updateTourUI();
}
function toggleTour() {
  if (fallback) { openDialog('aerial-dialog'); return; }
  if (!world) { toast('校园正在展开，请稍候'); return; }
  if (tour.status === 'playing') { tour.pause(); world.freezeTransition(); }
  else if (tour.status === 'paused') { tour.resume(); world.focusBuilding(findBuilding(tour.currentId)!, true); }
  else { tour.start(); selectBuilding(tour.currentId, true); }
  updateTourUI();
}

function goOverview() {
  stopTour();
  selectedId = null;
  delete experience.dataset.selectedBuilding;
  $('#detail-panel').hidden = true;
  $('#scene-caption').textContent = '校园全景';
  world?.overview();
  experience.classList.remove('directory-open');
  updateDirectory();
}

function setEnvironment(next: EnvironmentState) {
  environment = { ...next, hour: Math.max(0, Math.min(24, Number.isFinite(next.hour) ? next.hour : 12)) };
  const period = timeOfDay(environment.hour);
  const weather = environment.weather;
  experience.dataset.time = period;
  experience.dataset.tone = environment.hour < 7 || environment.hour >= 19 ? 'dark' : 'light';
  experience.dataset.weather = environment.weather;
  experience.dataset.hour = String(environment.hour);
  const palette = environmentPalette(environment);
  experience.style.setProperty('--sky-top', palette.skyTop);
  experience.style.setProperty('--sky-bottom', palette.skyBottom);
  world?.setEnvironment(environment);
  for (const time of ['day', 'sunset', 'night']) {
    const button = $(`#${time}-toggle`);
    button.classList.toggle('active', period === time);
    button.setAttribute('aria-pressed', String(period === time));
  }
  const clock = formatCampusTime(environment.hour);
  const shotTime = $<HTMLButtonElement>('[data-action="shot-time"]');
  shotTime.innerHTML = icon(period === 'day' ? 'sun' : period === 'sunset' ? 'sunset' : 'moon');
  shotTime.title = `${clock} · 切换到${({day:'夕阳',sunset:'夜晚',night:'白天'})[period]}`;
  const slider = $<HTMLInputElement>('#campus-time');
  slider.value = String(environment.hour);
  slider.setAttribute('aria-valuetext', clock);
  slider.style.setProperty('--time-progress', `${environment.hour / 24 * 100}%`);
  $('#time-value').textContent = clock;
  $('#time-period').textContent = { day: '日光校园', sunset: '夕阳时分', night: '灯火入夜' }[period];
  for (const mode of ['rain', 'snow']) {
    const button = $(`#${mode}-toggle`);
    button.classList.toggle('active', weather === mode);
    button.setAttribute('aria-pressed', String(weather === mode));
  }
  $('[data-action="shot-snow"]').setAttribute('aria-pressed', String(weather === 'snow'));
  const symbol = weather === 'clear' ? { day: 'sun', sunset: 'sunset', night: 'moon' }[period] : weather;
  const status = weather === 'clear' ? { day: '日光正好', sunset: '落日余晖', night: '灯火入夜' }[period]
    : { rain: '雨落校园', snow: '雪落校园' }[weather];
  $('#environment-status').innerHTML = icon(symbol) + status;
}

function toggleWeather(mode: 'rain' | 'snow') {
  setEnvironment({ ...environment, weather: environment.weather === mode ? 'clear' : mode });
  syncSceneAddress();
}

function openDialog(id: string) {
  world?.pauseNavigation();
  $<HTMLDialogElement>(`#${id}`).showModal();
}

function updateNavigation(mode: 'orbit' | FreeMode, orbiting: boolean) {
  if(mode!=='walk' && walkDestination){ walkDestination=null;walkUI.leave();syncSceneAddress(); }
  experience.dataset.navigation = mode;
  experience.dataset.orbiting = String(orbiting);
  $('#free-controls').hidden = mode === 'orbit';
  $('#orbit-toggle span').textContent = orbiting ? '暂停环绕' : '环绕查看';
  $('#orbit-toggle').setAttribute('aria-pressed',String(orbiting));
  $('#walk-toggle').setAttribute('aria-pressed',String(mode === 'walk'));
  $('#fly-toggle').setAttribute('aria-pressed',String(mode === 'fly'));
  $('#elevation-pad').hidden = mode !== 'fly';
  $('#free-title').textContent = mode === 'walk' ? '角色漫游' : '自由飞行参观';
  $('#free-help').textContent = mode === 'walk'
    ? '拖动画面转头 · WASD / 方向键行走 · Shift 加速 · Esc 退出'
    : '拖动画面转向 · WASD 移动 · Q/E 升降 · Shift 加速 · Esc 退出';
}
function travel(id:string){
  if(!world||fallback||(!walkPlaces.some(place=>place.id===id)&&!catSpotFor(id)&&!teachingInteriorForStop(id)))return;
  if(experience.dataset.navigation!=='walk')enterFree('walk',id);
  else world.walkTo(id);
  walkDestination=id;
  syncSceneAddress();
}
function enterFree(mode: FreeMode, destination?:string) {
  if (!world) { toast('校园正在展开，请稍候'); return; }
  stopTour();
  $('#detail-panel').hidden = true;
  experience.classList.remove('directory-open');
  if(mode==='walk'&&destination)world.setFreeMode('walk',true,destination);
  else world.setFreeMode(mode);
  if(mode==='walk'){walkDestination=destination??'main-gate';syncSceneAddress();}
}

const actions: Record<string, () => void | Promise<void>> = {
  'begin-experience': () => { $('#character-start').hidden = true; void boot(); },
  'change-character': openCharacterSwitcher,
  'cancel-character': closeCharacterSwitcher,
  shots: () => showShot(0),
  'shot-prev': () => showShot(shotIndex - 1),
  'shot-next': () => showShot(shotIndex + 1),
  'shot-time': () => setEnvironment({ ...environment, hour: ({day:18, sunset:21, night:10})[timeOfDay(environment.hour)] }),
  'shot-snow': () => toggleWeather('snow'),
  'shot-exit': leaveShots,
  orbit: () => { if (world) { stopTour(); world.toggleOrbit(); } },
  walk: () => enterFree('walk'),
  fly: () => enterFree('fly'),
  'exit-free': () => world?.setFreeMode(null),
  overview: goOverview,
  day: () => setEnvironment({ ...environment, hour: 12 }),
  sunset: () => setEnvironment({ ...environment, hour: 18 }),
  night: () => setEnvironment({ ...environment, hour: 22 }),
  rain: () => toggleWeather('rain'),
  snow: () => toggleWeather('snow'),
  photo: () => {
    const building = selectedId && findBuilding(selectedId);
    if (!building) return;
    $<HTMLImageElement>('#photo-full').src = mediaUrl(building.image);
    $<HTMLImageElement>('#photo-full').alt = building.photoCaption;
    $('#photo-title').textContent = building.name;
    $('#photo-caption').textContent = building.photoCaption;
    openDialog('photo-dialog');
  },
  tour: toggleTour,
  'stop-tour': () => { stopTour(); world?.stopTransition(); },
  'zoom-in': () => world?.zoom(-1),
  'zoom-out': () => world?.zoom(1),
  labels: () => {
    labelsEnabled = !labelsEnabled;
    world?.setLabels(labelsEnabled);
    $('#labels-toggle').classList.toggle('active', labelsEnabled);
    $('#labels-toggle').setAttribute('aria-pressed', String(labelsEnabled));
  },
  fullscreen: async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
    catch { toast('当前浏览器暂不支持全屏，可继续正常浏览'); }
  },
  landscape: () => landscapeBrowsing.toggle(),
  'exit-landscape': () => landscapeBrowsing.exit(),
  'close-detail': () => {
    selectedId = null; delete experience.dataset.selectedBuilding;
    $('#detail-panel').hidden = true; world?.clearSelection(); updateDirectory();
  },
  directory: () => { experience.classList.toggle('directory-open'); },
  about: () => openDialog('about-dialog'),
  aerial: () => openDialog('aerial-dialog'),
  'close-dialog': () => document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(dialog => dialog.close()),
};

document.addEventListener('click', event => {
  const target = (event.target as HTMLElement).closest<HTMLElement>('[data-action],[data-category],[data-building],[data-aerial],[data-character]');
  if (!target) return;
  event.preventDefault();
  if (target.dataset.action) { void actions[target.dataset.action]?.(); return; }
  if (target.dataset.building) { selectBuilding(target.dataset.building); return; }
  if (target.dataset.category) { setCategory(target.dataset.category); return; }
  if (target.dataset.aerial) {
    $<HTMLImageElement>('#aerial-full').src = mediaUrl(target.dataset.aerial);
    $<HTMLImageElement>('#aerial-full').alt = `真实校园参考 · ${target.textContent?.trim() ?? '航拍照片'}`;
    document.querySelectorAll('[data-aerial]').forEach(button => button.classList.toggle('active', button === target));
  }
});
$<HTMLInputElement>('#building-search').addEventListener('input', event => { query = (event.target as HTMLInputElement).value; updateDirectory(); });
$<HTMLInputElement>('#campus-time').addEventListener('input', event => {
  setEnvironment({ ...environment, hour: (event.target as HTMLInputElement).valueAsNumber });
});
const releaseTimeSlider = bindTimeSlider($<HTMLInputElement>('#campus-time'), experience);
$<HTMLSelectElement>('#shot-select').addEventListener('change', event => showShot(Number((event.target as HTMLSelectElement).value)));

document.addEventListener('keydown', event => {
  if (event.defaultPrevented) return;
  if (changingCharacter && event.key === 'Escape') { closeCharacterSwitcher(); return; }
  if (document.body.classList.contains('wk-game-on')) return;
  if(document.querySelector('dialog[open]'))return;
  if (shotIndex !== -1) {
    if (event.key === 'Escape') leaveShots();
    return;
  }
  if (event.key === 'Escape' && !document.querySelector('dialog[open]')) {
    if (experience.dataset.navigation !== 'orbit') { world?.setFreeMode(null); return; }
    if (experience.classList.contains('directory-open')) experience.classList.remove('directory-open');
    else { $('#detail-panel').hidden = true; selectedId = null; delete experience.dataset.selectedBuilding; world?.clearSelection(); updateDirectory(); }
  }
  if (event.key === '/' && !(event.target instanceof HTMLInputElement) && !document.querySelector('dialog[open]')) {
    if (experience.dataset.navigation !== 'orbit') world?.setFreeMode(null);
    event.preventDefault(); experience.classList.add('directory-open'); $('#building-search').focus();
  }
});
document.querySelectorAll<HTMLDialogElement>('dialog').forEach(dialog => dialog.addEventListener('click', event => {
  if (event.target !== dialog) return;
  const rect = dialog.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
}));

function useFallback() {
  fallback = true;
  stopTour();
  world?.dispose(); world = null;
  leaveShots();
  setEnvironment({ hour: 12, weather: 'clear' });
  $('#environment-status').innerHTML = icon('camera') + '实景航拍';
  experience.classList.add('fallback');
  experience.dataset.renderMode = 'aerial';
  $<HTMLButtonElement>('#change-character').hidden = true;
  updateNavigation('orbit',false);
  document.querySelectorAll<HTMLButtonElement>('[data-navigation-control]').forEach(button => { button.disabled=true; button.title='自由参观需要三维视图'; });
  $('#fallback-view').hidden = false;
  $('#tour-start').textContent = '查看航拍 ↗';
  document.querySelectorAll<HTMLButtonElement | HTMLInputElement>('[data-environment]').forEach(button => { button.disabled = true; button.title = '航拍模式使用原始照片'; });
}

updateDirectory(); updateTourUI(); setEnvironment(environment);
let bootPromise: Promise<void> | null = null;
function setLoadingProgress(progress: number, stage: string) {
  const value = Math.max(0, Math.min(100, Math.round(progress)));
  const progressBar = $('#loading-progress');
  progressBar.setAttribute('aria-valuenow', String(value));
  progressBar.setAttribute('aria-valuetext', `${value}%`);
  $('#loading-progress-fill').style.width = `${value}%`;
  $('#loading-percent').textContent = `${value}%`;
  $('#loading-stage').textContent = stage;
}
function boot() {
  if (bootPromise) return bootPromise;
  $('#loading').hidden = false;
  $('#loading').classList.remove('done');
  $('#loading-progress').setAttribute('aria-busy', 'true');
  setLoadingProgress(2, '正在准备校园场景');
  bootPromise = initializeWorld();
  return bootPromise;
}
async function initializeWorld() {
  if (params.get('view') === 'aerial') {
    useFallback();
    $('#loading-progress').setAttribute('aria-busy', 'false');
    setLoadingProgress(100, '正在打开校园');
    $('#loading').hidden = true;
    experience.dataset.ready = 'true';
    return;
  }
  try {
    const { createWorld } = await import('./world');
    const { preloadMascotAssets } = await import('./mascot-assets');
    // Wait for imported GLB characters before creating the world so all mascot
    // instances can use their final models. Failed loads keep the procedural stand-ins.
    setLoadingProgress(12, '正在载入校园伙伴');
    await preloadMascotAssets(progress => setLoadingProgress(12 + progress * 78, '正在载入校园伙伴'));
    setLoadingProgress(93, '正在搭建校园空间');
    world = createWorld($('#scene-host'), {
      select: selectBuilding,
      navigationChange: updateNavigation,
      walking:walkUI.update,
      interact:walkUI.interact,
      manualControl: () => { if (tour.status !== 'idle') stopTour(); },
      focusPoint: point => {
        stopTour(); selectedId = null;
        delete experience.dataset.selectedBuilding;
        $('#detail-panel').hidden = true;
        experience.classList.remove('detail-open');
        updateDirectory();
        $('#scene-caption').textContent = `校园坐标 ${Math.round(point[0])}, ${Math.round(point[2])}`;
      },
      frame: delta => {
        if (tour.tick(delta)) { selectBuilding(tour.currentId, true); updateTourUI(); }
        if (tour.status !== 'idle') $('#tour-progress').style.width = `${(tour.currentIndex + tour.progress) / tourStops.length * 100}%`;
      },
      contextLost: () => { useFallback(); toast('三维视图暂时中断，已为你切换校园航拍'); },
    }, playerCharacter);
    world.setEnvironment(environment);
    await world.ready;
    experience.dataset.renderMode = '3d';
    const shot = params.get('shot');
    const index = viewpoints.findIndex(view => view.id === shot);
    if (index >= 0) showShot(index);
    else if(params.get('walk')||snowballMode||demolitionMode||gatlingMode||flightMode||mergedLunchMode||isGameParam(params.get('game'))){
      const game=params.get('game');
      // ?walk=dorm-027：先进学生宿舍④，等加载幕布收起后直接推门进 027 寝室
      const dorm027Link=params.get('walk')==='dorm-027';
      travel(dorm027Link?'dorm-4':params.get('walk')??(gatlingMode||flightMode||mergedLunchMode?'dorm-4':demolitionMode?'main-gate':isGameParam(game)&&game!=='badminton'?'stadium':game==='badminton'?'badminton-court':'courts'));
      if(dorm027Link)window.setTimeout(()=>walkUI.openDorm027(),700);
      if(mergedLunchMode)walkUI.startLunchFlight(false);
      else if(flightMode)walkUI.startThiefFlight(false);
      else if(gatlingMode)walkUI.startDormGatling(false);
      else if(demolitionMode)walkUI.startDemolition(false);
      else if(snowballMode)walkUI.startSnowball(false);
      else if(isGameParam(game))walkUI.startMiniGame(game,false);
      if(params.get('ride')==='1'&&!demolitionMode&&!gatlingMode&&!flightMode&&!mergedLunchMode){
        const kind=isVehicleKind(params.get('vehicle'))?params.get('vehicle') as import('./vehicles').VehicleKind:defaultVehicle;
        world.selectVehicle(kind);
        world.toggleRide(kind);
        syncSceneAddress();
      }
    }
  } catch (error) {
    console.warn('Campus renderer could not initialize:', error);
    useFallback();
  }
  setLoadingProgress(100, '正在打开校园');
  $('#loading-progress').setAttribute('aria-busy', 'false');
  $('#loading').classList.add('done');
  if(params.get('map')==='1' && shotIndex<0){walkUI.openMap();syncSceneAddress();}
  setTimeout(() => { $('#loading').hidden = true; }, 550);
  experience.dataset.ready = 'true';
}
if (params.get('view') === 'aerial') void boot();
window.addEventListener('pagehide', event => { if (!event.persisted) { walkUI.dispose(); world?.dispose(); landscapeBrowsing.dispose(); releaseTimeSlider(); } });
