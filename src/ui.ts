import { buildings, categories } from './data';
import { icon } from './icons';
import { viewpoints } from './viewpoints';
import { mediaUrl } from './media';
import { characterChoices, studentCharacterId, type PlayerCharacterId } from './mascot';
import type { CampusBuilding } from './types';

export const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const normalizeName = (value: string) => value.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
export const matchesName = (name: string, query: string) => normalizeName(name).includes(normalizeName(query));

export function bindCharacterPicker(root: HTMLElement, onSelect: (character: PlayerCharacterId) => void) {
  root.addEventListener('click', event => {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-character]');
    if (!target) return;
    const chosen = characterChoices.find(choice => choice.id === target.dataset.character)?.id;
    if (!chosen) return;
    root.querySelectorAll<HTMLButtonElement>('[data-character]').forEach(button => {
      const selected = button.dataset.character === chosen;
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    root.dataset.playerCharacter = chosen;
    try { localStorage.setItem('chaozhou-campus-mascot', chosen); } catch { /* Selection still applies for this visit. */ }
    onSelect(chosen);
  });
}

export function mountUI(selectedMascot: PlayerCharacterId = studentCharacterId) {
  $('#app').innerHTML = `
    <main class="experience" data-time="day" data-weather="clear" data-navigation="orbit" aria-label="云上校园">
      <div class="scene-host" id="scene-host"></div>
      <div class="fallback-view" id="fallback-view" hidden><img src="${mediaUrl('/media/aerial.webp')}" alt="广东潮州卫生健康职业学院校园航拍" /><p id="fallback-reason">当前设备使用航拍导览，可通过目录了解校园建筑。</p><button class="retry-3d-button" type="button" data-action="retry-3d" id="retry-3d" hidden>重试 3D 场景</button></div>
      <div id="labels" class="labels-layer" aria-label="建筑位置标签"></div>
      <header class="header">
        <a class="brand" href="#" aria-label="回到校园全景" data-action="overview">
          <span class="brand-mark"><img class="brand-logo" src="${mediaUrl('/media/school-logo.png')}" alt="广东潮州卫生健康职业学院校徽" width="512" height="512"/></span>
          <span><strong>广东潮州卫生健康职业学院</strong><small class="school-motto">向上 · 向善 · 从严 · 从实</small></span>
        </a>
        <nav class="view-switch environment-switch" aria-label="场景环境">
          <div class="time-switch" role="group" aria-label="昼夜切换"><button class="active" id="day-toggle" data-action="day" data-environment aria-pressed="true" aria-label="白天">${icon('sun')}<span>白天</span></button><button id="sunset-toggle" data-action="sunset" data-environment aria-pressed="false" aria-label="夕阳">${icon('sunset')}<span>夕阳</span></button><button id="night-toggle" data-action="night" data-environment aria-pressed="false" aria-label="夜晚">${icon('moon')}<span>夜晚</span></button></div>
          <span class="environment-divider"></span>
          <div class="weather-switch" role="group" aria-label="天气切换，再次点击恢复晴天">
            <button id="rain-toggle" data-action="rain" data-environment aria-pressed="false" aria-label="下雨" title="下雨，再次点击恢复晴天">${icon('rain')}<span>下雨</span></button>
            <button id="snow-toggle" data-action="snow" data-environment aria-pressed="false" aria-label="下雪" title="下雪，再次点击恢复晴天">${icon('snow')}<span>下雪</span></button>
          </div>
        </nav>
        <div class="header-right"><span class="daylight" id="environment-status" role="status">${icon('sun')}日光正好</span><button class="icon-button about-button" data-action="about" aria-label="关于云上校园">${icon('info')}</button></div>
      </header>
      <section class="timebar" aria-label="校园时间"><div class="timebar-heading"><span>${icon('clock')} 校园时刻 <small id="time-period">日光校园</small></span><output id="time-value" for="campus-time">12:00</output></div><input id="campus-time" data-environment type="range" min="0" max="24" step="0.01" value="12" aria-label="调整校园时间" aria-valuetext="12:00"/><div class="timebar-ticks" aria-hidden="true"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div></section>

      <aside class="explorer" id="explorer" aria-label="校园建筑目录">
        <div class="explorer-hero"><span class="eyebrow"><i></i> WELCOME TO OUR CAMPUS</span><h1 aria-label="校训：向上向善，从严从实">向上向善，<br/><span>从严从实。</span></h1><p>循着光，去看看熟悉的校园。<br/>每一处风景，都值得停留。</p></div>
        <div class="directory-heading"><h2>探索校园</h2><span>${buildings.length} 处地点</span><button class="icon-button mobile-close" data-action="directory" aria-label="收起建筑目录">${icon('close')}</button></div>
        <label class="search-box">${icon('search')}<input id="building-search" type="search" placeholder="寻找一处校园记忆" autocomplete="off" aria-label="搜索校园建筑"/><kbd>/</kbd></label>
        <div class="filters" aria-label="建筑分类"><button class="active" data-category="all" aria-pressed="true">全部</button>${categories.map(c => `<button data-category="${c.id}" aria-label="${escapeHtml(c.name)}" aria-pressed="false">${({ landmark: '地标', academic: '教学', living: '生活', sports: '运动' })[c.id]}</button>`).join('')}</div>
        <div class="building-list" id="building-list" aria-live="polite"></div>
        <div class="directory-end">${icon('pin')} 点击地点，开启一段探索</div>
      </aside>

      <button class="aerial-card" data-action="aerial"><img src="${mediaUrl('/media/aerial.webp')}" alt="校园航拍预览"/><span><small>A DIFFERENT PERSPECTIVE</small><strong>换个角度，看校园</strong><span>查看真实航拍 ${icon('arrow')}</span></span></button>
      <div class="compass" title="示意方位"><span>远山</span><svg viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="24" fill="none" stroke="currentColor" stroke-width=".7" stroke-dasharray="1 6"/><path d="m28 11 7 22-7-5-7 5Z" fill="#2c6651"/><path d="m28 45-7-12 7-5 7 5Z" fill="#c4cbbd"/><circle cx="28" cy="28" r="2" fill="#fafbf5"/></svg><small>入口</small></div>
      <div class="scene-tools" aria-label="视图工具">
        <button class="icon-button" data-action="zoom-in" aria-label="放大" title="放大">${icon('plus')}</button>
        <button class="icon-button" data-action="zoom-out" aria-label="缩小" title="缩小">${icon('minus')}</button><span class="tool-separator"></span>
        <button class="icon-button" data-action="overview" aria-label="回到校园全景" title="回到全景">${icon('home')}</button>
        <button class="icon-button cat-guide-toggle" data-walk="cats" aria-label="校园猫咪图鉴" title="校园猫咪">${icon('paw')}</button>
        <button class="icon-button active" id="labels-toggle" data-action="labels" aria-label="显示建筑标签" aria-pressed="true" title="建筑标签">${icon('label')}</button>
        <button class="icon-button" data-action="shots" aria-label="航拍机位" title="航拍机位">${icon('camera')}</button>
        <button class="icon-button" data-action="fullscreen" aria-label="全屏浏览" title="全屏浏览">${icon('expand')}</button>
      </div>
      <nav class="shot-controls" aria-label="航拍机位浏览" hidden>
        <button data-action="shot-prev" aria-label="上一个机位">${icon('back')}</button>
        <label><span id="shot-number"></span><select id="shot-select" aria-label="选择航拍机位">${viewpoints.map((v,i)=>`<option value="${i}">${v.title}</option>`).join('')}</select></label>
        <button data-action="shot-next" aria-label="下一个机位">${icon('back')}</button>
        <button data-action="shot-time" title="切换昼夜" aria-label="切换机位昼夜">${icon('sun')}</button>
        <button data-action="shot-snow" data-environment title="切换雪景" aria-label="机位下雪" aria-pressed="false">${icon('snow')}</button>
        <button data-action="shot-exit">返回沙盘</button>
      </nav>
      <nav class="navigation-bar" aria-label="参观方式">
        <button id="orbit-toggle" data-action="orbit" data-navigation-control aria-pressed="false">${icon('compass')}<span>环绕查看</span></button>
        <button id="walk-toggle" data-action="walk" data-navigation-control title="跟随学生漫游，可切换第一人称" aria-pressed="false">${icon('person')}<span>角色漫游</span></button>
        <button id="change-character" data-action="change-character" title="切换当前角色">${icon('person')}<span>换角色</span></button>
        <button id="fly-toggle" data-action="fly" data-navigation-control aria-pressed="false">${icon('flight')}<span>自由飞行</span></button>
        <button data-walk="map" title="全校地图 M" aria-keyshortcuts="M" aria-haspopup="dialog">${icon('map')}<span>全校地图</span></button>
      </nav>
      <section class="free-controls" id="free-controls" aria-label="自由参观控制" hidden>
        <div class="free-heading"><strong id="free-title">第一人称参观</strong><button data-action="exit-free">退出参观 ${icon('close')}</button></div>
        <p id="free-help">拖动画面转头 · WASD / 方向键行走 · Shift 加速 · Esc 退出</p>
        <div class="free-pad"><div class="move-pad" role="group" aria-label="移动方向">
          <button data-free-move="forward" aria-label="向前移动">↑</button><button data-free-move="left" aria-label="向左移动">←</button><button data-free-move="back" aria-label="向后移动">↓</button><button data-free-move="right" aria-label="向右移动">→</button>
        </div><span class="free-touch-hint">按住方向移动<br/>拖动画面转头</span><div class="elevation-pad" id="elevation-pad" role="group" aria-label="飞行高度"><button data-free-move="up" aria-label="升高视角">升高 E</button><button data-free-move="down" aria-label="降低视角">降低 Q</button></div></div>
      </section>
      <section class="detail-panel" id="detail-panel" aria-label="建筑详情" hidden></section>

      <div class="scene-caption"><span class="live-dot"></span><span id="scene-caption">校园全景</span><span class="caption-line"></span><span class="caption-secondary">一草一木，皆是校园</span></div>
      <div class="interaction-hint">${icon('mouse')}<span class="desktop-hint">拖动旋转 <b>·</b> 滚轮缩放 <b>·</b> 右键平移</span><span class="touch-hint">单指旋转 · 双指缩放与平移</span></div>
      <footer class="tour-dock" id="tour-dock"><div class="tour-progress" id="tour-progress"></div><button class="tour-play" id="tour-button" data-action="tour" aria-label="开始校园漫游">${icon('play')}</button><span class="tour-copy"><strong id="tour-title">让校园带你走一走</strong><small id="tour-subtitle">一段穿过山水与书香的旅程</small></span><button class="tour-start" id="tour-start" data-action="tour">开始漫游 ${icon('arrow')}</button><button class="tour-exit icon-button" data-action="stop-tour" aria-label="结束漫游" hidden>${icon('close')}</button></footer>
      <button class="mobile-directory" data-action="directory">${icon('menu')}<span>校园目录</span></button>
      <button class="landscape-button" id="landscape-button" data-action="landscape" aria-label="横屏浏览" aria-pressed="false">${icon('rotate-phone')}<span>横屏浏览</span></button>
      <div class="orientation-guide" id="orientation-guide" role="status" aria-live="polite" hidden>${icon('rotate-phone')}<strong>请将手机横过来</strong><p>若画面没有转动，请关闭手机的竖屏锁定。</p><button data-action="exit-landscape">继续竖屏浏览</button></div>
      <div class="corner-note">云上校园 <span> / </span> 用另一种方式相遇</div>
      <div class="loading" id="loading" role="status" aria-live="polite" hidden>
        <span class="loading-symbol">${icon('compass')}</span>
        <strong>正在展开校园</strong>
        <small class="loading-intro">山水与书香，即将相遇</small>
        <div class="loading-progress" id="loading-progress" role="progressbar" aria-label="校园加载进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
          <span class="loading-progress-fill" id="loading-progress-fill"></span>
        </div>
        <div class="loading-progress-meta"><small id="loading-stage">正在准备校园场景</small><span id="loading-percent">0%</span></div>
        <small class="loading-slogan" id="loading-slogan" aria-hidden="true">等一等，校园的故事马上开始。</small>
      </div>
      <div class="toast" id="toast" role="status" hidden></div>
      <section class="character-start" id="character-start" role="dialog" aria-modal="true" aria-labelledby="character-start-title">
        <div class="character-start-panel">
          <button class="character-picker-close" type="button" data-action="cancel-character" aria-label="返回校园" hidden>${icon('close')}</button>
          <span class="eyebrow">MEET YOUR CAMPUS MASCOT</span>
          <h2 id="character-start-title">选择你的校园伙伴</h2>
          <p>从${characterChoices.length}位角色中选一位，陪你漫游潮卫校园。</p>
          <div class="character-grid" role="group" aria-label="选择玩家角色">
            ${characterChoices.map((choice) => {
              const image = choice.id === studentCharacterId
                ? mediaUrl('/media/character-student.webp')
                : mediaUrl(`/media/mascot-${choice.id}.webp`);
              return `<button type="button" class="character-choice${choice.id === selectedMascot ? ' is-selected' : ''}" data-character="${choice.id}" aria-pressed="${choice.id === selectedMascot}" aria-label="选择${choice.name}">
              <span class="character-art"><img src="${image}" alt="" /></span>
              <strong>${choice.name}</strong>
              <span class="character-check" aria-hidden="true">✓</span>
            </button>`;
            }).join('')}
          </div>
          <button class="character-start-button" type="button" data-action="begin-experience">开始探索校园 <span aria-hidden="true">→</span></button>
        </div>
      </section>
      <dialog id="about-dialog" class="about-dialog"><button class="dialog-close icon-button" data-action="close-dialog" aria-label="关闭">${icon('close')}</button><span class="eyebrow">A CAMPUS TO EXPLORE</span><h2>你好，云上校园。</h2><p>这里是广东潮州卫生健康职业学院。<br/>校训：向上向善，从严从实。<br/>在山水之间，换一个视角，发现熟悉的风景。</p><div class="about-instructions"><span>${icon('mouse')} 拖动旋转，滚轮缩放</span><span>${icon('pin')} 点选建筑，靠近看看</span><span>${icon('play')} 开启漫游，跟随校园的节奏</span><span>${icon('moon')} 拖动时间条，走进夕阳与灯火</span></div><small class="about-credit">依据校园航拍、平面图与建筑照片绘制。<br/>校园布局与建筑尺寸为视觉还原。</small><button class="primary-button" data-action="close-dialog">开始探索 ${icon('arrow')}</button></dialog>
      <dialog id="photo-dialog" class="photo-dialog" aria-labelledby="photo-title" aria-describedby="photo-caption"><div class="aerial-dialog-header"><span><small>A PLACE IN THE REAL CAMPUS</small><strong id="photo-title"></strong></span><button class="icon-button" data-action="close-dialog" aria-label="关闭地点照片">${icon('close')}</button></div><img id="photo-full" alt=""/><p id="photo-caption"></p></dialog>
      <dialog id="aerial-dialog" class="aerial-dialog"><div class="aerial-dialog-header"><span><small>THE CAMPUS FROM ABOVE</small><strong>真实校园 · 航拍视角</strong></span><button class="icon-button" data-action="close-dialog" aria-label="关闭航拍照片">${icon('close')}</button></div><img id="aerial-full" src="${mediaUrl('/media/aerial.webp')}" alt="校园整体航拍照片"/><div class="aerial-tabs"><button class="active" data-aerial="/media/aerial.webp">校园鸟瞰</button><button data-aerial="/media/campus-topdown.webp">俯瞰核对</button><button data-aerial="/media/hill-path-real.webp">景观山路径</button><button data-aerial="/media/plan-current.webp">楼号平面图</button></div></dialog>
    </main>`;
}

export function renderDirectory(category: string, query: string, selectedId: string | null) {
  const matches = buildings.filter(b => (category === 'all' || b.category === category) && matchesName([b.name, b.shortName, ...(b.aliases ?? []), String(b.planNumber ?? '')].join(' '), query));
  const ordered = matches.slice().sort((a, b) => (a.planNumber ?? 999) - (b.planNumber ?? 999));
  $('#building-list').innerHTML = ordered.length ? ordered.map(b => `
    <button class="building-item ${selectedId === b.id ? 'selected' : ''}" data-building="${b.id}" aria-pressed="${selectedId === b.id}"><span class="building-number">${b.planNumber ? String(b.planNumber).padStart(2, '0') : '·'}</span><span class="building-name">${escapeHtml(b.name)}</span>${icon('chevron')}</button>`).join('') : '<p class="no-results">没有找到这个地点<br/><small>试试“图书馆”“宿舍”或“运动场”</small></p>';
}

export function renderDetail(building: CampusBuilding) {
  const category = categories.find(c => c.id === building.category)!;
  $('#detail-panel').innerHTML = `<button class="detail-close icon-button" data-action="close-detail" aria-label="关闭建筑详情">${icon('close')}</button><button class="detail-photo" data-action="photo" aria-label="放大查看${escapeHtml(building.name)}对应照片"><img src="${escapeHtml(mediaUrl(building.image))}" alt="${escapeHtml(building.photoCaption)}" loading="lazy"/><span>${icon('expand')} 查看实拍</span></button><div class="detail-content"><span class="detail-category" style="--category-color:${category.color}"><i></i>${escapeHtml(category.name)}${building.planNumber ? ` · 图示 ${String(building.planNumber).padStart(2, '0')}` : ''}</span><h2>${escapeHtml(building.name)}</h2><p>${escapeHtml(building.description)}</p><p class="photo-caption">${escapeHtml(building.photoCaption)}</p></div>`;
  if(!$('.experience').classList.contains('fallback')){
    const label=building.id==='canteen-1'?'去第一饭堂买东西':building.kind==='gate'?'去迎新点打招呼':building.id==='stadium'?'去足球场射门':'到这里漫游';
    $('.detail-content').insertAdjacentHTML('beforeend',`<button class="wk-detail" data-go="${building.id}">${icon('person')}${label}${icon('arrow')}</button>`);
  }
  $('#detail-panel').hidden = false;
}
