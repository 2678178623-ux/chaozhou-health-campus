import { describe, expect, it } from 'vitest';
import {
  LIBRARY_CARD_TIPS, LIBRARY_HOURS, LIBRARY_NAME, LIBRARY_ORG, LIBRARY_POSTERS, LIBRARY_RULES,
  LIBRARY_SLOGANS, LIBRARY_ZONE_LABELS, libraryOpenState,
} from '../src/library-info';

const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute);

describe('图书馆开放信息与入馆须知（参考帖文案）', () => {
  it('keeps the opening hours and closed day from the posts', () => {
    expect(LIBRARY_NAME).toBe('图书馆');
    expect(LIBRARY_ORG).toBe('潮州卫生健康职业学院图书馆');
    expect(LIBRARY_HOURS.openMinute).toBe(8 * 60 + 30);
    expect(LIBRARY_HOURS.closeMinute).toBe(21 * 60 + 30);
    expect(LIBRARY_HOURS.label).toBe('周二至周日 8:30—21:30');
    expect(LIBRARY_HOURS.closedLabel).toBe('周一闭馆');
    expect(LIBRARY_HOURS.shortLabel).toContain('8:30—21:30');
    expect(LIBRARY_HOURS.shortLabel).toContain('周一闭馆');
  });

  it('lists the six visitor rules in notice-board order', () => {
    expect(LIBRARY_RULES).toHaveLength(6);
    expect(LIBRARY_RULES.map(r => r.title)).toEqual(['开放时间', '保持安静', '违禁物品', '爱护公物', '有序取放', '文明阅读']);
    const text = LIBRARY_RULES.map(r => r.text).join('');
    expect(text).toContain('周一闭馆');
    expect(text).toContain('手机请调至静音');
    expect(text).toContain('易燃易爆');
    expect(text).toContain('瓶装水除外');
    expect(text).toContain('涂画');
    expect(text).toContain('还书点');
    expect(text).toContain('占座');
  });

  it('carries the short card tips, posters and zone labels used by the HUD and the 3D interior', () => {
    expect(LIBRARY_CARD_TIPS.length).toBe(4);
    expect(LIBRARY_CARD_TIPS.join(' ')).toContain('手机静音');
    expect(LIBRARY_CARD_TIPS.join(' ')).toContain('还书点');
    expect(LIBRARY_POSTERS.map(p => p.title)).toEqual(['自由 平等', '公正 法治', '爱国 敬业', '诚信 友善']);
    expect(LIBRARY_POSTERS.map(p => p.theme).sort()).toEqual(['blue', 'blue', 'red', 'red']);
    expect(LIBRARY_ZONE_LABELS.atrium).toContain('中庭');
    expect(LIBRARY_ZONE_LABELS.quiet).toContain('自习');
    expect(LIBRARY_ZONE_LABELS.leisure).toContain('书吧');
    expect(LIBRARY_SLOGANS.quietRoom).toBe('安静自习区');
    expect(LIBRARY_SLOGANS.leisureRoom).toBe('休闲阅览区');
  });

  it('derives the open state from the local weekday and clock', () => {
    // 2026-12-28 周一
    for (const monday of [libraryOpenState(at(28, 9)), libraryOpenState(at(28, 15))]) {
      expect(monday).toMatchObject({ open: false, status: 'closed-day' });
      expect(monday.label).toContain('周一闭馆');
    }
    // 周二 08:29 未开馆
    expect(libraryOpenState(at(29, 8, 29))).toMatchObject({ open: false, status: 'before-open' });
    // 周二 08:30 开馆、21:29 仍在馆内
    expect(libraryOpenState(at(29, 8, 30))).toMatchObject({ open: true, status: 'open' });
    expect(libraryOpenState(at(29, 21, 29))).toMatchObject({ open: true, status: 'open' });
    // 周二 21:30 闭馆，次日开馆
    const tueNight = libraryOpenState(at(29, 21, 30));
    expect(tueNight).toMatchObject({ open: false, status: 'after-close' });
    expect(tueNight.detail).toContain('明日 8:30 开馆');
    // 周日 21:30 之后，提示次日周一闭馆
    const sunNight = libraryOpenState(at(27, 22));
    expect(sunNight).toMatchObject({ open: false, status: 'after-close' });
    expect(sunNight.detail).toContain('周一闭馆');
    // 周六上午开放
    expect(libraryOpenState(at(26, 10))).toMatchObject({ open: true, status: 'open' });
  });
});
