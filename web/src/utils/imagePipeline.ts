/**
 * Client-Side Image Processing Pipeline (Step 2)
 *
 * - インタラクティブ・トリミング計算 (`3:4` 縦長既定 / `1:1` 正方形 / `original`)
 * - デュアル WebP 圧縮 (`photo`: 長辺最大 1600px @ 0.85, `thumb`: 長辺最大 600px @ 0.80, WebP 非対応時の自動 JPEG フォールバック)
 * - オンデマンド背景透過（動的 `import()` による遅延読み込み＋厳格なグレースフル・フォールバック）
 */

export type CropAspectPreset = '3:4' | '1:1' | 'original';

export interface CropAspectOption {
  value: CropAspectPreset;
  label: string;
}

export const CROP_ASPECT_OPTIONS: readonly CropAspectOption[] = [
  { value: '3:4', label: '3:4（縦長・推奨）' },
  { value: '1:1', label: '1:1（正方形）' },
  { value: 'original', label: '元の比率' },
] as const;

export const PHOTO_MAX_EDGE = 1600;
export const PHOTO_WEBP_QUALITY = 0.85;
export const THUMB_MAX_EDGE = 600;
export const THUMB_WEBP_QUALITY = 0.8;
export const JPEG_FALLBACK_QUALITY = 0.85;
export const DEFAULT_BG_REMOVAL_TIMEOUT_MS = 12000;

export interface NormalizedCropParams {
  aspect: CropAspectPreset;
  /** 1.0 (全体フィット) 〜 3.0 (拡大) */
  zoom: number;
  /** トリミング中心 X 座標 (0.0 〜 1.0) */
  centerX: number;
  /** トリミング中心 Y 座標 (0.0 〜 1.0) */
  centerY: number;
}

export const DEFAULT_CROP_PARAMS: NormalizedCropParams = {
  aspect: '3:4',
  zoom: 1,
  centerX: 0.5,
  centerY: 0.5,
};

export interface PixelCropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ScaledDimensions {
  width: number;
  height: number;
  scale: number;
}

export interface EncodedImageAsset {
  dataUrl: string;
  base64Data: string;
  mimeType: 'image/webp' | 'image/jpeg';
  extension: 'webp' | 'jpg';
  width: number;
  height: number;
  byteSize: number;
  usedFallback: boolean;
  filename: string;
}

export interface DualCompressedResult {
  photo: EncodedImageAsset;
  thumb: EncodedImageAsset;
}

export interface CanvasEncoderLike {
  width: number;
  height: number;
  toDataURL: (type?: string, quality?: number) => string;
}

export interface BackgroundRemovalModuleLike {
  removeBackgroundDataUrl: (previewDataUrl: string) => Promise<{
    separated: boolean;
    dataUrl: string;
    width: number;
    height: number;
    removedRatio: number;
  }>;
}

export type BackgroundRemovalOutcome =
  | {
      ok: true;
      previewDataUrl: string;
      width: number;
      height: number;
      removedRatio: number;
    }
  | {
      ok: false;
      reason: 'unsupported' | 'timeout' | 'low_contrast' | 'error';
      message: string;
    };

function clampNumber(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

/**
 * アスペクト比プリセットから幅/高さ比 (`width / height`) を算出する
 */
export function resolveAspectRatio(
  preset: CropAspectPreset,
  sourceWidth: number,
  sourceHeight: number
): number {
  if (preset === '3:4') return 3 / 4;
  if (preset === '1:1') return 1;
  const safeW = Math.max(1, sourceWidth);
  const safeH = Math.max(1, sourceHeight);
  return safeW / safeH;
}

/**
 * 任意のピクセル矩形を元画像サイズ `[0, sourceWidth] x [0, sourceHeight]` 内に厳密クランプする純粋関数
 */
export function clampCropRect(
  rect: PixelCropRect,
  sourceWidth: number,
  sourceHeight: number
): PixelCropRect {
  const maxW = Math.max(1, Math.floor(sourceWidth));
  const maxH = Math.max(1, Math.floor(sourceHeight));

  const width = clampNumber(Math.round(rect.width), 1, maxW);
  const height = clampNumber(Math.round(rect.height), 1, maxH);
  const x = clampNumber(Math.round(rect.x), 0, maxW - width);
  const y = clampNumber(Math.round(rect.y), 0, maxH - height);

  return { x, y, width, height };
}

/**
 * 元画像サイズと正規化トリミングパラメータ (`aspect`, `zoom`, `centerX`, `centerY`) から
 * ピクセル単位の切り抜き領域を計算する純粋関数
 */
export function computeCropRect(
  sourceWidth: number,
  sourceHeight: number,
  params?: Partial<NormalizedCropParams>
): PixelCropRect {
  const safeW = Math.max(1, Math.floor(sourceWidth));
  const safeH = Math.max(1, Math.floor(sourceHeight));

  const aspectPreset: CropAspectPreset = params?.aspect ?? DEFAULT_CROP_PARAMS.aspect;
  const zoom = clampNumber(params?.zoom ?? DEFAULT_CROP_PARAMS.zoom, 1, 3);
  const centerX = clampNumber(params?.centerX ?? DEFAULT_CROP_PARAMS.centerX, 0, 1);
  const centerY = clampNumber(params?.centerY ?? DEFAULT_CROP_PARAMS.centerY, 0, 1);

  const targetRatio = resolveAspectRatio(aspectPreset, safeW, safeH);
  const sourceRatio = safeW / safeH;

  let baseCropW: number;
  let baseCropH: number;
  if (sourceRatio > targetRatio) {
    // 元画像の方が横長 -> 高さを基準にして幅を切り詰める
    baseCropH = safeH;
    baseCropW = safeH * targetRatio;
  } else {
    // 元画像の方が縦長 -> 幅を基準にして高さを切り詰める
    baseCropW = safeW;
    baseCropH = safeW / targetRatio;
  }

  const zoomedW = Math.max(1, Math.round(baseCropW / zoom));
  const zoomedH = Math.max(1, Math.round(baseCropH / zoom));

  const desiredX = Math.round(centerX * safeW - zoomedW / 2);
  const desiredY = Math.round(centerY * safeH - zoomedH / 2);

  return clampCropRect(
    {
      x: desiredX,
      y: desiredY,
      width: zoomedW,
      height: zoomedH,
    },
    safeW,
    safeH
  );
}

/**
 * 長辺上限 (`maxLongestEdge`) に収まるようアスペクト比を維持して縮小サイズを計算する純粋関数。
 * 元画像が上限以下の場合は拡大せず等倍 (`scale = 1`) を返す。
 */
export function computeScaledDimensions(
  width: number,
  height: number,
  maxLongestEdge: number
): ScaledDimensions {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const safeMax = Math.max(1, Math.round(maxLongestEdge));

  const longest = Math.max(safeW, safeH);
  if (longest <= safeMax) {
    return {
      width: safeW,
      height: safeH,
      scale: 1,
    };
  }

  const scale = safeMax / longest;
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
    scale,
  };
}

/**
 * Data URL または生 Base64 文字列から MIME タイプと純粋な Base64 ペイロードを抽出する
 */
export function stripDataUrlPrefix(dataUrlOrBase64: string): {
  mimeType: string;
  base64Data: string;
} {
  const trimmed = dataUrlOrBase64.trim();
  const match = trimmed.match(/^data:([^;]+);base64,([\s\S]+)$/);
  if (match) {
    return {
      mimeType: match[1].trim().toLowerCase(),
      base64Data: match[2].replace(/\s+/g, ''),
    };
  }
  return {
    mimeType: '',
    base64Data: trimmed.replace(/\s+/g, ''),
  };
}

/**
 * Base64 文字列のおおよそのバイトサイズを算出する
 */
export function estimateBase64Bytes(base64Data: string): number {
  const clean = base64Data.trim();
  if (!clean) return 0;
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

/**
 * アップロード用ファイル名のベース文字列をサニタイズする
 */
export function sanitizeFilenameStem(rawName: string): string {
  const withoutExt = rawName.trim().replace(/\.[a-zA-Z0-9]{1,6}$/, '');
  const sanitized = withoutExt
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return sanitized || 'garment';
}

/**
 * ファイルバイト数を人間が読みやすい表記 (`1.8 MB`, `240 KB`) に整形する
 */
export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * WebP エンコードを優先試行し、ランタイムが WebP エンコード非対応の場合は
 * 自動的に JPEG へフォールバックする純粋エンコードアダプタ
 */
export function encodeCanvasWithFallback(
  canvas: CanvasEncoderLike,
  options: {
    webpQuality: number;
    jpegFallbackQuality?: number;
    createWhiteBackedCanvas?: () => CanvasEncoderLike;
    filenameStem: string;
    suffix: 'photo' | 'thumb';
  }
): EncodedImageAsset {
  const stem = sanitizeFilenameStem(options.filenameStem);
  const jpegQuality = options.jpegFallbackQuality ?? JPEG_FALLBACK_QUALITY;

  let webpDataUrl = '';
  try {
    webpDataUrl = canvas.toDataURL('image/webp', options.webpQuality);
  } catch {
    webpDataUrl = '';
  }

  if (webpDataUrl.startsWith('data:image/webp;base64,')) {
    const { base64Data } = stripDataUrlPrefix(webpDataUrl);
    if (base64Data.length > 0) {
      return {
        dataUrl: webpDataUrl,
        base64Data,
        mimeType: 'image/webp',
        extension: 'webp',
        width: canvas.width,
        height: canvas.height,
        byteSize: estimateBase64Bytes(base64Data),
        usedFallback: false,
        filename: `${stem}_${options.suffix}.webp`,
      };
    }
  }

  // WebP 非対応環境（一部旧ブラウザ等）向けの自動 JPEG フォールバック
  const targetCanvas = options.createWhiteBackedCanvas
    ? options.createWhiteBackedCanvas()
    : canvas;
  const jpegDataUrl = targetCanvas.toDataURL('image/jpeg', jpegQuality);
  const { base64Data } = stripDataUrlPrefix(jpegDataUrl);

  return {
    dataUrl: jpegDataUrl,
    base64Data,
    mimeType: 'image/jpeg',
    extension: 'jpg',
    width: targetCanvas.width,
    height: targetCanvas.height,
    byteSize: estimateBase64Bytes(base64Data),
    usedFallback: true,
    filename: `${stem}_${options.suffix}.jpg`,
  };
}

// ============================================================================
// Browser DOM / Canvas Pipeline Functions
// ============================================================================

/**
 * `File` / `Blob` を Data URL として読み込む
 */
export function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof FileReader === 'undefined') {
      reject(new Error('このブラウザは FileReader に対応していません。'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.length > 0) {
        resolve(reader.result);
      } else {
        reject(new Error('画像データの読み込み結果が空でした。'));
      }
    };
    reader.onerror = () => {
      reject(new Error('画像ファイルの読み込みに失敗しました。'));
    };
    reader.readAsDataURL(file);
  });
}

/**
 * 画像 URL / Data URL から `HTMLImageElement` をロードする
 */
export function loadHtmlImage(
  src: string,
  options?: { crossOrigin?: string }
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (typeof Image === 'undefined') {
      reject(new Error('この実行環境は Image 要素に対応していません。'));
      return;
    }
    const img = new Image();
    if (options?.crossOrigin) {
      img.crossOrigin = options.crossOrigin;
    }
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('画像のデコードに失敗しました。対応している画像形式（JPEG / PNG / WebP 等）か確認してください。'));
    img.src = src;
  });
}

function drawRegionToCanvas(
  img: HTMLImageElement,
  cropRect: PixelCropRect,
  destWidth: number,
  destHeight: number,
  backgroundFill?: string
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = destWidth;
  canvas.height = destHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D コンテキストを取得できませんでした。');
  }

  if (backgroundFill) {
    ctx.fillStyle = backgroundFill;
    ctx.fillRect(0, 0, destWidth, destHeight);
  } else {
    ctx.clearRect(0, 0, destWidth, destHeight);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    img,
    cropRect.x,
    cropRect.y,
    cropRect.width,
    cropRect.height,
    0,
    0,
    destWidth,
    destHeight
  );

  return canvas;
}

/**
 * トリミング設定を反映したプレビュー用 Data URL を生成する
 */
export async function renderCroppedPreviewDataUrl(
  sourceDataUrl: string,
  cropParams?: Partial<NormalizedCropParams>,
  maxPreviewEdge = 1200
): Promise<{
  dataUrl: string;
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
  cropRect: PixelCropRect;
}> {
  const img = await loadHtmlImage(sourceDataUrl);
  const sourceWidth = Math.max(1, img.naturalWidth || img.width);
  const sourceHeight = Math.max(1, img.naturalHeight || img.height);

  const cropRect = computeCropRect(sourceWidth, sourceHeight, cropParams);
  const scaled = computeScaledDimensions(
    cropRect.width,
    cropRect.height,
    maxPreviewEdge
  );
  const canvas = drawRegionToCanvas(img, cropRect, scaled.width, scaled.height);

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: scaled.width,
    height: scaled.height,
    sourceWidth,
    sourceHeight,
    cropRect,
  };
}

/**
 * アップロード用のデュアル圧縮画像（`photo`: 最大1600px, `thumb`: 最大600px）を一括生成する。
 * `alreadyCropped: true` の場合（背景透過適用後など）は再トリミングせずそのまま縮小・圧縮する。
 */
export async function generateDualCompressedImages(
  imageDataUrl: string,
  options?: {
    cropParams?: Partial<NormalizedCropParams>;
    alreadyCropped?: boolean;
    filenameStem?: string;
  }
): Promise<DualCompressedResult> {
  const img = await loadHtmlImage(imageDataUrl);
  const sourceWidth = Math.max(1, img.naturalWidth || img.width);
  const sourceHeight = Math.max(1, img.naturalHeight || img.height);

  const cropRect: PixelCropRect = options?.alreadyCropped
    ? { x: 0, y: 0, width: sourceWidth, height: sourceHeight }
    : computeCropRect(sourceWidth, sourceHeight, options?.cropParams);

  const stem = sanitizeFilenameStem(options?.filenameStem || `item_${Date.now()}`);

  const photoDims = computeScaledDimensions(
    cropRect.width,
    cropRect.height,
    PHOTO_MAX_EDGE
  );
  const thumbDims = computeScaledDimensions(
    cropRect.width,
    cropRect.height,
    THUMB_MAX_EDGE
  );

  const photoCanvas = drawRegionToCanvas(
    img,
    cropRect,
    photoDims.width,
    photoDims.height
  );
  const thumbCanvas = drawRegionToCanvas(
    img,
    cropRect,
    thumbDims.width,
    thumbDims.height
  );

  const photo = encodeCanvasWithFallback(photoCanvas, {
    webpQuality: PHOTO_WEBP_QUALITY,
    jpegFallbackQuality: JPEG_FALLBACK_QUALITY,
    createWhiteBackedCanvas: () =>
      drawRegionToCanvas(img, cropRect, photoDims.width, photoDims.height, '#ffffff'),
    filenameStem: stem,
    suffix: 'photo',
  });

  const thumb = encodeCanvasWithFallback(thumbCanvas, {
    webpQuality: THUMB_WEBP_QUALITY,
    jpegFallbackQuality: JPEG_FALLBACK_QUALITY,
    createWhiteBackedCanvas: () =>
      drawRegionToCanvas(img, cropRect, thumbDims.width, thumbDims.height, '#ffffff'),
    filenameStem: stem,
    suffix: 'thumb',
  });

  return { photo, thumb };
}

/**
 * 任意の背景透過処理をオンデマンド（動的 import）で実行し、失敗・タイムアウト・非対応端末でも
 * 例外で画面をブロックせず必ず安全なフォールバック結果を返す。
 */
export async function runOptionalBackgroundRemoval(
  croppedPreviewDataUrl: string,
  options?: {
    timeoutMs?: number;
    loaderOverride?: () => Promise<BackgroundRemovalModuleLike>;
  }
): Promise<BackgroundRemovalOutcome> {
  if (!croppedPreviewDataUrl || !croppedPreviewDataUrl.trim()) {
    return {
      ok: false,
      reason: 'error',
      message: '対象の画像が選択されていません。',
    };
  }

  const timeoutMs = options?.timeoutMs ?? DEFAULT_BG_REMOVAL_TIMEOUT_MS;
  const loadModule =
    options?.loaderOverride ?? (() => import('./backgroundRemoval.ts'));

  let timerId: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<BackgroundRemovalOutcome>((resolve) => {
    timerId = globalThis.setTimeout(() => {
      resolve({
        ok: false,
        reason: 'timeout',
        message:
          '背景透過がタイムアウトしました。トリミング済みの元画像をそのまま使用して登録を続けられます。',
      });
    }, timeoutMs);
  });

  const workPromise = (async (): Promise<BackgroundRemovalOutcome> => {
    try {
      const mod = await loadModule();
      if (!mod || typeof mod.removeBackgroundDataUrl !== 'function') {
        return {
          ok: false,
          reason: 'unsupported',
          message:
            'この端末では背景透過モジュールを利用できません。トリミング済みの画像をそのまま使用します。',
        };
      }

      const res = await mod.removeBackgroundDataUrl(croppedPreviewDataUrl);
      if (!res.separated) {
        return {
          ok: false,
          reason: 'low_contrast',
          message:
            '背景と衣類の境界が複雑なため自動透過をスキップしました。トリミング済みの元画像をそのまま使用できます。',
        };
      }

      return {
        ok: true,
        previewDataUrl: res.dataUrl,
        width: res.width,
        height: res.height,
        removedRatio: res.removedRatio,
      };
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      const isUnsupported =
        rawMsg.includes('対応していません') || rawMsg.includes('Canvas');
      return {
        ok: false,
        reason: isUnsupported ? 'unsupported' : 'error',
        message: isUnsupported
          ? 'お使いの環境では背景透過がサポートされていません。トリミング済み画像のまま登録できます。'
          : '背景透過の処理中にエラーが発生したため、トリミング済みの元画像を維持しました。このまま登録できます。',
      };
    }
  })();

  try {
    return await Promise.race([workPromise, timeoutPromise]);
  } finally {
    if (timerId !== undefined) {
      globalThis.clearTimeout(timerId);
    }
  }
}
