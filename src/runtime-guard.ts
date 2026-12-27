/**
 * 运行时兜底：全局异常提示、输入方式识别与指针状态统一复位。
 * 避免未捕获异常导致白屏 / 卡在加载幕布，以及切后台或旋转后摇杆 / 开火按键卡住。
 */
export const INPUT_RESET_EVENT = 'campus-input-reset';

export function installRuntimeGuards(onError: (message: string) => void): () => void {
  const abort = new AbortController();
  const { signal } = abort;
  let lastNotice = 0;

  const report = (kind: string, detail: unknown) => {
    const now = Date.now();
    if (now - lastNotice < 2000) return;
    lastNotice = now;
    console.warn(`[campus][${kind}]`, detail);
    onError('校园出现临时异常，已自动恢复；如持续无法进入请刷新页面');
  };

  window.addEventListener('error', event => {
    // 图片 / 音频等资源加载失败不会冒泡到 window，这里的 target 为 window 才是脚本异常。
    if (event.target && event.target !== window) return;
    report('error', event.message || event.error);
  }, { signal });
  window.addEventListener('unhandledrejection', event => report('rejection', event.reason), { signal });

  const resetInput = () => window.dispatchEvent(new Event(INPUT_RESET_EVENT));
  window.addEventListener('blur', resetInput, { signal });
  document.addEventListener('visibilitychange', resetInput, { signal });

  const root = document.querySelector<HTMLElement>('.experience');
  const coarse = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)') : null;
  const setInput = (mode: 'touch' | 'mouse') => { if (root) root.dataset.input = mode; };
  setInput(coarse?.matches ? 'touch' : 'mouse');
  window.addEventListener('pointerdown', event => {
    setInput(event.pointerType === 'touch' || event.pointerType === 'pen' ? 'touch' : 'mouse');
  }, { signal, passive: true });
  coarse?.addEventListener?.('change', event => setInput(event.matches ? 'touch' : 'mouse'), { signal });

  return () => abort.abort();
}
