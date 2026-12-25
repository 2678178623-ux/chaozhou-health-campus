import { describe, expect, it } from 'vitest';
import { campusCats, catZones } from '../src/cat-data';

describe('campus cat roster', () => {
  it('includes each of the 25 pictured cats with a unique stable id and marking seed', () => {
    expect(campusCats).toHaveLength(25);
    expect(new Set(campusCats.map(({ id }) => id)).size).toBe(25);
    expect(new Set(campusCats.map(({ look }) => look.variant)).size).toBe(25);
  });

  it('keeps all assigned zones within the named game areas', () => {
    const zoneKeys = Object.keys(catZones);
    for (const cat of campusCats) expect(zoneKeys).toContain(cat.zone);
    expect(Object.values(catZones)).toEqual(['图书馆广场', '第一饭堂', '宿舍区', '室外球场', '教学楼']);
  });

  it('identifies the unnamed kitten without treating its status as a name', () => {
    const kitten = campusCats.find(({ id }) => id === 'wu-ming-you-mao');
    expect(kitten?.name).toBe('无名幼猫');
    expect(kitten?.description).toContain('尚无名字');
    expect(kitten?.name).not.toContain('下落不明');
  });
});
