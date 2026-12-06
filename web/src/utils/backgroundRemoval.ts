/**
 * Lazy-loaded client-side garment background removal utility.
 *
 * 初回ロード時のバンドル肥大化を防ぐため、`imagePipeline.ts` から動的 `import()` で
 * ユーザーが「背景透過（任意）」ボタンを押した時のみオンデマンド読み込みされる。
 */

export interface PixelSegmentationResult {
  outputRgba: Uint8ClampedArray;
  removedRatio: number;
  separated: boolean;
}

interface RgbSample {
  r: number;
  g: number;
  b: number;
}

function colorDistanceWeighted(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  // 人間の視覚感度に近い重み付き RGB 距離
  return Math.sqrt(0.3 * dr * dr + 0.59 * dg * dg + 0.11 * db * db);
}

function extractBorderPalette(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): RgbSample[] {
  const rawSamples: RgbSample[] = [];
  const stepX = Math.max(1, Math.floor(width / 32));
  const stepY = Math.max(1, Math.floor(height / 32));

  const pushPixel = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    if (rgba[idx + 3] < 128) return;
    rawSamples.push({
      r: rgba[idx],
      g: rgba[idx + 1],
      b: rgba[idx + 2],
    });
  };

  for (let x = 0; x < width; x += stepX) {
    pushPixel(x, 0);
    if (height > 1) pushPixel(x, height - 1);
  }
  for (let y = 0; y < height; y += stepY) {
    pushPixel(0, y);
    if (width > 1) pushPixel(width - 1, y);
  }

  if (rawSamples.length === 0) {
    return [{ r: 245, g: 245, b: 245 }];
  }

  // 代表的な外周背景色を最大 6 クラスタに集約（壁や床の照明グラデーションに対応）
  const clusters: Array<{ r: number; g: number; b: number; count: number }> = [];
  const clusterRadius = 24;

  for (const s of rawSamples) {
    let matched = false;
    for (const c of clusters) {
      if (colorDistanceWeighted(s.r, s.g, s.b, c.r, c.g, c.b) <= clusterRadius) {
        const nextCount = c.count + 1;
        c.r = (c.r * c.count + s.r) / nextCount;
        c.g = (c.g * c.count + s.g) / nextCount;
        c.b = (c.b * c.count + s.b) / nextCount;
        c.count = nextCount;
        matched = true;
        break;
      }
    }
    if (!matched && clusters.length < 8) {
      clusters.push({ r: s.r, g: s.g, b: s.b, count: 1 });
    }
  }

  clusters.sort((a, b) => b.count - a.count);
  const minClusterCount = Math.max(2, Math.floor(rawSamples.length * 0.08));
  const dominant = clusters
    .filter((c) => c.count >= minClusterCount)
    .slice(0, 5)
    .map((c) => ({ r: Math.round(c.r), g: Math.round(c.g), b: Math.round(c.b) }));

  return dominant.length > 0
    ? dominant
    : [{ r: Math.round(clusters[0].r), g: Math.round(clusters[0].g), b: Math.round(clusters[0].b) }];
}

/**
 * 外周連結フラッドフィル＋境界ソフトフェザーによる衣類背景透過（純粋ピクセル処理）
 *
 * - 外周から繋がっている背景領域のみを透過するため、服の内部にある白ボタンやロゴは保護される。
 * - 背景と被写体の分離が不十分な場合（複雑な背景や同系色背景）は `separated: false` を返し、
 *   呼び出し側で元画像への安全なフォールバックを行う。
 */
export function segmentBorderBackgroundRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): PixelSegmentationResult {
  const totalPixels = width * height;
  if (totalPixels <= 0 || rgba.length < totalPixels * 4) {
    return {
      outputRgba: new Uint8ClampedArray(rgba),
      removedRatio: 0,
      separated: false,
    };
  }

  // 既に十分な透過領域を持つ画像（透過済み PNG/SVG 等）はそのまま保持
  let preTransparent = 0;
  for (let i = 0; i < totalPixels; i += 1) {
    if (rgba[i * 4 + 3] < 40) {
      preTransparent += 1;
    }
  }
  if (preTransparent / totalPixels >= 0.08) {
    return {
      outputRgba: new Uint8ClampedArray(rgba),
      removedRatio: preTransparent / totalPixels,
      separated: true,
    };
  }

  const palette = extractBorderPalette(rgba, width, height);
  const hardThreshold = 30;
  const softFeatherLimit = 44;

  const minDistField = new Float32Array(totalPixels);
  for (let p = 0; p < totalPixels; p += 1) {
    const base = p * 4;
    const r = rgba[base];
    const g = rgba[base + 1];
    const b = rgba[base + 2];
    let best = Infinity;
    for (let k = 0; k < palette.length; k += 1) {
      const c = palette[k];
      const d = colorDistanceWeighted(r, g, b, c.r, c.g, c.b);
      if (d < best) best = d;
    }
    minDistField[p] = best;
  }

  // 外周ピクセルをシードとして連結背景のみ BFS で抽出
  const visitedBg = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  let head = 0;
  let tail = 0;

  const trySeed = (x: number, y: number) => {
    const idx = y * width + x;
    if (visitedBg[idx] === 0 && minDistField[idx] <= hardThreshold) {
      visitedBg[idx] = 1;
      queue[tail] = idx;
      tail += 1;
    }
  };

  for (let x = 0; x < width; x += 1) {
    trySeed(x, 0);
    if (height > 1) trySeed(x, height - 1);
  }
  for (let y = 1; y < height - 1; y += 1) {
    trySeed(0, y);
    if (width > 1) trySeed(width - 1, y);
  }

  while (head < tail) {
    const curr = queue[head];
    head += 1;
    const cx = curr % width;
    const cy = (curr - cx) / width;

    if (cx > 0) {
      const left = curr - 1;
      if (visitedBg[left] === 0 && minDistField[left] <= hardThreshold) {
        visitedBg[left] = 1;
        queue[tail] = left;
        tail += 1;
      }
    }
    if (cx + 1 < width) {
      const right = curr + 1;
      if (visitedBg[right] === 0 && minDistField[right] <= hardThreshold) {
        visitedBg[right] = 1;
        queue[tail] = right;
        tail += 1;
      }
    }
    if (cy > 0) {
      const up = curr - width;
      if (visitedBg[up] === 0 && minDistField[up] <= hardThreshold) {
        visitedBg[up] = 1;
        queue[tail] = up;
        tail += 1;
      }
    }
    if (cy + 1 < height) {
      const down = curr + width;
      if (visitedBg[down] === 0 && minDistField[down] <= hardThreshold) {
        visitedBg[down] = 1;
        queue[tail] = down;
        tail += 1;
      }
    }
  }

  const removedCount = tail;
  const removedRatio = removedCount / totalPixels;

  // 背景がほとんど抜けない（< 5%）、または服本体まで消えてしまう（> 93%）場合は安全のため不適用とする
  if (removedRatio < 0.05 || removedRatio > 0.93) {
    return {
      outputRgba: new Uint8ClampedArray(rgba),
      removedRatio,
      separated: false,
    };
  }

  const out = new Uint8ClampedArray(rgba);
  for (let p = 0; p < totalPixels; p += 1) {
    if (visitedBg[p] === 1) {
      out[p * 4 + 3] = 0;
      continue;
    }

    // 背景に隣接するエッジピクセルにソフトなアルファ境界を適用
    const x = p % width;
    const y = (p - x) / width;
    const touchesBg =
      (x > 0 && visitedBg[p - 1] === 1) ||
      (x + 1 < width && visitedBg[p + 1] === 1) ||
      (y > 0 && visitedBg[p - width] === 1) ||
      (y + 1 < height && visitedBg[p + width] === 1);

    if (touchesBg && minDistField[p] < softFeatherLimit) {
      const t = Math.max(
        0.18,
        Math.min(1, (minDistField[p] - hardThreshold) / (softFeatherLimit - hardThreshold))
      );
      out[p * 4 + 3] = Math.round(out[p * 4 + 3] * t);
    }
  }

  return {
    outputRgba: out,
    removedRatio,
    separated: true,
  };
}

/**
 * ブラウザ上のプレビュー画像 URL に対して背景透過を実行し、透過 PNG Data URL を返す
 */
export async function removeBackgroundDataUrl(
  previewDataUrl: string
): Promise<{
  separated: boolean;
  dataUrl: string;
  width: number;
  height: number;
  removedRatio: number;
}> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('この実行環境は Canvas 画像処理に対応していません。');
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('背景透過用の画像読み込みに失敗しました。'));
    el.src = previewDataUrl;
  });

  const width = Math.max(1, img.naturalWidth || img.width);
  const height = Math.max(1, img.naturalHeight || img.height);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D コンテキストを初期化できませんでした。');
  }

  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const imageData = ctx.getImageData(0, 0, width, height);
  const seg = segmentBorderBackgroundRgba(imageData.data, width, height);

  if (!seg.separated) {
    return {
      separated: false,
      dataUrl: previewDataUrl,
      width,
      height,
      removedRatio: seg.removedRatio,
    };
  }

  const outData = new ImageData(
    new Uint8ClampedArray(seg.outputRgba),
    width,
    height
  );
  ctx.putImageData(outData, 0, 0);

  return {
    separated: true,
    dataUrl: canvas.toDataURL('image/png'),
    width,
    height,
    removedRatio: seg.removedRatio,
  };
}
