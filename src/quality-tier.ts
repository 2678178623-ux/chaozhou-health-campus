/**
 * 画质档位：按设备能力给「低端手机 / 中端手机·普通办公本 / 独显桌面」各一套渲染预算。
 *
 * 目标：普通电脑和手机不再长期贴着性能上限跑——像素总数封顶（而不是只封 DPR 倍数）、
 * 阴影贴图按档位给、掉帧时立刻降档，避免主线程被压到浏览器弹「页面无响应」。
 *
 * 手动覆盖（便于对比 / 救急）：
 *   - 地址加参数：?quality=low | medium | high
 *   - 控制台执行：localStorage.setItem('campus-quality', 'low') 后刷新；删除该键即恢复自动。
 */

export type QualityTier = 'low' | 'medium' | 'high';

export interface QualityProfile {
  tier: QualityTier;
  /** 是否开启 WebGL 多重采样抗锯齿（低端手机直接关掉）。 */
  antialias: boolean;
  /** 对数深度缓冲：桌面保留（远景厘米级贴花防 z-fighting）；低档机关掉，省下每像素写 gl_FragDepth 的开销。 */
  logarithmicDepthBuffer: boolean;
  /** 设备像素比上限。 */
  maxPixelRatio: number;
  /** 画布物理像素总数预算（width × height）。 */
  maxPixels: number;
  /** 降档后允许的最小像素比。 */
  minPixelRatio: number;
  /** 阴影贴图基准边长（px）。 */
  shadowMapSize: number;
  /** 阴影过滤类型。 */
  shadowType: 'basic' | 'pcf' | 'pcfSoft';
  /** 静止场景每隔几帧刷新一次阴影（行人 / 车辆 / 摆渡车的动态影子跟随）。 */
  shadowIntervalFrames: number;
  /** 太阳角度变化超过多少小时才重绘整张阴影（0.05h = 3 游戏分钟；1× 速度下约 1.5 秒一次）。 */
  sunShadowDelta: number;
  /** 自适应分辨率允许降到的最低 qualityScale。 */
  minQualityScale: number;
  /** 帧耗时 EWMA 超过它判慢（毫秒）。 */
  slowFrameMs: number;
  /** 帧耗时 EWMA 低于它判快（才允许回升）。 */
  fastFrameMs: number;
  /** 单帧超过它就立即降一档（毫秒）。 */
  spikeMs: number;
  /** 是否允许把阴影从基准档升一级（只有高档桌面，且整局只升一次）。 */
  allowHiResShadow: boolean;
}

type TierNumbers = Omit<QualityProfile, 'tier'>;

const PROFILES: Record<QualityTier, TierNumbers> = {
  // 低端手机 / 老平板：无 MSAA、无对数深度、DPR 1、1024 阴影、4 帧刷一次影子
  low: {
    antialias: false, logarithmicDepthBuffer: false, maxPixelRatio: 1, maxPixels: 1_200_000, minPixelRatio: .6,
    shadowMapSize: 1024, shadowType: 'pcf', shadowIntervalFrames: 4, sunShadowDelta: .08,
    minQualityScale: .55, slowFrameMs: 34, fastFrameMs: 22, spikeMs: 90, allowHiResShadow: false,
  },
  // 主流手机 / 没有独显的办公本：DPR 1.25、220 万像素、2048 阴影
  medium: {
    antialias: true, logarithmicDepthBuffer: true, maxPixelRatio: 1.25, maxPixels: 2_200_000, minPixelRatio: .65,
    shadowMapSize: 2048, shadowType: 'pcfSoft', shadowIntervalFrames: 3, sunShadowDelta: .05,
    minQualityScale: .6, slowFrameMs: 36, fastFrameMs: 22, spikeMs: 120, allowHiResShadow: false,
  },
  // 独显台式 / 游戏本：DPR 1.5 但总像素封顶 360 万（2560×1600 屏不再跑满 410 万 + 4×MSAA）
  high: {
    antialias: true, logarithmicDepthBuffer: true, maxPixelRatio: 1.5, maxPixels: 3_600_000, minPixelRatio: .7,
    shadowMapSize: 2048, shadowType: 'pcfSoft', shadowIntervalFrames: 2, sunShadowDelta: .05,
    minQualityScale: .7, slowFrameMs: 42, fastFrameMs: 24, spikeMs: 150, allowHiResShadow: true,
  },
};

function isTier(value: unknown): value is QualityTier {
  return value === 'low' || value === 'medium' || value === 'high';
}

/** 手动覆盖：地址栏 ?quality= 优先于 localStorage 里的 campus-quality。 */
function readOverride(): QualityTier | null {
  try {
    const fromUrl = new URLSearchParams(location.search).get('quality');
    if (isTier(fromUrl)) return fromUrl;
    const saved = localStorage.getItem('campus-quality');
    if (isTier(saved)) return saved;
  } catch {
    // 隐私模式 / 非浏览器环境：忽略覆盖，走自动判定。
  }
  return null;
}

/** 依据 UA、输入方式、屏幕短边、CPU 核数与内存给出档位。 */
export function detectQualityTier(): QualityTier {
  const override = readOverride();
  if (override) return override;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = nav.hardwareConcurrency || 4;
  const memory = nav.deviceMemory || 4;
  const ua = nav.userAgent || '';
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const touchPoints = nav.maxTouchPoints || 0;
  const screenShortSide = typeof screen !== 'undefined' ? Math.min(screen.width || 9999, screen.height || 9999) : 9999;
  const phoneUa = /Android|iPhone|iPod|Mobile|HarmonyOS/i.test(ua);
  const tabletUa = /iPad|Tablet/i.test(ua);
  const phone = phoneUa || (coarse && touchPoints > 0 && screenShortSide <= 500);
  const tablet = !phone && (tabletUa || (coarse && touchPoints > 0 && screenShortSide <= 1024));
  if (phone || tablet) return cores <= 6 || memory <= 4 ? 'low' : 'medium';
  // 桌面：低核数 / 小内存的轻薄本、办公本按中档，其余按高档。
  return cores <= 4 || memory <= 4 ? 'medium' : 'high';
}

export function resolveQualityProfile(tier: QualityTier = detectQualityTier()): QualityProfile {
  return { tier, ...PROFILES[tier] };
}