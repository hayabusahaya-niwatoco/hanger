import type { Item, Location, Outfit } from '../types/models.ts';

/**
 * 本番 GAS 同期データのローカルキャッシュ用キー。
 * デモモード用キー (`hanger.demo.*`) とは完全に分離して管理する。
 */
export const LIVE_CACHE_STORAGE_KEY = 'hanger.liveCache.v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface WardrobeCacheSnapshot {
  version: 1;
  items: Item[];
  outfits: Outfit[];
  locations: Location[];
  synced_at: string;
  server_time?: string;
  source_url?: string;
}

export interface SaveWardrobeCacheInput {
  items: readonly Item[];
  outfits: readonly Outfit[];
  locations: readonly Location[];
  synced_at?: string;
  server_time?: string;
  source_url?: string;
}

function resolveStorage(explicit?: StorageLike): StorageLike | null {
  if (explicit) return explicit;
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    return window.localStorage;
  } catch {
    return null;
  }
}

function normalizeSourceUrl(url?: string): string | undefined {
  const trimmed = url?.trim();
  return trimmed ? trimmed : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidIsoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !value.trim()) return false;
  return !Number.isNaN(Date.parse(value));
}

function isValidItemLike(value: unknown): value is Item {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.storage_type === 'string'
  );
}

function isValidOutfitLike(value: unknown): value is Outfit {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.title === 'string'
  );
}

function isValidLocationLike(value: unknown): value is Location {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.storage_type === 'string' &&
    typeof value.box_name === 'string'
  );
}

/**
 * 最後に GAS 同期に成功したワードローブスナップショットを localStorage に保存する。
 */
export function saveWardrobeCache(
  input: SaveWardrobeCacheInput,
  storage?: StorageLike
): WardrobeCacheSnapshot | null {
  const target = resolveStorage(storage);
  if (!target) return null;

  const syncedAt = isValidIsoTimestamp(input.synced_at)
    ? input.synced_at
    : new Date().toISOString();

  const snapshot: WardrobeCacheSnapshot = {
    version: 1,
    items: [...input.items],
    outfits: [...input.outfits],
    locations: [...input.locations],
    synced_at: syncedAt,
    ...(input.server_time ? { server_time: input.server_time } : {}),
    ...(normalizeSourceUrl(input.source_url)
      ? { source_url: normalizeSourceUrl(input.source_url) }
      : {}),
  };

  try {
    target.setItem(LIVE_CACHE_STORAGE_KEY, JSON.stringify(snapshot));
    return snapshot;
  } catch {
    return null;
  }
}

/**
 * localStorage に保存された最終同期キャッシュを安全に読み込む。
 * 破損 JSON・不正構造・接続先 URL 不一致の場合は例外を投げずに null を返す。
 */
export function loadWardrobeCache(options?: {
  expectedSourceUrl?: string;
  storage?: StorageLike;
}): WardrobeCacheSnapshot | null {
  const target = resolveStorage(options?.storage);
  if (!target) return null;

  let raw: string | null = null;
  try {
    raw = target.getItem(LIVE_CACHE_STORAGE_KEY);
  } catch {
    return null;
  }

  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!isRecord(parsed)) return null;
  if (parsed.version !== 1) return null;
  if (!isValidIsoTimestamp(parsed.synced_at)) return null;
  if (
    !Array.isArray(parsed.items) ||
    !Array.isArray(parsed.outfits) ||
    !Array.isArray(parsed.locations)
  ) {
    return null;
  }

  const expectedUrl = normalizeSourceUrl(options?.expectedSourceUrl);
  const cachedUrl =
    typeof parsed.source_url === 'string'
      ? normalizeSourceUrl(parsed.source_url)
      : undefined;

  if (expectedUrl && cachedUrl && expectedUrl !== cachedUrl) {
    return null;
  }

  const items = parsed.items.filter(isValidItemLike);
  const outfits = parsed.outfits.filter(isValidOutfitLike);
  const locations = parsed.locations.filter(isValidLocationLike);

  // 配列内に破損レコードが混入していた場合は安全側でキャッシュ無効とみなす
  if (
    items.length !== parsed.items.length ||
    outfits.length !== parsed.outfits.length ||
    locations.length !== parsed.locations.length
  ) {
    return null;
  }

  return {
    version: 1,
    items,
    outfits,
    locations,
    synced_at: parsed.synced_at,
    ...(typeof parsed.server_time === 'string' && parsed.server_time
      ? { server_time: parsed.server_time }
      : {}),
    ...(cachedUrl ? { source_url: cachedUrl } : {}),
  };
}

/**
 * 保存済みの本番同期キャッシュを削除する。
 */
export function clearWardrobeCache(storage?: StorageLike): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.removeItem(LIVE_CACHE_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

/**
 * ISO 8601 タイムスタンプを `YYYY/MM/DD HH:mm` 形式へフォーマットする。
 */
export function formatSyncedAt(isoString?: string | null): string {
  if (!isoString) return '';
  const ts = Date.parse(isoString);
  if (Number.isNaN(ts)) return '';

  const d = new Date(ts);
  const yyyy = String(d.getFullYear());
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}/${mm}/${dd} ${hh}:${min}`;
}
