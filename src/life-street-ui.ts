/**
 * 潮卫校园生活街 · 漫游浮层（点单面板 / 开唱面板）
 *
 * 与 vending.ts / campus-friends-ui.ts 同一挂载方式：由 walk-ui 在 mount 时创建一次，
 * 每帧 update(s) 里调用 update(activity, x, z) 轻量同步；面板不是 <dialog>，
 * 打开时仍能看到摊位的制作动画与舞台演出。
 */
import {
  LIFE_LAYOUT, LIFE_SPECS, LIFE_SPOT_CANTEEN, lifeSpotOf,
  type LifeSnapshot, type LifeSpot, type LifeSpec, type LifeStreet, type LifeStallSpot,
} from './life-street';
import { CANTEEN_HALLS, insideHall } from './canteen-halls';
import {
  FIRST_CANTEEN_ID, FIRST_CANTEEN_MENU, FIRST_CANTEEN_NAME, FIRST_CANTEEN_NOTE, FIRST_CANTEEN_OTHER,
} from './canteen-menu';
import { HUAJIE_CANTEEN_ID, HUAJIE_FEATURES, HUAJIE_NAME, HUAJIE_NOTE, HUAJIE_SLOGAN } from './huajie-restaurant';
import './life-street.css';

export interface LifeStreetUIHooks { refocus: () => void; cheer?: () => void }
export interface LifeStreetUI {
  open(spot: LifeSpot | string): void;
  close(): void;
  isOpenFor(activity: string | null | undefined): boolean;
  readonly openSpot: LifeSpot | null;
  update(activity: string | null | undefined, x: number, z: number): void;
  dispose(): void;
}

const STALL_STEPS_MARK = ['1', '2', '3', '4'];

export function mountLifeStreetUI(root: HTMLElement, getLife: () => LifeStreet | null, hooks: LifeStreetUIHooks): LifeStreetUI {
  const hud = document.createElement('div');
  hud.className = 'life-hud';
  hud.innerHTML = '<section class="ls-panel" role="region" hidden></section>'
    + '<aside class="ls-canteen" data-ls-canteen-card="canteen-1" role="region" hidden></aside>'
    + '<aside class="ls-canteen ls-canteen-2" data-ls-canteen-card="canteen-2" role="region" hidden></aside>';
  root.append(hud);
  const panel = hud.querySelector<HTMLElement>('.ls-panel')!;
  const cards = {
    'canteen-1': hud.querySelector<HTMLElement>('[data-ls-canteen-card="canteen-1"]')!,
    'canteen-2': hud.querySelector<HTMLElement>('[data-ls-canteen-card="canteen-2"]')!,
  };
  const cardHtml = (title: string, note: string, items: readonly { id: string; name: string; tag: string; desc: string }[], footer: string) =>
    `<header><div><b>${title}</b><small>${note}</small></div>
      <button type="button" data-ls-card-toggle aria-expanded="true">收起</button></header>
    <ol>${items.map(item => `<li data-ls-dish="${item.id}"><b>${item.name}</b><i>${item.tag}</i><span>${item.desc}</span></li>`).join('')}</ol>
    <footer>${footer}</footer>`;
  cards['canteen-1'].innerHTML = cardHtml(`${FIRST_CANTEEN_NAME} · 二楼美食`, FIRST_CANTEEN_NOTE, FIRST_CANTEEN_MENU, FIRST_CANTEEN_OTHER);
  cards['canteen-2'].innerHTML = cardHtml(`第二饭堂 · ${HUAJIE_NAME}`, HUAJIE_NOTE, HUAJIE_FEATURES,
    `「${HUAJIE_SLOGAN}」· 第二食堂一层室内`);
  const abort = new AbortController();
  const options = { signal: abort.signal };

  let openSpot: LifeSpot | null = null;
  let selection: Record<string, string[]> = {};
  let lastShowPhase: LifeSnapshot['show']['phase'] = 'idle';
  let showDone = false;

  function resolve(spot: LifeSpot | string): LifeSpot | null {
    if (spot in LIFE_SPECS) return spot as LifeSpot;
    return lifeSpotOf(spot);
  }

  function resetSelection(spec: LifeSpec) {
    selection = {};
    for (const row of spec.rows) selection[row.key] = [...row.defaults];
  }

  function header(spec: LifeSpec) {
    const canteen = LIFE_SPOT_CANTEEN[spec.spot];
    const badge = canteen === FIRST_CANTEEN_ID ? FIRST_CANTEEN_NAME : '第二食堂';
    return `<header class="ls-head" data-ls-canteen="${canteen}">
      <div><b>${spec.title}</b><small>${spec.sub}</small><span class="ls-badge">${badge}</span></div>
      <button class="ls-close" type="button" data-ls-close aria-label="关闭${spec.title}面板">×</button>
    </header>`;
  }

  function render() {
    if (!openSpot) { panel.hidden = true; panel.innerHTML = ''; return; }
    const spec = LIFE_SPECS[openSpot];
    if (openSpot === 'stage') {
      panel.innerHTML = `${header(spec)}
        <div class="ls-actions" role="group" aria-label="草坪音乐角互动">
          <button type="button" data-ls-act="sing"><strong>开唱</strong><small data-ls-note="sing">乐队已就位</small></button>
          <button type="button" data-ls-act="clap"><strong>鼓掌</strong><small>给乐手打拍子</small></button>
          <button type="button" data-ls-act="cheer"><strong>欢呼</strong><small>把气氛拉满</small></button>
        </div>
        <div class="ls-bar"><i></i></div>
        <div class="ls-result" hidden><span></span></div>
        <p class="ls-tip">${spec.tip}</p>`;
    } else {
      const rows = spec.rows.map(row => `<div class="ls-row" data-row="${row.key}"><b>${row.label}</b>${row.options.map(o =>
        `<button type="button" class="ls-chip" data-ls-chip="${row.key}" data-value="${o.id}" aria-pressed="false">${o.label}</button>`).join('')}</div>`).join('');
      const steps = spec.steps.map((name, i) => `<li data-step="${i}"><i>${STALL_STEPS_MARK[i] ?? i + 1}</i><span>${name}</span></li>`).join('');
      panel.innerHTML = `${header(spec)}
        <div class="ls-rows">${rows}</div>
        <ol class="ls-steps">${steps}</ol>
        <div class="ls-bar"><i></i></div>
        <div class="ls-result" hidden><span></span></div>
        <footer class="ls-foot"><p class="ls-tip" data-ls-tip>${spec.tip}</p><button class="ls-go" type="button" data-ls-go>${spec.action}</button></footer>`;
    }
    panel.hidden = false;
    panel.classList.remove('is-enter'); void panel.offsetWidth; panel.classList.add('is-enter');
    sync();
  }

  function sync() {
    const life = getLife();
    if (!life || !openSpot) return;
    const spec = LIFE_SPECS[openSpot];
    const snap = life.snapshot();
    const bar = panel.querySelector<HTMLElement>('.ls-bar i');
    const result = panel.querySelector<HTMLElement>('.ls-result');
    if (openSpot === 'stage') {
      const show = snap.show;
      if (show.phase === 'playing') { showDone = false; lastShowPhase = show.phase; }
      else if (lastShowPhase === 'ending' && show.phase === 'idle') { showDone = true; lastShowPhase = show.phase; }
      else if (lastShowPhase !== 'idle' || show.phase !== 'idle') lastShowPhase = show.phase;
      const sing = panel.querySelector<HTMLButtonElement>('[data-ls-act="sing"]');
      const note = panel.querySelector<HTMLElement>('[data-ls-note="sing"]');
      const clap = panel.querySelector<HTMLButtonElement>('[data-ls-act="clap"]');
      const cheer = panel.querySelector<HTMLButtonElement>('[data-ls-act="cheer"]');
      if (sing) { sing.disabled = show.phase === 'playing'; sing.classList.toggle('is-on', show.phase === 'playing'); sing.setAttribute('aria-pressed', String(show.phase === 'playing')); }
      if (clap) { clap.disabled = !show.active; clap.classList.toggle('is-on', show.phase === 'playing'); }
      if (cheer) { cheer.disabled = !show.active; cheer.classList.toggle('is-on', show.phase === 'playing'); }
      const noteText = show.phase === 'playing' ? '演唱中…' : show.phase === 'ending' ? '谢幕中…' : showDone ? '已谢幕' : '乐队已就位';
      if (note && note.textContent !== noteText) note.textContent = noteText;
      if (bar) bar.style.width = `${(show.progress * 100).toFixed(1)}%`;
      if (result) {
        const text = show.phase === 'playing'
          ? `演出中 · 还剩 ${Math.max(0, Math.ceil(show.duration - show.t))} 秒 · 掌声 ${show.claps} · 欢呼 ${show.cheers}`
          : show.phase === 'ending' ? '演出结束 · 谢谢大家！'
            : showDone ? `乐队已谢幕 · 本轮掌声 ${show.claps} · 欢呼 ${show.cheers} · 可以再点「开唱」` : '';
        const span = result.querySelector('span');
        result.hidden = !text;
        if (span && span.textContent !== text) span.textContent = text;
      }
      return;
    }
    // 点单类摊位
    const view = snap[openSpot as LifeStallSpot];
    const running = view.phase === 'running';
    panel.querySelectorAll<HTMLButtonElement>('[data-ls-chip]').forEach(chip => {
      const key = chip.dataset.lsChip ?? '', value = chip.dataset.value ?? '';
      chip.disabled = running;
      chip.setAttribute('aria-pressed', String((selection[key] ?? []).includes(value)));
    });
    panel.querySelectorAll<HTMLElement>('[data-step]').forEach(li => {
      const index = Number(li.dataset.step);
      li.classList.toggle('is-active', running && index === view.step);
      li.classList.toggle('is-done', view.done || (running && index < view.step));
    });
    if (bar) bar.style.width = `${(view.progress * 100).toFixed(1)}%`;
    if (result) {
      const span = result.querySelector('span');
      result.hidden = !view.done;
      if (span) { const text = `${spec.doneLabel} · ${view.summary}`; if (span.textContent !== text) span.textContent = text; }
    }
    const tip = panel.querySelector<HTMLElement>('[data-ls-tip]');
    if (tip) {
      const text = running ? `正在${spec.steps[view.step] ?? ''}…` : spec.tip;
      if (tip.textContent !== text) tip.textContent = text;
    }
    const go = panel.querySelector<HTMLButtonElement>('[data-ls-go]');
    if (go) {
      go.hidden = running;
      const label = view.done ? spec.againLabel : spec.action;
      if (go.textContent !== label) go.textContent = label;
    }
  }

  function toggleChip(key: string, value: string) {
    if (!openSpot) return;
    const row = LIFE_SPECS[openSpot].rows.find(r => r.key === key);
    if (!row) return;
    const current = selection[key] ?? [];
    if (row.multi) {
      selection[key] = current.includes(value) ? current.filter(v => v !== value) : [...current, value];
    } else {
      selection[key] = [value];
    }
  }

  function open(spot: LifeSpot | string) {
    const resolved = resolve(spot);
    if (!resolved) return;
    const changed = openSpot !== resolved;
    openSpot = resolved;
    const spec = LIFE_SPECS[resolved];
    if (changed) { resetSelection(spec); if (resolved === 'stage') { showDone = false; const show = getLife()?.snapshot().show; lastShowPhase = show?.phase ?? 'idle'; if (lastShowPhase === 'playing') showDone = false; } }
    render();
  }

  function close() {
    openSpot = null;
    panel.hidden = true;
    panel.innerHTML = '';
    for (const card of Object.values(cards)) card.hidden = true;
  }

  hud.addEventListener('click', event => {
    const el = (event.target as HTMLElement).closest<HTMLElement>('[data-ls-close],[data-ls-chip],[data-ls-go],[data-ls-act],[data-ls-card-toggle]');
    if (!el) return;
    if (el.dataset.lsCardToggle !== undefined) {
      const card = el.closest<HTMLElement>('[data-ls-canteen-card]')!;
      const collapsed = card.classList.toggle('is-collapsed');
      el.setAttribute('aria-expanded', String(!collapsed));
      el.textContent = collapsed ? '展开' : '收起';
      return;
    }
    const life = getLife();
    if (!life || !openSpot) return;
    if (el.dataset.lsClose !== undefined) { close(); hooks.refocus(); return; }
    if (el.dataset.lsChip) { toggleChip(el.dataset.lsChip, el.dataset.value ?? ''); sync(); hooks.refocus(); return; }
    if (el.dataset.lsAct) {
      const act = el.dataset.lsAct;
      if (act === 'sing') { if (life.startShow()) { showDone = false; hooks.cheer?.(); } }
      else if (act === 'clap') { if (life.clap()) hooks.cheer?.(); }
      else if (act === 'cheer') { if (life.cheer()) hooks.cheer?.(); }
      sync(); hooks.refocus(); return;
    }
    if (el.dataset.lsGo !== undefined && openSpot !== 'stage') {
      const stall = openSpot as LifeStallSpot;
      life.order(stall, selection);
      sync(); hooks.refocus();
    }
  }, options);
  // 点击面板 / 信息卡空白处不触发场景点击；面板内按钮点击后保持键盘控制
  hud.addEventListener('pointerdown', event => { if ((event.target as HTMLElement).closest('.ls-panel,.ls-canteen')) event.stopPropagation(); }, options);

  return {
    open, close,
    isOpenFor(activity) { const spot = lifeSpotOf(activity); return !!spot && spot === openSpot; },
    get openSpot() { return openSpot; },
    update(activity, x, z) {
      // 食堂专属信息卡：玩家进入对应食堂一层室内或站在入口附近时展示参考内容。
      for (const id of [FIRST_CANTEEN_ID, HUAJIE_CANTEEN_ID]) {
        const hall = CANTEEN_HALLS[id];
        const atHall = insideHall(id, x, z) || Math.hypot(x - hall.entrance.x, z - hall.entrance.z) <= 5;
        cards[id].hidden = !atHall;
      }
      if (!openSpot) return;
      const life = getLife();
      if (!life) { close(); return; }
      const place = LIFE_LAYOUT[openSpot];
      if (Math.hypot(x - place.ax, z - place.az) > 7.2) { close(); return; }
      sync();
    },
    dispose() { abort.abort(); panel.remove(); hud.remove(); },
  };
}
