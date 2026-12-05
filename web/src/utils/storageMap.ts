import { STORAGE_TYPE_META, STORAGE_TYPE_ORDER } from '../constants/wardrobe.ts';
import type { Item, Location, StorageType } from '../types/models.ts';

export const UNASSIGNED_BOX_KEY = '__unassigned__';
export const UNASSIGNED_BOX_LABEL = '未設定';
export const MAX_BOX_PREVIEW_ITEMS = 4;

export interface StorageBoxGroup {
  key: string;
  storageType: StorageType;
  boxName: string;
  displayName: string;
  memo: string;
  location: Location | null;
  isDefinedLocation: boolean;
  isUnassigned: boolean;
  items: Item[];
  itemCount: number;
  previewItems: Item[];
  overflowCount: number;
}

export interface StorageTypeGroup {
  storageType: StorageType;
  label: string;
  description: string;
  totalItemCount: number;
  boxes: StorageBoxGroup[];
}

export interface SelectedStorageBox {
  storageType: StorageType;
  boxName: string;
}

function makeBoxGroupKey(boxName: string): string {
  const trimmed = boxName.trim();
  return trimmed ? `box:${trimmed}` : UNASSIGNED_BOX_KEY;
}

/**
 * 収納マップ用グルーピングロジック:
 * 1. `status === 'active'` のアイテムのみ対象
 * 2. `storage_type`（ハンガー / 衣装ケース / 衣替えクリアケース）ごとに分類
 * 3. `locations` 定義済みボックス + アイテム側にのみ存在する `storage_box` + 未設定バケット（該当アイテムがある時のみ）を統合
 * 4. 各ボックスに最大4件のミニサムネイルプレビュー用アイテム配列を付与
 */
export function buildStorageMapGroups(
  items: readonly Item[],
  locations: readonly Location[]
): StorageTypeGroup[] {
  const activeItems = items.filter((item) => item.status === 'active');

  return STORAGE_TYPE_ORDER.map((storageType) => {
    const meta = STORAGE_TYPE_META[storageType];
    const typeItems = activeItems.filter((item) => item.storage_type === storageType);
    const typeLocations = locations.filter((loc) => loc.storage_type === storageType);

    const itemsByBoxName = new Map<string, Item[]>();
    const adHocBoxOrder: string[] = [];

    for (const item of typeItems) {
      const boxName = item.storage_box.trim();
      const bucket = itemsByBoxName.get(boxName);
      if (bucket) {
        bucket.push(item);
      } else {
        itemsByBoxName.set(boxName, [item]);
        if (boxName !== '') {
          adHocBoxOrder.push(boxName);
        }
      }
    }

    const handledBoxNames = new Set<string>();
    const boxes: StorageBoxGroup[] = [];

    // 1. `locations` シートに定義されている収納場所（アイテム 0 件でも表示）
    for (const loc of typeLocations) {
      const boxName = loc.box_name.trim();
      if (!boxName || handledBoxNames.has(boxName)) continue;
      handledBoxNames.add(boxName);

      const boxItems = itemsByBoxName.get(boxName) ?? [];
      boxes.push({
        key: makeBoxGroupKey(boxName),
        storageType,
        boxName,
        displayName: boxName,
        memo: loc.memo.trim(),
        location: loc,
        isDefinedLocation: true,
        isUnassigned: false,
        items: boxItems,
        itemCount: boxItems.length,
        previewItems: boxItems.slice(0, MAX_BOX_PREVIEW_ITEMS),
        overflowCount: Math.max(0, boxItems.length - MAX_BOX_PREVIEW_ITEMS),
      });
    }

    // 2. アイテムの `storage_box` に入力されているが `locations` 未登録のボックス
    for (const boxName of adHocBoxOrder) {
      if (handledBoxNames.has(boxName)) continue;
      handledBoxNames.add(boxName);

      const boxItems = itemsByBoxName.get(boxName) ?? [];
      boxes.push({
        key: makeBoxGroupKey(boxName),
        storageType,
        boxName,
        displayName: boxName,
        memo: '',
        location: null,
        isDefinedLocation: false,
        isUnassigned: false,
        items: boxItems,
        itemCount: boxItems.length,
        previewItems: boxItems.slice(0, MAX_BOX_PREVIEW_ITEMS),
        overflowCount: Math.max(0, boxItems.length - MAX_BOX_PREVIEW_ITEMS),
      });
    }

    // 3. `storage_box` が空のアクティブアイテムが存在する場合のみ「未設定」バケットを追加
    const unassignedItems = itemsByBoxName.get('') ?? [];
    if (unassignedItems.length > 0) {
      boxes.push({
        key: UNASSIGNED_BOX_KEY,
        storageType,
        boxName: '',
        displayName: UNASSIGNED_BOX_LABEL,
        memo: '収納ボックス・ラック名がまだ指定されていないアイテムです',
        location: null,
        isDefinedLocation: false,
        isUnassigned: true,
        items: unassignedItems,
        itemCount: unassignedItems.length,
        previewItems: unassignedItems.slice(0, MAX_BOX_PREVIEW_ITEMS),
        overflowCount: Math.max(0, unassignedItems.length - MAX_BOX_PREVIEW_ITEMS),
      });
    }

    return {
      storageType,
      label: meta.label,
      description: meta.description,
      totalItemCount: typeItems.length,
      boxes,
    };
  });
}

/**
 * 指定した `storage_type` で選択候補となるボックス名一覧（定義済み + 既存アイテム由来）を返す
 */
export function getSuggestedBoxNames(
  storageType: StorageType,
  locations: readonly Location[],
  items: readonly Item[]
): string[] {
  const seen = new Set<string>();
  const names: string[] = [];

  for (const loc of locations) {
    if (loc.storage_type !== storageType) continue;
    const name = loc.box_name.trim();
    if (name && !seen.has(name)) {
      seen.add(name);
      names.push(name);
    }
  }

  for (const item of items) {
    if (item.storage_type !== storageType || item.status === 'archived') continue;
    const name = item.storage_box.trim();
    if (name && !seen.has(name)) {
      seen.add(name);
      names.push(name);
    }
  }

  return names;
}

/**
 * 収納マップで選択されたボックス内のアクティブアイテム一覧を取得する
 */
export function filterItemsInStorageBox(
  items: readonly Item[],
  target: SelectedStorageBox
): Item[] {
  const normalizedTargetBox = target.boxName.trim();
  return items.filter(
    (item) =>
      item.status === 'active' &&
      item.storage_type === target.storageType &&
      item.storage_box.trim() === normalizedTargetBox
  );
}
