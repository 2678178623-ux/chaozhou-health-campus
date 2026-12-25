import three152Url from './games/three-r152.min.js?url';
import refereeJsUrl from './games/referee.js?url';
import refereeCssUrl from './games/hud-ref.css?url';
import stickJsUrl from './games/stick.js?url';
import stickCssUrl from './games/stick.css?url';
import './legacy-games.css';

/* ============================================================================
   完整版小游戏接入（直接复用 WorkBuddy 工程里的完整版玩法本体）
   ----------------------------------------------------------------------------
   - referee : 「非常公平公正的裁判」11 人制世界杯小组赛（自建 Three.js 场景 / HUD / 主循环）
   - football: 「火柴人足球」街机 2D 横版 3V3（纯 Canvas 2D + WebAudio）
   两者都以全屏宿主层挂进潮州校园页面：比赛期间隐藏漫游 HUD，退出时销毁实例、
   卸载临时注入的样式并回到校园。裁判玩法依赖全局 THREE（r152 UMD），仅在首次进入时加载。
   ========================================================================== */

export type LegacyGameKind = 'referee' | 'football';

type LegacyInstance = { destroy?: () => void; restart?: () => void; pause?: () => void; resume?: () => void };
type LegacyApi = { mount: (container: Element, opts: Record<string, unknown>) => LegacyInstance | null };

type LegacyOptions = {
  onExit?: (flag?: boolean) => void;
};

declare global {
  interface Window {
    RefGame?: LegacyApi;
    StickGame?: LegacyApi;
    THREE?: unknown;
  }
}

const scriptCache = new Map<string, Promise<void>>();
const styleCache = new Map<string, Promise<void>>();

function loadScript(src: string): Promise<void> {
  const cached = scriptCache.get(src);
  if (cached) return cached;
  const promise = new Promise<void>((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src;
    el.async = false;
    el.dataset.wkLegacy = 'script';
    el.addEventListener('load', () => resolve(), { once: true });
    el.addEventListener('error', () => { scriptCache.delete(src); el.remove(); reject(new Error('script failed: ' + src)); }, { once: true });
    document.head.append(el);
  });
  scriptCache.set(src, promise);
  return promise;
}

/** 比赛期间临时挂载完整版样式（其中包含 html/body 基础样式），退出时移除恢复校园样式。 */
function attachStyle(href: string): HTMLLinkElement {
  const el = document.createElement('link');
  el.rel = 'stylesheet';
  el.href = href;
  el.dataset.wkLegacy = 'style';
  document.head.append(el);
  return el;
}

function waitStyle(el: HTMLLinkElement): Promise<void> {
  return new Promise<void>((resolve) => {
    if (el.sheet) { resolve(); return; }
    el.addEventListener('load', () => resolve(), { once: true });
    el.addEventListener('error', () => resolve(), { once: true });
  });
}

export type LegacyGameHandle = {
  readonly kind: LegacyGameKind;
  readonly ready: boolean;
  dispose(): void;
};

let current: { kind: LegacyGameKind; host: HTMLElement; dispose: () => void } | null = null;

export function stopLegacyGame() {
  current?.dispose();
  current = null;
}

/**
 * 把完整版小游戏以全屏宿主层挂进当前页面。
 * 返回句柄的 dispose() 会销毁实例并彻底清理临时 DOM / 样式 / body 状态类。
 */
export function startLegacyGame(kind: LegacyGameKind, options: LegacyOptions = {}): LegacyGameHandle {
  if (current) { current.dispose(); current = null; }

  const host = document.createElement('div');
  host.className = 'wk-legacy-host';
  host.dataset.wkLegacyGame = kind;
  host.tabIndex = -1;
  host.setAttribute('role', 'application');
  host.setAttribute('aria-label', kind === 'referee' ? '非常公平公正的裁判' : '火柴人足球');
  document.body.append(host);
  document.body.classList.add('wk-game-on');
  // 让潮州漫游的键盘/指针处理器失去焦点（完整版自行监听 window 键盘）。
  (document.activeElement as HTMLElement | null)?.blur?.();
  host.focus({ preventScroll: true });

  const styles: HTMLLinkElement[] = [];
  let instance: LegacyInstance | null = null;
  let disposed = false;
  let exited = false;
  let ready = false;

  const cleanup = () => {
    if (instance) { try { instance.destroy?.(); } catch { /* 忽略销毁异常 */ } instance = null; }
    host.remove();
    for (const el of styles) el.remove();
    styles.length = 0;
    document.body.classList.remove('wk-game-on', 'playing', 'mode-ref', 'mode-stick', 'mode-player', 'hud-off');
    for (const cls of ['mode-ref', 'mode-stick', 'mode-player']) host.classList.remove(cls);
    window.dispatchEvent(new Event('resize'));
  };

  const exit = (flag?: boolean) => {
    if (exited) return;
    exited = true;
    options.onExit?.(flag);
  };

  const handle: LegacyGameHandle = {
    kind,
    get ready() { return ready; },
    dispose() {
      if (disposed) return;
      disposed = true;
      cleanup();
      if (current?.host === host) current = null;
    },
  };
  current = { kind, host, dispose: () => handle.dispose() };

  const boot = async () => {
    if (kind === 'referee') {
      const link = attachStyle(refereeCssUrl);
      styles.push(link);
      await waitStyle(link);
      if (disposed) { return; }
      if (!window.THREE) await loadScript(three152Url);
      if (disposed) { return; }
      if (!window.RefGame) await loadScript(refereeJsUrl);
      if (disposed) { return; }
      const api = window.RefGame;
      if (!api) throw new Error('RefGame unavailable');
      instance = api.mount(host, {
        role: 'ref',
        againText: '再来一场',
        backText: '返回校园',
        onExit: (flag: boolean) => exit(flag),
      });
    } else {
      const link = attachStyle(stickCssUrl);
      styles.push(link);
      await waitStyle(link);
      if (disposed) { return; }
      if (!window.StickGame) await loadScript(stickJsUrl);
      if (disposed) { return; }
      const api = window.StickGame;
      if (!api) throw new Error('StickGame unavailable');
      instance = api.mount(host, {
        againText: '再来一场',
        backText: '返回校园',
        onExit: (flag: boolean) => exit(flag),
      });
    }
    if (!instance) throw new Error('legacy game mount returned null');
    if (disposed) return;
    ready = true;
    host.focus({ preventScroll: true });
  };

  void boot().catch((error) => {
    console.error('[legacy-games] 完整版小游戏加载失败', error);
    if (!disposed) { handle.dispose(); exit(true); }
  });

  return handle;
}
