import type {
  BatchMoveItemsData,
  BatchMoveItemsPayload,
  Item,
  StorageType,
} from '../types/models.ts';

/**
 * 単一アイテムの選択状態をトグルする
 */
export function toggleItemSelection(
  selectedIds: ReadonlySet<string>,
  itemId: string
): Set<string> {
  const next = new Set(selectedIds);
  if (next.has(itemId)) {
    next.delete(itemId);
  } else {
    next.add(itemId);
  }
  return next;
}

/**
 * 現在表示中のアイテムがすべて選択されているか判定する
 */
export function areAllVisibleSelected(
  selectedIds: ReadonlySet<string>,
  visibleItems: readonly Item[]
): boolean {
  if (visibleItems.length === 0) return false;
  return visibleItems.every((item) => selectedIds.has(item.id));
}

/**
 * 表示中アイテムの全選択 / 選択解除をトグルする
 */
export function toggleSelectAllVisible(
  selectedIds: ReadonlySet<string>,
  visibleItems: readonly Item[]
): Set<string> {
  const next = new Set(selectedIds);
  if (areAllVisibleSelected(selectedIds, visibleItems)) {
    for (const item of visibleItems) {
      next.delete(item.id);
    }
  } else {
    for (const item of visibleItems) {
      next.add(item.id);
    }
  }
  return next;
}

/**
 * GAS `batch_move_items` アクション送信用のペイロードを構築する
 */
export function buildBatchMovePayload(
  selectedIds: Iterable<string>,
  storageType: StorageType,
  storageBox: string
): BatchMoveItemsPayload {
  const uniqueIds: string[] = [];
  const seen = new Set<string>();
  for (const rawId of selectedIds) {
    const id = rawId.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    uniqueIds.push(id);
  }

  if (uniqueIds.length === 0) {
    throw new Error('移動するアイテムを1件以上選択してください。');
  }

  return {
    item_ids: uniqueIds,
    storage_type: storageType,
    storage_box: storageBox.trim(),
  };
}

/**
 * ローカル（デモモードおよび楽観的更新）向けに一括移動を適用する。
 * `gas/Code.gs` の `applyBatchMoveItems` と同一の返却契約を保つ。
 */
export function applyLocalBatchMove(
  items: readonly Item[],
  payload: BatchMoveItemsPayload,
  nowIso: string
): { nextItems: Item[]; data: BatchMoveItemsData } {
  const normalizedBox = payload.storage_box.trim();
  const requestedIds: string[] = [];
  const requestedSet = new Set<string>();

  for (const rawId of payload.item_ids) {
    const id = rawId.trim();
    if (id && !requestedSet.has(id)) {
      requestedSet.add(id);
      requestedIds.push(id);
    }
  }

  const foundSet = new Set<string>();
  const updatedIds: string[] = [];

  const nextItems = items.map((item) => {
    if (requestedSet.has(item.id)) {
      foundSet.add(item.id);
      updatedIds.push(item.id);
      return {
        ...item,
        storage_type: payload.storage_type,
        storage_box: normalizedBox,
        updated_at: nowIso,
      };
    }
    return item;
  });

  const missingIds = requestedIds.filter((id) => !foundSet.has(id));

  return {
    nextItems,
    data: {
      updated_count: updatedIds.length,
      updated_ids: updatedIds,
      missing_ids: missingIds,
      storage_type: payload.storage_type,
      storage_box: normalizedBox,
      updated_at: nowIso,
    },
  };
}
