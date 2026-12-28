/**
 * 加载幕布上的流动标语。
 *
 * 标语会按节奏淡出 / 上移 / 淡入轮播，文字本身带一道流动的绿色光泽；
 * 加载完成时停在收尾句，避免幕布收起前还在半句上。
 */
export const LOADING_SLOGANS = [
  '向上 · 向善 · 从严 · 从实',
  '山水与书香，即将相遇',
  '风从韩江来，吹醒满园书声',
  '图书馆的灯，正为求知的人亮着',
  '操场上的风，记得每一次奔跑',
  '一袭白衣的梦想，从这里启程',
  '把脚步放慢，校园会向你走来',
  '云上校园，正为你缓缓展开',
  '一草一木，都在等你路过',
  '等一等，校园的故事马上开始。',
] as const;

export const LOADING_FINALE = '校园的故事，现在开始。';

export type LoadingSloganController = {
  /** 显示幕布时调用：重置到第一句并开始轮播。 */
  start(): void;
  /** 加载完成时调用：停止轮播并停在收尾句。 */
  finish(): void;
  dispose(): void;
};

export function mountLoadingSlogans(
  element: HTMLElement,
  interval = 2000,
  transition = 420,
): LoadingSloganController {
  // 注意：不再因为系统「关闭了动画效果」（prefers-reduced-motion: reduce，Windows 的
  // 「动画效果」关掉就会命中）而停在第一句不动。那种设置下 CSS 会把淡出淡入直接改成瞬时切换，
  // 标语照样轮播；「流动光泽」与进度条扫光见 style.css 的 reduced-motion 覆盖。
  let cursor = 1;
  let rotateTimer: ReturnType<typeof setTimeout> | undefined;
  let swapTimer: ReturnType<typeof setTimeout> | undefined;
  let running = false;

  const stopTimers = () => {
    if (rotateTimer !== undefined) clearTimeout(rotateTimer);
    if (swapTimer !== undefined) clearTimeout(swapTimer);
    rotateTimer = undefined;
    swapTimer = undefined;
  };

  /**
   * 直接换上新一句并重放一次「淡入上浮」的 CSS 动画（不靠 JS 定时器先把旧句淡出、再换字）。
   * 旧做法先给元素加 is-switching（opacity:0）再等 420ms 定时器换字：主线程一卡（搭建场景 /
   * 预热着色器常有数秒长任务），定时器回不来，标语就整段停在透明状态——看起来像「标语一直
   * 不显示，直到加载最后才出现」。现在文字立即替换，invisible 只是 CSS 关键帧的起点，动画在
   * 合成线程上跑完就一定是可见的；就算 JS 被卡住，标语也一直看得见。
   */
  const advance = () => {
    if (!running) return;
    const text = LOADING_SLOGANS[cursor % LOADING_SLOGANS.length];
    cursor += 1;
    element.textContent = text;
    element.classList.remove('is-switching');
    // 强制一次样式刷新，让同名动画能从头重放。
    void element.offsetWidth;
    element.classList.add('is-switching');
    swapTimer = setTimeout(() => {
      swapTimer = undefined;
      if (!running) return;
      element.classList.remove('is-switching');
    }, transition);
    rotateTimer = setTimeout(advance, interval);
  };

  return {
    start() {
      stopTimers();
      running = true;
      cursor = 1;
      element.classList.remove('is-switching', 'is-finale');
      element.textContent = LOADING_SLOGANS[0];
      rotateTimer = setTimeout(advance, interval);
    },
    finish() {
      running = false;
      stopTimers();
      element.classList.remove('is-switching');
      element.classList.add('is-finale');
      element.textContent = LOADING_FINALE;
    },
    dispose() {
      running = false;
      stopTimers();
    },
  };
}
