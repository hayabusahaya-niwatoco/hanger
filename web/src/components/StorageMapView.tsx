import { useEffect, useMemo, useState } from 'react';
import {
  getCategoryLabel,
  getColorMeta,
  getStorageTypeLabel,
  getSubCategoryLabel,
  STORAGE_TYPE_META,
} from '../constants/wardrobe.ts';
import type { Item, Location, Outfit, StorageType } from '../types/models.ts';
import {
  parseCsvTokens,
  type ClosetFilterState,
} from '../utils/closetFilter.ts';
import {
  buildStorageMapGroups,
  filterItemsInStorageBox,
  UNASSIGNED_BOX_LABEL,
  type SelectedStorageBox,
  type StorageBoxGroup,
} from '../utils/storageMap.ts';
import { AnalyticsView } from './AnalyticsView.tsx';
import { GarmentThumbnail } from './GarmentThumbnail.tsx';

export type StorageSubMode = 'map' | 'analytics';

export interface StorageMapViewProps {
  items: readonly Item[];
  outfits?: readonly Outfit[];
  locations: readonly Location[];
  needsConnectionSetup: boolean;
  initialSubMode?: StorageSubMode;
  isOfflineReadOnly?: boolean;
  onOpenCreateLocation: (defaults?: {
    storageType?: StorageType;
    boxName?: string;
  }) => void;
  onOpenEditLocation: (location: Location) => void;
  onOpenCreateItemInBox: (storageType: StorageType, storageBox: string) => void;
  onOpenCreateItem?: () => void;
  onOpenEditItem: (item: Item) => void;
  onDrillDownToCloset?: (
    filterPatch: Partial<ClosetFilterState>,
    label?: string
  ) => void;
  onEnableDemoMode: () => void;
  onOpenSettingsTab: () => void;
}

export function StorageMapView({
  items,
  outfits = [],
  locations,
  needsConnectionSetup,
  initialSubMode = 'map',
  isOfflineReadOnly = false,
  onOpenCreateLocation,
  onOpenEditLocation,
  onOpenCreateItemInBox,
  onOpenCreateItem,
  onOpenEditItem,
  onDrillDownToCloset,
  onEnableDemoMode,
  onOpenSettingsTab,
}: StorageMapViewProps) {
  const [subMode, setSubMode] = useState<StorageSubMode>(initialSubMode);
  const [selectedBox, setSelectedBox] = useState<SelectedStorageBox | null>(null);

  const sections = useMemo(
    () => buildStorageMapGroups(items, locations),
    [items, locations]
  );

  const selectedBoxGroup: StorageBoxGroup | null = useMemo(() => {
    if (!selectedBox) return null;
    const section = sections.find((s) => s.storageType === selectedBox.storageType);
    if (!section) return null;
    return (
      section.boxes.find(
        (b) => b.boxName.trim() === selectedBox.boxName.trim()
      ) ?? null
    );
  }, [sections, selectedBox]);

  const drilldownItems = useMemo(
    () => (selectedBox ? filterItemsInStorageBox(items, selectedBox) : []),
    [items, selectedBox]
  );

  useEffect(() => {
    if (selectedBox && !selectedBoxGroup) {
      setSelectedBox(null);
    }
  }, [selectedBox, selectedBoxGroup]);

  if (needsConnectionSetup) {
    return (
      <section className="onboarding-empty-card">
        <h2 className="onboarding-title">
          GAS 接続設定またはデモモードを選択してください
        </h2>
        <p className="onboarding-desc">
          収納マップ・ワードローブ分析を表示するには、デモデータモードを有効にするか、設定タブから GAS Web API を接続してください。
        </p>
        <div className="onboarding-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={onEnableDemoMode}
          >
            デモデータモードで試す
          </button>
          <button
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

  // ボックス詳細（収納マップのドリルダウン一覧表示）
  if (subMode === 'map' && selectedBox) {
    const storageLabel = getStorageTypeLabel(selectedBox.storageType);
    const displayBoxName =
      selectedBox.boxName.trim() || UNASSIGNED_BOX_LABEL;
    const matchedLocation = selectedBoxGroup?.location ?? null;
    const isUnassigned = selectedBox.boxName.trim() === '';

    return (
      <div className="storage-drilldown-view">
        <div className="drilldown-nav-row">
          <button
            id="back-to-storage-map-btn"
            type="button"
            className="btn btn-ghost"
            onClick={() => setSelectedBox(null)}
          >
            ← 収納マップに戻る
          </button>
        </div>

        <section className="surface-card drilldown-header-card">
          <div className="drilldown-header-main">
            <div>
              <div className="drilldown-badges">
                <span
                  className={`storage-pill storage-pill--${selectedBox.storageType}`}
                >
                  {storageLabel}
                </span>
                {isUnassigned && (
                  <span className="badge badge-neutral">ボックス未指定</span>
                )}
                {!isUnassigned && !matchedLocation && (
                  <span className="badge badge-warn">マスタ未登録</span>
                )}
              </div>
              <h2 className="drilldown-box-title">{displayBoxName}</h2>
              {selectedBoxGroup?.memo && (
                <p className="drilldown-box-memo">{selectedBoxGroup.memo}</p>
              )}
            </div>

            <div className="drilldown-header-actions">
              {matchedLocation ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onOpenEditLocation(matchedLocation)}
                  disabled={isOfflineReadOnly}
                >
                  場所・メモを編集
                </button>
              ) : (
                !isUnassigned && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      onOpenCreateLocation({
                        storageType: selectedBox.storageType,
                        boxName: selectedBox.boxName,
                      })
                    }
                    disabled={isOfflineReadOnly}
                  >
                    収納場所マスタに登録
                  </button>
                )
              )}
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() =>
                  onOpenCreateItemInBox(
                    selectedBox.storageType,
                    selectedBox.boxName
                  )
                }
                disabled={isOfflineReadOnly}
              >
                ＋ この場所に服を追加
              </button>
            </div>
          </div>

          <p className="drilldown-count-line">
            収納アイテム: <strong>{drilldownItems.length}</strong> 点
          </p>
        </section>

        {drilldownItems.length === 0 ? (
          <section className="empty-state-card">
            <p className="empty-state-title">この収納場所は現在空です</p>
            <p className="empty-state-desc">
              新しいアイテムを直接追加するか、クローゼット画面の「衣替え・一括移動」からアイテムを移動できます。
            </p>
            <div className="empty-state-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() =>
                  onOpenCreateItemInBox(
                    selectedBox.storageType,
                    selectedBox.boxName
                  )
                }
                disabled={isOfflineReadOnly}
              >
                ＋ この場所にアイテムを追加
              </button>
            </div>
          </section>
        ) : (
          <div className="closet-grid" role="list">
            {drilldownItems.map((item) => {
              const colorTokens = parseCsvTokens(item.colors);
              const catLabel = getCategoryLabel(item.category);
              const subLabel = getSubCategoryLabel(item.sub_category);
              return (
                <article key={item.id} role="listitem" className="item-card">
                  <button
                    type="button"
                    className="item-card-hitarea"
                    onClick={() => onOpenEditItem(item)}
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
                    </div>
                    <div className="item-card-body">
                      <div className="item-card-meta-top">
                        <span className="item-category-text">
                          {subLabel ? `${catLabel} · ${subLabel}` : catLabel}
                        </span>
                        {(item.brand || item.size_label) && (
                          <span className="item-brand-size">
                            {[item.brand, item.size_label]
                              .filter(Boolean)
                              .join(' / ')}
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
                                  borderColor:
                                    meta.borderHex ?? 'rgba(0,0,0,0.14)',
                                }}
                              />
                              <span>{meta.label}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // 収納マップ & ワードローブ分析（セグメントサブタブ切替）
  return (
    <div className="storage-map-view">
      {/* ヘッダー & サブタブ切替（ボトムナビ5タブを維持しつつ1タップで分析へ） */}
      <section className="surface-card storage-mode-header-card">
        <div className="storage-header-top">
          <div>
            <h2 className="section-page-title">
              {subMode === 'map' ? '収納マップ' : 'ワードローブ分析'}
            </h2>
            <p className="section-page-subtitle">
              {subMode === 'map'
                ? 'ハンガー・衣装ケース・衣替えクリアケースごとの保管数と中身を俯瞰できます'
                : '手持ちアイテムのカラー傾向・カテゴリ内訳・季節カバー率・収納分布を可視化します'}
            </p>
          </div>

          <div
            className="storage-submode-tabs"
            role="tablist"
            aria-label="収納・分析ビュー切替"
          >
            <button
              id="submode-storage-map-btn"
              type="button"
              role="tab"
              aria-selected={subMode === 'map'}
              className={`submode-tab-btn ${subMode === 'map' ? 'is-active' : ''}`}
              onClick={() => setSubMode('map')}
            >
              <span>収納マップ</span>
            </button>
            <button
              id="submode-wardrobe-analytics-btn"
              type="button"
              role="tab"
              aria-selected={subMode === 'analytics'}
              className={`submode-tab-btn ${
                subMode === 'analytics' ? 'is-active' : ''
              }`}
              onClick={() => {
                setSelectedBox(null);
                setSubMode('analytics');
              }}
            >
              <span>ワードローブ分析</span>
            </button>
          </div>
        </div>

        {subMode === 'map' && (
          <div className="storage-header-subaction">
            <button
              id="add-location-top-btn"
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onOpenCreateLocation()}
              disabled={isOfflineReadOnly}
            >
              ＋ 収納場所を追加
            </button>
          </div>
        )}
      </section>

      {subMode === 'analytics' ? (
        <AnalyticsView
          items={items}
          outfits={outfits}
          onDrillDownToCloset={(filterPatch, label) =>
            onDrillDownToCloset?.(filterPatch, label)
          }
          onOpenCreateItem={onOpenCreateItem}
          isOfflineReadOnly={isOfflineReadOnly}
        />
      ) : (
        <>
          {/* サマリピル群 */}
          <div className="storage-kpi-row">
            {sections.map((sec) => (
              <div key={sec.storageType} className="storage-kpi-card">
                <span className="storage-kpi-label">{sec.label}</span>
                <div className="storage-kpi-Stats">
                  <strong className="storage-kpi-count">
                    {sec.totalItemCount}
                  </strong>
                  <span className="storage-kpi-unit">
                    点（{sec.boxes.length} ボックス）
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* 保管形態別セクション */}
          <div className="storage-sections-stack">
            {sections.map((section) => {
              const meta = STORAGE_TYPE_META[section.storageType];
              return (
                <section
                  key={section.storageType}
                  className="storage-section-block"
                  aria-labelledby={`storage-sec-${section.storageType}`}
                >
                  <div className="storage-section-header">
                    <div>
                      <div className="storage-section-title-row">
                        <h3
                          id={`storage-sec-${section.storageType}`}
                          className="storage-section-title"
                        >
                          {section.label}
                        </h3>
                        <span className="badge badge-neutral">
                          計 {section.totalItemCount} 点
                        </span>
                      </div>
                      <p className="storage-section-desc">{meta.description}</p>
                    </div>

                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        onOpenCreateLocation({
                          storageType: section.storageType,
                        })
                      }
                      disabled={isOfflineReadOnly}
                    >
                      ＋ 場所を追加
                    </button>
                  </div>

                  {section.boxes.length === 0 ? (
                    <div className="storage-empty-section">
                      <span>登録された収納場所・アイテムはまだありません。</span>
                      <button
                        type="button"
                        className="btn-inline-link"
                        onClick={() =>
                          onOpenCreateLocation({
                            storageType: section.storageType,
                          })
                        }
                        disabled={isOfflineReadOnly}
                      >
                        最初の収納場所を作成する
                      </button>
                    </div>
              ) : (
                <div className="storage-box-grid">
                  {section.boxes.map((box) => (
                    <article
                      key={box.key}
                      className={`storage-box-card ${
                        box.isUnassigned ? 'is-unassigned' : ''
                      }`}
                    >
                      <div className="storage-box-card-top">
                        <button
                          type="button"
                          className="storage-box-main-trigger"
                          onClick={() =>
                            setSelectedBox({
                              storageType: box.storageType,
                              boxName: box.boxName,
                            })
                          }
                          aria-label={`${section.label}「${box.displayName}」（${box.itemCount}点）のアイテム一覧を開く`}
                        >
                          <div className="storage-box-heading-row">
                            <h4 className="storage-box-name">{box.displayName}</h4>
                            <span className="storage-box-count-pill">
                              {box.itemCount} 点
                            </span>
                          </div>

                          {box.memo ? (
                            <p className="storage-box-memo">{box.memo}</p>
                          ) : (
                            <p className="storage-box-memo is-empty">
                              {box.isDefinedLocation
                                ? 'メモ未設定'
                                : 'アイテム側で指定された収納場所（メモ未登録）'}
                            </p>
                          )}

                          {/* 最大4件のミニサムネイルプレビュー */}
                          <div className="box-mini-preview-strip" aria-hidden="true">
                            {[0, 1, 2, 3].map((slotIdx) => {
                              const previewItem = box.previewItems[slotIdx];
                              const showOverflowOnLast =
                                slotIdx === 3 && box.overflowCount > 0;
                              if (!previewItem) {
                                return (
                                  <div
                                    key={slotIdx}
                                    className="mini-preview-slot is-empty-slot"
                                  />
                                );
                              }
                              return (
                                <div key={previewItem.id} className="mini-preview-slot">
                                  <GarmentThumbnail
                                    name={previewItem.name}
                                    category={previewItem.category}
                                    subCategory={previewItem.sub_category}
                                    colors={previewItem.colors}
                                    thumbFileId={previewItem.thumb_file_id}
                                    imageFileId={previewItem.image_file_id}
                                    size="mini"
                                  />
                                  {showOverflowOnLast && (
                                    <span className="mini-preview-overflow">
                                      +{box.overflowCount}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </button>
                      </div>

                      <div className="storage-box-card-footer">
                        <button
                          type="button"
                          className="btn-inline-link"
                          onClick={() =>
                            setSelectedBox({
                              storageType: box.storageType,
                              boxName: box.boxName,
                            })
                          }
                        >
                          中身を見る →
                        </button>

                        {box.location ? (
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            onClick={() => {
                              if (box.location) {
                                onOpenEditLocation(box.location);
                              }
                            }}
                            disabled={isOfflineReadOnly}
                          >
                            編集・削除
                          </button>
                        ) : (
                          !box.isUnassigned && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              onClick={() =>
                                onOpenCreateLocation({
                                  storageType: box.storageType,
                                  boxName: box.boxName,
                                })
                              }
                              disabled={isOfflineReadOnly}
                            >
                              メモ登録
                            </button>
                          )
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
        </>
      )}
    </div>
  );
}
