import type { StorageType } from '../types/models.ts';

export interface StorageTypeMeta {
  value: StorageType;
  label: string;
  shortLabel: string;
  description: string;
}

export const STORAGE_TYPE_ORDER: readonly StorageType[] = [
  'hanger',
  'case',
  'seasonal_box',
] as const;

export const STORAGE_TYPE_META: Record<StorageType, StorageTypeMeta> = {
  hanger: {
    value: 'hanger',
    label: 'ハンガー',
    shortLabel: 'ハンガー',
    description: 'クローゼットポール・ラック掛け収納',
  },
  case: {
    value: 'case',
    label: '衣装ケース',
    shortLabel: '衣装ケース',
    description: '引き出し・チェスト・棚収納',
  },
  seasonal_box: {
    value: 'seasonal_box',
    label: '衣替えクリアケース',
    shortLabel: '衣替えクリアケース',
    description: 'オフシーズン衣類の保管ボックス',
  },
};

export function getStorageTypeLabel(storageType: StorageType): string {
  return STORAGE_TYPE_META[storageType]?.label ?? storageType;
}

export interface SubCategoryOption {
  value: string;
  label: string;
}

export interface CategoryOption {
  value: string;
  label: string;
  subCategories: readonly SubCategoryOption[];
}

export const CATEGORY_OPTIONS: readonly CategoryOption[] = [
  {
    value: 'tops',
    label: 'トップス',
    subCategories: [
      { value: 'shirt', label: 'シャツ・ブラウス' },
      { value: 'tshirt', label: 'Tシャツ・カットソー' },
      { value: 'knit', label: 'ニット・セーター' },
      { value: 'cardigan', label: 'カーディガン' },
      { value: 'sweat', label: 'スウェット・パーカー' },
      { value: 'polo', label: 'ポロシャツ' },
    ],
  },
  {
    value: 'outerwear',
    label: 'アウター',
    subCategories: [
      { value: 'coat', label: 'コート' },
      { value: 'jacket', label: 'ジャケット・ブレザー' },
      { value: 'blouson', label: 'ブルゾン' },
      { value: 'down', label: 'ダウン・中綿' },
    ],
  },
  {
    value: 'bottoms',
    label: 'ボトムス',
    subCategories: [
      { value: 'slacks', label: 'スラックス' },
      { value: 'denim', label: 'デニム' },
      { value: 'chino', label: 'チノ・カジュアルパンツ' },
      { value: 'wide_pants', label: 'ワイドパンツ' },
      { value: 'shorts', label: 'ショートパンツ' },
      { value: 'skirt', label: 'スカート' },
    ],
  },
  {
    value: 'onepiece',
    label: 'ワンピース・セットアップ',
    subCategories: [
      { value: 'onepiece', label: 'ワンピース' },
      { value: 'setup', label: 'セットアップ' },
      { value: 'allinone', label: 'オールインワン' },
    ],
  },
  {
    value: 'shoes',
    label: 'シューズ',
    subCategories: [
      { value: 'sneakers', label: 'スニーカー' },
      { value: 'leather_shoes', label: '革靴・ローファー' },
      { value: 'boots', label: 'ブーツ' },
      { value: 'sandals', label: 'サンダル' },
    ],
  },
  {
    value: 'bags',
    label: 'バッグ',
    subCategories: [
      { value: 'tote', label: 'トートバッグ' },
      { value: 'backpack', label: 'バックパック' },
      { value: 'shoulder', label: 'ショルダーバッグ' },
      { value: 'handbag', label: 'ハンドバッグ' },
    ],
  },
  {
    value: 'accessories',
    label: '小物・アクセサリー',
    subCategories: [
      { value: 'scarf', label: 'マフラー・ストール' },
      { value: 'belt', label: 'ベルト' },
      { value: 'hat', label: '帽子・キャップ' },
      { value: 'eyewear', label: 'メガネ・サングラス' },
      { value: 'watch', label: '時計・ジュエリー' },
    ],
  },
] as const;

const CATEGORY_LABEL_MAP = new Map<string, string>(
  CATEGORY_OPTIONS.map((c) => [c.value, c.label])
);

const SUB_CATEGORY_LABEL_MAP = new Map<string, string>(
  CATEGORY_OPTIONS.flatMap((c) => c.subCategories.map((s) => [s.value, s.label]))
);

export function getCategoryLabel(category: string): string {
  const key = category.trim();
  if (!key) return '未分類';
  return CATEGORY_LABEL_MAP.get(key) ?? key;
}

export function getSubCategoryLabel(subCategory: string): string {
  const key = subCategory.trim();
  if (!key) return '';
  return SUB_CATEGORY_LABEL_MAP.get(key) ?? key;
}

export interface ColorOption {
  value: string;
  label: string;
  hex: string;
  borderHex?: string;
  garmentFill: string;
  garmentStroke: string;
}

export const COLOR_OPTIONS: readonly ColorOption[] = [
  {
    value: 'white',
    label: 'ホワイト',
    hex: '#ffffff',
    borderHex: '#cbd5e1',
    garmentFill: '#ffffff',
    garmentStroke: '#64748b',
  },
  {
    value: 'black',
    label: 'ブラック',
    hex: '#1f2328',
    garmentFill: '#2b3036',
    garmentStroke: '#111418',
  },
  {
    value: 'gray',
    label: 'グレー',
    hex: '#94a3b8',
    garmentFill: '#cbd5e1',
    garmentStroke: '#475569',
  },
  {
    value: 'charcoal',
    label: 'チャコール',
    hex: '#475569',
    garmentFill: '#64748b',
    garmentStroke: '#1e293b',
  },
  {
    value: 'navy',
    label: 'ネイビー',
    hex: '#1e3a5f',
    garmentFill: '#2c4c78',
    garmentStroke: '#152844',
  },
  {
    value: 'blue',
    label: 'ブルー',
    hex: '#2563eb',
    garmentFill: '#60a5fa',
    garmentStroke: '#1d4ed8',
  },
  {
    value: 'sax',
    label: 'サックス',
    hex: '#7dd3fc',
    borderHex: '#38bdf8',
    garmentFill: '#bae6fd',
    garmentStroke: '#0284c7',
  },
  {
    value: 'beige',
    label: 'ベージュ',
    hex: '#d6c2a5',
    borderHex: '#bfa582',
    garmentFill: '#e7d8c1',
    garmentStroke: '#786246',
  },
  {
    value: 'brown',
    label: 'ブラウン',
    hex: '#784b2a',
    garmentFill: '#9a6540',
    garmentStroke: '#4d2e18',
  },
  {
    value: 'olive',
    label: 'オリーブ',
    hex: '#5d6b4d',
    garmentFill: '#7c8b69',
    garmentStroke: '#3d4731',
  },
  {
    value: 'green',
    label: 'グリーン',
    hex: '#2e7d52',
    garmentFill: '#52a376',
    garmentStroke: '#1f5738',
  },
  {
    value: 'red',
    label: 'レッド',
    hex: '#b83232',
    garmentFill: '#dc5b5b',
    garmentStroke: '#7f1d1d',
  },
  {
    value: 'yellow',
    label: 'イエロー',
    hex: '#d4a017',
    garmentFill: '#f3c84b',
    garmentStroke: '#855f06',
  },
  {
    value: 'pink',
    label: 'ピンク',
    hex: '#e695a8',
    garmentFill: '#f5bdc9',
    garmentStroke: '#9d435b',
  },
] as const;

const COLOR_OPTION_MAP = new Map<string, ColorOption>(
  COLOR_OPTIONS.map((c) => [c.value, c])
);

export function getColorMeta(colorToken: string): ColorOption {
  const key = colorToken.trim().toLowerCase();
  const known = COLOR_OPTION_MAP.get(key);
  if (known) return known;
  return {
    value: colorToken.trim(),
    label: colorToken.trim() || '未設定',
    hex: '#cbd5e1',
    borderHex: '#94a3b8',
    garmentFill: '#e2e8f0',
    garmentStroke: '#64748b',
  };
}

export interface SeasonOption {
  value: string;
  label: string;
}

export const SEASON_OPTIONS: readonly SeasonOption[] = [
  { value: 'spring', label: '春' },
  { value: 'summer', label: '夏' },
  { value: 'autumn', label: '秋' },
  { value: 'winter', label: '冬' },
] as const;

const SEASON_LABEL_MAP = new Map<string, string>(
  SEASON_OPTIONS.map((s) => [s.value, s.label])
);

export function getSeasonLabel(seasonToken: string): string {
  const key = seasonToken.trim().toLowerCase();
  return SEASON_LABEL_MAP.get(key) ?? seasonToken.trim();
}
