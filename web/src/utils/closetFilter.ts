import {
  getCategoryLabel,
  getColorMeta,
  getStorageTypeLabel,
  getSubCategoryLabel,
} from '../constants/wardrobe.ts';
import type { Item, StorageType } from '../types/models.ts';

export interface ClosetFilterState {
  keyword: string;
  category: string;
  color: string;
  season: string;
  storageType: StorageType | '';
  showArchived: boolean;
}

export const DEFAULT_CLOSET_FILTER: ClosetFilterState = {
  keyword: '',
  category: '',
  color: '',
  season: '',
  storageType: '',
  showArchived: false,
};

/**
 * カンマ区切り文字列を正規化されたトークン配列へ分解する
 */
export function parseCsvTokens(csv: string | undefined | null): string[] {
  if (!csv) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of csv.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      result.push(trimmed);
    }
  }
  return result;
}

/**
 * トークン配列をカンマ区切り文字列へ直列化する
 */
export function serializeCsvTokens(tokens: readonly string[]): string {
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const token of tokens) {
    const trimmed = token.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      clean.push(trimmed);
    }
  }
  return clean.join(',');
}

function normalizeSearchText(input: string): string {
  return input.normalize('NFKC').toLowerCase().trim();
}

function buildItemSearchHaystack(item: Item): string {
  const colorLabels = parseCsvTokens(item.colors).map((c) => getColorMeta(c).label);
  const parts = [
    item.name,
    item.brand,
    item.category,
    getCategoryLabel(item.category),
    item.sub_category,
    getSubCategoryLabel(item.sub_category),
    item.colors,
    ...colorLabels,
    item.storage_box,
    getStorageTypeLabel(item.storage_type),
    item.measurements_memo,
    item.material_memo,
    item.size_label,
  ];
  return normalizeSearchText(parts.filter(Boolean).join(' '));
}

/**
 * フィルタ条件のいずれかが有効かどうか判定する
 */
export function hasActiveClosetFilter(filter: ClosetFilterState): boolean {
  return (
    filter.keyword.trim() !== '' ||
    filter.category !== '' ||
    filter.color !== '' ||
    filter.season !== '' ||
    filter.storageType !== '' ||
    filter.showArchived
  );
}

/**
 * クローゼット一覧の2タップ高速検索・絞り込みロジック
 */
export function filterClosetItems(
  items: readonly Item[],
  filter: ClosetFilterState
): Item[] {
  const queryTerms = normalizeSearchText(filter.keyword)
    .split(/\s+/)
    .filter(Boolean);
  const targetCategory = filter.category.trim().toLowerCase();
  const targetColor = filter.color.trim().toLowerCase();
  const targetSeason = filter.season.trim().toLowerCase();
  const targetStorageType = filter.storageType;

  return items.filter((item) => {
    if (!filter.showArchived && item.status === 'archived') {
      return false;
    }

    if (targetCategory && item.category.trim().toLowerCase() !== targetCategory) {
      return false;
    }

    if (targetStorageType && item.storage_type !== targetStorageType) {
      return false;
    }

    if (targetColor) {
      const itemColors = parseCsvTokens(item.colors).map((c) => c.toLowerCase());
      if (!itemColors.includes(targetColor)) {
        return false;
      }
    }

    if (targetSeason) {
      const itemSeasons = parseCsvTokens(item.seasons).map((s) => s.toLowerCase());
      if (!itemSeasons.includes(targetSeason)) {
        return false;
      }
    }

    if (queryTerms.length > 0) {
      const haystack = buildItemSearchHaystack(item);
      for (const term of queryTerms) {
        if (!haystack.includes(term)) {
          return false;
        }
      }
    }

    return true;
  });
}

/**
 * 最終更新日時の新しい順で安定ソートした配列を返す
 */
export function sortItemsByUpdatedDesc(items: readonly Item[]): Item[] {
  return [...items].sort((a, b) => {
    const timeA = Date.parse(a.updated_at) || 0;
    const timeB = Date.parse(b.updated_at) || 0;
    if (timeB !== timeA) {
      return timeB - timeA;
    }
    return a.name.localeCompare(b.name, 'ja');
  });
}
