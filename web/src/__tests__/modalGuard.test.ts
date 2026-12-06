import { describe, expect, it } from 'vitest';
import {
  INITIAL_DEMO_ITEMS,
  INITIAL_DEMO_LOCATIONS,
  INITIAL_DEMO_OUTFITS,
} from '../data/demoData.ts';
import {
  buildUpsertItemPayload,
  buildUpsertLocationPayload,
  buildUpsertOutfitPayload,
  createItemFormDraft,
  createLocationFormDraft,
  createOutfitFormDraft,
  isItemFormDirty,
  isLocationFormDirty,
  isOutfitFormDirty,
  parseOutfitItemIds,
  resolveModalCloseAttempt,
} from '../utils/modalGuard.ts';

describe('web/src/utils/modalGuard.ts', () => {
  it('blocks accidental backdrop click-to-close in both clean and dirty edit states', () => {
    expect(
      resolveModalCloseAttempt('backdrop', {
        isDirty: false,
        isSubmitting: false,
      })
    ).toBe('ignore');

    expect(
      resolveModalCloseAttempt('backdrop', {
        isDirty: true,
        isSubmitting: false,
      })
    ).toBe('ignore');
  });

  it('requires explicit discard confirmation when closing a dirty modal via Escape, close button, or cancel button', () => {
    for (const reason of ['escape', 'close_button', 'cancel_button'] as const) {
      expect(
        resolveModalCloseAttempt(reason, {
          isDirty: false,
          isSubmitting: false,
        })
      ).toBe('close');

      expect(
        resolveModalCloseAttempt(reason, {
          isDirty: true,
          isSubmitting: false,
        })
      ).toBe('confirm_discard');

      // While API submission is in-flight, never close
      expect(
        resolveModalCloseAttempt(reason, {
          isDirty: true,
          isSubmitting: true,
        })
      ).toBe('ignore');
    }
  });

  it('detects unsaved changes on ItemFormDraft and preserves existing Drive file IDs on save', () => {
    const existing = {
      ...INITIAL_DEMO_ITEMS[0],
      image_file_id: 'photo-123',
      thumb_file_id: 'thumb-123',
    };

    const initialDraft = createItemFormDraft(existing);
    expect(isItemFormDirty(initialDraft, { ...initialDraft })).toBe(false);

    const modifiedDraft = {
      ...initialDraft,
      storage_box: 'チェスト1段目',
      colors: ['white', 'navy'],
    };
    expect(isItemFormDirty(initialDraft, modifiedDraft)).toBe(true);

    const payload = buildUpsertItemPayload(modifiedDraft, existing);
    expect(payload).toMatchObject({
      id: existing.id,
      name: existing.name,
      colors: 'white,navy',
      storage_box: 'チェスト1段目',
      image_file_id: 'photo-123',
      thumb_file_id: 'thumb-123',
    });

    expect(() =>
      buildUpsertItemPayload({ ...initialDraft, name: '   ' }, existing)
    ).toThrow('必須');
  });

  it('detects unsaved changes and validates LocationFormDraft', () => {
    const existingLoc = INITIAL_DEMO_LOCATIONS[0];
    const initialLocDraft = createLocationFormDraft(existingLoc);
    expect(isLocationFormDirty(initialLocDraft, { ...initialLocDraft })).toBe(
      false
    );

    const editedLocDraft = {
      ...initialLocDraft,
      memo: '防虫剤交換: 2026/12',
    };
    expect(isLocationFormDirty(initialLocDraft, editedLocDraft)).toBe(true);

    const locPayload = buildUpsertLocationPayload(editedLocDraft, existingLoc);
    expect(locPayload).toEqual({
      id: existingLoc.id,
      storage_type: existingLoc.storage_type,
      box_name: existingLoc.box_name,
      memo: '防虫剤交換: 2026/12',
    });

    expect(() =>
      buildUpsertLocationPayload({ ...initialLocDraft, box_name: '' })
    ).toThrow('必須');
  });

  it('detects unsaved changes and validates OutfitFormDraft for Lookbook CRUD', () => {
    const existingOutfit = INITIAL_DEMO_OUTFITS[0];
    expect(parseOutfitItemIds(existingOutfit.item_ids_json)).toContain('demo-item-02');
    expect(parseOutfitItemIds('<<<broken-json>>>')).toEqual([]);

    const initialOutfitDraft = createOutfitFormDraft(existingOutfit);
    expect(
      isOutfitFormDirty(initialOutfitDraft, {
        ...initialOutfitDraft,
        item_ids: [...initialOutfitDraft.item_ids],
        tpo_tags: [...initialOutfitDraft.tpo_tags],
      })
    ).toBe(false);

    const editedOutfitDraft = {
      ...initialOutfitDraft,
      title: '冬のジャケパン通勤コーデ',
      tpo_tags: ['きれいめ', '防寒重視'],
    };
    expect(isOutfitFormDirty(initialOutfitDraft, editedOutfitDraft)).toBe(true);

    const payload = buildUpsertOutfitPayload(editedOutfitDraft, existingOutfit);
    expect(payload).toEqual({
      id: existingOutfit.id,
      title: '冬のジャケパン通勤コーデ',
      item_ids_json: JSON.stringify(initialOutfitDraft.item_ids),
      tpo_tags: 'きれいめ,防寒重視',
      temp_range: existingOutfit.temp_range,
      ai_comment: existingOutfit.ai_comment,
    });

    expect(() =>
      buildUpsertOutfitPayload({ ...editedOutfitDraft, title: '  ' })
    ).toThrow('必須');
    expect(() =>
      buildUpsertOutfitPayload({ ...editedOutfitDraft, item_ids: [] })
    ).toThrow('1着以上');
  });
});
