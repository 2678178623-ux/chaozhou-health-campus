import './style.css';
import './campus-time.css';
import { CampusTimeEngine, type QuestProgress, type TimeNotice } from './campus-time';
import { mountCampusTimeUI, type TimeUIHandle } from './campus-time-ui';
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
import { mountCampusAudioSettings, preloadCampusEffects, startCampusMusic } from './campus-audio';
import { walkPlaces } from './walk-places';
import { teachingInteriorForStop } from './teaching-info';
import { catSpotFor } from './cat-spots';
import { selectableMascotIds, studentCharacterId, type PlayerCharacterId } from './mascot';
import { defaultVehicle, isVehicleKind } from './vehicles';
import { mountLoadingSlogans } from './loading-screen';
import { installRuntimeGuards } from './runtime-guard';
import './touch-adaptation.css';

function startAmbientTrack() { startCampusMusic(); preloadCampusEffects(); }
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
const loadingView = mountLoadingSlogans($('#loading-slogan'));
let world: World | null = null;
let selectedId: string | null = null;
let category = 'all';
let query = '';
let labelsEnabled = true;
let fallback = false;
let toastTimer: ReturnType<typeof setTimeout>;
const experience = $('.experience');
const releaseRuntimeGuards = installRuntimeGuards(message => toast(message));
const tourStartHtml = $('#tour-start').innerHTML;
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
/* 校园时序：引擎持有唯一的绝对时间，环境 / 场景 / 人流 / 事件都由它派生。
   开局沿用原有 12:00，不改动既有取景机位与测试的默认时刻。 */
const timeEngine = new CampusTimeEngine(environment.hour, 1);
if (environment.weather !== 'clear') timeEngine.manualWeather(environment.weather === timeEngine.weather ? null : environment.weather);
let timeUI: TimeUIHandle | null = null;
/** 引擎回写环境时置位，避免 setEnvironment 又反向手动改引擎。 */
let applyingTime = false;
let pausedBeforeShots = false;
// 时间同步键改用三个标量比较，避免每帧拼接模板字符串。
let lastTimeMinute = -1;
let lastTimeWeather = '';
let lastTimeDay = -1;
let lastFrameWall = 0;
/** 委托判定对象逐帧复用（引擎只在 tick / 事件回调内读取，不持有引用）。 */
const questProgressValue: QuestProgress = { player: null, onFoot: false };
const playerScratch = { x: 0, z: 0 };
const findBuilding = (id: string) => buildings.find(building => building.id === id);
let shotIndex = -1;
let previousEnvironment: EnvironmentState;
let walkDestination:string|null=null;
const walkUI=mountWalkUI(experience,()=>world,travel,syncSceneAddress,
  ()=>setEnvironment({ ...environment, weather:'snow' }),active=>{snowballMode=active;syncSceneAddress();});

let sceneWarmup: Promise<unknown> | null = null;
/** 开场选择角色时，后台先把三维场景代码与校园伙伴模型拉下来，点「开始探索」后直接复用。 */
function warmupScene() {
  if (params.get('view') === 'aerial') return;
  sceneWarmup ??= Promise.all([import('./world'), import('./mascot-assets')])
    .then(([, mascots]) => mascots.preloadMascotAssets());
}
if (params.get('view') !== 'aerial') {
  const beginWarmup = () => { setTimeout(warmupScene, 200); };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(beginWarmup));
  else setTimeout(warmupScene, 200);
}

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
    pausedBeforeShots = timeEngine.paused;
    timeEngine.setPaused(true);       // 取景机位的时刻不被时间流动覆盖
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
  timeEngine.setPaused(pausedBeforeShots);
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

/** setEnvironment 的 DOM 写入去重：拖时间条时每小时会触发几十次 input，每次重写 innerHTML（SVG 字符串解析）
 *  与 style/属性会强制整页样式重算，是拖动时间条卡顿的 JS 侧来源。同一个显示值只写一次。 */
const envDom = {
  season: '', period: '', tone: '', weather: '', hour: '',
  shotIcon: '', modeBtn: '' as '' | 'day' | 'sunset' | 'night', clock: '', periodText: '', weatherBtn: '' as '' | 'rain' | 'snow' | 'clear', shotSnow: '', status: '', skyTop: '', skyBottom: '',
};

function setEnvironment(next: EnvironmentState) {
  const snap = timeEngine.snapshot();
  // 原有滑杆 / 昼夜 / 天气按钮是「手动拨时间」：只改当天时刻或天气覆盖，
  // 不触发事件，也不破坏引擎的绝对时间轴。
  if (!applyingTime) {
    if (Number.isFinite(next.hour) && Math.abs(next.hour - environment.hour) > 1e-6) timeEngine.manualHour(next.hour);
    if (next.weather !== environment.weather) timeEngine.manualWeather(next.weather === snap.weatherAuto ? null : next.weather);
  }
  environment = { ...next, hour: Math.max(0, Math.min(24, Number.isFinite(next.hour) ? next.hour : 12)), seasonTone: snap.calendar.season.tone };
  const period = timeOfDay(environment.hour);
  const weather = environment.weather;
  const seasonKey = snap.calendar.season.key;
  const seasonChanged = experience.dataset.season !== seasonKey;
  if (envDom.season !== seasonKey) { envDom.season = seasonKey; experience.dataset.season = seasonKey; }
  if (envDom.period !== period) { envDom.period = period; experience.dataset.time = period; envDom.modeBtn = ''; }
  const tone = environment.hour < 7 || environment.hour >= 19 ? 'dark' : 'light';
  if (envDom.tone !== tone) { envDom.tone = tone; experience.dataset.tone = tone; }
  if (envDom.weather !== weather) { envDom.weather = weather; experience.dataset.weather = weather; envDom.weatherBtn = ''; }
  const hourText = String(environment.hour);
  if (envDom.hour !== hourText) { envDom.hour = hourText; experience.dataset.hour = hourText; }
  // 天空渐变色写入前比对：和上一帧相同（同一分钟内时间滴答 / 拖条微调）就不碰 CSS 变量，免整页重算样式。
  const palette = environmentPalette(environment);
  if (envDom.skyTop !== palette.skyTop) { envDom.skyTop = palette.skyTop; experience.style.setProperty('--sky-top', palette.skyTop); }
  if (envDom.skyBottom !== palette.skyBottom) { envDom.skyBottom = palette.skyBottom; experience.style.setProperty('--sky-bottom', palette.skyBottom); }
  world?.setEnvironment({ hour: environment.hour, weather: environment.weather });
  if (seasonChanged) world?.setSeasonTone?.(snap.calendar.season.tone);
  if (envDom.modeBtn !== period) {
    envDom.modeBtn = period;
    for (const time of ['day', 'sunset', 'night']) {
      const button = $(`#${time}-toggle`);
      button.classList.toggle('active', period === time);
      button.setAttribute('aria-pressed', String(period === time));
    }
  }
  const clock = formatCampusTime(environment.hour);
  if (envDom.clock !== clock) {
    envDom.clock = clock;
    const shotTime = $<HTMLButtonElement>('[data-action="shot-time"]');
    if (envDom.shotIcon !== period) {
      envDom.shotIcon = period;
      shotTime.innerHTML = icon(period === 'day' ? 'sun' : period === 'sunset' ? 'sunset' : 'moon');
    }
    shotTime.title = `${clock} · 切换到${({day:'夕阳',sunset:'夜晚',night:'白天'})[period]}`;
    const slider = $<HTMLInputElement>('#campus-time');
    const value = String(environment.hour);
    if (slider.value !== value) slider.value = value;
    slider.setAttribute('aria-valuetext', clock);
    slider.style.setProperty('--time-progress', `${environment.hour / 24 * 100}%`);
    $('#time-value').textContent = clock;
  }
  const periodText = { day: '日光校园', sunset: '夕阳时分', night: '灯火入夜' }[period];
  if (envDom.periodText !== periodText) { envDom.periodText = periodText; $('#time-period').textContent = periodText; }
  if (envDom.weatherBtn !== weather) {
    envDom.weatherBtn = weather;
    for (const mode of ['rain', 'snow']) {
      const button = $(`#${mode}-toggle`);
      button.classList.toggle('active', weather === mode);
      button.setAttribute('aria-pressed', String(weather === mode));
    }
    $('[data-action="shot-snow"]').setAttribute('aria-pressed', String(weather === 'snow'));
  }
  const symbol = weather === 'clear' ? { day: 'sun', sunset: 'sunset', night: 'moon' }[period] : weather;
  const status = weather === 'clear' ? { day: '日光正好', sunset: '落日余晖', night: '灯火入夜' }[period]
    : { rain: '雨落校园', snow: '雪落校园' }[weather];
  const statusKey = symbol + status;
  if (envDom.status !== statusKey) {
    envDom.status = statusKey;
    $('#environment-status').innerHTML = icon(symbol) + status;
  }
  if (!applyingTime) timeUI?.render();
}

/** 引擎推进 / 控制操作之后：把时间、天气、季节一次性同步到界面与三维场景。 */
function applyTimeEngine(notices: TimeNotice[] = []) {
  const snap = timeEngine.snapshot();
  const weatherChanged = snap.weather !== environment.weather;
  applyingTime = true;
  setEnvironment({ hour: snap.hour, weather: snap.weather });
  applyingTime = false;
  timeUI?.render(snap);
  if (notices.length) timeUI?.notices(notices);
  if (weatherChanged) syncSceneAddress();
}

/** 委托判定所需的玩家位置；总览 / 飞行视角没有步行角色。 */
function timeProgress(): QuestProgress {
  const player = world?.walkerPosition ?? null;
  if (player) {
    playerScratch.x = player.x; playerScratch.z = player.z;
    questProgressValue.player = playerScratch;
    questProgressValue.onFoot = true;
  } else {
    questProgressValue.player = null;
    questProgressValue.onFoot = false;
  }
  return questProgressValue;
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
  'retry-3d': retry3D,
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
// 拖动时间条：每一次 input 直接落下（测试与指针频率都要求同步生效）；真正贵的是整张阴影贴图的
// 重画——已经交给 world 侧按 120ms 节流 + 太阳台阶量化（见 world.frame / applyLighting），
// 拖动时每帧只更新一次灯光配色，不再逐帧重画阴影。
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

function useFallback(reason?: string) {
  if (fallback) return;
  fallback = true;
  bootGeneration++;
  bootPromise = null;
  timeEngine.setPaused(true);      // 航拍是静态照片，不需要流动的时间
  timeUI?.render();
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
  if (reason) $('#fallback-reason').textContent = reason;
  $<HTMLButtonElement>('#retry-3d').hidden = params.get('view') === 'aerial';
}

function retry3D() {
  if (params.get('view') === 'aerial') return;
  $('#retry-3d').hidden = true;
  $('#fallback-view').hidden = true;
  experience.classList.remove('fallback');
  delete experience.dataset.renderMode;
  fallback = false;
  $('#change-character').hidden = false;
  $('#tour-start').innerHTML = tourStartHtml;
  document.querySelectorAll<HTMLButtonElement | HTMLInputElement>('[data-navigation-control],[data-environment]')
    .forEach(button => { button.disabled = false; button.title = ''; });
  void boot(true);
}

updateDirectory(); updateTourUI(); setEnvironment(environment);
timeUI = mountCampusTimeUI(experience, timeEngine, {
  onChange: () => applyTimeEngine(),
  progress: timeProgress,
  toast: message => toast(message),
});
applyTimeEngine();
let bootPromise: Promise<void> | null = null;
/** 每次启动 / 降级 / 重试递增，防止迟到的异步结果覆盖新会话（双渲染循环）。 */
let bootGeneration = 0;
/** 慢设备 / 弱网 / 小窗口下防止加载幕布无限停留。
 *  固定 60 s 超时会把「正在推进但较慢」的着色器预热误判为卡死并切到航拍，
 *  因此改为「连续无进度才判定卡死」，并保留绝对上限兜底。 */
const BOOT_STALL_MS = 45000;
const BOOT_TIMEOUT_MS = 120000;
let bootTimer: ReturnType<typeof setTimeout> | undefined;
let bootActive = false;
let bootStartedAt = 0;
let lastProgressAt = 0;
function watchdogTick() {
  if (!bootActive || experience.dataset.ready === 'true' || fallback) return;
  const now = performance.now();
  if (now - lastProgressAt < BOOT_STALL_MS && now - bootStartedAt < BOOT_TIMEOUT_MS) {
    bootTimer = setTimeout(watchdogTick, 3000);
    return;
  }
  console.warn('Campus boot stalled; switching to aerial fallback');
  useFallback('三维场景加载超时，已切换航拍导览；可点击「重试 3D 场景」');
  $('#loading').hidden = true;
  experience.dataset.ready = 'true';
  bootActive = false;
}
/** 加载进度条的「显示值」：上报的是目标值，真正画到条上的数字由 rAF 每帧向目标缓动逼近。
 *  原来每次上报直接改 width（还叠了一层 CSS transition），阶段之间一大跳、后续又久停不动，
 *  看上去就是「一下跳过去、随后卡住」。现在：
 *  ① 目标一跳，进度条在几帧内平滑追上（指数缓动，不超调）；
 *  ② 长时间等下载 / 预热着色器时，目标不变也会按等待时长最多向前「蠕」几格（从不虚报接近 100%），
 *     进度条和百分比始终在慢慢动，不会钉死在一个数字上；
 *  ③ 真正的 100% 只在全部准备完成时立即落定。 */
const loadingDisplay = { target: 0, shown: 0, raf: 0, stage: '', targetAt: 0 };
function formatLoadingValue(value: number) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}
function paintLoading(value: number) {
  const exact = Math.max(0, Math.min(100, value));
  const progressBar = $('#loading-progress');
  const rounded = Math.round(exact);
  progressBar.setAttribute('aria-valuenow', String(rounded));
  progressBar.setAttribute('aria-valuetext', `${rounded}%`);
  const text = formatLoadingValue(exact);
  const fill = $('#loading-progress-fill');
  if (fill.style.width !== `${text}`) fill.style.width = text;
  const percent = $('#loading-percent');
  if (percent.textContent !== text) percent.textContent = text;
}
function scheduleLoadingFrame() {
  if (loadingDisplay.raf) return;
  if (typeof requestAnimationFrame === 'function') loadingDisplay.raf = requestAnimationFrame(stepLoadingFrame) as unknown as number;
  else loadingDisplay.raf = setTimeout(stepLoadingFrame, 40) as unknown as number;
}
function stepLoadingFrame() {
  loadingDisplay.raf = 0;
  const target = loadingDisplay.target;
  if (target >= 100) { loadingDisplay.shown = 100; paintLoading(100); return; }
  let shown = loadingDisplay.shown;
  if (shown < target) {
    // 向目标指数缓动，并保底每帧至少走一点，长距离跃迁也只需约 0.3–0.5 秒。
    shown += Math.max((target - shown) * 0.16, 0.25);
    if (shown > target) shown = target;
  } else {
    // 等待期蠕进：目标不变越久，允许再多走一点（按等待秒数增长，最多 +6%），
// 进度条与百分比在长时间预热着色器 / 下载时也一直在慢慢动，但不会越过 99.2% 虚报完成。
    const waited = Math.max(0, performance.now() - loadingDisplay.targetAt) / 1000;
    const cap = Math.min(99.2, target + Math.min(6, 0.5 + waited * 0.4));
    if (shown < cap && shown < 99.2) shown = Math.min(cap, shown + 0.05);
  }
  loadingDisplay.shown = shown;
  paintLoading(Math.round(shown * 10) / 10);
  if (loadingDisplay.shown < Math.min(99.2, loadingDisplay.target + 6)) scheduleLoadingFrame();
}
function setLoadingProgress(progress: number, stage: string) {
  if (bootActive) lastProgressAt = performance.now();
  const exact = Math.max(0, Math.min(100, progress));
  if (exact !== loadingDisplay.target) { loadingDisplay.target = exact; loadingDisplay.targetAt = performance.now(); }
  if (stage !== loadingDisplay.stage) {
    loadingDisplay.stage = stage;
    if ($('#loading-stage').textContent !== stage) $('#loading-stage').textContent = stage;
  }
  if (exact >= 100) { loadingDisplay.shown = 100; paintLoading(100); return; }
  if (loadingDisplay.shown > exact) loadingDisplay.shown = exact;
  paintLoading(Math.round(loadingDisplay.shown * 10) / 10);
  scheduleLoadingFrame();
}
function boot(retry = false) {
  if (bootPromise && !retry) return bootPromise;
  if (retry) bootPromise = null;
  if (bootTimer !== undefined) clearTimeout(bootTimer);   // 重试时清理上一代看门狗
  bootTimer = undefined;
  const generation = ++bootGeneration;
  $('#loading').hidden = false;
  delete experience.dataset.ready;
  $('#loading').classList.remove('done');
  $('#loading-progress').setAttribute('aria-busy', 'true');
  loadingDisplay.target = 0; loadingDisplay.shown = 0;
  setLoadingProgress(2, '正在准备校园场景');
  loadingView.start();
  bootActive = true;
  bootStartedAt = lastProgressAt = performance.now();
  bootTimer = setTimeout(watchdogTick, 3000);
  bootPromise = initializeWorld(generation);
  void bootPromise.finally(() => {
    bootActive = false;
    if (bootTimer !== undefined) clearTimeout(bootTimer);
    bootTimer = undefined;
  });
  return bootPromise;
}
function isStaleBoot(generation: number) {
  return generation !== bootGeneration || fallback;
}
async function initializeWorld(generation: number) {
  if (params.get('view') === 'aerial') {
    useFallback();
    $('#loading-progress').setAttribute('aria-busy', 'false');
    setLoadingProgress(100, '正在打开校园');
    loadingView.finish();
    $('#loading').hidden = true;
    experience.dataset.ready = 'true';
    return;
  }
  try {
    let contextRecoverTimer = 0;
    const [{ createWorld }, { preloadMascotAssets }] = await Promise.all([import('./world'), import('./mascot-assets')]);
    if (isStaleBoot(generation)) return;
    // 校园伙伴 GLB 与三维场景并行准备：0 → 90 是真实的下载 / 解析进度。
    setLoadingProgress(10, '正在载入校园伙伴');
    await preloadMascotAssets(progress => setLoadingProgress(10 + progress * 80, '正在载入校园伙伴'));
    if (isStaleBoot(generation)) return;
    // 90 → 100 由 createWorld 每完成一段搭建、每编译完一组着色器逐格上报。
    setLoadingProgress(90, '正在搭建校园空间');
    world = await createWorld($('#scene-host'), {
      select: selectBuilding,
      navigationChange: updateNavigation,
      walking:walkUI.update,
      interact:walkUI.interact,
      loading: (progress, stage) => setLoadingProgress(progress, stage),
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
        // 时间只在这里流动。用墙钟时间而非渲染帧 delta（world 会 clamp 到 0.1s），
        // 这样低帧率或软件渲染下时间流速依然稳定；后台标签页回来最多补 2s。
        const now = performance.now();
        const wall = lastFrameWall ? Math.min(2, (now - lastFrameWall) / 1000) : delta;
        lastFrameWall = now;
        // 按「游戏分钟 / 天气 / 日期」节流同步场景，既保留隔帧阴影优化，
        // 也不会漏掉任何一分钟的事件副作用。
        const notices = timeEngine.tick(wall, timeProgress());
        const minute = Math.floor(timeEngine.totalHours * 60);
        if (minute !== lastTimeMinute || timeEngine.weather !== lastTimeWeather || timeEngine.dayIndex !== lastTimeDay) {
          lastTimeMinute = minute; lastTimeWeather = timeEngine.weather; lastTimeDay = timeEngine.dayIndex;
          applyTimeEngine(notices);
        } else if (notices.length) timeUI?.notices(notices);
        // 事件与时钟仍按游戏分钟节流；太阳 / 阴影按 sunShadowDelta 量化台阶整体推进（见 world.applyLighting），
      // 灯光方向与阴影贴图永远同进同退，不会出现影子追不上太阳的闪烁。
        if (!timeEngine.paused) world?.setSunHour?.(timeEngine.hour);
      },
      contextLost: () => {
        // 全屏轮播视角（镜头浏览）里丢上下文：直接收回全屏界面退到航拍，避免全屏黑屏卡在镜头模式里。
        if (shotIndex !== -1) {
          if (contextRecoverTimer) { clearTimeout(contextRecoverTimer); contextRecoverTimer = 0; }
          useFallback('三维视图暂时中断，已为你切换校园航拍；可点击「重试 3D 场景」');
          toast('三维视图暂时中断，已切换校园航拍');
          return;
        }
        // 游玩中显卡驱动复位 / 显存吃紧时浏览器会先丢掉 WebGL 上下文，随后通常会自动恢复
        // （three.js 收到 webglcontextrestored 后会重建 GL 状态与贴图）。不再一丢上下文就把玩家
        // 踢回航拍页：先等恢复，超过 6 秒仍未恢复才退回航拍兜底。
        if (contextRecoverTimer) clearTimeout(contextRecoverTimer);
        toast('显卡上下文暂时中断，正在尝试恢复三维视图…');
        contextRecoverTimer = window.setTimeout(() => {
          contextRecoverTimer = 0;
          useFallback('三维视图暂时中断，已为你切换校园航拍；可点击「重试 3D 场景」');
          toast('三维视图暂时中断，已切换校园航拍');
        }, 6000);
      },
      contextRestored: () => {
        if (contextRecoverTimer) { clearTimeout(contextRecoverTimer); contextRecoverTimer = 0; }
        toast('三维视图已恢复');
      },
    }, playerCharacter);
    // 超时 / 上下文丢失已切到航拍时，迟到的场景创建结果必须立即释放，避免双渲染循环与显存占用。
    if (isStaleBoot(generation)) {
      world.dispose(); world = null;
      $('#loading').hidden = true;
      experience.dataset.ready = 'true';
      return;
    }
    world.setEnvironment({ hour: environment.hour, weather: environment.weather });
    world.setSeasonTone?.(timeEngine.snapshot().calendar.season.tone);
    await world.ready;
    if (isStaleBoot(generation)) {
      world.dispose(); world = null;
      $('#loading').hidden = true;
      experience.dataset.ready = 'true';
      return;
    }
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
    useFallback('三维场景载入失败，已切换航拍导览；可点击「重试 3D 场景」');
  }
  setLoadingProgress(100, '正在打开校园');
  loadingView.finish();
  $('#loading-progress').setAttribute('aria-busy', 'false');
  $('#loading').classList.add('done');
  if(params.get('map')==='1' && shotIndex<0){walkUI.openMap();syncSceneAddress();}
  setTimeout(() => { $('#loading').hidden = true; }, 550);
  experience.dataset.ready = 'true';
}
if (params.get('view') === 'aerial') void boot();
window.addEventListener('pagehide', event => { if (!event.persisted) { timeUI?.dispose(); walkUI.dispose(); loadingView.dispose(); world?.dispose(); landscapeBrowsing.dispose(); releaseTimeSlider(); releaseRuntimeGuards(); if (bootTimer !== undefined) clearTimeout(bootTimer); } });
