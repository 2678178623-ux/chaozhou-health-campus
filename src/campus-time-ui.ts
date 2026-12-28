/* ============================================================================
   校园时序浮层：把时间引擎的状态变成可操作的界面。
   与项目既有「校园时刻」滑杆 / 昼夜 / 天气按钮共存：滑杆改当天时刻，
   本浮层负责让时间流动起来、显示联动结果、等待事件与限时委托。
============================================================================ */
import {
  QUESTS, TIME_SPEEDS, formatClock, formatCountdown, weatherName, statusLabel,
  type CampusTimeEngine, type ClockSpeed, type QuestId, type QuestProgress,
  type TimeEvent, type TimeNotice, type TimeSnapshot,
} from './campus-time';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const $ = <T extends HTMLElement>(root: HTMLElement, sel: string) => root.querySelector<T>(sel)!;

export interface TimeUIOptions {
  /** 引擎状态改变后同步三维环境（main.ts 提供）。 */
  onChange: () => void;
  /** 当前玩家位置 / 是否在步行模式（委托判定用）。 */
  progress: () => QuestProgress;
  /** 复用项目原有 toast 提示区。 */
  toast: (message: string) => void;
}

export interface TimeUIHandle {
  render(snapshot?: TimeSnapshot): void;
  notices(items: TimeNotice[]): void;
  dispose(): void;
}

export function mountCampusTimeUI(experience: HTMLElement, engine: CampusTimeEngine, options: TimeUIOptions): TimeUIHandle {
  const root = document.createElement('section');
  root.className = 'wk-time';
  root.id = 'wk-time';
  root.setAttribute('aria-label', '校园时序控制台');
  root.innerHTML = `
    <header class="wk-time-head">
      <span class="wk-time-brand"><span class="wk-time-glyph" aria-hidden="true">◷</span> 校园时序</span>
      <span class="wk-time-date" data-el="date"></span>
      <button class="wk-time-fold" type="button" data-el="fold" aria-label="收起时序面板" aria-expanded="true">收起</button>
    </header>
    <div class="wk-time-body" data-el="body">
      <div class="wk-clock">
        <div class="wk-clock-row"><strong data-el="clock">09:00</strong><span class="wk-chip" data-el="phase"></span></div>
        <div class="wk-clock-sub"><span data-el="weather"></span><span data-el="festival"></span></div>
        <div class="wk-daybar"><span class="wk-daybar-dot" data-el="dot"></span></div>
        <div class="wk-daybar-lbl"><span data-el="sunrise"></span><span data-el="sunset"></span></div>
      </div>
      <div class="wk-tc">
        <div class="wk-tc-top"><span data-el="crowdLabel"></span><span data-el="crowdPeriod"></span></div>
        <div class="wk-tc-summary" data-el="crowdSummary"></div>
        <div class="wk-tc-bar"><span data-el="crowdFill"></span></div>
      </div>
      <div class="wk-controls">
        <button class="wk-pause" type="button" data-el="pause">暂停</button>
        <div class="wk-speeds" data-el="speeds" role="group" aria-label="时间流速"></div>
      </div>
      <button class="wk-wait" type="button" data-el="wait"><span class="wk-wait-main" data-el="waitMain"></span><small data-el="waitSub"></small></button>
      <div class="wk-section-title"><span>限时委托</span><span class="wk-credits" data-el="credits"></span></div>
      <div class="wk-quests" data-el="quests"></div>
      <div class="wk-tabs" data-el="tabs">
        <button class="on" type="button" data-tab="schedule">今日时刻表</button>
        <button type="button" data-tab="log">校园纪事</button>
      </div>
      <div class="wk-tabbody" data-el="tabbody"></div>
      <div class="wk-foot">总览视图：<b>P</b> 暂停 · <b>T</b> 等待 · <b>1–5</b> 调速</div>
    </div>`;
  experience.appendChild(root);

  const el = {
    date: $<HTMLElement>(root, '[data-el=date]'), clock: $<HTMLElement>(root, '[data-el=clock]'),
    phase: $<HTMLElement>(root, '[data-el=phase]'), weather: $<HTMLElement>(root, '[data-el=weather]'),
    festival: $<HTMLElement>(root, '[data-el=festival]'), dot: $<HTMLElement>(root, '[data-el=dot]'),
    sunrise: $<HTMLElement>(root, '[data-el=sunrise]'), sunset: $<HTMLElement>(root, '[data-el=sunset]'),
    crowdLabel: $<HTMLElement>(root, '[data-el=crowdLabel]'), crowdPeriod: $<HTMLElement>(root, '[data-el=crowdPeriod]'),
    crowdSummary: $<HTMLElement>(root, '[data-el=crowdSummary]'), crowdFill: $<HTMLElement>(root, '[data-el=crowdFill]'),
    pause: $<HTMLButtonElement>(root, '[data-el=pause]'), speeds: $<HTMLElement>(root, '[data-el=speeds]'),
    wait: $<HTMLButtonElement>(root, '[data-el=wait]'), waitMain: $<HTMLElement>(root, '[data-el=waitMain]'),
    waitSub: $<HTMLElement>(root, '[data-el=waitSub]'), credits: $<HTMLElement>(root, '[data-el=credits]'),
    quests: $<HTMLElement>(root, '[data-el=quests]'), tabs: $<HTMLElement>(root, '[data-el=tabs]'),
    tabbody: $<HTMLElement>(root, '[data-el=tabbody]'), fold: $<HTMLButtonElement>(root, '[data-el=fold]'),
    body: $<HTMLElement>(root, '[data-el=body]'),
  };

  el.speeds.innerHTML = TIME_SPEEDS.map(v => `<button type="button" data-speed="${v}">${v}×</button>`).join('');
  let tab: 'schedule' | 'log' = 'schedule';
  // 默认收起：展开态在桌面上会压住右侧工具条 / 小地图，在手机上会挡住半个屏幕；只在玩家手动展开后记住选择。
  let collapsed = true;
  try { if (localStorage.getItem('campus-time-expanded') === '1') collapsed = false; } catch { /* 隐私模式：保持默认收起 */ }
  let lastSig = '';

  function setCollapsed(value: boolean) {
    collapsed = value;
    root.classList.toggle('collapsed', value);
    el.fold.textContent = value ? '展开' : '收起';
    el.fold.setAttribute('aria-expanded', String(!value));
  }
  setCollapsed(collapsed);

  const act = (fn: () => void) => { fn(); options.onChange(); render(true); };

  el.fold.addEventListener('click', () => {
    setCollapsed(!collapsed);
    try { localStorage.setItem('campus-time-expanded', collapsed ? '0' : '1'); } catch { /* 隐私模式：忽略 */ }
  });
  el.pause.addEventListener('click', () => act(() => engine.togglePause()));
  el.speeds.addEventListener('click', event => {
    const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-speed]');
    if (!btn) return;
    act(() => engine.setSpeed(Number(btn.dataset.speed) as ClockSpeed));
  });
  el.wait.addEventListener('click', () => {
    act(() => { const out = engine.waitNextEvent(options.progress()); handleNotices(out); });
  });
  el.quests.addEventListener('click', event => {
    const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-quest]');
    if (!btn) return;
    act(() => { if (engine.acceptQuest(btn.dataset.quest as QuestId)) options.toast(`已接下限时代办「${btn.dataset.quest === 'morning-reading' ? '晨读打卡' : '山巅观星'}」`); });
  });
  el.tabs.addEventListener('click', event => {
    const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-tab]');
    if (!btn) return;
    tab = btn.dataset.tab as 'schedule' | 'log';
    lastSig = '';
    render(true);
  });
  el.tabbody.addEventListener('click', event => {
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-abs]');
    if (!row) return;
    const abs = Number(row.dataset.abs);
    act(() => { const out = engine.skipTo(abs, options.progress()); handleNotices(out); });
  });

  let pendingNotices: TimeNotice[] = [];
  function handleNotices(items: TimeNotice[]) {
    if (!items.length) return;
    pendingNotices = items;
    // 复用项目原有提示区：只显示最新一条，完整记录进「校园纪事」。
    options.toast(items[items.length - 1].text);
  }

  const onKey = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (document.querySelector('dialog[open]') || document.body.classList.contains('wk-game-on')) return;
    const target = event.target as HTMLElement;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
    // 漫游 / 小游戏里 P、T、数字键各有用途，快捷键只在总览视图生效。
    if (experience.dataset.navigation !== 'orbit') return;
    if (event.code === 'KeyP') { event.preventDefault(); act(() => engine.togglePause()); }
    else if (event.code === 'KeyT') { event.preventDefault(); act(() => handleNotices(engine.waitNextEvent(options.progress()))); }
    else if (/^(Digit|Numpad)[1-5]$/.test(event.code)) {
      event.preventDefault();
      const speed = TIME_SPEEDS[Number(event.code.slice(-1)) - 1];
      act(() => engine.setSpeed(speed));
    }
  };
  window.addEventListener('keydown', onKey);

  function renderTab(s: TimeSnapshot) {
    el.tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    if (tab === 'schedule') {
      const nextAbs = s.nextEvent?.abs ?? Infinity;
      el.tabbody.innerHTML = s.events.map(ev => {
        const past = ev.abs <= s.totalHours + 1e-4;
        const next = Math.abs(ev.abs - nextAbs) < 1e-4;
        const attrs = past ? '' : `data-abs="${ev.abs}" role="button" tabindex="0" title="等待至此刻"`;
        return `<div class="wk-row ${past ? 'past' : next ? 'next' : 'future'}" ${attrs}>
          <span class="wk-row-time">${formatClock(ev.minute / 60)}</span>
          <span class="wk-row-main"><b>${esc(ev.title)}</b><small>${esc(ev.detail)}</small></span>
          ${next ? '<span class="wk-row-badge">下一件</span>' : ''}
        </div>`;
      }).join('');
      const nextRow = el.tabbody.querySelector<HTMLElement>('.wk-row.next');
      if (nextRow && el.tabbody.scrollTop === 0) nextRow.scrollIntoView({ block: 'nearest' });
    } else {
      el.tabbody.innerHTML = s.logs.length
        ? [...s.logs].reverse().slice(0, 60).map(l =>
          `<div class="wk-log ${l.kind}"><span>${formatClock(l.abs)}</span><p>${esc(l.text)}</p></div>`).join('')
        : '<div class="wk-empty">校园还很安静。</div>';
    }
  }

  function render(force = false, given?: TimeSnapshot) {
    const s = given ?? engine.snapshot();
    root.dataset.season = s.calendar.season.key;
    root.dataset.tone = s.hour < 6.5 || s.hour >= 19 ? 'dark' : 'light';
    el.date.textContent = `第 ${s.calendar.year} 年 · ${s.calendar.season.name}季 第 ${s.calendar.dayOfSeason + 1} 天`;
    el.clock.textContent = s.clock;
    const period = s.hour < 6 ? '深夜' : s.hour < 8.5 ? '清晨' : s.hour < 11.5 ? '上午'
      : s.hour < 14 ? '正午' : s.hour < 17.5 ? '午后' : s.hour < 19.5 ? '黄昏' : '夜晚';
    el.phase.textContent = period;
    el.weather.innerHTML = `<span class="wk-wx ${s.weather}">${weatherName(s.weather)}</span> · 明日 ${weatherName(s.tomorrow)}${s.weatherOverride ? ' <em>（手动）</em>' : ''}`;
    el.festival.textContent = s.festivalActive ? s.calendar.season.festival : (s.calendar.isFestival ? `今晚 ${s.calendar.season.festival}` : '');
    el.festival.classList.toggle('is-hidden', !el.festival.textContent);
    el.dot.style.left = (s.hour / 24 * 100).toFixed(2) + '%';
    el.sunrise.textContent = '日出 ' + formatClock(s.calendar.season.sunrise);
    el.sunset.textContent = '日落 ' + formatClock(s.calendar.season.sunset);
    el.crowdLabel.textContent = '作息 · ' + s.crowd.label;
    el.crowdPeriod.textContent = s.crowd.period;
    el.crowdSummary.textContent = s.crowd.summary;
    el.crowdFill.style.width = Math.round(s.crowd.intensity * 100) + '%';

    el.pause.textContent = s.paused ? '▶ 继续' : '❚❚ 暂停';
    el.pause.classList.toggle('paused', s.paused);
    el.speeds.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach(b => {
      b.classList.toggle('on', Number(b.dataset.speed) === s.speed && !s.paused);
    });
    const next = s.nextEvent;
    el.wait.disabled = !next;
    el.waitMain.textContent = next ? `» 等待至 ${formatClock(next.abs)}` : '» 今天没有更多事件';
    el.waitSub.textContent = next ? next.title : '';
    el.credits.textContent = `时光印记 ${s.credits}`;

    el.quests.innerHTML = s.quests.map(q => {
      const active = q.status === 'active';
      const can = engine.canAccept(q.id);
      const badge = active ? `<span class="wk-q-timer">${formatCountdown(q.remaining)}</span>`
        : q.status !== 'idle' ? `<span class="wk-q-state ${q.status}">${statusLabel(q.status)}</span>` : '';
      const btn = can ? `<button type="button" data-quest="${q.id}">接取委托</button>` : '';
      return `<div class="wk-quest ${q.status}">
        <div class="wk-q-top"><b>${esc(q.title)}</b>${badge}</div>
        <p>${esc(q.objective)}</p>
        <div class="wk-q-foot"><small>${esc(active ? q.hint : (q.status === 'idle'
          ? `${formatClock(QUESTS[q.id].offerFrom)}–${formatClock(QUESTS[q.id].offerTo)} 可接 · ${q.zone.name}`
          : statusLabel(q.status)))}</small>${btn}</div>
      </div>`;
    }).join('');

    const sig = [Math.floor(s.totalHours * 60), s.calendar.dayIndex, s.paused, s.speed, s.weather,
      s.credits, s.quests.map(q => q.status + q.remaining.toFixed(2)).join(','),
      s.nextEvent?.abs ?? 0, s.logs.length, tab].join('|');
    if (force || sig !== lastSig) { lastSig = sig; renderTab(s); }
  }

  render(true);
  return {
    render: (snapshot?: TimeSnapshot) => render(false, snapshot),
    notices: handleNotices,
    dispose() {
      window.removeEventListener('keydown', onKey);
      root.remove();
    },
  };
}
