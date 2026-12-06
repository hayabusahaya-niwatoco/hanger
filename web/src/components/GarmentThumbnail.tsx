import { useEffect, useState } from 'react';
import { resolveImagePreviewSrc } from '../api/gasClient.ts';
import {
  getCategoryLabel,
  getColorMeta,
} from '../constants/wardrobe.ts';
import { parseCsvTokens } from '../utils/closetFilter.ts';

export interface GarmentThumbnailProps {
  name: string;
  category: string;
  subCategory?: string;
  colors: string;
  thumbFileId?: string;
  imageFileId?: string;
  previewSrc?: string;
  size?: 'card' | 'mini' | 'detail';
}

function renderCategorySilhouette(
  category: string,
  subCategory: string,
  fill: string,
  stroke: string
) {
  const cat = category.trim().toLowerCase();
  const sub = subCategory.trim().toLowerCase();

  if (cat === 'outerwear') {
    return (
      <g stroke={stroke} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M42 26 L54 20 L64 34 L74 20 L86 26 L104 42 L94 56 L84 48 L86 106 L42 106 L44 48 L34 56 L24 42 Z"
          fill={fill}
        />
        <line x1="64" y1="34" x2="64" y2="106" />
        <path d="M54 20 L64 38 L74 20" fill="none" />
      </g>
    );
  }

  if (cat === 'bottoms') {
    if (sub === 'shorts' || sub === 'skirt') {
      return (
        <g stroke={stroke} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M40 28 H88 L94 82 H68 L64 62 L60 82 H34 Z"
            fill={fill}
          />
          <line x1="40" y1="38" x2="88" y2="38" />
        </g>
      );
    }
    return (
      <g stroke={stroke} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M42 22 H86 L92 106 H70 L64 56 L58 106 H36 Z"
          fill={fill}
        />
        <line x1="42" y1="32" x2="86" y2="32" />
      </g>
    );
  }

  if (cat === 'onepiece') {
    return (
      <g stroke={stroke} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M46 22 L56 26 Q64 32 72 26 L82 22 L94 40 L84 48 L78 44 L90 106 H38 L50 44 L44 48 L34 40 Z"
          fill={fill}
        />
        <line x1="50" y1="56" x2="78" y2="56" />
      </g>
    );
  }

  if (cat === 'shoes') {
    return (
      <g stroke={stroke} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M26 78 L32 50 L52 52 L72 66 L96 68 Q106 70 106 80 L106 88 H24 L24 80 Z"
          fill={fill}
        />
        <line x1="24" y1="82" x2="106" y2="82" />
        <line x1="56" y1="56" x2="64" y2="62" />
        <line x1="63" y1="60" x2="71" y2="66" />
      </g>
    );
  }

  if (cat === 'bags') {
    return (
      <g stroke={stroke} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M50 44 V34 C50 25 78 25 78 34 V44"
          fill="none"
        />
        <path d="M34 44 H94 L90 98 H38 Z" fill={fill} />
        <line x1="36" y1="56" x2="92" y2="56" />
      </g>
    );
  }

  if (cat === 'accessories') {
    return (
      <g stroke={stroke} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="38" y="28" width="52" height="58" rx="8" fill={fill} />
        <path d="M58 86 V102 M68 86 V102 M48 86 V98 M78 86 V98" />
        <line x1="38" y1="48" x2="90" y2="48" />
      </g>
    );
  }

  // Default: tops (shirt / t-shirt / knit)
  if (sub === 'shirt') {
    return (
      <g stroke={stroke} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M44 26 L54 20 L64 30 L74 20 L84 26 L104 42 L92 58 L82 50 V102 H46 V50 L36 58 L24 42 Z"
          fill={fill}
        />
        <line x1="64" y1="30" x2="64" y2="102" />
        <path d="M54 20 L60 32 L64 28 L68 32 L74 20" fill="none" />
      </g>
    );
  }

  return (
    <g stroke={stroke} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
      <path
        d="M44 26 L54 22 Q64 30 74 22 L84 26 L104 42 L92 58 L82 50 V100 H46 V50 L36 58 L24 42 Z"
        fill={fill}
      />
    </g>
  );
}

export function GarmentThumbnail({
  name,
  category,
  subCategory = '',
  colors,
  thumbFileId = '',
  imageFileId = '',
  previewSrc = '',
  size = 'card',
}: GarmentThumbnailProps) {
  const effectiveSource =
    previewSrc.trim() || thumbFileId.trim() || imageFileId.trim();
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [effectiveSource]);

  const width = size === 'detail' ? 800 : 600;
  const resolvedUrl = effectiveSource
    ? resolveImagePreviewSrc(effectiveSource, width)
    : '';

  const colorTokens = parseCsvTokens(colors);
  const primaryColor = getColorMeta(colorTokens[0] ?? '');
  const categoryLabel = getCategoryLabel(category);

  if (resolvedUrl && !imgFailed) {
    return (
      <div className={`garment-thumb garment-thumb--${size} has-photo`}>
        <img
          src={resolvedUrl}
          alt={name}
          loading="lazy"
          className="garment-thumb-img"
          onError={() => setImgFailed(true)}
        />
      </div>
    );
  }

  return (
    <div
      className={`garment-thumb garment-thumb--${size} is-placeholder`}
      role="img"
      aria-label={`${name}（${categoryLabel}）のプレースホルダー画像`}
    >
      <svg
        viewBox="0 0 128 128"
        className="garment-placeholder-svg"
        aria-hidden="true"
      >
        {renderCategorySilhouette(
          category,
          subCategory,
          primaryColor.garmentFill,
          primaryColor.garmentStroke
        )}
      </svg>

      {size !== 'mini' && colorTokens.length > 0 && (
        <div className="garment-placeholder-swatches" aria-hidden="true">
          {colorTokens.slice(0, 3).map((token) => {
            const meta = getColorMeta(token);
            return (
              <span
                key={token}
                className="swatch-dot"
                style={{
                  backgroundColor: meta.hex,
                  borderColor: meta.borderHex ?? 'rgba(0,0,0,0.12)',
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
