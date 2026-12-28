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
  // 低端手机 / 老平板 / 核显：无 MSAA、无对数深度、DPR 1、1024 阴影、6 帧刷一次影子。
  // 第七批把 maxPixels 压到 90 万 + 最低分辨率 0.45，在 1700×966 的桌面窗口里只有 ~0.5 倍像素比
  // → 整屏发糊。现在把像素预算/清晰度下限提回来（1080p 窗口约 1:1），掉帧优先靠阴影与其它开销省，
  // 不再拿清晰度开刀。
  low: {
    antialias: false, logarithmicDepthBuffer: false, maxPixelRatio: 1, maxPixels: 1_600_000, minPixelRatio: .85,
    shadowMapSize: 1024, shadowType: 'pcf', shadowIntervalFrames: 6, sunShadowDelta: .1,
    minQualityScale: .8, slowFrameMs: 34, fastFrameMs: 24, spikeMs: 120, allowHiResShadow: false,
  },
  // 主流手机 / 没有独显的办公本：DPR 1.25、220 万像素、1024 阴影（2048 阴影贴图全场景重绘一次
  // 就要画 1500+ 个投影网格，弱显卡/核显很容易顶到 100ms 以上，这里直接砍回 1024）
  medium: {
    antialias: true, logarithmicDepthBuffer: true, maxPixelRatio: 1.25, maxPixels: 2_200_000, minPixelRatio: .85,
    shadowMapSize: 1024, shadowType: 'pcf', shadowIntervalFrames: 5, sunShadowDelta: .06,
    minQualityScale: .8, slowFrameMs: 36, fastFrameMs: 24, spikeMs: 130, allowHiResShadow: false,
  },
  // 独显台式 / 游戏本：DPR 1.5 且总像素封顶 320 万；阴影 2048 每 4 帧刷一次、不再升 4096
  high: {
    antialias: true, logarithmicDepthBuffer: true, maxPixelRatio: 1.5, maxPixels: 3_200_000, minPixelRatio: .9,
    shadowMapSize: 2048, shadowType: 'pcfSoft', shadowIntervalFrames: 4, sunShadowDelta: .05,
    minQualityScale: .82, slowFrameMs: 40, fastFrameMs: 25, spikeMs: 140, allowHiResShadow: false,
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

export type GpuKind = 'discrete' | 'integrated' | 'software' | 'unknown';

/** 读一次实际的 WebGL 显卡型号（读完立刻释放临时上下文，不占用 WebGL 上下文配额）。 */
export function detectRendererName(): string {
  try {
    if (typeof document === 'undefined') return '';
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') || canvas.getContext('webgl')) as WebGLRenderingContext | WebGL2RenderingContext | null;
    if (!gl) return '';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String((info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return '';
  }
}

/** 独显 / 核显 / 软件渲染判定：很多双显卡笔记本的浏览器默认跑在核显上，只按核数 + 内存会误判成高档。 */
export function classifyGpu(rendererName: string): GpuKind {
  const name = rendererName || '';
  if (!name) return 'unknown';
  if (/swiftshader|llvmpipe|softpipe|basic render|software/i.test(name)) return 'software';
  if (/nvidia|geforce|rtx|gtx|quadro|radeon\s*(rx|pro)|firepro|\barc\s*a\d/i.test(name)) return 'discrete';
  if (/intel|iris|uhd|hd graphics|radeon|vega|mali|adreno|powervr|apple/i.test(name)) return 'integrated';
  return 'unknown';
}

/** 老旧 / 超低功耗核显：直接按低档跑（高通骁龙本也归到这里）。 */
const WEAK_GPU = /uhd|hd graphics|610m|620m|660m|680m|radeon\(tm\)\s*graphics|vega\s*[38]|swiftshader|llvmpipe/i;

const UNSTABLE_KEY = 'campus-gpu-unstable';
/** 记下「这台机器丢过 WebGL 上下文」：接下来 14 天自动降一档，避免每次打开都反复卡死 / 白屏。 */
export function markGpuUnstable(): void {
  try { localStorage.setItem(UNSTABLE_KEY, String(Date.now())); } catch { /* 隐私模式忽略 */ }
}
export function gpuUnstableRecently(): boolean {
  try {
    const stamp = Number(localStorage.getItem(UNSTABLE_KEY) || 0);
    return stamp > 0 && Date.now() - stamp < 14 * 86400000;
  } catch { return false; }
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

/**
 * 解析最终画质档位。优先级：手动覆盖（?quality= / localStorage）> 显卡判定 > UA 判定；
 * 丢过上下文（campus-gpu-unstable）再自动降一档，直到用户手动指定档位为止。
 */
export function resolveQualityProfile(tier: QualityTier | null = null, rendererName: string | null = null): QualityProfile {
  if (tier) return { tier, ...PROFILES[tier] };
  const override = readOverride();
  if (override) return { tier: override, ...PROFILES[override] };
  let resolved = detectQualityTier();
  const gpu = rendererName ?? detectRendererName();
  const kind = classifyGpu(gpu);
  if (kind === 'software' || (kind === 'integrated' && WEAK_GPU.test(gpu))) resolved = 'low';
  else if (kind === 'integrated' && resolved === 'high') resolved = 'medium';
  if (gpuUnstableRecently()) resolved = resolved === 'high' ? 'medium' : 'low';
  return { tier: resolved, ...PROFILES[resolved] };
}