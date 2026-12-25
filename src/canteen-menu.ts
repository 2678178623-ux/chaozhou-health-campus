/**
 * 第一饭堂（canteen-1）二楼档口内容。
 *
 * 来源：小红书笔记《潮卫职一饭篇 · 只拍了二楼》——笔记只拍了第一饭堂二楼的五个档口，
 * 这里把它作为「第一饭堂专属」内容接进游戏：三维菜单牌、漫游信息卡与测试共用同一份数据。
 * 纯数据模块，不依赖 three / DOM，保证无头环境可直接引用。
 */
import type { CanteenId } from './canteen-halls';

export const FIRST_CANTEEN_ID: CanteenId = 'canteen-1';
export const FIRST_CANTEEN_NAME = '第一饭堂';
export const FIRST_CANTEEN_NOTE = '潮卫职一饭篇 · 只拍了二楼';
export const FIRST_CANTEEN_OTHER = '学校还有二饭、隐藏的三饭与四饭等你解锁';

export interface CanteenDish {
  id: string;
  /** 档口 / 菜名，与笔记一致。 */
  name: string;
  /** 笔记里的短标签，用于菜单牌右列与信息卡副标题。 */
  tag: string;
  /** 笔记里的描述，用于信息卡。 */
  desc: string;
}

export const FIRST_CANTEEN_MENU: readonly CanteenDish[] = [
  { id: 'hua-jia-tang', name: '潮州粉花甲汤', tag: '潮汕人DNA动了', desc: '鲜到掉眉毛的骨汤 + 手工粉，早上来一碗暖乎乎' },
  { id: 'bai-yu-bai-wei', name: '百鱼百味', tag: '爱吃鱼星人狂喜', desc: '清蒸 / 红烧都有，刺少肉嫩，配饭超下饭' },
  { id: 'mei-wei-ban-fan', name: '美味拌饭', tag: '锅巴脆感', desc: '酱汁裹满每粒米，还有锅巴脆感，端走不用等' },
  { id: 'yuan-wei-tang-fen', name: '原味汤粉王', tag: '早八人速食', desc: '经典猪杂汤粉，料足汤鲜，早八人速食首选' },
  { id: 'te-se-tao-can', name: '特色套餐', tag: '学生党福音', desc: '打工人学生党福音，性价比拉满' },
];

/** 三维竖排菜单牌的行：左列为档口名，右列为笔记短标签。 */
export function firstCanteenMenuRows(): [string, string][] {
  return FIRST_CANTEEN_MENU.map(dish => [dish.name, dish.tag]);
}
