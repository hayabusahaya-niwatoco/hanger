import {
  CATEGORY_OPTIONS,
  COLOR_OPTIONS,
  getCategoryLabel,
  getColorMeta,
  getStorageTypeLabel,
  SEASON_OPTIONS,
  STORAGE_TYPE_ORDER,
} from '../constants/wardrobe.ts';
import type { Item, Outfit, StorageType } from '../types/models.ts';
import { parseCsvTokens, type ClosetFilterState } from './closetFilter.ts';

export interface WardrobeKpiSummary {
  activeItemCount: number;
  archivedItemCount: number;
  totalItemCount: number;
  currentlyOutCount: number;
  seasonalStorageCount: number;
  outfitCount: number;
  photoCoveredCount: number;
  missingPhotoCount: number;
  photoCoveragePercent: number;
}

export interface ColorDistributionRow {
  value: string;
  label: string;
  hex: string;
  borderHex?: string;
  count: number;
  /** 使用中アイテム全体に対する割合 (%) */
  percentage: number;
  /** 積み上げカラーバー用の全色タグ中シェア (%) */
  sharePercent: number;
}

export interface CategoryDistributionRow {
  value: string;
  label: string;
  count: number;
  percentage: number;
  drillable: boolean;
}

export interface SeasonCoverageRow {
  value: string;
  label: string;
  count: number;
  percentage: number;
}

export interface StorageDistributionRow {
  storageType: StorageType;
  label: string;
  count: number;
  percentage: number;
}

export type WardrobeInsightTone = 'info' | 'warn' | 'positive';

export interface WardrobeInsight {
  id: string;
  tone: WardrobeInsightTone;
  message: string;
  filterAction?: Partial<ClosetFilterState>;
  actionLabel?: string;
}

export interface WardrobeAnalytics {
  kpi: WardrobeKpiSummary;
  colorDistribution: ColorDistributionRow[];
  categoryDistribution: CategoryDistributionRow[];
  seasonCoverage: SeasonCoverageRow[];
  storageDistribution: StorageDistributionRow[];
  insights: WardrobeInsight[];
}

const COLOR_ORDER_MAP = new Map<string, number>(
  COLOR_OPTIONS.map((c, idx) => [c.value, idx])
);

const CATEGORY_ORDER_MAP = new Map<string, number>(
  CATEGORY_OPTIONS.map((c, idx) => [c.value, idx])
);

function calcPercent(part: number, total: number): number {
  if (total <= 0 || part <= 0) return 0;
  return Math.round((part / total) * 100);
}

function hasPhotoAsset(item: Item): boolean {
  return (
    (item.thumb_file_id ?? '').trim() !== '' ||
    (item.image_file_id ?? '').trim() !== ''
  );
}

/**
 * アクティブな手持ちアイテムと保存済みルックブックから、
 * API 追加通信ゼロでワードローブ分析指標とルールベース所見を集計する純粋関数。
 */
export function computeWardrobeAnalytics(
  items: readonly Item[],
  outfits: readonly Outfit[]
): WardrobeAnalytics {
  const activeItems = items.filter((item) => item.status === 'active');
  const activeItemCount = activeItems.length;
  const archivedItemCount = items.filter(
    (item) => item.status === 'archived'
  ).length;

  let hangerCount = 0;
  let caseCount = 0;
  let seasonalBoxCount = 0;
  let photoCoveredCount = 0;

  const colorCounts = new Map<string, number>();
  const categoryCounts = new Map<string, number>();
  const seasonCounts = new Map<string, number>(
    SEASON_OPTIONS.map((s) => [s.value, 0])
  );

  for (const item of activeItems) {
    if (item.storage_type === 'hanger') {
      hangerCount += 1;
    } else if (item.storage_type === 'case') {
      caseCount += 1;
    } else if (item.storage_type === 'seasonal_box') {
      seasonalBoxCount += 1;
    }

    if (hasPhotoAsset(item)) {
      photoCoveredCount += 1;
    }

    const catKey = (item.category ?? '').trim().toLowerCase();
    categoryCounts.set(catKey, (categoryCounts.get(catKey) ?? 0) + 1);

    const colorTokens = parseCsvTokens(item.colors).map((c) => c.toLowerCase());
    for (const token of colorTokens) {
      colorCounts.set(token, (colorCounts.get(token) ?? 0) + 1);
    }

    const seasonTokens = parseCsvTokens(item.seasons).map((s) => s.toLowerCase());
    for (const token of seasonTokens) {
      if (seasonCounts.has(token)) {
        seasonCounts.set(token, (seasonCounts.get(token) ?? 0) + 1);
      }
    }
  }

  const currentlyOutCount = hangerCount + caseCount;
  const missingPhotoCount = Math.max(0, activeItemCount - photoCoveredCount);
  const photoCoveragePercent = calcPercent(photoCoveredCount, activeItemCount);

  const kpi: WardrobeKpiSummary = {
    activeItemCount,
    archivedItemCount,
    totalItemCount: items.length,
    currentlyOutCount,
    seasonalStorageCount: seasonalBoxCount,
    outfitCount: outfits.length,
    photoCoveredCount,
    missingPhotoCount,
    photoCoveragePercent,
  };

  // カラー構成集計
  let totalColorMentions = 0;
  for (const count of colorCounts.values()) {
    totalColorMentions += count;
  }

  const colorDistribution: ColorDistributionRow[] = Array.from(
    colorCounts.entries()
  )
    .map(([value, count]) => {
      const meta = getColorMeta(value);
      return {
        value,
        label: meta.label,
        hex: meta.hex,
        borderHex: meta.borderHex,
        count,
        percentage: calcPercent(count, activeItemCount),
        sharePercent: calcPercent(count, totalColorMentions),
      };
    })
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      const orderA = COLOR_ORDER_MAP.get(a.value) ?? 999;
      const orderB = COLOR_ORDER_MAP.get(b.value) ?? 999;
      if (orderA !== orderB) return orderA - orderB;
      return a.label.localeCompare(b.label, 'ja');
    });

  // カテゴリ別集計
  const categoryDistribution: CategoryDistributionRow[] = Array.from(
    categoryCounts.entries()
  )
    .map(([value, count]) => ({
      value,
      label: getCategoryLabel(value),
      count,
      percentage: calcPercent(count, activeItemCount),
      drillable: value !== '',
    }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      const orderA = CATEGORY_ORDER_MAP.get(a.value) ?? 999;
      const orderB = CATEGORY_ORDER_MAP.get(b.value) ?? 999;
      if (orderA !== orderB) return orderA - orderB;
      return a.label.localeCompare(b.label, 'ja');
    });

  // 季節カバー率（春・夏・秋・冬の固定順）
  const seasonCoverage: SeasonCoverageRow[] = SEASON_OPTIONS.map((season) => {
    const count = seasonCounts.get(season.value) ?? 0;
    return {
      value: season.value,
      label: season.label,
      count,
      percentage: calcPercent(count, activeItemCount),
    };
  });

  // 収納形態別内訳（ハンガー / 衣装ケース / 衣替えクリアケース）
  const storageCounts: Record<StorageType, number> = {
    hanger: hangerCount,
    case: caseCount,
    seasonal_box: seasonalBoxCount,
  };

  const storageDistribution: StorageDistributionRow[] = STORAGE_TYPE_ORDER.map(
    (storageType) => {
      const count = storageCounts[storageType];
      return {
        storageType,
        label: getStorageTypeLabel(storageType),
        count,
        percentage: calcPercent(count, activeItemCount),
      };
    }
  );

  // ルールベース所見チップ生成
  const insights = buildRuleBasedInsights({
    kpi,
    colorDistribution,
    seasonCoverage,
  });

  return {
    kpi,
    colorDistribution,
    categoryDistribution,
    seasonCoverage,
    storageDistribution,
    insights,
  };
}

function buildRuleBasedInsights(params: {
  kpi: WardrobeKpiSummary;
  colorDistribution: readonly ColorDistributionRow[];
  seasonCoverage: readonly SeasonCoverageRow[];
}): WardrobeInsight[] {
  const { kpi, colorDistribution, seasonCoverage } = params;
  const insights: WardrobeInsight[] = [];

  if (kpi.activeItemCount === 0) {
    insights.push({
      id: 'empty-wardrobe',
      tone: 'info',
      message:
        'まだ使用中のアイテムが登録されていません。手持ち服を登録すると色・季節・収納の傾向が自動で可視化されます。',
    });
    return insights;
  }

  // 1. カラー偏りチェック（全体の35%以上を単一色が占める場合）
  const topColor = colorDistribution[0];
  if (kpi.activeItemCount >= 3 && topColor && topColor.percentage >= 35) {
    insights.push({
      id: `dominant-color-${topColor.value}`,
      tone: topColor.percentage >= 50 ? 'warn' : 'info',
      message: `${topColor.label}系が全体の${topColor.percentage}%（${topColor.count}点）を占めています。差し色や異なるトーンを意識するとコーデの幅が広がります。`,
      filterAction: { color: topColor.value },
      actionLabel: `${topColor.label}を見る`,
    });
  }

  // 2. 季節カバー率の偏り・不足チェック
  if (kpi.activeItemCount >= 4) {
    const zeroSeasons = seasonCoverage.filter((s) => s.count === 0);
    if (zeroSeasons.length > 0 && zeroSeasons.length < seasonCoverage.length) {
      const labels = zeroSeasons.map((s) => s.label).join('・');
      insights.push({
        id: 'missing-seasons',
        tone: 'warn',
        message: `${labels}向けのアイテムが未登録です。季節タグの付け忘れや買い足し候補を確認してみましょう。`,
      });
    } else if (zeroSeasons.length === 0) {
      const sortedByCount = [...seasonCoverage].sort((a, b) => a.count - b.count);
      const minSeason = sortedByCount[0];
      const maxSeason = sortedByCount[sortedByCount.length - 1];
      if (
        minSeason &&
        maxSeason &&
        minSeason.percentage <= 25 &&
        maxSeason.count - minSeason.count >= 2
      ) {
        insights.push({
          id: `thin-season-${minSeason.value}`,
          tone: 'info',
          message: `${minSeason.label}のアイテムが${minSeason.count}点（${minSeason.percentage}%）と他季節より少なめです。`,
          filterAction: { season: minSeason.value },
          actionLabel: `${minSeason.label}を見る`,
        });
      }
    }
  }

  // 3. 写真登録率チェック
  if (kpi.missingPhotoCount > 0) {
    if (kpi.photoCoveragePercent === 0) {
      insights.push({
        id: 'photos-none',
        tone: 'warn',
        message: `写真が未登録のアイテムが${kpi.missingPhotoCount}点あります。写真を追加すると買い足し診断やAIコーデ提案がより快適になります。`,
      });
    } else if (kpi.photoCoveragePercent < 80) {
      insights.push({
        id: 'photos-partial',
        tone: 'info',
        message: `写真登録率は${kpi.photoCoveragePercent}%です（未登録 ${kpi.missingPhotoCount}点）。少しずつ写真を揃えると一目で探しやすくなります。`,
      });
    }
  } else if (kpi.activeItemCount >= 3) {
    insights.push({
      id: 'photos-complete',
      tone: 'positive',
      message: `使用中アイテム全${kpi.activeItemCount}点に写真が登録されています。`,
    });
  }

  // 4. 衣替えクリアケース保管比率チェック
  if (
    kpi.activeItemCount >= 4 &&
    kpi.seasonalStorageCount > 0 &&
    kpi.seasonalStorageCount / kpi.activeItemCount >= 0.45
  ) {
    const seasonalPct = calcPercent(
      kpi.seasonalStorageCount,
      kpi.activeItemCount
    );
    insights.push({
      id: 'seasonal-storage-ratio',
      tone: 'info',
      message: `衣替えクリアケースに全体の${seasonalPct}%（${kpi.seasonalStorageCount}点）が保管中です。季節の変わり目は一括移動で入れ替えられます。`,
      filterAction: { storageType: 'seasonal_box' },
      actionLabel: '衣替え保管を見る',
    });
  }

  // 5. ルックブック活用ヒント
  if (kpi.activeItemCount >= 3 && kpi.outfitCount === 0) {
    insights.push({
      id: 'empty-lookbook',
      tone: 'info',
      message:
        '保存済みルックブックがまだありません。「コーデ・診断」タブから定番コーデを保存しておくと毎朝の服選びがスムーズになります。',
    });
  }

  return insights.slice(0, 5);
}
