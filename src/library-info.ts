/**
 * 潮州卫生健康职业学院图书馆 · 开放信息与入馆须知。
 *
 * 文案依据用户提供的小红书参考帖整理：
 * - 《潮卫图书馆大揭秘2.0》：整洁明亮、内设卫生间；开馆时间周一闭馆 / 周二-周日 8:30-21:30；
 *   保持安静、手机静音，不大声说话、朗读、追逐打闹，不长期占座、不占位，丢失责任自负。
 * - 《知识与健康交汇的场所》：违禁物品（易燃易爆、管制刀具、食品饮料除瓶装水外）；
 *   保持安静（禁止大声喧哗、接打电话、播放音频视频）；爱护公物（不得涂画、批注、撕页）；
 *   有序取放（及时归位，无法确定位置可放指定「还书点」）。
 *
 * 本模块不依赖 Three.js 与 DOM，便于三维场景、HUD 卡片与单元测试共用同一份文案。
 */

export const LIBRARY_NAME = '图书馆';
export const LIBRARY_ORG = '潮州卫生健康职业学院图书馆';

export const LIBRARY_HOURS = {
  /** 周二至周日开馆时段（分钟，从 0 点起算）。 */
  openMinute: 8 * 60 + 30,
  closeMinute: 21 * 60 + 30,
  label: '周二至周日 8:30—21:30',
  closedLabel: '周一闭馆',
  shortLabel: '周二至周日 8:30—21:30 · 周一闭馆',
} as const;

export interface LibraryRule {
  key: 'hours' | 'quiet' | 'items' | 'care' | 'shelve' | 'seat';
  title: string;
  text: string;
}

/** 入馆须知全文（牌示、室内展板与 HUD 共用）。 */
export const LIBRARY_RULES: LibraryRule[] = [
  { key: 'hours', title: '开放时间', text: '周二至周日 8:30—21:30，周一闭馆。' },
  { key: 'quiet', title: '保持安静', text: '馆内不大声说话、朗读、追逐打闹；手机请调至静音，接打电话、播放音频视频请到馆外。' },
  { key: 'items', title: '违禁物品', text: '严禁携带易燃易爆、管制刀具等危险物品，以及食品、饮料（瓶装水除外）入馆，防止污染图书和设备。' },
  { key: 'care', title: '爱护公物', text: '不得在书刊上涂画、批注、撕页，违者按规定赔偿并追究责任。' },
  { key: 'shelve', title: '有序取放', text: '取阅书刊后请及时归位；无法确定位置可放在指定「还书点」，由工作人员整理。' },
  { key: 'seat', title: '文明阅读', text: '不长期占座、不占位；个人物品请随身保管，丢失责任自负。' },
];

/** 卡片上的一句话提示（帖子原文关键词）。 */
export const LIBRARY_CARD_TIPS = ['保持安静 · 手机静音', '不长期占座 · 不占位', '食品饮料（瓶装水除外）不入馆', '阅后归位或放「还书点」'] as const;

/** 立柱与墙面上的核心价值观宣传画（参考帖照片中为红蓝底竖幅）。 */
export const LIBRARY_POSTERS = [
  { title: '自由 平等', theme: 'red' },
  { title: '公正 法治', theme: 'blue' },
  { title: '爱国 敬业', theme: 'blue' },
  { title: '诚信 友善', theme: 'red' },
] as const;

/** 大厅木饰面与书吧里的标语（参考帖大厅内景）。 */
export const LIBRARY_SLOGANS = {
  feature: ['读书', '读好书', '好读书'],
  ladder: '书籍是人类进步的阶梯',
  study: '立身以立学为先，立学以读书为本',
  scroll: '书香满园',
  nook: '休闲阅览区',
  quietRoom: '安静自习区',
  leisureRoom: '休闲阅览区',
} as const;

/** 馆内功能分区名称（用于 HUD 位置提示与三维分区标识）。 */
export type LibraryZone = 'atrium' | 'quiet' | 'leisure';

export const LIBRARY_ZONE_LABELS: Record<LibraryZone, string> = {
  atrium: '一层中庭 · 总服务台',
  quiet: '安静自习区',
  leisure: '休闲阅览区 · 书吧',
};

export interface LibraryOpenState {
  open: boolean;
  status: 'open' | 'closed-day' | 'before-open' | 'after-close';
  /** 短状态，如「开放中」「今日周一闭馆」。 */
  label: string;
  /** 一行说明，如「今日 8:30—21:30，21:30 闭馆。」 */
  detail: string;
}

/**
 * 按当前本地时间判断开馆状态：周二至周日 8:30—21:30，周一闭馆。
 */
export function libraryOpenState(now: Date = new Date()): LibraryOpenState {
  const day = now.getDay();
  const minutes = now.getHours() * 60 + now.getMinutes();
  if (day === 1) {
    return { open: false, status: 'closed-day', label: '今日周一闭馆', detail: `${LIBRARY_HOURS.label}，${LIBRARY_HOURS.closedLabel}。` };
  }
  if (minutes < LIBRARY_HOURS.openMinute) {
    return { open: false, status: 'before-open', label: '暂未开馆', detail: '今日 8:30 开馆，21:30 闭馆。' };
  }
  if (minutes >= LIBRARY_HOURS.closeMinute) {
    return { open: false, status: 'after-close', label: '今日已闭馆', detail: day === 0 ? '明日周一闭馆，周二 8:30 开馆。' : '明日 8:30 开馆。' };
  }
  return { open: true, status: 'open', label: '开放中', detail: '今日 8:30—21:30，21:30 闭馆。' };
}
