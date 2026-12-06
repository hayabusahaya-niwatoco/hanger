import type {
  ClothingAiSuggestion,
  Item,
  ItemStatus,
  Location,
  Outfit,
  StorageType,
  UpsertItemPayload,
  UpsertLocationPayload,
  UpsertOutfitPayload,
} from '../types/models.ts';
import { parseCsvTokens, serializeCsvTokens } from './closetFilter.ts';

export interface ItemFormDraft {
  name: string;
  category: string;
  sub_category: string;
  colors: string[];
  seasons: string[];
  storage_type: StorageType;
  storage_box: string;
  brand: string;
  size_label: string;
  measurements_memo: string;
  material_memo: string;
  status: ItemStatus;
}

export interface LocationFormDraft {
  storage_type: StorageType;
  box_name: string;
  memo: string;
}

export interface OutfitFormDraft {
  title: string;
  item_ids: string[];
  tpo_tags: string[];
  temp_range: string;
  ai_comment: string;
}

export type ModalCloseReason =
  | 'backdrop'
  | 'escape'
  | 'close_button'
  | 'cancel_button';

export type ModalCloseDecision = 'ignore' | 'confirm_discard' | 'close';

export function createItemFormDraft(
  item?: Item | null,
  defaults?: Partial<Pick<ItemFormDraft, 'storage_type' | 'storage_box' | 'category'>>
): ItemFormDraft {
  if (item) {
    return {
      name: item.name,
      category: item.category,
      sub_category: item.sub_category,
      colors: parseCsvTokens(item.colors),
      seasons: parseCsvTokens(item.seasons),
      storage_type: item.storage_type,
      storage_box: item.storage_box,
      brand: item.brand,
      size_label: item.size_label,
      measurements_memo: item.measurements_memo,
      material_memo: item.material_memo,
      status: item.status,
    };
  }

  return {
    name: '',
    category: defaults?.category ?? 'tops',
    sub_category: '',
    colors: [],
    seasons: [],
    storage_type: defaults?.storage_type ?? 'hanger',
    storage_box: defaults?.storage_box ?? '',
    brand: '',
    size_label: '',
    measurements_memo: '',
    material_memo: '',
    status: 'active',
  };
}

/**
 * Gemini AI 自動タグ提案を編集用ドラフトへ反映する純粋関数
 */
export function applyAiSuggestionToDraft(
  draft: ItemFormDraft,
  suggestion: ClothingAiSuggestion
): ItemFormDraft {
  return {
    ...draft,
    name: suggestion.name.trim() || draft.name,
    category: suggestion.category.trim() || draft.category,
    sub_category: suggestion.sub_category.trim(),
    colors:
      suggestion.colors.length > 0 ? [...suggestion.colors] : draft.colors,
    seasons:
      suggestion.seasons.length > 0 ? [...suggestion.seasons] : draft.seasons,
    material_memo: suggestion.material_memo.trim() || draft.material_memo,
  };
}

export function isItemFormDirty(
  initial: ItemFormDraft,
  current: ItemFormDraft
): boolean {
  return (
    initial.name.trim() !== current.name.trim() ||
    initial.category.trim() !== current.category.trim() ||
    initial.sub_category.trim() !== current.sub_category.trim() ||
    serializeCsvTokens(initial.colors) !== serializeCsvTokens(current.colors) ||
    serializeCsvTokens(initial.seasons) !== serializeCsvTokens(current.seasons) ||
    initial.storage_type !== current.storage_type ||
    initial.storage_box.trim() !== current.storage_box.trim() ||
    initial.brand.trim() !== current.brand.trim() ||
    initial.size_label.trim() !== current.size_label.trim() ||
    initial.measurements_memo.trim() !== current.measurements_memo.trim() ||
    initial.material_memo.trim() !== current.material_memo.trim() ||
    initial.status !== current.status
  );
}

export function buildUpsertItemPayload(
  draft: ItemFormDraft,
  existingItem?: Item | null,
  overrides?: {
    image_file_id?: string;
    thumb_file_id?: string;
    ai_tags_json?: string | Record<string, unknown>;
  }
): UpsertItemPayload {
  const trimmedName = draft.name.trim();
  if (!trimmedName) {
    throw new Error('アイテム名は必須です。');
  }

  return {
    ...(existingItem?.id ? { id: existingItem.id } : {}),
    name: trimmedName,
    category: draft.category.trim(),
    sub_category: draft.sub_category.trim(),
    colors: serializeCsvTokens(draft.colors),
    seasons: serializeCsvTokens(draft.seasons),
    storage_type: draft.storage_type,
    storage_box: draft.storage_box.trim(),
    brand: draft.brand.trim(),
    size_label: draft.size_label.trim(),
    measurements_memo: draft.measurements_memo.trim(),
    material_memo: draft.material_memo.trim(),
    image_file_id: overrides?.image_file_id ?? existingItem?.image_file_id ?? '',
    thumb_file_id: overrides?.thumb_file_id ?? existingItem?.thumb_file_id ?? '',
    ai_tags_json: overrides?.ai_tags_json ?? (existingItem?.ai_tags_json || '{}'),
    status: draft.status,
  };
}

export function createLocationFormDraft(
  location?: Location | null,
  defaults?: { storage_type?: StorageType; box_name?: string }
): LocationFormDraft {
  if (location) {
    return {
      storage_type: location.storage_type,
      box_name: location.box_name,
      memo: location.memo,
    };
  }
  return {
    storage_type: defaults?.storage_type ?? 'hanger',
    box_name: defaults?.box_name ?? '',
    memo: '',
  };
}

export function isLocationFormDirty(
  initial: LocationFormDraft,
  current: LocationFormDraft
): boolean {
  return (
    initial.storage_type !== current.storage_type ||
    initial.box_name.trim() !== current.box_name.trim() ||
    initial.memo.trim() !== current.memo.trim()
  );
}

export function buildUpsertLocationPayload(
  draft: LocationFormDraft,
  existingLocation?: Location | null
): UpsertLocationPayload {
  const trimmedBoxName = draft.box_name.trim();
  if (!trimmedBoxName) {
    throw new Error('収納ボックス・ラック名は必須です。');
  }

  return {
    ...(existingLocation?.id ? { id: existingLocation.id } : {}),
    storage_type: draft.storage_type,
    box_name: trimmedBoxName,
    memo: draft.memo.trim(),
  };
}

/**
 * `outfits.item_ids_json` 文字列を安全に UUID 配列へパースする純粋関数
 */
export function parseOutfitItemIds(rawJson: string | undefined | null): string[] {
  if (!rawJson || !rawJson.trim()) return [];
  try {
    const parsed = JSON.parse(rawJson) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const entry of parsed) {
      if (typeof entry !== 'string') continue;
      const clean = entry.trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function createOutfitFormDraft(
  outfit?: Outfit | null,
  defaults?: Partial<OutfitFormDraft>
): OutfitFormDraft {
  if (outfit) {
    return {
      title: outfit.title,
      item_ids: parseOutfitItemIds(outfit.item_ids_json),
      tpo_tags: parseCsvTokens(outfit.tpo_tags),
      temp_range: outfit.temp_range,
      ai_comment: outfit.ai_comment,
    };
  }

  return {
    title: defaults?.title ?? '',
    item_ids: defaults?.item_ids ? [...defaults.item_ids] : [],
    tpo_tags: defaults?.tpo_tags ? [...defaults.tpo_tags] : [],
    temp_range: defaults?.temp_range ?? '',
    ai_comment: defaults?.ai_comment ?? '',
  };
}

export function isOutfitFormDirty(
  initial: OutfitFormDraft,
  current: OutfitFormDraft
): boolean {
  return (
    initial.title.trim() !== current.title.trim() ||
    JSON.stringify(initial.item_ids) !== JSON.stringify(current.item_ids) ||
    serializeCsvTokens(initial.tpo_tags) !== serializeCsvTokens(current.tpo_tags) ||
    initial.temp_range.trim() !== current.temp_range.trim() ||
    initial.ai_comment.trim() !== current.ai_comment.trim()
  );
}

export function buildUpsertOutfitPayload(
  draft: OutfitFormDraft,
  existingOutfit?: Outfit | null
): UpsertOutfitPayload {
  const trimmedTitle = draft.title.trim();
  if (!trimmedTitle) {
    throw new Error('コーディネート名は必須です。');
  }

  const dedupedIds: string[] = [];
  const seen = new Set<string>();
  for (const id of draft.item_ids) {
    const clean = id.trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      dedupedIds.push(clean);
    }
  }

  if (dedupedIds.length === 0) {
    throw new Error('コーディネートに含める衣類を1着以上選択してください。');
  }

  return {
    ...(existingOutfit?.id ? { id: existingOutfit.id } : {}),
    title: trimmedTitle,
    item_ids_json: JSON.stringify(dedupedIds),
    tpo_tags: serializeCsvTokens(draft.tpo_tags),
    temp_range: draft.temp_range.trim(),
    ai_comment: draft.ai_comment.trim(),
  };
}

/**
 * 編集・作成モーダルの誤クローズ防止ガード判定。
 *
 * - 送信中 (`isSubmitting === true`) はいかなるクローズ要求も無視 (`'ignore'`)
 * - 背景クリック (`reason === 'backdrop'`) はテキスト選択ドラッグ外れによる誤消失を防ぐため常時無効化 (`'ignore'`)
 * - 閉じるボタン / キャンセル / Esc キーで未保存変更がある場合は破棄確認 (`'confirm_discard'`) を要求
 * - 未保存変更がなければ即座に閉じる (`'close'`)
 */
export function resolveModalCloseAttempt(
  reason: ModalCloseReason,
  options: {
    isDirty: boolean;
    isSubmitting: boolean;
    disableBackdropClose?: boolean;
  }
): ModalCloseDecision {
  if (options.isSubmitting) {
    return 'ignore';
  }

  const blockBackdrop = options.disableBackdropClose ?? true;
  if (reason === 'backdrop' && blockBackdrop) {
    return 'ignore';
  }

  if (options.isDirty) {
    return 'confirm_discard';
  }

  return 'close';
}
