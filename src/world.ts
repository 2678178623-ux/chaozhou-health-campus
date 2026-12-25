import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createCampus } from './campus';
import { createBuildingLabels } from './building-labels';
import { advanceOrbitPose, applyCameraPose, focusPointPose, interpolateOrbitPose } from './camera';
import { bindFreeView, type FreeMode } from './free-view';
import { bindLandscapePointer, sceneGeometry } from './landscape-viewport';
import { buildings, overviewPose } from './data';
import { createSkyEffects } from './sky';
import { createPedestrians } from './pedestrians';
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
import { createWeatherEffects, environmentPalette, type EnvironmentState } from './environment';
import { overviewPoseForViewport, reframePoseForFov } from './viewport';
import type { CameraPose, CampusBuilding, Point3 } from './types';
import { studentCharacterId, type PlayerCharacterId } from './mascot';
import { createBadmintonMatch, type BadmintonMatchHandle } from './badminton-match';
import { createKartMatch, type KartMatchHandle } from './kart-match';
import type { VehicleKind } from './vehicles';

interface WorldCallbacks {
  select: (id: string) => void;
  manualControl: () => void;
  frame: (delta: number) => void;
  contextLost: () => void;
  focusPoint: (point: Point3) => void;
  navigationChange: (mode: 'orbit' | FreeMode, orbiting: boolean) => void;
  walking?: (status: WalkStatus) => void;
  interact?: () => void;
}

export function createWorld(host: HTMLElement, callbacks: WorldCallbacks, playerCharacter: PlayerCharacterId = studentCharacterId) {
  const mobileQuery = matchMedia('(max-width: 760px)');
  let mobile = mobileQuery.matches;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#eff1e8', 1800, 3300);
  // Campus-wide views contain centimetre-scale facade and paving layers.
  // Preserve their ordering when zooming from a single building to the full site.
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
  renderer.setClearColor(0xeff1e8, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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
  controls.dampingFactor = 0.075;
  controls.minDistance = 55;
  controls.maxDistance = 2300;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = Math.PI / 2.25;
  controls.panSpeed = 0.7;
  controls.rotateSpeed = 0.6;
  controls.zoomSpeed = 0.65;
  const hemi = new THREE.HemisphereLight(0xfffff4, 0xa3b694, 2.25);
  scene.add(hemi);
  const sunlight = new THREE.DirectionalLight(0xfff6dd, 3.1);
  sunlight.position.set(-450, 750, 450);
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  Object.assign(sunlight.shadow.camera, { left: -670, right: 670, top: 680, bottom: -680, near: 10, far: 1800 });
  sunlight.shadow.normalBias = .42;
  sunlight.shadow.bias = -0.00015;
  sunlight.target.position.set(-20, 0, -60);
  scene.add(sunlight, sunlight.target);
  const campus = createCampus(buildings);
  scene.add(campus.group);
  const skyEffects = createSkyEffects(reducedMotion);
  const pedestrians = createPedestrians(campus.walkingRoutes, mobile, reducedMotion);
  scene.add(pedestrians.group);
  const buildingLabels = createBuildingLabels(buildings, campus.labelAnchors);
  scene.add(buildingLabels.group);
  const landmarkLabels = createBuildingLabels(campus.landmarks.map(landmark => ({
    id: landmark.id, name: landmark.name, category: 'landmark' as const, floors: 0, position: landmark.anchor,
  })), new Map(campus.landmarks.map(landmark => [landmark.id, new THREE.Vector3(...landmark.anchor)])), false);
  scene.add(landmarkLabels.group);
  const weatherEffects = createWeatherEffects(mobile, reducedMotion);
  scene.add(weatherEffects.group);
  let environment: EnvironmentState = { hour: 12, weather: 'clear' };
  let nightLight=0;
  let wideFog = { near: 1800, far: 3300 };
  function setEnvironment(next: EnvironmentState) {
    environment = { ...next };
    const palette = environmentPalette(environment, mobile);
    nightLight=palette.lampStrength;
    hemi.color.set(palette.sky);
    hemi.groundColor.set(palette.ground);
    hemi.intensity = palette.ambient;
    sunlight.color.set(palette.sun);
    sunlight.intensity = palette.sunlight;
    // Lower golden-hour light casts long shadows, then transitions to broad moonlight.
    sunlight.position.fromArray(palette.sunPosition);
    (scene.fog as THREE.Fog).color.set(palette.fog);
    wideFog = { near: palette.fogNear, far: palette.fogFar };
    renderer.setClearColor(palette.fog, 0);
    renderer.toneMappingExposure = palette.exposure;
    campus.setEnvironment(environment);
    weatherEffects.setEnvironment(environment);
    skyEffects.setEnvironment(environment);
    gymInterior?.setNight(palette.lampStrength);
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
  // Walking is intentionally free of collision blockers: no invisible walls
  // around buildings, gate barriers or the map edge. The campus stays open
  // to explore, including porches and building volumes.
  const obstacles: THREE.Box3[] = [];
  // 教室内的跟随镜头遮挡：墙体与吊顶，避免第三人称镜头穿出教室或越过吊顶。
  for (const [minX, minY, minZ, maxX, maxY, maxZ] of teachingCameraBlockers()) {
    obstacles.push(new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ)));
  }
  const hill = campus.group.getObjectByName('central-elevated-park')!;
  const groundRay = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0,-1,0));
  function groundHeight(x: number, z: number) {
    if (x < -240 || x > -20 || z < -15 || z > 215) return pavingHeight(x,z);
    groundRay.ray.origin.set(x,100,z);
    return Math.max(.09, (groundRay.intersectObject(hill)[0]?.point.y ?? 0)+.34);
  }
  // No invisible walls anywhere: building volumes, gate structures and the
  // former map-edge clamp are all open to walk and drive through.
  const canWalk = (_from: Point3, _to: Point3) => true;
  const freeView = bindFreeView(renderer.domElement, document.querySelector<HTMLElement>('#free-controls')!, () => setFreeMode(null), groundHeight, canWalk);
  const gymInterior=createGymInterior();
  const demolitionTargets:DemolitionTarget[]=buildings.flatMap(building=>{
    const model=campus.buildingObjects.get(building.id);
    if(!model||building.kind==='courts')return [];
    return [{id:building.id,name:building.name,group:model,accent:building.accent,
      ...(building.id==='gym'?{collapseGroups:[gymInterior.group]}:{})}];
  });
  const traffic = createRoadTraffic(groundHeight, reducedMotion, mobile);
  scene.add(traffic.group);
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
  // Hand the walker back to the free-view controller after a shuttle animation
  // that ended without a teleport (e.g. the called bus gave up waiting).
  const resyncWalker=(x:number,z:number,yaw:number)=>{
    if(freeView.mode!=='walk')return;
    const y=groundHeight(x,z)+2.2;
    freeView.enter({position:[x,y,z],target:[x+Math.sin(yaw)*40,y,z+Math.cos(yaw)*40]},'walk');
  };
  const life=createWalkScene(campus.walkingRoutes,obstacles,groundHeight,reducedMotion,callbacks.walking,playerCharacter,demolitionTargets,resyncWalker,
    (origin,direction,weapon,maxDistance)=>pedestrians.hitByWeapon(origin,direction,weapon,maxDistance) ?? undefined);
  scene.add(life.group);
  // 图书馆一层室内（中庭 / 安静自习区 / 休闲阅览区 / 入口通道）：独立于校区建筑组，常亮。
  const libraryInterior=createLibraryInterior();
  scene.add(libraryInterior.group);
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
    event.preventDefault(); suspended = true; callbacks.contextLost();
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
      setEnvironment(environment);
      camera.fov = freeView.mode === 'walk' ? (life.firstPerson?65:58) : freeView.mode === 'fly' ? 55 : mobile ? 43 : 39;
      renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
      sunlight.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
      sunlight.shadow.map?.dispose(); sunlight.shadow.map = null;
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
  // Compile these rarely visible shaders behind the loading screen so their
  // first use does not stall the player's environment or weapon interaction.
  const weaponModel = life.group.getObjectByName('campus-demolition-weapon');
  const nightGlow = campus.group.getObjectByName('streetlight-ground-glow');
  const prepareMaterials = Promise.all([
    renderer.compileAsync(weatherEffects.group, camera, scene),
    renderer.compileAsync(skyEffects.group, camera, scene),
    ...(nightGlow ? [renderer.compileAsync(nightGlow, camera, scene)] : []),
    ...(weaponModel ? [renderer.compileAsync(weaponModel, camera, scene)] : []),
  ]).then(() => undefined).catch(error => {
    console.warn('Interactive scene effects could not be precompiled:', error);
  });
  document.addEventListener('visibilitychange', () => { lastFrame = performance.now(); }, { signal: abort.signal });
  function frame(now: number) {
    if (disposed) return;
    animation = requestAnimationFrame(frame);
    // A frame scheduled during startup can predate the initial performance.now().
    const delta = THREE.MathUtils.clamp((now - lastFrame) / 1000, 0, .1);
    lastFrame = now;
    if (document.hidden || suspended) return;
    elapsed += delta;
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
    pedestrians.update(elapsed);
    traffic.update(modal ? 0 : delta, elapsed, nightLight);
    // 室内外切换：走进图书馆门厅后收起椭圆学术交流中心，回到室外再恢复。
    if (exchangeHall) {
      const walker = freeView.mode === 'walk' ? freeView.pose : null;
      const hide = !!walker && insideLibraryView(walker.position[0], walker.position[2]);
      if (exchangeHall.visible === hide) exchangeHall.visible = !hide;
    }
    // 正门自动感应门：漫游玩家走近图书馆 / 体育馆正门时门扇滑开，离开或回到沙盘视角后自动关上。
    {
      const walker = freeView.mode === 'walk' ? freeView.pose : null;
      const px = walker ? walker.position[0] : null, pz = walker ? walker.position[2] : null;
      libraryInterior.updateEntrance(delta, px, pz);
      gymInterior.updateEntrance(delta, px, pz);
    }
    const follow=life.step(freeView.mode==='walk'?freeView.pose:null,camera,modal?0:delta,elapsed,nightLight,freeView.ride,focusedCat,freeView.vehicleKind);
    if(follow)setPose(follow);
    renderer.domElement.dataset.cameraPosition = camera.position.toArray().map(v=>v.toFixed(2)).join(',');
    renderer.domElement.dataset.cameraTarget = controls.target.toArray().map(v=>v.toFixed(2)).join(',');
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
  (window as unknown as Record<string, unknown>).__walkDebug = { camera, scene, freeView, libraryInterior, gymInterior, THREE };

  return {
    ready:prepareMaterials,
    pose, setPose, overview, setEnvironment, setFreeMode,
    walkTo,
    setPlayerCharacter(character:PlayerCharacterId){return life.setPlayerCharacter(character);},
    enterGym, leaveGym,
    get walkingRoutes() { return campus.walkingRoutes; },
    /** 潮卫校园生活街（第一 / 第二食堂一层室内）的交互句柄，供漫游浮层读写点单 / 开唱状态。 */
    get lifeStreet() { return life.lifeStreet; },
    get riding(){return !!freeView.ride;},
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
      observer.disconnect(); abort.abort(); releaseLandscapePointer(); freeView.dispose(); controls.dispose(); weatherEffects.dispose(); skyEffects.dispose(); pedestrians.dispose(); buildingLabels.dispose(); landmarkLabels.dispose(); campus.dispose(); christmasTrees.forEach((tree) => tree.dispose()); sloganSigns.forEach((sign) => sign.dispose());
      life.dispose(); libraryInterior.dispose(); gymInterior.dispose(); teachingInterior.dispose(); traffic.dispose(); sunlight.shadow.map?.dispose();
      marker.geometry.dispose(); marker.material.dispose(); renderer.dispose(); renderer.domElement.remove(); labelRoot.replaceChildren();
    },
  };
}

export type World = ReturnType<typeof createWorld>;
