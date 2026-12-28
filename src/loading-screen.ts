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

  const advance = () => {
    if (!running) return;
    const text = LOADING_SLOGANS[cursor % LOADING_SLOGANS.length];
    cursor += 1;
    element.classList.add('is-switching');
    swapTimer = setTimeout(() => {
      swapTimer = undefined;
      if (!running) return;
      element.textContent = text;
      element.classList.remove('is-switching');
      rotateTimer = setTimeout(advance, interval);
    }, transition);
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
