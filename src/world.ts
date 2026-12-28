import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createCampus } from './campus';
import { createBuildingLabels } from './building-labels';
import { advanceOrbitPose, applyCameraPose, focusPointPose, interpolateOrbitPose } from './camera';
import { bindFreeView, type FreeMode } from './free-view';
import { campusCollisionWorld } from './campus-colliders';
import { trafficAgentCircles } from './actor-collision';
import type { DynamicCircle } from './collision';
import { bindLandscapePointer, sceneGeometry } from './landscape-viewport';
import { buildings, overviewPose } from './data';
import { createSkyEffects } from './sky';
import { createCampusCrowd } from './campus-crowd';
import { createRoadTraffic } from './road-traffic';
import { createWalkScene, pavingHeight } from './walk-scene';
import type { DemolitionTarget } from './campus-demolition';
import { createLibraryInterior, insideLibraryInterior } from './library-interior';
import { createGymInterior, gymEnterPose, gymExitPose } from './gym-interior';
import { createTeachingInterior } from './teaching-interior';
import { teachingCameraBlockers, teachingInteriorForStop } from './teaching-info';
import { dormGatlingPose } from './dorm-gatling';
import { flightEntryPose } from './thief-flight-scene';
import { createChristmasTree, CHRISTMAS_TREE_SPOTS } from './christmas-tree';
import { createCampusSloganSigns } from './campus-slogan-sign';
import { arrival, type WalkStatus } from './walk-places';
import { catArrival, catSpotFor } from './cat-spots';
import { frameViewpoint, type Viewpoint } from './viewpoints';
import { createWeatherEffects, environmentPalette, type EnvironmentState, type SeasonTone } from './environment';
import { overviewPoseForViewport, reframePoseForFov } from './viewport';
import type { CameraPose, CampusBuilding, Point3 } from './types';
import { studentCharacterId, type PlayerCharacterId } from './mascot';
import { createBadmintonMatch, type BadmintonMatchHandle } from './badminton-match';
import { createKartMatch, type KartMatchHandle } from './kart-match';
import type { VehicleKind } from './vehicles';
import { INPUT_RESET_EVENT } from './runtime-guard';
import { classifyGpu, detectRendererName, markGpuUnstable, resolveQualityProfile } from './quality-tier';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

interface WorldCallbacks {
  select: (id: string) => void;
  manualControl: () => void;
  frame: (delta: number) => void;
  contextLost: () => void;
  /** 浏览器把 WebGL 上下文恢复回来（显卡驱动复位 / 显存回收后自动恢复）。 */
  contextRestored?: () => void;
  focusPoint: (point: Point3) => void;
  navigationChange: (mode: 'orbit' | FreeMode, orbiting: boolean) => void;
  walking?: (status: WalkStatus) => void;
  interact?: () => void;
  /** 搭建校园的真实阶段进度（90 → 100），每完成一段就上报一次。 */
  loading?: (progress: number, stage: string) => void;
}

/** 让出一帧给加载幕布：浏览器要先完成一次绘制，新的百分比才会被看到。 */
function nextPaint(): Promise<void> {
  if (typeof requestAnimationFrame !== 'function') return new Promise(resolve => setTimeout(resolve, 0));
  return new Promise(resolve => {
    let settled = false;
    const finish = () => { if (!settled) { settled = true; resolve(); } };
    // rAF 之后浏览器会先完成这一帧的绘制，再用宏任务把控制权还回来。
    requestAnimationFrame(() => setTimeout(finish, 0));
    // 后台标签页里 rAF 会暂停，用定时器兜底避免加载永远卡住。
    setTimeout(finish, 150);
  });
}

/** 摆渡车「静态零件按材质合并」：每辆车原本是 230+ 个独立小网格（车身盒体 80+、轮辐 40、螺母 40、
 *  轮胎/轮毂 24…），4 辆就是 900+ 次 draw call，主渲染与每次阴影重绘都要跟着画一遍，
 *  是全景帧耗时最大的单一来源（实测 4655 次绘制里约 930 次来自摆渡车队）。
 *  这里在搭建完成后把每辆车里「不会动、同材质」的车身 / 司机乘客网格各合成 1 个网格；
 *  会动的门扇、踏步、方向节、车轮、车牌、接触阴影与命名部件一律保持原样（合并后外形、
 *  碰撞与点击拾取完全一致），轮辐 / 螺母之外的细小车轮件同时关掉投影。返回被合并掉的网格数。 */
function slimShuttleFleet(root: THREE.Object3D): number {
  const fleet = root.getObjectByName('campus-shuttle-fleet');
  if (!fleet) return 0;
  let removed = 0;
  const mergeStatic = (owner: THREE.Object3D) => {
    owner.updateWorldMatrix(true, true);
    const buckets = new Map<THREE.Material, THREE.Mesh[]>();
    for (const child of owner.children) {
      if (!(child instanceof THREE.Mesh) || (child as THREE.InstancedMesh).isInstancedMesh) continue;
      const material = child.material as THREE.Material;
      if (Array.isArray(material) || !material || material.transparent || child.name) continue;
      if ((material as THREE.MeshStandardMaterial).vertexColors) continue;
      const list = buckets.get(material) ?? [];
      list.push(child); buckets.set(material, list);
    }
    if (!buckets.size) return;
    const inverse = new THREE.Matrix4().copy(owner.matrixWorld).invert();
    const matrix = new THREE.Matrix4();
    let index = 0;
    for (const [material, meshes] of buckets) {
      if (meshes.length < 2) continue;
      const parts: THREE.BufferGeometry[] = [];
      let castShadow = false;
      for (const mesh of meshes) {
        let geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        matrix.multiplyMatrices(inverse, mesh.matrixWorld);
        geometry.applyMatrix4(matrix);
        for (const name of Object.keys(geometry.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geometry.deleteAttribute(name);
        if (!geometry.attributes.normal || !geometry.attributes.position) { geometry.dispose(); geometry = null as unknown as THREE.BufferGeometry; break; }
        if (!geometry.attributes.uv) geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 2), 2));
        parts.push(geometry);
        castShadow ||= mesh.castShadow;
      }
      const merged = parts.length === meshes.length ? mergeGeometries(parts, false) : null;
      parts.forEach(part => part.dispose());
      if (!merged) continue;
      const combined = new THREE.Mesh(merged, material);
      combined.name = `shuttle-merged-part-${index++}`;
      combined.castShadow = castShadow;
      combined.receiveShadow = true;
      owner.add(combined);
      for (const mesh of meshes) owner.remove(mesh);
      removed += meshes.length - 1;
    }
  };
  for (const unit of fleet.children) {
    mergeStatic(unit);
    // 司机与两名乘客是静态的 seatedStudent 小组（无名 Group）：各自按材质并成几块。
    for (const child of unit.children) if (!(child instanceof THREE.Mesh) && !child.name && child.children.length) mergeStatic(child);
    // 车轮细件（轮辐/螺母/胎壁/轮辋/轮毂/中心标）投影在远近视图里都看不见，只留轮胎投影。
    unit.traverse(object => {
      if ((object as THREE.Mesh).isMesh && /^shuttle-wheel-/i.test(object.name) && !/tyre$/i.test(object.name)) object.castShadow = false;
    });
  }
  return removed;
}

export async function createWorld(host: HTMLElement, callbacks: WorldCallbacks, playerCharacter: PlayerCharacterId = studentCharacterId) {
  const reportLoading = (progress: number, stage: string) => {
    callbacks.loading?.(progress, stage);
    return nextPaint();
  };
  const mobileQuery = matchMedia('(max-width: 760px)');
  let mobile = mobileQuery.matches;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** 画质档位：手机 / 普通办公本 / 独显桌面各一套渲染预算（见 quality-tier.ts，可用 ?quality= 覆盖）。
   *  先探一次实际 WebGL 显卡：双显卡笔记本的浏览器常常默认跑在核显（如 AMD Radeon 610M）上，
   *  只看 CPU 核数 + 内存会误判成高档，3.6M 像素 + PCFSoft 阴影在核显上直接卡成 PPT 并触发
   *  显卡驱动复位（WebGL 上下文丢失 → 白屏 + 页面无响应）。 */
  const rendererName = detectRendererName();
  const gpuKind = classifyGpu(rendererName);
  const quality = resolveQualityProfile(null, rendererName);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#eff1e8', 1800, 3300);
  // Campus-wide views contain centimetre-scale facade and paving layers.
  // Preserve their ordering when zooming from a single building to the full site.
  const renderer = new THREE.WebGLRenderer({ antialias: quality.antialias, alpha: true, logarithmicDepthBuffer: quality.logarithmicDepthBuffer, powerPreference: 'high-performance' });
  /** 自适应分辨率：持续掉帧时按档下调像素比，回升只回到当前档位的上限。 */
  let qualityScale = 1;
  let frameAvgMs = 16;
  let qualityCheckedAt = 0;
  let fastChecks = 0;
  let slowStrikes = 0;
  /** 首帧开始后的自适应预热窗口（ms 时间戳）：这之前的长帧不计入降档判断。 */
  let adaptiveWarmUntil = 0;
  const applyPixelRatio = () => {
    // 像素预算封顶：2560×1600 这类高分屏上 DPR 1.5 会把画布顶到约 410 万物理像素（再叠 4×MSAA），
    // 现在按档位把物理像素总数压进 maxPixels（手机 120 万 / 普通电脑 220 万 / 独显 360 万）。
    const dpr = Math.max(1, devicePixelRatio || 1);
    const cssWidth = renderer.domElement.clientWidth || window.innerWidth || 1;
    const cssHeight = renderer.domElement.clientHeight || window.innerHeight || 1;
    const budgetCap = Math.sqrt(quality.maxPixels / Math.max(1, cssWidth * cssHeight));
    const cap = Math.max(quality.minPixelRatio, Math.min(dpr, quality.maxPixelRatio, budgetCap));
    const ratio = Math.max(quality.minPixelRatio, cap * qualityScale);
    if (Math.abs(renderer.getPixelRatio() - ratio) > 0.01) renderer.setPixelRatio(ratio);
  };
  applyPixelRatio();
  renderer.setClearColor(0xeff1e8, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = quality.shadowType === 'basic' ? THREE.BasicShadowMap : quality.shadowType === 'pcf' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  // The shadow map is refreshed on alternate frames (see frame()), which keeps
  // people, traffic and shuttle shadows current while halving the shadow pass.
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', '校园三维视图，可拖动旋转、滚轮缩放，点击建筑或地面转动镜头');
  host.append(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(mobile ? 43 : 39, 1, 1, 5500);
  const releaseLandscapePointer=bindLandscapePointer(renderer.domElement,host.parentElement!);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  // Keep the inertial glide but track the pointer closely: 0.075 × 0.6 applied
  // under 5% of a drag per frame, which read as sluggish and laggy.
  controls.dampingFactor = 0.24;
  controls.minDistance = 55;
  controls.maxDistance = 2300;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = Math.PI / 2.25;
  controls.panSpeed = 0.85;
  controls.rotateSpeed = 0.85;
  controls.zoomSpeed = 0.8;
  const hemi = new THREE.HemisphereLight(0xfffff4, 0xa3b694, 2.25);
  scene.add(hemi);
  const sunlight = new THREE.DirectionalLight(0xfff6dd, 3.1);
  sunlight.position.set(-450, 750, 450);
  sunlight.castShadow = true;
  // 阴影贴图按画质档位起步（手机 1024 / 普通电脑 2048 / 独显 2048），只有高档桌面允许升到 4096 一次。
  sunlight.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
  Object.assign(sunlight.shadow.camera, { left: -600, right: 600, top: 600, bottom: -600, near: 100, far: 2200 });
  // A large normalBias detached shadows from building feet and left visible gaps.
  sunlight.shadow.normalBias = .08;
  sunlight.shadow.bias = -0.00004;
  sunlight.target.position.set(-20, 0, -60);
  scene.add(sunlight, sunlight.target);
  const sunDir = new THREE.Vector3(-450, 750, 450).normalize();
  /** 4096 阴影只在高档桌面上、且整局没掉过帧时升一次；降下来后不再回升，避免 2048↔4096 反复重建贴图。 */
  let shadowHiRes = false;
  let shadowHiResAllowed = quality.allowHiResShadow;
  /** 阴影贴图边长缩放：像素比已降到下限仍在掉帧时再砍一半（2048→1024 / 1024→512）。 */
  let shadowScale = 1;
  const applyShadowQuality = () => {
    const base = shadowHiRes && shadowHiResAllowed ? Math.min(4096, quality.shadowMapSize * 2) : quality.shadowMapSize;
    const size = Math.max(512, Math.round(base * shadowScale));
    if (sunlight.shadow.mapSize.x === size) return;
    sunlight.shadow.mapSize.set(size, size);
    sunlight.shadow.map?.dispose();
    sunlight.shadow.map = null;
    shadowStale = true;
  };
  /** 统一降档出口：长帧 / 持续慢帧都走这里。
   *  先撤高分辨率阴影并永久锁掉回升 → 砍阴影贴图边长（1024→512，只影响影子锐度）→
   *  最后才小幅下调像素比（每次 -0.06，且不会低于清晰度下限），优先保证画面不糊。
   *  反过来把阴影贴图先砍半，也让核显机器不必靠「整屏降分辨率」来换帧率。 */
  const downgradeQuality = () => {
    if (shadowHiRes) { shadowHiRes = false; applyShadowQuality(); }
    shadowHiResAllowed = false;
    fastChecks = 0;
    slowStrikes = 0;
    if (shadowScale > .5) {
      shadowScale = .5;
      applyShadowQuality();
    } else if (qualityScale > quality.minQualityScale) {
      qualityScale = Math.max(quality.minQualityScale, Math.round((qualityScale - .06) * 100) / 100);
      applyPixelRatio();
    }
  };
  /** WebGL 上下文刚恢复：直接压到最低渲染预算，避免同一台机器反复丢上下文（白屏 → 退航拍）。 */
  const stabilizeAfterContextLoss = () => {
    shadowHiRes = false;
    shadowHiResAllowed = false;
    fastChecks = 0;
    slowStrikes = 0;
    adaptiveWarmUntil = performance.now() + 3000;
    qualityScale = quality.minQualityScale;
    if (shadowScale > .5) { shadowScale = .5; applyShadowQuality(); }
    applyPixelRatio();
  };
  await reportLoading(91, '正在搭建校园空间');
  const campus = createCampus(buildings);
  scene.add(campus.group);
  await reportLoading(92, '正在布置教学楼宇');
  const skyEffects = createSkyEffects(reducedMotion);
  const buildingLabels = createBuildingLabels(buildings, campus.labelAnchors);
  scene.add(buildingLabels.group);
  const landmarkLabels = createBuildingLabels(campus.landmarks.map(landmark => ({
    id: landmark.id, name: landmark.name, category: 'landmark' as const, floors: 0, position: landmark.anchor,
  })), new Map(campus.landmarks.map(landmark => [landmark.id, new THREE.Vector3(...landmark.anchor)])), false);
  scene.add(landmarkLabels.group);
  const weatherEffects = createWeatherEffects(mobile, reducedMotion);
  scene.add(weatherEffects.group);
  await reportLoading(93, '正在点亮天空与天气');
  let environment: EnvironmentState = { hour: 12, weather: 'clear' };
  /** 季节染色走独立通道，setEnvironment 的 {hour, weather} 契约保持不变。 */
  let seasonTone: SeasonTone | undefined;
  let nightLight=0;
  let wideFog = { near: 1800, far: 3300 };
  let displayHour = 12;
  let hourTween: { from: number; to: number; elapsed: number; duration: number } | null = null;
  /** 上一次重绘阴影时用的太阳小时数：太阳挪动不足 sunShadowDelta 就不重画整张阴影贴图。 */
  let lastShadowHour = -1;
  /** 上一次重绘阴影贴图的时刻（ms）：太阳 / 环境变化的重绘按时间节流，拖时间条时不逐帧重画。 */
  let lastShadowRefreshAt = -1e9;
  /** 两次「太阳 / 环境变化」触发的阴影重绘之间至少间隔的毫秒数（约 8 次/秒）。 */
  const SHADOW_REFRESH_MIN_MS = 120;
  /** 上一次请求的「量化太阳小时」（把太阳 / 环境色量化到 sunShadowDelta 的整数倍，见 applyLighting）。 */
  let litStep = Number.NaN;
  /** 上一次真正提交给显卡的量化小时（灯光与阴影永远在同一次提交里一起更新）。 */
  let appliedStep = Number.NaN;
  /** 上一次太阳台阶变化的时刻：连续快速变化（拖时间条）时把阴影重绘节流放宽，少做几次重型阴影 pass。 */
  let lastLitChangeAt = -1e9;
  let shadowRefreshMinMs = SHADOW_REFRESH_MIN_MS;
  function applyLighting(hour: number, force = false) {
    displayHour = hour;
    // 太阳与阴影必须同进同退：早期版本里方向光逐帧转动、阴影贴图隔几帧（或隔一个 sunShadowDelta）
    // 才重画，两次重绘之间「光已经转了、影子还是旧的」，明暗交界线来回跳，建筑与人物阴影都一闪一闪。
    // 现在把太阳 / 环境色量化到 sunShadowDelta 的整数倍，并且「只登记目标台阶、不立刻改灯」——
    // 等 frame() 真正要重画阴影贴图的那一刻才由 commitLighting() 一起提交灯光与朝向，
    // 拖时间条跨过很多个台阶时中间态不会先落到灯光上，既不闪光也少做无用功。
    const step = quality.sunShadowDelta;
    const stepped = Math.round(hour / step) * step;
    if (!force && stepped === litStep) return;
    // 快速连续拨动（拖时间条）：相邻两次台阶变化间隔 < 220ms 视为拖动中，阴影重绘节流放宽到 300ms；
    // 松手后下一段静止里 tick 与最后一次 shadowStale 会把阴影补到最终时刻。
    const changeAt = performance.now();
    shadowRefreshMinMs = changeAt - lastLitChangeAt < 220 ? 300 : SHADOW_REFRESH_MIN_MS;
    lastLitChangeAt = changeAt;
    litStep = stepped;
    shadowStale = true;
  }
  function commitLighting() {
    if (appliedStep === litStep) return;
    appliedStep = litStep;
    const state = { ...environment, hour: litStep };
    const palette = environmentPalette(seasonTone ? { ...state, seasonTone } : state, mobile);
    nightLight = palette.lampStrength;
    hemi.color.set(palette.sky);
    hemi.groundColor.set(palette.ground);
    hemi.intensity = palette.ambient;
    sunlight.color.set(palette.sun);
    sunlight.intensity = palette.sunlight;
    // Lower golden-hour light casts long shadows, then transitions to broad moonlight.
    sunDir.fromArray(palette.sunPosition).normalize();
    (scene.fog as THREE.Fog).color.set(palette.fog);
    wideFog = { near: palette.fogNear, far: palette.fogFar };
    renderer.setClearColor(palette.fog, 0);
    renderer.toneMappingExposure = palette.exposure;
  }
  function setEnvironment(next: EnvironmentState) {
    const weatherChanged = environment.weather !== next.weather;
    environment = { ...next };
    // 天气切换会改雾色 / 光照配色，阴影贴图跟着重画一次（时间滴答不会走到这里的分支）。
    if (weatherChanged) { shadowStale = true; litStep = Number.NaN; appliedStep = Number.NaN; }
    // Preset buttons and viewpoint shots jump hours at once; ease the sun and
    // shadows over 0.7s instead of snapping the whole scene in a single frame.
    if (Math.abs(next.hour - displayHour) > 0.6 && !reducedMotion) {
      hourTween = { from: displayHour, to: next.hour, elapsed: 0, duration: .7 };
    } else {
      hourTween = null;
      applyLighting(next.hour, weatherChanged);
    }
    const palette = environmentPalette(environment, mobile);
    campus.setEnvironment(environment);
    weatherEffects.setEnvironment(environment);
    skyEffects.setEnvironment(environment);
    gymInterior?.setNight(palette.lampStrength);
  }
  /** Per-frame solar update: keeps sun, sky and shadow direction continuous
   *  between the engine's minute-level UI/events without re-running weather or
   *  campus material updates on every frame. */
  function setSunHour(hour: number) {
    if (disposed || hourTween || Math.abs(hour - displayHour) < 1e-6) return;
    environment = { ...environment, hour };
    applyLighting(hour);
  }
  let transition: { from: CameraPose; to: CameraPose; elapsed: number; duration: number } | null = null;
  let overviewFraming = true;
  let activeShot: Viewpoint | null = null;
  let focusedCat: string | undefined;
  let disposed = false;
  let suspended = false;
  // 3D 小游戏：直接运行在校园已建成的场地里（见 badminton-match.ts / kart-match.ts）。
  let badmintonMatch: BadmintonMatchHandle | null = null;
  let kartMatch: KartMatchHandle | null = null;
  let {view:bounds,page:pageBounds}=sceneGeometry(host);
  let portraitOverview = mobile && bounds.width < bounds.height;
  let elapsed = 0;
  let pendingPhoto:((data:string)=>void)|null=null;
  let lastFrame = performance.now();
  let animation = 0;
  let shadowStale = true;
  let frameStamp = 0;
  const abort = new AbortController();
  const labelRoot = document.querySelector<HTMLElement>('#labels')!;
  const marker = new THREE.Mesh(new THREE.RingGeometry(1, 1.025, 72), new THREE.MeshBasicMaterial({ color: '#397c62', transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false }));
  marker.rotation.x = -Math.PI / 2;
  marker.visible = false;
  scene.add(marker);
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let pointerStart = { x: 0, y: 0, id: -1 };
  let moved = false;
  let activePointers = new Set<number>();
  let orbiting = false;
  let savedView: { pose: CameraPose; overview: boolean } | null = null;
  // Camera blockers for the over-shoulder classroom camera (walls and ceiling).
  const obstacles: THREE.Box3[] = [];
  // 教室内的跟随镜头遮挡：墙体与吊顶，避免第三人称镜头穿出教室或越过吊顶。
  for (const [minX, minY, minZ, maxX, maxY, maxZ] of teachingCameraBlockers()) {
    obstacles.push(new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ)));
  }
  // 室外跟随 / 骑行镜头的遮挡：图书馆、教学楼、行政楼、宿舍、食堂、体育馆、培训中心等
  // 实体校舍的「墙体轮廓」。此前这里只有室内隔墙，第三人称骑行贴着楼拐弯时镜头会直接
  // 穿进楼体里看到内墙和空洞，现在相机会在墙前收近。
  // 轮廓取建筑数据里的宽 / 深（rotation 为 ±90° 时宽深对调），不用 setFromObject 的包
  // 围盒——后者含 1~4 m 挑檐，会把贴墙站立的 pivot 判成「在盒内」而跳过遮挡；
  // 高度仍取模型包围盒。牌楼校门、运动场看台、露天球场是镂空 / 可进入结构，不参与。
  const solidCameraKinds = new Set(['library', 'courtyard', 'slab', 'canteen', 'hall']);
  for (const building of buildings) {
    if (!solidCameraKinds.has(building.kind)) continue;
    const model = campus.buildingObjects.get(building.id);
    if (!model) continue;
    const bounds = new THREE.Box3().setFromObject(model);
    if (bounds.isEmpty()) continue;
    const quarterTurn = Math.abs(Math.abs(building.rotation ?? 0) - Math.PI / 2) < .01;
    const halfX = (quarterTurn ? building.depth : building.width) / 2;
    const halfZ = (quarterTurn ? building.width : building.depth) / 2;
    const [cx, , cz] = building.position;
    if (!(halfX > 0 && halfZ > 0)) continue;
    obstacles.push(new THREE.Box3(
      new THREE.Vector3(cx - halfX, bounds.min.y, cz - halfZ),
      new THREE.Vector3(cx + halfX, bounds.max.y, cz + halfZ),
    ));
  }
  const hill = campus.group.getObjectByName('central-elevated-park')!;
  const groundRay = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0,-1,0));
  function groundHeight(x: number, z: number) {
    if (x < -240 || x > -20 || z < -15 || z > 215) return pavingHeight(x,z);
    groundRay.ray.origin.set(x,100,z);
    return Math.max(.09, (groundRay.intersectObject(hill)[0]?.point.y ?? 0)+.34);
  }
  // Solid campus: every building shell, gate structure, plaza prop, NPC and
  // vehicle is collidable. The walker / ridden vehicle is a circle swept along
  // its movement (wider for cars), so nobody clips through walls or each other.
  const collision = campusCollisionWorld();
  let freeViewRef: ReturnType<typeof bindFreeView> | null = null;
  function playerCollisionRadius() {
    const ride = freeViewRef?.ride;
    if (!ride) return .42;
    return ride.kind === 'car' ? 1.05 : ride.kind === 'bicycle' ? .44 : .5;
  }
  const trafficScratch: DynamicCircle[] = [];
  function blockedByTraffic(fromX: number, fromZ: number, toX: number, toZ: number, radius: number) {
    trafficScratch.length = 0;
    for (const circle of trafficAgentCircles('local-player')) trafficScratch.push(circle);
    const dx = toX - fromX, dz = toZ - fromZ;
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-9) return false;
    const steps = Math.max(1, Math.ceil(dist / .35));
    let prevX = fromX, prevZ = fromZ;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, px = fromX + dx * t, pz = fromZ + dz * t;
      for (const c of trafficScratch) {
        const min = radius + c.radius;
        const nx = px - c.x, nz = pz - c.z;
        if (nx * nx + nz * nz >= min * min) continue;
        const ox = prevX - c.x, oz = prevZ - c.z;
        // Already overlapping and stepping further in: blocked. Stepping out is allowed.
        if (nx * nx + nz * nz < ox * ox + oz * oz - 1e-9) return true;
      }
      prevX = px; prevZ = pz;
    }
    return false;
  }
  function canWalk(from: Point3, to: Point3) {
    const dx = to[0] - from[0], dz = to[2] - from[2];
    const radius = playerCollisionRadius();
    if (Math.abs(dx) + Math.abs(dz) < 1e-9) return !collision.blocked(from[0], from[2], Math.min(radius, .42));
    if (collision.sweepCircle(from[0], from[2], to[0], to[2], radius).hit) return false;
    return !blockedByTraffic(from[0], from[2], to[0], to[2], radius);
  }
  const freeView = bindFreeView(renderer.domElement, document.querySelector<HTMLElement>('#free-controls')!, () => setFreeMode(null), groundHeight, canWalk);
  freeViewRef = freeView;
  const gymInterior=createGymInterior();
  const demolitionTargets:DemolitionTarget[]=buildings.flatMap(building=>{
    const model=campus.buildingObjects.get(building.id);
    if(!model||building.kind==='courts')return [];
    return [{id:building.id,name:building.name,group:model,accent:building.accent,
      ...(building.id==='gym'?{collapseGroups:[gymInterior.group]}:{})}];
  });
  const traffic = createRoadTraffic(groundHeight, reducedMotion, mobile);
  scene.add(traffic.group);
  // 车流（154 个网格、约 82 万三角面）不参与阴影投影：阴影贴图每次重绘都要多画 100+ 个投影网格，
  // 而在俯瞰 / 远景下汽车投在地面的小影子几乎看不见。关掉后每张阴影贴图省下约 1/5 的投影绘制，
  // 主画面里车辆照常显示，外观不受影响。
  traffic.group.traverse(object => { if ((object as THREE.Mesh).isMesh) object.castShadow = false; });
  // 节日圣诞树（图书馆前广场、牌楼校门、校名石）：独立自包含模块，不介入步行状态机。
  const christmasTrees = CHRISTMAS_TREE_SPOTS.map((spot) => {
    const tree = createChristmasTree({
      id: spot.id,
      x: spot.x,
      z: spot.z,
      y: groundHeight(spot.x, spot.z),
      scale: spot.scale,
    });
    scene.add(tree.group);
    return tree;
  });
  // 「我❤潮卫职」三维打卡牌：校名石校门与牌楼校门各一座（独立自包含模块）。
  const sloganSigns = createCampusSloganSigns(groundHeight);
  sloganSigns.forEach((sign) => scene.add(sign.group));
  await reportLoading(94, '正在布置校园街景');
  // Hand the walker back to the free-view controller after a shuttle animation
  // that ended without a teleport (e.g. the called bus gave up waiting).
  const resyncWalker=(x:number,z:number,yaw:number)=>{
    if(freeView.mode!=='walk')return;
    const y=groundHeight(x,z)+2.2;
    freeView.enter({position:[x,y,z],target:[x+Math.sin(yaw)*40,y,z+Math.cos(yaw)*40]},'walk');
  };
  // 校园人流：按上下课时间调整同学 / 行人 / 教职工 NPC 的密度、路线与停留点（单个实例化批次绘制）。
  const crowd = createCampusCrowd(campus.walkingRoutes, { mobile, reduced: reducedMotion, ground: groundHeight, hour: 12 });
  scene.add(crowd.group);
  const life=createWalkScene(campus.walkingRoutes,obstacles,groundHeight,reducedMotion,callbacks.walking,playerCharacter,demolitionTargets,resyncWalker,
    (origin,direction,weapon,maxDistance)=>crowd.hitByWeapon(origin,direction,weapon,maxDistance)?.distance ?? undefined,
    (origin,direction,weapon,maxDistance)=>crowd.probeWeapon(origin,direction,weapon,maxDistance)?.distance ?? null,
    crowd);
  scene.add(life.group);
  // 摆渡车队静态零件按材质合并（4 辆车 900+ 网格 → 每车十来个车身块），主渲染与阴影重绘都省下大量 draw call。
  const mergedShuttleParts = slimShuttleFleet(life.group);
  await reportLoading(95, '正在迎接校园伙伴');
  // 图书馆一层室内（中庭 / 安静自习区 / 休闲阅览区 / 入口通道）：独立于校区建筑组，常亮。
  const libraryInterior=createLibraryInterior();
  scene.add(libraryInterior.group);
  await reportLoading(96, '正在布置图书馆');
  // 图书馆椭圆学术交流中心（鼓形体 + 屋顶花园）：只在室外出现；玩家走进门厅/中庭/阅览区时隐藏，
  // 否则这个实心椭球体会把一层室内场景挡在身后（见下方 frame() 里的切换）。
  const exchangeHall = campus.buildingObjects.get('library')?.getObjectByName('library-exchange-hall') ?? null;
  /** 玩家是否处在“能看到一层室内”的范围内：玻璃门厅、入口通道、中庭或两间阅览区。 */
  const insideLibraryView = (x: number, z: number) => insideLibraryInterior(x, z) || (x > 110 && x < 136.9 && Math.abs(z + 125) < 10.7);
  // 体育馆一层室内（篮球场 / 8 片羽毛球场 / 三面看台 / 正门门厅）：独立 Group，按日夜调整灯光。
  scene.add(gymInterior.group);
  // 教学楼一层教室场景（P1 小教室 / P3 中阶梯教室 / P4 大阶梯教室 / 大厅与入口台阶）。
  const teachingInterior=createTeachingInterior();
  scene.add(teachingInterior.group);
  await reportLoading(97, '正在布置教室与场馆');
  let showLabels=true;
  function refreshLabels(){
    buildingLabels.setVisible(showLabels && freeView.mode!=='walk');
    landmarkLabels.setVisible(showLabels && freeView.mode!=='walk');
  }
  /** 进入角色漫游的某个目的地；教室使用第一人称（按 V 可切回跟随视角）。 */
  function enterWalkAt(destination: string) {
    const cat = catSpotFor(destination);
    focusedCat = cat?.cat.id;
    life.start();
    if (cat) life.changeView();
    else if (teachingInteriorForStop(destination)) {
      life.changeView();
      camera.fov = 65;
      camera.updateProjectionMatrix();
    }
    freeView.enter(cat ? catArrival(cat, groundHeight) : arrival(destination, p => canWalk(p, p)), 'walk');
    setPose(life.step(freeView.pose, camera, 0, elapsed, nightLight, freeView.ride, focusedCat, freeView.vehicleKind)!);
  }
  function walkTo(id:string) {
    if(freeView.mode!=='walk')return;
    life.teleport();
    enterWalkAt(id);
  }
  /** 体育馆正门「进入」：把漫游角色送到一层门厅内，正对篮球场与三面看台。 */
  function enterGym(){
    if(freeView.mode!=='walk'||freeView.ride)return false;
    life.teleport(); life.start(); focusedCat=undefined;
    freeView.enter(gymEnterPose(),'walk');
    setPose(life.step(freeView.pose,camera,0,elapsed,nightLight,freeView.ride,focusedCat,freeView.vehicleKind)!);
    return true;
  }
  /** 体育馆「走出」：回到正门台阶前的广场。 */
  function leaveGym(){
    if(freeView.mode!=='walk'||freeView.ride)return false;
    life.teleport(); life.start(); focusedCat=undefined;
    freeView.enter(gymExitPose(),'walk');
    setPose(life.step(freeView.pose,camera,0,elapsed,nightLight,freeView.ride,focusedCat,freeView.vehicleKind)!);
    return true;
  }
  function notifyNavigation() {
    renderer.domElement.setAttribute('aria-label',freeView.mode
      ? `校园${freeView.mode === 'walk' ? (life.firstPerson?'第一人称':'跟随角色') : '自由飞行'}视图，拖动转头，WASD或方向键移动，Esc退出`
      : activeShot
        ? `${activeShot.title}，可拖动旋转、滚轮缩放，按 Esc 返回沙盘`
        : '校园三维视图，可拖动旋转、滚轮缩放，点击建筑或地面环绕查看');
    callbacks.navigationChange(freeView.mode ?? 'orbit',orbiting);
  }
  function setOrbiting(next: boolean) { orbiting = next; notifyNavigation(); }
  function setFreeMode(mode: FreeMode | null, restore = true, destination='main-gate') {
    if (mode === freeView.mode) return;
    if(mode!=='walk')focusedCat=undefined;
    const previousMode = freeView.mode;
    if(previousMode==='walk') life.stop();
    resetPointers();
    transition = null; orbiting = false;
    shadowStale = true;
    if (!mode) {
      freeView.leave(); controls.enabled = true; camera.near = 1; camera.fov = mobile ? 43 : 39;
      if (savedView && restore) { overviewFraming = savedView.overview; setPose(savedView.pose); }
      savedView = null;
    } else if(mode==='walk'){
      if(!previousMode) savedView={pose:pose(),overview:overviewFraming};
      callbacks.manualControl();overviewFraming=false; marker.visible=false;
      controls.enabled=false; camera.near=.13;camera.fov=58;
      enterWalkAt(destination);
    } else {
      if (!freeView.mode) savedView = {pose:pose(),overview:overviewFraming};
      callbacks.manualControl(); overviewFraming = false;
      const current = pose(), target = new THREE.Vector3(...current.target);
      const direction = new THREE.Vector3(...current.position).sub(target).setY(0).normalize();
      if (!direction.lengthSq()) direction.set(0,0,1);
      let entry = new THREE.Vector3(-274,0,300);
      const currentPosition = new THREE.Vector3(...current.position);
      const keepPosition = previousMode !== null;
      const centre = previousMode ? currentPosition : target;
      for (const distance of [100,140,200,60]) {
        if (keepPosition) { entry.copy(currentPosition); break; }
        let found = false;
        for (const angle of [0,Math.PI/2,-Math.PI/2,Math.PI]) {
          const candidate = direction.clone().applyAxisAngle(new THREE.Vector3(0,1,0),angle).multiplyScalar(distance).add(centre);
          candidate.x = THREE.MathUtils.clamp(candidate.x,-620,470);
          candidate.z = THREE.MathUtils.clamp(candidate.z,-570,470);
          if (!canWalk(candidate.toArray() as Point3,candidate.toArray() as Point3)) continue;
          entry = candidate; found = true; break;
        }
        if (found) break;
      }
      entry.y = previousMode ? Math.max(currentPosition.y,groundHeight(entry.x,entry.z)+3) : groundHeight(entry.x,entry.z) + 48;
      const look = previousMode
        ? entry.clone().add(new THREE.Vector3(...current.target).sub(currentPosition))
        : target.clone().setY(entry.y - 20);
      controls.enabled = false; camera.near = .15; camera.fov = 55;
      freeView.enter({position:entry.toArray() as Point3,target:look.toArray() as Point3},mode);
      setPose(freeView.pose!);
    }
    refreshLabels(); camera.updateProjectionMatrix(); notifyNavigation(); resize();
  }

  function pose(): CameraPose {
    return { position: camera.position.toArray() as Point3, target: controls.target.toArray() as Point3 };
  }
  function setPose(next: CameraPose) {
    if (freeView.mode) {
      camera.position.fromArray(next.position); controls.target.fromArray(next.target); camera.lookAt(controls.target); return;
    }
    applyCameraPose(camera, controls, next);
  }
  function viewport() {
    const isMobile = mobileQuery.matches;
    const next = overviewPoseForViewport(overviewPose, isMobile, bounds.width, bounds.height);
    return { fov: isMobile ? 43 : 39, overviewPose: next };
  }
  function animateTo(next: CameraPose, duration = 1.8) {
    controls.update();
    if (reducedMotion) { transition = null; setPose(next); return; }
    transition = { from: pose(), to: next, elapsed: 0, duration };
  }
  function cancelTransition() { transition = null; overviewFraming = false; setOrbiting(false); callbacks.manualControl(); }
  controls.addEventListener('start', cancelTransition);
  renderer.domElement.addEventListener('pointerdown', event => {
    activePointers.add(event.pointerId);
    pointerStart = { x: event.clientX, y: event.clientY, id: event.pointerId };
    moved = activePointers.size > 1;
  }, { signal: abort.signal });
  renderer.domElement.addEventListener('pointermove', event => {
    if (Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 5) moved = true;
  }, { signal: abort.signal });
  renderer.domElement.addEventListener('pointerup', event => {
    activePointers.delete(event.pointerId);
    if (suspended || freeView.mode==='fly' || activeShot || life.demolitionState.armed || life.dormGatlingState.active || moved || pointerStart.id !== event.pointerId || event.button !== 0) return;
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) return;
    pointer.set((event.clientX - bounds.left) / bounds.width * 2 - 1, -(event.clientY - bounds.top) / bounds.height * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    if(freeView.mode==='walk'){
      if(life.picked(raycaster)) callbacks.interact?.();
      return;
    }
    // Intersect the full campus so terrain or a nearer building cannot be selected through.
    const intersections = raycaster.intersectObjects([campus.group, buildingLabels.group], true);
    for (const hit of intersections) {
      let object: THREE.Object3D | null = hit.object;
      while (object && !object.userData.buildingId) object = object.parent;
      if (object?.userData.buildingId) callbacks.select(object.userData.buildingId);
      else if (hit.point.y > -1 && hit.point.x > -490 && hit.point.x < 360 && hit.point.z > -490 && hit.point.z < 390) {
        // Focus the actual surface intersection, including elevated hill paths.
        const point = hit.point.toArray() as Point3;
        buildingLabels.setSelected(null);
        overviewFraming = false;
        marker.scale.setScalar(7);
        marker.position.copy(hit.point); marker.position.y += .35; marker.visible = true;
        callbacks.focusPoint(point);
        animateTo(focusPointPose(pose(), point), 1.7);
        setOrbiting(!reducedMotion);
      }
      break;
    }
  }, { signal: abort.signal });
  const clearPointer = (event: PointerEvent) => { activePointers.delete(event.pointerId); moved = true; };
  renderer.domElement.addEventListener('pointercancel', clearPointer, { signal: abort.signal });
  renderer.domElement.addEventListener('lostpointercapture', clearPointer, { signal: abort.signal });
  function resetPointers() { activePointers.clear(); pointerStart.id = -1; moved = true; }
  window.addEventListener('blur', resetPointers, {signal:abort.signal});
  document.addEventListener('visibilitychange', resetPointers, {signal:abort.signal});
  window.addEventListener(INPUT_RESET_EVENT, resetPointers, {signal:abort.signal});
  renderer.domElement.addEventListener('keydown', event => {
    if (freeView.mode) return;
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault(); cancelTransition();
    const offset = camera.position.clone().sub(controls.target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    if (event.key === 'ArrowLeft') spherical.theta -= 0.07;
    if (event.key === 'ArrowRight') spherical.theta += 0.07;
    if (event.key === 'ArrowUp') spherical.phi = Math.max(0.12, spherical.phi - 0.07);
    if (event.key === 'ArrowDown') spherical.phi = Math.min(Math.PI / 2.25, spherical.phi + 0.07);
    camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(spherical));
    controls.update();
  }, { signal: abort.signal });
  renderer.domElement.addEventListener('webglcontextlost', event => {
    event.preventDefault(); suspended = true;
    // 记住「这台机器丢过上下文」：下次打开自动少给一档渲染预算（14 天内有效），
    // 避免每次进来都在同一处再次显卡复位 → 白屏 → 退回航拍。
    markGpuUnstable();
    callbacks.contextLost();
  }, { signal: abort.signal });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    // 上下文回来以后直接把渲染预算压到最低（像素比 + 阴影贴图边长），
    // 恢复后如果还按原档位跑很快会再次丢失。
    stabilizeAfterContextLoss();
    suspended = false; shadowStale = true; lastFrame = performance.now();
    callbacks.contextRestored?.();
  }, { signal: abort.signal });

  function resize() {
    ({view:bounds,page:pageBounds}=sceneGeometry(host));
    const width = Math.max(1, bounds.width), height = Math.max(1, bounds.height);
    const nextPortrait = mobileQuery.matches && width < height;
    if (mobile !== mobileQuery.matches || portraitOverview !== nextPortrait) {
      const previousFov = camera.fov;
      mobile = mobileQuery.matches;
      portraitOverview = nextPortrait;
      // Recompute fog for the farther portrait overview without losing time/weather.
      litStep = Number.NaN; appliedStep = Number.NaN;
      setEnvironment(environment);
      camera.fov = freeView.mode === 'walk' ? (life.firstPerson?65:58) : freeView.mode === 'fly' ? 55 : mobile ? 43 : 39;
      applyPixelRatio();
      applyShadowQuality();
      if (overviewFraming) {
        transition = null;
        setPose(viewport().overviewPose);
      } else if (!freeView.mode) {
        // Resize around the current subject; never replace a chosen view with the overview.
        const next = reframePoseForFov(pose(), previousFov, camera.fov);
        if (transition) transition = {
          from: next, to: reframePoseForFov(transition.to, previousFov, camera.fov),
          elapsed: 0, duration: Math.max(0.1, transition.duration - transition.elapsed),
        };
        setPose(next);
      }
    }
    // One full-page canvas gives the sky a continuous background beneath the UI.
    // The campus itself keeps its dedicated viewport clear of the directory.
    renderer.setSize(Math.max(1,pageBounds.width), Math.max(1,pageBounds.height));
    // 画布 CSS 尺寸变了，像素预算（maxPixels）要跟着重新算一遍。
    applyPixelRatio();
    renderer.domElement.style.position = 'absolute';
    renderer.domElement.style.left = `${pageBounds.left-bounds.left}px`;
    renderer.domElement.style.top = `${pageBounds.top-bounds.top}px`;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (activeShot) setPose(frameViewpoint(activeShot, camera.aspect));
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  window.addEventListener('campus-layout',()=>{
    for (const id of activePointers) renderer.domElement.dispatchEvent(new PointerEvent('pointercancel',{pointerId:id}));
    resetPointers();freeView.clear();resize();
  },{signal:abort.signal});
  resize();
  /** 小游戏退出后把相机焦距恢复为当前视图原本的数值（各小游戏使用自己的锁定机位与 FOV）。 */
  function restoreViewFov() {
    camera.fov = freeView.mode === 'walk' ? (life.firstPerson ? 65 : 58) : freeView.mode === 'fly' ? 55 : mobile ? 43 : 39;
    camera.updateProjectionMatrix();
    lastFrame = performance.now();
  }
  let gatlingRestoreView=false;
  /** 宿舍加特林玩法固定把玩家放到宿舍④西侧草坪的射位上，切到第一人称，面朝外卖架旁的偷餐角色。 */
  function startDormGatling(){
    if(freeView.mode==='walk'){
      life.teleport();
      focusedCat=undefined;
      life.start();
      if(!life.firstPerson){
        life.changeView();
        gatlingRestoreView=true;
        camera.fov=65;
        camera.updateProjectionMatrix();
        notifyNavigation();
      }
      freeView.enter(dormGatlingPose,'walk');
      setPose(life.step(freeView.pose,camera,0,elapsed,nightLight,freeView.ride,focusedCat,freeView.vehicleKind)!);
    }
    return life.startDormGatling();
  }
  function cancelDormGatling(){
    const cancelled=life.cancelDormGatling();
    if(gatlingRestoreView){
      gatlingRestoreView=false;
      if(freeView.mode==='walk'&&life.firstPerson){
        life.changeView();camera.fov=58;camera.updateProjectionMatrix();notifyNavigation();
      }
    }
    return cancelled;
  }
  /** 「偷外卖者可以飞行」：把玩家放到宿舍④西侧草坪，进入可切换判定的飞行演示。 */
  function startThiefFlight(){
    if(freeView.mode==='walk'){
      life.teleport();
      focusedCat=undefined;
      life.start();
      freeView.enter(flightEntryPose(),'walk');
      life.startThiefFlight('afei');
      setPose(life.step(freeView.pose,camera,0,elapsed,nightLight,freeView.ride,focusedCat,freeView.vehicleKind)!);
    }
    return life.thiefFlight.selected;
  }
  function cancelThiefFlight(){
    freeView.setLift(0);
    return life.cancelThiefFlight();
  }
  function selectThiefFlightCharacter(id:string){
    const ch=life.selectThiefFlightCharacter(id);
    if(ch)freeView.moveTo(ch.x,ch.z,0);
    return ch;
  }
  function resetThiefFlight(){
    life.resetThiefFlight();
    const ch=life.thiefFlight.selected;
    if(ch)freeView.moveTo(ch.x,ch.z,0);
    return ch;
  }
  const overview = () => {
    setFreeMode(null,false); setOrbiting(false);
    buildingLabels.setSelected(null); marker.visible = false;
    overviewFraming = true;
    animateTo(viewport().overviewPose, 2.1);
  };
  setPose(viewport().overviewPose);
  /** 预热一组材质，消除「首次可见」时的同步着色器编译尖峰。
   *  compile() 对传入对象用 traverse 遍历整棵子树（不看 visible），但目标场景的灯光来自
   *  traverseVisible，因此临时把该组设为可见再调用，保证编译出的 program 与真正进入该
   *  场景时的灯光状态一致；compile() 的收集是同步的，调用结束即可立刻恢复显隐。 */
  function precompileGroup(object: THREE.Object3D) {
    const previous = object.visible;
    object.visible = true;
    try { return renderer.compileAsync(object, camera, scene); }
    finally { object.visible = previous; }
  }
  const weaponModel = life.group.getObjectByName('campus-demolition-weapon');
  const nightGlow = campus.group.getObjectByName('streetlight-ground-glow');
  // 低档（核显 / 软件渲染 / 丢过上下文的机器）不把三座隐藏室内放进启动预热：它们是 4 组材质里
  // 最重的几组（教室 / 场馆 / 图书馆室内，平时在航拍与室外玩法中根本看不到），核显上这一步
  // 会让「预热光影」卡在 97% 十几秒、甚至触发驱动复位。改为等三维就绪后空闲时逐组后台预热。
  const deferredInteriors = quality.tier === 'low' ? [libraryInterior.group, gymInterior.group, teachingInterior.group] : [];
  // 原来只预热了天气 / 天空 / 霓虹 / 武器视模；隐藏的室内场景与玩法特效组在首次
  // 进入（cullDistantDetails 把 visible 切为 true）时才编译，造成进入场景的停顿。
  const precompileTargets: THREE.Object3D[] = [
    weatherEffects.group, skyEffects.group,
    ...(nightGlow ? [nightGlow] : []),
    ...(weaponModel ? [weaponModel] : []),
    campus.group, life.group,
    ...(deferredInteriors.length ? [] : [libraryInterior.group, gymInterior.group, teachingInterior.group]),
    ...sloganSigns.map(sign => sign.group),
  ];
  await reportLoading(97.1, '正在预热光影');
  let compiledGroups = 0;
  let materialError: unknown;
  // 逐组串行预热（每次只编译 1 组）：早先把 11 组材质的 compileAsync 一次性全部丢给显卡，GPU 进程
  // 连续满负荷 6 秒以上，核显 / 混合显卡的驱动很容易触发 TDR 复位——表现就是加载到「预热光影」
  // 时页面卡死、随后 WebGL 上下文丢失变白屏；就算分批，单批太大也会让幕布长时间不动。
  // 现在每编译完一组就让出一帧、上报进度（97→99 平滑推进），进度条与标语在每组之间都能刷新。
  const prepareMaterials = (async () => {
    for (let start = 0; start < precompileTargets.length; start += 1) {
      const chunk = precompileTargets.slice(start, start + 1);
      await Promise.all(chunk.map(group => precompileGroup(group).catch(error => { materialError ??= error; })));
      compiledGroups += chunk.length;
      callbacks.loading?.(97 + (compiledGroups / precompileTargets.length) * 2, '正在预热光影');
      await nextPaint();
    }
    if (materialError) throw materialError;
  })().catch(error => {
    console.warn('Interactive scene effects could not be precompiled:', error);
  });
  // 低档跳过的隐藏室内：三维就绪后每隔约 1.2 秒在空闲时补编译 1 组（不占启动进度），
  // 玩家真走进去时着色器已经就绪；窗口销毁 / 切换时停止。
  if (deferredInteriors.length) {
    void prepareMaterials.then(async () => {
      for (const group of deferredInteriors) {
        await new Promise<void>(resolve => {
          const timer = setTimeout(resolve, 1200);
          abort.signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
        });
        if (disposed || suspended) return;
        await precompileGroup(group).catch(() => undefined);
        await nextPaint();
      }
    });
  }
  // Distance culling for enclosed interiors and small set-dressing groups: an
  // overview camera cannot see inside opaque shells, yet every mesh inside them
  // would still cost a draw call. Each entry is shown again as the view nears it.
  function cullEntry(object: THREE.Object3D, margin: number) {
    object.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(object);
    const sphere = new THREE.Sphere();
    if (box.isEmpty()) { object.getWorldPosition(sphere.center); sphere.radius = 0; }
    else box.getBoundingSphere(sphere);
    return { object, center: sphere.center, limit: sphere.radius + margin };
  }
  const detailCull: ReturnType<typeof cullEntry>[] = [
    ...([libraryInterior.group, gymInterior.group, teachingInterior.group].map(group => cullEntry(group, 115))),
    cullEntry(life.lifeStreet.group, 45),
    ...[...(life.group.getObjectByName('gate-security')?.children ?? [])].map(child => cullEntry(child, 190)),
    // The shuttle buses stay visible at every overview distance: they are the
    // scene's moving focal point and must never pop out when the camera pulls back.
    ...sloganSigns.map(sign => cullEntry(sign.group, 240)),
  ];
  function cullDistantDetails(view: THREE.Vector3) {
    for (const entry of detailCull) {
      const distance = view.distanceTo(entry.center);
      // 回差带：已显示的要退到 1.12 倍以外才隐藏，已隐藏的要走近到 0.92 倍以内才恢复，
      // 避免相机在阈值附近来回移动时整块室内 / 街景反复显隐（看上去就是建筑一闪一闪）。
      const visible = entry.object.visible ? distance <= entry.limit * 1.12 : distance <= entry.limit * 0.92;
      if (entry.object.visible !== visible) entry.object.visible = visible;
    }
  }
  /**
   * 桌面 / 手机通用的远景 draw call 治理：投影不足 0.75 CSS 像素的静态小装饰，
   * 肉眼不可见却仍各占一次 draw call（实测 1080p 全景约 7600 次，其中数千来自小装饰）。
   * 环绕/总览/飞行视角全量启用；漫游时只剔除 200 世界单位以外的远处小装饰，
   * 近景与玩法对象的显隐完全不受干预。
   */
  const tinyOverviewCandidates: { mesh: THREE.Mesh; radius: number; center: THREE.Vector3; dynamic?: boolean }[] = [];
  const tinyHidden = new Set<THREE.Mesh>();
  let tinyCullReady = false;
  let tinyCullStamp = 0;
  void prepareMaterials.then(() => { tinyCullReady = true; });
  /**
   * 校车车轮的核心可辨认部件（轮胎、胎壁、轮辋、轮毂、中心标）。
   * 校车以整车为单位是远景的视觉锚点：这些零件几何半径只有 0.1–0.7，
   * 按亚像素阈值剔除会让整车仍在行驶、四个车轮却整组消失；因此始终绘制，
   * 仅把更细的轮辐 / 轮毂螺母留给亚像素剔除（近景 200 单位内照常恢复）。
   */
  const SHUTTLE_WHEEL_CORE = /^shuttle-wheel-(?:tyre|sidewall|dish|hub|hub-badge|rim-lip)$/i;
  /**
   * 台地 / 平台 / 门房 / 安检通道等结构性分组整组不参与亚像素剔除。
   * 大台面因包围球半径 > 8 本就不在候选里，若把下面 0.3–1m 的地基、支撑、
   * 护栏立柱按远景亚像素规则隐藏，就会出现「台面还在、底座没了」的悬空错觉；
   * 这类结构件只有几十个，保留绘制对 draw call 影响可忽略。
   */
  const STRUCTURAL_GROUP = /platform|terrace|deck|guardhouse|checkpoint|flag-raising|bridge|grandstand|stand-|stadium-details|gate-security/i;
  /**
   * 会随玩家 / NPC 移动的动态角色与座驾：候选列表只在启动时扫一次、记下当时的
   * 世界中心；角色走远后（相机离开记录点 200 单位保护圈）这些网格会被亚像素规则
   * 误判成「远处小装饰」整块隐藏——校服学生第三人称只剩两条裤腿、吉祥物身体凭空消失
   * 都是这个原因。动态对象不进候选，本来也只需为静态远景装饰服务。
   */
  const DYNAMIC_ACTOR = /^(student-player|flight-student-|lunch-delivery-npc|lunch-thief|campus-friends|electric-scooter|bicycle|campus-car|campus-cats|campus-crowd|campus-snowball-fight|stadium-100m-sprint|dorm-gatling-fight)/i;
  function collectTinyCandidates() {
    const consider = (root: THREE.Object3D) => {
      const visit = (object: THREE.Object3D, inShuttle: boolean, inStructure: boolean) => {
        if (DYNAMIC_ACTOR.test(object.name)) return;
        // 摆渡车整车（含车厢座椅、司机、乘客）是移动中的玩法对象：座椅和司机绝不能按「启动时坐标」
        // 当亚像素小装饰整组隐藏（否则车一开走坐标过期，车厢里空无一人）。整棵 campus-shuttle 子树
        // 不进静态候选；只有四个车轮里随车滚动的轮辐 / 螺母作为「动态候选」逐次现算坐标剔除。
        const shuttle = inShuttle || /campus-shuttle/i.test(object.name);
        const structure = inStructure || STRUCTURAL_GROUP.test(object.name);
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh && mesh.geometry) {
          // 车轮细件（轮辐 / 螺母 / 胎壁 / 轮辋 / 轮毂 / 中心标）的投影在肉眼几乎不可见，
          // 只有轮胎保留投影，避免每个阴影 pass 白画上百个细零件。
          const wheelPart = /^shuttle-wheel-/i.test(mesh.name);
          if (wheelPart && !/tyre$/i.test(mesh.name)) mesh.castShadow = false;
          if (/^shuttle-wheel-(?:spoke|nut)$/i.test(mesh.name)) {
            // 轮辐 / 螺母：随车移动的亚像素候选，位置每次剔除时重新取世界坐标。
            const geometry = mesh.geometry as THREE.BufferGeometry;
            if (!geometry.boundingSphere) geometry.computeBoundingSphere();
            const base = geometry.boundingSphere?.radius ?? 0;
            const scale = Math.max(mesh.scale.x, mesh.scale.y, mesh.scale.z);
            if (base > 0) tinyOverviewCandidates.push({ mesh, radius: base * scale, center: new THREE.Vector3(), dynamic: true });
          } else if (!shuttle && !structure && !SHUTTLE_WHEEL_CORE.test(mesh.name) && !(mesh as THREE.InstancedMesh).isInstancedMesh) {
            // 实例化网格（建筑主体、树木等）的实际尺寸和位置在实例矩阵里，
            // 单位盒几何体的包围球不能代表整体，误判为亚像素小装饰会让整栋楼在远景消失。
            // 校车车轮核心部件同样不参与逐零件剔除，见 SHUTTLE_WHEEL_CORE。
            const geometry = mesh.geometry as THREE.BufferGeometry;
            if (!geometry.boundingSphere) geometry.computeBoundingSphere();
            const base = geometry.boundingSphere?.radius ?? 0;
            const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
            const transparent = Array.isArray(material) ? material.some(item => item.transparent) : material?.transparent;
            // 发光、标签、粒子与玩法对象由各自模块控制显隐，保持原样。
            const reserved = /glow|light|label|text|sprite|halo|effect|particle|snow|rain|marker|weapon|crowd|player/i.test(mesh.name);
            if (base > 0 && base <= 8 && !transparent && !reserved) {
              // 这些亚像素小装饰的阴影同样不可见，却会在每个阴影 pass 里各占一次绘制；
              // 关掉其投影（不影响主体建筑 / 车辆主体与车轮的阴影）。
              if (!/shuttle|wheel|vehicle/i.test(mesh.name)) mesh.castShadow = false;
              const scale = Math.max(mesh.scale.x, mesh.scale.y, mesh.scale.z);
              const center = new THREE.Vector3();
              mesh.getWorldPosition(center);
              tinyOverviewCandidates.push({ mesh, radius: base * scale, center });
            }
          }
        }
        for (const child of object.children) visit(child, shuttle, structure);
      };
      visit(root, false, false);
    };
    consider(campus.group);
    consider(life.group);
  }
  collectTinyCandidates();
  function restoreTinyDetails() {
    for (const mesh of tinyHidden) if (mesh.visible === false) mesh.visible = true;
    tinyHidden.clear();
  }
  function cullTinyOverviewDetails() {
    if (!tinyCullReady) {
      if (tinyHidden.size) restoreTinyDetails();
      return;
    }
    if ((++tinyCullStamp & 7) !== 0) return;   // 每 8 帧重算一次，避免遍历开销
    const walking = freeView.mode === 'walk';
    // 1.2–1.5 CSS px 在高 DPI 下仍不足 2 个物理像素，肉眼不可见；
    // 漫游另有 200 单位近景保护，近处物件显隐完全不受影响。
    const limit = walking ? 2.2 : 1.2;
    // 回差带：已经隐藏的条目要投影明显大于阈值（×1.3）才恢复，临界距离附近不会「隐→显→隐」抖动。
    const showLimit = limit * 1.3;
    const focal = Math.max(1, pageBounds.height) / (2 * Math.tan(camera.fov * Math.PI / 360));
    const view = camera.position;
    for (const entry of tinyOverviewCandidates) {
      if (entry.dynamic) entry.mesh.getWorldPosition(entry.center);
      const distance = view.distanceTo(entry.center);
      // 漫游近景一律恢复：绝不干预玩法对象附近的小物件显隐。
      if (walking && distance <= 200) {
        if (tinyHidden.has(entry.mesh)) {
          if (!entry.mesh.visible) entry.mesh.visible = true;
          tinyHidden.delete(entry.mesh);
        }
        continue;
      }
      const projected = distance > 1 ? entry.radius * focal / distance : Infinity;
      if (tinyHidden.has(entry.mesh)) {
        if (projected > showLimit) {
          if (!entry.mesh.visible) entry.mesh.visible = true;
          tinyHidden.delete(entry.mesh);
        }
      } else if (projected < limit) {
        if (entry.mesh.visible) { entry.mesh.visible = false; tinyHidden.add(entry.mesh); }
      }
    }
  }
  document.addEventListener('visibilitychange', () => { lastFrame = performance.now(); }, { signal: abort.signal });
  /** Fit the shadow frustum around what the viewer is looking at and snap its
   *  centre to the shadow texel grid, so close-ups have crisp edges instead of
   *  visible pixels and panning never makes shadows crawl. */
  const shadowRight = new THREE.Vector3();
  const shadowUp = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const shadowFocus = new THREE.Vector3();
  let shadowHalf = 600;
  function updateShadowCamera() {
    const distance = camera.position.distanceTo(controls.target);
    const half = THREE.MathUtils.clamp(distance * 0.55, 235, 690);
    const texel = (half * 2) / sunlight.shadow.mapSize.x;
    shadowRight.crossVectors(sunDir, worldUp).normalize();
    shadowUp.crossVectors(shadowRight, sunDir).normalize();
    shadowFocus.copy(controls.target);
    const u = shadowFocus.dot(shadowRight), v = shadowFocus.dot(shadowUp);
    shadowFocus.addScaledVector(shadowRight, Math.round(u / texel) * texel - u);
    shadowFocus.addScaledVector(shadowUp, Math.round(v / texel) * texel - v);
    sunlight.target.position.copy(shadowFocus);
    sunlight.position.copy(shadowFocus).addScaledVector(sunDir, 1200);
    if (Math.abs(half - shadowHalf) > 0.5) {
      shadowHalf = half;
      const sc = sunlight.shadow.camera;
      sc.left = sc.bottom = -half;
      sc.right = sc.top = half;
      sc.updateProjectionMatrix();
      sunlight.shadow.normalBias = THREE.MathUtils.clamp(half * 0.00025, .06, .16);
      shadowStale = true;
    }
  }
  function frame(now: number) {
    if (disposed) return;
    animation = requestAnimationFrame(frame);
    // A frame scheduled during startup can predate the initial performance.now().
    const rawIntervalMs = now - lastFrame;
    const delta = THREE.MathUtils.clamp(rawIntervalMs / 1000, 0, .1);
    lastFrame = now;
    if (document.hidden || suspended) return;
    if (!adaptiveWarmUntil) adaptiveWarmUntil = now + 3000;
    // 帧耗时指数平滑 + 长帧即刻降档：浏览器判「页面无响应」前先自己把画质降下来。
    // 进入场景后的头 3 秒（着色器首帧编译 / 贴图上传）与视角过渡（transition / hourTween）里的长帧
    // 不代表稳态性能；之前这些帧会把自适应参数一路打到最低，导致整屏发糊且再也回不来。
    const warm = now < adaptiveWarmUntil || !!transition || !!hourTween;
    if (Number.isFinite(rawIntervalMs) && rawIntervalMs > 0) {
      const interval = Math.min(250, rawIntervalMs);
      if (!warm && interval < 120) frameAvgMs = frameAvgMs * 0.9 + interval * 0.1;
      // 单帧超过 spikeMs 记一次「卡顿」；连着三次、或一帧超过 3 倍阈值（肉眼可见的定格），立刻降档不等 1.5 秒采样。
      if (!warm && rawIntervalMs >= quality.spikeMs) slowStrikes++;
      if (!warm && (rawIntervalMs >= quality.spikeMs * 3 || slowStrikes >= 3)) downgradeQuality();
      if (now - qualityCheckedAt > 1500) {
        qualityCheckedAt = now;
        if (warm) { fastChecks = 0; }
        else if (frameAvgMs > quality.slowFrameMs) {
          downgradeQuality();
        } else if (frameAvgMs < quality.fastFrameMs) {
          fastChecks++;
          if (fastChecks >= 3) {
            fastChecks = 0;
            // 回升：先把之前砍掉的阴影贴图边长还给阴影，再把像素比慢慢抬回 1（每次 +0.06）。
            if (qualityScale < 1) {
              qualityScale = Math.min(1, Math.round((qualityScale + .06) * 100) / 100);
              applyPixelRatio();
            } else if (shadowScale < 1) {
              shadowScale = 1;
              applyShadowQuality();
            } else if (shadowHiResAllowed && !shadowHiRes) {
              shadowHiRes = true;
              applyShadowQuality();
            }
          }
        } else fastChecks = 0;
      }
    }
    elapsed += delta;
    if (hourTween) {
      hourTween.elapsed += delta;
      const t = THREE.MathUtils.clamp(hourTween.elapsed / hourTween.duration, 0, 1);
      applyLighting(THREE.MathUtils.lerp(hourTween.from, hourTween.to, t * t * (3 - 2 * t)));
      if (t >= 1) hourTween = null;
    }
    callbacks.frame(delta);
    const modal = !!document.querySelector('dialog[open]');
    const matchActive = !!badmintonMatch?.active || !!kartMatch?.active;
    if (freeView.mode) {
      if (!matchActive && life.shuttleAboard && life.firstPerson) {
        // A passenger can look around and move a short distance inside the
        // cabin. walk-scene anchors this local input to the moving shuttle.
        freeView.update(delta);
      } else if (!matchActive && !life.shuttleAboard && !life.shuttleAnimating) {
        if(life.thiefFlight.active && freeView.mode==='walk' && !freeView.ride) {
          const before=freeView.pose!;
          freeView.update(delta);
          const after=freeView.pose!;
          life.advanceThiefFlight(delta,after.position[0]-before.position[0],after.position[2]-before.position[2],
            (x,z,lift)=>freeView.moveTo(x,z,lift));
        } else freeView.update(delta);
      }
      if(freeView.mode==='fly')setPose(freeView.pose!);
    } else if (modal) {
      // Reading a photo or instructions pauses automatic movement.
    } else if (transition) {
      transition.elapsed += delta;
      setPose(interpolateOrbitPose(transition.from, transition.to, transition.elapsed / transition.duration));
      if (transition.elapsed >= transition.duration) transition = null;
    } else if (orbiting) setPose(advanceOrbitPose(pose(),delta));
    else controls.update();
    // Update ambient walkers and traffic before the walk scene so buses and cars
    // can react to this frame's pedestrian positions instead of a one-frame-old crowd.
    crowd.update(elapsed, modal ? 0 : delta, environment.hour, freeView.mode === 'walk' && freeView.pose
      ? { x: freeView.pose.position[0], z: freeView.pose.position[2] } : null);
    traffic.update(modal ? 0 : delta, elapsed, nightLight);
    // 室内外切换：走进图书馆门厅后收起椭圆学术交流中心，回到室外再恢复。
    if (exchangeHall) {
      const walker = freeView.mode === 'walk' ? freeView.pose : null;
      const hide = !!walker && insideLibraryView(walker.position[0], walker.position[2]);
      if (exchangeHall.visible === hide) exchangeHall.visible = !hide;
    }
    // 自动感应门：漫游玩家走近图书馆 / 体育馆 / 快递站正门与 P3 教室门时门扇滑开，
    // 离开或回到沙盘视角后自动关上（四处门共用同款配置与开合速度）。
    {
      const walker = freeView.mode === 'walk' ? freeView.pose : null;
      const px = walker ? walker.position[0] : null, pz = walker ? walker.position[2] : null;
      libraryInterior.updateEntrance(delta, px, pz);
      gymInterior.updateEntrance(delta, px, pz);
      teachingInterior.updateEntrance(delta, px, pz);
    }
    const follow=life.step(freeView.mode==='walk'?freeView.pose:null,camera,modal?0:delta,elapsed,nightLight,freeView.ride,focusedCat,freeView.vehicleKind);
    if(follow)setPose(follow);
    // 调试位姿数据降频写入：原先每帧 4 次数组分配 + 2 次 DOM dataset 写入，
    // 现在每 6 帧且数值变化时才写，相机 / 场景行为完全不变。
    if (frameStamp % 6 === 0) {
      const positionText = `${camera.position.x.toFixed(2)},${camera.position.y.toFixed(2)},${camera.position.z.toFixed(2)}`;
      const targetText = `${controls.target.x.toFixed(2)},${controls.target.y.toFixed(2)},${controls.target.z.toFixed(2)}`;
      if (renderer.domElement.dataset.cameraPosition !== positionText) renderer.domElement.dataset.cameraPosition = positionText;
      if (renderer.domElement.dataset.cameraTarget !== targetText) renderer.domElement.dataset.cameraTarget = targetText;
    }
    campus.update(elapsed);
    // Aerial perspective separates the nearer facade from distant buildings.
    // At overview height retain the distant limits so the whole model stays legible.
    const overhead = THREE.MathUtils.smoothstep(camera.position.y, 175, 570);
    const fog = scene.fog as THREE.Fog;
    fog.near = THREE.MathUtils.lerp(118, wideFog.near, overhead);
    const visibility = environment.weather === 'snow' ? 1080 : environment.weather === 'rain' ? 1420 : 2410;
    fog.far = THREE.MathUtils.lerp(visibility, wideFog.far, overhead);
    weatherEffects.update(elapsed, renderer.getPixelRatio() * THREE.MathUtils.clamp(bounds.height / 840, .68, 1.6));
    for (const christmasTree of christmasTrees) {
      christmasTree.update(elapsed, delta, nightLight, camera.position);
    }
    skyEffects.update(elapsed, pageBounds.width, pageBounds.height, camera, bounds);
    buildingLabels.update(camera, bounds.height);
    landmarkLabels.update(camera, bounds.height);
    if (badmintonMatch?.active) {
      // 羽毛球对战进行中：由对战模块更新球员/球并锁定机位到已建球场。
      badmintonMatch.update(delta);
      badmintonMatch.applyCamera(camera);
    } else if (kartMatch?.active) {
      // 卡丁车环场计时赛进行中：由卡丁车模块更新车辆/相机（跑道 = 已建田径场）。
      kartMatch.update(delta);
      kartMatch.applyCamera(camera);
    }
    // Enclosed interiors and far set dressing are skipped once the camera is far
    // away; the overview frame then draws only what can actually be seen.
    cullDistantDetails(camera.position);
    cullTinyOverviewDetails();
    updateShadowCamera();
    // 动态角色 / 车辆 / 摆渡车的影子每 shadowIntervalFrames 帧跟一次；太阳或环境变化
    // （shadowStale，见 applyLighting / setEnvironment）的重绘按时间节流到最多约 8 次/秒，
    // 拖时间条、整点跳时期间不会每帧重画整张阴影贴图；同一时刻灯光与阴影总是一起更新。
    frameStamp++;
    // 航拍全景视图阴影间隔再放宽一倍：全景里头阴影只有几个像素，没必要 4 帧就重画一次整张阴影贴图。
    const shadowEvery = Math.max(1, Math.round(quality.shadowIntervalFrames * (overhead > .5 ? 2 : 1)));
    const shadowTick = frameStamp % shadowEvery === 0;
    if ((shadowStale && now - lastShadowRefreshAt >= shadowRefreshMinMs) || shadowTick) {
      lastShadowRefreshAt = now;
      shadowStale = false;
      // 灯光与阴影同刻提交：太阳方向 / 环境色与阴影贴图永远在同一次渲染里一起更新。
      commitLighting();
      renderer.shadowMap.needsUpdate = true;
      lastShadowHour = displayHour;
    }
    renderer.setScissorTest(false);
    renderer.setViewport(0,0,pageBounds.width,pageBounds.height);
    renderer.clear();
    renderer.render(skyEffects.group, camera);
    const viewX=bounds.left-pageBounds.left, viewY=pageBounds.bottom-bounds.bottom;
    renderer.setViewport(viewX,viewY,bounds.width,bounds.height);
    renderer.setScissor(viewX,viewY,bounds.width,bounds.height);
    renderer.setScissorTest(true);
    renderer.render(scene, camera);
    renderer.setScissorTest(false);
    if(pendingPhoto){
      const photo=document.createElement('canvas'), original=renderer.domElement;
      photo.width=original.width;photo.height=original.height;
      const ctx=photo.getContext('2d')!;
      const palette=environmentPalette(environment);
      const background=ctx.createLinearGradient(0,0,0,photo.height);
      background.addColorStop(0,palette.skyTop);background.addColorStop(1,palette.skyBottom);
      ctx.fillStyle=background;ctx.fillRect(0,0,photo.width,photo.height);ctx.drawImage(original,0,0);
      const show=pendingPhoto; pendingPhoto=null;show(photo.toDataURL('image/jpeg',.95));
    }
  }
  animation = requestAnimationFrame(frame);
  // 调试句柄：控制台 / 自动化截图读取相机、玩家位姿（freeView.pose）与室内外场景统计。
  (window as unknown as Record<string, unknown>).__walkDebug = {
    camera, scene, freeView, libraryInterior, gymInterior, crowd, renderer, controls, THREE,
    get qualityScale() { return qualityScale; },
    get frameAvgMs() { return frameAvgMs; },
    get tinyHidden() { return tinyHidden.size; },
    get tinyCandidates() { return tinyOverviewCandidates.length; },
    /** 当前画质档位与实时渲染参数（排查卡顿：__walkDebug.quality 一眼看出实际像素比 / 阴影边长）。 */
    get quality() {
      return {
        tier: quality.tier, gpu: gpuKind, gpuName: rendererName,
        pixelRatio: renderer.getPixelRatio(), qualityScale, frameAvgMs: +frameAvgMs.toFixed(1),
        shadowMapSize: sunlight.shadow.mapSize.x, shadowScale, shadowHiRes, shadowHiResAllowed,
        canvas: [renderer.domElement.width, renderer.domElement.height],
      };
    },
    /** 运行期手动改档：__walkDebug.setQuality('low' | 'medium' | 'high')，同时写入 localStorage 方便刷新后保留。 */
    setQuality(tier: 'low' | 'medium' | 'high') {
      try { localStorage.setItem('campus-quality', tier); } catch { /* 隐私模式忽略 */ }
      return `已保存为 ${tier}，刷新页面后生效`;
    },
  };

  return {
    ready:prepareMaterials,
    /** 当前画质档位与实时渲染参数（排查卡顿：tier / pixelRatio / shadowMapSize）。 */
    get quality(){return {tier:quality.tier,pixelRatio:renderer.getPixelRatio(),qualityScale,shadowMapSize:sunlight.shadow.mapSize.x};},
    pose, setPose, overview, setEnvironment, setSunHour, setFreeMode,
    /** 季节切换时轻微改变天空 / 地面 / 雾与日照强度，不改动昼夜曲线。 */
    setSeasonTone(tone?:SeasonTone){ seasonTone=tone; litStep=Number.NaN; appliedStep=Number.NaN; setEnvironment(environment); },
    walkTo,
    setPlayerCharacter(character:PlayerCharacterId){return life.setPlayerCharacter(character);},
    enterGym, leaveGym,
    get walkingRoutes() { return campus.walkingRoutes; },
    /** 校园人流与作息调度的只读句柄，供调试与自动化检查当前人数、命中与倒地状态。 */
    get crowd() { return crowd; },
    /** 潮卫校园生活街（第一 / 第二食堂一层室内）的交互句柄，供漫游浮层读写点单 / 开唱状态。 */
    get lifeStreet() { return life.lifeStreet; },
    get riding(){return !!freeView.ride;},
    /** 漫游玩家的世界坐标（供时序引擎判定限时委托区域），非漫游状态为 null。 */
    get walkerPosition(){
      const walker=freeView.mode==='walk'?freeView.pose:null;
      return walker?{x:walker.position[0],z:walker.position[2]}:null;
    },
    /** Selected vehicle on foot, or the one currently being ridden. */
    get vehicleKind(){return freeView.vehicleKind;},
    get ridingKind(){return freeView.ride?.kind??null;},
    toggleRide(kind?:VehicleKind){
      if(freeView.mode!=='walk')return;
      freeView.toggleRide(kind);
      setPose(life.step(freeView.pose,camera,0,elapsed,nightLight,freeView.ride,focusedCat,freeView.vehicleKind)!);
    },
    /** Select a vehicle on foot or swap smoothly under the rider. */
    selectVehicle(kind:VehicleKind){
      if(freeView.mode!=='walk')return;
      if(freeView.ride)freeView.switchRide(kind);
      else freeView.selectVehicle(kind);
      setPose(life.step(freeView.pose,camera,0,elapsed,nightLight,freeView.ride,focusedCat,freeView.vehicleKind)!);
    },
    takePhoto(show:(data:string)=>void){pendingPhoto=show;},
    /** 摆渡车：手动呼叫、上车、按下车铃、读取当前班次状态。 */
    callShuttle(){if(freeView.mode!=='walk'||freeView.ride||life.shuttleAboard)return false;return life.callShuttle();},
    boardShuttle(){if(freeView.mode!=='walk'||freeView.ride)return false;freeView.clear();return life.boardShuttle();},
    requestShuttleStop(){return life.requestShuttleStop();},
    get shuttleStatus(){return life.shuttleStatus;},
    get shuttleAboard(){return life.shuttleAboard;},
    changeView(){
      if(freeView.mode!=='walk')return;
      life.changeView();freeView.centreRide();camera.fov=life.firstPerson?65:58;
      camera.updateProjectionMatrix();notifyNavigation();
    },
    jump:life.jump, greet:life.greet, greetSecurity:life.greetSecurity, petCat:life.petCat, feedCat:life.feedCat, useCatTreat:life.useCatTreat, cancelCatTreat:life.cancelCatTreat, kick:life.kick, punchFriend:life.punchFriend, friends:life.friends,
    shootBasketball:life.shootBasketball, resetBasketball:life.resetBasketball,
    celebrateChristmas:life.celebrateChristmas,
    startSnowballFight:life.startSnowballFight, cancelSnowballFight:life.cancelSnowballFight,
    startDemolition:life.startDemolition, cancelDemolition:life.cancelDemolition, fireDemolition:life.fireDemolition, setDemolitionWeapon:life.setDemolitionWeapon,
    get demolitionState(){return life.demolitionState;},
    armFreeWeapon:life.armFreeWeapon, holsterFreeWeapon:life.holsterFreeWeapon,
    setFreeWeapon:life.setFreeWeapon, fireFreeWeapon:life.fireFreeWeapon,
    get freeWeaponState(){return life.freeWeaponState;},
    startDormGatling, restartDormGatling:life.startDormGatling, cancelDormGatling, fireDormGatling:life.fireDormGatling,
    get dormGatlingState(){return life.dormGatlingState;},
    startThiefFlight, cancelThiefFlight,
    toggleThiefFlight:life.toggleThiefFlight, setThiefFlightStatus:life.setThiefFlightStatus,
    selectThiefFlightCharacter, resetThiefFlight,
    get thiefFlightState(){return life.thiefFlight.selected;},
    previewSprintRace:life.previewSprintRace, startSprintRace:life.startSprintRace, cancelSprintRace:life.cancelSprintRace, setSprintBoost:life.setSprintBoost,
    selectSprintRunner:life.selectSprintRunner, cycleSprintView:life.cycleSprintView,
    get sprintView(){return life.sprintView;},
    throwSnowball:life.throwSnowball, reloadSnowballs:life.reloadSnowballs,
    startLunchTheft:life.startLunchTheft, cancelLunchTheft:life.cancelLunchTheft, captureLunchThief:life.captureLunchThief,
    startMergedLunchTheft:life.startMergedLunchTheft, hitLunchThiefByWeapon:life.hitLunchThiefByWeapon,
    get lunchFlightArenaActive(){return life.flightArenaActive;},
    focusControls(){renderer.domElement.focus({preventScroll:true});},
    showShot(shot: Viewpoint | null) {
      if (freeView.mode) setFreeMode(null, false);
      transition = null;
      overviewFraming = false;
      marker.visible = false;
      activeShot = shot;
      setOrbiting(false);
      resize();
    },
    toggleOrbit() {
      setFreeMode(null); callbacks.manualControl();
      if (orbiting) transition = null;
      setOrbiting(!orbiting);
    },
    pauseNavigation() { freeView.clear(); },
    startBadmintonMatch(onExit?: () => void) {
      if (!badmintonMatch) badmintonMatch = createBadmintonMatch({ scene, camera, canvas: renderer.domElement, onExit });
      badmintonMatch.start();
    },
    stopBadmintonMatch() {
      if (!badmintonMatch?.active) return;
      badmintonMatch.stop();
      restoreViewFov();
    },
    get badmintonMatchActive() { return !!badmintonMatch?.active; },
    startKartMatch(onExit?: () => void) {
      if (!kartMatch) kartMatch = createKartMatch({ scene, camera, canvas: renderer.domElement, onExit });
      kartMatch.start();
    },
    stopKartMatch() {
      if (!kartMatch?.active) return;
      kartMatch.stop();
      restoreViewFov();
    },
    get kartMatchActive() { return !!kartMatch?.active; },
    captureView() { return { pose: pose(), fov: camera.fov, overview: overviewFraming }; },
    viewport,
    focusBuilding(building: CampusBuilding, slow = false) {
      setFreeMode(null,false);
      buildingLabels.setSelected(building.id);
      overviewFraming = false;
      const [x, y, z] = building.position;
      const size = Math.max(building.width, building.depth) * (building.id === 'library' ? 1.12 : 1);
      const focusX = x + (building.id === 'library' ? 45 : 0);
      const height = Math.max(8, building.floors * 3.6);
      marker.scale.setScalar(size * 0.68);
      marker.position.set(x, y + 0.65, z);
      marker.visible = true;
      // Face the library from its canal axis so the near training wing cannot hide the flag forecourt.
      const position: Point3 = building.id === 'library'
        ? [focusX + size * 2.2, y + size * 1.7 + height, z + size * .1]
        : [focusX + size * 1.5, y + size * 1.6 + height, z + size * 1.8];
      animateTo({ position, target: [focusX, y + height * 0.35, z] }, slow ? 3 : 1.65);
      setOrbiting(!reducedMotion && !slow);
    },
    clearSelection() { buildingLabels.setSelected(null); marker.visible = false; },
    setLabels(enabled: boolean) { showLabels=enabled; refreshLabels(); },
    setCategory(category: string) { buildingLabels.setCategory(category); landmarkLabels.setCategory(category); },
    zoom(direction: number) {
      if (freeView.mode) return;
      cancelTransition();
      const offset = camera.position.clone().sub(controls.target);
      const distance = THREE.MathUtils.clamp(offset.length() * (direction > 0 ? 1.2 : 1 / 1.2), controls.minDistance, controls.maxDistance);
      offset.setLength(distance);
      animateTo({ position: controls.target.clone().add(offset).toArray() as Point3, target: controls.target.toArray() as Point3 }, 0.4);
    },
    stopTransition() { transition = null; setOrbiting(false); },
    freezeTransition() { transition = null; setOrbiting(false); },
    dispose() {
      if (disposed) return;
      disposed = true;
      badmintonMatch?.dispose(); kartMatch?.dispose();
      cancelAnimationFrame(animation);
      observer.disconnect(); abort.abort(); releaseLandscapePointer(); freeView.dispose(); controls.dispose(); weatherEffects.dispose(); skyEffects.dispose(); crowd.dispose(); buildingLabels.dispose(); landmarkLabels.dispose(); campus.dispose(); christmasTrees.forEach((tree) => tree.dispose()); sloganSigns.forEach((sign) => sign.dispose());
      life.dispose(); libraryInterior.dispose(); gymInterior.dispose(); teachingInterior.dispose(); traffic.dispose(); sunlight.shadow.map?.dispose();
      marker.geometry.dispose(); marker.material.dispose(); renderer.dispose(); renderer.domElement.remove(); labelRoot.replaceChildren();
    },
  };
}

export type World = Awaited<ReturnType<typeof createWorld>>;
