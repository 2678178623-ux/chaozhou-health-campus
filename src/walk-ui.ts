import { icon } from './icons';
import { mountVending } from './vending';
import { campusCatName, mountCatGuide } from './cat-guide';
import { playCatMeow } from './cat-sound';
import { playBasketballCue } from './basketball-sound';
import { nearestWalkPlace, walkPlaces, type WalkStatus } from './walk-places';
import { createCourierChallenge } from './courier-challenge';
import { sprintLaneNames, sprintRunnerIds } from './sprint-race';
import { lunchOrder } from './lunch-theft';
import { mountCampusMap } from './campus-map';
import { startLegacyGame, stopLegacyGame, type LegacyGameHandle } from './legacy-games';
import { mountFriendsUI } from './campus-friends-ui';
import { mountLifeStreetUI } from './life-street-ui';
import { vehicleKinds, vehicleSpecs, type VehicleKind } from './vehicles';
import { LIBRARY_CARD_TIPS, LIBRARY_HOURS, LIBRARY_ORG, LIBRARY_RULES, LIBRARY_ZONE_LABELS, libraryOpenState } from './library-info';
import { libraryZoneAt } from './library-interior';
import { gymZoneAt } from './gym-interior';
import { SECURITY_NOTICES } from './security-notice';
import { CLASSROOMS, CLASSROOM_IDS, TOTAL_CLASSROOM_SEATS, TEACHING_HALL_STOP, teachingInteriorForStop, teachingZoneAt } from './teaching-info';
import { dorm027Near, mountDorm027Overlay } from './dorm-027/embed';
import type { CombatEvent } from './combat-types';
import type { World } from './world';
import './walk.css';
import './vending.css';

export type CampusGameKind = 'kart' | 'badminton' | 'referee' | 'football';

export function mountWalkUI(root:HTMLElement, world:()=>World|null, travel:(id:string)=>void, syncAddress:()=>void,
  setSnowWeather:()=>void, setGameMode:(active:boolean)=>void) {
  const panel=root.querySelector<HTMLElement>('#free-controls')!;
  const get=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s)!;
  panel.insertAdjacentHTML('beforeend',`
    <div class="walk-hud">
      <div class="wk-place wk-glass">
        <button data-action="exit-free" aria-label="返回沙盘">${icon('back')}<span>返回沙盘</span></button>
        <button data-walk="map" aria-label="当前位置，打开全校地图">${icon('pin')}<strong id="wk-location">牌楼校门</strong></button>
      </div>
      <section class="wk-crowd wk-glass" aria-label="校园人流与课程表">
        <header><strong id="wk-crowd-phase">午间下课</strong><span id="wk-crowd-clock">12:00</span></header>
        <p class="wk-crowd-period" id="wk-crowd-period">下课 · 午餐高峰</p>
        <div class="wk-crowd-meter" id="wk-crowd-meter" role="progressbar" aria-label="校园人流强度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="wk-crowd-fill"></i></div>
        <div class="wk-crowd-counts"><span>人流 <b id="wk-crowd-active">0</b>/<b id="wk-crowd-target">0</b></span><span id="wk-crowd-roles">同学 0 · 行人 0 · 教职工 0</span></div>
        <p class="wk-crowd-summary" id="wk-crowd-summary"></p>
        <div class="wk-crowd-nearby" id="wk-crowd-nearby" hidden>
          <div class="wk-crowd-target"><strong id="wk-crowd-name"></strong><span id="wk-crowd-role"></span><small id="wk-crowd-dist"></small></div>
          <div class="wk-crowd-hp" id="wk-crowd-hp" aria-hidden="true"></div>
          <small class="wk-crowd-hint" id="wk-crowd-hint"></small>
        </div>
      </section>
      <div class="wk-combat-pop" role="status" aria-live="assertive" hidden><strong id="wk-combat-damage"></strong><span><b id="wk-combat-name"></b><small id="wk-combat-detail"></small></span></div>
      <div class="wk-tools wk-glass">
        <button data-walk="view" title="切换视角 V">${icon('eye')}<strong id="wk-view">第一人称</strong></button>
        <button class="wk-cat-guide-button" data-walk="cats" title="猫咪图鉴" aria-label="打开猫咪图鉴">${icon('paw')}<span>猫咪</span></button>
        <button class="wk-games-button" data-walk="quests" title="校园挑战与小游戏" aria-label="打开校园挑战与小游戏">${icon('flag')}<span>游戏</span></button>
        <button data-walk="photo" title="拍照留念" aria-label="拍照留念">${icon('camera')}<span class="wk-photo-label">拍照</span></button>
        <button class="wk-weapon-toggle" data-walk="toggle-free-weapon" title="直接拔出两把武器 B" aria-label="拔出武器" aria-pressed="false" aria-keyshortcuts="B">${icon('flag')}<span id="wk-weapon-label">拔出武器</span><kbd>B</kbd></button>
        <button class="wk-punch" data-walk="punch" aria-keyshortcuts="P" title="挥拳攻击附近同学 / 行人 / NPC（P）">挥拳<kbd>P</kbd></button>
        <button data-walk="help" title="操作说明" aria-label="操作说明">${icon('info')}</button>
      </div>
      <button class="wk-map" data-walk="map" aria-label="打开全校地图" title="全校地图 M" aria-keyshortcuts="M" aria-haspopup="dialog"><canvas id="walk-map" width="320" height="320"></canvas><span class="wk-map-label">${icon('map')}全校地图</span></button>
      <div class="wk-stick" id="walk-stick" aria-label="拖动摇杆移动，推到底奔跑"><i></i></div>
      <div class="wk-shortcuts" id="wk-keys"></div>
      <button class="wk-nearby-cat wk-glass" data-walk="meet-cat" hidden></button>
      <button class="wk-arena-entry" type="button" data-quest="badminton" data-arena="court" hidden>${icon('flag')}<span>进入 3D 羽毛球对战</span><small>完整版</small></button>
      <button class="wk-dorm-entry" type="button" data-walk="dorm-027" aria-keyshortcuts="G" title="走进 027 宿舍 G" hidden>${icon('home')}<span><b>走进 027 宿舍</b><small>上床下桌 · 六人间</small></span><kbd>G</kbd></button>
      <aside class="wk-cat-feedback wk-glass" hidden aria-live="polite">
        <span class="wk-cat-feedback-paw">${icon('paw')}</span>
        <span class="wk-cat-feedback-copy"><strong id="wk-cat-feedback-name"></strong><small id="wk-cat-feedback-status"></small>
          <i class="wk-cat-feed-progress"><b></b></i>
        </span>
      </aside>
      <div class="wk-vehicle">
        <div class="wk-vehicle-picker" role="group" aria-label="选择载具">
          ${vehicleKinds.map(kind=>{const spec=vehicleSpecs[kind];return `<button type="button" class="wk-vehicle-choice" data-vehicle="${kind}" aria-pressed="${kind==='scooter'}" aria-keyshortcuts="${spec.key}" title="${spec.name}（${spec.key}）">${icon(spec.icon)}<span>${spec.shortName}</span><kbd>${spec.key}</kbd></button>`;}).join('')}
        </div>
        <button data-walk="ride" aria-keyshortcuts="F" aria-pressed="false" title="骑上电动车 F">
          <span class="wk-ride-icon" id="wk-ride-icon">${icon('scooter')}</span><span id="wk-ride-label">骑上电动车</span><kbd>F</kbd>
        </button>
        <button class="wk-treat-button" data-walk="cat-treat" aria-keyshortcuts="T" aria-pressed="false" title="猫条：吸引附近的猫咪 T">
          ${icon('treat')}<span id="wk-treat-label">猫条</span><kbd>T</kbd><i class="wk-treat-meter" aria-hidden="true"><b></b></i>
        </button>
        <button class="wk-call-button" data-walk="call-shuttle" aria-keyshortcuts="C" aria-pressed="false" title="呼叫摆渡车：最近的一辆会开到你所在站点（C）">
          ${icon('bus')}<span id="wk-call-label">呼叫摆渡车</span><kbd>C</kbd><i class="wk-call-meter" aria-hidden="true"><b></b></i>
        </button>
        <div class="wk-shuttle-note" hidden aria-live="polite"></div>
        <div class="wk-speed" hidden><span id="wk-gear">驻车</span><strong id="wk-kmh">0</strong><small>km/h</small></div>
      </div>
      <aside class="wk-library wk-glass" id="wk-library" hidden aria-live="polite" aria-label="图书馆导览">
        <header>
          <span class="wk-lib-mark">${icon('book')}</span>
          <div class="wk-lib-title"><strong>${LIBRARY_ORG}</strong><small id="wk-library-status"></small></div>
          <span class="wk-lib-state" id="wk-library-state">开放中</span>
        </header>
        <p class="wk-lib-zone"><span>当前位置</span><b id="wk-library-zone"></b><span>开放时间：${LIBRARY_HOURS.shortLabel}</span></p>
        <p class="wk-lib-security" id="wk-library-security"><b>${SECURITY_NOTICES.library.title}</b><span>${SECURITY_NOTICES.library.hint}；正门自动门感应开启。</span></p>
        <ul class="wk-lib-tips">${LIBRARY_CARD_TIPS.map(tip=>`<li>${tip}</li>`).join('')}</ul>
        <details class="wk-lib-rules"><summary>入馆须知（${LIBRARY_RULES.length} 条）</summary><ol>${LIBRARY_RULES.map(rule=>`<li><b>${rule.title}</b>${rule.text}</li>`).join('')}</ol></details>
      </aside>
      <aside class="wk-library wk-glass" id="wk-gym" hidden aria-live="polite" aria-label="体育馆导览">
        <header>
          <span class="wk-lib-mark">${icon('flag')}</span>
          <div class="wk-lib-title"><strong>体育馆 · 一层室内</strong><small id="wk-gym-status">篮球场 · 8 片羽毛球场 · 三面看台</small></div>
          <span class="wk-lib-state" id="wk-gym-state">开放中</span>
        </header>
        <p class="wk-lib-zone"><span>当前位置</span><b id="wk-gym-zone"></b><span>场心 28 × 15 m</span></p>
        <p class="wk-lib-security wk-gym-security" id="wk-gym-security"><b>${SECURITY_NOTICES.gym.title}</b><span>${SECURITY_NOTICES.gym.hint}；正门自动门感应开启。</span></p>
        <ul class="wk-lib-tips"><li>正门在北侧（漫游到达点正前方），两扇自动感应推拉门走近即滑开，可直接步入。</li><li>门口按 E 一键进入门厅；门厅内按 E 走出体育馆。</li><li>三面看台（下层 6 排、上层 7 排）可沿台阶走上去，视角随排数抬高。</li></ul>
      </aside>
      <aside class="wk-library wk-teaching wk-glass" id="wk-teaching" hidden aria-live="polite" aria-label="教学楼教室导览">
        <header>
          <span class="wk-lib-mark">${icon('building')}</span>
          <div class="wk-lib-title"><strong id="wk-teaching-name">教学楼 · 一层教室</strong><small id="wk-teaching-meta"></small></div>
          <span class="wk-lib-state" id="wk-teaching-badge">42 座</span>
        </header>
        <p class="wk-lib-zone"><span>当前位置</span><b id="wk-teaching-zone"></b><span id="wk-teaching-source"></span></p>
        <p class="wk-teaching-desc" id="wk-teaching-desc"></p>
        <ul class="wk-lib-tips" id="wk-teaching-tips"></ul>
      </aside>
      <button class="wk-book wk-glass" data-walk="places">${icon('book')} 校园手册 <span id="wk-progress"></span></button>
      <aside class="wk-challenge wk-glass" hidden aria-live="polite">
        <div><strong id="wk-challenge-title">校园挑战</strong><button data-walk="cancel-quest" aria-label="结束挑战">${icon('close')}</button></div>
        <p id="wk-challenge-detail"></p>
        <div class="wk-sprint-tools" hidden>
          <div class="wk-sprint-toolbar"><button class="wk-sprint-view" data-walk="sprint-view" aria-label="切换比赛视角">跟随镜头</button><button data-walk="sprint-boost" aria-label="按住冲刺">按住冲刺 <kbd>Shift</kbd></button><i><b></b></i></div>
          <div class="wk-sprint-choices" aria-label="选择参赛角色">${sprintLaneNames.map((name,index)=>`<button data-walk="sprint-runner" data-runner="${index}" title="选择 ${name}"><span>${index+1}</span>${name}</button>`).join('')}</div>
          <button class="wk-sprint-start" data-walk="sprint-start">鸣枪开始</button>
        </div>
      </aside>
      <section class="wk-snow-hud wk-glass" hidden aria-live="polite" aria-label="雪球对战比分">
        <header>
          <div class="wk-snow-team wk-snow-blue"><small>青队</small><strong id="wk-snow-blue">0</strong></div>
          <div class="wk-snow-clock"><strong id="wk-snow-time">01:30</strong><small>先得 12 分</small></div>
          <div class="wk-snow-team wk-snow-orange"><small>橙队</small><strong id="wk-snow-orange">0</strong></div>
        </header>
        <div id="wk-snow-message">按住 X 连发 · 按 R 补雪球</div>
        <button class="wk-snow-restart" data-walk="restart-snowball" hidden>再来一局 ${icon('arrow')}</button>
      </section>
      <div class="wk-snow-loadout" hidden>
        <div class="wk-snow-ammo-row"><div id="wk-snow-ammo" aria-label="剩余雪球"></div><strong id="wk-snow-ammo-count">5 / 5</strong></div>
        <button data-walk="reload-snowballs">R <span>补雪球</span></button>
        <button data-walk="cancel-quest">结束对战</button>
      </div>
      <div class="wk-snow-crosshair" aria-hidden="true"><i></i></div>
      <div class="wk-snow-toast" aria-live="assertive" hidden></div>
      <button class="wk-snow-throw" data-walk="throw-snowball" hidden>${icon('snow')}<span>投雪球</span><kbd>X</kbd></button>
      <section class="wk-demolition-hud wk-glass" hidden aria-live="polite" aria-label="校园破坏状态">
        <header><strong>校园破坏模式</strong><span>肩载火箭 · 自由瞄准</span></header>
        <div class="wk-demolition-weapons" role="group" aria-label="选择武器">
          <button data-walk="select-demolition-weapon" data-weapon="rocket" aria-pressed="true">火箭发射器 <kbd>1</kbd></button>
          <button data-walk="select-demolition-weapon" data-weapon="gatling" aria-pressed="false">加特林 <kbd>2</kbd></button>
        </div>
        <div class="wk-demolition-stats"><span>命中 <b id="wk-demolition-hits">0</b></span><span>受损建筑 <b id="wk-demolition-damaged">0</b></span><span>已坍塌 <b id="wk-demolition-destroyed">0</b></span></div>
        <footer><p id="wk-demolition-message">按住鼠标左键或 J 连射 · 持续命中使楼体逐步破损直至坍塌</p><button class="wk-demolition-exit" data-walk="cancel-quest">结束模式</button></footer>
      </section>
      <div class="wk-demolition-crosshair" aria-hidden="true"><i></i></div>
      <div class="wk-weapon-scope" aria-hidden="true"><span class="wk-scope-lens"></span><i class="wk-scope-reticle"></i></div>
      <button class="wk-demolition-fire" data-walk="fire-rocket" hidden>${icon('flag')}<span>开火</span><kbd>J</kbd></button>
      <section class="wk-free-weapon wk-glass" hidden aria-live="polite" aria-label="自由持械 · 免模式武器">
        <header><strong>自由持械</strong><small>不用选模式，直接拿出来玩</small></header>
        <div class="wk-free-weapon-row" role="group" aria-label="切换武器">
          <button type="button" data-walk="select-free-weapon" data-weapon="rocket" aria-pressed="true">火箭发射器 <kbd>1</kbd></button>
          <button type="button" data-walk="select-free-weapon" data-weapon="gatling" aria-pressed="false">加特林 <kbd>2</kbd></button>
        </div>
        <div class="wk-free-weapon-foot">
          <p id="wk-free-weapon-message">按住左键或 J 连射 · 持续命中使建筑逐步破损直至坍塌</p>
          <button type="button" class="wk-free-weapon-fire" data-walk="fire-free-weapon"><span>开火</span> <kbd>J</kbd></button>
          <button type="button" class="wk-free-weapon-holster" data-walk="holster-free-weapon">收起 <kbd>B</kbd></button>
        </div>
      </section>
      <section class="wk-merge-hud wk-glass" hidden aria-live="polite" aria-label="午饭追捕 × 偷外卖者可以飞行">
        <header>
          <div><small>合并玩法 · 学生宿舍④</small><strong>午饭追捕 × 偷外卖者可以飞行</strong></div>
          <span class="wk-merge-tag" id="wk-merge-tag">地面</span>
        </header>
        <p class="wk-merge-rule">携带赃物外卖 <b>且</b> 判定为偷外卖者 → 获得飞行能力；未偷外卖的角色不能飞。</p>
        <div class="wk-merge-meters">
          <div class="wk-merge-meter"><span>小偷高度</span><div><i id="wk-merge-alt-fill"></i></div><b id="wk-merge-alt">0.0 / 2.6m</b></div>
          <div class="wk-merge-meter is-hp"><span>飞行稳定度</span><div><i id="wk-merge-hp-fill"></i></div><b id="wk-merge-hp">3 / 3</b></div>
        </div>
        <footer><p id="wk-merge-message">直接拔出火箭发射器或加特林，把空中的偷外卖者打下来，落地后按 E 抓住</p></footer>
      </section>
      <section class="wk-gatling-hud wk-glass" hidden aria-live="polite" aria-label="宿舍加特林挑战">
        <header>
          <div><small>学生宿舍④ · 加特林扫射</small><strong>偷外卖的</strong></div>
          <span class="wk-gatling-tag" id="wk-gatling-tag">扫射中</span>
        </header>
        <div class="wk-gatling-hp-row">
          <span class="wk-gatling-hp-label">生命</span>
          <div class="wk-gatling-hp" id="wk-gatling-hpbar" role="progressbar" aria-label="偷外卖的角色生命值" aria-valuemin="0" aria-valuemax="120" aria-valuenow="120"><i id="wk-gatling-hp-lag"></i><b id="wk-gatling-hp-fill"></b></div>
          <output id="wk-gatling-hp">120 / 120</output>
        </div>
        <div class="wk-gatling-stats"><span>命中 <b id="wk-gatling-hits">0</b></span><span>连击 <b id="wk-gatling-combo">0</b></span><span>用时 <b id="wk-gatling-time">0.0</b> 秒</span></div>
        <footer><p id="wk-gatling-message">按住 J 或开火按钮扫射，拖动鼠标瞄准</p><button class="wk-gatling-exit" data-walk="cancel-quest">结束模式</button></footer>
      </section>
      <div class="wk-gatling-crosshair" aria-hidden="true"><i></i></div>
      <div class="wk-gatling-hitmark" id="wk-gatling-hitmark" aria-hidden="true"></div>
      <div class="wk-gatling-pop" id="wk-gatling-pop" aria-hidden="true"></div>
      <div class="wk-gatling-result" id="wk-gatling-result" hidden aria-live="assertive">
        <strong>追回外卖！</strong>
        <small id="wk-gatling-result-detail"></small>
        <div><button type="button" data-walk="restart-gatling">再来一次</button><button type="button" data-walk="cancel-quest">结束模式</button></div>
      </div>
      <button class="wk-gatling-fire" data-walk="fire-gatling" hidden>${icon('flag')}<span>按住扫射</span><kbd>J</kbd></button>
      <section class="wk-flight-hud wk-glass" hidden aria-live="polite" aria-label="偷外卖者可以飞行 · 规则演示">
        <header>
          <div><small>学生宿舍④ · 飞行判定实验</small><strong>偷外卖者可以飞行</strong></div>
          <span class="wk-flight-tag" id="wk-flight-tag">地面</span>
        </header>
        <p class="wk-flight-rule">携带赃物外卖 <b>且</b> 判定为偷外卖者 → 可飞；未偷外卖（含合法订单骑手）不能起飞。</p>
        <div class="wk-flight-tabs" id="wk-flight-tabs" role="tablist" aria-label="选择角色">
          <button type="button" data-flight-char="afei"><i style="background:#ffb347"></i><span>阿飞<small>偷外卖者</small></span><kbd>1</kbd></button>
          <button type="button" data-flight-char="xiaolin"><i style="background:#4cc9b0"></i><span>小林<small>普通学生</small></span><kbd>2</kbd></button>
          <button type="button" data-flight-char="laozhou"><i style="background:#6aa9ff"></i><span>老周<small>合法骑手</small></span><kbd>3</kbd></button>
        </div>
        <div class="wk-flight-basis"><span id="wk-flight-basis">携带赃物外卖 → 判定为偷外卖者</span><b id="wk-flight-ability">可飞行</b></div>
        <div class="wk-flight-flow" id="wk-flight-flow" aria-label="飞行状态机">
          <span data-phase="grounded">地面</span><i>→</i><span data-phase="takeoff">起飞中</span><i>→</i><span data-phase="flying">飞行中</span><i>→</i><span data-phase="landing">降落中</span>
        </div>
        <div class="wk-flight-meters">
          <div class="wk-flight-alt"><span>高度</span><div><i id="wk-flight-alt-fill"></i></div><b id="wk-flight-alt">0.0 / 2.6m</b></div>
          <div class="wk-flight-pos"><span id="wk-flight-pos">x -58.3 · z -273.6</span><span id="wk-flight-boundary">距边界 —</span></div>
        </div>
        <div class="wk-flight-actions">
          <button type="button" class="wk-flight-primary" id="wk-flight-toggle" data-walk="flight-toggle">起飞 <kbd>空格</kbd></button>
          <button type="button" data-walk="flight-judge" id="wk-flight-judge">归还外卖 · 撤销判定 <kbd>G</kbd></button>
          <button type="button" data-walk="flight-reset">重置 <kbd>R</kbd></button>
          <button type="button" data-walk="flight-check" id="wk-flight-check">自检 12/12</button>
        </div>
        <div class="wk-flight-toast" id="wk-flight-toast" hidden></div>
        <footer><p id="wk-flight-message">WASD 移动 · 空格起飞/降落 · 矮围栏 1.25m 只挡地面 · 飞到东侧重外卖架降落</p><button class="wk-flight-exit" data-walk="cancel-quest">结束模式</button></footer>
      </section>
      <button class="wk-jump" aria-label="跳跃" data-walk="jump">${icon('jump')}</button>
      <button class="wk-jump wk-brake" hidden aria-label="按住刹车" data-free-move="brake">${icon('brake')}</button>
      <section class="wk-activity" hidden>
        <div class="wk-ball" hidden><div class="wk-ball-head"><strong id="wk-score"></strong><span id="wk-zone"></span><span id="wk-result"></span></div><div class="wk-meter"><i></i></div><div class="wk-ball-meta"><span id="wk-combo"></span><span id="wk-perfect"></span></div></div>
        <div class="wk-cat-actions">
          <button data-walk="use"><span id="wk-action"></span><kbd>E</kbd></button>
          <button class="wk-pet-action" data-walk="pet-cat" aria-keyshortcuts="Q" title="抚摸猫咪 Q">轻抚 ${icon('paw')}<kbd>Q</kbd></button>
        </div>
      </section>
      <aside class="wk-dialogue wk-glass" hidden>
        <div><strong id="wk-dialogue-title">迎新志愿者</strong><button data-walk="dismiss" aria-label="收起对话">${icon('close')}</button></div>
        <p id="wk-greeting"></p><button data-go="canteen-1">去第一饭堂 ${icon('arrow')}</button>
        <button data-walk="places">先逛校园</button>
      </aside>
    </div>`);
  root.insertAdjacentHTML('beforeend',`
    <dialog class="wk-modal" id="wk-manual" aria-labelledby="wk-title">
      <header><div><h2 id="wk-title">校园手册</h2><small id="wk-found"></small></div>
        <button data-action="close-dialog" aria-label="关闭校园手册">${icon('close')}</button></header>
      <section class="wk-bag" aria-label="我的背包">
        <div><strong>我的背包</strong><span id="wk-balance"></span></div>
        <div id="wk-goods"></div>
      </section>
      <div class="wk-grid">${walkPlaces.map(p=>`<button data-go="${p.id}">${icon(p.symbol)}<strong>${p.name}</strong><small>${p.activity??''}</small></button>`).join('')}</div>
      <section class="wk-rooms" aria-label="教学楼教室直达">
        <h3>教学楼 · 教室直达<small>一层室内 · 三间教室共 ${TOTAL_CLASSROOM_SEATS} 座</small></h3>
        <div class="wk-grid wk-rooms-grid">
          <button data-go="${TEACHING_HALL_STOP}">${icon('building')}<strong>教学楼大厅</strong><small>导览 · 通往 P1 / P3 / P4</small></button>
          ${CLASSROOM_IDS.map(id=>{const c=CLASSROOMS[id];return `<button data-go="${c.stopId}">${icon('book')}<strong>${c.name}</strong><small>${c.seats} 座 · 直达教室</small></button>`;}).join('')}
        </div>
      </section>
    </dialog>
    <dialog class="wk-modal" id="wk-tips" aria-label="角色漫游操作说明">
      <header><h2>角色漫游</h2><button aria-label="关闭操作说明" data-action="close-dialog">${icon('close')}</button></header>
      <p>在电脑上按 WASD 或方向键移动，按住 Shift 奔跑，空格跳跃。按住鼠标拖动可以绕着角色看，V 切换第一人称。</p>
      <p>手机用左侧摇杆移动，推到底奔跑。拖动画面转动镜头，轻点右侧箭头跳跃。</p>
      <p>按 F 或点右侧大按钮上车，再按一次下车；也可用 1 电动车、2 自行车、3 汽车，或点右上角载具胶囊来选择。步行时先选好再按 F 上车；骑行中按 1 / 2 / 3 或点胶囊会在原地平滑换车。W 前进，S 减速后倒车，A / D 转向，Shift 加速，空格刹车。手机用摇杆骑行，按住右侧刹车键停车。拖动可以环看，V 切换骑行视角。电动车和自行车会戴上头盔，汽车为敞篷驾驶位。</p>
      <p>右上角旗帜按钮可以开始投篮、校园配送、百米冲刺、雪仗、校园破坏、「午饭追捕 × 会飞的小偷」、宿舍加特林或独立的「偷外卖者可以飞行」规则演示。按 B 或点工具栏的旗帜可随时直接拔出火箭发射器 / 加特林，不必先选择模式；1 / 2 切换武器，J 或开火按钮射击，再按 B 收起。自由持械只放弹道与命中特效，不会让建筑坍塌，但打中人群与好友仍会造成伤害、击退和倒地。</p>
      <p>校园人流跟着上下课时间变化：早晨返校和午后返校时校门、宿舍到教学楼的人最多，上午和下午上课时校道安静下来，午间下课与傍晚下课食堂、宿舍、球场会迎来高峰，晚自习和深夜只剩零星人影。拖动顶部时间条即可看到左上角「校园人流」卡片上的时段、强度条与人数一起变化，人流路线、脚步快慢和停留聊天的人也会跟着切换。路上的人分同学、访客行人和老师、保安、食堂员工等教职工 NPC。</p>
      <p>按 P 或点工具栏「挥拳」会朝面前挥拳：命中附近最近的同学、行人和 NPC 时造成伤害、闪白、后仰硬直与击退，连续命中 3 下（教职工 4 下）会把人打倒在地，几秒后自己起身回满血。按 B 拔出火箭发射器或加特林后按 J 开火也能打到他们：加特林单发伤害 1 并连续击退，火箭一发就能把站着的人直接炸倒。左上角卡片会显示最近目标的姓名、职业和血条，命中时准星附近会弹出伤害或「击倒」提示；安全起见，校园破坏挑战进行中不能挥拳（自由持械时按 P 会先收起武器再出拳）。</p>
      <p>投篮时站在发光的投篮圈里，虚线弧会随力度摆动；按 E 或点「投篮」在指针进入绿色区域时出手，落在金色小格就是完美空心球，篮网会晃、球会落地弹一下再回到手里。连续命中有连击记录，完美出手的金色光环和音效更明显。</p>
      <p>「午饭追捕 × 会飞的小偷」把中午的午饭追捕和「偷外卖者可以飞行」合并成一个玩法：送餐 → 偷餐 → 判定为偷外卖者 → 起飞 2.6m → 追捕。判定条件与飞行规则演示完全一致：只有「携带外卖 + 这份外卖是赃物」才获得飞行能力，合法订单骑手和没带外卖的同学不会飞。空中的小偷偷不走也抓不到，直接拔出火箭发射器或加特林把他打下来（稳定度 3 → 0 迫降），落地后靠近按 E 抓住。飞行活动区、矮围栏、外卖架目标圈与翅膀都会在场内显示。</p>
      <p>宿舍加特林会把你带到学生宿舍④外卖架前的射位，偷外卖的角色正拿着餐袋站在架旁。按住 J 或开火按钮连续扫射，拖动鼠标瞄准，鼠标轻点画面也可单发。命中时会有枪口火光、曳光、命中闪光、火花与碎纸屑，角色会后仰、挤压并泛光，头顶血条和左上角生命值同步下降，同时伴有命中音效与轻微镜头震动。生命归零后角色倒地、外卖追回，可点「再来一次」。</p>
      <p>「偷外卖者可以飞行」把规则做成宿舍④外卖架旁的实景实验：只有「携带外卖 + 这份外卖是赃物」的角色才被判定为偷外卖者并获得翅膀，按空格起飞（0.55 秒升到 2.6m）、WASD 空中移动、再按空格降落（0.5 秒）；小林（没带外卖）和老周（合法订单骑手）按空格会被拒绝。1 / 2 / 3 切换角色，G 或点按钮可实时撤销/恢复判定——空中撤销会立即迫降。活动区为 20m × 24m，地面和空中都不能越界；1.25m 矮围栏只挡地面角色，飞过去后在外卖架光圈内降落即潜行成功。面板自带 12 条规则自检。</p>
      <p>雪仗限时 90 秒，先得 12 分获胜。按住 X 或长按「投雪球」连续投掷，按 R 捏一组雪球。命中会让对手后仰，弹出比分并让准星跳一下。被击中时镜头会震动。第三人称视角更容易瞄准。</p>
      <p>校园破坏模式会在校门附近装备武器，角色双手会托住并跟随身体瞄准。可切换肩载火箭发射器和加特林。按 J 或长按开火按钮连续射击，鼠标轻点画面单发。加特林射速更快、单发伤害较低。瞄准校园建筑，持续命中会触发坍塌、碎块和黑烟。退出模式后建筑会恢复原样。</p>
      <p>校园小游戏入口在挑战列表。卡丁车用 W/S 油门和刹车、A/D 转向，空格手刹漂移、Shift 氮气、E 用道具，5 圈 6 车竞速，可捡 ? 箱拿加特林 / 火箭炮 / 雪球 / 侧推 / 美式拦截，东直道内侧有 PIT 维修道。羽毛球用 WASD 跑位、空格挥拍。裁判用空格吹哨后按 1-4 判罚。火柴人足球用 A/D 移动、W 跳跃、Shift 冲刺、空格蓄力射门、F 传球、S 滑铲。</p>
      <p>点小地图或按 M 打开全校地图，查看猫咪、校园地点和当前位置。右下角校园手册可查看背包并选择地点直达。点猫爪打开猫咪图鉴。校园里的猫咪会自己慢悠悠地散步、蹲伏歇息；按 T 或点「猫条」拿出一根猫条，附近 20 多米内的猫咪会循着香味小跑过来，围在你脚边仰头舔猫条，被吸引时也能按 E 喂食或按 Q 轻抚它们。猫条气味散去后，猫咪会自己走回原来的位置。靠近迎新点、保安、售卖机、足球、猫咪或圣诞树后，点击互动按钮或按 E；在圣诞树旁互动会摇落一地礼物。入口闸杆和第一饭堂感应门会在靠近时自动开启。</p>
      <p>校园里还藏着 9 位同学：靠近时会显示名牌，按 E 或点互动按钮打开好友卡片。按空格或点「聊一聊」聊几句，按 1 / 2 / 3 或点礼物送出原味薯片、草莓饼干、潮卫手记。送对偏好的礼物好感 +2，其余礼物 +1，好感点满 5 颗心就成为好朋友。按 Esc 或点「再见」收起卡片，好感会自动保存。</p>
      <p>购买仅使用虚拟校园币，在手册里可以查看背包。刷新网页会重置余额和物品。按 Esc 或点左上角箭头返回沙盘。</p>
    </dialog>
    <dialog class="wk-modal" id="wk-quests" aria-labelledby="wk-quests-title">
      <header><h2 id="wk-quests-title">校园挑战</h2><button aria-label="关闭挑战列表" data-action="close-dialog">${icon('close')}</button></header>
      <p>挑一项轻松任务，沿着熟悉的校园地标出发。成绩只保存在本次体验中。</p>
      <section class="wk-quest-grid" aria-label="可选挑战">
        <button data-quest="snowball">${icon('snow')}<strong>雪仗 2v2</strong><small>雪球对战 · 先得 12 分</small><span>前往室外篮球场</span></button>
        <button data-quest="basketball">${icon('basketball')}<strong>投篮王</strong><small>5 次投篮命中 3 球 · 金色区完美空心</small><span>前往室外篮球场</span></button>
        <button data-quest="courier">${icon('scooter')}<strong>校园配送</strong><small>从饭堂取货，送达 3 站</small><span>限时穿过校园主路</span></button>
        <button data-quest="lunch">${icon('home')}<strong>午饭追捕 × 会飞的小偷</strong><small>找回 ${lunchOrder.meal} · 偷外卖者可以飞行 · 用武器打下来再抓</small><span>前往学生宿舍④外卖架</span></button>
        <button data-quest="gatling">${icon('flag')}<strong>宿舍加特林</strong><small>加特林扫射偷外卖的角色 · 命中特效与受击反馈</small><span>前往学生宿舍④ · 按住 J 扫射</span></button>
        <button data-quest="flight">${icon('flag')}<strong>偷外卖者可以飞行</strong><small>判定决定飞行能力 · 起飞/空中移动/降落 · 活动边界与规则自检</small><span>前往学生宿舍④ · 空格起飞</span></button>
        <button data-quest="sprint">${icon('flag')}<strong>百米冲刺</strong><small>六个原创角色 · 100 米直道</small><span>按住 Shift 冲刺，手机可长按冲刺键</span></button>
        <button data-quest="demolition">${icon('flag')}<strong>校园破坏模式</strong><small>肩载火箭 · 校舍坍塌与碎块物理</small><span>前往牌楼校门，按住开火持续命中建筑</span></button>
        <button data-quest="kart">${icon('scooter')}<strong>卡丁车竞速</strong><small>3D 完整版 · 5 圈 6 车 · 加特林 / 火箭炮 / 雪球 / 侧推 / 拦截 · PIT</small><span>W 油门 · A/D 转向 · 空格手刹 · Shift 氮气</span></button>
        <button data-quest="badminton">${icon('flag')}<strong>羽毛球对战</strong><small>3D 完整版 · 左右 + 前后跑位 · 绿圈挥拍 · 先到 21 分</small><span>点击进入 3D 球场对战</span></button>
        <button data-quest="referee">${icon('flag')}<strong>非常公平公正的裁判</strong><small>完整版 · 11 人制世界杯小组赛 · 中国 vs 日本</small><span>空格吹哨，1-4 判罚，VAR 可推翻</span></button>
        <button data-quest="football">${icon('flag')}<strong>火柴人足球</strong><small>完整版 · 街机横版 3V3 · 先到 5 球或 90 秒</small><span>A/D 移动，W 跳，Shift 冲刺，空格蓄力射门</span></button>
      </section>
    </dialog>
    <dialog class="wk-modal" id="wk-photo" aria-label="校园合影"><header><h2>校园留影</h2>
      <button aria-label="关闭照片" data-action="close-dialog">${icon('close')}</button></header>
      <img alt="当前校园画面"><a download="漫游潮卫-校园留影.jpg">保存照片 ${icon('arrow')}</a>
    </dialog>`);
  const abort=new AbortController(), options={signal:abort.signal};
  const refocus=()=>{ if(root.dataset.navigation==='walk'&&!document.querySelector('dialog[open]'))world()?.focusControls?.(); };
  const vending=mountVending(root,refocus);
  const campusMap=mountCampusMap(root, ()=>world()?.walkingRoutes ?? [], travel, ()=>{
    dialogue.hidden=true;
    world()?.pauseNavigation();
  }, ()=>{
    refocus();
    syncAddress();
  });
  const openMap=(id?:string)=>{campusMap.open(id);syncAddress();};
  const catGuide=mountCatGuide(root,()=>world()?.pauseNavigation(),travel,id=>openMap(id));
  // 学生宿舍④ → 027 寝室内景（嵌入的 /dorm-027.html）；退出时把键盘焦点还给漫游角色
  const dorm027Overlay=mountDorm027Overlay({
    onOpen(){ world()?.pauseNavigation(); syncAddress(); },
    onClose(){ refocus(); syncAddress(); },
  });
  const manual=get<HTMLDialogElement>('#wk-manual');
  const activity=get<HTMLElement>('.wk-activity'), ball=get('.wk-ball'), meter=get('.wk-meter i');
  const shuttleNote=get<HTMLElement>('.wk-shuttle-note');
  let lastShuttleDrop='';
  const petAction=get<HTMLButtonElement>('.wk-pet-action');
  const dialogue=get('.wk-dialogue'), action=get('#wk-action'), view=get('#wk-view');
  const current=get('#wk-location'), progress=get('#wk-progress');
  const catFeedback=get<HTMLElement>('.wk-cat-feedback');
  const catFeedbackName=get('#wk-cat-feedback-name'),catFeedbackStatus=get('#wk-cat-feedback-status');
  let catFeedbackPhaseTimer=0;
  const rideButton=get('[data-walk=ride]'),speed=get('.wk-speed'),kmh=get('#wk-kmh'),gear=get('#wk-gear');
  const rideIcon=get('#wk-ride-icon'),rideLabel=get('#wk-ride-label');
  const vehicleButtons=Array.from(root.querySelectorAll<HTMLButtonElement>('[data-vehicle]'));
  let rideLabelText='',rideIconKind='';
  const brake=get('.wk-brake'),jump=get('[data-walk=jump]');
  const treatButton=get<HTMLButtonElement>('.wk-treat-button'),treatLabel=get('#wk-treat-label'),treatMeter=get<HTMLElement>('.wk-treat-meter b');
  let treatLabelText='猫条',lastTreatArrived=0;
  const callButton=get<HTMLButtonElement>('.wk-call-button'),callLabel=get('#wk-call-label');
  let callLabelText='呼叫摆渡车';
  const courier=createCourierChallenge();
  let activeQuest:''|'basketball'|'courier'|'snowball'|'lunch'|'sprint'|'demolition'|'gatling'|'flight'='';
  let activeMiniGame:CampusGameKind|''='';
  let catFeedbackTimer=0;
  let questResult='';
  const challenge=get<HTMLElement>('.wk-challenge');
  const challengeTitle=get('#wk-challenge-title'),challengeDetail=get('#wk-challenge-detail');
  const friendsUI=mountFriendsUI(root,()=>world()?.friends??null,refocus);
  const lifeUI=mountLifeStreetUI(root,()=>world()?.lifeStreet??null,{refocus,cheer:()=>world()?.greet?.()});
  const arenaEntry=root.querySelector<HTMLElement>('.wk-arena-entry');
  const dormEntry=root.querySelector<HTMLButtonElement>('.wk-dorm-entry');
  let legacyHandle: LegacyGameHandle | null = null;
  function stopAllMiniGames(){
    world()?.stopBadmintonMatch?.();
    world()?.stopKartMatch?.();
    stopLegacyGame();
    legacyHandle = null;
    document.body.classList.remove('wk-game-on');
  }
  function endMiniGame(){
    stopAllMiniGames();
    activeMiniGame='';
    challenge.hidden=true;
    setGameMode(false);
    syncAddress();
    refocus();
  }
  const sprintTools=get<HTMLElement>('.wk-sprint-tools'),sprintButton=get<HTMLButtonElement>('[data-walk=sprint-boost]'),sprintMeter=get<HTMLElement>('.wk-sprint-tools i');
  const sprintViewButton=get<HTMLButtonElement>('[data-walk=sprint-view]');
  const sprintChoices=Array.from(root.querySelectorAll<HTMLButtonElement>('[data-walk=sprint-runner]'));
  const snowHud=get<HTMLElement>('.wk-snow-hud'),snowThrow=get<HTMLButtonElement>('.wk-snow-throw');
  const snowAmmo=get<HTMLElement>('#wk-snow-ammo'),snowLoadout=get<HTMLElement>('.wk-snow-loadout'),snowToast=get<HTMLElement>('.wk-snow-toast');
  const demolitionHud=get<HTMLElement>('.wk-demolition-hud'),demolitionFire=get<HTMLButtonElement>('.wk-demolition-fire');
  const gatlingHud=get<HTMLElement>('.wk-gatling-hud'),gatlingFire=get<HTMLButtonElement>('.wk-gatling-fire');
  const gatlingHitmark=get<HTMLElement>('#wk-gatling-hitmark'),gatlingPop=get<HTMLElement>('#wk-gatling-pop');
  const gatlingResult=get<HTMLElement>('#wk-gatling-result'),gatlingResultDetail=get('#wk-gatling-result-detail');
  const gatlingHpFill=get<HTMLElement>('#wk-gatling-hp-fill'),gatlingHpLag=get<HTMLElement>('#wk-gatling-hp-lag');
  const gatlingTag=get('#wk-gatling-tag'),gatlingHits=get('#wk-gatling-hits'),gatlingCombo=get('#wk-gatling-combo');
  const gatlingTime=get('#wk-gatling-time'),gatlingMessage=get('#wk-gatling-message'),gatlingHp=get('#wk-gatling-hp'),gatlingHpBar=get('#wk-gatling-hpbar');
  const flightHud=get<HTMLElement>('.wk-flight-hud');
  const flightTag=get('#wk-flight-tag'),flightBasis=get('#wk-flight-basis'),flightAbility=get('#wk-flight-ability');
  const flightAltFill=get<HTMLElement>('#wk-flight-alt-fill'),flightAlt=get('#wk-flight-alt');
  const flightPos=get('#wk-flight-pos'),flightBoundary=get('#wk-flight-boundary');
  const flightToggle=get<HTMLButtonElement>('#wk-flight-toggle'),flightJudge=get<HTMLButtonElement>('#wk-flight-judge');
  const flightCheck=get('#wk-flight-check'),flightToast=get<HTMLElement>('#wk-flight-toast'),flightMessage=get('#wk-flight-message');
  const flightTabs=Array.from(root.querySelectorAll<HTMLButtonElement>('#wk-flight-tabs [data-flight-char]'));
  const weaponToggle=get<HTMLButtonElement>('.wk-weapon-toggle'),weaponLabel=get('#wk-weapon-label');
  const freeWeaponHud=get<HTMLElement>('.wk-free-weapon'),freeWeaponMessage=get('#wk-free-weapon-message');
  const freeWeaponFire=get<HTMLButtonElement>('.wk-free-weapon-fire');
  const freeWeaponButtons=Array.from(root.querySelectorAll<HTMLButtonElement>('[data-walk="select-free-weapon"]'));
  const mergeHud=get<HTMLElement>('.wk-merge-hud'),mergeTag=get('#wk-merge-tag');
  const mergeAltFill=get<HTMLElement>('#wk-merge-alt-fill'),mergeAlt=get('#wk-merge-alt');
  const mergeHpFill=get<HTMLElement>('#wk-merge-hp-fill'),mergeHp=get('#wk-merge-hp'),mergeMessage=get('#wk-merge-message');
  let freeWeaponArmed=false;
  const punchButton=get<HTMLButtonElement>('.wk-punch');
  const crowdHud=get<HTMLElement>('.wk-crowd');
  const crowdPhase=get('#wk-crowd-phase'),crowdClock=get('#wk-crowd-clock'),crowdPeriod=get('#wk-crowd-period');
  const crowdMeter=get<HTMLElement>('#wk-crowd-meter'),crowdFill=get<HTMLElement>('#wk-crowd-fill');
  const crowdActive=get('#wk-crowd-active'),crowdTarget=get('#wk-crowd-target'),crowdRoles=get('#wk-crowd-roles');
  const crowdSummary=get('#wk-crowd-summary'),crowdNearby=get<HTMLElement>('#wk-crowd-nearby');
  const crowdName=get('#wk-crowd-name'),crowdRole=get('#wk-crowd-role'),crowdDist=get('#wk-crowd-dist');
  const crowdHp=get<HTMLElement>('#wk-crowd-hp'),crowdHint=get('#wk-crowd-hint');
  const combatPop=get<HTMLElement>('.wk-combat-pop'),combatDamage=get('#wk-combat-damage');
  const combatName=get('#wk-combat-name'),combatDetail=get('#wk-combat-detail');
  let crowdCache='',crowdNearbyCache='',combatPopTimer=0;
  let flightToastTimer=0;
  const GATLING_FIRE_INTERVAL=.105;
  let lastGatlingHit=-1,lastGatlingHp=120;
  let gatlingFireHeld=false,nextGatlingFireAt=0;
  let lastSnowAmmo=-1,lastSnowReload=false,lastSnowHits=0,lastSnowBlue=0,lastSnowOrange=0;
  let snowFireHeld=false,nextSnowFireAt=0;
  let rocketFireHeld=false,nextRocketFireAt=0,lastDemolitionHits=0,lastFreeHits=0,demolitionShakeTimer=0,demolitionFireInterval=.48;
  let snowHitTimer=0,snowShakeTimer=0,snowToastTimer=0,snowConfirmTimer=0;
  function showChallenge(title:string,detail:string){
    challenge.hidden=false;
    if(challengeTitle.textContent!==title)challengeTitle.textContent=title;
    if(challengeDetail.textContent!==detail)challengeDetail.textContent=detail;
  }
  function endChallenge(message:string){
    if(!activeQuest)return;
    questResult=message;
    showChallenge(message.startsWith('挑战完成')?'完成挑战':'挑战结束',message+' · 点击挑战按钮再来一次');
  }
  function showFlightToast(text:string,tone='info'){
    window.clearTimeout(flightToastTimer);
    flightToast.textContent=text;
    flightToast.dataset.tone=tone;
    flightToast.hidden=false;
    flightToast.classList.remove('is-pop');void flightToast.offsetWidth;flightToast.classList.add('is-pop');
    flightToastTimer=window.setTimeout(()=>{flightToast.hidden=true;},2400);
  }
  function showCatFeedback(id:string,fed:boolean){
    window.clearTimeout(catFeedbackTimer);
    window.clearTimeout(catFeedbackPhaseTimer);
    catFeedbackName.textContent=campusCatName(id)??'猫咪';
    catFeedbackStatus.textContent=fed?'正在闻一闻':'开心地蹭了蹭';
    catFeedback.classList.remove('is-feeding','is-petting');
    void catFeedback.offsetWidth;
    catFeedback.classList.add(fed?'is-feeding':'is-petting');
    catFeedback.hidden=false;
    if(fed)catFeedbackPhaseTimer=window.setTimeout(()=>{if(!catFeedback.hidden)catFeedbackStatus.textContent='吃饭中';},460);
    catFeedbackTimer=window.setTimeout(()=>{catFeedback.hidden=true;},fed?3200:1800);
  }
  function clearGatlingFeedback(){
    stopGatlingFire();
    root.classList.remove('wk-gatling-hit','wk-gatling-pulse','wk-gatling-done');
    gatlingHitmark.classList.remove('is-hit');
    gatlingPop.classList.remove('is-pop');
    gatlingHud.classList.remove('wk-gatling-hit');
    gatlingResult.hidden=true;
    gatlingResultDetail.textContent='';
    gatlingHud.hidden=gatlingFire.hidden=true;
    delete root.dataset.gatling;
  }
  function resetGatlingFeedback(){
    stopGatlingFire();
    root.classList.remove('wk-gatling-hit','wk-gatling-pulse','wk-gatling-done');
    gatlingHitmark.classList.remove('is-hit');
    gatlingPop.classList.remove('is-pop');
    gatlingHud.classList.remove('wk-gatling-hit');
    gatlingResult.hidden=true;
    gatlingResultDetail.textContent='';
    root.dataset.gatling='true';
    gatlingHud.hidden=gatlingFire.hidden=false;
    gatlingHpFill.style.width='100%';gatlingHpLag.style.width='100%';
    gatlingHits.textContent='0';gatlingCombo.textContent='0';gatlingTime.textContent='0.0';
    gatlingMessage.textContent='按住 J 或开火按钮扫射，拖动鼠标瞄准';
    gatlingHp.textContent='120 / 120';gatlingHpBar.setAttribute('aria-valuenow','120');
    gatlingTag.textContent='扫射中';gatlingFire.disabled=false;
    lastGatlingHit=-1;lastGatlingHp=120;questResult='';
  }
  function startSnowball(navigate=true){
    stopRocketFire();
    clearGatlingFeedback();world()?.cancelDormGatling?.();
    world()?.cancelCatTreat?.();
    world()?.cancelDemolition?.();
    root.dataset.demolition='false';demolitionHud.hidden=demolitionFire.hidden=true;
    window.clearTimeout(snowHitTimer);snowHud.classList.remove('wk-snow-hit');
    window.clearTimeout(snowShakeTimer);root.classList.remove('wk-snow-damage');
    window.clearTimeout(snowToastTimer);snowToast.hidden=true;
    window.clearTimeout(snowConfirmTimer);root.classList.remove('wk-snow-confirm');
    const quests=get<HTMLDialogElement>('#wk-quests');
    if(quests.open)quests.close();
    setSnowWeather();
    world()?.cancelSprintRace?.();world()?.setSprintBoost?.(false);sprintTools.hidden=true;
    world()?.cancelLunchTheft?.();
    if(world()?.riding)toggleRide();
    if(navigate)travel('courts');
    activeQuest='snowball';questResult='';lastSnowAmmo=-1;lastSnowReload=false;lastSnowHits=0;lastSnowBlue=lastSnowOrange=0;
    root.dataset.snowball='true';
    world()?.startSnowballFight?.();
    setGameMode(true);
    challenge.hidden=true;snowHud.hidden=false;snowThrow.hidden=false;snowLoadout.hidden=false;
    refocus();
  }
  function startDemolition(navigate=true){
    stopSnowFire();stopRocketFire();
    clearGatlingFeedback();world()?.cancelDormGatling?.();
    world()?.cancelCatTreat?.();
    const quests=get<HTMLDialogElement>('#wk-quests');
    if(quests.open)quests.close();
    world()?.cancelSnowballFight?.();world()?.cancelSprintRace?.();world()?.cancelLunchTheft?.();
    courier.cancel();
    if(world()?.riding)toggleRide();
    setGameMode(false);
    activeQuest='demolition';questResult='';lastDemolitionHits=0;
    root.dataset.demolition='true';delete root.dataset.snowball;
    snowHud.hidden=snowThrow.hidden=snowLoadout.hidden=true;
    demolitionHud.hidden=demolitionFire.hidden=false;
    if(navigate)travel('main-gate');
    const state=world()?.startDemolition?.();
    demolitionFireInterval=state?.fireInterval??.48;
    syncAddress();refocus();
  }
  function startDormGatling(navigate=true){
    stopSnowFire();stopRocketFire();
    world()?.cancelCatTreat?.();
    const quests=get<HTMLDialogElement>('#wk-quests');
    if(quests.open)quests.close();
    world()?.cancelSnowballFight?.();world()?.cancelSprintRace?.();world()?.setSprintBoost?.(false);world()?.cancelLunchTheft?.();world()?.cancelDemolition?.();
    courier.cancel();sprintTools.hidden=true;
    if(world()?.riding)toggleRide();
    setGameMode(false);
    activeQuest='gatling';
    resetGatlingFeedback();
    delete root.dataset.snowball;root.dataset.demolition='false';
    snowHud.hidden=snowThrow.hidden=snowLoadout.hidden=true;demolitionHud.hidden=demolitionFire.hidden=true;challenge.hidden=true;
    if(navigate)travel('dorm-4');
    world()?.startDormGatling?.();
    syncAddress();refocus();
  }
  function startThiefFlight(navigate=true){
    stopSnowFire();stopRocketFire();stopGatlingFire();
    clearGatlingFeedback();world()?.cancelDormGatling?.();
    world()?.cancelCatTreat?.();
    const quests=get<HTMLDialogElement>('#wk-quests');
    if(quests.open)quests.close();
    world()?.cancelSnowballFight?.();world()?.cancelSprintRace?.();world()?.setSprintBoost?.(false);world()?.cancelLunchTheft?.();world()?.cancelDemolition?.();
    courier.cancel();sprintTools.hidden=true;
    if(world()?.riding)toggleRide();
    setGameMode(false);
    activeQuest='flight';questResult='';
    delete root.dataset.snowball;root.dataset.demolition='false';
    snowHud.hidden=snowThrow.hidden=snowLoadout.hidden=true;demolitionHud.hidden=demolitionFire.hidden=true;challenge.hidden=true;
    flightHud.hidden=false;
    root.dataset.flight='true';
    if(navigate)travel('dorm-4');
    world()?.startThiefFlight?.();
    syncAddress();refocus();
  }
  /** 合并玩法：午饭追捕 × 偷外卖者可以飞行；两把武器在普通漫游里本就随时可拔出。 */
  function startLunchFlight(navigate=true){
    stopSnowFire();stopRocketFire();stopGatlingFire();
    clearGatlingFeedback();world()?.cancelDormGatling?.();
    world()?.cancelCatTreat?.();
    const quests=get<HTMLDialogElement>('#wk-quests');
    if(quests.open)quests.close();
    world()?.cancelSnowballFight?.();world()?.cancelSprintRace?.();world()?.setSprintBoost?.(false);
    world()?.cancelDemolition?.();world()?.cancelThiefFlight?.();
    courier.cancel();sprintTools.hidden=true;
    if(world()?.riding)toggleRide();
    setGameMode(false);
    activeQuest='lunch';questResult='';
    delete root.dataset.snowball;delete root.dataset.flight;root.dataset.demolition='false';
    snowHud.hidden=snowThrow.hidden=snowLoadout.hidden=true;
    demolitionHud.hidden=demolitionFire.hidden=true;flightHud.hidden=true;
    mergeHud.hidden=false;challenge.hidden=true;
    if(navigate)travel('dorm-4');
    world()?.startMergedLunchTheft?.();
    syncAddress();refocus();
  }
  function startMiniGame(kind:CampusGameKind,navigate=true){
    stopRocketFire();
    clearGatlingFeedback();world()?.cancelDormGatling?.();
    world()?.cancelCatTreat?.();
    stopAllMiniGames();
    const quests=get<HTMLDialogElement>('#wk-quests');
    if(quests.open)quests.close();
    world()?.cancelSnowballFight?.();world()?.cancelSprintRace?.();world()?.cancelLunchTheft?.();world()?.cancelDemolition?.();
    courier.cancel();
    if(world()?.riding)toggleRide();
    activeQuest='';questResult='';activeMiniGame=kind;
    delete root.dataset.snowball;root.dataset.demolition='false';
    setGameMode(false);
    snowHud.hidden=snowThrow.hidden=snowLoadout.hidden=true;demolitionHud.hidden=demolitionFire.hidden=true;
    challenge.hidden=true;
    // 每个小游戏都锚定到对应的已建校园场地：
    // 卡丁车在田径场跑道跑环场计时赛；羽毛球在室外羽毛球场；裁判与火柴人足球是完整版全屏接入。
    if(navigate)travel(kind==='badminton'?'badminton-court':'stadium');
    document.body.classList.add('wk-game-on');
    if(kind==='badminton')world()?.startBadmintonMatch(endMiniGame);
    else if(kind==='kart')world()?.startKartMatch(endMiniGame);
    else legacyHandle=startLegacyGame(kind==='referee'?'referee':'football',{onExit:()=>endMiniGame()});
    world()?.pauseNavigation();
    syncAddress();
  }
  function startQuest(kind:'basketball'|'courier'|'snowball'|'lunch'|'sprint'|'demolition'|'gatling'|'flight'|CampusGameKind){
    if(kind==='kart'||kind==='badminton'||kind==='referee'||kind==='football'){startMiniGame(kind);return;}
    if(kind==='snowball'){startSnowball();return;}
    if(kind==='demolition'){startDemolition();return;}
    if(kind==='gatling'){startDormGatling();return;}
    if(kind==='flight'){startThiefFlight();return;}
    if(kind==='lunch'){startLunchFlight();return;}
    clearGatlingFeedback();world()?.cancelDormGatling?.();
    world()?.cancelCatTreat?.();
    stopRocketFire();
    delete root.dataset.snowball;
    root.dataset.demolition='false';demolitionHud.hidden=demolitionFire.hidden=true;world()?.cancelDemolition?.();
    get<HTMLDialogElement>('#wk-quests').close();
    activeQuest=kind;questResult='';
    world()?.cancelSnowballFight();
    world()?.cancelSprintRace?.();
    setGameMode(false);
    if(kind==='sprint'){
      courier.cancel();world()?.cancelLunchTheft?.();
      if(world()?.riding)toggleRide();
      showChallenge('百米冲刺','三秒后起跑 · 按住 Shift 或长按冲刺键加速');
      sprintTools.hidden=false;
      const selected=world()?.selectSprintRunner?.(0);
      sprintChoices.forEach((button,index)=>button.classList.toggle('wk-sprint-selected',index===(selected?.playerLane??0)));
      sprintViewButton.textContent='跟随镜头';
      travel('stadium');
      world()?.previewSprintRace?.();
      setGameMode(false);
      refocus();
      return;
    }
    sprintTools.hidden=true;
    if(kind==='basketball'){
      world()?.cancelLunchTheft?.();
      courier.cancel();
      if(world()?.riding)toggleRide();
      world()?.resetBasketball();
      showChallenge('投篮王','前往室外篮球场 · 5 投至少 3 中 · 金色区域完美空心');
      travel('courts');
    }else if(kind==='courier'){
      world()?.cancelLunchTheft?.();
      showChallenge('校园配送','正在前往第一饭堂 · 骑上电动车开始计时');
      travel('canteen-1');
      // The delivery challenge is a scooter errand: force that model even when
      // the player arrived on a bicycle or in the car.
      world()?.selectVehicle?.('scooter');
      if(!world()?.riding)world()?.toggleRide?.('scooter');
      courier.start(performance.now()/1000);
      syncAddress();
    }else{
      courier.cancel();
      if(world()?.riding)toggleRide();
      showChallenge('宿舍午饭追捕','正在前往学生宿舍④ · 宿舍外卖架即将有餐送达');
      travel('dorm-4');
      world()?.startLunchTheft();
      syncAddress();
    }
    refocus();
  }
  function toggleRide(){
    dialogue.hidden=true;
    world()?.toggleRide();
    syncAddress();refocus();
  }
  function chooseVehicle(kind:VehicleKind){
    dialogue.hidden=true;
    world()?.selectVehicle?.(kind);
    syncAddress();refocus();
  }
  const seen=new Set<string>();
  let latest:WalkStatus|null=null;
  let activePlace='', lastFirst:boolean|undefined;
  const open=(selector:string)=>{
    const dialog=get<HTMLDialogElement>(selector);
    world()?.pauseNavigation();
    dialogue.hidden=true;
    dialog.showModal();dialog.scrollTop=0;
  };
  function handbook(){
    if(!latest)return;
    const {balance,items}=vending.contents();
    get('#wk-balance').textContent=`${balance} 校园币`;
    get('#wk-goods').innerHTML=items.length
      ?items.map(item=>`<span>${item.art}${item.name} × ${item.count}</span>`).join('')
      :'去第一饭堂买点喝的吧';
    get('#wk-found').textContent=`已到访 ${seen.size} / ${walkPlaces.length} 处 · 选择地点直接前往`;
    for(const item of manual.querySelectorAll<HTMLElement>('[data-go]')){
      const place=walkPlaces.find(p=>p.id===item.dataset.go);
      if(!place){
        const room=teachingInteriorForStop(item.dataset.go);
        const note=item.querySelector('small');
        if(room&&note)note.textContent=room==='hall'?'导览 · 通往 P1 / P3 / P4 教室':`${CLASSROOMS[room].seats} 座 · 直达教室`;
        continue;
      }
      item.classList.toggle('wk-seen',seen.has(place.id));
      const d=Math.hypot(place.start[0]-latest.x,place.start[2]-latest.z);
      item.querySelector('small')!.textContent=place.activity ?? (d<10?'已抵达':Math.round(d/1.5)+' 米');
    }
    open('#wk-manual');
  }
  /** 走进学生宿舍④的 027 寝室：在校园漫游之上打开寝室内景。 */
  function openDorm027(){
    if(dorm027Overlay.isOpen||root.dataset.navigation!=='walk'||activeMiniGame||activeQuest||latest?.riding)return;
    if(document.querySelector('dialog[open]'))return;
    dialogue.hidden=true;
    world()?.pauseNavigation();
    dorm027Overlay.open();
  }
  function interact(){
    if(!latest||root.dataset.navigation!=='walk'||document.querySelector('dialog[open]'))return;
    const w=world();
    if(latest.activity && w?.riding)toggleRide();
    // 没碰到其他互动点时，E 也能直接推门进 027
    if(!latest.activity&&!latest.riding&&dorm027Near(latest.x,latest.z)){openDorm027();refocus();return;}
    if(latest.activity==='vending'){
      w?.pauseNavigation();vending.open();
    }else if(latest.activity==='welcome'){
      w?.greet();
      dialogue.hidden=false;
      get('#wk-dialogue-title').textContent='迎新志愿者';
      get<HTMLButtonElement>('[data-go="canteen-1"]').hidden=false;
      get<HTMLButtonElement>('.wk-dialogue [data-walk="places"]').textContent='先逛校园';
      get('#wk-greeting').textContent=activePlace==='gate'?'新同学你好！从校名石旁进来就能看到体育馆。要不要先去饭堂买杯茶？':'欢迎来到潮卫！沿着校门中轴往前走就是图书馆。第一饭堂在宿舍区旁边，我带你过去吧！';
      refocus();
    }else if(latest.activity==='security'){
      w?.greetSecurity();
      dialogue.hidden=false;
      get('#wk-dialogue-title').textContent='校园保安';
      get<HTMLButtonElement>('[data-go="canteen-1"]').hidden=true;
      get<HTMLButtonElement>('.wk-dialogue [data-walk="places"]').textContent='继续参观';
      get('#wk-greeting').textContent='同学你好，欢迎进校。请按通道标识慢行，闸杆会感应抬起，饭堂入口也有自动感应门。';
      refocus();
    }else if(latest.activity==='penalty'){ w?.kick();refocus(); }
    else if(latest.activity==='basketball'){ w?.shootBasketball();refocus(); }
    else if(latest.activity==='christmas'){ w?.celebrateChristmas?.();refocus(); }
    else if(latest.activity==='life-tea'||latest.activity==='life-fruit'||latest.activity==='life-noodle'||latest.activity==='life-stage'){
      if(lifeUI.isOpenFor(latest.activity))lifeUI.close();
      else{w?.pauseNavigation();lifeUI.open(latest.activity);}
      refocus();
    }
    else if(latest.activity==='lunch-rack'){startQuest('lunch');}
    else if(latest.activity==='thief'){w?.captureLunchThief();refocus();}
    else if(latest.activity==='cat'&&latest.catId){
      const fed=w?.feedCat?.()??false;
      if(!fed)w?.petCat();
      showCatFeedback(latest.catId,fed);
      playCatMeow();
      refocus();
    }else if(latest.activity==='friend'&&latest.friend){
      w?.pauseNavigation();
      friendsUI.open(latest.friend.id);
    }else if(latest.activity==='gym-enter'){
      w?.enterGym?.();refocus();
    }else if(latest.activity==='gym-exit'){
      w?.leaveGym?.();refocus();
    }else if(latest.activity==='shuttle'){
      if(latest.shuttle?.aboard)w?.requestShuttleStop();
      else w?.boardShuttle();
      refocus();
    }
  }
  function command(key:string){
    switch(key){
      case 'use':interact();break;
      case 'friend':{
        const id=latest?.friend?.id;
        if(id&&latest?.activity==='friend'){world()?.pauseNavigation();friendsUI.open(id);}
        break;
      }
      case 'ride':toggleRide();break;
      case 'call-shuttle':{
        if(latest?.riding||latest?.shuttle?.aboard)break;
        world()?.callShuttle?.();
        refocus();
        break;
      }
      case 'vehicle-scooter':chooseVehicle('scooter');break;
      case 'vehicle-bicycle':chooseVehicle('bicycle');break;
      case 'vehicle-car':chooseVehicle('car');break;
      case 'dorm-027':openDorm027();break;
      case 'places':handbook();break;
      case 'map':openMap();break;
      case 'cats':catGuide.open();break;
      case 'meet-cat':if(latest?.catId)catGuide.open(latest.catId);break;
      case 'pet-cat':{
        const id=latest?.activity==='cat'?latest.catId:undefined;
        if(id&&world()?.petCat?.()){
          showCatFeedback(id,false);
          playCatMeow();
        }
        refocus();
        break;
      }
      case 'cat-treat':{
        if(latest?.riding)break;
        if(world()?.useCatTreat?.())playCatMeow();
        refocus();
        break;
      }
      case 'jump':world()?.jump();refocus();break;
      case 'view':world()?.changeView();refocus();break;
      case 'help':open('#wk-tips');break;
      case 'dismiss': if(friendsUI.isOpen)friendsUI.close();dialogue.hidden=true;refocus();break;
      case 'throw-snowball':world()?.throwSnowball();break;
      case 'fire-rocket':world()?.fireDemolition?.();break;
      case 'fire-gatling':world()?.fireDormGatling?.();break;
      case 'toggle-free-weapon':{
        if(freeWeaponArmed)world()?.holsterFreeWeapon?.();
        else world()?.armFreeWeapon?.();
        refocus();break;
      }
      case 'holster-free-weapon':world()?.holsterFreeWeapon?.();refocus();break;
      case 'fire-free-weapon':world()?.fireFreeWeapon?.();break;
      case 'punch':world()?.punchFriend?.();refocus();break;
      case 'flight-toggle':world()?.toggleThiefFlight?.();refocus();break;
      case 'flight-judge':{
        const ch=world()?.thiefFlightState;
        if(ch)world()?.setThiefFlightStatus?.(!ch.judgedThief);
        refocus();break;
      }
      case 'flight-reset':world()?.resetThiefFlight?.();refocus();break;
      case 'flight-check':{
        const view=latest?.thiefFlight;
        if(view)showFlightToast(`规则自检 ${view.selfChecks.passed}/${view.selfChecks.total} 通过`,view.selfChecks.passed===view.selfChecks.total?'good':'deny');
        refocus();break;
      }
      case 'restart-gatling':
        resetGatlingFeedback();
        world()?.restartDormGatling?.();
        syncAddress();refocus();break;
      case 'reload-snowballs':world()?.reloadSnowballs();break;
      case 'restart-snowball':startSnowball();break;
      case 'photo':world()?.takePhoto(data=>{
        if(root.dataset.navigation!=='walk'||document.querySelector('dialog[open]'))return;
        get<HTMLImageElement>('#wk-photo img').src=data;
        get<HTMLAnchorElement>('#wk-photo a').href=data;
        open('#wk-photo');
      });break;
      case 'quests':open('#wk-quests');break;
      case 'cancel-quest':
        stopSnowFire();stopRocketFire();clearGatlingFeedback();world()?.cancelDormGatling?.();world()?.cancelThiefFlight?.();
        stopAllMiniGames();activeMiniGame='';courier.cancel();world()?.cancelSnowballFight?.();world()?.cancelDemolition?.();world()?.cancelSprintRace?.();world()?.setSprintBoost?.(false);world()?.cancelLunchTheft?.();activeQuest='';questResult='';challenge.hidden=true;sprintTools.hidden=true;
        snowHud.hidden=snowThrow.hidden=snowLoadout.hidden=true;demolitionHud.hidden=demolitionFire.hidden=true;flightHud.hidden=true;mergeHud.hidden=true;delete root.dataset.flight;delete root.dataset.snowball;root.dataset.demolition='false';setGameMode(false);syncAddress();refocus();break;
      case 'sprint-view':{
        const view=world()?.cycleSprintView?.();
        sprintViewButton.textContent=view==='side'?'侧面跟拍':view==='finish'?'终点镜头':'跟随镜头';
        break;
      }
      case 'sprint-start':
        world()?.startSprintRace?.();
        showChallenge('百米冲刺 · 准备起跑','三秒后起跑 · 按住 Shift 或冲刺键加速');
        get<HTMLButtonElement>('.wk-sprint-start').hidden=true;
        sprintChoices.forEach(button=>{button.disabled=true;});
        break;
    }
  }
  function startSnowFire(){
    if(activeQuest!=='snowball'||snowFireHeld)return;
    snowFireHeld=true;
    command('throw-snowball');
    nextSnowFireAt=performance.now()+260;
  }
  function stopSnowFire(){snowFireHeld=false;nextSnowFireAt=0;}
  function startRocketFire(){
    if(activeQuest!=='demolition'&&!freeWeaponArmed||rocketFireHeld)return;
    rocketFireHeld=true;
    command(activeQuest==='demolition'?'fire-rocket':'fire-free-weapon');
    nextRocketFireAt=performance.now()+demolitionFireInterval*1000;
  }
  function stopRocketFire(){rocketFireHeld=false;nextRocketFireAt=0;}
  /** 按住开火键期间按当前武器的射击节拍持续开火：只有真正射出子弹才排下一拍，避免冷却按帧递减时吞掉连射。
   *  破坏模式与自由持械共用此节拍器；自由持械各挑战（潜行/飞行/普通漫游）都依赖它。 */
  function pumpHeldFire(now:number){
    if(!rocketFireHeld||now<nextRocketFireAt)return;
    const fired=activeQuest==='demolition'?world()?.fireDemolition?.():world()?.fireFreeWeapon?.();
    nextRocketFireAt=fired?now+demolitionFireInterval*1000:now+12;
  }
  function startGatlingFire(){
    if(activeQuest!=='gatling'||gatlingFireHeld)return;
    gatlingFireHeld=true;command('fire-gatling');nextGatlingFireAt=performance.now()+GATLING_FIRE_INTERVAL*1000;
  }
  function stopGatlingFire(){gatlingFireHeld=false;nextGatlingFireAt=0;}
  root.addEventListener('click',event=>{
    const el=(event.target as HTMLElement).closest<HTMLElement>('[data-walk],[data-go],[data-quest],[data-vehicle],[data-flight-char]');
    if(!el)return;
    if(el.dataset.vehicle && vehicleKinds.includes(el.dataset.vehicle as VehicleKind)){
      chooseVehicle(el.dataset.vehicle as VehicleKind);
    }else if(el.dataset.flightChar){
      world()?.selectThiefFlightCharacter?.(el.dataset.flightChar);refocus();
    }else if(el.dataset.quest==='basketball'||el.dataset.quest==='courier'||el.dataset.quest==='snowball'||el.dataset.quest==='lunch'||el.dataset.quest==='sprint'||el.dataset.quest==='demolition'||el.dataset.quest==='gatling'||el.dataset.quest==='flight'||el.dataset.quest==='kart'||el.dataset.quest==='badminton'||el.dataset.quest==='referee'||el.dataset.quest==='football'){
      startQuest(el.dataset.quest);
    }else if(el.dataset.go){
      if(manual.open)manual.close();
      dialogue.hidden=true;
      travel(el.dataset.go);
    }else if(el.dataset.walk==='sprint-runner'){
      const lane=Number(el.dataset.runner);
      if(Number.isInteger(lane)&&lane>=0&&lane<sprintLaneNames.length){
        const selected=world()?.selectSprintRunner?.(lane);
        if(selected&&selected.phase!=='running'&&selected.phase!=='finished'){
          sprintChoices.forEach((button,index)=>button.classList.toggle('wk-sprint-selected',index===lane));
          if(selected.phase==='idle')showChallenge('百米冲刺 · 选择角色',`${sprintLaneNames[lane]} 已就位 · 准备好后点鸣枪开始`);
        }
      }
    }else if(el.dataset.walk==='throw-snowball'){
      // Pointer firing starts on pointerdown so holding the button can repeat.
      // Keep a detail=0 click for keyboard and assistive-technology activation.
      if((event as MouseEvent).detail===0)command('throw-snowball');
    }else if(el.dataset.walk==='fire-rocket'){
      if((event as MouseEvent).detail===0)command('fire-rocket');
    }else if(el.dataset.walk==='fire-gatling'){
      if((event as MouseEvent).detail===0)command('fire-gatling');
    }else if(el.dataset.walk==='fire-free-weapon'){
      if((event as MouseEvent).detail===0)command('fire-free-weapon');
    }else if(el.dataset.walk==='select-free-weapon'){
      const next=el.dataset.weapon;
      if(next==='rocket'||next==='gatling'){
        stopRocketFire();
        const state=world()?.setFreeWeapon?.(next);
        if(state)demolitionFireInterval=state.fireInterval;
      }
    }else if(el.dataset.walk==='select-demolition-weapon'){
      const next=el.dataset.weapon;
      if(next==='rocket'||next==='gatling'){
        stopRocketFire();
        const state=world()?.setDemolitionWeapon?.(next);
        if(state)demolitionFireInterval=state.fireInterval;
      }
    }else if(el.dataset.walk){
        command(el.dataset.walk);
    }
  },options);
  root.addEventListener('pointerdown',event=>{
    const target=(event.target as HTMLElement).closest<HTMLElement>('[data-walk]');
    if(target?.dataset.walk==='throw-snowball'){
      event.preventDefault();startSnowFire();
    }else if(target?.dataset.walk==='fire-rocket'){
      event.preventDefault();startRocketFire();
    }else if(target?.dataset.walk==='fire-gatling'){
      event.preventDefault();startGatlingFire();
    }else if(target?.dataset.walk==='fire-free-weapon'){
      event.preventDefault();startRocketFire();
    }else if(target?.dataset.walk==='sprint-boost'){
      event.preventDefault();world()?.setSprintBoost?.(true);
    }else if(event.button===0&&(event.target as HTMLElement).closest('#scene-host canvas')){
      if(activeQuest==='demolition')startRocketFire();
      else if(activeQuest==='gatling')startGatlingFire();
      else if(freeWeaponArmed)startRocketFire();
    }
  },options);
  window.addEventListener('pointerup',event=>{
    world()?.setSprintBoost?.(false);stopSnowFire();stopRocketFire();stopGatlingFire();
  },options);
  window.addEventListener('pointercancel',()=>{world()?.setSprintBoost?.(false);stopSnowFire();stopRocketFire();stopGatlingFire();},options);
  window.addEventListener('blur',()=>{world()?.setSprintBoost?.(false);stopSnowFire();stopRocketFire();stopGatlingFire();},options);
  window.addEventListener('keyup',event=>{
    if(event.code==='ShiftLeft'||event.code==='ShiftRight')world()?.setSprintBoost?.(false);
    if(event.code==='KeyX')stopSnowFire();
    if(event.code==='KeyJ'){stopRocketFire();stopGatlingFire();}
  },options);
  window.addEventListener('keydown',event=>{
    if(event.defaultPrevented||document.querySelector('dialog[open]')||event.ctrlKey||event.metaKey||event.altKey||event.isComposing)return;
    if(event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.matches('input,textarea,select')))return;
    if(activeMiniGame)return;
    if(event.code==='KeyF' && !event.repeat && root.dataset.navigation==='orbit' && world() && !root.classList.contains('shot-mode')){
      event.preventDefault();travel(root.dataset.selectedBuilding??'main-gate');toggleRide();return;
    }
    if(event.code==='KeyM' && !root.classList.contains('shot-mode')){
      event.preventDefault();if(!event.repeat)command('map');return;
    }
    if(root.dataset.navigation!=='walk')return;
    // 挥拳常驻可用：自由持械时按 P 会先收起武器再出拳；拆除挑战模式由 punchFriend 自行拦截。
    if(event.code==='KeyP'){event.preventDefault();if(!event.repeat)command('punch');return;}
    // B 随时拔出 / 收起两把武器；1 / 2 切换、J 开火在非模式状态下也生效。
    if(event.code==='KeyB'){event.preventDefault();if(!event.repeat)command('toggle-free-weapon');return;}
    if(freeWeaponArmed&&activeQuest!=='demolition'&&activeQuest!=='gatling'&&activeQuest!=='flight'&&activeQuest!=='sprint'){
      if(event.code==='KeyJ'){event.preventDefault();if(!event.repeat)startRocketFire();return;}
      if((event.code==='Digit1'||event.code==='Digit2')&&!event.repeat){
        event.preventDefault();stopRocketFire();
        const state=world()?.setFreeWeapon?.(event.code==='Digit1'?'rocket':'gatling');
        if(state)demolitionFireInterval=state.fireInterval;
        return;
      }
    }
    if(activeQuest==='sprint'&&(event.code==='ShiftLeft'||event.code==='ShiftRight')){
      event.preventDefault();world()?.setSprintBoost?.(true);return;
    }
    if(event.code==='Space' && latest?.riding)return;
    if(event.code==='KeyX'){
      event.preventDefault();if(!event.repeat)startSnowFire();return;
    }
    if(event.code==='KeyQ'&&latest?.activity==='cat'){
      event.preventDefault();if(!event.repeat)command('pet-cat');return;
    }
    if(activeQuest==='demolition'&&event.code==='KeyJ'){
      event.preventDefault();if(!event.repeat)startRocketFire();return;
    }
    if(activeQuest==='gatling'&&event.code==='KeyJ'){
      event.preventDefault();if(!event.repeat)startGatlingFire();return;
    }
    if(activeQuest==='demolition'&&(event.code==='Digit1'||event.code==='Digit2')){
      event.preventDefault();stopRocketFire();
      const state=world()?.setDemolitionWeapon?.(event.code==='Digit1'?'rocket':'gatling');
      if(state)demolitionFireInterval=state.fireInterval;
      return;
    }
    if(activeQuest==='flight'){
      if(event.code==='Space'){event.preventDefault();if(!event.repeat)command('flight-toggle');return;}
      if(event.code==='KeyG'){event.preventDefault();if(!event.repeat)command('flight-judge');return;}
      if(event.code==='KeyR'){event.preventDefault();if(!event.repeat)command('flight-reset');return;}
      if(event.code==='Digit1'||event.code==='Digit2'||event.code==='Digit3'){
        event.preventDefault();if(!event.repeat)world()?.selectThiefFlightCharacter?.(['afei','xiaolin','laozhou'][Number(event.code.slice(-1))-1]);
        return;
      }
    }
    const digits:Record<string,string>={Digit1:'vehicle-scooter',Digit2:'vehicle-bicycle',Digit3:'vehicle-car'};
    if(digits[event.code]){
      event.preventDefault();if(!event.repeat)command(digits[event.code]);return;
    }
    const keys:Record<string,string>={KeyV:'view',Space:'jump',KeyE:'use',KeyF:'ride',KeyG:'dorm-027',KeyR:'reload-snowballs',KeyT:'cat-treat',KeyC:'call-shuttle'};
    const cmd=keys[event.code];
    if(cmd && !(event.code==='Space' && document.activeElement?.tagName==='BUTTON')){
      event.preventDefault(); if(!event.repeat)command(cmd);
    }
  },options);
  root.querySelectorAll('dialog.wk-modal').forEach(dialog=>dialog.addEventListener('close',refocus,options));
  function updateFlightHud(view:WalkStatus['thiefFlight']){
    if(!view?.active)return;
    const ch=view.selected;
    if(!ch)return;
    const worldDef=view.world;
    flightTag.textContent=ch.stateLabel;
    flightTag.dataset.phase=ch.flight;
    flightTag.classList.toggle('is-forced',ch.forcedLanding);
    flightBasis.textContent=ch.carriesTakeout
      ? ch.takeoutIsStolen?'携带赃物外卖 → 判定为偷外卖者':'携带合法订单外卖 → 不是偷外卖者'
      : '没有携带外卖 → 不是偷外卖者';
    flightAbility.textContent=ch.judgedThief?'可飞行':'不可飞行';
    flightAbility.classList.toggle('good',ch.judgedThief);
    flightAbility.classList.toggle('bad',!ch.judgedThief);
    flightAltFill.style.width=`${Math.min(100,ch.altitude/worldDef.maxAltitude*100).toFixed(1)}%`;
    flightAlt.textContent=`${ch.altitude.toFixed(1)} / ${worldDef.cruiseAltitude.toFixed(1)}m`;
    flightPos.textContent=`x ${ch.x.toFixed(1)} · z ${ch.z.toFixed(1)}`;
    const radius=ch.flight==='flying'?worldDef.airRadius:worldDef.groundRadius;
    const edges=[['西',ch.x-worldDef.minX],['东',worldDef.maxX-ch.x],['北',ch.z-worldDef.minZ],['南',worldDef.maxZ-ch.z]]
      .sort((a,b)=>Number(a[1])-Number(b[1]))[0];
    flightBoundary.textContent=`距${edges[0]}边界 ${Math.max(0,Number(edges[1])-radius).toFixed(1)}m`;
    flightCheck.textContent=`自检 ${view.selfChecks.passed}/${view.selfChecks.total} ${view.selfChecks.passed===view.selfChecks.total?'通过':'失败'}`;
    flightCheck.classList.toggle('is-ok',view.selfChecks.passed===view.selfChecks.total);
    flightTabs.forEach(tab=>{
      const item=view.characters.find(c=>c.id===tab.dataset.flightChar);
      tab.classList.toggle('is-selected',item?.id===ch.id);
      tab.classList.toggle('is-thief',!!item?.judgedThief);
      tab.setAttribute('aria-selected',String(item?.id===ch.id));
    });
    root.querySelectorAll<HTMLElement>('#wk-flight-flow [data-phase]').forEach(span=>{
      const on=span.dataset.phase===ch.flight;
      span.classList.toggle('is-current',on);
      span.classList.toggle('is-forced',on&&ch.forcedLanding);
    });
    let label='起飞 <kbd>空格</kbd>',cls='';
    if(ch.flight==='takeoff'){label='起飞中…';cls='is-busy';}
    else if(ch.flight==='flying'){label='降落 <kbd>空格</kbd>';cls='is-landing';}
    else if(ch.flight==='landing'){label=ch.forcedLanding?'迫降中…':'降落中…';cls=ch.forcedLanding?'is-busy is-forced':'is-busy';}
    else if(!ch.judgedThief)cls='is-locked';
    if(flightToggle.dataset.label!==label){flightToggle.innerHTML=label;flightToggle.dataset.label=label;}
    flightToggle.className=cls;
    flightToggle.setAttribute('aria-disabled',String(ch.flight!=='grounded'&&ch.flight!=='flying'));
    const judgeLabel=ch.judgedThief?(ch.kind==='courier'?'恢复合法订单 · 撤销判定':'归还外卖 · 撤销判定'):'改判为偷外卖者（演示）';
    if(flightJudge.textContent!==judgeLabel+' G')flightJudge.textContent=judgeLabel;
    flightJudge.dataset.mode=ch.judgedThief?'clear':'make';
    if(ch.flight==='takeoff')flightMessage.textContent='起飞中：0.55 秒升到 2.6m，过渡期间不能水平移动。';
    else if(ch.flight==='flying')flightMessage.textContent='飞行中：WASD 空中移动，可越过 1.25m 矮围栏，再按空格降落。';
    else if(ch.flight==='landing')flightMessage.textContent=ch.forcedLanding?'迫降中：判定已被撤销，飞行能力收回，落地后不能起飞。':'降落中：0.5 秒平稳落地，可飞到外卖架光圈内触发潜行成功。';
    else flightMessage.textContent=ch.judgedThief
      ?'在地面：按空格起飞；走向矮围栏会被挡住，飞越后在东侧外卖架降落即潜行成功。'
      :'在地面：未偷外卖，按空格会被拒绝；按 G 改判为偷外卖者后可亲自验证飞行。';
    const last=view.events[view.events.length-1];
    if(last)showFlightToast(last.text,last.tone);
    if(last?.type==='stash'&&!questResult)questResult=`潜行成功 · ${ch.name} 飞越矮围栏并把外卖藏进外卖架 · 规则自检 ${view.selfChecks.passed}/${view.selfChecks.total} 通过`;
  }
  const libraryCard=get<HTMLElement>('#wk-library');
  const libraryZone=get<HTMLElement>('#wk-library-zone');
  const libraryState=get<HTMLElement>('#wk-library-status');
  const libraryBadge=get<HTMLElement>('#wk-library-state');
  let lastLibraryZone='', lastLibraryBadge='', lastLibraryMinute=-1;
  const gymCard=get<HTMLElement>('#wk-gym'), gymZone=get<HTMLElement>('#wk-gym-zone');
  let lastGymZone='';
  /** 体育馆导览卡：进入一层室内（或站到正门前）时显示当前所在区域。 */
  function updateGymCard(s:WalkStatus){
    const zone=gymZoneAt(s.x,s.z);
    const nearDoor=Math.hypot(s.x+352.5,s.z-209.1)<9;
    const show=zone!==null||nearDoor;
    if(gymCard.hidden===show)gymCard.hidden=!show;
    if(!show)return;
    const label=zone??'正门 · 门厅外';
    if(label!==lastGymZone){lastGymZone=label;gymZone.textContent=label;}
  }
  function updateLibraryCard(s:WalkStatus){
    const zone=libraryZoneAt(s.x,s.z);
    const nearEntrance=Math.hypot(s.x-137.5,s.z+125)<10.5;
    const show=zone!==null||nearEntrance;
    if(libraryCard.hidden===show)libraryCard.hidden=!show;
    if(!show)return;
    const label=zone?LIBRARY_ZONE_LABELS[zone]:'正门 · 玻璃门厅';
    if(label!==lastLibraryZone){lastLibraryZone=label;libraryZone.textContent=label;}
    const minute=Math.floor(Date.now()/30000);
    if(minute!==lastLibraryMinute){
      lastLibraryMinute=minute;
      const state=libraryOpenState();
      if(state.label!==lastLibraryBadge){
        lastLibraryBadge=state.label;
        libraryBadge.textContent=state.label;
        libraryState.textContent=state.detail;
        libraryCard.dataset.open=String(state.open);
      }
    }
  }
  const teachingCard=get<HTMLElement>('#wk-teaching');
  const teachingName=get('#wk-teaching-name'), teachingMeta=get('#wk-teaching-meta'), teachingBadge=get('#wk-teaching-badge');
  const teachingZone=get('#wk-teaching-zone'), teachingSource=get('#wk-teaching-source');
  const teachingDesc=get('#wk-teaching-desc'), teachingTips=get('#wk-teaching-tips');
  let lastTeachingKey='';
  /** 教学楼导览卡：走进 P1 / P3 / P4 教室或大厅时显示所在房间的座位、布局与参考照片。 */
  function updateTeachingCard(s:WalkStatus){
    const zone=teachingZoneAt(s.x,s.z);
    const show=zone!==null;
    if(teachingCard.hidden===show)teachingCard.hidden=!show;
    if(!show||zone===lastTeachingKey)return;
    lastTeachingKey=zone;
    if(zone==='hall'){
      teachingName.textContent='教学楼 · 一层大厅';
      teachingMeta.textContent='P1 / P3 / P4 三间教室的换乘大厅 · 东门面向中庭';
      teachingBadge.textContent=`${TOTAL_CLASSROOM_SEATS} 座`;
      teachingZone.textContent='一层大厅 · 东门门厅';
      teachingSource.textContent='导览立牌 · 三间教室灯箱';
      teachingDesc.textContent='北侧门洞直通 P1 小教室；沿东侧走廊五级楼梯上到 P3 后区平台；出东门沿中庭东侧的室外台阶可到东翼 P4 大阶梯教室的抬高入口。';
      teachingTips.innerHTML=CLASSROOM_IDS.map(id=>`<li>${CLASSROOMS[id].name} · ${CLASSROOMS[id].seats} 座</li>`).join('');
      return;
    }
    const c=CLASSROOMS[zone];
    teachingName.textContent=c.name;
    teachingMeta.textContent=`${c.kind} · ${c.layout}`;
    teachingBadge.textContent=`${c.seats} 座`;
    teachingZone.textContent=zone==='p1'?'西翼中段 · 大厅北侧':zone==='p3'?'西翼北段 · 后区经楼梯进入':'东翼 · 后区抬高近 P4 入口';
    teachingSource.textContent=c.sourceNote;
    teachingDesc.textContent=c.description;
    teachingTips.innerHTML=c.tags.map(tag=>`<li>${tag}</li>`).join('');
  }
  /** 命中提示：在准星附近弹出伤害 / 击倒与目标名称，1.3 秒后收起。 */
  function showCombatPop(event:CombatEvent){
    window.clearTimeout(combatPopTimer);
    const sourceLabel=event.source==='fist'?'拳头':event.source==='rocket'?'火箭发射器':'加特林';
    combatDamage.textContent=event.knockedDown?'击倒':`-${Math.max(0,event.damage)}`;
    combatName.textContent=`${event.name} · ${event.roleLabel}`;
    combatDetail.textContent=event.knockedDown
      ?`${sourceLabel}命中 · 倒地`
      :`${sourceLabel}命中 · 剩余 ${Math.max(0,event.hp)}/${event.maxHp}`;
    combatPop.dataset.source=event.source;
    combatPop.dataset.tone=event.knockedDown?'down':'hit';
    combatPop.hidden=false;
    combatPop.classList.remove('is-pop');void combatPop.offsetWidth;combatPop.classList.add('is-pop');
    combatPopTimer=window.setTimeout(()=>{combatPop.hidden=true;},1300);
  }
  /** 校园人流 / 课程表卡片：当前时段、人流强度条、各角色人数与身边最近的目标。 */
  function updateCrowdHud(s:WalkStatus){
    const view=s.crowd;
    if(!view){crowdHud.hidden=true;return;}
    crowdHud.hidden=false;
    const sc=view.schedule,nearby=view.nearby;
    const intensity=Math.max(0,Math.min(1,sc.intensity));
    const pct=Math.round(intensity*100);
    const key=[sc.id,sc.label,sc.period,sc.clock,sc.summary,sc.active.classmates,sc.active.pedestrians,sc.active.staff,
      sc.active.total,sc.target.total,pct].join('|');
    if(key!==crowdCache){
      crowdCache=key;
      crowdHud.dataset.phase=sc.id;
      crowdHud.dataset.level=pct>=80?'peak':pct>=35?'busy':'calm';
      if(crowdPhase.textContent!==sc.label)crowdPhase.textContent=sc.label;
      if(crowdClock.textContent!==sc.clock)crowdClock.textContent=sc.clock;
      if(crowdPeriod.textContent!==sc.period)crowdPeriod.textContent=sc.period;
      if(crowdSummary.textContent!==sc.summary)crowdSummary.textContent=sc.summary;
      crowdFill.style.width=`${pct}%`;
      crowdMeter.setAttribute('aria-valuenow',String(pct));
      crowdMeter.setAttribute('aria-valuetext',`人流强度 ${pct}% · ${sc.active.total}/${sc.target.total} 人`);
      crowdActive.textContent=String(sc.active.total);
      crowdTarget.textContent=String(sc.target.total);
      crowdRoles.textContent=`同学 ${sc.active.classmates} · 行人 ${sc.active.pedestrians} · 教职工 ${sc.active.staff}`;
    }
    const half=Math.round(nearby?nearby.distance*2:0)/2;
    const nearKey=nearby
      ?[nearby.id,nearby.name,nearby.roleLabel,nearby.hp,nearby.maxHp,nearby.downed,Math.ceil(nearby.downLeft),nearby.canPunch,half].join('|')
      :'';
    if(nearKey!==crowdNearbyCache){
      crowdNearbyCache=nearKey;
      crowdNearby.hidden=!nearby;
      if(nearby){
        crowdName.textContent=nearby.name;
        crowdRole.textContent=nearby.roleLabel;
        crowdHud.dataset.role=nearby.role;
        crowdDist.textContent=`${half.toFixed(1)} m`;
        crowdHp.innerHTML=Array.from({length:nearby.maxHp},(_,i)=>`<i class="${nearby.downed?'is-down':i<nearby.hp?'is-full':''}"></i>`).join('');
        crowdHint.textContent=nearby.downed
          ?`已倒地 · ${Math.max(0,Math.ceil(nearby.downLeft))} 秒后起身恢复`
          :nearby.canPunch?`在挥拳范围内 · 按 P 挥拳（共 ${nearby.maxHp} 下击倒）`
          :'走近后按 P 挥拳，或按 B 拔武器 J 开火';
        crowdNearby.dataset.ready=String(!!nearby.canPunch&&!nearby.downed);
        crowdNearby.dataset.downed=String(!!nearby.downed);
      }else{
        delete crowdHud.dataset.role;
        crowdNearby.dataset.ready='false';
        crowdNearby.dataset.downed='false';
      }
    }
  }
  function updateMergeHud(s:WalkStatus){
    const on=activeQuest==='lunch'&&s.lunchTheft.flightEnabled;
    mergeHud.hidden=!on;
    if(!on)return;
    const st=s.lunchTheft;
    const label=st.thiefFlight==='grounded'?'地面':st.thiefFlight==='takeoff'?'起飞中'
      :st.thiefFlight==='flying'?'飞行中':st.thiefDowned?'迫降中':'降落中';
    mergeTag.textContent=label;
    mergeTag.dataset.phase=st.thiefFlight;
    mergeTag.classList.toggle('is-down',st.thiefDowned);
    mergeAltFill.style.width=`${Math.min(100,st.thiefAltitude/2.6*100).toFixed(1)}%`;
    mergeAlt.textContent=`${st.thiefAltitude.toFixed(1)} / 2.6m`;
    const hpRatio=st.thiefMaxHp?st.thiefHp/st.thiefMaxHp:1;
    mergeHpFill.style.width=`${(hpRatio*100).toFixed(1)}%`;
    mergeHp.textContent=`${st.thiefHp} / ${st.thiefMaxHp}`;
    mergeHpFill.classList.toggle('is-low',st.thiefHp<=1);
    mergeMessage.textContent=st.thiefDowned
      ?(st.thiefFlight==='landing'?'迫降中！落地后靠近按 E 抓住偷外卖的人':`已落地！靠近按 E 抓住偷外卖的人，订单尾号 ${lunchOrder.tail}`)
      :st.thiefFlight==='flying'||st.thiefFlight==='takeoff'
        ?'偷外卖的人已起飞：按 B 拔出武器、J 开火削减飞行稳定度，1 / 2 换武器'
        :st.phase==='chasing'?'小偷准备起飞！按 B 直接拔出火箭发射器或加特林'
        :'外卖送到架子后，被判定为偷外卖者的角色会起飞';
  }
  function update(s:WalkStatus){
    campusMap.update(s);
    lifeUI.update(s.activity,s.x,s.z);
    // 只有值变化才写 DOM：这些属性 / class 命中的是 [data-...] 与 [aria-pressed] 选择器，
    // 每帧重复赋值会让整棵 .experience 子树反复失效样式，切换武器那一帧尤其明显。
    const weaponArmed=String(s.demolition.armed);
    if(root.dataset.weaponArmed!==weaponArmed)root.dataset.weaponArmed=weaponArmed;
    // 挥拳按钮常驻：只有拆除挑战（非自由持械）或骑行时隐藏；自由持械按 P 会先收起武器再出拳。
    const punchBlocked=s.demolition.armed&&!s.demolition.freeCarry;
    if(punchButton.hidden!==(punchBlocked||s.riding))punchButton.hidden=punchBlocked||s.riding;
    const punchReady=!!s.crowd.nearby?.canPunch&&!s.crowd.nearby.downed;
    if(punchButton.classList.contains('is-ready')!==punchReady)punchButton.classList.toggle('is-ready',punchReady);
    const punchTitle=punchBlocked?'校园破坏挑战进行中，无法挥拳':'挥拳攻击附近同学 / 行人 / NPC（P）';
    if(punchButton.title!==punchTitle)punchButton.title=punchTitle;
    if(s.combatEvents?.length)showCombatPop(s.combatEvents[s.combatEvents.length-1]);
    // 两把武器常驻可用：HUD 与工具栏按钮跟随自由持械状态，不依赖任何模式选择。
    freeWeaponArmed=!!s.demolition.freeCarry;
    const pressed=String(freeWeaponArmed);
    if(weaponToggle.getAttribute('aria-pressed')!==pressed)weaponToggle.setAttribute('aria-pressed',pressed);
    if(weaponToggle.classList.contains('is-armed')!==freeWeaponArmed)weaponToggle.classList.toggle('is-armed',freeWeaponArmed);
    const toolLabel=freeWeaponArmed?'收起武器':'拔出武器';
    if(weaponLabel.textContent!==toolLabel)weaponLabel.textContent=toolLabel;
    const toggleTitle=freeWeaponArmed?'收起武器 B':'直接拔出两把武器 B';
    if(weaponToggle.title!==toggleTitle)weaponToggle.title=toggleTitle;
    const freeHudHidden=!freeWeaponArmed||activeQuest==='demolition'||activeQuest==='gatling';
    if(freeWeaponHud.hidden!==freeHudHidden)freeWeaponHud.hidden=freeHudHidden;
    if(freeWeaponArmed){
      demolitionFireInterval=s.demolition.fireInterval;
      if(freeWeaponMessage.textContent!==s.demolition.message)freeWeaponMessage.textContent=s.demolition.message;
      freeWeaponButtons.forEach(button=>{
        const selected=button.dataset.weapon===s.demolition.weapon;
        const value=String(selected);
        if(button.getAttribute('aria-pressed')!==value)button.setAttribute('aria-pressed',value);
        if(button.classList.contains('is-selected')!==selected)button.classList.toggle('is-selected',selected);
      });
      const fireLabel=s.demolition.weapon==='gatling'?'连射':'开火';
      if(freeWeaponFire.querySelector('span')!.textContent!==fireLabel)freeWeaponFire.querySelector('span')!.textContent=fireLabel;
      if(s.demolition.hits!==lastFreeHits){
        // 自由持械命中也给出镜头与 HUD 的受力反馈，命中判定不再是"只有黑印"。
        if(s.demolition.hits>lastFreeHits){
          window.clearTimeout(demolitionShakeTimer);
          root.classList.remove('wk-demolition-impact');void root.offsetWidth;root.classList.add('wk-demolition-impact');
          demolitionShakeTimer=window.setTimeout(()=>root.classList.remove('wk-demolition-impact'),220);
        }
        lastFreeHits=s.demolition.hits;
      }
      if(rocketFireHeld&&activeQuest!=='demolition')pumpHeldFire(performance.now());
    }else{
      lastFreeHits=0;
    }
    updateMergeHud(s);
    updateCrowdHud(s);
    updateLibraryCard(s);
    updateGymCard(s);
    updateTeachingCard(s);
    const shuttleState=s.shuttle;
    if(shuttleState){
      const aboard=shuttleState.aboard;
      const called=!!shuttleState.called&&!aboard;
      const waiting=called&&!!shuttleState.waiting;
      const eta=shuttleState.eta??0;
      const fleet=shuttleState.fleet;
      shuttleNote.hidden=!(aboard||called||s.activity==='shuttle'||shuttleState.near);
      const note=aboard
        ?`校园摆渡车 · ${shuttleState.phase==='dwelling'||shuttleState.phase==='alighting'?'到站 '+shuttleState.nextStop:'开往 '+shuttleState.nextStop} · ${shuttleState.speedKmh} km/h · 按 E 下一站下车`
        :called
        ?(waiting?`${shuttleState.message} · 还可等 ${eta}s`:`${shuttleState.message} · 约 ${eta}s 到站${fleet?` · 车队 ${fleet.total} 辆（${fleet.cruising} 辆巡游中）`:''}`)
        :shuttleState.message;
      if(!shuttleNote.hidden&&shuttleNote.textContent!==note)shuttleNote.textContent=note;
      if(shuttleState.dropAt&&lastShuttleDrop!==shuttleState.dropAt){lastShuttleDrop=shuttleState.dropAt;travel(shuttleState.dropAt);}
      if(!aboard)lastShuttleDrop='';
      callButton.hidden=!!s.riding||aboard||!!shuttleState.animating;
      callButton.setAttribute('aria-pressed',String(called));
      callButton.classList.toggle('is-calling',called&&!waiting);
      callButton.classList.toggle('is-waiting',waiting);
      const callText=called?(waiting?`已到站 ${eta}s`:`赶来中 ${eta}s`):'呼叫摆渡车';
      if(callText!==callLabelText){callLabelText=callText;callLabel.textContent=callText;}
      callButton.style.setProperty('--wk-call-left',String(waiting?Math.min(1,eta/60):0));
      callButton.title=called
        ?(waiting?'摆渡车已在站点等你 · 走近车门按 E 上车':`摆渡车正赶来 · 约 ${eta} 秒到站`)
        :'呼叫摆渡车：最近的一辆会开到你所在站点（C）';
    }
    if(s.catId)catGuide.markSeen(s.catId);
    const nearbyCat=get<HTMLButtonElement>('.wk-nearby-cat');
    const nearbyName=campusCatName(s.catId);
    nearbyCat.hidden=!nearbyName;
    nearbyCat.innerHTML=nearbyName?`${icon('paw')}遇见 ${nearbyName} · 查看` : '';
    const nearest=nearestWalkPlace(s.x,s.z);
    if(nearest.distance<16&&!seen.has(nearest.place.id)){
      seen.add(nearest.place.id); progress.textContent=seen.size+'/'+walkPlaces.length;
    }
    const zone=teachingZoneAt(s.x,s.z);
    const hereKey=zone?(zone==='hall'?TEACHING_HALL_STOP:'teaching-'+zone):nearest.place.id;
    const hereName=zone?(zone==='hall'?'教学楼 · 大厅':CLASSROOMS[zone].name):nearest.place.name;
    if(hereKey!==activePlace){activePlace=hereKey;current.textContent=hereName;}
    if(arenaEntry){
      const atCourt=nearest.place.id==='badminton-court'&&nearest.distance<22;
      const atStadium=nearest.place.id==='stadium'&&nearest.distance<40;
      const arena=atCourt?'court':atStadium?'stadium':'';
      if(arena&&arenaEntry.dataset.arena!==arena){
        arenaEntry.dataset.arena=arena;
        if(arena==='stadium'){
          arenaEntry.dataset.quest='kart';
          arenaEntry.innerHTML=`${icon('flag')}<span>卡丁车 · 5 圈道具赛</span><small>6 车 + PIT</small>`;
        }else{
          arenaEntry.dataset.quest='badminton';
          arenaEntry.innerHTML=`${icon('flag')}<span>进入 3D 羽毛球对战</span><small>完整版</small>`;
        }
      }
      arenaEntry.hidden=!(!!arena&&root.dataset.navigation==='walk'&&!activeMiniGame&&!activeQuest&&!document.querySelector('dialog[open]')&&!world()?.riding);
    }
    if(dormEntry){
      const canEnter=root.dataset.navigation==='walk'&&!activeMiniGame&&!activeQuest&&!document.querySelector('dialog[open]')&&!s.riding&&!dorm027Overlay.isOpen;
      dormEntry.hidden=!(canEnter&&dorm027Near(s.x,s.z));
    }
    if(lastFirst!==s.firstPerson){view.textContent=s.firstPerson?'跟随视角':'第一人称';lastFirst=s.firstPerson;}
    if(!latest||latest.riding!==s.riding||latest.vehicle!==s.vehicle){
      const active=s.riding, kind=s.vehicle??'scooter', spec=vehicleSpecs[kind];
      const mountLabel=kind==='car'?'驾驶汽车':kind==='bicycle'?'骑上自行车':'骑上电动车';
      root.dataset.riding=String(active);
      root.dataset.vehicle=kind;
      rideButton.setAttribute('aria-pressed',String(active));
      rideButton.title=active?'下车 F':mountLabel+' F';
      const label=active?'下车':mountLabel;
      if(label!==rideLabelText){rideLabelText=label;rideLabel.textContent=label;}
      if(kind!==rideIconKind){rideIconKind=kind;rideIcon.innerHTML=icon(spec.icon);}
      for(const button of vehicleButtons){
        const on=button.dataset.vehicle===kind;
        button.setAttribute('aria-pressed',String(on));
        button.title=(active&&on?'正在使用 ':'选择 ')+vehicleSpecs[button.dataset.vehicle as VehicleKind].name
          +`（${vehicleSpecs[button.dataset.vehicle as VehicleKind].key}）`;
      }
      jump.hidden=active;brake.hidden=speed.hidden=!active;
      get('#wk-keys').innerHTML=(active
        ?'<b>W / S</b> 前进 / 倒车 <b>A / D</b> 转向 <b>Shift</b> 加速 <b>空格</b> 刹车 <b>1 / 2 / 3</b> 换载具'
        :'<b>WASD</b> 移动 <b>Shift</b> 奔跑 <b>空格</b> 跳跃 <b>P</b> 挥拳 <b>T</b> 猫条 <b>B</b> 武器 <b>1 / 2 / 3</b> 选载具 <b>F</b> 上车')+' <b>C</b> 摆渡车 <b>V</b> 视角 <b>M</b> 地图';
    }
    {
      const treat=s.catTreat ?? {active:false,timeLeft:0,duration:16,lured:0,arrived:0};
      treatButton.hidden=s.riding;
      treatButton.classList.toggle('is-active',treat.active);
      treatButton.classList.toggle('is-calling',treat.active&&treat.lured>0);
      treatButton.setAttribute('aria-pressed',String(treat.active));
      const left=treat.active&&treat.duration>0?Math.max(0,Math.min(1,treat.timeLeft/treat.duration)):1;
      treatMeter.style.transform=`scaleX(${left.toFixed(3)})`;
      const seconds=treat.active?Math.max(0,Math.ceil(treat.timeLeft)):0;
      const text=!treat.active?'猫条'
        :treat.arrived>0?`${treat.arrived} 只开舔`
        :treat.lured>0?`${treat.lured} 只赶来 ${seconds}s`
        :`摇一摇 ${seconds}s`;
      if(text!==treatLabelText){treatLabelText=text;treatLabel.textContent=text;}
      if(treat.active&&treat.arrived>lastTreatArrived)playCatMeow();
      lastTreatArrived=treat.active?treat.arrived:0;
    }
    if(s.riding && (!latest?.riding||latest.speedKmh!==s.speedKmh||latest.braking!==s.braking)){
      kmh.textContent=String(Math.abs(s.speedKmh));
      gear.textContent=s.braking?'刹车':s.speedKmh<0?'倒车':s.speedKmh?(s.vehicle==='car'?'驾驶':'骑行'):'驻车';
      gear.classList.toggle('braking',s.braking);
    }
    if(!latest||latest.activity!==s.activity||latest.riding!==s.riding||latest.catId!==s.catId||latest.shuttle?.aboard!==s.shuttle?.aboard){
      activity.hidden=!s.activity;ball.hidden=!['penalty','basketball'].includes(s.activity??'')||s.riding;
      activity.dataset.activity=s.activity??'';
      petAction.hidden=s.activity!=='cat';
      if(s.activity==='penalty'||s.activity==='basketball')ball.dataset.game=s.activity;
      dialogue.hidden=true;
      if(s.activity) action.textContent=(s.riding
        ?{welcome:'下车打招呼',vending:'下车买东西',penalty:'下车射门',basketball:'下车投篮',cat:'下车喂猫咪',security:'下车打招呼','lunch-rack':'下车等外卖',thief:'下车追人',friend:'下车交谈',shuttle:'下车乘摆渡车',christmas:'下车摇圣诞礼物','life-tea':'下车点单','life-fruit':'下车买水果','life-noodle':'下车点一碗','life-stage':'下车开唱','gym-enter':'下车进场','gym-exit':'下车离场'}[s.activity]
        :{welcome:'和学长学姐打招呼',vending:'使用售卖机',penalty:'射门',basketball:'投篮',cat:`给${campusCatName(s.catId)??'猫咪'}喂食`,security:'和保安打招呼','lunch-rack':'查看外卖架',thief:'抓住小偷',friend:'和好友交谈',shuttle:'乘坐摆渡车',christmas:'摇落圣诞礼物','life-tea':'工夫茶铺 · 点单','life-fruit':'甘草水果车 · 买一杯','life-noodle':'潮味粿条 · 来一碗','life-stage':'草坪音乐角 · 开唱','gym-enter':'进入体育馆（室内）','gym-exit':'走出体育馆'}[s.activity])??'';
      if(s.activity==='shuttle'&&s.shuttle?.aboard)action.textContent='下一站下车';
    }
    if(s.activity==='penalty'){
      const p=s.penalty;
      if(latest?.activity!=='penalty'||p.shots!==latest.penalty.shots||p.message!==latest.penalty.message){
        get('#wk-score').textContent=`进球 ${p.goals} / ${p.shots}`;
        get('#wk-result').textContent=p.message||'指针到绿色时射门';
      }
      meter.style.left=p.power*100+'%';
    }
    if(s.activity==='basketball'&&s.basketball){
      const b=s.basketball;
      const previous=latest?.activity==='basketball'?latest.basketball:null;
      if(!previous||b.shots!==previous.shots||b.baskets!==previous.baskets||b.message!==previous.message||b.streak!==previous.streak||b.perfect!==previous.perfect){
        get('#wk-score').textContent=`命中 ${b.baskets} / ${b.shots}`;
        get('#wk-result').textContent=b.message||'指针进入金色区域时完美出手';
        get('#wk-combo').textContent=`连击 ×${b.streak}`;
        get('#wk-perfect').textContent=`完美 ×${b.perfect}`;
      }
      // 出手、擦筐打铁、普通进球、空心球分别给一段合成音效。
      if(previous&&b.shots>0&&b.shots>=previous.shots){
        if(b.shots>previous.shots)playBasketballCue('release');
        else if(b.message!==previous.message){
          if(b.baskets>previous.baskets)playBasketballCue(b.message.includes('完美')?'perfect':'swish');
          else if(previous.message==='出手了！')playBasketballCue('rim');
        }
      }
      meter.style.left=b.power*100+'%';
      if(ball.dataset.zone!==b.zone){
        ball.dataset.zone=b.zone;
        get('#wk-zone').textContent={short:'力度偏小',good:'绿色命中区',perfect:'完美力度',long:'力度偏大'}[b.zone];
      }
    }
    if(activeQuest==='basketball'&&!questResult&&s.basketball&&s.basketball.shots>=5&&!s.basketball.shooting){
      const b=s.basketball;
      endChallenge(b.baskets>=3
        ?`挑战完成 · 命中 ${b.baskets} 球 · 完美 ${b.perfect} 次 · 最高连击 ×${b.bestStreak}`
        :`挑战结束 · 命中 ${b.baskets} 球，再练几次就能过关`);
    }
    if(activeQuest==='courier'){
      const state=courier.update(performance.now()/1000,{...s,riding:s.riding&&(s.vehicle??'scooter')==='scooter'&&!document.querySelector('dialog[open]')});
      if(state.phase==='success')endChallenge(`挑战完成 · ${state.total-1} 站全部送达 · 用时 ${state.elapsed.toFixed(1)} 秒 · 本次最佳 ${state.record?.toFixed(1)??'--'} 秒`);
      else if(state.phase==='failed')endChallenge(state.message||'挑战结束 · 超时未完成');
      else if(state.phase==='idle')showChallenge('校园配送','在第一饭堂附近骑上电动车开始计时');
      else showChallenge(`校园配送 · ${Math.max(0,Math.min(state.total-1,state.checkpoint-1))}/${state.total-1}`,`${Math.ceil(state.timeLeft)} 秒 · ${state.message}`);
    }
    if(activeQuest==='lunch'){
      const state=s.lunchTheft;
      if(state.phase==='caught'&&!questResult)endChallenge(`挑战完成 · 击落并抓住会飞的小偷，订单 ${lunchOrder.tail} 已找回`);
      else if(state.phase==='escaped'&&!questResult)endChallenge('挑战结束 · 小偷飞走了，外卖没能追回来');
      else if(state.phase==='delivery')showChallenge('午饭配送中 · '+lunchOrder.dorm,`订单尾号 ${lunchOrder.tail} · ${lunchOrder.meal} · 送餐员正在放餐`);
      else if(state.phase==='waiting')showChallenge('外卖已放到餐架',`订单尾号 ${lunchOrder.tail} · 留意附近动静`);
      else if(state.phase==='stealing')showChallenge('有人正在偷外卖！','判定为偷外卖者后他会起飞，按 B 先拔出武器');
      else if(state.phase==='chasing')showChallenge(`追捕会飞的小偷 · ${Math.ceil(state.timeLeft)} 秒`,
        state.flightEnabled?`${state.message} · 高度 ${state.thiefAltitude.toFixed(1)}m · 稳定度 ${state.thiefHp}/${state.thiefMaxHp}`:state.message);
    }
    if(activeQuest==='sprint'){
      const race=s.sprint;
      sprintTools.hidden=false;
      sprintChoices.forEach((button,index)=>button.classList.toggle('wk-sprint-selected',index===race.playerLane));
      get<HTMLButtonElement>('.wk-sprint-start').hidden=race.phase!=='idle';
      sprintChoices.forEach(button=>{button.disabled=race.phase==='running'||race.phase==='finished';});
      sprintMeter.style.setProperty('--sprint-energy',`${race.stamina}%`);
      sprintButton.disabled=race.phase!=='running'||race.stamina<=0;
      if(race.phase==='idle')showChallenge('百米冲刺 · 选择角色','六名视频角色已在起跑线 · 选好后点鸣枪开始');
      else if(race.phase==='countdown')showChallenge('百米冲刺 · 准备起跑',`${Math.max(1,Math.ceil(race.countdown))} · 按住 Shift 或长按冲刺键`);
      else if(race.phase==='running')showChallenge('百米冲刺',`${Math.floor(race.distances[race.playerLane])} / 100 米 · 体力 ${Math.ceil(race.stamina)}% · 冲线中`);
      else if(race.phase==='finished'&&!questResult){
        const winnerIndex=sprintRunnerIds.indexOf(race.winner??'player');
        const winner=winnerIndex===0?'你':sprintLaneNames[winnerIndex];
        const ownTime=race.times[race.playerLane]?.toFixed(2)??'--';
        endChallenge(`挑战完成 · ${winner}夺得第一 · 你的成绩 ${ownTime} 秒`);
      }
    }
    if(activeQuest==='snowball'){
      const game=s.snowball;
      snowHud.hidden=false;snowThrow.hidden=false;snowLoadout.hidden=false;challenge.hidden=true;
      const now=performance.now();
      if(snowFireHeld&&now>=nextSnowFireAt){
        command('throw-snowball');
        nextSnowFireAt=now+260;
      }
      get('#wk-snow-blue').textContent=String(game.blue);
      get('#wk-snow-orange').textContent=String(game.orange);
      const seconds=Math.max(0,Math.ceil(game.timeLeft));
      get('#wk-snow-time').textContent=`${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
      if(lastSnowAmmo!==game.ammo||lastSnowReload!==game.reloading){
        snowAmmo.innerHTML=Array.from({length:5},(_,i)=>`<i class="${i<game.ammo?'wk-snow-full':''}"></i>`).join('');
        get('#wk-snow-ammo-count').textContent=`${game.ammo} / 5`;
        lastSnowAmmo=game.ammo;lastSnowReload=game.reloading;
      }
      if(game.blue!==lastSnowBlue||game.orange!==lastSnowOrange){
        window.clearTimeout(snowToastTimer);
        const scored=game.blue>lastSnowBlue;
        snowToast.textContent=scored?'命中！ +1':'被击中 +1';
        snowToast.classList.toggle('wk-snow-toast-blue',scored);
        snowToast.classList.toggle('wk-snow-toast-orange',!scored&&game.orange>lastSnowOrange);
        snowToast.hidden=false;void snowToast.offsetWidth;snowToast.classList.add('wk-snow-toast-pop');
        snowToastTimer=window.setTimeout(()=>{snowToast.classList.remove('wk-snow-toast-pop');snowToast.hidden=true;},850);
        if(scored){
          window.clearTimeout(snowConfirmTimer);root.classList.remove('wk-snow-confirm');void root.offsetWidth;root.classList.add('wk-snow-confirm');
          snowConfirmTimer=window.setTimeout(()=>root.classList.remove('wk-snow-confirm'),360);
        }
        lastSnowBlue=game.blue;lastSnowOrange=game.orange;
      }
      if(game.hitsTaken!==lastSnowHits){
        window.clearTimeout(snowHitTimer);
        snowHud.classList.remove('wk-snow-hit');
        void snowHud.offsetWidth;
        snowHud.classList.add('wk-snow-hit');
        snowHitTimer=window.setTimeout(()=>snowHud.classList.remove('wk-snow-hit'),650);
        window.clearTimeout(snowShakeTimer);
        root.classList.remove('wk-snow-damage');void root.offsetWidth;root.classList.add('wk-snow-damage');
        snowShakeTimer=window.setTimeout(()=>root.classList.remove('wk-snow-damage'),420);
        navigator.vibrate?.(72);
        lastSnowHits=game.hitsTaken;
      }
      get('#wk-snow-message').textContent=game.phase==='blue-win'?'青队赢得雪仗！':game.phase==='orange-win'?'橙队赢得雪仗！':game.phase==='draw'?'时间到，平局！':game.message;
      get('.wk-snow-restart').hidden=game.phase==='playing';
      snowThrow.disabled=game.phase!=='playing'||game.reloading||game.ammo===0;
      get<HTMLButtonElement>('[data-walk=reload-snowballs]').disabled=game.phase!=='playing'||game.reloading||game.ammo===5;
      get<HTMLElement>('.wk-vehicle').hidden=game.phase==='playing';
    }else if(activeQuest==='demolition'){
      const game=s.demolition;
      snowHud.hidden=snowThrow.hidden=snowLoadout.hidden=true;
      demolitionHud.hidden=demolitionFire.hidden=false;challenge.hidden=true;
      demolitionFireInterval=game.fireInterval;
      pumpHeldFire(performance.now());
      get('#wk-demolition-hits').textContent=String(game.hits);
      get('#wk-demolition-damaged').textContent=String(game.buildingsDamaged);
      get('#wk-demolition-destroyed').textContent=String(game.buildingsDestroyed);
      get('#wk-demolition-message').textContent=game.message;
      demolitionFire.disabled=!game.active;
      root.querySelectorAll<HTMLButtonElement>('[data-walk="select-demolition-weapon"]').forEach(button=>{
        const selected=button.dataset.weapon===game.weapon;
        button.setAttribute('aria-pressed',String(selected));
        button.classList.toggle('is-selected',selected);
      });
      demolitionFire.querySelector('span')!.textContent=game.weapon==='gatling'?'加特林开火':'发射火箭';
      get<HTMLElement>('.wk-vehicle').hidden=true;
      if(game.hits!==lastDemolitionHits){
        window.clearTimeout(demolitionShakeTimer);
        root.classList.remove('wk-demolition-impact');void root.offsetWidth;root.classList.add('wk-demolition-impact');
        demolitionShakeTimer=window.setTimeout(()=>root.classList.remove('wk-demolition-impact'),220);
        lastDemolitionHits=game.hits;
      }
    }else if(activeQuest==='gatling'){
      const game=s.dormGatling;
      snowHud.hidden=snowThrow.hidden=snowLoadout.hidden=true;
      demolitionHud.hidden=demolitionFire.hidden=true;
      gatlingHud.hidden=gatlingFire.hidden=false;challenge.hidden=true;
      get<HTMLElement>('.wk-vehicle').hidden=true;
      const now=performance.now();
      if(gatlingFireHeld&&now>=nextGatlingFireAt&&game.phase==='active'){
        command('fire-gatling');
        nextGatlingFireAt=now+GATLING_FIRE_INTERVAL*1000;
      }
      const ratio=Math.max(0,Math.min(1,game.hp/game.maxHp));
      gatlingHpFill.style.width=`${(ratio*100).toFixed(1)}%`;
      gatlingHpLag.style.width=`${(ratio*100).toFixed(1)}%`;
      gatlingHpBar.setAttribute('aria-valuenow',String(game.hp));
      gatlingHpBar.setAttribute('aria-valuetext',`${game.hp} / ${game.maxHp}`);
      gatlingHp.textContent=`${game.hp} / ${game.maxHp}`;
      gatlingHits.textContent=String(game.hits);
      gatlingCombo.textContent=String(game.combo);
      gatlingTime.textContent=game.elapsed.toFixed(1);
      if(gatlingMessage.textContent!==game.message)gatlingMessage.textContent=game.message;
      const tag=game.phase==='defeated'?'已制服':'扫射中';
      if(gatlingTag.textContent!==tag)gatlingTag.textContent=tag;
      gatlingTag.classList.toggle('is-done',game.phase==='defeated');
      gatlingFire.disabled=game.phase!=='active';
      if(game.lastHit>0&&game.lastHit!==lastGatlingHit){
        const damage=Math.max(0,lastGatlingHp-game.hp);
        gatlingHitmark.classList.remove('is-hit');void gatlingHitmark.offsetWidth;gatlingHitmark.classList.add('is-hit');
        gatlingPop.classList.remove('is-pop');void gatlingPop.offsetWidth;
        gatlingPop.textContent=damage>0?`-${damage}`:'命中';
        gatlingPop.dataset.combo=game.combo>=4?`×${game.combo}`:'';
        gatlingPop.classList.add('is-pop');
        gatlingHud.classList.remove('wk-gatling-hit');void gatlingHud.offsetWidth;gatlingHud.classList.add('wk-gatling-hit');
        root.classList.remove('wk-gatling-pulse');void root.offsetWidth;root.classList.add('wk-gatling-pulse');
        lastGatlingHit=game.lastHit;
        lastGatlingHp=game.hp;
      }else if(game.lastHit===0){
        lastGatlingHp=game.maxHp;
      }
      if(game.phase==='defeated'&&!questResult){
        questResult=`追回外卖 · 命中 ${game.hits} 发 · 最高连击 ×${game.bestCombo} · 用时 ${game.elapsed.toFixed(1)} 秒`;
        stopGatlingFire();
        gatlingResultDetail.textContent=`命中 ${game.hits} 发 · 最高连击 ×${game.bestCombo} · 用时 ${game.elapsed.toFixed(1)} 秒`;
        gatlingResult.hidden=false;
        root.classList.add('wk-gatling-done');
      }
    }else if(activeQuest==='flight'){
      flightHud.hidden=false;
      snowHud.hidden=snowThrow.hidden=snowLoadout.hidden=true;
      demolitionHud.hidden=demolitionFire.hidden=true;
      updateFlightHud(s.thiefFlight);
    }else{
      flightHud.hidden=true;
      stopSnowFire();
      // 自由持械（含拍照/飞行等非破坏挑战）时不能把按住开火的状态清掉，否则长按只能打出一发。
      if(!freeWeaponArmed)stopRocketFire();
      stopGatlingFire();
      snowHud.hidden=snowThrow.hidden=snowLoadout.hidden=true;
      demolitionHud.hidden=demolitionFire.hidden=true;
      get<HTMLElement>('.wk-vehicle').hidden=false;
    }
    latest=s;
  }
  return {update,interact,openMap,startSnowball,startDemolition,startDormGatling,startMiniGame:(kind:CampusGameKind,navigate=true)=>startMiniGame(kind,navigate),stopMiniGame:endMiniGame,get activeGame(){return activeMiniGame;},get isMiniGameActive(){return !!activeMiniGame;},startBadmintonArena:(navigate=true)=>startMiniGame('badminton',navigate),get isBadmintonArenaActive(){return !!world()?.badmintonMatchActive;},get isDemolitionActive(){return activeQuest==='demolition';},get isDormGatlingActive(){return activeQuest==='gatling';},get isThiefFlightActive(){return activeQuest==='flight';},get isMergedLunchActive(){return activeQuest==='lunch';},startThiefFlight,startLunchFlight,openDorm027,get isDorm027Open(){return dorm027Overlay.isOpen;},get isMapOpen(){return campusMap.isOpen;},leave(){dorm027Overlay.close(true);if(dormEntry)dormEntry.hidden=true;world()?.cancelThiefFlight?.();world()?.holsterFreeWeapon?.();freeWeaponArmed=false;freeWeaponHud.hidden=true;weaponToggle.setAttribute('aria-pressed','false');delete root.dataset.flight;flightHud.hidden=true;mergeHud.hidden=true;stopSnowFire();stopRocketFire();clearGatlingFeedback();world()?.cancelDormGatling?.();questResult='';stopAllMiniGames();if(legacyHandle){legacyHandle.dispose();legacyHandle=null;}activeMiniGame='';window.clearTimeout(snowHitTimer);window.clearTimeout(snowShakeTimer);window.clearTimeout(snowToastTimer);window.clearTimeout(snowConfirmTimer);window.clearTimeout(demolitionShakeTimer);window.clearTimeout(catFeedbackTimer);window.clearTimeout(catFeedbackPhaseTimer);window.clearTimeout(combatPopTimer);catFeedback.hidden=true;combatPop.hidden=true;crowdCache='';crowdNearbyCache='';root.classList.remove('wk-snow-damage','wk-snow-confirm','wk-demolition-impact');snowHud.classList.remove('wk-snow-hit');snowToast.classList.remove('wk-snow-toast-pop');snowToast.hidden=true;latest=null;courier.cancel();world()?.cancelSnowballFight?.();world()?.cancelDemolition?.();world()?.cancelSprintRace?.();world()?.setSprintBoost?.(false);world()?.cancelLunchTheft?.();activeQuest='';challenge.hidden=true;sprintTools.hidden=true;snowHud.hidden=snowThrow.hidden=snowLoadout.hidden=true;demolitionHud.hidden=demolitionFire.hidden=true;delete root.dataset.snowball;root.dataset.demolition='false';setGameMode(false);syncAddress();campusMap.close();campusMap.update(null);delete root.dataset.riding;dialogue.hidden=true;shuttleNote.hidden=true;activity.hidden=true;libraryCard.hidden=true;gymCard.hidden=true;friendsUI.close();lifeUI.close();treatButton.hidden=false;treatButton.classList.remove('is-active','is-calling');treatButton.setAttribute('aria-pressed','false');treatLabelText='猫条';treatLabel.textContent='猫条';treatMeter.style.transform='scaleX(1)';lastTreatArrived=0;callButton.hidden=false;callButton.classList.remove('is-calling','is-waiting');callButton.setAttribute('aria-pressed','false');callLabelText='呼叫摆渡车';callLabel.textContent='呼叫摆渡车';},
    openCatGuide(){catGuide.open();},
    dispose(){dorm027Overlay.dispose();window.clearTimeout(snowHitTimer);window.clearTimeout(snowShakeTimer);window.clearTimeout(snowToastTimer);window.clearTimeout(snowConfirmTimer);window.clearTimeout(demolitionShakeTimer);window.clearTimeout(catFeedbackTimer);window.clearTimeout(catFeedbackPhaseTimer);window.clearTimeout(combatPopTimer);stopAllMiniGames();campusMap.dispose();catGuide.dispose();vending.dispose();friendsUI.dispose();lifeUI.dispose();abort.abort();}};
}
