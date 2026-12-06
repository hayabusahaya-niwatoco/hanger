import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { GasClientError, resolveImagePreviewSrc } from '../api/gasClient.ts';
import { DEMO_SINGLE_PHOTO_PRESETS } from '../data/demoData.ts';
import { useElapsedSeconds } from '../hooks/useElapsedSeconds.ts';
import type {
  AnalyzeImageData,
  InboxFile,
  Item,
  Location,
  UpsertItemPayload,
} from '../types/models.ts';
import {
  advanceInboxQueue,
  createLoadedInboxQueue,
  getInboxQueueProgress,
  INITIAL_INBOX_QUEUE_STATE,
  type InboxQueueState,
} from '../utils/inboxQueue.ts';
import {
  DEFAULT_CROP_PARAMS,
  formatByteSize,
  generateDualCompressedImages,
  readFileAsDataUrl,
  renderCroppedPreviewDataUrl,
  runOptionalBackgroundRemoval,
  stripDataUrlPrefix,
  type DualCompressedResult,
  type EncodedImageAsset,
  type NormalizedCropParams,
} from '../utils/imagePipeline.ts';
import {
  applyAiSuggestionToDraft,
  buildUpsertItemPayload,
  createItemFormDraft,
  type ItemFormDraft,
} from '../utils/modalGuard.ts';
import { ItemMetadataFields } from './ItemMetadataFields.tsx';
import { PhotoStudioControls } from './PhotoStudioControls.tsx';

export type RegisterSubMode = 'single' | 'inbox';

export interface RegisterImportViewProps {
  items: readonly Item[];
  locations: readonly Location[];
  demoMode: boolean;
  needsConnectionSetup: boolean;
  isOfflineReadOnly?: boolean;
  initialSubMode?: RegisterSubMode;
  initialInboxFiles?: readonly InboxFile[];
  onAnalyzeImage: (params: {
    base64Data?: string;
    mimeType?: string;
    fileId?: string;
    filename?: string;
  }) => Promise<AnalyzeImageData>;
  onUploadDualImages: (
    assets: DualCompressedResult
  ) => Promise<{ imageFileId: string; thumbFileId: string }>;
  onSaveItem: (payload: UpsertItemPayload) => Promise<void>;
  onListInbox: () => Promise<InboxFile[]>;
  onImportInboxAndCreateItem: (params: {
    file: InboxFile;
    thumbAsset?: EncodedImageAsset;
    itemPayload: Omit<UpsertItemPayload, 'image_file_id' | 'thumb_file_id'>;
  }) => Promise<void>;
  onEnableDemoMode: () => void;
  onOpenSettingsTab: () => void;
  onOpenClosetTab: () => void;
}

function formatUpdatedShort(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Intl.DateTimeFormat('ja-JP', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

async function tryBuildClientThumbFromUrl(
  thumbUrl: string,
  filenameStem: string
): Promise<EncodedImageAsset | undefined> {
  try {
    if (!thumbUrl || typeof document === 'undefined') return undefined;
    // Data URL (デモモード等) の場合は確実にクライアント側 WebP サムネイルを生成
    if (thumbUrl.startsWith('data:image/')) {
      const dual = await generateDualCompressedImages(thumbUrl, {
        alreadyCropped: true,
        filenameStem,
      });
      return dual.thumb;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function RegisterImportView({
  items,
  locations,
  demoMode,
  needsConnectionSetup,
  isOfflineReadOnly = false,
  initialSubMode = 'single',
  initialInboxFiles,
  onAnalyzeImage,
  onUploadDualImages,
  onSaveItem,
  onListInbox,
  onImportInboxAndCreateItem,
  onEnableDemoMode,
  onOpenSettingsTab,
  onOpenClosetTab,
}: RegisterImportViewProps) {
  const [subMode, setSubMode] = useState<RegisterSubMode>(initialSubMode);

  // =========================================================================
  // Sub-Mode 1: 単体登録（カメラ／写真から追加）State
  // =========================================================================
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [singleSourceUrl, setSingleSourceUrl] = useState<string>('');
  const [singleFilename, setSingleFilename] = useState<string>('');
  const [singleCropParams, setSingleCropParams] = useState<NormalizedCropParams>(
    DEFAULT_CROP_PARAMS
  );
  const [singleCroppedPreviewUrl, setSingleCroppedPreviewUrl] = useState<string>('');
  const [singleBgRemovedUrl, setSingleBgRemovedUrl] = useState<string>('');
  const [isRemovingBg, setIsRemovingBg] = useState<boolean>(false);
  const [bgNotice, setBgNotice] = useState<{
    kind: 'info' | 'warn';
    text: string;
  } | null>(null);

  const [singleDraft, setSingleDraft] = useState<ItemFormDraft>(() =>
    createItemFormDraft(null)
  );
  const [singleAiResult, setSingleAiResult] = useState<AnalyzeImageData | null>(
    null
  );
  const [isAnalyzingSingle, setIsAnalyzingSingle] = useState<boolean>(false);
  const [singleAiError, setSingleAiError] = useState<{
    message: string;
    hint?: string;
  } | null>(null);

  const [isSavingSingle, setIsSavingSingle] = useState<boolean>(false);
  const [singleSaveError, setSingleSaveError] = useState<string>('');
  const [lastSavedSingleName, setLastSavedSingleName] = useState<string>('');
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  const analyzeSingleElapsed = useElapsedSeconds(isAnalyzingSingle);
  const saveSingleElapsed = useElapsedSeconds(isSavingSingle);

  // トリミングパラメータ変更時にプレビューを再描画
  useEffect(() => {
    if (!singleSourceUrl) {
      setSingleCroppedPreviewUrl('');
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const rendered = await renderCroppedPreviewDataUrl(
          singleSourceUrl,
          singleCropParams,
          1000
        );
        if (!cancelled) {
          setSingleCroppedPreviewUrl(rendered.dataUrl);
        }
      } catch {
        if (!cancelled) {
          setSingleCroppedPreviewUrl(singleSourceUrl);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [singleSourceUrl, singleCropParams]);

  const loadSingleImageDataUrl = (dataUrl: string, filename: string) => {
    setSingleSourceUrl(dataUrl);
    setSingleFilename(filename);
    setSingleCropParams({ ...DEFAULT_CROP_PARAMS });
    setSingleBgRemovedUrl('');
    setBgNotice(null);
    setSingleAiResult(null);
    setSingleAiError(null);
    setSingleSaveError('');
    setLastSavedSingleName('');
  };

  const handleSelectSingleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setSingleSaveError('画像ファイル（JPEG / PNG / WebP 等）を選択してください。');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      loadSingleImageDataUrl(dataUrl, file.name);
    } catch (err) {
      setSingleSaveError(
        err instanceof Error ? err.message : '画像の読み込みに失敗しました。'
      );
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    void handleSelectSingleFile(file);
    e.target.value = '';
  };

  const handleDropFile = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    void handleSelectSingleFile(file);
  };

  const handleChangeSingleCrop = (next: NormalizedCropParams) => {
    setSingleCropParams(next);
    if (singleBgRemovedUrl) {
      setSingleBgRemovedUrl('');
      setBgNotice({
        kind: 'info',
        text: 'トリミング範囲を変更したため、背景透過をリセットしました（必要に応じて再度実行できます）。',
      });
    }
  };

  const handleRunSingleBgRemoval = async () => {
    const targetPreview = singleCroppedPreviewUrl || singleSourceUrl;
    if (!targetPreview) return;

    setIsRemovingBg(true);
    setBgNotice(null);
    try {
      const outcome = await runOptionalBackgroundRemoval(targetPreview);
      if (outcome.ok) {
        setSingleBgRemovedUrl(outcome.previewDataUrl);
        setBgNotice({
          kind: 'info',
          text: `背景透過を適用しました（背景領域 約${Math.round(
            outcome.removedRatio * 100
          )}% を透過）。`,
        });
      } else {
        setSingleBgRemovedUrl('');
        setBgNotice({
          kind: 'warn',
          text: outcome.message,
        });
      }
    } finally {
      setIsRemovingBg(false);
    }
  };

  const handleRunSingleAiTagging = async () => {
    const activePreview =
      singleBgRemovedUrl || singleCroppedPreviewUrl || singleSourceUrl;
    if (!activePreview) {
      setSingleAiError({
        message: '先に衣類の写真を選択（または撮影）してください。',
      });
      return;
    }

    setIsAnalyzingSingle(true);
    setSingleAiError(null);
    try {
      let base64Payload = activePreview;
      let mimePayload = 'image/webp';

      if (!demoMode) {
        try {
          const dual = await generateDualCompressedImages(activePreview, {
            alreadyCropped: Boolean(singleBgRemovedUrl || singleCroppedPreviewUrl),
            cropParams: singleCropParams,
            filenameStem: singleFilename || 'analyze',
          });
          base64Payload = dual.thumb.base64Data;
          mimePayload = dual.thumb.mimeType;
        } catch {
          const stripped = stripDataUrlPrefix(activePreview);
          base64Payload = stripped.base64Data || activePreview;
          mimePayload = stripped.mimeType || 'image/png';
        }
      }

      const suggestion = await onAnalyzeImage({
        base64Data: base64Payload,
        mimeType: mimePayload,
        filename: singleFilename,
      });

      setSingleAiResult(suggestion);
      setSingleDraft((prev) => applyAiSuggestionToDraft(prev, suggestion));
    } catch (err) {
      if (err instanceof GasClientError) {
        setSingleAiError({ message: err.message, hint: err.hint });
      } else {
        setSingleAiError({
          message:
            err instanceof Error
              ? err.message
              : 'AI自動タグ付けに失敗しました。手動で入力して登録できます。',
        });
      }
    } finally {
      setIsAnalyzingSingle(false);
    }
  };

  const handleSubmitSingleRegistration = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSingleSaveError('');
    setLastSavedSingleName('');

    if (!singleSourceUrl) {
      setSingleSaveError('登録する衣類の写真を選択（または撮影）してください。');
      return;
    }
    if (!singleDraft.name.trim()) {
      setSingleSaveError(
        'アイテム名を入力してください（「AIで自動タグ付け」で候補を自動入力することもできます）。'
      );
      return;
    }

    setIsSavingSingle(true);
    try {
      const sourceForCompression = singleBgRemovedUrl || singleSourceUrl;
      const dual = await generateDualCompressedImages(sourceForCompression, {
        cropParams: singleCropParams,
        alreadyCropped: Boolean(singleBgRemovedUrl),
        filenameStem: singleFilename || singleDraft.name,
      });

      const uploaded = await onUploadDualImages(dual);
      const aiTagsJson = singleAiResult
        ? JSON.stringify({
            ...singleAiResult,
            analyzed_at: new Date().toISOString(),
          })
        : '{}';

      const payload = buildUpsertItemPayload(singleDraft, null, {
        image_file_id: uploaded.imageFileId,
        thumb_file_id: uploaded.thumbFileId,
        ai_tags_json: aiTagsJson,
      });

      await onSaveItem(payload);

      const savedName = singleDraft.name.trim();
      setLastSavedSingleName(savedName);

      // 連続登録しやすいよう、選んだ保管形態・収納場所だけ引き継いでフォームと写真を初期化
      setSingleSourceUrl('');
      setSingleFilename('');
      setSingleCroppedPreviewUrl('');
      setSingleBgRemovedUrl('');
      setBgNotice(null);
      setSingleAiResult(null);
      setSingleAiError(null);
      setSingleDraft((prev) =>
        createItemFormDraft(null, {
          storage_type: prev.storage_type,
          storage_box: prev.storage_box,
        })
      );
    } catch (err) {
      if (err instanceof GasClientError) {
        setSingleSaveError(
          err.hint ? `${err.message}（${err.hint}）` : err.message
        );
      } else {
        setSingleSaveError(
          err instanceof Error ? err.message : '登録処理に失敗しました。'
        );
      }
    } finally {
      setIsSavingSingle(false);
    }
  };

  const handleResetSingleForm = () => {
    setSingleSourceUrl('');
    setSingleFilename('');
    setSingleCroppedPreviewUrl('');
    setSingleBgRemovedUrl('');
    setBgNotice(null);
    setSingleAiResult(null);
    setSingleAiError(null);
    setSingleSaveError('');
    setLastSavedSingleName('');
    setSingleDraft(createItemFormDraft(null));
  };

  // =========================================================================
  // Sub-Mode 2: Drive `inbox` 一括取り込み State
  // =========================================================================
  const [inboxQueue, setInboxQueue] = useState<InboxQueueState>(() =>
    initialInboxFiles
      ? createLoadedInboxQueue(initialInboxFiles)
      : INITIAL_INBOX_QUEUE_STATE
  );
  const [isFetchingInbox, setIsFetchingInbox] = useState<boolean>(false);
  const [inboxFetchError, setInboxFetchError] = useState<{
    message: string;
    hint?: string;
  } | null>(null);

  const [inboxDraft, setInboxDraft] = useState<ItemFormDraft>(() =>
    createItemFormDraft(null)
  );
  const [inboxAiResult, setInboxAiResult] = useState<AnalyzeImageData | null>(
    null
  );
  const [isAnalyzingInbox, setIsAnalyzingInbox] = useState<boolean>(false);
  const [inboxAiError, setInboxAiError] = useState<{
    message: string;
    hint?: string;
  } | null>(null);

  const [isImportingInbox, setIsImportingInbox] = useState<boolean>(false);
  const [inboxActionError, setInboxActionError] = useState<string>('');
  const [inboxThumbFailed, setInboxThumbFailed] = useState<boolean>(false);

  const fetchInboxElapsed = useElapsedSeconds(isFetchingInbox);
  const analyzeInboxElapsed = useElapsedSeconds(isAnalyzingInbox);
  const importInboxElapsed = useElapsedSeconds(isImportingInbox);

  const currentInboxFile: InboxFile | null =
    inboxQueue.pendingFiles[0] ?? null;

  const queueProgress = useMemo(
    () => getInboxQueueProgress(inboxQueue),
    [inboxQueue]
  );

  useEffect(() => {
    setInboxThumbFailed(false);
  }, [currentInboxFile?.file_id]);

  const resetInboxItemDraftKeepStorage = () => {
    setInboxAiResult(null);
    setInboxAiError(null);
    setInboxActionError('');
    setInboxDraft((prev) =>
      createItemFormDraft(null, {
        storage_type: prev.storage_type,
        storage_box: prev.storage_box,
      })
    );
  };

  const handleFetchInbox = async () => {
    setIsFetchingInbox(true);
    setInboxFetchError(null);
    setInboxActionError('');

    try {
      const files = await onListInbox();
      setInboxQueue(createLoadedInboxQueue(files));
      resetInboxItemDraftKeepStorage();
    } catch (err) {
      if (err instanceof GasClientError) {
        setInboxFetchError({ message: err.message, hint: err.hint });
      } else {
        setInboxFetchError({
          message:
            err instanceof Error
              ? err.message
              : 'inbox フォルダの読み込みに失敗しました。',
        });
      }
    } finally {
      setIsFetchingInbox(false);
    }
  };

  const handleRunInboxAiTagging = async () => {
    if (!currentInboxFile) return;
    setIsAnalyzingInbox(true);
    setInboxAiError(null);

    try {
      const suggestion = await onAnalyzeImage({
        fileId: currentInboxFile.file_id,
        filename: currentInboxFile.name,
      });
      setInboxAiResult(suggestion);
      setInboxDraft((prev) => applyAiSuggestionToDraft(prev, suggestion));
    } catch (err) {
      if (err instanceof GasClientError) {
        setInboxAiError({ message: err.message, hint: err.hint });
      } else {
        setInboxAiError({
          message:
            err instanceof Error
              ? err.message
              : 'AI自動タグ付けに失敗しました。手動で入力して登録できます。',
        });
      }
    } finally {
      setIsAnalyzingInbox(false);
    }
  };

  const handleSkipCurrentInboxItem = () => {
    if (!currentInboxFile || isImportingInbox || isAnalyzingInbox) return;
    setInboxQueue((prev) => advanceInboxQueue(prev, 'skipped'));
    resetInboxItemDraftKeepStorage();
  };

  const handleImportAndNext = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!currentInboxFile) return;
    setInboxActionError('');

    if (!inboxDraft.name.trim()) {
      setInboxActionError(
        'アイテム名を入力してください（「AIで自動タグ付け」で候補を自動入力することもできます）。'
      );
      return;
    }

    setIsImportingInbox(true);
    try {
      const thumbAsset = await tryBuildClientThumbFromUrl(
        currentInboxFile.thumb_url,
        currentInboxFile.name
      );

      const aiTagsJson = inboxAiResult
        ? JSON.stringify({
            ...inboxAiResult,
            analyzed_at: new Date().toISOString(),
          })
        : '{}';

      const basePayload = buildUpsertItemPayload(inboxDraft, null, {
        ai_tags_json: aiTagsJson,
      });
      const { image_file_id: _ig, thumb_file_id: _th, ...itemMetadata } = basePayload;

      await onImportInboxAndCreateItem({
        file: currentInboxFile,
        thumbAsset,
        itemPayload: itemMetadata,
      });

      setInboxQueue((prev) => advanceInboxQueue(prev, 'imported'));
      resetInboxItemDraftKeepStorage();
    } catch (err) {
      if (err instanceof GasClientError) {
        setInboxActionError(
          err.hint ? `${err.message}（${err.hint}）` : err.message
        );
      } else {
        setInboxActionError(
          err instanceof Error
            ? err.message
            : 'inbox 画像の取り込みに失敗しました。'
        );
      }
    } finally {
      setIsImportingInbox(false);
    }
  };

  if (needsConnectionSetup) {
    return (
      <section
        className="onboarding-empty-card"
        aria-labelledby="register-setup-heading"
      >
        <div className="onboarding-icon" aria-hidden="true">
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
            <circle cx="12" cy="13" r="3" />
          </svg>
        </div>
        <h2 id="register-setup-heading" className="onboarding-title">
          写真登録・inbox 取り込みを始めるには接続設定またはデモモードを選択してください
        </h2>
        <p className="onboarding-desc">
          デモデータモードを ON にすると、サンプル画像・AI自動タグ付け・Drive inbox 一括取り込みの全フローを今すぐお試しいただけます。
        </p>
        <div className="onboarding-actions">
          <button
            id="register-enable-demo-btn"
            type="button"
            className="btn btn-primary"
            onClick={onEnableDemoMode}
          >
            デモデータモードで試す
          </button>
          <button
            id="register-open-settings-btn"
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
    <div className="register-import-view">
      {/* ヘッダー & サブモード切替 */}
      <section className="surface-card register-mode-header-card">
        <div className="register-header-top">
          <div>
            <h2 className="section-page-title">アイテム登録・Drive 取り込み</h2>
            <p className="section-page-subtitle">
              カメラ／写真からの単体登録（WebP自動圧縮・任意背景透過・AI自動タグ）と、Google Drive{' '}
              <code>inbox/</code> からの連続取り込みに対応しています。
            </p>
          </div>

          <div
            className="register-submode-tabs"
            role="tablist"
            aria-label="登録モード切替"
          >
            <button
              id="submode-single-btn"
              type="button"
              role="tab"
              aria-selected={subMode === 'single'}
              className={`submode-tab-btn ${subMode === 'single' ? 'is-active' : ''}`}
              onClick={() => setSubMode('single')}
            >
              <span>単体登録（カメラ／写真）</span>
            </button>
            <button
              id="submode-inbox-btn"
              type="button"
              role="tab"
              aria-selected={subMode === 'inbox'}
              className={`submode-tab-btn ${subMode === 'inbox' ? 'is-active' : ''}`}
              onClick={() => setSubMode('inbox')}
            >
              <span>Drive inbox 一括取り込み</span>
              {inboxQueue.pendingFiles.length > 0 && (
                <span className="submode-count-pill">
                  {inboxQueue.pendingFiles.length}
                </span>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* =====================================================================
          Sub-Mode 1: 単体登録（カメラ／写真から追加）
          ===================================================================== */}
      {subMode === 'single' && (
        <form
          id="single-register-form"
          className="register-workspace-grid"
          onSubmit={handleSubmitSingleRegistration}
          noValidate
        >
          {/* 左カラム: 写真選択・トリミング・背景透過スタジオ */}
          <section
            className="surface-card register-studio-column"
            aria-label="写真選択とトリミング"
          >
            <div className="studio-column-header">
              <h3 className="card-heading">1. 写真を選択・トリミング</h3>
              {singleSourceUrl && (
                <button
                  id="single-replace-photo-btn"
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isSavingSingle || isRemovingBg}
                >
                  別の写真に変更
                </button>
              )}
            </div>

            <input
              ref={fileInputRef}
              id="single-photo-file-input"
              type="file"
              accept="image/*"
              className="sr-only-file-input"
              onChange={handleFileInputChange}
            />
            <input
              ref={cameraInputRef}
              id="single-camera-capture-input"
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only-file-input"
              onChange={handleFileInputChange}
            />

            {!singleSourceUrl ? (
              <div
                className={`photo-dropzone ${isDragOver ? 'is-dragover' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={handleDropFile}
              >
                <div className="dropzone-icon-circle" aria-hidden="true">
                  <svg
                    width="28"
                    height="28"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                    <circle cx="12" cy="13" r="3" />
                  </svg>
                </div>
                <p className="dropzone-title">
                  衣類の写真を撮影、またはファイルを選択
                </p>
                <p className="dropzone-desc">
                  長辺最大 1600px（元画像）＋ 600px（一覧サムネイル）の WebP へ自動軽量化して保存します。
                </p>
                <div className="dropzone-actions">
                  <button
                    id="single-open-camera-btn"
                    type="button"
                    className="btn btn-primary"
                    onClick={() => cameraInputRef.current?.click()}
                  >
                    カメラで撮影
                  </button>
                  <button
                    id="single-select-file-btn"
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    写真ファイルを選択
                  </button>
                </div>

                {demoMode && (
                  <div className="demo-sample-photo-box">
                    <span className="demo-sample-photo-label">
                      デモ用サンプル写真で試す:
                    </span>
                    <div className="chip-wrap-row">
                      {DEMO_SINGLE_PHOTO_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          id={`load-${preset.id}-btn`}
                          type="button"
                          className="chip chip-sm"
                          onClick={() =>
                            loadSingleImageDataUrl(preset.dataUrl, preset.filename)
                          }
                        >
                          {preset.label}を読み込む
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                <PhotoStudioControls
                  sourceDataUrl={singleSourceUrl}
                  croppedPreviewUrl={singleCroppedPreviewUrl}
                  bgRemovedPreviewUrl={singleBgRemovedUrl}
                  cropParams={singleCropParams}
                  onChangeCropParams={handleChangeSingleCrop}
                  onRunBgRemoval={() => void handleRunSingleBgRemoval()}
                  onRevertBgRemoval={() => {
                    setSingleBgRemovedUrl('');
                    setBgNotice({
                      kind: 'info',
                      text: 'トリミング済みの元画像に戻しました。',
                    });
                  }}
                  isRemovingBg={isRemovingBg}
                  bgNotice={bgNotice}
                  idPrefix="single-studio"
                  disabled={isSavingSingle}
                />

                <div className="compression-spec-strip">
                  <span>
                    保存形式: <strong>WebP 自動圧縮</strong>（元画像 最大1600px / サムネイル 最大600px・非対応時はJPEG自動切替）
                  </span>
                </div>
              </>
            )}

            {lastSavedSingleName && (
              <div className="status-banner is-success" role="status">
                <div className="status-header-row">
                  <div className="status-title">
                    <span>「{lastSavedSingleName}」をクローゼットに登録しました</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={onOpenClosetTab}
                  >
                    クローゼットで確認 →
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* 右カラム: AI自動タグ付け & メタデータ編集フォーム */}
          <section
            className="surface-card register-form-column"
            aria-label="AI自動タグ付けとアイテム情報入力"
          >
            <div className="ai-assist-card">
              <div className="ai-assist-header">
                <div>
                  <h3 className="ai-assist-title">2. AI 自動タグ付け（任意）</h3>
                  <p className="ai-assist-desc">
                    ボタンを押した時のみ画像を解析し、名前・カテゴリ・色・季節・素材メモを自動入力します。
                  </p>
                </div>
                <button
                  id="single-ai-tag-btn"
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void handleRunSingleAiTagging()}
                  disabled={
                    !singleSourceUrl ||
                    isAnalyzingSingle ||
                    isSavingSingle ||
                    isRemovingBg
                  }
                >
                  {isAnalyzingSingle ? (
                    <>
                      <span className="spinner" aria-hidden="true" />
                      <span>AI解析中... ({analyzeSingleElapsed.toFixed(1)}s)</span>
                    </>
                  ) : (
                    <span>AIで自動タグ付け</span>
                  )}
                </button>
              </div>

              {singleAiResult && (
                <div className="ai-suggestion-feedback" role="status">
                  <div className="ai-feedback-top">
                    <span className="badge badge-ok">AI候補を反映済み</span>
                    <span className="ai-model-tag">{singleAiResult.model}</span>
                  </div>
                  {singleAiResult.confidence_note && (
                    <p className="ai-confidence-note">
                      {singleAiResult.confidence_note}
                    </p>
                  )}
                </div>
              )}

              {singleAiError && (
                <div className="status-banner is-error" role="alert">
                  <p className="status-message">{singleAiError.message}</p>
                  {singleAiError.hint && (
                    <p className="status-hint">{singleAiError.hint}</p>
                  )}
                </div>
              )}
            </div>

            {singleSaveError && (
              <div className="status-banner is-error" role="alert">
                <p className="status-message">{singleSaveError}</p>
              </div>
            )}

            <ItemMetadataFields
              draft={singleDraft}
              onChangeDraft={setSingleDraft}
              locations={locations}
              allItems={items}
              idPrefix="single-item"
              disabled={isSavingSingle}
            />

            <div className="register-submit-footer">
              <button
                id="single-reset-form-btn"
                type="button"
                className="btn btn-ghost"
                onClick={handleResetSingleForm}
                disabled={isSavingSingle}
              >
                クリア
              </button>
              <button
                id="single-register-submit-btn"
                type="submit"
                className="btn btn-primary"
                disabled={isSavingSingle || isRemovingBg || isOfflineReadOnly}
              >
                {isSavingSingle ? (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    <span>圧縮・保存中... ({saveSingleElapsed.toFixed(1)}s)</span>
                  </>
                ) : (
                  <span>クローゼットに登録する</span>
                )}
              </button>
            </div>
          </section>
        </form>
      )}

      {/* =====================================================================
          Sub-Mode 2: Drive `inbox` 一括取り込み
          ===================================================================== */}
      {subMode === 'inbox' && (
        <div className="inbox-batch-stack">
          {/* キュー読み込み & 進行状況バー */}
          <section className="surface-card inbox-toolbar-card">
            <div className="inbox-toolbar-top">
              <div>
                <h3 className="card-heading">
                  Google Drive <code>inbox/</code> 未処理キュー
                </h3>
                <p className="card-description inbox-card-desc">
                  スマホやPCから Drive の <code>inbox/</code> に入れた服の写真を新着順で読み込み、1着ずつタグと収納場所を確認して <code>photos/</code> へ本登録します。
                </p>
              </div>

              <button
                id="fetch-inbox-btn"
                type="button"
                className="btn btn-primary"
                onClick={() => void handleFetchInbox()}
                disabled={isFetchingInbox || isImportingInbox || isOfflineReadOnly}
              >
                {isFetchingInbox ? (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    <span>読み込み中... ({fetchInboxElapsed.toFixed(1)}s)</span>
                  </>
                ) : (
                  <span>
                    {inboxQueue.hasLoadedOnce
                      ? 'inbox を再読み込み'
                      : 'inbox の未処理画像を読み込む'}
                  </span>
                )}
              </button>
            </div>

            {inboxFetchError && (
              <div className="status-banner is-error" role="alert">
                <p className="status-message">{inboxFetchError.message}</p>
                {inboxFetchError.hint && (
                  <p className="status-hint">{inboxFetchError.hint}</p>
                )}
              </div>
            )}

            {inboxQueue.hasLoadedOnce && queueProgress.totalCount > 0 && (
              <div className="inbox-progress-strip" aria-live="polite">
                <div className="inbox-progress-badges">
                  <span className="inbox-step-pill">
                    進行: <strong>{queueProgress.progressLabel}</strong>
                  </span>
                  <span className="badge badge-neutral">
                    残り {queueProgress.remainingCount} 件
                  </span>
                  {inboxQueue.importedCount > 0 && (
                    <span className="badge badge-ok">
                      登録済み {inboxQueue.importedCount} 件
                    </span>
                  )}
                  {inboxQueue.skippedCount > 0 && (
                    <span className="badge badge-neutral">
                      スキップ {inboxQueue.skippedCount} 件
                    </span>
                  )}
                </div>

                <div
                  className="inbox-progress-bar-track"
                  role="progressbar"
                  aria-valuenow={queueProgress.percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="inbox-progress-bar-fill"
                    style={{ width: `${queueProgress.percent}%` }}
                  />
                </div>
              </div>
            )}
          </section>

          {/* 未読み込み時の案内 */}
          {!inboxQueue.hasLoadedOnce && !isFetchingInbox && (
            <section className="empty-state-card">
              <p className="empty-state-title">
                「inbox の未処理画像を読み込む」を押して取り込みを開始してください
              </p>
              <p className="empty-state-desc">
                {demoMode
                  ? 'デモモードでは 5 件のサンプル未処理画像（シャツ・コート・チノ・ローファー・トート）が読み込まれます。'
                  : 'Google Drive の inbox フォルダ内にある画像ファイル（image/*）を新着順で一覧取得します。'}
              </p>
            </section>
          )}

          {/* 全件完了または空のときの完了カード */}
          {inboxQueue.hasLoadedOnce && !currentInboxFile && !isFetchingInbox && (
            <section className="empty-state-card">
              <p className="empty-state-title">
                {queueProgress.totalCount === 0
                  ? '現在 inbox フォルダに未処理の画像はありません'
                  : 'キュー内のすべての画像の確認が完了しました'}
              </p>
              <p className="empty-state-desc">
                今回登録: <strong>{inboxQueue.importedCount}</strong> 件 / スキップ:{' '}
                <strong>{inboxQueue.skippedCount}</strong> 件
              </p>
              <div className="empty-state-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={onOpenClosetTab}
                >
                  クローゼットを開く
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void handleFetchInbox()}
                >
                  inbox を再確認する
                </button>
              </div>
            </section>
          )}

          {/* 1枚ずつ順番に確認・登録するワークスペース */}
          {currentInboxFile && (
            <form
              id="inbox-import-form"
              className="register-workspace-grid"
              onSubmit={handleImportAndNext}
              noValidate
            >
              {/* 左カラム: 現在の inbox 画像プレビュー + 待機フィルムストリップ */}
              <section
                className="surface-card register-studio-column"
                aria-label="取り込み対象画像のプレビュー"
              >
                <div className="inbox-file-meta-header">
                  <span className="inbox-queue-position-badge">
                    {queueProgress.progressLabel}（残り {queueProgress.remainingCount} 件）
                  </span>
                  <span className="inbox-file-size-text">
                    {formatByteSize(currentInboxFile.size_bytes)} ·{' '}
                    {formatUpdatedShort(currentInboxFile.updated_at)}
                  </span>
                </div>

                <div className="inbox-preview-frame">
                  {!inboxThumbFailed ? (
                    <img
                      src={resolveImagePreviewSrc(currentInboxFile.thumb_url, 800)}
                      alt={currentInboxFile.name}
                      className="inbox-preview-img"
                      onError={() => setInboxThumbFailed(true)}
                    />
                  ) : (
                    <div className="inbox-preview-fallback">
                      <p>プレビューを表示できませんでした</p>
                      <span>
                        Drive の <code>inbox/</code> フォルダ共有設定が「リンクを知っている全員（閲覧者）」になっているか確認してください（このまま AI 自動タグ付け・本登録は実行可能です）。
                      </span>
                    </div>
                  )}
                </div>

                <div className="inbox-filename-box">
                  <span className="inbox-filename-label">ファイル名:</span>
                  <code className="inbox-filename-code">{currentInboxFile.name}</code>
                </div>

                {inboxQueue.pendingFiles.length > 1 && (
                  <div className="inbox-upcoming-rail-block">
                    <span className="field-helper">
                      次に控えている画像（{inboxQueue.pendingFiles.length - 1} 件）:
                    </span>
                    <div className="inbox-upcoming-rail">
                      {inboxQueue.pendingFiles.slice(1, 6).map((f) => (
                        <div key={f.file_id} className="inbox-upcoming-thumb" title={f.name}>
                          <img
                            src={resolveImagePreviewSrc(f.thumb_url, 200)}
                            alt={f.name}
                            loading="lazy"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* 右カラム: AI自動タグ付け + 編集フォーム + スキップ / 登録して次へ */}
              <section
                className="surface-card register-form-column"
                aria-label="取り込みアイテムの情報入力"
              >
                <div className="ai-assist-card">
                  <div className="ai-assist-header">
                    <div>
                      <h3 className="ai-assist-title">AI 自動タグ付け（任意）</h3>
                      <p className="ai-assist-desc">
                        Drive 上の画像から名前・カテゴリ・色・季節・素材候補を自動抽出します（収納場所は連続取り込み中も維持されます）。
                      </p>
                    </div>
                    <button
                      id="inbox-ai-tag-btn"
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => void handleRunInboxAiTagging()}
                      disabled={isAnalyzingInbox || isImportingInbox}
                    >
                      {isAnalyzingInbox ? (
                        <>
                          <span className="spinner" aria-hidden="true" />
                          <span>
                            AI解析中... ({analyzeInboxElapsed.toFixed(1)}s)
                          </span>
                        </>
                      ) : (
                        <span>AIで自動タグ付け</span>
                      )}
                    </button>
                  </div>

                  {inboxAiResult && (
                    <div className="ai-suggestion-feedback" role="status">
                      <div className="ai-feedback-top">
                        <span className="badge badge-ok">AI候補を反映済み</span>
                        <span className="ai-model-tag">{inboxAiResult.model}</span>
                      </div>
                      {inboxAiResult.confidence_note && (
                        <p className="ai-confidence-note">
                          {inboxAiResult.confidence_note}
                        </p>
                      )}
                    </div>
                  )}

                  {inboxAiError && (
                    <div className="status-banner is-error" role="alert">
                      <p className="status-message">{inboxAiError.message}</p>
                      {inboxAiError.hint && (
                        <p className="status-hint">{inboxAiError.hint}</p>
                      )}
                    </div>
                  )}
                </div>

                {inboxActionError && (
                  <div className="status-banner is-error" role="alert">
                    <p className="status-message">{inboxActionError}</p>
                  </div>
                )}

                <ItemMetadataFields
                  draft={inboxDraft}
                  onChangeDraft={setInboxDraft}
                  locations={locations}
                  allItems={items}
                  idPrefix="inbox-item"
                  disabled={isImportingInbox}
                />

                <div className="register-submit-footer">
                  <button
                    id="inbox-skip-btn"
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleSkipCurrentInboxItem}
                    disabled={isImportingInbox || isAnalyzingInbox}
                  >
                    スキップ
                  </button>

                  <button
                    id="inbox-import-next-btn"
                    type="submit"
                    className="btn btn-primary"
                    disabled={isImportingInbox || isAnalyzingInbox || isOfflineReadOnly}
                  >
                    {isImportingInbox ? (
                      <>
                        <span className="spinner" aria-hidden="true" />
                        <span>
                          取り込み・保存中... ({importInboxElapsed.toFixed(1)}s)
                        </span>
                      </>
                    ) : (
                      <span>登録して次へ</span>
                    )}
                  </button>
                </div>
              </section>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
