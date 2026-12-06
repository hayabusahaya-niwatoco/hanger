import type {
  AnalyzeImageData,
  InboxFile,
  Item,
  Location,
} from '../types/models.ts';

export const DEMO_STORAGE_KEYS = {
  ENABLED: 'hanger.demoMode',
  ITEMS: 'hanger.demo.items.v1',
  LOCATIONS: 'hanger.demo.locations.v1',
  IMPORTED_INBOX_IDS: 'hanger.demo.importedInboxIds.v1',
} as const;

export const INITIAL_DEMO_LOCATIONS: readonly Location[] = [
  {
    id: 'demo-loc-hanger-left',
    storage_type: 'hanger',
    box_name: 'メインクローゼット左',
    memo: '通勤・オン用シャツ、ジャケット類（木製ハンガー統一）',
    updated_at: '2026-11-20T09:00:00.000Z',
  },
  {
    id: 'demo-loc-hanger-right',
    storage_type: 'hanger',
    box_name: 'メインクローゼット右',
    memo: 'アウター・スラックス・デニム掛け',
    updated_at: '2026-11-22T09:00:00.000Z',
  },
  {
    id: 'demo-loc-case-1',
    storage_type: 'case',
    box_name: 'チェスト1段目',
    memo: 'Tシャツ・カットソー（縦畳み仕切り収納）',
    updated_at: '2026-11-18T12:00:00.000Z',
  },
  {
    id: 'demo-loc-case-2',
    storage_type: 'case',
    box_name: 'チェスト2段目',
    memo: 'ハイゲージニット・スウェット・カーディガン',
    updated_at: '2026-11-25T12:00:00.000Z',
  },
  {
    id: 'demo-loc-case-entrance',
    storage_type: 'case',
    box_name: '玄関シューズ＆バッグ棚',
    memo: '一軍スニーカー・革靴・デイリーバッグ',
    updated_at: '2026-11-26T08:00:00.000Z',
  },
  {
    id: 'demo-loc-seasonal-winter',
    storage_type: 'seasonal_box',
    box_name: 'ベッド下クリアケースA（冬物）',
    memo: '防虫剤交換: 2026/10 · 厚手ダウン・カシミヤマフラー',
    updated_at: '2026-10-15T10:00:00.000Z',
  },
  {
    id: 'demo-loc-seasonal-summer',
    storage_type: 'seasonal_box',
    box_name: 'クローゼット上段ボックスB（夏物）',
    memo: 'リネンシャツ・ショートパンツ類（除湿シート入）',
    updated_at: '2026-10-05T10:00:00.000Z',
  },
  {
    id: 'demo-loc-seasonal-spare',
    storage_type: 'seasonal_box',
    box_name: 'クローゼット上段ボックスC（予備）',
    memo: '来季衣替え用の空きクリアケース',
    updated_at: '2026-10-05T10:30:00.000Z',
  },
];

export const INITIAL_DEMO_ITEMS: readonly Item[] = [
  {
    id: 'demo-item-01',
    name: 'オックスフォード ボタンダウン白シャツ',
    category: 'tops',
    sub_category: 'shirt',
    colors: 'white',
    seasons: 'spring,autumn,winter',
    storage_type: 'hanger',
    storage_box: 'メインクローゼット左',
    brand: 'MUJI',
    size_label: 'M',
    measurements_memo: '着丈73 身幅55 肩幅46 袖丈60',
    material_memo: 'オーガニックコットン100%・洗濯機洗い可',
    image_file_id: '',
    thumb_file_id: '',
    ai_tags_json: '{}',
    status: 'active',
    created_at: '2026-10-01T09:00:00.000Z',
    updated_at: '2026-12-02T11:20:00.000Z',
  },
  {
    id: 'demo-item-02',
    name: 'ウールサージ シングルブレザー',
    category: 'outerwear',
    sub_category: 'jacket',
    colors: 'navy',
    seasons: 'spring,autumn,winter',
    storage_type: 'hanger',
    storage_box: 'メインクローゼット左',
    brand: 'Brooks Brothers',
    size_label: '38S',
    measurements_memo: '着丈72 身幅53 肩幅45',
    material_memo: 'ウール100%・ドライクリーニング',
    image_file_id: '',
    thumb_file_id: '',
    ai_tags_json: '{}',
    status: 'active',
    created_at: '2026-09-20T09:00:00.000Z',
    updated_at: '2026-12-01T14:00:00.000Z',
  },
  {
    id: 'demo-item-03',
    name: 'ブロード ストライプレギュラーカラーシャツ',
    category: 'tops',
    sub_category: 'shirt',
    colors: 'sax,white',
    seasons: 'spring,summer,autumn',
    storage_type: 'hanger',
    storage_box: 'メインクローゼット左',
    brand: 'COMOLI',
    size_label: '2',
    measurements_memo: '着丈77 身幅60 肩幅49',
    material_memo: '綿100% 細番手ブロード',
    image_file_id: '',
    thumb_file_id: '',
    ai_tags_json: '{}',
    status: 'active',
    created_at: '2026-09-12T09:00:00.000Z',
    updated_at: '2026-11-28T08:30:00.000Z',
  },
  {
    id: 'demo-item-04',
    name: '撥水コットンギャバジン ステンカラーコート',
    category: 'outerwear',
    sub_category: 'coat',
    colors: 'beige',
    seasons: 'spring,autumn',
    storage_type: 'hanger',
    storage_box: 'メインクローゼット右',
    brand: 'AURALEE',
    size_label: '3',
    measurements_memo: '着丈112 身幅62 裄丈85',
    material_memo: '綿100% 撥水加工・ライナー着脱可',
    image_file_id: '',
    thumb_file_id: '',
    ai_tags_json: '{}',
    status: 'active',
    created_at: '2026-10-10T10:00:00.000Z',
    updated_at: '2026-11-30T16:15:00.000Z',
  },
  {
    id: 'demo-item-05',
    name: 'センタープレス ウォッシャブルスラックス',
    category: 'bottoms',
    sub_category: 'slacks',
    colors: 'charcoal',
    seasons: 'spring,autumn,winter',
    storage_type: 'hanger',
    storage_box: 'メインクローゼット右',
    brand: 'Theory',
    size_label: '30',
    measurements_memo: 'ウエスト79 股上27 股下72 裾幅18',
    material_memo: 'ウール混ポリエステル・自宅手洗い可',
    image_file_id: '',
    thumb_file_id: '',
    ai_tags_json: '{}',
    status: 'active',
    created_at: '2026-10-02T10:00:00.000Z',
    updated_at: '2026-11-29T10:00:00.000Z',
  },
  {
    id: 'demo-item-06',
    name: 'セルビッジ レギュラーフィットストレートデニム',
    category: 'bottoms',
    sub_category: 'denim',
    colors: 'navy',
    seasons: 'spring,summer,autumn,winter',
    storage_type: 'hanger',
    storage_box: 'メインクローゼット右',
    brand: 'UNIQLO',
    size_label: '31',
    measurements_memo: 'ウエスト80 股下74 裾幅20',
    material_memo: '綿100% カイハラ製セルビッジデニム',
    image_file_id: '',
    thumb_file_id: '',
    ai_tags_json: '{}',
    status: 'active',
    created_at: '2026-08-15T10:00:00.000Z',
    updated_at: '2026-11-24T19:00:00.000Z',
  },
  {
    id: 'demo-item-07',
    name: 'エアリズムコットン オーバーサイズTシャツ',
    category: 'tops',
    sub_category: 'tshirt',
    colors: 'white',
    seasons: 'spring,summer',
    storage_type: 'case',
    storage_box: 'チェスト1段目',
    brand: 'UNIQLO U',
    size_label: 'L',
    measurements_memo: '着丈71 身幅57',
    material_memo: '綿53% ポリエステル30% 複合繊維17%',
    image_file_id: '',
    thumb_file_id: '',
    ai_tags_json: '{}',
    status: 'active',
    created_at: '2026-06-01T08:00:00.000Z',
    updated_at: '2026-11-18T12:10:00.000Z',
  },
  {
    id: 'demo-item-08',
    name: 'コットンロード フレンチバスクシャツ',
    category: 'tops',
    sub_category: 'tshirt',
    colors: 'white,navy',
    seasons: 'spring,autumn',
    storage_type: 'case',
    storage_box: 'チェスト1段目',
    brand: 'ORCIVAL',
    size_label: '4',
    measurements_memo: '着丈68 身幅54 肩幅48',
    material_memo: '綿100% 厚手オープンエンド糸',
    image_file_id: '',
    thumb_file_id: '',
    ai_tags_json: '{}',
    status: 'active',
    created_at: '2026-09-25T08:00:00.000Z',
    updated_at: '2026-11-21T09:45:00.000Z',
  },
  {
    id: 'demo-item-09',
    name: 'エクストラファインメリノ クルーネックセーター',
    category: 'tops',
    sub_category: 'knit',
    colors: 'black',
    seasons: 'autumn,winter',
    storage_type: 'case',
    storage_box: 'チェスト2段目',
    brand: 'UNIQLO',
    size_label: 'L',
    measurements_memo: '着丈68 身幅53',
    material_memo: '極細メリノウール100%（マシンウォッシャブル）',
    image_file_id: '',
    thumb_file_id: '',
    ai_tags_json: '{}',
    status: 'active',
    created_at: '2026-10-20T09:00:00.000Z',
    updated_at: '2026-12-03T08:15:00.000Z',
  },
  {
    id: 'demo-item-10',
    name: 'リバースウィーブ クルーネックスウェット',
    category: 'tops',
    sub_category: 'sweat',
    colors: 'gray',
    seasons: 'spring,autumn,winter',
    storage_type: 'case',
    storage_box: 'チェスト2段目',
    brand: 'Champion',
    size_label: 'M',
    measurements_memo: '着丈66 身幅56',
    material_memo: '綿90% ポリエステル10% 裏起毛',
    image_file_id: '',
    thumb_file_id: '',
    ai_tags_json: '{}',
    status: 'active',
    created_at: '2026-10-18T09:00:00.000Z',
    updated_at: '2026-11-27T20:00:00.000Z',
  },
  {
    id: 'demo-item-11',
    name: 'Made in USA 990v6 スエードスニーカー',
    category: 'shoes',
    sub_category: 'sneakers',
    colors: 'gray',
    seasons: 'spring,summer,autumn,winter',
    storage_type: 'case',
    storage_box: '玄関シューズ＆バッグ棚',
    brand: 'New Balance',
    size_label: '27.0cm (D)',
    measurements_memo: 'アウトソール30.2cm',
    material_memo: 'ピッグスキンスエード×メッシュ（防水スプレー済）',
    image_file_id: '',
    thumb_file_id: '',
    ai_tags_json: '{}',
    status: 'active',
    created_at: '2026-07-10T09:00:00.000Z',
    updated_at: '2026-11-26T08:10:00.000Z',
  },
  {
    id: 'demo-item-12',
    name: 'TANKER 2WAY ヘルメットトートバッグ',
    category: 'bags',
    sub_category: 'tote',
    colors: 'black',
    seasons: 'spring,summer,autumn,winter',
    storage_type: 'case',
    storage_box: '玄関シューズ＆バッグ棚',
    brand: 'PORTER',
    size_label: 'FREE',
    measurements_memo: 'W40 × H41cm（14インチPC収納可）',
    material_memo: 'ナイロンツイル（ポリエステル綿ボンディング）',
    image_file_id: '',
    thumb_file_id: '',
    ai_tags_json: '{}',
    status: 'active',
    created_at: '2026-05-12T09:00:00.000Z',
    updated_at: '2026-11-26T08:05:00.000Z',
  },
  {
    id: 'demo-item-13',
    name: 'ブライドルレザー メッシュベルト',
    category: 'accessories',
    sub_category: 'belt',
    colors: 'brown',
    seasons: 'spring,summer,autumn,winter',
    storage_type: 'case',
    storage_box: '',
    brand: 'Whitehouse Cox',
    size_label: '32',
    measurements_memo: '幅28mm 全長102cm',
    material_memo: 'イングリッシュブライドルレザー',
    image_file_id: '',
    thumb_file_id: '',
    ai_tags_json: '{}',
    status: 'active',
    created_at: '2026-11-01T09:00:00.000Z',
    updated_at: '2026-11-15T09:00:00.000Z',
  },
  {
    id: 'demo-item-14',
    name: 'シームレス 防風ダウンパーカ',
    category: 'outerwear',
    sub_category: 'down',
    colors: 'olive',
    seasons: 'winter',
    storage_type: 'seasonal_box',
    storage_box: 'ベッド下クリアケースA（冬物）',
    brand: 'UNIQLO',
    size_label: 'L',
    measurements_memo: '着丈70 身幅61',
    material_memo: '表地ポリエステル・中綿ダウン90% フェザー10%',
    image_file_id: '',
    thumb_file_id: '',
    ai_tags_json: '{}',
    status: 'active',
    created_at: '2026-01-15T09:00:00.000Z',
    updated_at: '2026-10-15T10:15:00.000Z',
  },
  {
    id: 'demo-item-15',
    name: 'カシミヤ100% タータンチェック大判ストール',
    category: 'accessories',
    sub_category: 'scarf',
    colors: 'brown,beige,red',
    seasons: 'winter',
    storage_type: 'seasonal_box',
    storage_box: 'ベッド下クリアケースA（冬物）',
    brand: 'Johnstons of Elgin',
    size_label: '190×70cm',
    measurements_memo: '全長190cm 幅70cm（フリンジ除く）',
    material_memo: 'カシミヤ100%・ブラッシング保管',
    image_file_id: '',
    thumb_file_id: '',
    ai_tags_json: '{}',
    status: 'active',
    created_at: '2026-01-20T09:00:00.000Z',
    updated_at: '2026-10-15T10:20:00.000Z',
  },
  {
    id: 'demo-item-16',
    name: 'フレンチリネン 半袖オープンカラーシャツ',
    category: 'tops',
    sub_category: 'shirt',
    colors: 'beige',
    seasons: 'summer',
    storage_type: 'seasonal_box',
    storage_box: 'クローゼット上段ボックスB（夏物）',
    brand: 'MUJI',
    size_label: 'L',
    measurements_memo: '着丈72 身幅59',
    material_memo: 'フレンチリネン100%・ネット使用洗濯可',
    image_file_id: '',
    thumb_file_id: '',
    ai_tags_json: '{}',
    status: 'active',
    created_at: '2026-06-15T09:00:00.000Z',
    updated_at: '2026-10-05T10:00:00.000Z',
  },
  {
    id: 'demo-item-17',
    name: 'バギーズ・ショーツ 5インチ',
    category: 'bottoms',
    sub_category: 'shorts',
    colors: 'black',
    seasons: 'summer',
    storage_type: 'seasonal_box',
    storage_box: 'クローゼット上段ボックスB（夏物）',
    brand: 'Patagonia',
    size_label: 'M',
    measurements_memo: 'ウエスト78（ゴム）股下13',
    material_memo: 'リサイクル・ナイロン100% 速乾撥水',
    image_file_id: '',
    thumb_file_id: '',
    ai_tags_json: '{}',
    status: 'active',
    created_at: '2026-07-01T09:00:00.000Z',
    updated_at: '2026-10-05T10:05:00.000Z',
  },
  {
    id: 'demo-item-18-archived',
    name: 'ヴィンテージスリム チノトラウザーズ（手放し済）',
    category: 'bottoms',
    sub_category: 'chino',
    colors: 'beige',
    seasons: 'spring,autumn',
    storage_type: 'case',
    storage_box: 'チェスト2段目',
    brand: 'GAP',
    size_label: '30',
    measurements_memo: 'ウエスト78 股下71',
    material_memo: '綿98% ポリウレタン2%',
    image_file_id: '',
    thumb_file_id: '',
    ai_tags_json: '{}',
    status: 'archived',
    created_at: '2025-11-10T09:00:00.000Z',
    updated_at: '2026-11-01T18:00:00.000Z',
  },
];

export function cloneInitialDemoData(): {
  items: Item[];
  locations: Location[];
} {
  return {
    items: INITIAL_DEMO_ITEMS.map((item) => ({ ...item })),
    locations: INITIAL_DEMO_LOCATIONS.map((loc) => ({ ...loc })),
  };
}

export function readInitialDemoMode(hasSavedGasUrl: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEYS.ENABLED);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  // GAS 未設定の初回起動時はすぐに全画面を検証できるよう既定でデモモードを有効化
  return !hasSavedGasUrl;
}

export function loadDemoStateFromStorage(): {
  items: Item[];
  locations: Location[];
} {
  try {
    const rawItems = window.localStorage.getItem(DEMO_STORAGE_KEYS.ITEMS);
    const rawLocations = window.localStorage.getItem(DEMO_STORAGE_KEYS.LOCATIONS);
    const items = rawItems ? (JSON.parse(rawItems) as Item[]) : null;
    const locations = rawLocations ? (JSON.parse(rawLocations) as Location[]) : null;
    if (Array.isArray(items) && Array.isArray(locations)) {
      return { items, locations };
    }
  } catch {
    // fallback to initial demo data
  }
  return cloneInitialDemoData();
}

export function saveDemoStateToStorage(
  items: readonly Item[],
  locations: readonly Location[]
): void {
  try {
    window.localStorage.setItem(DEMO_STORAGE_KEYS.ITEMS, JSON.stringify(items));
    window.localStorage.setItem(
      DEMO_STORAGE_KEYS.LOCATIONS,
      JSON.stringify(locations)
    );
  } catch {
    // ignore quota or private mode errors
  }
}

export function resetDemoStateInStorage(): {
  items: Item[];
  locations: Location[];
} {
  try {
    window.localStorage.removeItem(DEMO_STORAGE_KEYS.ITEMS);
    window.localStorage.removeItem(DEMO_STORAGE_KEYS.LOCATIONS);
    window.localStorage.removeItem(DEMO_STORAGE_KEYS.IMPORTED_INBOX_IDS);
  } catch {
    // ignore
  }
  return cloneInitialDemoData();
}

export function generateLocalUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// ============================================================================
// Step 2 Demo Mode: Studio Garment SVG Data URLs, Mock Drive Inbox & AI Tagging
// ============================================================================

function encodeSvgToDataUrl(svgMarkup: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup.trim())}`;
}

export function createDemoGarmentPhotoDataUrl(options: {
  silhouette: 'shirt' | 'coat' | 'pants' | 'shoes' | 'bag' | 'cardigan';
  fill: string;
  stroke: string;
  accent?: string;
  backdrop?: string;
}): string {
  const bg = options.backdrop ?? '#f2f4f7';
  const accent = options.accent ?? '#ffffff';
  let bodyPath = '';

  switch (options.silhouette) {
    case 'coat':
      bodyPath = `
        <path d="M180 110 L245 78 L300 165 L355 78 L420 110 L515 205 L460 278 L412 238 L425 690 L175 690 L188 238 L140 278 L85 205 Z" fill="${options.fill}" stroke="${options.stroke}" stroke-width="10" stroke-linejoin="round"/>
        <line x1="300" y1="165" x2="300" y2="690" stroke="${options.stroke}" stroke-width="8"/>
        <circle cx="282" cy="280" r="7" fill="${accent}"/>
        <circle cx="282" cy="370" r="7" fill="${accent}"/>
        <circle cx="282" cy="460" r="7" fill="${accent}"/>
      `;
      break;
    case 'pants':
      bodyPath = `
        <path d="M185 110 H415 L450 690 H332 L300 340 L268 690 H150 Z" fill="${options.fill}" stroke="${options.stroke}" stroke-width="10" stroke-linejoin="round"/>
        <line x1="185" y1="158" x2="415" y2="158" stroke="${options.stroke}" stroke-width="8"/>
        <line x1="255" y1="158" x2="245" y2="290" stroke="${options.stroke}" stroke-width="6"/>
        <line x1="345" y1="158" x2="355" y2="290" stroke="${options.stroke}" stroke-width="6"/>
      `;
      break;
    case 'shoes':
      bodyPath = `
        <path d="M110 510 L150 340 L270 352 L390 432 L495 446 Q530 455 530 505 L530 550 H100 L100 515 Z" fill="${options.fill}" stroke="${options.stroke}" stroke-width="10" stroke-linejoin="round"/>
        <line x1="100" y1="522" x2="530" y2="522" stroke="${accent}" stroke-width="8"/>
        <path d="M245 388 L335 426" stroke="${accent}" stroke-width="8" stroke-linecap="round"/>
      `;
      break;
    case 'bag':
      bodyPath = `
        <path d="M225 250 V175 C225 112 375 112 375 175 V250" fill="none" stroke="${options.stroke}" stroke-width="14" stroke-linecap="round"/>
        <path d="M145 250 H455 L432 630 H168 Z" fill="${options.fill}" stroke="${options.stroke}" stroke-width="10" stroke-linejoin="round"/>
        <rect x="245" y="340" width="110" height="95" rx="12" fill="${accent}" opacity="0.28" stroke="${options.stroke}" stroke-width="6"/>
      `;
      break;
    case 'cardigan':
      bodyPath = `
        <path d="M185 118 L245 90 L300 235 L355 90 L415 118 L515 210 L458 286 L408 242 V650 H192 V242 L142 286 L85 210 Z" fill="${options.fill}" stroke="${options.stroke}" stroke-width="10" stroke-linejoin="round"/>
        <line x1="300" y1="235" x2="300" y2="650" stroke="${options.stroke}" stroke-width="8"/>
        <circle cx="300" cy="310" r="7" fill="${accent}"/>
        <circle cx="300" cy="395" r="7" fill="${accent}"/>
        <circle cx="300" cy="480" r="7" fill="${accent}"/>
      `;
      break;
    case 'shirt':
    default:
      bodyPath = `
        <path d="M185 118 L245 86 L300 148 L355 86 L415 118 L515 210 L456 290 L406 245 V655 H194 V245 L144 290 L85 210 Z" fill="${options.fill}" stroke="${options.stroke}" stroke-width="10" stroke-linejoin="round"/>
        <line x1="300" y1="148" x2="300" y2="655" stroke="${options.stroke}" stroke-width="7"/>
        <path d="M245 86 L278 158 L300 136 L322 158 L355 86" fill="none" stroke="${options.stroke}" stroke-width="8" stroke-linejoin="round"/>
        <circle cx="300" cy="240" r="6" fill="${accent}"/>
        <circle cx="300" cy="330" r="6" fill="${accent}"/>
        <circle cx="300" cy="420" r="6" fill="${accent}"/>
        <circle cx="300" cy="510" r="6" fill="${accent}"/>
      `;
      break;
  }

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800">
      <rect width="600" height="800" fill="${bg}"/>
      <ellipse cx="300" cy="726" rx="148" ry="18" fill="#0f172a" opacity="0.07"/>
      ${bodyPath}
    </svg>
  `;
  return encodeSvgToDataUrl(svg);
}

export interface DemoInboxSampleSpec {
  file: InboxFile;
  suggestion: AnalyzeImageData;
}

export const INITIAL_DEMO_INBOX_SPECS: readonly DemoInboxSampleSpec[] = [
  {
    file: {
      file_id: 'demo-inbox-01',
      name: 'IMG_5105_chambray_work_shirt.jpg',
      mime_type: 'image/jpeg',
      size_bytes: 1842600,
      updated_at: '2026-12-05T15:20:00.000Z',
      thumb_url: createDemoGarmentPhotoDataUrl({
        silhouette: 'shirt',
        fill: '#5b8fd9',
        stroke: '#1e3a8a',
        accent: '#f8fafc',
      }),
    },
    suggestion: {
      name: 'インディゴ シャンブレーワークシャツ',
      category: 'tops',
      sub_category: 'shirt',
      colors: ['blue', 'sax'],
      seasons: ['spring', 'autumn'],
      material_memo: 'コットン100% シャンブレー織り（洗濯機洗い可・推定）',
      confidence_note: '襟形状と霜降り感のある青系織り地からシャンブレーシャツと判定しました（デモAI解析）',
      model: 'gemini-2.5-flash (demo)',
    },
  },
  {
    file: {
      file_id: 'demo-inbox-02',
      name: 'IMG_5104_balmacaan_coat.jpg',
      mime_type: 'image/jpeg',
      size_bytes: 2415000,
      updated_at: '2026-12-05T14:55:00.000Z',
      thumb_url: createDemoGarmentPhotoDataUrl({
        silhouette: 'coat',
        fill: '#29466e',
        stroke: '#13233b',
        accent: '#cbd5e1',
      }),
    },
    suggestion: {
      name: 'ウールギャバジン バルマカーンコート',
      category: 'outerwear',
      sub_category: 'coat',
      colors: ['navy'],
      seasons: ['spring', 'autumn', 'winter'],
      material_memo: 'ウール・コットン混紡ギャバジン（ドライ推奨・推定）',
      confidence_note: '膝丈シルエットと比翼仕立てのフロントからステンカラー／バルマカーンコートと判定しました（デモAI解析）',
      model: 'gemini-2.5-flash (demo)',
    },
  },
  {
    file: {
      file_id: 'demo-inbox-03',
      name: 'IMG_5103_two_tuck_wide_chinos.jpg',
      mime_type: 'image/jpeg',
      size_bytes: 1620400,
      updated_at: '2026-12-05T14:10:00.000Z',
      thumb_url: createDemoGarmentPhotoDataUrl({
        silhouette: 'pants',
        fill: '#dfd0b8',
        stroke: '#786246',
        accent: '#fef3c7',
      }),
    },
    suggestion: {
      name: '2タック ワイドテーパードチノパンツ',
      category: 'bottoms',
      sub_category: 'wide_pants',
      colors: ['beige'],
      seasons: ['spring', 'summer', 'autumn', 'winter'],
      material_memo: 'コットンツイル 100%（通年着用可・推定）',
      confidence_note: '腰回りのタック構造とゆとりのあるワタリ幅からワイドチノと判定しました（デモAI解析）',
      model: 'gemini-2.5-flash (demo)',
    },
  },
  {
    file: {
      file_id: 'demo-inbox-04',
      name: 'IMG_5102_calf_penny_loafers.jpg',
      mime_type: 'image/jpeg',
      size_bytes: 1490800,
      updated_at: '2026-12-05T13:40:00.000Z',
      thumb_url: createDemoGarmentPhotoDataUrl({
        silhouette: 'shoes',
        fill: '#2c3036',
        stroke: '#111418',
        accent: '#94a3b8',
      }),
    },
    suggestion: {
      name: 'ボックスカーフ コインローファー',
      category: 'shoes',
      sub_category: 'leather_shoes',
      colors: ['black'],
      seasons: ['spring', 'summer', 'autumn', 'winter'],
      material_memo: 'スムースカウレザー（定期クリーム保湿推奨・推定）',
      confidence_note: 'サドルストラップ付きのスリッポン形状からコインローファーと判定しました（デモAI解析）',
      model: 'gemini-2.5-flash (demo)',
    },
  },
  {
    file: {
      file_id: 'demo-inbox-05',
      name: 'IMG_5101_canvas_tool_tote.jpg',
      mime_type: 'image/jpeg',
      size_bytes: 1384000,
      updated_at: '2026-12-05T12:30:00.000Z',
      thumb_url: createDemoGarmentPhotoDataUrl({
        silhouette: 'bag',
        fill: '#758564',
        stroke: '#3d4731',
        accent: '#e7d8c1',
      }),
    },
    suggestion: {
      name: 'ヘビーオンス キャンバスツールトート',
      category: 'bags',
      sub_category: 'tote',
      colors: ['olive', 'beige'],
      seasons: ['spring', 'summer', 'autumn', 'winter'],
      material_memo: 'コットン帆布（撥水スプレー推奨・推定）',
      confidence_note: '自立する台形フォルムとフロントポケットからキャンバストートと判定しました（デモAI解析）',
      model: 'gemini-2.5-flash (demo)',
    },
  },
];

export interface DemoSinglePhotoPreset {
  id: string;
  label: string;
  filename: string;
  dataUrl: string;
  suggestion: AnalyzeImageData;
}

export const DEMO_SINGLE_PHOTO_PRESETS: readonly DemoSinglePhotoPreset[] = [
  {
    id: 'preset-sax-shirt',
    label: 'サックスBDシャツ',
    filename: 'sample_sax_oxford_shirt.svg',
    dataUrl: createDemoGarmentPhotoDataUrl({
      silhouette: 'shirt',
      fill: '#bae6fd',
      stroke: '#0369a1',
      accent: '#ffffff',
    }),
    suggestion: {
      name: 'スーピマコットン サックスボタンダウンシャツ',
      category: 'tops',
      sub_category: 'shirt',
      colors: ['sax', 'white'],
      seasons: ['spring', 'summer', 'autumn'],
      material_memo: 'コットン100% オックスフォード（形態安定・推定）',
      confidence_note: '明るいサックスブルーの色調と襟ボタンからBDシャツと判定しました（デモAI解析）',
      model: 'gemini-2.5-flash (demo)',
    },
  },
  {
    id: 'preset-charcoal-cardigan',
    label: 'チャコールカーディガン',
    filename: 'sample_charcoal_cardigan.svg',
    dataUrl: createDemoGarmentPhotoDataUrl({
      silhouette: 'cardigan',
      fill: '#64748b',
      stroke: '#1e293b',
      accent: '#e2e8f0',
    }),
    suggestion: {
      name: 'ハイゲージメリノ Vネックカーディガン',
      category: 'tops',
      sub_category: 'cardigan',
      colors: ['charcoal'],
      seasons: ['spring', 'autumn', 'winter'],
      material_memo: 'エクストラファインメリノウール100%（手洗い可・推定）',
      confidence_note: 'Vネック前開き構造と細番手ニットの質感からカーディガンと判定しました（デモAI解析）',
      model: 'gemini-2.5-flash (demo)',
    },
  },
];

export function readImportedDemoInboxIds(): Set<string> {
  try {
    if (typeof window === 'undefined') return new Set();
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEYS.IMPORTED_INBOX_IDS);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((id): id is string => typeof id === 'string'));
    }
  } catch {
    // ignore storage errors
  }
  return new Set();
}

export function markDemoInboxFileImported(fileId: string): void {
  try {
    if (typeof window === 'undefined') return;
    const current = readImportedDemoInboxIds();
    current.add(fileId);
    window.localStorage.setItem(
      DEMO_STORAGE_KEYS.IMPORTED_INBOX_IDS,
      JSON.stringify([...current])
    );
  } catch {
    // ignore storage errors
  }
}

export function loadPendingDemoInboxFiles(): InboxFile[] {
  const imported = readImportedDemoInboxIds();
  return INITIAL_DEMO_INBOX_SPECS.filter((s) => !imported.has(s.file.file_id)).map(
    (s) => ({ ...s.file })
  );
}

/**
 * デモモード時のオンデマンド AI タグ抽出シミュレーション
 */
export function resolveDemoAiSuggestion(params: {
  fileId?: string;
  filename?: string;
}): AnalyzeImageData {
  if (params.fileId) {
    const inboxHit = INITIAL_DEMO_INBOX_SPECS.find(
      (s) => s.file.file_id === params.fileId
    );
    if (inboxHit) {
      return {
        ...inboxHit.suggestion,
        colors: [...inboxHit.suggestion.colors],
        seasons: [...inboxHit.suggestion.seasons],
      };
    }
  }

  const lowerName = (params.filename ?? '').toLowerCase();
  const presetHit = DEMO_SINGLE_PHOTO_PRESETS.find(
    (p) => p.filename.toLowerCase() === lowerName
  );
  if (presetHit) {
    return {
      ...presetHit.suggestion,
      colors: [...presetHit.suggestion.colors],
      seasons: [...presetHit.suggestion.seasons],
    };
  }

  if (lowerName.includes('coat') || lowerName.includes('jacket') || lowerName.includes('コート')) {
    return {
      name: '撥水ツイル ステンカラーコート',
      category: 'outerwear',
      sub_category: 'coat',
      colors: ['beige'],
      seasons: ['spring', 'autumn'],
      material_memo: 'コットンポリエステル混紡（撥水加工・推定）',
      confidence_note: 'アップロード画像のシルエットからアウター（コート）として自動提案しました（デモモード）',
      model: 'gemini-2.5-flash (demo)',
    };
  }

  if (
    lowerName.includes('denim') ||
    lowerName.includes('pants') ||
    lowerName.includes('slacks') ||
    lowerName.includes('chino')
  ) {
    return {
      name: 'センタープレス テーパードスラックス',
      category: 'bottoms',
      sub_category: 'slacks',
      colors: ['navy'],
      seasons: ['spring', 'autumn', 'winter'],
      material_memo: 'ウォッシャブルウール混（自宅洗濯可・推定）',
      confidence_note: 'ボトムス画像として自動タグ候補を生成しました（デモモード）',
      model: 'gemini-2.5-flash (demo)',
    };
  }

  return {
    name: 'オックスフォード レギュラーカラーシャツ',
    category: 'tops',
    sub_category: 'shirt',
    colors: ['white'],
    seasons: ['spring', 'autumn', 'winter'],
    material_memo: 'コットン100%（洗濯機洗い可・推定）',
    confidence_note: 'デモモードのサンプルAI解析結果です。各チップを1タップして自由に修正できます。',
    model: 'gemini-2.5-flash (demo)',
  };
}

