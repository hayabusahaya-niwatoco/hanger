import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CATEGORY_OPTIONS,
  COLOR_OPTIONS,
  getColorMeta,
  SEASON_OPTIONS,
  STORAGE_TYPE_META,
  STORAGE_TYPE_ORDER,
} from '../constants/wardrobe.ts';
import { useElapsedSeconds } from '../hooks/useElapsedSeconds.ts';
import type {
  Item,
  ItemStatus,
  Location,
  StorageType,
  UpsertItemPayload,
} from '../types/models.ts';
import { parseCsvTokens } from '../utils/closetFilter.ts';
import {
  buildUpsertItemPayload,
  createItemFormDraft,
  isItemFormDirty,
  resolveModalCloseAttempt,
  type ItemFormDraft,
  type ModalCloseReason,
} from '../utils/modalGuard.ts';
import { getSuggestedBoxNames } from '../utils/storageMap.ts';
import { GarmentThumbnail } from './GarmentThumbnail.tsx';

export interface ItemFormModalProps {
  mode: 'create' | 'edit';
  item?: Item | null;
  defaultStorageType?: StorageType;
  defaultStorageBox?: string;
  locations: readonly Location[];
  allItems: readonly Item[];
  onSave: (payload: UpsertItemPayload) => Promise<void>;
  onArchive?: (itemId: string) => Promise<void>;
  onClose: () => void;
}

function formatIsoToLocal(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Intl.DateTimeFormat('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

export function ItemFormModal({
  mode,
  item = null,
  defaultStorageType,
  defaultStorageBox,
  locations,
  allItems,
  onSave,
  onArchive,
  onClose,
}: ItemFormModalProps) {
  const initialDraft = useMemo(
    () =>
      createItemFormDraft(item, {
        storage_type: defaultStorageType,
        storage_box: defaultStorageBox,
      }),
    [item, defaultStorageType, defaultStorageBox]
  );

  const [draft, setDraft] = useState<ItemFormDraft>(initialDraft);
  const [customColorInput, setCustomColorInput] = useState('');
  const [busyKind, setBusyKind] = useState<'idle' | 'saving' | 'archiving'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [confirmArchiveOpen, setConfirmArchiveOpen] = useState(false);
  const [backdropNotice, setBackdropNotice] = useState(false);

  const isSubmitting = busyKind !== 'idle';
  const elapsedSeconds = useElapsedSeconds(isSubmitting);
  const isDirty = useMemo(
    () => isItemFormDirty(initialDraft, draft),
    [initialDraft, draft]
  );

  const attemptClose = (reason: ModalCloseReason) => {
    const decision = resolveModalCloseAttempt(reason, {
      isDirty,
      isSubmitting,
      disableBackdropClose: true,
    });

    if (decision === 'ignore') {
      if (reason === 'backdrop' && !isSubmitting) {
        setBackdropNotice(true);
      }
      return;
    }

    if (decision === 'confirm_discard') {
      setConfirmDiscardOpen(true);
      return;
    }

    onClose();
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        const decision = resolveModalCloseAttempt('escape', {
          isDirty,
          isSubmitting,
          disableBackdropClose: true,
        });
        if (decision === 'confirm_discard') {
          setConfirmDiscardOpen(true);
        } else if (decision === 'close') {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDirty, isSubmitting, onClose]);

  const activeCategoryOption = useMemo(
    () => CATEGORY_OPTIONS.find((c) => c.value === draft.category) ?? null,
    [draft.category]
  );

  const suggestedBoxes = useMemo(
    () => getSuggestedBoxNames(draft.storage_type, locations, allItems),
    [draft.storage_type, locations, allItems]
  );

  const toggleColor = (colorValue: string) => {
    setDraft((prev) => {
      const lower = colorValue.toLowerCase();
      const exists = prev.colors.some((c) => c.toLowerCase() === lower);
      const nextColors = exists
        ? prev.colors.filter((c) => c.toLowerCase() !== lower)
        : [...prev.colors, colorValue];
      return { ...prev, colors: nextColors };
    });
    setConfirmDiscardOpen(false);
  };

  const handleAddCustomColor = () => {
    const tokens = parseCsvTokens(customColorInput);
    if (tokens.length === 0) return;
    setDraft((prev) => {
      const merged = [...prev.colors];
      for (const t of tokens) {
        if (!merged.some((c) => c.toLowerCase() === t.toLowerCase())) {
          merged.push(t);
        }
      }
      return { ...prev, colors: merged };
    });
    setCustomColorInput('');
    setConfirmDiscardOpen(false);
  };

  const toggleSeason = (seasonValue: string) => {
    setDraft((prev) => {
      const exists = prev.seasons.includes(seasonValue);
      const nextSeasons = exists
        ? prev.seasons.filter((s) => s !== seasonValue)
        : [...prev.seasons, seasonValue];
      return { ...prev, seasons: nextSeasons };
    });
    setConfirmDiscardOpen(false);
  };

  const handleSelectAllSeasons = () => {
    const allValues = SEASON_OPTIONS.map((s) => s.value);
    const hasAll = allValues.every((v) => draft.seasons.includes(v));
    setDraft((prev) => ({
      ...prev,
      seasons: hasAll ? [] : allValues,
    }));
    setConfirmDiscardOpen(false);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage('');
    setConfirmDiscardOpen(false);

    let payload: UpsertItemPayload;
    try {
      payload = buildUpsertItemPayload(draft, item);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '入力内容を確認してください。');
      return;
    }

    setBusyKind('saving');
    try {
      await onSave(payload);
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'アイテムの保存に失敗しました。'
      );
      setBusyKind('idle');
    }
  };

  const handleConfirmArchive = async () => {
    if (!item || !onArchive) return;
    setErrorMessage('');
    setBusyKind('archiving');
    try {
      await onArchive(item.id);
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'アーカイブ処理に失敗しました。'
      );
      setBusyKind('idle');
    }
  };

  const customColors = draft.colors.filter(
    (c) => !COLOR_OPTIONS.some((opt) => opt.value === c.toLowerCase())
  );

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          attemptClose('backdrop');
        }
      }}
    >
      <div
        className="modal-sheet modal-sheet--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="item-modal-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2 id="item-modal-title" className="modal-title">
              {mode === 'create' ? '新しいアイテムを追加' : 'アイテム詳細・編集'}
            </h2>
            <p className="modal-subtitle">
              {mode === 'create'
                ? '手持ち服の名前・色・収納場所を登録します（カメラ撮影・画像登録は Step 2 で対応）'
                : item
                  ? `最終更新: ${formatIsoToLocal(item.updated_at)}`
                  : ''}
            </p>
          </div>
          <button
            id="item-modal-close-btn"
            type="button"
            className="icon-close-btn"
            aria-label="モーダルを閉じる"
            onClick={() => attemptClose('close_button')}
            disabled={isSubmitting}
          >
            ✕
          </button>
        </div>

        {backdropNotice && (
          <div className="guard-hint-banner" role="status">
            <span>
              入力中の誤消去を防ぐため、枠外クリックでは閉じません。「キャンセル」または「保存」を押してください。
            </span>
            <button
              type="button"
              className="btn-inline-link"
              onClick={() => setBackdropNotice(false)}
            >
              閉じる
            </button>
          </div>
        )}

        {confirmDiscardOpen && (
          <div className="guard-confirm-banner" role="alert">
            <div className="guard-confirm-text">
              <strong>未保存の変更があります。</strong>
              <span>編集内容を破棄してモーダルを閉じてもよろしいですか？</span>
            </div>
            <div className="guard-confirm-actions">
              <button
                id="continue-editing-btn"
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setConfirmDiscardOpen(false)}
              >
                編集を続ける
              </button>
              <button
                id="discard-changes-btn"
                type="button"
                className="btn btn-danger btn-sm"
                onClick={onClose}
              >
                変更を破棄
              </button>
            </div>
          </div>
        )}

        <form id="item-edit-form" className="modal-body-scroll" onSubmit={handleSubmit} noValidate>
          {errorMessage && (
            <div className="status-banner is-error" role="alert">
              <p className="status-message">{errorMessage}</p>
            </div>
          )}

          <div className="item-modal-top-grid">
            <div className="item-modal-preview-col">
              <GarmentThumbnail
                name={draft.name || '新規アイテム'}
                category={draft.category}
                subCategory={draft.sub_category}
                colors={draft.colors.join(',')}
                thumbFileId={item?.thumb_file_id}
                imageFileId={item?.image_file_id}
                size="detail"
              />
              <p className="preview-caption">
                {item?.thumb_file_id || item?.image_file_id
                  ? 'Google Drive サムネイル表示中'
                  : '画像未設定（カテゴリ・色に応じたシルエット表示 / Step 2 で写真追加対応）'}
              </p>
            </div>

            <div className="item-modal-primary-fields">
              <div className="field-group">
                <label htmlFor="item-name-input" className="field-label">
                  アイテム名 <span className="required-mark">*</span>
                </label>
                <input
                  id="item-name-input"
                  type="text"
                  className="text-input"
                  placeholder="例: オックスフォード ボタンダウン白シャツ"
                  value={draft.name}
                  onChange={(e) => {
                    setDraft((prev) => ({ ...prev, name: e.target.value }));
                    setConfirmDiscardOpen(false);
                  }}
                  required
                />
              </div>

              <div className="field-row-2col">
                <div className="field-group">
                  <label htmlFor="item-category-select" className="field-label">
                    大カテゴリ
                  </label>
                  <select
                    id="item-category-select"
                    className="select-input"
                    value={draft.category}
                    onChange={(e) => {
                      setDraft((prev) => ({
                        ...prev,
                        category: e.target.value,
                      }));
                      setConfirmDiscardOpen(false);
                    }}
                  >
                    <option value="">未選択</option>
                    {CATEGORY_OPTIONS.map((cat) => (
                      <option key={cat.value} value={cat.value}>
                        {cat.label}
                      </option>
                    ))}
                    {draft.category &&
                      !CATEGORY_OPTIONS.some((c) => c.value === draft.category) && (
                        <option value={draft.category}>{draft.category}</option>
                      )}
                  </select>
                </div>

                <div className="field-group">
                  <label htmlFor="item-subcategory-input" className="field-label">
                    小カテゴリ
                  </label>
                  <input
                    id="item-subcategory-input"
                    type="text"
                    className="text-input"
                    list="subcategory-options-list"
                    placeholder="例: shirt, knit, slacks"
                    value={draft.sub_category}
                    onChange={(e) => {
                      setDraft((prev) => ({ ...prev, sub_category: e.target.value }));
                      setConfirmDiscardOpen(false);
                    }}
                  />
                  <datalist id="subcategory-options-list">
                    {activeCategoryOption?.subCategories.map((sub) => (
                      <option key={sub.value} value={sub.value}>
                        {sub.label}
                      </option>
                    ))}
                  </datalist>
                </div>
              </div>

              {activeCategoryOption && activeCategoryOption.subCategories.length > 0 && (
                <div className="quick-suggestion-row">
                  {activeCategoryOption.subCategories.map((sub) => {
                    const active = draft.sub_category === sub.value;
                    return (
                      <button
                        key={sub.value}
                        type="button"
                        className={`chip chip-sm ${active ? 'is-selected' : ''}`}
                        onClick={() => {
                          setDraft((prev) => ({
                            ...prev,
                            sub_category: active ? '' : sub.value,
                          }));
                          setConfirmDiscardOpen(false);
                        }}
                      >
                        {sub.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="field-row-2col">
                <div className="field-group">
                  <label htmlFor="item-brand-input" className="field-label">
                    ブランド
                  </label>
                  <input
                    id="item-brand-input"
                    type="text"
                    className="text-input"
                    placeholder="例: UNIQLO, MUJI, AURALEE"
                    value={draft.brand}
                    onChange={(e) => {
                      setDraft((prev) => ({ ...prev, brand: e.target.value }));
                      setConfirmDiscardOpen(false);
                    }}
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="item-size-input" className="field-label">
                    表記サイズ
                  </label>
                  <input
                    id="item-size-input"
                    type="text"
                    className="text-input"
                    placeholder="例: M, L, 30, 27.0cm"
                    value={draft.size_label}
                    onChange={(e) => {
                      setDraft((prev) => ({ ...prev, size_label: e.target.value }));
                      setConfirmDiscardOpen(false);
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 色タグ */}
          <div className="field-group">
            <span className="field-label">カラー（複数選択可）</span>
            <div className="color-picker-grid">
              {COLOR_OPTIONS.map((col) => {
                const selected = draft.colors.some(
                  (c) => c.toLowerCase() === col.value
                );
                return (
                  <button
                    key={col.value}
                    type="button"
                    className={`chip chip-color ${selected ? 'is-selected' : ''}`}
                    onClick={() => toggleColor(col.value)}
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
              {customColors.map((customCol) => {
                const meta = getColorMeta(customCol);
                return (
                  <button
                    key={customCol}
                    type="button"
                    className="chip chip-color is-selected"
                    onClick={() => toggleColor(customCol)}
                    aria-pressed={true}
                  >
                    <span
                      className="swatch-dot"
                      style={{ backgroundColor: meta.hex }}
                    />
                    <span>{meta.label} ×</span>
                  </button>
                );
              })}
            </div>
            <div className="inline-input-row">
              <input
                id="item-custom-color-input"
                type="text"
                className="text-input text-input-compact"
                placeholder="その他の色を追加（例: burgundy, ivory）"
                value={customColorInput}
                onChange={(e) => setCustomColorInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomColor();
                  }
                }}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleAddCustomColor}
                disabled={!customColorInput.trim()}
              >
                色を追加
              </button>
            </div>
          </div>

          {/* 季節タグ */}
          <div className="field-group">
            <div className="field-label-row">
              <span className="field-label">着用シーズン</span>
              <button
                type="button"
                className="btn-inline-link"
                onClick={handleSelectAllSeasons}
              >
                オールシーズン切替
              </button>
            </div>
            <div className="chip-wrap-row">
              {SEASON_OPTIONS.map((season) => {
                const selected = draft.seasons.includes(season.value);
                return (
                  <button
                    key={season.value}
                    type="button"
                    className={`chip ${selected ? 'is-selected' : ''}`}
                    onClick={() => toggleSeason(season.value)}
                    aria-pressed={selected}
                  >
                    {season.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 収納形態 & ボックス */}
          <div className="storage-form-section">
            <div className="field-group">
              <span className="field-label">保管形態 (`storage_type`)</span>
              <div className="segmented-control" role="radiogroup" aria-label="保管形態">
                {STORAGE_TYPE_ORDER.map((st) => {
                  const meta = STORAGE_TYPE_META[st];
                  const active = draft.storage_type === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`segmented-btn ${active ? 'is-active' : ''}`}
                      onClick={() => {
                        setDraft((prev) => ({ ...prev, storage_type: st }));
                        setConfirmDiscardOpen(false);
                      }}
                    >
                      {meta.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="item-storage-box-input" className="field-label">
                収納場所・ボックス名 (`storage_box`)
              </label>
              <input
                id="item-storage-box-input"
                type="text"
                className="text-input"
                list="item-storage-box-datalist"
                placeholder="既存の場所をタップするか、新しい場所名を入力（例: メインクローゼット左）"
                value={draft.storage_box}
                onChange={(e) => {
                  setDraft((prev) => ({ ...prev, storage_box: e.target.value }));
                  setConfirmDiscardOpen(false);
                }}
              />
              <datalist id="item-storage-box-datalist">
                {suggestedBoxes.map((boxName) => (
                  <option key={boxName} value={boxName} />
                ))}
              </datalist>
              {suggestedBoxes.length > 0 && (
                <div className="quick-suggestion-row">
                  {suggestedBoxes.map((boxName) => {
                    const selected = draft.storage_box.trim() === boxName;
                    return (
                      <button
                        key={boxName}
                        type="button"
                        className={`chip chip-sm ${selected ? 'is-selected' : ''}`}
                        onClick={() => {
                          setDraft((prev) => ({
                            ...prev,
                            storage_box: selected ? '' : boxName,
                          }));
                          setConfirmDiscardOpen(false);
                        }}
                      >
                        {boxName}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* 実寸 & 素材メモ */}
          <div className="field-row-2col">
            <div className="field-group">
              <label htmlFor="item-measurements-input" className="field-label">
                実寸メモ
              </label>
              <textarea
                id="item-measurements-input"
                className="textarea-input"
                rows={2}
                placeholder="例: 着丈72 身幅56 肩幅48"
                value={draft.measurements_memo}
                onChange={(e) => {
                  setDraft((prev) => ({
                    ...prev,
                    measurements_memo: e.target.value,
                  }));
                  setConfirmDiscardOpen(false);
                }}
              />
            </div>

            <div className="field-group">
              <label htmlFor="item-material-input" className="field-label">
                素材・お手入れメモ
              </label>
              <textarea
                id="item-material-input"
                className="textarea-input"
                rows={2}
                placeholder="例: 綿100%・ネット使用洗濯機可"
                value={draft.material_memo}
                onChange={(e) => {
                  setDraft((prev) => ({
                    ...prev,
                    material_memo: e.target.value,
                  }));
                  setConfirmDiscardOpen(false);
                }}
              />
            </div>
          </div>

          {/* ステータス */}
          <div className="field-group">
            <label htmlFor="item-status-select" className="field-label">
              ステータス (`status`)
            </label>
            <select
              id="item-status-select"
              className="select-input"
              value={draft.status}
              onChange={(e) => {
                setDraft((prev) => ({
                  ...prev,
                  status: e.target.value as ItemStatus,
                }));
                setConfirmDiscardOpen(false);
              }}
            >
              <option value="active">active — 使用中（クローゼット表示）</option>
              <option value="archived">archived — アーカイブ（手放し済み）</option>
            </select>
          </div>

          {/* 論理削除（アーカイブ）確認ダイアログ */}
          {mode === 'edit' && item && confirmArchiveOpen && (
            <div className="danger-confirm-box" role="alert">
              <p className="danger-confirm-title">
                「{item.name}」を手放す（アーカイブ）しますか？
              </p>
              <p className="danger-confirm-desc">
                通常のクローゼット一覧・収納マップから非表示になります（データはシートに残り、「アーカイブ済みを表示」からいつでも確認・復元できます）。
              </p>
              <div className="danger-confirm-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setConfirmArchiveOpen(false)}
                  disabled={isSubmitting}
                >
                  キャンセル
                </button>
                <button
                  id="confirm-archive-item-btn"
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={handleConfirmArchive}
                  disabled={isSubmitting}
                >
                  {busyKind === 'archiving' ? (
                    <>
                      <span className="spinner" aria-hidden="true" />
                      <span>アーカイブ中... ({elapsedSeconds.toFixed(1)}s)</span>
                    </>
                  ) : (
                    <span>アーカイブを実行</span>
                  )}
                </button>
              </div>
            </div>
          )}
        </form>

        <div className="modal-footer">
          <div className="modal-footer-left">
            {mode === 'edit' && item && onArchive && item.status !== 'archived' && !confirmArchiveOpen && (
              <button
                id="request-archive-item-btn"
                type="button"
                className="btn btn-ghost-danger"
                onClick={() => setConfirmArchiveOpen(true)}
                disabled={isSubmitting}
              >
                手放す（アーカイブ）
              </button>
            )}
          </div>
          <div className="modal-footer-right">
            <button
              id="item-modal-cancel-btn"
              type="button"
              className="btn btn-secondary"
              onClick={() => attemptClose('cancel_button')}
              disabled={isSubmitting}
            >
              キャンセル
            </button>
            <button
              id="item-modal-save-btn"
              type="submit"
              form="item-edit-form"
              className="btn btn-primary"
              disabled={isSubmitting}
            >
              {busyKind === 'saving' ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  <span>保存中... ({elapsedSeconds.toFixed(1)}s)</span>
                </>
              ) : (
                <span>{mode === 'create' ? 'アイテムを追加' : '変更を保存'}</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
