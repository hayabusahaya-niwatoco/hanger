import { describe, expect, it } from 'vitest';
import type { Item, Location } from '../types/models.ts';
import {
  buildStorageMapGroups,
  filterItemsInStorageBox,
  UNASSIGNED_BOX_LABEL,
} from '../utils/storageMap.ts';

function makeItem(overrides: Partial<Item> & { id: string; name: string }): Item {
  return {
    id: overrides.id,
    name: overrides.name,
    category: overrides.category ?? 'tops',
    sub_category: overrides.sub_category ?? 'shirt',
    colors: overrides.colors ?? 'white',
    seasons: overrides.seasons ?? 'spring',
    storage_type: overrides.storage_type ?? 'hanger',
    storage_box: overrides.storage_box ?? '',
    brand: overrides.brand ?? '',
    size_label: overrides.size_label ?? '',
    measurements_memo: overrides.measurements_memo ?? '',
    material_memo: overrides.material_memo ?? '',
    image_file_id: overrides.image_file_id ?? '',
    thumb_file_id: overrides.thumb_file_id ?? '',
    ai_tags_json: '{}',
    status: overrides.status ?? 'active',
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-05T00:00:00.000Z',
  };
}

describe('web/src/utils/storageMap.ts', () => {
  const locations: Location[] = [
    {
      id: 'loc-1',
      storage_type: 'hanger',
      box_name: 'メインラック',
      memo: 'ジャケット・シャツ用',
      updated_at: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'loc-empty',
      storage_type: 'hanger',
      box_name: 'サブラック（空）',
      memo: '来客用・予備',
      updated_at: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'loc-seasonal',
      storage_type: 'seasonal_box',
      box_name: 'ベッド下ケースA',
      memo: '防虫剤交換 10月',
      updated_at: '2026-12-01T00:00:00.000Z',
    },
  ];

  const items: Item[] = [
    // 5 items in メインラック to verify 4-thumbnail cap + overflowCount = 1
    makeItem({ id: 'i-1', name: 'シャツ1', storage_type: 'hanger', storage_box: 'メインラック' }),
    makeItem({ id: 'i-2', name: 'シャツ2', storage_type: 'hanger', storage_box: 'メインラック' }),
    makeItem({ id: 'i-3', name: 'シャツ3', storage_type: 'hanger', storage_box: 'メインラック' }),
    makeItem({ id: 'i-4', name: 'シャツ4', storage_type: 'hanger', storage_box: 'メインラック' }),
    makeItem({ id: 'i-5', name: 'シャツ5', storage_type: 'hanger', storage_box: 'メインラック' }),
    // Ad-hoc storage_box not present in `locations`
    makeItem({ id: 'i-adhoc', name: 'ニット', storage_type: 'case', storage_box: '仮置き引き出し' }),
    // Unassigned storage_box ('') in `case`
    makeItem({ id: 'i-unassigned', name: 'ベルト', storage_type: 'case', storage_box: '' }),
    // Archived item should NOT be counted in active storage map
    makeItem({
      id: 'i-archived',
      name: '手放したコート',
      storage_type: 'hanger',
      storage_box: 'メインラック',
      status: 'archived',
    }),
  ];

  it('combines defined locations (including empty boxes), ad-hoc boxes, and unassigned bucket while excluding archived items', () => {
    const groups = buildStorageMapGroups(items, locations);
    expect(groups.map((g) => g.storageType)).toEqual([
      'hanger',
      'case',
      'seasonal_box',
    ]);

    const hangerGroup = groups[0];
    expect(hangerGroup.label).toBe('ハンガー');
    expect(hangerGroup.totalItemCount).toBe(5);
    expect(hangerGroup.boxes.map((b) => b.displayName)).toEqual([
      'メインラック',
      'サブラック（空）',
    ]);

    // Check 4-mini-preview limit & overflow calculation
    const mainRack = hangerGroup.boxes[0];
    expect(mainRack.isDefinedLocation).toBe(true);
    expect(mainRack.itemCount).toBe(5);
    expect(mainRack.previewItems).toHaveLength(4);
    expect(mainRack.overflowCount).toBe(1);

    // Empty defined location is still rendered
    const emptyRack = hangerGroup.boxes[1];
    expect(emptyRack.isDefinedLocation).toBe(true);
    expect(emptyRack.itemCount).toBe(0);

    // No unassigned bucket in `hanger` because all active hanger items have a box
    expect(hangerGroup.boxes.some((b) => b.isUnassigned)).toBe(false);

    // `case` group has ad-hoc box + unassigned bucket
    const caseGroup = groups[1];
    expect(caseGroup.label).toBe('衣装ケース');
    expect(caseGroup.totalItemCount).toBe(2);
    expect(caseGroup.boxes).toHaveLength(2);
    expect(caseGroup.boxes[0]).toMatchObject({
      displayName: '仮置き引き出し',
      isDefinedLocation: false,
      isUnassigned: false,
      itemCount: 1,
    });
    expect(caseGroup.boxes[1]).toMatchObject({
      displayName: UNASSIGNED_BOX_LABEL,
      isDefinedLocation: false,
      isUnassigned: true,
      itemCount: 1,
    });
  });

  it('filters active items inside a selected box (including unassigned box)', () => {
    const mainRackItems = filterItemsInStorageBox(items, {
      storageType: 'hanger',
      boxName: 'メインラック',
    });
    expect(mainRackItems).toHaveLength(5);

    const unassignedCaseItems = filterItemsInStorageBox(items, {
      storageType: 'case',
      boxName: '',
    });
    expect(unassignedCaseItems.map((i) => i.id)).toEqual(['i-unassigned']);
  });
});
