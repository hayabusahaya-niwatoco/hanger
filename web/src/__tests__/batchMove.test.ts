import { describe, expect, it } from 'vitest';
import { INITIAL_DEMO_ITEMS } from '../data/demoData.ts';
import {
  applyLocalBatchMove,
  areAllVisibleSelected,
  buildBatchMovePayload,
  toggleItemSelection,
  toggleSelectAllVisible,
} from '../utils/batchMove.ts';

describe('web/src/utils/batchMove.ts', () => {
  it('toggles single item selection and select-all-visible without losing off-screen selections', () => {
    const visibleSlice = INITIAL_DEMO_ITEMS.slice(0, 3);
    const offScreenItem = INITIAL_DEMO_ITEMS[5];

    let selected = toggleItemSelection(new Set(), offScreenItem.id);
    expect(selected.has(offScreenItem.id)).toBe(true);
    expect(areAllVisibleSelected(selected, visibleSlice)).toBe(false);

    // Select all visible
    selected = toggleSelectAllVisible(selected, visibleSlice);
    expect(areAllVisibleSelected(selected, visibleSlice)).toBe(true);
    expect(selected.size).toBe(4);

    // Toggle again deselects visible items while keeping off-screen selection intact
    selected = toggleSelectAllVisible(selected, visibleSlice);
    expect(areAllVisibleSelected(selected, visibleSlice)).toBe(false);
    expect(Array.from(selected)).toEqual([offScreenItem.id]);
  });

  it('builds validated batch_move_items payload and rejects empty selection', () => {
    expect(() =>
      buildBatchMovePayload([], 'seasonal_box', '冬物ケースA')
    ).toThrow('1件以上');

    const payload = buildBatchMovePayload(
      [' demo-item-01 ', 'demo-item-02', 'demo-item-01'],
      'seasonal_box',
      '  ベッド下クリアケースA（冬物）  '
    );

    expect(payload).toEqual({
      item_ids: ['demo-item-01', 'demo-item-02'],
      storage_type: 'seasonal_box',
      storage_box: 'ベッド下クリアケースA（冬物）',
    });
  });

  it('transforms item storage state and produces GAS-compatible BatchMoveItemsData', () => {
    const payload = buildBatchMovePayload(
      ['demo-item-01', 'demo-item-02', 'missing-id'],
      'seasonal_box',
      '衣替えボックス1'
    );
    const nowIso = '2026-12-05T16:00:00.000Z';

    const { nextItems, data } = applyLocalBatchMove(
      INITIAL_DEMO_ITEMS,
      payload,
      nowIso
    );

    expect(data).toEqual({
      updated_count: 2,
      updated_ids: ['demo-item-01', 'demo-item-02'],
      missing_ids: ['missing-id'],
      storage_type: 'seasonal_box',
      storage_box: '衣替えボックス1',
      updated_at: nowIso,
    });

    const moved1 = nextItems.find((i) => i.id === 'demo-item-01');
    const untouched = nextItems.find((i) => i.id === 'demo-item-03');
    expect(moved1?.storage_type).toBe('seasonal_box');
    expect(moved1?.storage_box).toBe('衣替えボックス1');
    expect(moved1?.updated_at).toBe(nowIso);
    expect(untouched?.storage_type).toBe('hanger');
  });
});
