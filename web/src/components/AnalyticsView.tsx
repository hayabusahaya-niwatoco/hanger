import { useMemo } from 'react';
import type { Item, Outfit, StorageType } from '../types/models.ts';
import { computeWardrobeAnalytics } from '../utils/analytics.ts';
import type { ClosetFilterState } from '../utils/closetFilter.ts';

export interface AnalyticsViewProps {
  items: readonly Item[];
  outfits: readonly Outfit[];
  onDrillDownToCloset: (
    filterPatch: Partial<ClosetFilterState>,
    label?: string
  ) => void;
  onOpenCreateItem?: () => void;
  isOfflineReadOnly?: boolean;
}

const SEASON_BAR_COLORS: Record<string, string> = {
  spring: '#2e7d52',
  summer: '#0b57d0',
  autumn: '#c26a1b',
  winter: '#475569',
};

const STORAGE_BAR_COLORS: Record<StorageType, string> = {
  hanger: '#0b57d0',
  case: '#137333',
  seasonal_box: '#b06000',
};

export interface AnalyticsViewContentProps {
  analytics: ReturnType<typeof computeWardrobeAnalytics>;
  onDrillDownToCloset: (
    filterPatch: Partial<ClosetFilterState>,
    label?: string
  ) => void;
  onOpenCreateItem?: () => void;
  isOfflineReadOnly?: boolean;
}

export function AnalyticsView({
  items,
  outfits,
  onDrillDownToCloset,
  onOpenCreateItem,
  isOfflineReadOnly = false,
}: AnalyticsViewProps) {
  const analytics = useMemo(
    () => computeWardrobeAnalytics(items, outfits),
    [items, outfits]
  );

  return (
    <AnalyticsViewContent
      analytics={analytics}
      onDrillDownToCloset={onDrillDownToCloset}
      onOpenCreateItem={onOpenCreateItem}
      isOfflineReadOnly={isOfflineReadOnly}
    />
  );
}

export function AnalyticsViewContent({
  analytics,
  onDrillDownToCloset,
  onOpenCreateItem,
  isOfflineReadOnly = false,
}: AnalyticsViewContentProps) {
  const {
    kpi,
    colorDistribution,
    categoryDistribution,
    seasonCoverage,
    storageDistribution,
    insights,
  } = analytics;

  // Photo coverage ring geometry
  const ringRadius = 18;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference * (1 - Math.min(100, Math.max(0, kpi.photoCoveragePercent)) / 100);

  // Stacked SVG color segments
  const totalColorCount = colorDistribution.reduce((sum, row) => sum + row.count, 0);
  let colorCursor = 0;
  const colorSegments =
    totalColorCount > 0
      ? colorDistribution.map((row) => {
          const width = (row.count / totalColorCount) * 100;
          const seg = { ...row, x: colorCursor, width };
          colorCursor += width;
          return seg;
        })
      : [];

  // Stacked SVG storage segments
  let storageCursor = 0;
  const storageSegments =
    kpi.activeItemCount > 0
      ? storageDistribution
          .filter((row) => row.count > 0)
          .map((row) => {
            const width = (row.count / kpi.activeItemCount) * 100;
            const seg = {
              ...row,
              x: storageCursor,
              width,
              fill: STORAGE_BAR_COLORS[row.storageType],
            };
            storageCursor += width;
            return seg;
          })
      : [];

  const maxColorCount = colorDistribution[0]?.count ?? 0;
  const maxCategoryCount = categoryDistribution[0]?.count ?? 0;
  const maxSeasonCount = Math.max(1, ...seasonCoverage.map((s) => s.count));

  if (kpi.activeItemCount === 0) {
    return (
      <div className="analytics-view">
        <section className="empty-state-card" aria-label="ワードローブ分析の空状態">
          <p className="empty-state-title">分析対象の使用中アイテムがまだありません</p>
          <p className="empty-state-desc">
            手持ちの服を登録すると、カラーバランス・カテゴリ構成・季節カバー率・収納分布とワードローブ診断チップが自動で表示されます。
            {kpi.archivedItemCount > 0 &&
              `（アーカイブ済みアイテムが ${kpi.archivedItemCount} 点あります）`}
          </p>
          {onOpenCreateItem && (
            <div className="empty-state-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={onOpenCreateItem}
                disabled={isOfflineReadOnly}
              >
                ＋ 最初のアイテムを登録する
              </button>
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="analytics-view" aria-label="ワードローブ分析ダッシュボード">
      {/* KPI サマリーカード群 */}
      <section className="analytics-kpi-grid" aria-label="主要指標サマリー">
        <article className="analytics-kpi-card">
          <span className="analytics-kpi-label">使用中アイテム</span>
          <div className="analytics-kpi-value-row">
            <strong className="analytics-kpi-value">{kpi.activeItemCount}</strong>
            <span className="analytics-kpi-unit">点</span>
          </div>
          <span className="analytics-kpi-sub">
            アーカイブ済: {kpi.archivedItemCount} 点
          </span>
        </article>

        <article className="analytics-kpi-card">
          <span className="analytics-kpi-label">出ている服 / 衣替え中</span>
          <div className="analytics-kpi-value-row">
            <strong className="analytics-kpi-value">{kpi.currentlyOutCount}</strong>
            <span className="analytics-kpi-unit">点</span>
            <span className="analytics-kpi-divider">/</span>
            <strong className="analytics-kpi-value is-secondary">
              {kpi.seasonalStorageCount}
            </strong>
            <span className="analytics-kpi-unit">点</span>
          </div>
          <span className="analytics-kpi-sub">
            ハンガー・衣装ケース / 衣替えクリアケース
          </span>
        </article>

        <article className="analytics-kpi-card">
          <span className="analytics-kpi-label">保存済みルックブック</span>
          <div className="analytics-kpi-value-row">
            <strong className="analytics-kpi-value">{kpi.outfitCount}</strong>
            <span className="analytics-kpi-unit">コーデ</span>
          </div>
          <span className="analytics-kpi-sub">
            定番コーデ・お気に入り登録数
          </span>
        </article>

        <article className="analytics-kpi-card analytics-kpi-card--ring">
          <div className="analytics-kpi-ring-text">
            <span className="analytics-kpi-label">写真カバー率</span>
            <div className="analytics-kpi-value-row">
              <strong className="analytics-kpi-value">
                {kpi.photoCoveragePercent}
              </strong>
              <span className="analytics-kpi-unit">%</span>
            </div>
            <span className="analytics-kpi-sub">
              {kpi.photoCoveredCount} / {kpi.activeItemCount} 点に写真あり
            </span>
          </div>
          <svg
            className="analytics-ring-svg"
            width="48"
            height="48"
            viewBox="0 0 48 48"
            role="img"
            aria-label={`写真カバー率 ${kpi.photoCoveragePercent}%`}
          >
            <circle
              cx="24"
              cy="24"
              r={ringRadius}
              fill="none"
              stroke="var(--border-hairline)"
              strokeWidth="5"
            />
            <circle
              cx="24"
              cy="24"
              r={ringRadius}
              fill="none"
              stroke="var(--accent-primary)"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringOffset}
              transform="rotate(-90 24 24)"
            />
          </svg>
        </article>
      </section>

      {/* ルールベース所見チップ */}
      {insights.length > 0 && (
        <section
          className="surface-card analytics-insights-card"
          aria-labelledby="analytics-insights-heading"
        >
          <div className="analytics-card-header">
            <div>
              <h3 id="analytics-insights-heading" className="analytics-card-title">
                ワードローブ所見（自動集計）
              </h3>
              <p className="analytics-card-desc">
                手持ちデータの傾向から色偏り・季節バランス・写真登録状況をチェックしています
              </p>
            </div>
          </div>

          <ul className="analytics-insights-list">
            {insights.map((insight) => (
              <li
                key={insight.id}
                className={`analytics-insight-chip is-${insight.tone}`}
              >
                <span className="analytics-insight-dot" aria-hidden="true" />
                <span className="analytics-insight-text">{insight.message}</span>
                {insight.filterAction && (
                  <button
                    type="button"
                    className="analytics-insight-action"
                    onClick={() =>
                      onDrillDownToCloset(
                        insight.filterAction!,
                        insight.actionLabel
                      )
                    }
                  >
                    {insight.actionLabel ?? '絞り込む'} →
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* チャート2カラムグリッド */}
      <div className="analytics-charts-grid">
        {/* 1. カラーバランスチャート */}
        <section
          className="surface-card analytics-chart-card"
          aria-labelledby="analytics-color-heading"
        >
          <div className="analytics-card-header">
            <div>
              <h3 id="analytics-color-heading" className="analytics-card-title">
                カラーバランス
              </h3>
              <p className="analytics-card-desc">
                各色をタップするとクローゼットをその色で絞り込みます
              </p>
            </div>
            <span className="badge badge-neutral">
              {colorDistribution.length} 色
            </span>
          </div>

          {colorDistribution.length === 0 ? (
            <p className="analytics-empty-inline">
              色タグが設定されたアイテムがまだありません。
            </p>
          ) : (
            <>
              {/* 積み上げカラーバー (SVG) */}
              <div className="analytics-stacked-svg-wrap">
                <svg
                  className="analytics-stacked-svg"
                  viewBox="0 0 100 10"
                  preserveAspectRatio="none"
                  role="img"
                  aria-label="手持ちアイテムのカラー構成バー"
                >
                  <clipPath id="analytics-color-bar-clip">
                    <rect x="0" y="0" width="100" height="10" rx="5" ry="5" />
                  </clipPath>
                  <g clipPath="url(#analytics-color-bar-clip)">
                    {colorSegments.map((seg) => (
                      <rect
                        key={seg.value}
                        x={seg.x}
                        y="0"
                        width={Math.max(seg.width, 0.5)}
                        height="10"
                        fill={seg.hex}
                      >
                        <title>
                          {`${seg.label}: ${seg.count}点 (${seg.percentage}%)`}
                        </title>
                      </rect>
                    ))}
                  </g>
                </svg>
              </div>

              <div className="analytics-bars-list" role="list">
                {colorDistribution.map((row) => {
                  const barWidth =
                    maxColorCount > 0
                      ? Math.max(6, Math.round((row.count / maxColorCount) * 100))
                      : 0;
                  return (
                    <button
                      key={row.value}
                      type="button"
                      role="listitem"
                      className="analytics-bar-row"
                      onClick={() =>
                        onDrillDownToCloset({ color: row.value }, row.label)
                      }
                      aria-label={`${row.label}: ${row.count}点（全体の${row.percentage}%）。タップしてクローゼットで絞り込む`}
                    >
                      <span className="analytics-row-label">
                        <span
                          className="swatch-dot"
                          style={{
                            backgroundColor: row.hex,
                            borderColor: row.borderHex ?? 'rgba(0,0,0,0.16)',
                          }}
                        />
                        <span>{row.label}</span>
                      </span>
                      <span className="analytics-row-track" aria-hidden="true">
                        <span
                          className="analytics-row-fill"
                          style={{
                            width: `${barWidth}%`,
                            backgroundColor:
                              row.value === 'white' ? '#94a3b8' : row.hex,
                          }}
                        />
                      </span>
                      <span className="analytics-row-metrics">
                        <strong>{row.count}</strong>
                        <span className="analytics-row-pct">
                          点 ({row.percentage}%)
                        </span>
                        <span className="analytics-row-arrow" aria-hidden="true">
                          →
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </section>

        {/* 2. カテゴリ内訳チャート */}
        <section
          className="surface-card analytics-chart-card"
          aria-labelledby="analytics-category-heading"
        >
          <div className="analytics-card-header">
            <div>
              <h3 id="analytics-category-heading" className="analytics-card-title">
                カテゴリ内訳
              </h3>
              <p className="analytics-card-desc">
                カテゴリをタップして該当アイテム一覧へ移動できます
              </p>
            </div>
            <span className="badge badge-neutral">
              {categoryDistribution.length} カテゴリ
            </span>
          </div>

          <div className="analytics-bars-list" role="list">
            {categoryDistribution.map((row) => {
              const barWidth =
                maxCategoryCount > 0
                  ? Math.max(6, Math.round((row.count / maxCategoryCount) * 100))
                  : 0;

              if (!row.drillable) {
                return (
                  <div
                    key={row.value || 'uncategorized'}
                    role="listitem"
                    className="analytics-bar-row is-static"
                  >
                    <span className="analytics-row-label">{row.label}</span>
                    <span className="analytics-row-track" aria-hidden="true">
                      <span
                        className="analytics-row-fill is-neutral"
                        style={{ width: `${barWidth}%` }}
                      />
                    </span>
                    <span className="analytics-row-metrics">
                      <strong>{row.count}</strong>
                      <span className="analytics-row-pct">
                        点 ({row.percentage}%)
                      </span>
                    </span>
                  </div>
                );
              }

              return (
                <button
                  key={row.value}
                  type="button"
                  role="listitem"
                  className="analytics-bar-row"
                  onClick={() =>
                    onDrillDownToCloset({ category: row.value }, row.label)
                  }
                  aria-label={`${row.label}: ${row.count}点（全体の${row.percentage}%）。タップしてクローゼットで絞り込む`}
                >
                  <span className="analytics-row-label">{row.label}</span>
                  <span className="analytics-row-track" aria-hidden="true">
                    <span
                      className="analytics-row-fill is-primary"
                      style={{ width: `${barWidth}%` }}
                    />
                  </span>
                  <span className="analytics-row-metrics">
                    <strong>{row.count}</strong>
                    <span className="analytics-row-pct">
                      点 ({row.percentage}%)
                    </span>
                    <span className="analytics-row-arrow" aria-hidden="true">
                      →
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 3. 季節カバー率チャート */}
        <section
          className="surface-card analytics-chart-card"
          aria-labelledby="analytics-season-heading"
        >
          <div className="analytics-card-header">
            <div>
              <h3 id="analytics-season-heading" className="analytics-card-title">
                季節カバー率（春・夏・秋・冬）
              </h3>
              <p className="analytics-card-desc">
                複数季節タグを持つ服は各季節にカウントされます（タップで絞り込み）
              </p>
            </div>
          </div>

          {/* 4季節 縦棒SVGグラフ */}
          <div className="analytics-season-svg-wrap">
            <svg
              className="analytics-season-svg"
              viewBox="0 0 280 112"
              role="img"
              aria-label="春夏秋冬の対応アイテム数グラフ"
            >
              <line
                x1="12"
                y1="86"
                x2="268"
                y2="86"
                stroke="var(--border-hairline)"
                strokeWidth="1"
              />
              {seasonCoverage.map((season, idx) => {
                const slotWidth = 64;
                const barWidth = 34;
                const x = 12 + idx * slotWidth + (slotWidth - barWidth) / 2;
                const maxBarHeight = 58;
                const barHeight =
                  season.count > 0
                    ? Math.max(6, Math.round((season.count / maxSeasonCount) * maxBarHeight))
                    : 2;
                const y = 86 - barHeight;
                const fill = SEASON_BAR_COLORS[season.value] ?? '#0b57d0';

                return (
                  <g key={season.value}>
                    <rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={barHeight}
                      rx="6"
                      fill={season.count > 0 ? fill : 'var(--border-hairline)'}
                    />
                    <text
                      x={x + barWidth / 2}
                      y={y - 6}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="700"
                      fill="var(--text-primary)"
                    >
                      {season.count}点
                    </text>
                    <text
                      x={x + barWidth / 2}
                      y="102"
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="600"
                      fill="var(--text-secondary)"
                    >
                      {season.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="analytics-bars-list" role="list">
            {seasonCoverage.map((row) => (
              <button
                key={row.value}
                type="button"
                role="listitem"
                className="analytics-bar-row"
                onClick={() =>
                  onDrillDownToCloset({ season: row.value }, `${row.label}の服`)
                }
                aria-label={`${row.label}: ${row.count}点（${row.percentage}%）。タップしてクローゼットで絞り込む`}
              >
                <span className="analytics-row-label">
                  <span
                    className="swatch-dot"
                    style={{
                      backgroundColor: SEASON_BAR_COLORS[row.value] ?? '#0b57d0',
                      borderColor: 'transparent',
                    }}
                  />
                  <span>{row.label}</span>
                </span>
                <span className="analytics-row-track" aria-hidden="true">
                  <span
                    className="analytics-row-fill"
                    style={{
                      width: `${row.count > 0 ? Math.max(6, row.percentage) : 0}%`,
                      backgroundColor: SEASON_BAR_COLORS[row.value] ?? '#0b57d0',
                    }}
                  />
                </span>
                <span className="analytics-row-metrics">
                  <strong>{row.count}</strong>
                  <span className="analytics-row-pct">
                    点 ({row.percentage}%)
                  </span>
                  <span className="analytics-row-arrow" aria-hidden="true">
                    →
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* 4. 収納形態の分布チャート */}
        <section
          className="surface-card analytics-chart-card"
          aria-labelledby="analytics-storage-heading"
        >
          <div className="analytics-card-header">
            <div>
              <h3 id="analytics-storage-heading" className="analytics-card-title">
                収納形態の分布
              </h3>
              <p className="analytics-card-desc">
                ハンガー・衣装ケース・衣替えクリアケースの保管比率（タップで絞り込み）
              </p>
            </div>
          </div>

          <div className="analytics-stacked-svg-wrap">
            <svg
              className="analytics-stacked-svg"
              viewBox="0 0 100 10"
              preserveAspectRatio="none"
              role="img"
              aria-label="収納形態別の保管比率バー"
            >
              <clipPath id="analytics-storage-bar-clip">
                <rect x="0" y="0" width="100" height="10" rx="5" ry="5" />
              </clipPath>
              <g clipPath="url(#analytics-storage-bar-clip)">
                {storageSegments.map((seg) => (
                  <rect
                    key={seg.storageType}
                    x={seg.x}
                    y="0"
                    width={Math.max(seg.width, 0.5)}
                    height="10"
                    fill={seg.fill}
                  >
                    <title>
                      {`${seg.label}: ${seg.count}点 (${seg.percentage}%)`}
                    </title>
                  </rect>
                ))}
              </g>
            </svg>
          </div>

          <div className="analytics-bars-list" role="list">
            {storageDistribution.map((row) => (
              <button
                key={row.storageType}
                type="button"
                role="listitem"
                className="analytics-bar-row"
                onClick={() =>
                  onDrillDownToCloset({ storageType: row.storageType }, row.label)
                }
                aria-label={`${row.label}: ${row.count}点（${row.percentage}%）。タップしてクローゼットで絞り込む`}
              >
                <span className="analytics-row-label">
                  <span
                    className="swatch-dot"
                    style={{
                      backgroundColor: STORAGE_BAR_COLORS[row.storageType],
                      borderColor: 'transparent',
                    }}
                  />
                  <span>{row.label}</span>
                </span>
                <span className="analytics-row-track" aria-hidden="true">
                  <span
                    className="analytics-row-fill"
                    style={{
                      width: `${row.count > 0 ? Math.max(6, row.percentage) : 0}%`,
                      backgroundColor: STORAGE_BAR_COLORS[row.storageType],
                    }}
                  />
                </span>
                <span className="analytics-row-metrics">
                  <strong>{row.count}</strong>
                  <span className="analytics-row-pct">
                    点 ({row.percentage}%)
                  </span>
                  <span className="analytics-row-arrow" aria-hidden="true">
                    →
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
