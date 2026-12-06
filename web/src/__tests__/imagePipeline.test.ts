import { describe, expect, it, vi } from 'vitest';
import { segmentBorderBackgroundRgba } from '../utils/backgroundRemoval.ts';
import {
  clampCropRect,
  computeCropRect,
  computeScaledDimensions,
  encodeCanvasWithFallback,
  PHOTO_MAX_EDGE,
  runOptionalBackgroundRemoval,
  THUMB_MAX_EDGE,
  type CanvasEncoderLike,
} from '../utils/imagePipeline.ts';

describe('web/src/utils/imagePipeline.ts & backgroundRemoval.ts', () => {
  it('scales photo (max 1600px) and thumb (max 600px) proportionally without upscaling small images', () => {
    const landscapePhoto = computeScaledDimensions(4000, 3000, PHOTO_MAX_EDGE);
    expect(landscapePhoto).toEqual({
      width: 1600,
      height: 1200,
      scale: 0.4,
    });

    const landscapeThumb = computeScaledDimensions(4000, 3000, THUMB_MAX_EDGE);
    expect(landscapeThumb).toEqual({
      width: 600,
      height: 450,
      scale: 0.15,
    });

    const portraitPhoto = computeScaledDimensions(2400, 3200, PHOTO_MAX_EDGE);
    expect(portraitPhoto).toEqual({
      width: 1200,
      height: 1600,
      scale: 0.5,
    });

    const smallNoUpscale = computeScaledDimensions(480, 520, PHOTO_MAX_EDGE);
    expect(smallNoUpscale).toEqual({
      width: 480,
      height: 520,
      scale: 1,
    });
  });

  it('computes interactive crop rectangles (3:4 portrait, 1:1 square, original) and clamps bounds strictly', () => {
    // 1200x1200 square source cropped to 3:4 portrait default -> 900x1200 centered at x=150
    const portraitCrop = computeCropRect(1200, 1200, {
      aspect: '3:4',
      zoom: 1,
      centerX: 0.5,
      centerY: 0.5,
    });
    expect(portraitCrop).toEqual({
      x: 150,
      y: 0,
      width: 900,
      height: 1200,
    });

    // 1600x1200 landscape cropped to 1:1 square at 2x zoom panned to extreme bottom-right
    const zoomedPanned = computeCropRect(1600, 1200, {
      aspect: '1:1',
      zoom: 2,
      centerX: 1.5, // out-of-range pan should clamp inside source bounds
      centerY: 1.5,
    });
    expect(zoomedPanned).toEqual({
      x: 1000,
      y: 600,
      width: 600,
      height: 600,
    });

    // Original aspect keeps full frame at zoom 1
    const orig = computeCropRect(1500, 1000, { aspect: 'original', zoom: 1 });
    expect(orig).toEqual({
      x: 0,
      y: 0,
      width: 1500,
      height: 1000,
    });

    // Explicit clampCropRect test
    expect(
      clampCropRect({ x: -50, y: 950, width: 400, height: 300 }, 1000, 1000)
    ).toEqual({
      x: 0,
      y: 700,
      width: 400,
      height: 300,
    });
  });

  it('encodes WebP primarily and automatically falls back to JPEG when WebP is unsupported', () => {
    const webpCanvas: CanvasEncoderLike = {
      width: 1200,
      height: 1600,
      toDataURL: (type) =>
        type === 'image/webp'
          ? 'data:image/webp;base64,UklGRh4AAABXRUJQ'
          : 'data:image/png;base64,iVBORw0KGgo=',
    };

    const primary = encodeCanvasWithFallback(webpCanvas, {
      webpQuality: 0.85,
      filenameStem: 'oxford shirt',
      suffix: 'photo',
    });
    expect(primary.mimeType).toBe('image/webp');
    expect(primary.extension).toBe('webp');
    expect(primary.usedFallback).toBe(false);
    expect(primary.filename).toBe('oxford_shirt_photo.webp');
    expect(primary.base64Data).toBe('UklGRh4AAABXRUJQ');

    // Runtime without WebP encoding support returns PNG when 'image/webp' is requested
    const whiteBackedMock = vi.fn(
      (): CanvasEncoderLike => ({
        width: 450,
        height: 600,
        toDataURL: () => 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      })
    );
    const noWebpCanvas: CanvasEncoderLike = {
      width: 450,
      height: 600,
      toDataURL: () => 'data:image/png;base64,iVBORw0KGgo=',
    };

    const fallback = encodeCanvasWithFallback(noWebpCanvas, {
      webpQuality: 0.8,
      createWhiteBackedCanvas: whiteBackedMock,
      filenameStem: 'oxford shirt',
      suffix: 'thumb',
    });
    expect(whiteBackedMock).toHaveBeenCalledTimes(1);
    expect(fallback.mimeType).toBe('image/jpeg');
    expect(fallback.extension).toBe('jpg');
    expect(fallback.usedFallback).toBe(true);
    expect(fallback.filename).toBe('oxford_shirt_thumb.jpg');
    expect(fallback.base64Data).toBe('/9j/4AAQSkZJRg==');
  });

  it('segments uniform outer studio background while preserving interior garment details', () => {
    const width = 20;
    const height = 20;
    const rgba = new Uint8ClampedArray(width * height * 4);

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const idx = (y * width + x) * 4;
        const isGarment = x >= 5 && x < 15 && y >= 4 && y < 16;
        const isInteriorWhiteButton = x === 10 && y === 10;

        if (isInteriorWhiteButton) {
          // Interior white button same color as outer wall -> must NOT be erased!
          rgba[idx] = 244;
          rgba[idx + 1] = 245;
          rgba[idx + 2] = 247;
          rgba[idx + 3] = 255;
        } else if (isGarment) {
          // Navy jacket body
          rgba[idx] = 30;
          rgba[idx + 1] = 58;
          rgba[idx + 2] = 95;
          rgba[idx + 3] = 255;
        } else {
          // Light studio wall background
          rgba[idx] = 244;
          rgba[idx + 1] = 245;
          rgba[idx + 2] = 247;
          rgba[idx + 3] = 255;
        }
      }
    }

    const result = segmentBorderBackgroundRgba(rgba, width, height);
    expect(result.separated).toBe(true);
    expect(result.removedRatio).toBeGreaterThan(0.5);
    // Outer corner pixel is transparent
    expect(result.outputRgba[3]).toBe(0);
    // Interior white button at (10, 10) remains opaque
    const buttonAlpha = result.outputRgba[(10 * width + 10) * 4 + 3];
    expect(buttonAlpha).toBe(255);
  });

  it('enforces strict graceful fallback on optional background removal failure or timeout', async () => {
    const okOutcome = await runOptionalBackgroundRemoval(
      'data:image/png;base64,AAAA',
      {
        loaderOverride: async () => ({
          removeBackgroundDataUrl: async () => ({
            separated: true,
            dataUrl: 'data:image/png;base64,TRANSPARENT',
            width: 600,
            height: 800,
            removedRatio: 0.42,
          }),
        }),
      }
    );
    expect(okOutcome).toEqual({
      ok: true,
      previewDataUrl: 'data:image/png;base64,TRANSPARENT',
      width: 600,
      height: 800,
      removedRatio: 0.42,
    });

    const throwOutcome = await runOptionalBackgroundRemoval(
      'data:image/png;base64,AAAA',
      {
        loaderOverride: async () => {
          throw new Error('WASM OOM');
        },
      }
    );
    expect(throwOutcome.ok).toBe(false);
    if (!throwOutcome.ok) {
      expect(throwOutcome.reason).toBe('error');
      expect(throwOutcome.message).toContain('このまま登録できます');
    }

    const timeoutOutcome = await runOptionalBackgroundRemoval(
      'data:image/png;base64,AAAA',
      {
        timeoutMs: 25,
        loaderOverride: () =>
          new Promise((resolve) => {
            setTimeout(() => {
              resolve({
                removeBackgroundDataUrl: async () => ({
                  separated: true,
                  dataUrl: 'data:image/png;base64,LATE',
                  width: 100,
                  height: 100,
                  removedRatio: 0.3,
                }),
              });
            }, 300);
          }),
      }
    );
    expect(timeoutOutcome.ok).toBe(false);
    if (!timeoutOutcome.ok) {
      expect(timeoutOutcome.reason).toBe('timeout');
      expect(timeoutOutcome.message).toContain('タイムアウト');
    }
  });
});
