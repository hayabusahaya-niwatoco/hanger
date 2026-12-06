import { isValidElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  AnalyticsView,
  AnalyticsViewContent,
} from '../components/AnalyticsView.tsx';
import { StorageMapView } from '../components/StorageMapView.tsx';
import {
  INITIAL_DEMO_ITEMS,
  INITIAL_DEMO_LOCATIONS,
  INITIAL_DEMO_OUTFITS,
} from '../data/demoData.ts';
import type { Item, Outfit } from '../types/models.ts';
import { computeWardrobeAnalytics } from '../utils/analytics.ts';

function makeItem(overrides: Partial<Item> & { id: string; name: string }): Item {
  return {
    id: overrides.id,
    name: overrides.name,
    category: overrides.category ?? 'tops',
    sub_category: overrides.sub_category ?? 'shirt',
    colors: overrides.colors ?? 'black',
    seasons: overrides.seasons ?? 'spring,autumn',
    storage_type: overrides.storage_type ?? 'hanger',
    storage_box: overrides.storage_box ?? 'メインクローゼット左',
    brand: overrides.brand ?? '',
    size_label: overrides.size_label ?? 'M',
    measurements_memo: overrides.measurements_memo ?? '',
    material_memo: overrides.material_memo ?? '',
    image_file_id: overrides.image_file_id ?? '',
    thumb_file_id: overrides.thumb_file_id ?? '',
    ai_tags_json: overrides.ai_tags_json ?? '{}',
    status: overrides.status ?? 'active',
    created_at: overrides.created_at ?? '2026-11-01T00:00:00.000Z',
    updated_at: overrides.updated_at ?? '2026-11-01T00:00:00.000Z',
  };
}

function makeOutfit(id: string, title: string): Outfit {
  return {
    id,
    title,
    item_ids_json: '[]',
    tpo_tags: '通勤',
    temp_range: '15-20℃',
    ai_comment: '',
    created_at: '2026-11-01T00:00:00.000Z',
    updated_at: '2026-11-01T00:00:00.000Z',
  };
}

interface ButtonElementMatch {
  ariaLabel?: string;
  className?: string;
  onClick?: () => void;
}

function collectButtonElements(node: ReactNode, out: ButtonElementMatch[] = []): ButtonElementMatch[] {
  if (!node || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') {
    return out;
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      collectButtonElements(child, out);
    }
    return out;
  }
  if (isValidElement(node)) {
    const props = node.props as Record<string, unknown>;
    if (node.type === 'button') {
      out.push({
        ariaLabel: typeof props['aria-label'] === 'string' ? props['aria-label'] : undefined,
        className: typeof props.className === 'string' ? props.className : undefined,
        onClick: typeof props.onClick === 'function' ? (props.onClick as () => void) : undefined,
      });
    }
    if (props.children) {
      collectButtonElements(props.children as ReactNode, out);
    }
  }
  return out;
}

describe('Step 4 Wardrobe Analytics Utilities (analytics.ts)', () => {
  it('computes accurate KPIs, color/category/season/storage distributions, and photo coverage while excluding archived items from active metrics', () => {
    const items: Item[] = [
      makeItem({
        id: 'i1',
        name: '黒コート',
        category: 'outerwear',
        colors: 'black',
        seasons: 'autumn,winter',
        storage_type: 'hanger',
        thumb_file_id: 'thumb-1',
      }),
      makeItem({
        id: 'i2',
        name: '黒スラックス',
        category: 'bottoms',
        colors: 'black',
        seasons: 'spring,autumn,winter',
        storage_type: 'hanger',
        image_file_id: 'img-2',
      }),
      makeItem({
        id: 'i3',
        name: '白シャツ',
        category: 'tops',
        colors: 'white',
        seasons: 'spring,summer,autumn',
        storage_type: 'case',
        thumb_file_id: 'thumb-3',
      }),
      makeItem({
        id: 'i4',
        name: '黒ニット',
        category: 'tops',
        colors: 'black,navy',
        seasons: 'winter',
        storage_type: 'seasonal_box',
      }),
      makeItem({
        id: 'i5',
        name: 'ベージュパンツ',
        category: 'bottoms',
        colors: 'beige',
        seasons: 'spring,autumn',
        storage_type: 'seasonal_box',
      }),
      // Archived item must NOT affect active KPIs or distributions
      makeItem({
        id: 'i-arch',
        name: '手放し済レッドパーカー',
        category: 'tops',
        colors: 'red',
        seasons: 'winter',
        storage_type: 'hanger',
        thumb_file_id: 'thumb-arch',
        status: 'archived',
      }),
    ];

    const outfits = [makeOutfit('o1', '通勤スタイル'), makeOutfit('o2', '週末カフェ')];
    const result = computeWardrobeAnalytics(items, outfits);

    // KPI counts
    expect(result.kpi.activeItemCount).toBe(5);
    expect(result.kpi.archivedItemCount).toBe(1);
    expect(result.kpi.totalItemCount).toBe(6);
    expect(result.kpi.currentlyOutCount).toBe(3); // 2 hanger + 1 case
    expect(result.kpi.seasonalStorageCount).toBe(2); // 2 seasonal_box
    expect(result.kpi.outfitCount).toBe(2);
    expect(result.kpi.photoCoveredCount).toBe(3); // thumb_file_id or image_file_id
    expect(result.kpi.missingPhotoCount).toBe(2);
    expect(result.kpi.photoCoveragePercent).toBe(60);

    // Color balance (black = 3/5 = 60%, archived red excluded)
    expect(result.colorDistribution[0]).toMatchObject({
      value: 'black',
      label: 'ブラック',
      count: 3,
      percentage: 60,
    });
    expect(result.colorDistribution.some((c) => c.value === 'red')).toBe(false);

    // Category breakdown
    expect(result.categoryDistribution).toEqual([
      { value: 'tops', label: 'トップス', count: 2, percentage: 40, drillable: true },
      { value: 'bottoms', label: 'ボトムス', count: 2, percentage: 40, drillable: true },
      { value: 'outerwear', label: 'アウター', count: 1, percentage: 20, drillable: true },
    ]);

    // Season coverage (always 4 seasons in fixed order)
    expect(result.seasonCoverage).toEqual([
      { value: 'spring', label: '春', count: 3, percentage: 60 },
      { value: 'summer', label: '夏', count: 1, percentage: 20 },
      { value: 'autumn', label: '秋', count: 4, percentage: 80 },
      { value: 'winter', label: '冬', count: 3, percentage: 60 },
    ]);

    // Storage distribution
    expect(result.storageDistribution).toEqual([
      { storageType: 'hanger', label: 'ハンガー', count: 2, percentage: 40 },
      { storageType: 'case', label: '衣装ケース', count: 1, percentage: 20 },
      { storageType: 'seasonal_box', label: '衣替えクリアケース', count: 2, percentage: 40 },
    ]);

    // Rule-based insights: dominant black (60%), thin summer (20%), partial photos (60%)
    const insightIds = result.insights.map((i) => i.id);
    expect(insightIds).toContain('dominant-color-black');
    expect(insightIds).toContain('thin-season-summer');
    expect(insightIds).toContain('photos-partial');
    expect(
      result.insights.find((i) => i.id === 'dominant-color-black')?.message
    ).toContain('ブラック系が全体の60%');
  });

  it('generates positive 100% photo insight and missing-season warning when applicable', () => {
    const items: Item[] = [
      makeItem({ id: 'a', name: 'A', colors: 'navy', seasons: 'spring,autumn', thumb_file_id: 't1' }),
      makeItem({ id: 'b', name: 'B', colors: 'white', seasons: 'spring,autumn', thumb_file_id: 't2' }),
      makeItem({ id: 'c', name: 'C', colors: 'gray', seasons: 'spring,winter', thumb_file_id: 't3' }),
      makeItem({ id: 'd', name: 'D', colors: 'beige', seasons: 'autumn,winter', thumb_file_id: 't4' }),
    ];

    const result = computeWardrobeAnalytics(items, []);
    expect(result.kpi.photoCoveragePercent).toBe(100);
    expect(result.insights.some((i) => i.id === 'photos-complete' && i.tone === 'positive')).toBe(true);
    expect(result.insights.some((i) => i.id === 'missing-seasons' && i.message.includes('夏'))).toBe(true);
    expect(result.insights.some((i) => i.id === 'empty-lookbook')).toBe(true);
  });

  it('handles empty state safely with zero items (or only archived items)', () => {
    const onlyArchived = [
      makeItem({ id: 'arch-1', name: '手放し済', status: 'archived' }),
    ];
    const result = computeWardrobeAnalytics(onlyArchived, []);

    expect(result.kpi.activeItemCount).toBe(0);
    expect(result.kpi.archivedItemCount).toBe(1);
    expect(result.kpi.photoCoveragePercent).toBe(0);
    expect(result.colorDistribution).toEqual([]);
    expect(result.categoryDistribution).toEqual([]);
    expect(result.seasonCoverage.every((s) => s.count === 0 && s.percentage === 0)).toBe(true);
    expect(result.storageDistribution.every((s) => s.count === 0 && s.percentage === 0)).toBe(true);
    expect(result.insights).toHaveLength(1);
    expect(result.insights[0].id).toBe('empty-wardrobe');
  });
});

describe('Step 4 AnalyticsView & StorageMapView Sub-Tab Rendering & Drill-Down', () => {
  it('renders AnalyticsView KPIs, SVG charts, insights, and StorageMapView segmented sub-tabs', () => {
    const html = renderToStaticMarkup(
      <StorageMapView
        items={INITIAL_DEMO_ITEMS}
        outfits={INITIAL_DEMO_OUTFITS}
        locations={INITIAL_DEMO_LOCATIONS}
        needsConnectionSetup={false}
        initialSubMode="analytics"
        onOpenCreateLocation={vi.fn()}
        onOpenEditLocation={vi.fn()}
        onOpenCreateItemInBox={vi.fn()}
        onOpenEditItem={vi.fn()}
        onDrillDownToCloset={vi.fn()}
        onEnableDemoMode={vi.fn()}
        onOpenSettingsTab={vi.fn()}
      />
    );

    expect(html).toContain('id="submode-storage-map-btn"');
    expect(html).toContain('id="submode-wardrobe-analytics-btn"');
    expect(html).toContain('ワードローブ分析');
    expect(html).toContain('使用中アイテム');
    expect(html).toContain('出ている服 / 衣替え中');
    expect(html).toContain('保存済みルックブック');
    expect(html).toContain('写真カバー率');
    expect(html).toContain('カラーバランス');
    expect(html).toContain('カテゴリ内訳');
    expect(html).toContain('季節カバー率（春・夏・秋・冬）');
    expect(html).toContain('収納形態の分布');
    expect(html).toContain('<svg');
  });

  it('renders empty-state safely in AnalyticsView when no active items exist', () => {
    const emptyHtml = renderToStaticMarkup(
      <AnalyticsView
        items={[]}
        outfits={[]}
        onDrillDownToCloset={vi.fn()}
        onOpenCreateItem={vi.fn()}
      />
    );

    expect(emptyHtml).toContain('分析対象の使用中アイテムがまだありません');
    expect(emptyHtml).toContain('最初のアイテムを登録する');
  });

  it('invokes onDrillDownToCloset with matching filter patch when color, category, season, or storage rows are clicked', () => {
    const onDrillDown = vi.fn();
    const items: Item[] = [
      makeItem({
        id: 'd1',
        name: 'ネイビーシャツ',
        category: 'tops',
        colors: 'navy',
        seasons: 'spring,autumn',
        storage_type: 'hanger',
      }),
      makeItem({
        id: 'd2',
        name: 'ブラックパンツ',
        category: 'bottoms',
        colors: 'black',
        seasons: 'winter',
        storage_type: 'case',
      }),
    ];
    const analytics = computeWardrobeAnalytics(items, []);
    const tree = AnalyticsViewContent({
      analytics,
      onDrillDownToCloset: onDrillDown,
    });

    const buttons = collectButtonElements(tree);

    const blackRow = buttons.find((b) => b.ariaLabel?.startsWith('ブラック:'));
    const topsRow = buttons.find((b) => b.ariaLabel?.startsWith('トップス:'));
    const winterRow = buttons.find((b) => b.ariaLabel?.startsWith('冬:'));
    const hangerRow = buttons.find((b) => b.ariaLabel?.startsWith('ハンガー:'));

    expect(blackRow?.onClick).toBeTypeOf('function');
    expect(topsRow?.onClick).toBeTypeOf('function');
    expect(winterRow?.onClick).toBeTypeOf('function');
    expect(hangerRow?.onClick).toBeTypeOf('function');

    blackRow?.onClick?.();
    expect(onDrillDown).toHaveBeenLastCalledWith({ color: 'black' }, 'ブラック');

    topsRow?.onClick?.();
    expect(onDrillDown).toHaveBeenLastCalledWith({ category: 'tops' }, 'トップス');

    winterRow?.onClick?.();
    expect(onDrillDown).toHaveBeenLastCalledWith({ season: 'winter' }, '冬の服');

    hangerRow?.onClick?.();
    expect(onDrillDown).toHaveBeenLastCalledWith(
      { storageType: 'hanger' },
      'ハンガー'
    );
  });
});
