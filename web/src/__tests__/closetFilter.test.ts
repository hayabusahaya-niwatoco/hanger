import { describe, expect, it } from 'vitest';
import { INITIAL_DEMO_ITEMS } from '../data/demoData.ts';
import {
  DEFAULT_CLOSET_FILTER,
  filterClosetItems,
  hasActiveClosetFilter,
  parseCsvTokens,
  serializeCsvTokens,
} from '../utils/closetFilter.ts';

describe('web/src/utils/closetFilter.ts', () => {
  it('parses and serializes comma-separated color/season tokens cleanly', () => {
    expect(parseCsvTokens(' white , navy, WHITE , , sax ')).toEqual([
      'white',
      'navy',
      'sax',
    ]);
    expect(serializeCsvTokens([' spring ', 'autumn', 'SPRING', ''])).toBe(
      'spring,autumn'
    );
  });

  it('hides archived items by default and includes them when showArchived is true', () => {
    const defaultResult = filterClosetItems(
      INITIAL_DEMO_ITEMS,
      DEFAULT_CLOSET_FILTER
    );
    expect(defaultResult.some((i) => i.status === 'archived')).toBe(false);
    expect(defaultResult.length).toBe(
      INITIAL_DEMO_ITEMS.filter((i) => i.status === 'active').length
    );

    const withArchived = filterClosetItems(INITIAL_DEMO_ITEMS, {
      ...DEFAULT_CLOSET_FILTER,
      showArchived: true,
    });
    expect(withArchived.some((i) => i.status === 'archived')).toBe(true);
    expect(withArchived.length).toBe(INITIAL_DEMO_ITEMS.length);
  });

  it('supports 2-tap category + color filtering for duplicate checks while shopping', () => {
    const whiteTops = filterClosetItems(INITIAL_DEMO_ITEMS, {
      ...DEFAULT_CLOSET_FILTER,
      category: 'tops',
      color: 'white',
    });

    expect(whiteTops.length).toBeGreaterThanOrEqual(3);
    for (const item of whiteTops) {
      expect(item.category).toBe('tops');
      expect(parseCsvTokens(item.colors)).toContain('white');
    }
  });

  it('filters by season and storageType accurately', () => {
    const winterSeasonalBox = filterClosetItems(INITIAL_DEMO_ITEMS, {
      ...DEFAULT_CLOSET_FILTER,
      season: 'winter',
      storageType: 'seasonal_box',
    });

    expect(winterSeasonalBox.length).toBe(2);
    for (const item of winterSeasonalBox) {
      expect(item.storage_type).toBe('seasonal_box');
      expect(parseCsvTokens(item.seasons)).toContain('winter');
    }
  });

  it('matches keyword across name, brand, category, sub_category, colors, storage_box, measurements_memo, and material_memo', () => {
    // brand + material_memo multi-keyword AND search (including full-width normalization)
    const uniqloMerino = filterClosetItems(INITIAL_DEMO_ITEMS, {
      ...DEFAULT_CLOSET_FILTER,
      keyword: 'ＵＮＩＱＬＯ メリノウール',
    });
    expect(uniqloMerino.map((i) => i.id)).toEqual(['demo-item-09']);

    // measurements_memo search
    const length112 = filterClosetItems(INITIAL_DEMO_ITEMS, {
      ...DEFAULT_CLOSET_FILTER,
      keyword: '着丈112',
    });
    expect(length112.map((i) => i.id)).toEqual(['demo-item-04']);

    // storage_box search
    const entranceItems = filterClosetItems(INITIAL_DEMO_ITEMS, {
      ...DEFAULT_CLOSET_FILTER,
      keyword: '玄関シューズ',
    });
    expect(entranceItems).toHaveLength(2);

    // Japanese color + sub_category label search
    const navyShirt = filterClosetItems(INITIAL_DEMO_ITEMS, {
      ...DEFAULT_CLOSET_FILTER,
      keyword: 'ネイビー カットソー',
    });
    expect(navyShirt.map((i) => i.id)).toEqual(['demo-item-08']);
  });

  it('tracks active filter state and resets cleanly', () => {
    expect(hasActiveClosetFilter(DEFAULT_CLOSET_FILTER)).toBe(false);
    expect(
      hasActiveClosetFilter({ ...DEFAULT_CLOSET_FILTER, color: 'navy' })
    ).toBe(true);
    expect(
      hasActiveClosetFilter({ ...DEFAULT_CLOSET_FILTER, showArchived: true })
    ).toBe(true);
  });
});
