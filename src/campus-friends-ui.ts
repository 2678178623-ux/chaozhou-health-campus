import './campus-friends.css';
import { friendGifts, type CampusFriends, type FriendView } from './campus-friends';

const heartSvg = '<svg class="cf-heart" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.6-4.7-9.6-9.2C.9 8.5 3 4.8 6.6 4.8c2.1 0 3.7 1.1 5.4 3 1.7-1.9 3.3-3 5.4-3 3.6 0 5.7 3.7 4.2 7C19.6 16.3 12 21 12 21z"/></svg>';

const giftArt = [
  '<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="cfg0" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffc64a"/><stop offset="1" stop-color="#ff9a2b"/></linearGradient></defs><path d="M16 8 22 5l4 4 4-4 4 4 4-4 4 4 4-1-2 8H18Z" fill="#ff8b25"/><rect x="15" y="14" width="34" height="44" rx="5" fill="url(#cfg0)"/><rect x="19" y="19" width="26" height="21" rx="4" fill="#fff4d6" opacity=".94"/><text x="32" y="34" text-anchor="middle" font-size="12" font-weight="900" fill="#8a4310" font-family="Microsoft YaHei,PingFang SC,sans-serif">薯片</text><circle cx="32" cy="48" r="7" fill="#ffe07a" stroke="#e8a53a" stroke-width="1.5"/><circle cx="29.6" cy="46" r="1" fill="#c9882a"/><circle cx="34.4" cy="46" r="1" fill="#c9882a"/><path d="M28.6 50.2q3.4 2.6 6.8 0" stroke="#c9882a" stroke-width="1.3" fill="none" stroke-linecap="round"/></svg>',
  '<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="cfg1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb3c4"/><stop offset="1" stop-color="#ff8fae"/></linearGradient></defs><rect x="15" y="10" width="34" height="46" rx="5" fill="url(#cfg1)"/><rect x="15" y="10" width="34" height="10" rx="5" fill="#ff7fa4"/><rect x="19" y="23" width="26" height="28" rx="4" fill="#fff1f4"/><text x="32" y="32.6" text-anchor="middle" font-size="9.5" font-weight="900" fill="#d4536f" font-family="Microsoft YaHei,PingFang SC,sans-serif">草莓</text><circle cx="32" cy="44" r="7.4" fill="#f7d391" stroke="#e6b060" stroke-width="1.4"/><path d="M32 48c-5-4-4-8 0-6 4-2 5 2 0 6Z" fill="#ff5d7d"/><circle cx="42.5" cy="22.5" r="4" fill="#ff4f6b"/><path d="M40.5 19.6 42.5 17.6l2 2" stroke="#3d9a55" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>',
  '<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="cfg2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#237a67"/><stop offset="1" stop-color="#155445"/></linearGradient></defs><rect x="14" y="8" width="36" height="48" rx="4" fill="url(#cfg2)"/><rect x="14" y="8" width="6" height="48" rx="2" fill="#0f4034"/><rect x="23" y="13" width="24" height="31" rx="3" fill="#f6efdc"/><text x="35" y="26.5" text-anchor="middle" font-size="9" font-weight="900" fill="#1c5a4b" font-family="Microsoft YaHei,PingFang SC,sans-serif">潮卫</text><text x="35" y="38.5" text-anchor="middle" font-size="9" font-weight="900" fill="#1c5a4b" font-family="Microsoft YaHei,PingFang SC,sans-serif">手记</text><path d="M26 47V39l4 3Z" fill="#e2b34a"/><rect x="23" y="47" width="24" height="2.6" rx="1.3" fill="#e2b34a"/></svg>',
];

/** 校园好友社交面板（与参考视频同款的米白卡片：姓名/社团/5 颗红心/台词/聊一聊/再见 + 送份礼物）。 */
export function mountFriendsUI(root: HTMLElement, getFriends: () => CampusFriends | null, onClose?: () => void) {
  const hearts = Array.from({ length: 5 }, () => heartSvg).join('');
  const gifts = friendGifts.map((gift, index) =>
    `<button class="cf-gift cf-g${index}" data-gift="${index}" type="button" aria-label="送${gift.name}"><i class="cf-gnum">${index + 1}</i><span class="cf-gico">${giftArt[index]}</span><b>${gift.name}</b></button>`).join('');
  root.insertAdjacentHTML('beforeend', `
    <dialog class="cf-dialog" aria-label="校园好友" aria-modal="false">
      <div class="cf-left">
        <div class="cf-head"><b id="cf-name"></b><span class="cf-club" id="cf-club"></span><div class="cf-hearts" id="cf-hearts">${hearts}</div></div>
        <p class="cf-text" id="cf-text" aria-live="polite"></p>
        <div class="cf-btns">
          <button class="cf-btn cf-green" id="cf-chat" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5h16v11H12l-4.6 3.4v-3.4H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8.2 10.2h7.6M8.2 13h4.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>聊一聊<kbd>空格</kbd></button>
          <button class="cf-btn cf-plain" id="cf-bye" type="button">再见<kbd>Esc</kbd></button>
        </div>
      </div>
      <div class="cf-sep"></div>
      <div class="cf-right">
        <div class="cf-gift-head"><span class="cf-gift-t"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 9.5h17V12h-17zM5 12h14v8.5H5z" fill="currentColor"/><path d="M12 9.5V21M12 9.5C10 6 6.6 5.2 6 7.2c-.4 1.6 2.6 2.3 6 2.3zM12 9.5c2-3.5 5.4-4.3 6-2.3.4 1.6-2.6 2.3-6 2.3z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>送份礼物</span><em class="cf-gift-state" id="cf-gift-state">选一件送给对方</em></div>
        <div class="cf-gifts" id="cf-gifts">${gifts}</div>
      </div>
    </dialog>
    <div class="cf-fx" aria-hidden="true"></div>
    <div class="cf-toast" aria-live="polite" hidden></div>
  `);
  const dialog = root.querySelector<HTMLDialogElement>('dialog.cf-dialog')!;
  const nameEl = root.querySelector<HTMLElement>('#cf-name')!;
  const clubEl = root.querySelector<HTMLElement>('#cf-club')!;
  const heartEls = Array.from(root.querySelectorAll<SVGElement>('#cf-hearts .cf-heart'));
  const textEl = root.querySelector<HTMLElement>('#cf-text')!;
  const giftState = root.querySelector<HTMLElement>('#cf-gift-state')!;
  const giftEls = Array.from(root.querySelectorAll<HTMLButtonElement>('#cf-gifts .cf-gift'));
  const fx = root.querySelector<HTMLElement>('.cf-fx')!;
  const toastEl = root.querySelector<HTMLElement>('.cf-toast')!;
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let current: string | null = null;
  let busy = false, giveTimer = 0, toastTimer = 0;

  function showLine(text: string) {
    if (textEl.textContent === text) return;
    textEl.textContent = text;
    textEl.classList.remove('hop');
    void textEl.offsetWidth;
    textEl.classList.add('hop');
  }
  function renderHearts(aff: number, pulse = false) {
    let lit = 0;
    heartEls.forEach((heart, index) => {
      const on = index < aff;
      heart.classList.toggle('on', on);
      heart.classList.remove('pop');
      if (on && pulse && index === aff - 1) { void (heart as unknown as HTMLElement).offsetWidth; heart.classList.add('pop'); }
      if (on) lit++;
    });
    return lit;
  }
  function setGiftState(aff: number) {
    giftState.textContent = aff >= 5 ? '已是好朋友' : '选一件送给对方';
    giftState.classList.toggle('done', aff >= 5);
    giftEls.forEach(el => el.classList.toggle('is-off', aff >= 5));
  }
  function clearSelection() { giftEls.forEach(el => el.classList.remove('is-selected')); }
  function toast(message: string) {
    toastEl.textContent = message;
    toastEl.hidden = false;
    toastEl.classList.remove('pop'); void toastEl.offsetWidth; toastEl.classList.add('pop');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { toastEl.hidden = true; }, 2200);
  }
  function floatHearts(count: number, big: boolean) {
    if (reduced) return;
    for (let i = 0; i < count; i++) {
      const span = document.createElement('span');
      span.className = big ? 'cf-heartfly big' : 'cf-heartfly';
      span.textContent = '♥';
      span.style.left = `${50 + (Math.random() - .5) * 16}%`;
      span.style.setProperty('--dx', `${(Math.random() - .5) * 140}px`);
      span.style.animationDelay = `${i * 75}ms`;
      fx.appendChild(span);
      window.setTimeout(() => span.remove(), 1350 + i * 75);
    }
  }
  function celebrate(view: FriendView) {
    setGiftState(5);
    floatHearts(5, true);
    toast(`你和 ${view.name} 成了好朋友！`);
  }
  function refresh(view: FriendView) {
    nameEl.textContent = view.name;
    clubEl.textContent = view.club;
    renderHearts(view.aff);
    setGiftState(view.aff);
    clearSelection();
  }

  function open(id: string) {
    const friends = getFriends();
    const view = friends?.get(id);
    if (!friends || !view) return;
    current = id; busy = false;
    window.clearTimeout(giveTimer);
    refresh(view);
    showLine(view.greeting);
    if (!dialog.open) dialog.show();
    root.classList.add('cf-talking');
  }
  function close() {
    if (!dialog.open) return;
    dialog.close();
    root.classList.remove('cf-talking');
    current = null; busy = false;
    window.clearTimeout(giveTimer);
    clearSelection();
    onClose?.();
  }
  function chat() {
    if (!current || busy) return;
    const friends = getFriends();
    const result = friends?.chat(current);
    if (!friends || !result) return;
    const view = friends.get(current);
    showLine(result.line);
    renderHearts(result.aff, true);
    if (result.becameFriend && view) celebrate(view);
    else if (result.leveled) { floatHearts(1, false); toast(`聊得不错 · ${view?.name ?? '好友'} 好感 +1`); }
  }
  function give(index: number) {
    if (!current || busy) return;
    const friends = getFriends();
    const view = friends?.get(current);
    const result = friends?.give(current, index);
    if (!friends || !view || !result) return;
    if (!result.ok) {
      showLine('我们已经是好朋友啦，礼物你留着吧，常来聊聊天就好。');
      floatHearts(1, false);
      return;
    }
    busy = true;
    clearSelection();
    const card = giftEls[index];
    card?.classList.add('is-selected');
    showLine(`（把${result.gift}递了过去…）`);
    giftState.textContent = `正在递给 ${view.name}`;
    giftState.classList.remove('done');
    window.clearTimeout(giveTimer);
    giveTimer = window.setTimeout(() => {
      busy = false;
      if (current !== view.id) return;
      const after = friends.get(view.id) ?? view;
      showLine(result.line);
      renderHearts(after.aff, true);
      setGiftState(after.aff);
      clearSelection();
      if (result.becameFriend) celebrate(after);
      else {
        floatHearts(result.love ? 2 : 1, result.love);
        toast(result.love ? `${result.gift} 正合心意 · 好感 +2` : `礼物送到啦 · ${view.name} 好感 +1`);
      }
    }, reduced ? 420 : 680);
  }

  dialog.querySelector('#cf-chat')!.addEventListener('click', chat);
  dialog.querySelector('#cf-bye')!.addEventListener('click', close);
  giftEls.forEach((el, index) => el.addEventListener('click', () => give(index)));
  dialog.addEventListener('pointerdown', event => event.stopPropagation());
  const onKey = (event: KeyboardEvent) => {
    if (!dialog.open) return;
    const code = event.code;
    if (code === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (code === 'Space' || code === 'KeyE') { event.preventDefault(); event.stopPropagation(); if (!event.repeat) chat(); return; }
    if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') { event.preventDefault(); event.stopPropagation(); if (!event.repeat) give(Number(code.slice(5)) - 1); return; }
    if (code === 'Tab') { event.stopPropagation(); return; }
  };
  const abort = new AbortController();
  window.addEventListener('keydown', onKey, { signal: abort.signal });
  return {
    open, close,
    get isOpen() { return dialog.open; },
    get currentId() { return current; },
    dispose() { close(); window.clearTimeout(toastTimer); abort.abort(); dialog.remove(); fx.remove(); toastEl.remove(); root.classList.remove('cf-talking'); },
  };
}

export type FriendsUI = ReturnType<typeof mountFriendsUI>;
