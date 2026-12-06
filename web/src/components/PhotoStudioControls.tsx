import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { useElapsedSeconds } from '../hooks/useElapsedSeconds.ts';
import {
  CROP_ASPECT_OPTIONS,
  DEFAULT_CROP_PARAMS,
  type CropAspectPreset,
  type NormalizedCropParams,
} from '../utils/imagePipeline.ts';

export interface PhotoStudioControlsProps {
  sourceDataUrl: string;
  croppedPreviewUrl: string;
  bgRemovedPreviewUrl: string;
  cropParams: NormalizedCropParams;
  onChangeCropParams: (next: NormalizedCropParams) => void;
  onRunBgRemoval: () => void;
  onRevertBgRemoval: () => void;
  isRemovingBg: boolean;
  bgNotice: { kind: 'info' | 'warn'; text: string } | null;
  compact?: boolean;
  idPrefix?: string;
  disabled?: boolean;
}

function clamp01(val: number): number {
  return Math.min(1, Math.max(0, val));
}

export function PhotoStudioControls({
  sourceDataUrl,
  croppedPreviewUrl,
  bgRemovedPreviewUrl,
  cropParams,
  onChangeCropParams,
  onRunBgRemoval,
  onRevertBgRemoval,
  isRemovingBg,
  bgNotice,
  compact = false,
  idPrefix = 'studio',
  disabled = false,
}: PhotoStudioControlsProps) {
  const bgElapsedSeconds = useElapsedSeconds(isRemovingBg);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    initialCenterX: number;
    initialCenterY: number;
  } | null>(null);

  const effectivePreview =
    bgRemovedPreviewUrl || croppedPreviewUrl || sourceDataUrl;
  const hasBgRemoved = Boolean(bgRemovedPreviewUrl);

  const isModifiedCrop =
    cropParams.aspect !== DEFAULT_CROP_PARAMS.aspect ||
    Math.abs(cropParams.zoom - DEFAULT_CROP_PARAMS.zoom) > 0.01 ||
    Math.abs(cropParams.centerX - DEFAULT_CROP_PARAMS.centerX) > 0.01 ||
    Math.abs(cropParams.centerY - DEFAULT_CROP_PARAMS.centerY) > 0.01;

  const handleAspectSelect = (aspect: CropAspectPreset) => {
    if (disabled || isRemovingBg) return;
    onChangeCropParams({
      ...cropParams,
      aspect,
    });
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || isRemovingBg) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      initialCenterX: cropParams.centerX,
      initialCenterY: cropParams.centerY,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st || st.pointerId !== e.pointerId || disabled || isRemovingBg) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const safeW = Math.max(80, rect.width);
    const safeH = Math.max(80, rect.height);

    // ドラッグ方向に合わせてフレーム内の衣類位置を直感的にパン移動
    const deltaX = (e.clientX - st.startX) / (safeW * cropParams.zoom);
    const deltaY = (e.clientY - st.startY) / (safeH * cropParams.zoom);

    onChangeCropParams({
      ...cropParams,
      centerX: clamp01(st.initialCenterX - deltaX),
      centerY: clamp01(st.initialCenterY - deltaY),
    });
  };

  const handlePointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (st && st.pointerId === e.pointerId) {
      dragStateRef.current = null;
    }
  };

  const stageAspectClass =
    cropParams.aspect === '1:1'
      ? 'is-aspect-square'
      : cropParams.aspect === 'original'
        ? 'is-aspect-original'
        : 'is-aspect-portrait';

  return (
    <div className={`photo-studio-panel ${compact ? 'is-compact' : ''}`}>
      {/* プレビューステージ（ドラッグで切り抜き位置調整対応） */}
      <div
        className={`photo-studio-stage ${stageAspectClass} ${
          hasBgRemoved ? 'is-checkerboard' : ''
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        title="ドラッグして切り抜き位置を微調整できます"
      >
        <img
          src={effectivePreview}
          alt="トリミングプレビュー"
          className="photo-studio-preview-img"
          draggable={false}
        />

        <div className="photo-studio-crop-grid-overlay" aria-hidden="true">
          <span className="crop-grid-line is-v1" />
          <span className="crop-grid-line is-v2" />
          <span className="crop-grid-line is-h1" />
          <span className="crop-grid-line is-h2" />
        </div>

        <div className="photo-studio-badges">
          <span className="studio-overlay-pill">
            {cropParams.aspect === 'original' ? '元の比率' : cropParams.aspect} ·{' '}
            {cropParams.zoom.toFixed(2)}x
          </span>
          {hasBgRemoved && (
            <span className="studio-overlay-pill is-accent">背景透過済み</span>
          )}
        </div>
      </div>

      {/* アスペクト比切替 */}
      <div className="studio-control-block">
        <div className="field-label-row">
          <span className="field-label">比率（トリミング枠）</span>
          {isModifiedCrop && (
            <button
              id={`${idPrefix}-reset-crop-btn`}
              type="button"
              className="btn-inline-link"
              onClick={() => onChangeCropParams({ ...DEFAULT_CROP_PARAMS })}
              disabled={disabled || isRemovingBg}
            >
              位置・倍率をリセット
            </button>
          )}
        </div>

        <div
          className="segmented-control"
          role="radiogroup"
          aria-label="トリミング比率"
        >
          {CROP_ASPECT_OPTIONS.map((opt) => {
            const active = cropParams.aspect === opt.value;
            return (
              <button
                key={opt.value}
                id={`${idPrefix}-aspect-${opt.value.replace(':', '-')}`}
                type="button"
                role="radio"
                aria-checked={active}
                className={`segmented-btn ${active ? 'is-active' : ''}`}
                onClick={() => handleAspectSelect(opt.value)}
                disabled={disabled || isRemovingBg}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ズーム & 位置スライダー */}
      <div className="studio-sliders-grid">
        <div className="studio-slider-row">
          <label
            htmlFor={`${idPrefix}-zoom-range`}
            className="studio-slider-label"
          >
            ズーム
          </label>
          <input
            id={`${idPrefix}-zoom-range`}
            type="range"
            min={1}
            max={2.5}
            step={0.05}
            value={cropParams.zoom}
            className="studio-range-input"
            onChange={(e) =>
              onChangeCropParams({
                ...cropParams,
                zoom: Number(e.target.value),
              })
            }
            disabled={disabled || isRemovingBg}
          />
          <span className="studio-slider-val">{cropParams.zoom.toFixed(2)}x</span>
        </div>

        <div className="studio-slider-row">
          <label
            htmlFor={`${idPrefix}-pan-y-range`}
            className="studio-slider-label"
          >
            上下位置
          </label>
          <input
            id={`${idPrefix}-pan-y-range`}
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={cropParams.centerY}
            className="studio-range-input"
            onChange={(e) =>
              onChangeCropParams({
                ...cropParams,
                centerY: Number(e.target.value),
              })
            }
            disabled={disabled || isRemovingBg}
          />
          <span className="studio-slider-val">
            {Math.round(cropParams.centerY * 100)}%
          </span>
        </div>
      </div>

      {/* 任意のオンデマンド背景透過 */}
      <div className="studio-bg-remove-bar">
        <div className="studio-bg-remove-actions">
          <button
            id={`${idPrefix}-bg-remove-btn`}
            type="button"
            className={`btn btn-sm ${
              hasBgRemoved ? 'btn-accent-active' : 'btn-secondary'
            }`}
            onClick={onRunBgRemoval}
            disabled={disabled || isRemovingBg}
          >
            {isRemovingBg ? (
              <>
                <span className="spinner" aria-hidden="true" />
                <span>背景透過中... ({bgElapsedSeconds.toFixed(1)}s)</span>
              </>
            ) : (
              <span>背景透過（任意）</span>
            )}
          </button>

          {hasBgRemoved && !isRemovingBg && (
            <button
              id={`${idPrefix}-bg-revert-btn`}
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onRevertBgRemoval}
              disabled={disabled}
            >
              元画像に戻す
            </button>
          )}
        </div>

        <p className="studio-helper-note">
          自動実行はされません。無地の壁・床で撮影した服の背景を抜きたい場合のみ押してください。
        </p>

        {bgNotice && (
          <div
            className={`studio-inline-notice is-${bgNotice.kind}`}
            role="status"
            aria-live="polite"
          >
            {bgNotice.text}
          </div>
        )}
      </div>
    </div>
  );
}
