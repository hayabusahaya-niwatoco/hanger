import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CATEGORY_OPTIONS,
  getCategoryLabel,
  getStorageTypeLabel,
} from '../constants/wardrobe.ts';
import { useElapsedSeconds } from '../hooks/useElapsedSeconds.ts';
import type { Item, Outfit, UpsertOutfitPayload } from '../types/models.ts';
import {
  buildUpsertOutfitPayload,
  createOutfitFormDraft,
  isOutfitFormDirty,
  resolveModalCloseAttempt,
  type ModalCloseReason,
  type OutfitFormDraft,
} from '../utils/modalGuard.ts';
import {
  LOOKBOOK_TPO_PRESETS,
  TEMP_RANGE_PRESETS,
} from '../utils/stylistHelper.ts';
import { GarmentThumbnail } from './GarmentThumbnail.tsx';

export interface OutfitFormModalProps {
  mode: 'create' | 'edit';
  outfit?: Outfit | null;
  items: readonly Item[];
  onSave: (payload: UpsertOutfitPayload) => Promise<unknown>;
  onDelete?: (outfitId: string) => Promise<void>;
  onClose: () => void;
}

export function OutfitFormModal({
  mode,
  outfit = null,
  items,
  onSave,
  onDelete,
  onClose,
}: OutfitFormModalProps) {
  const initialDraft = useMemo(() => createOutfitFormDraft(outfit), [outfit]);

  const [draft, setDraft] = useState<OutfitFormDraft>(initialDraft);
  const [pickerCategory, setPickerCategory] = useState<string>('all');
  const [pickerQuery, setPickerQuery] = useState<string>('');
  const [customTpoInput, setCustomTpoInput] = useState<string>('');

  const [busyKind, setBusyKind] = useState<'idle' | 'saving' | 'deleting'>('idle');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState<boolean>(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState<boolean>(false);
  const [backdropNotice, setBackdropNotice] = useState<boolean>(false);

  const isSubmitting = busyKind !== 'idle';
  const elapsedSeconds = useElapsedSeconds(isSubmitting);
  const isDirty = useMemo(
    () => isOutfitFormDirty(initialDraft, draft),
    [initialDraft, draft]
  );

  const itemMap = useMemo(() => {
    const map = new Map<string, Item>();
    for (const item of items) {
      map.set(item.id, item);
    }
    return map;
  }, [items]);

  const selectableItems = useMemo(() => {
    const selectedSet = new Set(draft.item_ids);
    const q = pickerQuery.trim().toLowerCase();

    return items.filter((item) => {
      // 通常は active のみ表示し、編集中コーデに既に含まれるアイテムは archived でも維持表示
      if (item.status !== 'active' && !selectedSet.has(item.id)) {
        return false;
      }
      if (pickerCategory !== 'all' && item.category !== pickerCategory) {
        return false;
      }
      if (q) {
        const hay = `${item.name} ${item.brand} ${item.colors} ${item.storage_box}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, draft.item_ids, pickerCategory, pickerQuery]);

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

  const toggleItemSelection = (itemId: string) => {
    setDraft((prev) => {
      const exists = prev.item_ids.includes(itemId);
      const nextIds = exists
        ? prev.item_ids.filter((id) => id !== itemId)
        : [...prev.item_ids, itemId];
      return { ...prev, item_ids: nextIds };
    });
    setConfirmDiscardOpen(false);
    setErrorMessage('');
  };

  const toggleTpoTag = (tag: string) => {
    setDraft((prev) => {
      const exists = prev.tpo_tags.includes(tag);
      const nextTags = exists
        ? prev.tpo_tags.filter((t) => t !== tag)
        : [...prev.tpo_tags, tag];
      return { ...prev, tpo_tags: nextTags };
    });
    setConfirmDiscardOpen(false);
  };

  const handleAddCustomTpo = () => {
    const trimmed = customTpoInput.trim();
    if (!trimmed) return;
    if (!draft.tpo_tags.includes(trimmed)) {
      setDraft((prev) => ({
        ...prev,
        tpo_tags: [...prev.tpo_tags, trimmed],
      }));
    }
    setCustomTpoInput('');
    setConfirmDiscardOpen(false);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage('');
    setConfirmDiscardOpen(false);

    let payload: UpsertOutfitPayload;
    try {
      payload = buildUpsertOutfitPayload(draft, outfit);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : '入力内容を確認してください。'
      );
      return;
    }

    setBusyKind('saving');
    try {
      await onSave(payload);
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'コーディネートの保存に失敗しました。'
      );
      setBusyKind('idle');
    }
  };

  const handleConfirmDelete = async () => {
    if (!outfit || !onDelete) return;
    setErrorMessage('');
    setBusyKind('deleting');
    try {
      await onDelete(outfit.id);
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'コーディネートの削除に失敗しました。'
      );
      setBusyKind('idle');
    }
  };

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
        aria-labelledby="outfit-modal-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2 id="outfit-modal-title" className="modal-title">
              {mode === 'create'
                ? 'コーディネートを手動作成'
                : 'コーディネート詳細・編集'}
            </h2>
            <p className="modal-subtitle">
              クローゼット内の手持ちアイテムを組み合わせてルックブック（`outfits`）に記録します
            </p>
          </div>
          <button
            id="outfit-modal-close-btn"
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
              誤操作防止のため、枠外クリックでは閉じません。「キャンセル」または「保存」を押してください。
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
              <span>編集内容を破棄して閉じますか？</span>
            </div>
            <div className="guard-confirm-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setConfirmDiscardOpen(false)}
              >
                編集を続ける
              </button>
              <button
                id="outfit-confirm-discard-btn"
                type="button"
                className="btn btn-danger btn-sm"
                onClick={onClose}
              >
                変更を破棄
              </button>
            </div>
          </div>
        )}

        <form
          id="outfit-edit-form"
          className="modal-body-scroll"
          onSubmit={handleSubmit}
          noValidate
        >
          {errorMessage && (
            <div className="status-banner is-error" role="alert">
              <p className="status-message">{errorMessage}</p>
            </div>
          )}

          <div className="field-group">
            <label htmlFor="outfit-title-input" className="field-label">
              コーディネート名 (`title`) <span className="required-mark">*</span>
            </label>
            <input
              id="outfit-title-input"
              type="text"
              className="text-input"
              placeholder="例: 秋のきれいめジャケパン通勤コーデ"
              value={draft.title}
              onChange={(e) => {
                setDraft((prev) => ({ ...prev, title: e.target.value }));
                setConfirmDiscardOpen(false);
              }}
              required
            />
          </div>

          {/* 選択済みアイテム一覧＆クローゼットピッカー */}
          <div className="field-group">
            <div className="field-label-row">
              <span className="field-label">
                構成アイテムを選択 <span className="required-mark">*</span>
              </span>
              <span className="badge badge-neutral">
                選択中: {draft.item_ids.length} 着
              </span>
            </div>

            {draft.item_ids.length > 0 ? (
              <div className="outfit-selected-strip" aria-label="選択中のアイテム">
                {draft.item_ids.map((id) => {
                  const found = itemMap.get(id);
                  return (
                    <div key={id} className="outfit-selected-pill">
                      <div className="outfit-selected-thumb">
                        {found ? (
                          <GarmentThumbnail
                            name={found.name}
                            category={found.category}
                            subCategory={found.sub_category}
                            colors={found.colors}
                            thumbFileId={found.thumb_file_id}
                            imageFileId={found.image_file_id}
                            size="mini"
                          />
                        ) : (
                          <span className="missing-item-dot">?</span>
                        )}
                      </div>
                      <span className="outfit-selected-name">
                        {found ? found.name : `未検出 (${id.slice(0, 8)})`}
                      </span>
                      <button
                        type="button"
                        className="outfit-selected-remove-btn"
                        aria-label={`${found ? found.name : id} を選択解除`}
                        onClick={() => toggleItemSelection(id)}
                      >
                        ✕
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="field-helper">
                下のリストから組み合わせたい服をタップして1着以上選択してください。
              </p>
            )}

            <div className="outfit-picker-panel">
              <div className="outfit-picker-toolbar">
                <input
                  id="outfit-item-search-input"
                  type="search"
                  className="text-input text-input-compact"
                  placeholder="アイテム名・ブランド・収納場所で絞り込み..."
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                />
                <div
                  className="chip-scroll-rail"
                  role="group"
                  aria-label="カテゴリ絞り込み"
                >
                  <button
                    type="button"
                    className={`chip chip-sm ${
                      pickerCategory === 'all' ? 'is-selected' : ''
                    }`}
                    onClick={() => setPickerCategory('all')}
                  >
                    すべて
                  </button>
                  {CATEGORY_OPTIONS.map((cat) => (
                    <button
                      key={cat.value}
                      type="button"
                      className={`chip chip-sm ${
                        pickerCategory === cat.value ? 'is-selected' : ''
                      }`}
                      onClick={() => setPickerCategory(cat.value)}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              {selectableItems.length === 0 ? (
                <p className="outfit-picker-empty">
                  条件に一致するアイテムがありません。
                </p>
              ) : (
                <div className="outfit-picker-grid">
                  {selectableItems.map((item) => {
                    const selected = draft.item_ids.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`outfit-picker-card ${
                          selected ? 'is-selected' : ''
                        }`}
                        onClick={() => toggleItemSelection(item.id)}
                        aria-pressed={selected}
                      >
                        <div className="outfit-picker-thumb">
                          <GarmentThumbnail
                            name={item.name}
                            category={item.category}
                            subCategory={item.sub_category}
                            colors={item.colors}
                            thumbFileId={item.thumb_file_id}
                            imageFileId={item.image_file_id}
                            size="mini"
                          />
                          <span
                            className={`picker-check-badge ${
                              selected ? 'is-checked' : ''
                            }`}
                            aria-hidden="true"
                          >
                            {selected ? '✓' : ''}
                          </span>
                        </div>
                        <div className="outfit-picker-meta">
                          <span className="outfit-picker-cat">
                            {getCategoryLabel(item.category)} ·{' '}
                            {getStorageTypeLabel(item.storage_type)}
                          </span>
                          <span className="outfit-picker-name">{item.name}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* TPO タグ */}
          <div className="field-group">
            <span className="field-label">TPO・気分タグ (`tpo_tags`)</span>
            <div className="chip-wrap-row">
              {LOOKBOOK_TPO_PRESETS.map((tag) => {
                const selected = draft.tpo_tags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    className={`chip ${selected ? 'is-selected' : ''}`}
                    onClick={() => toggleTpoTag(tag)}
                    aria-pressed={selected}
                  >
                    {tag}
                  </button>
                );
              })}
              {draft.tpo_tags
                .filter(
                  (tag) =>
                    !(LOOKBOOK_TPO_PRESETS as readonly string[]).includes(tag)
                )
                .map((customTag) => (
                  <button
                    key={customTag}
                    type="button"
                    className="chip is-selected"
                    onClick={() => toggleTpoTag(customTag)}
                  >
                    {customTag} ✕
                  </button>
                ))}
            </div>
            <div className="inline-input-row">
              <input
                id="outfit-custom-tpo-input"
                type="text"
                className="text-input text-input-compact"
                placeholder="自由タグを追加（例: 食事会、出張）"
                value={customTpoInput}
                onChange={(e) => setCustomTpoInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomTpo();
                  }
                }}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleAddCustomTpo}
              >
                タグ追加
              </button>
            </div>
          </div>

          {/* 想定気温帯 */}
          <div className="field-group">
            <label htmlFor="outfit-temp-range-input" className="field-label">
              想定気温帯 (`temp_range`)
            </label>
            <input
              id="outfit-temp-range-input"
              type="text"
              className="text-input"
              placeholder="例: 12〜18℃"
              value={draft.temp_range}
              onChange={(e) => {
                setDraft((prev) => ({ ...prev, temp_range: e.target.value }));
                setConfirmDiscardOpen(false);
              }}
            />
            <div className="quick-suggestion-row">
              {TEMP_RANGE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`chip chip-sm ${
                    draft.temp_range === preset ? 'is-selected' : ''
                  }`}
                  onClick={() => {
                    setDraft((prev) => ({ ...prev, temp_range: preset }));
                    setConfirmDiscardOpen(false);
                  }}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* コメント・着こなしメモ */}
          <div className="field-group">
            <label htmlFor="outfit-comment-input" className="field-label">
              着こなしメモ・AIコメント (`ai_comment`)
            </label>
            <textarea
              id="outfit-comment-input"
              className="textarea-input"
              rows={3}
              placeholder="例: シャツの袖をひと折りして抜け感を出す。小雨の日の通勤にも使える組み合わせ。"
              value={draft.ai_comment}
              onChange={(e) => {
                setDraft((prev) => ({ ...prev, ai_comment: e.target.value }));
                setConfirmDiscardOpen(false);
              }}
            />
          </div>

          {mode === 'edit' && outfit && confirmDeleteOpen && (
            <div className="danger-confirm-box" role="alert">
              <p className="danger-confirm-title">
                コーディネート「{outfit.title}」をルックブックから削除しますか？
              </p>
              <p className="danger-confirm-desc">
                `outfits` シート上の記録のみ削除されます（構成アイテム自体は削除されません）。
              </p>
              <div className="danger-confirm-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setConfirmDeleteOpen(false)}
                  disabled={isSubmitting}
                >
                  キャンセル
                </button>
                <button
                  id="confirm-delete-outfit-btn"
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={handleConfirmDelete}
                  disabled={isSubmitting}
                >
                  {busyKind === 'deleting' ? (
                    <>
                      <span className="spinner" aria-hidden="true" />
                      <span>削除中... ({elapsedSeconds.toFixed(1)}s)</span>
                    </>
                  ) : (
                    <span>削除を実行</span>
                  )}
                </button>
              </div>
            </div>
          )}
        </form>

        <div className="modal-footer">
          <div className="modal-footer-left">
            {mode === 'edit' && outfit && onDelete && !confirmDeleteOpen && (
              <button
                id="request-delete-outfit-btn"
                type="button"
                className="btn btn-ghost-danger"
                onClick={() => setConfirmDeleteOpen(true)}
                disabled={isSubmitting}
              >
                このコーデを削除
              </button>
            )}
          </div>
          <div className="modal-footer-right">
            <button
              id="outfit-modal-cancel-btn"
              type="button"
              className="btn btn-secondary"
              onClick={() => attemptClose('cancel_button')}
              disabled={isSubmitting}
            >
              キャンセル
            </button>
            <button
              id="outfit-modal-save-btn"
              type="submit"
              form="outfit-edit-form"
              className="btn btn-primary"
              disabled={isSubmitting}
            >
              {busyKind === 'saving' ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  <span>保存中... ({elapsedSeconds.toFixed(1)}s)</span>
                </>
              ) : (
                <span>
                  {mode === 'create' ? 'ルックブックに保存' : '変更を保存'}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
