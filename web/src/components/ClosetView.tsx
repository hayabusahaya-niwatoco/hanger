import { useEffect, useMemo, useState } from 'react';
import {
  CATEGORY_OPTIONS,
  COLOR_OPTIONS,
  getCategoryLabel,
  getColorMeta,
  getSeasonLabel,
  getStorageTypeLabel,
  getSubCategoryLabel,
  SEASON_OPTIONS,
  STORAGE_TYPE_META,
  STORAGE_TYPE_ORDER,
} from '../constants/wardrobe.ts';
import { useElapsedSeconds } from '../hooks/useElapsedSeconds.ts';
import type {
  BatchMoveItemsPayload,
  Item,
  Location,
  StorageType,
} from '../types/models.ts';
import {
  areAllVisibleSelected,
  buildBatchMovePayload,
  toggleItemSelection,
  toggleSelectAllVisible,
} from '../utils/batchMove.ts';
import {
  DEFAULT_CLOSET_FILTER,
  filterClosetItems,
  hasActiveClosetFilter,
  parseCsvTokens,
  sortItemsByUpdatedDesc,
  type ClosetFilterState,
} from '../utils/closetFilter.ts';
import { getSuggestedBoxNames } from '../utils/storageMap.ts';
import { GarmentThumbnail } from './GarmentThumbnail.tsx';

export interface ClosetViewProps {
  items: readonly Item[];
  locations: readonly Location[];
  needsConnectionSetup: boolean;
  filter?: ClosetFilterState;
  onChangeFilter?: (
    updater:
      | ClosetFilterState
      | ((prev: ClosetFilterState) => ClosetFilterState)
  ) => void;
  isOfflineReadOnly?: boolean;
  onOpenCreateItem: () => void;
  onOpenEditItem: (item: Item) => void;
  onBatchMove: (payload: BatchMoveItemsPayload) => Promise<void>;
  onEnableDemoMode: () => void;
  onOpenSettingsTab: () => void;
}

export function ClosetView({
  items,
  locations,
  needsConnectionSetup,
  filter: controlledFilter,
  onChangeFilter,
  isOfflineReadOnly = false,
  onOpenCreateItem,
  onOpenEditItem,
  onBatchMove,
  onEnableDemoMode,
  onOpenSettingsTab,
}: ClosetViewProps) {
  const [internalFilter, setInternalFilter] = useState<ClosetFilterState>(
    DEFAULT_CLOSET_FILTER
  );
  const filter = controlledFilter ?? internalFilter;
  const setFilter = onChangeFilter ?? setInternalFilter;

  const [batchMode, setBatchMode] = useState<boolean>(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [destStorageType, setDestStorageType] = useState<StorageType>('seasonal_box');
  const [destStorageBox, setDestStorageBox] = useState<string>('');
  const [isBatchMoving, setIsBatchMoving] = useState<boolean>(false);
  const [batchError, setBatchError] = useState<string>('');

  const batchElapsedSeconds = useElapsedSeconds(isBatchMoving);

  useEffect(() => {
    if (isOfflineReadOnly && batchMode) {
      setBatchMode(false);
      setSelectedIds(new Set());
      setBatchError('');
    }
  }, [isOfflineReadOnly, batchMode]);

  const sortedItems = useMemo(() => sortItemsByUpdatedDesc(items), [items]);
  const visibleItems = useMemo(
    () => filterClosetItems(sortedItems, filter),
    [sortedItems, filter]
  );

  const activeTotalCount = useMemo(
    () => items.filter((i) => i.status === 'active').length,
    [items]
  );
  const archivedTotalCount = useMemo(
    () => items.filter((i) => i.status === 'archived').length,
    [items]
  );

  const isFiltered = hasActiveClosetFilter(filter);
  const allVisibleSelected = useMemo(
    () => areAllVisibleSelected(selectedIds, visibleItems),
    [selectedIds, visibleItems]
  );

  const suggestedDestBoxes = useMemo(
    () => getSuggestedBoxNames(destStorageType, locations, items),
    [destStorageType, locations, items]
  );

  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const validIds = new Set(items.map((i) => i.id));
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [items]);

  const handleToggleBatchMode = () => {
    setBatchMode((prev) => {
      const next = !prev;
      if (!next) {
        setSelectedIds(new Set());
        setBatchError('');
      }
      return next;
    });
  };

  const handleExecuteBatchMove = async () => {
    setBatchError('');
    let payload: BatchMoveItemsPayload;
    try {
      payload = buildBatchMovePayload(
        selectedIds,
        destStorageType,
        destStorageBox
      );
    } catch (err) {
      setBatchError(
        err instanceof Error ? err.message : '移動設定を確認してください。'
      );
      return;
    }

    setIsBatchMoving(true);
    try {
      await onBatchMove(payload);
      setSelectedIds(new Set());
      setBatchMode(false);
    } catch (err) {
      setBatchError(
        err instanceof Error ? err.message : '一括移動に失敗しました。'
      );
    } finally {
      setIsBatchMoving(false);
    }
  };

  if (needsConnectionSetup) {
    return (
      <section className="onboarding-empty-card" aria-labelledby="setup-guide-heading">
        <div className="onboarding-icon" aria-hidden="true">
          <svg width="32" height="32" viewBox="0 0 128 128" fill="none">
            <path
              d="M64 30c-7.2 0-13 5.8-13 13 0 2.8 2.2 5 5 5s5-2.2 5-5c0-1.7 1.3-3 3-3s3 1.3 3 3c0 2.1-1.3 3.9-3.3 4.6L59 49.3c-3.1 1.1-5 4-5 7.3v3.1L22.6 79.1C18.8 81.4 17 85.6 17 90c0 6.6 5.4 12 12 12h70c6.6 0 12-5.4 12-12 0-4.4-1.8-8.6-5.6-10.9L74 59.7v-3.1c0-.9-.2-1.8-.5-2.6 5.1-2.7 8.5-8 8.5-14 0-7.2-5.8-10-18-10z"
              fill="currentColor"
            />
          </svg>
        </div>
        <h2 id="setup-guide-heading" className="onboarding-title">
          GAS 接続設定またはデモモードを選択してください
        </h2>
        <p className="onboarding-desc">
          まだ Google Apps Script の Web App URL が設定されていません。すぐに画面を試す場合は「デモデータモード」を ON にしてください。
        </p>
        <div className="onboarding-actions">
          <button
            id="closet-enable-demo-btn"
            type="button"
            className="btn btn-primary"
            onClick={onEnableDemoMode}
          >
            デモデータモードで試す
          </button>
          <button
            id="closet-open-settings-btn"
            type="button"
            className="btn btn-secondary"
            onClick={onOpenSettingsTab}
          >
            GAS 接続設定を開く
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className={`closet-view ${batchMode ? 'has-sticky-batch-bar' : ''}`}>
      {/* 検索 & アクションパネル */}
      <section className="filter-panel" aria-label="クローゼット検索・絞り込み">
        <div className="closet-top-row">
          <div className="search-input-wrap">
            <svg
              className="search-icon"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <line x1="16.65" y1="16.65" x2="21" y2="21" />
            </svg>
            <input
              id="closet-keyword-search"
              type="search"
              className="search-input"
              placeholder="手持ち服を検索（シャツ、ネイビー、UNIQLO、リネン、着丈…）"
              value={filter.keyword}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, keyword: e.target.value }))
              }
              aria-label="キーワード検索"
            />
            {filter.keyword && (
              <button
                id="clear-keyword-btn"
                type="button"
                className="search-clear-btn"
                aria-label="検索キーワードを消去"
                onClick={() => setFilter((prev) => ({ ...prev, keyword: '' }))}
              >
                ✕
              </button>
            )}
          </div>

          <div className="closet-toolbar-actions">
            <button
              id="toggle-batch-move-btn"
              type="button"
              className={`btn ${batchMode ? 'btn-accent-active' : 'btn-secondary'}`}
              onClick={handleToggleBatchMode}
              aria-pressed={batchMode}
              disabled={isOfflineReadOnly}
              title={
                isOfflineReadOnly
                  ? 'オフライン中は閲覧専用のため一括移動できません'
                  : undefined
              }
            >
              <span>{batchMode ? '衣替え選択を終了' : '衣替え・一括移動'}</span>
            </button>
            <button
              id="header-add-item-btn"
              type="button"
              className="btn btn-primary hide-on-mobile"
              onClick={onOpenCreateItem}
              disabled={isOfflineReadOnly}
              title={
                isOfflineReadOnly
                  ? 'オフライン中は新規追加できません'
                  : undefined
              }
            >
              <span>＋ アイテム追加</span>
            </button>
          </div>
        </div>

        {/* 2タップ高速フィルタチップ群 */}
        <div className="filter-rails-stack">
          {/* カテゴリ */}
          <div className="chip-scroll-rail" role="group" aria-label="カテゴリで絞り込み">
            <span className="rail-label">カテゴリ</span>
            <button
              type="button"
              className={`chip ${filter.category === '' ? 'is-selected' : ''}`}
              onClick={() => setFilter((prev) => ({ ...prev, category: '' }))}
              aria-pressed={filter.category === ''}
            >
              すべて
            </button>
            {CATEGORY_OPTIONS.map((cat) => {
              const selected = filter.category === cat.value;
              return (
                <button
                  key={cat.value}
                  type="button"
                  className={`chip ${selected ? 'is-selected' : ''}`}
                  onClick={() =>
                    setFilter((prev) => ({
                      ...prev,
                      category: selected ? '' : cat.value,
                    }))
                  }
                  aria-pressed={selected}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {/* 色 */}
          <div className="chip-scroll-rail" role="group" aria-label="色で絞り込み">
            <span className="rail-label">色</span>
            <button
              type="button"
              className={`chip ${filter.color === '' ? 'is-selected' : ''}`}
              onClick={() => setFilter((prev) => ({ ...prev, color: '' }))}
              aria-pressed={filter.color === ''}
            >
              すべて
            </button>
            {COLOR_OPTIONS.map((col) => {
              const selected = filter.color === col.value;
              return (
                <button
                  key={col.value}
                  type="button"
                  className={`chip chip-color ${selected ? 'is-selected' : ''}`}
                  onClick={() =>
                    setFilter((prev) => ({
                      ...prev,
                      color: selected ? '' : col.value,
                    }))
                  }
                  aria-pressed={selected}
                >
                  <span
                    className="swatch-dot"
                    style={{
                      backgroundColor: col.hex,
                      borderColor: col.borderHex ?? 'rgba(0,0,0,0.14)',
                    }}
                  />
                  <span>{col.label}</span>
                </button>
              );
            })}
          </div>

          {/* 季節 & 収納形態 */}
          <div className="chip-scroll-rail" role="group" aria-label="季節と収納場所で絞り込み">
            <span className="rail-label">季節</span>
            {SEASON_OPTIONS.map((season) => {
              const selected = filter.season === season.value;
              return (
                <button
                  key={season.value}
                  type="button"
                  className={`chip ${selected ? 'is-selected' : ''}`}
                  onClick={() =>
                    setFilter((prev) => ({
                      ...prev,
                      season: selected ? '' : season.value,
                    }))
                  }
                  aria-pressed={selected}
                >
                  {season.label}
                </button>
              );
            })}

            <span className="rail-divider" aria-hidden="true" />
            <span className="rail-label">収納</span>
            {STORAGE_TYPE_ORDER.map((st) => {
              const meta = STORAGE_TYPE_META[st];
              const selected = filter.storageType === st;
              return (
                <button
                  key={st}
                  type="button"
                  className={`chip ${selected ? 'is-selected' : ''}`}
                  onClick={() =>
                    setFilter((prev) => ({
                      ...prev,
                      storageType: selected ? '' : st,
                    }))
                  }
                  aria-pressed={selected}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 結果件数 & アーカイブ表示 & ワンタップリセット */}
        <div className="filter-summary-bar">
          <div className="result-count-group" aria-live="polite">
            <strong className="result-count-num">{visibleItems.length}</strong>
            <span className="result-count-text">
              件を表示中
              {filter.showArchived
                ? `（全 ${items.length} 件・アーカイブ含む）`
                : `（使用中 ${activeTotalCount} 件）`}
            </span>
          </div>

          <div className="filter-summary-actions">
            <button
              id="toggle-show-archived-btn"
              type="button"
              className={`chip chip-sm ${filter.showArchived ? 'is-selected' : ''}`}
              onClick={() =>
                setFilter((prev) => ({
                  ...prev,
                  showArchived: !prev.showArchived,
                }))
              }
              aria-pressed={filter.showArchived}
            >
              <span>アーカイブ済みを表示</span>
              {archivedTotalCount > 0 && (
                <span className="chip-count-badge">{archivedTotalCount}</span>
              )}
            </button>

            {isFiltered && (
              <button
                id="reset-filters-btn"
                type="button"
                className="btn-reset-pill"
                onClick={() => setFilter(DEFAULT_CLOSET_FILTER)}
              >
                リセット
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 衣替え一括移動モード上部コントロールバー */}
      {batchMode && (
        <section className="batch-mode-banner" aria-label="衣替え一括選択コントロール">
          <div className="batch-mode-info">
            <span className="batch-badge">衣替え・一括移動モード</span>
            <span className="batch-desc">
              カードをタップして移動対象を選択してください（現在{' '}
              <strong>{selectedIds.size}</strong> 件選択中）
            </span>
          </div>
          <div className="batch-mode-controls">
            <button
              id="select-all-visible-btn"
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                setSelectedIds((prev) =>
                  toggleSelectAllVisible(prev, visibleItems)
                )
              }
              disabled={visibleItems.length === 0 || isBatchMoving}
            >
              {allVisibleSelected ? '表示中を全解除' : '表示中を全選択'}
            </button>
            {selectedIds.size > 0 && (
              <button
                id="clear-all-selection-btn"
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSelectedIds(new Set())}
                disabled={isBatchMoving}
              >
                選択クリア
              </button>
            )}
          </div>
        </section>
      )}

      {/* クローゼット フォトグリッド */}
      {visibleItems.length === 0 ? (
        <section className="empty-state-card">
          <p className="empty-state-title">条件に一致するアイテムがありません</p>
          <p className="empty-state-desc">
            {isFiltered
              ? '検索キーワードやフィルタチップをリセットして再確認してください。'
              : '右下の「＋」ボタンから最初のアイテムを登録しましょう。'}
          </p>
          <div className="empty-state-actions">
            {isFiltered ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setFilter(DEFAULT_CLOSET_FILTER)}
              >
                フィルタをリセット
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={onOpenCreateItem}
                disabled={isOfflineReadOnly}
              >
                ＋ 新しいアイテムを追加
              </button>
            )}
          </div>
        </section>
      ) : (
        <div className="closet-grid" role="list">
          {visibleItems.map((item) => {
            const isSelected = selectedIds.has(item.id);
            const colorTokens = parseCsvTokens(item.colors);
            const seasonTokens = parseCsvTokens(item.seasons);
            const catLabel = getCategoryLabel(item.category);
            const subLabel = getSubCategoryLabel(item.sub_category);
            const storageLabel = getStorageTypeLabel(item.storage_type);

            return (
              <article
                key={item.id}
                role="listitem"
                className={`item-card ${batchMode ? 'is-selectable' : ''} ${
                  isSelected ? 'is-selected' : ''
                } ${item.status === 'archived' ? 'is-archived' : ''}`}
              >
                <button
                  type="button"
                  className="item-card-hitarea"
                  onClick={() => {
                    if (batchMode) {
                      setSelectedIds((prev) => toggleItemSelection(prev, item.id));
                    } else {
                      onOpenEditItem(item);
                    }
                  }}
                  aria-pressed={batchMode ? isSelected : undefined}
                  aria-label={
                    batchMode
                      ? `${item.name}を${isSelected ? '選択解除' : '選択'}`
                      : `${item.name}の詳細・編集を開く`
                  }
                >
                  <div className="item-card-media">
                    <GarmentThumbnail
                      name={item.name}
                      category={item.category}
                      subCategory={item.sub_category}
                      colors={item.colors}
                      thumbFileId={item.thumb_file_id}
                      imageFileId={item.image_file_id}
                      size="card"
                    />

                    {batchMode && (
                      <span
                        className={`card-checkbox ${isSelected ? 'is-checked' : ''}`}
                        aria-hidden="true"
                      >
                        {isSelected ? '✓' : ''}
                      </span>
                    )}

                    {item.status === 'archived' && (
                      <span className="archived-overlay-pill">アーカイブ済</span>
                    )}
                  </div>

                  <div className="item-card-body">
                    <div className="item-card-meta-top">
                      <span className="item-category-text">
                        {subLabel ? `${catLabel} · ${subLabel}` : catLabel}
                      </span>
                      {(item.brand || item.size_label) && (
                        <span className="item-brand-size">
                          {[item.brand, item.size_label].filter(Boolean).join(' / ')}
                        </span>
                      )}
                    </div>

                    <h3 className="item-card-title">{item.name}</h3>

                    <div className="item-card-chips">
                      {colorTokens.slice(0, 3).map((token) => {
                        const meta = getColorMeta(token);
                        return (
                          <span key={token} className="mini-color-chip">
                            <span
                              className="swatch-dot swatch-dot--xs"
                              style={{
                                backgroundColor: meta.hex,
                                borderColor: meta.borderHex ?? 'rgba(0,0,0,0.14)',
                              }}
                            />
                            <span>{meta.label}</span>
                          </span>
                        );
                      })}
                      {colorTokens.length > 3 && (
                        <span className="mini-more-chip">
                          +{colorTokens.length - 3}
                        </span>
                      )}
                      {seasonTokens.length > 0 && (
                        <span className="mini-season-text">
                          {seasonTokens.map(getSeasonLabel).join('・')}
                        </span>
                      )}
                    </div>

                    <div className={`storage-pill storage-pill--${item.storage_type}`}>
                      <span className="storage-pill-type">{storageLabel}</span>
                      {item.storage_box && (
                        <>
                          <span className="storage-pill-sep" aria-hidden="true">
                            ·
                          </span>
                          <span className="storage-pill-box">{item.storage_box}</span>
                        </>
                      )}
                    </div>
                  </div>
                </button>
              </article>
            );
          })}
        </div>
      )}

      {/* モバイル・タブレット向け FAB（衣替え一括移動モード中は非表示） */}
      {!batchMode && (
        <button
          id="fab-add-item-btn"
          type="button"
          className="fab-add-btn"
          onClick={onOpenCreateItem}
          disabled={isOfflineReadOnly}
          aria-label="新しいアイテムを追加"
        >
          <span className="fab-plus" aria-hidden="true">
            ＋
          </span>
          <span className="fab-label">追加</span>
        </button>
      )}

      {/* 衣替え一括移動スティッキーボトムアクションバー */}
      {batchMode && (
        <div
          className="sticky-batch-bar"
          role="region"
          aria-label="衣替え一括移動の移動先指定"
        >
          {batchError && (
            <div className="batch-bar-error" role="alert">
              {batchError}
            </div>
          )}

          <div className="batch-bar-inner">
            <div className="batch-count-summary">
              <span className="batch-count-pill">{selectedIds.size} 件選択中</span>
              <span className="batch-arrow-label">移動先 →</span>
            </div>

            <div className="batch-destination-controls">
              <select
                id="batch-dest-storage-type"
                aria-label="移動先の保管形態"
                className="select-input select-input-compact"
                value={destStorageType}
                onChange={(e) => {
                  setDestStorageType(e.target.value as StorageType);
                }}
                disabled={isBatchMoving}
              >
                {STORAGE_TYPE_ORDER.map((st) => (
                  <option key={st} value={st}>
                    {STORAGE_TYPE_META[st].label}
                  </option>
                ))}
              </select>

              <div className="batch-box-input-wrap">
                <input
                  id="batch-dest-storage-box"
                  type="text"
                  list="batch-dest-box-datalist"
                  aria-label="移動先の収納ボックス・ラック名"
                  className="text-input text-input-compact"
                  placeholder="移動先ボックス名（例: 冬物ケースA）"
                  value={destStorageBox}
                  onChange={(e) => setDestStorageBox(e.target.value)}
                  disabled={isBatchMoving}
                />
                <datalist id="batch-dest-box-datalist">
                  {suggestedDestBoxes.map((box) => (
                    <option key={box} value={box} />
                  ))}
                </datalist>
              </div>

              <button
                id="execute-batch-move-btn"
                type="button"
                className="btn btn-primary"
                disabled={selectedIds.size === 0 || isBatchMoving}
                onClick={handleExecuteBatchMove}
              >
                {isBatchMoving ? (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    <span>移動中... ({batchElapsedSeconds.toFixed(1)}s)</span>
                  </>
                ) : (
                  <span>一括移動</span>
                )}
              </button>
            </div>
          </div>

          {suggestedDestBoxes.length > 0 && (
            <div className="batch-quick-boxes">
              <span className="batch-quick-label">候補:</span>
              {suggestedDestBoxes.map((boxName) => {
                const active = destStorageBox.trim() === boxName;
                return (
                  <button
                    key={boxName}
                    type="button"
                    className={`chip chip-sm ${active ? 'is-selected' : ''}`}
                    onClick={() => setDestStorageBox(active ? '' : boxName)}
                    disabled={isBatchMoving}
                  >
                    {boxName}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
