import type { Item, Location } from '../types/models.ts';

export const DEMO_STORAGE_KEYS = {
  ENABLED: 'hanger.demoMode',
  ITEMS: 'hanger.demo.items.v1',
  LOCATIONS: 'hanger.demo.locations.v1',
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
