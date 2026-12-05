import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  STORAGE_TYPE_META,
  STORAGE_TYPE_ORDER,
} from '../constants/wardrobe.ts';
import { useElapsedSeconds } from '../hooks/useElapsedSeconds.ts';
import type {
  Location,
  StorageType,
  UpsertLocationPayload,
} from '../types/models.ts';
import {
  buildUpsertLocationPayload,
  createLocationFormDraft,
  isLocationFormDirty,
  resolveModalCloseAttempt,
  type LocationFormDraft,
  type ModalCloseReason,
} from '../utils/modalGuard.ts';

export interface LocationFormModalProps {
  mode: 'create' | 'edit';
  location?: Location | null;
  defaultStorageType?: StorageType;
  defaultBoxName?: string;
  onSave: (payload: UpsertLocationPayload) => Promise<void>;
  onDelete?: (locationId: string) => Promise<void>;
  onClose: () => void;
}

export function LocationFormModal({
  mode,
  location = null,
  defaultStorageType,
  defaultBoxName,
  onSave,
  onDelete,
  onClose,
}: LocationFormModalProps) {
  const initialDraft = useMemo(
    () =>
      createLocationFormDraft(location, {
        storage_type: defaultStorageType,
        box_name: defaultBoxName,
      }),
    [location, defaultStorageType, defaultBoxName]
  );

  const [draft, setDraft] = useState<LocationFormDraft>(initialDraft);
  const [busyKind, setBusyKind] = useState<'idle' | 'saving' | 'deleting'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [backdropNotice, setBackdropNotice] = useState(false);

  const isSubmitting = busyKind !== 'idle';
  const elapsedSeconds = useElapsedSeconds(isSubmitting);
  const isDirty = useMemo(
    () => isLocationFormDirty(initialDraft, draft),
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

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage('');
    setConfirmDiscardOpen(false);

    let payload: UpsertLocationPayload;
    try {
      payload = buildUpsertLocationPayload(draft, location);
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
        err instanceof Error ? err.message : '収納場所の保存に失敗しました。'
      );
      setBusyKind('idle');
    }
  };

  const handleConfirmDelete = async () => {
    if (!location || !onDelete) return;
    setErrorMessage('');
    setBusyKind('deleting');
    try {
      await onDelete(location.id);
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : '収納場所の削除に失敗しました。'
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
        className="modal-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="location-modal-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2 id="location-modal-title" className="modal-title">
              {mode === 'create' ? '収納場所・ボックスを追加' : '収納場所・ボックスを編集'}
            </h2>
            <p className="modal-subtitle">
              ラック・引き出し・衣替えケースの名前と防虫剤交換日などのメモを管理します
            </p>
          </div>
          <button
            id="location-modal-close-btn"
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
                type="button"
                className="btn btn-danger btn-sm"
                onClick={onClose}
              >
                変更を破棄
              </button>
            </div>
          </div>
        )}

        <form id="location-edit-form" className="modal-body-scroll" onSubmit={handleSubmit} noValidate>
          {errorMessage && (
            <div className="status-banner is-error" role="alert">
              <p className="status-message">{errorMessage}</p>
            </div>
          )}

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
            <label htmlFor="location-box-name-input" className="field-label">
              ラック・引き出し・ボックス名 (`box_name`) <span className="required-mark">*</span>
            </label>
            <input
              id="location-box-name-input"
              type="text"
              className="text-input"
              placeholder="例: ベッド下クリアケースA（冬物）"
              value={draft.box_name}
              onChange={(e) => {
                setDraft((prev) => ({ ...prev, box_name: e.target.value }));
                setConfirmDiscardOpen(false);
              }}
              required
            />
          </div>

          <div className="field-group">
            <label htmlFor="location-memo-input" className="field-label">
              メモ (`memo`)
            </label>
            <textarea
              id="location-memo-input"
              className="textarea-input"
              rows={3}
              placeholder="例: 防虫剤交換: 2026/10 · 厚手ニット・マフラー類"
              value={draft.memo}
              onChange={(e) => {
                setDraft((prev) => ({ ...prev, memo: e.target.value }));
                setConfirmDiscardOpen(false);
              }}
            />
          </div>

          {mode === 'edit' && location && confirmDeleteOpen && (
            <div className="danger-confirm-box" role="alert">
              <p className="danger-confirm-title">
                収納場所「{location.box_name}」を削除しますか？
              </p>
              <p className="danger-confirm-desc">
                `locations` シート上の定義を削除します（中に入っているアイテム自体は削除されません）。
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
                  id="confirm-delete-location-btn"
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
            {mode === 'edit' && location && onDelete && !confirmDeleteOpen && (
              <button
                id="request-delete-location-btn"
                type="button"
                className="btn btn-ghost-danger"
                onClick={() => setConfirmDeleteOpen(true)}
                disabled={isSubmitting}
              >
                この場所を削除
              </button>
            )}
          </div>
          <div className="modal-footer-right">
            <button
              id="location-modal-cancel-btn"
              type="button"
              className="btn btn-secondary"
              onClick={() => attemptClose('cancel_button')}
              disabled={isSubmitting}
            >
              キャンセル
            </button>
            <button
              id="location-modal-save-btn"
              type="submit"
              form="location-edit-form"
              className="btn btn-primary"
              disabled={isSubmitting}
            >
              {busyKind === 'saving' ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  <span>保存中... ({elapsedSeconds.toFixed(1)}s)</span>
                </>
              ) : (
                <span>{mode === 'create' ? '場所を追加' : '変更を保存'}</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
