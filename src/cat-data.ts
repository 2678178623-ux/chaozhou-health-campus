import type { CatLook } from './cat-model';

export type CatProfile = {
  id: string;
  name: string;
  alias?: string;
  description: string;
  look: CatLook;
  zone: CatZone;
};

export type CatZone = 'library' | 'canteen' | 'dorm' | 'sports' | 'teaching';

export const catZones: Record<CatZone, string> = {
  library: '图书馆广场',
  canteen: '第一饭堂',
  dorm: '宿舍区',
  sports: '室外球场',
  teaching: '教学楼',
};

// Colors, markings and poses are authored individually from the campus-cat poster.
// Variants provide each model a stable, distinct marking seed.
export const campusCats: readonly CatProfile[] = [
  {
    id: 'han-jun', name: '韩俊', alias: '俊俊',
    description: '公猫、已绝育，黑白夹浅橘的花色，海报里年纪最大，脾气最稳定。',
    look: { coat: '#292624', light: '#eee8d9', dark: '#151719', eyes: '#d5ad58', pattern: 'calico', pose: 'stand', size: 1.05, variant: 0 },
    zone: 'dorm',
  },
  {
    id: 'dai-dai', name: '呆呆',
    description: '已绝育的母猫，白底配灰虎斑；心情变化时有点傲娇。',
    look: { coat: '#92918b', light: '#eee9dc', dark: '#555753', eyes: '#c9b66b', pattern: 'tabby-white', pose: 'sit', size: 1.00, variant: 1 },
    zone: 'dorm',
  },
  {
    id: 'ma-que', name: '麻雀',
    description: '母猫，暖灰褐色雀猫虎斑，琥珀色眼睛，海报注明待绝育。',
    look: { coat: '#806a58', light: '#b8a28a', dark: '#423a34', eyes: '#b78645', pattern: 'tabby', pose: 'sit', size: 1.04, variant: 2 },
    zone: 'teaching',
  },
  {
    id: 'ma-ci', name: '麻糍', alias: '麻雀女儿',
    description: '麻雀的女儿，已绝育的母雀猫，深灰褐毛色带浅色胸口与面部斑纹。',
    look: { coat: '#554b45', light: '#d6c8b6', dark: '#302c2a', eyes: '#aabaca', pattern: 'mask', pose: 'paw', size: 0.92, variant: 3 },
    zone: 'teaching',
  },
  {
    id: 'xiao-beng-ya', name: '小崩牙', alias: '对眼',
    description: '已绝育的母狸花猫，浅橘虎斑毛色，海报也叫她“对眼”。',
    look: { coat: '#c08c51', light: '#e8d0a2', dark: '#765738', eyes: '#a6a35f', pattern: 'tabby', pose: 'sit', size: 0.96, variant: 4 },
    zone: 'sports',
  },
  {
    id: 'xiao-bai', name: '小白',
    description: '未绝育的公猫，通身白色，淡琥珀色眼睛。',
    look: { coat: '#eeeae1', light: '#fffaf0', dark: '#c9c3b8', eyes: '#d0b987', pattern: 'white', pose: 'stand', size: 0.94, variant: 5 },
    zone: 'dorm',
  },
  {
    id: 'xiao-hu', name: '小虎',
    description: '公狸花猫，棕灰虎斑毛色，黄绿色眼睛。',
    look: { coat: '#82715e', light: '#d0bda0', dark: '#413b35', eyes: '#a7aa6a', pattern: 'tabby', pose: 'paw', size: 0.93, variant: 6 },
    zone: 'sports',
  },
  {
    id: 'huang-mao', name: '黄毛',
    description: '未绝育的大体型公橘猫，金橘色虎斑毛色；海报里直呼他“恶猫”。',
    look: { coat: '#d58f3e', light: '#f4d49a', dark: '#995629', eyes: '#c89545', pattern: 'orange-tabby', pose: 'sit', size: 1.12, variant: 7 },
    zone: 'sports',
  },
  {
    id: 'ma-shu', name: '麻薯',
    description: '未绝育的公雀猫，体型较大，灰褐毛色，海报称他“猫中老大”。',
    look: { coat: '#83796e', light: '#d3c4b2', dark: '#4d4641', eyes: '#8d9871', pattern: 'tabby-white', pose: 'sit', size: 1.10, variant: 8 },
    zone: 'sports',
  },
  {
    id: 'luo-xiao-hei', name: '罗小黑',
    description: '未成年公猫，通身乌黑，暗金色眼睛。',
    look: { coat: '#151719', light: '#393633', dark: '#080a0c', eyes: '#bf994f', pattern: 'black', pose: 'loaf', size: 0.74, variant: 9 },
    zone: 'dorm',
  },
  {
    id: 'xiao-ju', name: '小橘',
    description: '未成年公猫，橘白相间；正在养伤中。',
    look: { coat: '#c78345', light: '#f4eee1', dark: '#8c502e', eyes: '#c3a557', pattern: 'orange-white', pose: 'lie', size: 0.74, variant: 10 },
    zone: 'sports',
  },
  {
    id: 'xiao-song-shu', name: '小松鼠',
    description: '未成年母雀猫，灰褐虎斑毛色，胸口与口鼻为浅色。',
    look: { coat: '#81715f', light: '#e0d5c1', dark: '#49423b', eyes: '#b8955c', pattern: 'tabby-white', pose: 'sit', size: 0.70, variant: 11 },
    zone: 'teaching',
  },
  {
    id: 'xiao-bao', name: '小豹',
    description: '公狸花猫，银灰与棕色虎斑相间；海报备注“凶”，近况不明。',
    look: { coat: '#918579', light: '#c4b8a6', dark: '#5e5953', eyes: '#aaa06d', pattern: 'tabby', pose: 'lie', size: 0.95, variant: 12 },
    zone: 'sports',
  },
  {
    id: 'da-jie', name: '大妹',
    description: '已绝育的花色猫，白底带橘灰斑块，金绿色眼睛；很爱蹭人。',
    look: { coat: '#c18b58', light: '#f1ede2', dark: '#635c54', eyes: '#b8a65c', pattern: 'calico', pose: 'sit', size: 0.96, variant: 13 },
    zone: 'teaching',
  },
  {
    id: 'er-mei', name: '二妹',
    description: '体型偏小的花色猫，白底带橘灰斑块；海报注明可以摸。',
    look: { coat: '#bb7f49', light: '#f3eee3', dark: '#554a43', eyes: '#a6a05e', pattern: 'calico', pose: 'sit', size: 0.88, variant: 14 },
    zone: 'teaching',
  },
  {
    id: 'san-mei', name: '三妹', alias: '黄尾白女儿',
    description: '黄尾白的花色幼猫，白底配黑橘斑块；海报备注微斑、已改过性子。',
    look: { coat: '#c48549', light: '#f5f0e4', dark: '#38302d', eyes: '#a8a061', pattern: 'calico', pose: 'sit', size: 0.72, variant: 15 },
    zone: 'teaching',
  },
  {
    id: 'en-mei', name: '奀妹',
    description: '小体型花色猫，白底配灰橘斑块；性格胆小，海报提醒先别摸。',
    look: { coat: '#c18a56', light: '#f4eee2', dark: '#65645e', eyes: '#c0a75e', pattern: 'calico', pose: 'sit', size: 0.83, variant: 16 },
    zone: 'teaching',
  },
  {
    id: 'huang-wei-bai', name: '黄尾白',
    description: '已绝育的母白猫，尾部带淡黄灰色，浅色眼睛。',
    look: { coat: '#eeeae2', light: '#fbf8ef', dark: '#c9bba5', eyes: '#c6bb9d', pattern: 'white-tail', pose: 'sit', size: 0.98, variant: 17 },
    zone: 'library',
  },
  {
    id: 'xiao-cai-li', name: '小彩狸',
    description: '大体型花色猫，白底配棕灰与橘色虎斑，金绿色眼睛；性格大胆。',
    look: { coat: '#9a7755', light: '#eee7d9', dark: '#55463b', eyes: '#a7a15e', pattern: 'calico', pose: 'sit', size: 1.02, variant: 18 },
    zone: 'library',
  },
  {
    id: 'xiao-san-hua', name: '小三花',
    description: '性格温和的花色幼猫，白底带黑橘斑块，浅金色眼睛。',
    look: { coat: '#bd8051', light: '#f4eee1', dark: '#302c2a', eyes: '#bd9d56', pattern: 'calico', pose: 'stand', size: 0.70, variant: 19 },
    zone: 'library',
  },
  {
    id: 'hei-yan-quan', name: '黑眼圈',
    description: '黑白相间的幼猫，面部黑色斑纹围住眼睛；海报称赞它是“绝世好猫”。',
    look: { coat: '#222426', light: '#f5f1e8', dark: '#101214', eyes: '#9fa58a', pattern: 'tuxedo', pose: 'stand', size: 0.71, variant: 20 },
    zone: 'library',
  },
  {
    id: 'nai-dong', name: '奶冻',
    description: '已绝育的母橘白猫，浅橘色与白色相间，金黄色眼睛。',
    look: { coat: '#d69c60', light: '#f6eee0', dark: '#9a663d', eyes: '#c2a353', pattern: 'orange-white', pose: 'lie', size: 1.02, variant: 21 },
    zone: 'canteen',
  },
  {
    id: 'xiao-huang-que', name: '小黄雀',
    description: '公黄橘雀猫，亮橘色虎斑毛色，琥珀色眼睛。',
    look: { coat: '#dc913c', light: '#f8dba4', dark: '#a75b27', eyes: '#c59443', pattern: 'orange-tabby', pose: 'stand', size: 0.94, variant: 22 },
    zone: 'canteen',
  },
  {
    id: 'mei-hou-wang', name: '美猴王', alias: '黄橘狸猫',
    description: '公黄橘狸猫，暖褐橘色虎斑配白胸与白爪；海报提醒脾气较凶。',
    look: { coat: '#b48a5c', light: '#f0eadc', dark: '#74583e', eyes: '#a4a86c', pattern: 'tabby-white', pose: 'sit', size: 1.05, variant: 23 },
    zone: 'canteen',
  },
  {
    id: 'wu-ming-you-mao', name: '无名幼猫',
    description: '海报中展示的幼猫尚无名字，白底带黑褐与橘色头部斑块。',
    look: { coat: '#57463d', light: '#f4eee2', dark: '#2b2827', eyes: '#858971', pattern: 'calico', pose: 'sit', size: 0.63, variant: 24 },
    zone: 'canteen',
  },
];
