import type {
  AiOutfitSuggestion,
  Item,
  PurchaseVerdict,
  UpsertOutfitPayload,
  WardrobeItemSummary,
} from '../types/models.ts';
import { serializeCsvTokens } from './closetFilter.ts';

/**
 * AIコーデ提案の TPO・気分プリセットチップ（要件定義準拠）
 */
export const STYLIST_TPO_PRESETS = [
  '雨の日',
  'ライブ参戦',
  'カフェ作業',
  'きれいめ',
  'カジュアル',
  '防寒重視',
] as const;

/**
 * ルックブック手動作成モーダル用の TPO プリセット候補
 */
export const LOOKBOOK_TPO_PRESETS = [
  '雨の日',
  'ライブ参戦',
  'カフェ作業',
  'きれいめ',
  'カジュアル',
  '防寒重視',
  '通勤',
  '旅行',
] as const;

export const TEMP_RANGE_PRESETS = [
  '5〜10℃（真冬）',
  '10〜15℃（冬・肌寒い日）',
  '15〜20℃（春・秋）',
  '20〜25℃（快適・長袖〜半袖）',
  '25℃以上（夏・猛暑）',
] as const;

export interface PurchaseVerdictMeta {
  value: PurchaseVerdict;
  label: string;
  shortLabel: string;
  badgeClass: 'badge-ok' | 'badge-warn' | 'badge-err';
  toneClass: 'is-buy' | 'is-consider' | 'is-hold';
}

export const PURCHASE_VERDICT_META: Record<PurchaseVerdict, PurchaseVerdictMeta> = {
  buy: {
    value: 'buy',
    label: '買い推奨（手持ちと好相性）',
    shortLabel: '買い推奨',
    badgeClass: 'badge-ok',
    toneClass: 'is-buy',
  },
  consider: {
    value: 'consider',
    label: '慎重に検討（使い分け確認）',
    shortLabel: '慎重に検討',
    badgeClass: 'badge-warn',
    toneClass: 'is-consider',
  },
  hold: {
    value: 'hold',
    label: '見送り推奨（重複・着回し注意）',
    shortLabel: '見送り推奨',
    badgeClass: 'badge-err',
    toneClass: 'is-hold',
  },
};

/**
 * クローゼット内のアイテム一覧から AI 送信用コンパクト要約 (`items_summary`) を生成する純粋関数
 * - アーカイブ済み (`status === 'archived'`) は除外
 * - 既定では今すぐ着られる服 (`hanger` + `case`) のみ対象とし、`includeSeasonalBox` が true の場合のみ `seasonal_box` を含める
 * - ただし `anchorItemId` が明示指定された場合は、そのアイテムが active であれば確実に含める
 */
export function buildCandidateItemsSummary(
  items: readonly Item[],
  options?: {
    includeSeasonalBox?: boolean;
    anchorItemId?: string;
  }
): WardrobeItemSummary[] {
  const includeSeasonal = Boolean(options?.includeSeasonalBox);
  const anchorId = (options?.anchorItemId ?? '').trim();

  const summaries: WardrobeItemSummary[] = [];
  for (const item of items) {
    if (item.status !== 'active') continue;

    const isAnchor = anchorId !== '' && item.id === anchorId;
    const isOutNow =
      item.storage_type === 'hanger' || item.storage_type === 'case';

    if (!includeSeasonal && !isOutNow && !isAnchor) {
      continue;
    }

    summaries.push({
      id: item.id,
      name: item.name,
      category: item.category,
      sub_category: item.sub_category,
      colors: item.colors,
      seasons: item.seasons,
      storage_type: item.storage_type,
      material_memo: item.material_memo,
    });
  }

  return summaries;
}

/**
 * AIコーデ提案の1件を `upsert_outfit` ペイロードへ変換する純粋関数
 */
export function buildOutfitPayloadFromAiSuggestion(
  suggestion: AiOutfitSuggestion
): UpsertOutfitPayload {
  const commentParts: string[] = [];
  if (suggestion.reason.trim()) {
    commentParts.push(suggestion.reason.trim());
  }
  if (suggestion.styling_tip.trim()) {
    commentParts.push(`着こなしメモ: ${suggestion.styling_tip.trim()}`);
  }

  return {
    title: suggestion.title.trim() || 'AI提案コーディネート',
    item_ids_json: JSON.stringify(suggestion.item_ids),
    tpo_tags: serializeCsvTokens(suggestion.tpo_tags),
    temp_range: suggestion.temp_range.trim(),
    ai_comment: commentParts.join(' / '),
  };
}
