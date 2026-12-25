/**
 * 027 宿舍 × 校园漫游的衔接层
 * ------------------------------------------------------------------
 * 在校园漫游（?walk=...）里，走到「学生宿舍④」附近会出现「走进 027 宿舍」入口；
 * 点击后由本模块把 /dorm-027.html（嵌入模式）作为全屏内嵌场景盖在校园之上。
 * 宿舍页通过 postMessage({type:'dorm-027:exit'}) 或 Esc 请求退出，本模块负责淡出并交还键盘。
 */

export interface Dorm027OverlayOptions {
  onOpen?: () => void;
  onClose?: () => void;
}

export interface Dorm027OverlayHandle {
  open(): void;
  close(immediate?: boolean): void;
  readonly isOpen: boolean;
  dispose(): void;
}

/** 学生宿舍④在漫游场景中的两处落脚点：外卖架旁的活动区（漫游目的地）与宿舍④楼前。 */
const DORM027_SPOTS: readonly { x: number; z: number; r: number }[] = [
  { x: -54, z: -280, r: 16 },
  { x: -110, z: -312, r: 16 },
];

/** 玩家是否站在「学生宿舍④」可进入 027 宿舍的范围内。 */
export function dorm027Near(x: number, z: number): boolean {
  for (const spot of DORM027_SPOTS) {
    if (Math.hypot(x - spot.x, z - spot.z) <= spot.r) return true;
  }
  return false;
}

const STYLE_ID = 'dorm027-embed-style';
const STYLE = `
.dorm027-layer{position:fixed;inset:0;z-index:3000;background:#edf0e8;opacity:0;visibility:hidden;overflow:hidden;
  transition:opacity .34s ease,visibility .34s ease;font-family:'PingFang SC','Microsoft YaHei','Noto Sans SC',system-ui,sans-serif;
  -webkit-tap-highlight-color:transparent}
.dorm027-layer.open{opacity:1;visibility:visible}
.dorm027-layer[hidden]{display:none}
.dorm027-frame{position:absolute;inset:0;width:100%;height:100%;border:0;display:block;background:#edf0e8;
  transform:scale(1.02);transition:transform .55s cubic-bezier(.2,.7,.2,1)}
.dorm027-layer.open .dorm027-frame{transform:none}
.dorm027-bar{position:absolute;left:0;top:0;z-index:2;display:flex;align-items:center;gap:10px;pointer-events:none;
  padding:max(16px,env(safe-area-inset-top)) 0 0 max(18px,env(safe-area-inset-left))}
.dorm027-back{pointer-events:auto;appearance:none;display:inline-flex;align-items:center;gap:8px;cursor:pointer;
  padding:11px 17px 11px 12px;border-radius:999px;border:1px solid rgba(255,255,255,.7);
  background:rgba(250,247,240,.88);backdrop-filter:blur(14px) saturate(1.1);color:#1d2420;
  font:600 13.5px/1 inherit;letter-spacing:.05em;box-shadow:0 10px 30px rgba(20,28,24,.2);
  transition:transform .16s ease,background .2s ease,box-shadow .2s ease}
.dorm027-back:hover{background:#fffdf7;box-shadow:0 12px 34px rgba(20,28,24,.26)}
.dorm027-back:active{transform:scale(.95)}
.dorm027-back:focus-visible{outline:3px solid #4d7f6c;outline-offset:3px}
.dorm027-back svg{width:16px;height:16px;flex:none}
.dorm027-tag{pointer-events:none;padding:10px 13px;border-radius:999px;background:rgba(29,36,32,.62);color:#f7f3e8;
  font:600 11.5px/1 inherit;letter-spacing:.08em;backdrop-filter:blur(10px);white-space:nowrap}
@media (max-width:560px){.dorm027-tag{display:none}.dorm027-back{padding:10px 14px 10px 10px;font-size:12.5px}}
`;

export function mountDorm027Overlay(options: Dorm027OverlayOptions = {}): Dorm027OverlayHandle {
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = STYLE;
    document.head.appendChild(style);
  }

  const layer = document.createElement('div');
  layer.className = 'dorm027-layer';
  layer.id = 'dorm027-layer';
  layer.hidden = true;
  layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML = `
    <iframe class="dorm027-frame" title="027 宿舍 · 六人间上床下桌" allow="fullscreen"></iframe>
    <div class="dorm027-bar">
      <button type="button" class="dorm027-back" aria-label="返回校园">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5"/><path d="M8.4 12H20"/></svg>
        <span>返回校园</span>
      </button>
      <span class="dorm027-tag">学生宿舍④ · 027 室</span>
    </div>`;
  document.body.appendChild(layer);

  const frame = layer.querySelector('iframe')!;
  const back = layer.querySelector<HTMLButtonElement>('.dorm027-back')!;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  let open = false;
  let closeTimer = 0;

  const onKeyDown = (event: KeyboardEvent) => {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeOverlay();
      return;
    }
    // 焦点在 iframe 里时，按键不会冒泡到父页面；能到这里的是发给校园页面的按键，全部拦下，
    // 免得在宿舍里按 WASD 时，背后的角色也跟着走。
    event.stopImmediatePropagation();
  };
  const onMessage = (event: MessageEvent) => {
    if (!open || event.origin !== location.origin || event.source !== frame.contentWindow) return;
    const data = event.data as { type?: unknown } | null;
    if (data && data.type === 'dorm-027:exit') closeOverlay();
  };
  const onFrameLoad = () => {
    if (!open) return;
    try {
      frame.focus({ preventScroll: true });
    } catch {
      /* 个别内嵌浏览器不支持 focus 选项 */
    }
  };

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('message', onMessage);
  frame.addEventListener('load', onFrameLoad);
  back.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    closeOverlay();
  });

  function openOverlay() {
    if (open) return;
    open = true;
    window.clearTimeout(closeTimer);
    // 每次进入都是一间干净的 027：从门口、白天开始
    frame.src = new URL('dorm-027.html?embed=1', document.baseURI).href;
    layer.hidden = false;
    layer.setAttribute('aria-hidden', 'false');
    document.body.classList.add('dorm027-open');
    // 先让浏览器按「隐藏 → 显示」刷新一次样式，再加 open 才能稳定触发淡入过渡
    if (reducedMotion) layer.classList.add('open');
    else {
      void layer.offsetWidth;
      layer.classList.add('open');
    }
    options.onOpen?.();
  }

  function closeOverlay(immediate = false) {
    if (!open) return;
    open = false;
    layer.classList.remove('open');
    layer.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('dorm027-open');
    const finish = () => {
      if (open) return;
      layer.hidden = true;
      try {
        frame.blur();
      } catch {
        /* ignore */
      }
    };
    window.clearTimeout(closeTimer);
    if (immediate || reducedMotion) finish();
    else closeTimer = window.setTimeout(finish, 360);
    options.onClose?.();
  }

  function dispose() {
    window.clearTimeout(closeTimer);
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('message', onMessage);
    frame.removeEventListener('load', onFrameLoad);
    layer.remove();
  }

  return {
    open: openOverlay,
    close: closeOverlay,
    get isOpen() {
      return open;
    },
    dispose,
  };
}
