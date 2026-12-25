import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildings, categories, overviewPose, tourStops } from '../src/data';

const requiredIds = [
  'gate', 'main-gate', 'library', 'teaching', ...Array.from({ length: 6 }, (_, i) => `training-${i + 1}`),
  'admin', ...Array.from({ length: 10 }, (_, i) => `dorm-${i + 1}`), 'staff-dorm',
  'canteen-1', 'canteen-2', 'gym', 'training-center', 'stadium', 'courts',
];
const mediaPath = (url: string) => resolve('public', url.replace(/^\//, ''));
const hasFullReferenceArchive = (() => {
  try {
    const manifest = JSON.parse(readFileSync('reference/manifest.json', 'utf8')) as {
      sources?: { preserved?: string }[];
    };
    return Array.isArray(manifest.sources)
      && manifest.sources.every((source) => typeof source.preserved === 'string' && existsSync(source.preserved));
  } catch {
    return false;
  }
})();
const referenceArchiveTest = hasFullReferenceArchive ? it : it.skip;

describe('campus navigation data', () => {
  it('contains every building once with an accessible category and finite outdoor geometry', () => {
    expect(buildings.map((building) => building.id).sort()).toEqual([...requiredIds].sort());
    const categoryIds = new Set(categories.map((category) => category.id));
    expect(categoryIds.size).toBe(4);
    for (const building of buildings) {
      expect(categoryIds.has(building.category)).toBe(true);
      expect(building.name.length).toBeGreaterThan(0);
      expect(building.description.length).toBeGreaterThan(0);
      expect(building.position.every(Number.isFinite)).toBe(true);
      expect(building.position[0]).toBeGreaterThanOrEqual(-420);
      expect(building.position[0]).toBeLessThanOrEqual(building.id === 'main-gate' ? 380 : 330);
      expect(building.position[1]).toBe(0);
      expect(building.position[2]).toBeGreaterThanOrEqual(-460);
      expect(building.position[2]).toBeLessThanOrEqual(380);
      expect(building.width).toBeGreaterThan(0);
      expect(building.depth).toBeGreaterThan(0);
      expect(building.floors).toBeGreaterThanOrEqual(0);
    }
  });

  it('uses the supplied plan numbers and real photographs for every selectable place', () => {
    const officialNames = ['教学楼', '实训楼①', '实训楼②', '实训楼③', '实训楼④', '实训楼⑤', '实训楼⑥',
      '行政后勤楼', '图书馆', '第一食堂', ...Array.from({ length: 10 }, (_, i) => `学生宿舍${'①②③④⑤⑥⑦⑧⑨⑩'[i]}`),
      '教师宿舍', '第二食堂'];
    for (let i = 0; i < officialNames.length; i++) {
      expect(buildings.find(building => building.planNumber === i + 1)?.name).toBe(officialNames[i]);
    }
    expect(buildings.find(building => building.planNumber === 27)?.name).toBe('足球场看台');
    expect(buildings.find(building => building.planNumber === 28)?.name).toBe('体育馆');
    expect(buildings.find(building => building.planNumber === 29)?.name).toBe('培训中心');
    expect(buildings.find(building => building.planNumber === 30)?.name).toBe('校门');
    const numbered = buildings.flatMap(building => building.planNumber === undefined ? [] : [building.planNumber]);
    expect(new Set(numbered).size).toBe(numbered.length);
    for (const building of buildings) {
      expect(building.image, building.id).toMatch(/^\/media\/.+\.webp$/);
      expect(existsSync(mediaPath(building.image)), building.id).toBe(true);
      expect(building.photoCaption.length, building.id).toBeGreaterThan(8);
      expect(building).not.toHaveProperty('panoramaId');
    }
    expect(buildings.find(building => building.id === 'stadium')?.aliases).toContain('田径运动场');
    const dorm = (number: number) => buildings.find(building => building.id === `dorm-${number}`)!;
    expect(dorm(1).position[0]).toBe(dorm(3).position[0]);
    expect(dorm(1).position[2]).toBe(dorm(4).position[2]);
  });

  it('keeps tour destinations and the overview resolvable', () => {
    expect(tourStops).toEqual(['gate', 'stadium', 'teaching', 'training-2', 'library', 'dorm-4']);
    const ids = new Set(buildings.map((building) => building.id));
    for (const id of tourStops) expect(ids.has(id)).toBe(true);
    expect(overviewPose.position.every(Number.isFinite)).toBe(true);
    expect(overviewPose.target.every(Number.isFinite)).toBe(true);
  });
});

describe('preserved reference media', () => {
  referenceArchiveTest('retains an exact, hashed copy for every supplied source while deduplicating identical originals', () => {
    const manifest = JSON.parse(readFileSync('reference/manifest.json', 'utf8'));
    expect(manifest.sources.length).toBeGreaterThanOrEqual(25);
    expect(new Set(manifest.sources.map((source: { source: string }) => source.source)).size).toBe(manifest.sources.length);
    const preserved = new Map<string, string>();
    for (const source of manifest.sources) {
      const bytes = readFileSync(source.preserved);
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(source.sha256);
      if (preserved.has(source.sha256)) expect(source.preserved).toBe(preserved.get(source.sha256));
      preserved.set(source.sha256, source.preserved);
    }
    expect(manifest.sources.filter((source: { kind: string }) => source.kind === 'video')).toHaveLength(2);
  });

  referenceArchiveTest('provides compact display images from the preserved sources', () => {
    const manifest = JSON.parse(readFileSync('reference/manifest.json', 'utf8'));
    const requiredImages = ['aerial', 'aerial-detail', 'library', 'teaching', 'training', 'dormitory', 'gate', 'courts', 'stadium', 'canteen'];
    for (const name of requiredImages) {
      const derivative = manifest.derivatives.find((item: { output: string }) => item.output === `public/media/${name}.webp`);
      expect(derivative).toBeDefined();
      expect(derivative.width).toBeLessThanOrEqual(1400);
      expect(existsSync(derivative.output)).toBe(true);
    }

  });
});
