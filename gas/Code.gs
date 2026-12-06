/**
 * HANGER - Google Apps Script Web API Backend (Step 0 - Step 3)
 *
 * `hanger-db` スプレッドシートにコンテナバインドして使用する Web API 実装。
 * シークレット・フォルダID・モデル名はすべて PropertiesService.getScriptProperties() から取得し、
 * コード内には一切ハードコードしない（GEMINI_TAG_MODEL / GEMINI_STYLIST_MODEL のみ未設定時の既定値を持つ）。
 */

const API_VERSION = '0.3.0';
const LOCK_TIMEOUT_MS = 10000;
const DEFAULT_GEMINI_TAG_MODEL = 'gemini-2.5-flash';
const DEFAULT_GEMINI_STYLIST_MODEL = 'gemini-2.5-pro';
const MAX_ANALYZE_IMAGE_BYTES = 18 * 1024 * 1024;
const MAX_ITEMS_SUMMARY_COUNT = 300;

const SCRIPT_PROP_KEYS = {
  API_PASSCODE: 'API_PASSCODE',
  PHOTO_FOLDER_ID: 'PHOTO_FOLDER_ID',
  THUMB_FOLDER_ID: 'THUMB_FOLDER_ID',
  INBOX_FOLDER_ID: 'INBOX_FOLDER_ID',
  GEMINI_API_KEY: 'GEMINI_API_KEY',
  GEMINI_TAG_MODEL: 'GEMINI_TAG_MODEL',
  GEMINI_STYLIST_MODEL: 'GEMINI_STYLIST_MODEL',
};

const SCHEMAS = {
  items: [
    'id',
    'name',
    'category',
    'sub_category',
    'colors',
    'seasons',
    'storage_type',
    'storage_box',
    'brand',
    'size_label',
    'measurements_memo',
    'material_memo',
    'image_file_id',
    'thumb_file_id',
    'ai_tags_json',
    'status',
    'created_at',
    'updated_at',
  ],
  outfits: [
    'id',
    'title',
    'item_ids_json',
    'tpo_tags',
    'temp_range',
    'ai_comment',
    'created_at',
    'updated_at',
  ],
  locations: [
    'id',
    'storage_type',
    'box_name',
    'memo',
    'updated_at',
  ],
};

const VALID_STORAGE_TYPES = ['hanger', 'case', 'seasonal_box'];
const VALID_ITEM_STATUSES = ['active', 'archived'];
const VALID_UPLOAD_TARGETS = ['photo', 'thumb'];

const WARDROBE_CATEGORY_SUBCATEGORIES = {
  tops: ['shirt', 'tshirt', 'knit', 'cardigan', 'sweat', 'polo'],
  outerwear: ['coat', 'jacket', 'blouson', 'down'],
  bottoms: ['slacks', 'denim', 'chino', 'wide_pants', 'shorts', 'skirt'],
  onepiece: ['onepiece', 'setup', 'allinone'],
  shoes: ['sneakers', 'leather_shoes', 'boots', 'sandals'],
  bags: ['tote', 'backpack', 'shoulder', 'handbag'],
  accessories: ['scarf', 'belt', 'hat', 'eyewear', 'watch'],
};

const WARDROBE_CATEGORY_LABELS = {
  tops: 'トップス',
  outerwear: 'アウター',
  bottoms: 'ボトムス',
  onepiece: 'ワンピース・セットアップ',
  shoes: 'シューズ',
  bags: 'バッグ',
  accessories: '小物・アクセサリー',
};

const WARDROBE_SUBCATEGORY_LABELS = {
  shirt: 'シャツ・ブラウス',
  tshirt: 'Tシャツ・カットソー',
  knit: 'ニット・セーター',
  cardigan: 'カーディガン',
  sweat: 'スウェット・パーカー',
  polo: 'ポロシャツ',
  coat: 'コート',
  jacket: 'ジャケット・ブレザー',
  blouson: 'ブルゾン',
  down: 'ダウン・中綿',
  slacks: 'スラックス',
  denim: 'デニム',
  chino: 'チノ・カジュアルパンツ',
  wide_pants: 'ワイドパンツ',
  shorts: 'ショートパンツ',
  skirt: 'スカート',
  onepiece: 'ワンピース',
  setup: 'セットアップ',
  allinone: 'オールインワン',
  sneakers: 'スニーカー',
  leather_shoes: '革靴・ローファー',
  boots: 'ブーツ',
  sandals: 'サンダル',
  tote: 'トートバッグ',
  backpack: 'バックパック',
  shoulder: 'ショルダーバッグ',
  handbag: 'ハンドバッグ',
  scarf: 'マフラー・ストール',
  belt: 'ベルト',
  hat: '帽子・キャップ',
  eyewear: 'メガネ・サングラス',
  watch: '時計・ジュエリー',
};

const WARDROBE_COLOR_LABELS = {
  white: 'ホワイト',
  black: 'ブラック',
  gray: 'グレー',
  charcoal: 'チャコール',
  navy: 'ネイビー',
  blue: 'ブルー',
  sax: 'サックス',
  beige: 'ベージュ',
  brown: 'ブラウン',
  olive: 'オリーブ',
  green: 'グリーン',
  red: 'レッド',
  yellow: 'イエロー',
  pink: 'ピンク',
};

const VALID_SEASONS_ORDER = ['spring', 'summer', 'autumn', 'winter'];

const CATEGORY_ALIAS_MAP = {
  tops: 'tops',
  top: 'tops',
  'トップス': 'tops',
  outerwear: 'outerwear',
  outer: 'outerwear',
  'アウター': 'outerwear',
  bottoms: 'bottoms',
  bottom: 'bottoms',
  pants: 'bottoms',
  'ボトムス': 'bottoms',
  'パンツ': 'bottoms',
  onepiece: 'onepiece',
  dress: 'onepiece',
  'ワンピース': 'onepiece',
  'ワンピース・セットアップ': 'onepiece',
  'セットアップ': 'onepiece',
  shoes: 'shoes',
  shoe: 'shoes',
  footwear: 'shoes',
  'シューズ': 'shoes',
  '靴': 'shoes',
  bags: 'bags',
  bag: 'bags',
  'バッグ': 'bags',
  '鞄': 'bags',
  accessories: 'accessories',
  accessory: 'accessories',
  '小物': 'accessories',
  'アクセサリー': 'accessories',
  '小物・アクセサリー': 'accessories',
};

const SUBCATEGORY_ALIAS_MAP = {
  shirt: 'shirt',
  blouse: 'shirt',
  'シャツ': 'shirt',
  'ブラウス': 'shirt',
  'シャツ・ブラウス': 'shirt',
  tshirt: 'tshirt',
  't-shirt': 'tshirt',
  tee: 'tshirt',
  cutsew: 'tshirt',
  'Tシャツ': 'tshirt',
  'tシャツ': 'tshirt',
  'カットソー': 'tshirt',
  'Tシャツ・カットソー': 'tshirt',
  knit: 'knit',
  sweater: 'knit',
  'ニット': 'knit',
  'セーター': 'knit',
  'ニット・セーター': 'knit',
  cardigan: 'cardigan',
  'カーディガン': 'cardigan',
  sweat: 'sweat',
  sweatshirt: 'sweat',
  hoodie: 'sweat',
  parka: 'sweat',
  'スウェット': 'sweat',
  'パーカー': 'sweat',
  'スウェット・パーカー': 'sweat',
  polo: 'polo',
  'ポロシャツ': 'polo',
  coat: 'coat',
  'コート': 'coat',
  jacket: 'jacket',
  blazer: 'jacket',
  'ジャケット': 'jacket',
  'ブレザー': 'jacket',
  'ジャケット・ブレザー': 'jacket',
  blouson: 'blouson',
  'ブルゾン': 'blouson',
  down: 'down',
  puffer: 'down',
  'ダウン': 'down',
  'ダウン・中綿': 'down',
  slacks: 'slacks',
  trousers: 'slacks',
  'スラックス': 'slacks',
  denim: 'denim',
  jeans: 'denim',
  'デニム': 'denim',
  'ジーンズ': 'denim',
  chino: 'chino',
  chinos: 'chino',
  'チノ': 'chino',
  'チノパン': 'chino',
  'チノ・カジュアルパンツ': 'chino',
  wide_pants: 'wide_pants',
  'wide-pants': 'wide_pants',
  widepants: 'wide_pants',
  'ワイドパンツ': 'wide_pants',
  shorts: 'shorts',
  'ショートパンツ': 'shorts',
  'ハーフパンツ': 'shorts',
  skirt: 'skirt',
  'スカート': 'skirt',
  onepiece: 'onepiece',
  'ワンピース': 'onepiece',
  setup: 'setup',
  'セットアップ': 'setup',
  allinone: 'allinone',
  jumpsuit: 'allinone',
  'オールインワン': 'allinone',
  sneakers: 'sneakers',
  sneaker: 'sneakers',
  'スニーカー': 'sneakers',
  leather_shoes: 'leather_shoes',
  loafers: 'leather_shoes',
  '革靴': 'leather_shoes',
  'ローファー': 'leather_shoes',
  '革靴・ローファー': 'leather_shoes',
  boots: 'boots',
  boot: 'boots',
  'ブーツ': 'boots',
  sandals: 'sandals',
  sandal: 'sandals',
  'サンダル': 'sandals',
  tote: 'tote',
  'トート': 'tote',
  'トートバッグ': 'tote',
  backpack: 'backpack',
  rucksack: 'backpack',
  'バックパック': 'backpack',
  'リュック': 'backpack',
  shoulder: 'shoulder',
  'ショルダー': 'shoulder',
  'ショルダーバッグ': 'shoulder',
  handbag: 'handbag',
  'ハンドバッグ': 'handbag',
  scarf: 'scarf',
  stole: 'scarf',
  muffler: 'scarf',
  'マフラー': 'scarf',
  'ストール': 'scarf',
  'マフラー・ストール': 'scarf',
  belt: 'belt',
  'ベルト': 'belt',
  hat: 'hat',
  cap: 'hat',
  '帽子': 'hat',
  'キャップ': 'hat',
  '帽子・キャップ': 'hat',
  eyewear: 'eyewear',
  glasses: 'eyewear',
  sunglasses: 'eyewear',
  'メガネ': 'eyewear',
  'サングラス': 'eyewear',
  'メガネ・サングラス': 'eyewear',
  watch: 'watch',
  jewelry: 'watch',
  '時計': 'watch',
  'ジュエリー': 'watch',
  '時計・ジュエリー': 'watch',
};

const COLOR_ALIAS_MAP = {
  white: 'white',
  offwhite: 'white',
  'off-white': 'white',
  ivory: 'white',
  cream: 'white',
  'ホワイト': 'white',
  'オフホワイト': 'white',
  'アイボリー': 'white',
  '白': 'white',
  black: 'black',
  'ブラック': 'black',
  '黒': 'black',
  gray: 'gray',
  grey: 'gray',
  light_gray: 'gray',
  silver: 'gray',
  'グレー': 'gray',
  'ライトグレー': 'gray',
  '灰': 'gray',
  charcoal: 'charcoal',
  dark_gray: 'charcoal',
  'チャコール': 'charcoal',
  'チャコールグレー': 'charcoal',
  navy: 'navy',
  indigo: 'navy',
  'ネイビー': 'navy',
  'インディゴ': 'navy',
  '紺': 'navy',
  blue: 'blue',
  'ブルー': 'blue',
  '青': 'blue',
  sax: 'sax',
  light_blue: 'sax',
  sky_blue: 'sax',
  skyblue: 'sax',
  'サックス': 'sax',
  'ライトブルー': 'sax',
  '水色': 'sax',
  beige: 'beige',
  ecru: 'beige',
  sand: 'beige',
  'ベージュ': 'beige',
  'エクリュ': 'beige',
  brown: 'brown',
  camel: 'brown',
  mocha: 'brown',
  'ブラウン': 'brown',
  'キャメル': 'brown',
  '茶': 'brown',
  olive: 'olive',
  khaki: 'olive',
  'オリーブ': 'olive',
  'カーキ': 'olive',
  green: 'green',
  mint: 'green',
  'グリーン': 'green',
  '緑': 'green',
  red: 'red',
  burgundy: 'red',
  wine: 'red',
  bordeaux: 'red',
  'レッド': 'red',
  'ボルドー': 'red',
  '赤': 'red',
  yellow: 'yellow',
  mustard: 'yellow',
  gold: 'yellow',
  'イエロー': 'yellow',
  'マスタード': 'yellow',
  '黄': 'yellow',
  pink: 'pink',
  coral: 'pink',
  lavender: 'pink',
  'ピンク': 'pink',
};

const SEASON_ALIAS_MAP = {
  spring: 'spring',
  '春': 'spring',
  summer: 'summer',
  '夏': 'summer',
  autumn: 'autumn',
  fall: 'autumn',
  '秋': 'autumn',
  winter: 'winter',
  '冬': 'winter',
};

// ============================================================================
// Pure Helpers (Node / Vitest からも直接単体テスト可能な純粋関数群)
// ============================================================================

/**
 * API エラーオブジェクトを生成する
 * @param {string} code
 * @param {string} message
 * @return {Error & { code: string, isApiError: boolean }}
 */
function createApiError(code, message) {
  const err = new Error(message);
  err.code = code;
  err.isApiError = true;
  return err;
}

/**
 * タイミング攻撃緩和のための定数時間文字列比較
 * @param {string} a
 * @param {string} b
 * @return {boolean}
 */
function constantTimeEquals(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const lenA = a.length;
  const lenB = b.length;
  const maxLen = Math.max(lenA, lenB);
  let diff = lenA ^ lenB;
  for (let i = 0; i < maxLen; i += 1) {
    const codeA = i < lenA ? a.charCodeAt(i) : 0;
    const codeB = i < lenB ? b.charCodeAt(i) : 0;
    diff |= codeA ^ codeB;
  }
  return diff === 0;
}

/**
 * リクエストのパスコードを検証する。
 * スクリプトプロパティ側が未設定の場合は空文字一致を許さず CONFIG_ERROR とする。
 * @param {unknown} inputPasscode
 * @param {unknown} configuredPasscode
 * @return {boolean}
 */
function validatePasscode(inputPasscode, configuredPasscode) {
  const expected = configuredPasscode == null ? '' : String(configuredPasscode).trim();
  if (!expected) {
    throw createApiError(
      'CONFIG_ERROR',
      'スクリプトプロパティ API_PASSCODE が設定されていません。'
    );
  }
  if (typeof inputPasscode !== 'string' || inputPasscode.length === 0) {
    throw createApiError('UNAUTHORIZED', 'パスコードが指定されていません。');
  }
  if (!constantTimeEquals(inputPasscode, expected)) {
    throw createApiError('UNAUTHORIZED', 'パスコードが一致しません。');
  }
  return true;
}

/**
 * POST ボディ文字列をパース・検証する
 * @param {string | null | undefined} rawContents
 * @return {{ action: string, passcode: string, payload: Object }}
 */
function parseRequestBody(rawContents) {
  if (typeof rawContents !== 'string' || rawContents.trim() === '') {
    throw createApiError('BAD_REQUEST', 'リクエストボディが空です。JSON 文字列を送信してください。');
  }
  let parsed;
  try {
    parsed = JSON.parse(rawContents);
  } catch (_err) {
    throw createApiError('BAD_REQUEST', 'リクエストボディの JSON 解析に失敗しました。');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw createApiError('BAD_REQUEST', 'リクエストボディは JSON オブジェクトである必要があります。');
  }
  const action = typeof parsed.action === 'string' ? parsed.action.trim() : '';
  if (!action) {
    throw createApiError('BAD_REQUEST', 'action が指定されていません。');
  }
  const passcode = typeof parsed.passcode === 'string' ? parsed.passcode : '';

  let payload = {};
  if (parsed.payload !== undefined) {
    if (!parsed.payload || typeof parsed.payload !== 'object' || Array.isArray(parsed.payload)) {
      throw createApiError('BAD_REQUEST', 'payload は JSON オブジェクトである必要があります。');
    }
    payload = parsed.payload;
  } else {
    // payload 省略時は action / passcode 以外のトップレベルキーをフォールバックとして扱う
    const rest = {};
    Object.keys(parsed).forEach((key) => {
      if (key !== 'action' && key !== 'passcode') {
        rest[key] = parsed[key];
      }
    });
    payload = rest;
  }

  return { action, passcode, payload };
}

/**
 * Google Drive 画像表示用 URL を構築する
 * @param {string} fileId
 * @param {number=} width
 * @return {string}
 */
function buildDriveImageUrl(fileId, width) {
  const cleanId = String(fileId || '').trim();
  if (!cleanId) {
    return '';
  }
  const size = typeof width === 'number' && width > 0 ? Math.floor(width) : 600;
  return 'https://lh3.googleusercontent.com/d/' + cleanId + '=w' + size;
}

/**
 * 成功レスポンス JSON オブジェクトを組み立てる
 * @param {Object} data
 * @param {string} serverTime
 * @return {{ ok: true, data: Object, server_time: string }}
 */
function okResponseData(data, serverTime) {
  return {
    ok: true,
    data: data,
    server_time: serverTime,
  };
}

/**
 * エラーレスポンス JSON オブジェクトを組み立てる
 * @param {string} code
 * @param {string} message
 * @param {string} serverTime
 * @return {{ ok: false, error: { code: string, message: string }, server_time: string }}
 */
function errorResponseData(code, message, serverTime) {
  return {
    ok: false,
    error: {
      code: code || 'INTERNAL_ERROR',
      message: message || '予期しないエラーが発生しました。',
    },
    server_time: serverTime,
  };
}

/**
 * シートセルの値を文字列（日時セルは ISO-8601 文字列）へ正規化する
 * @param {unknown} cell
 * @param {string} columnName
 * @return {string}
 */
function normalizeCellValue(cell, columnName) {
  if (cell && typeof cell === 'object' && typeof cell.toISOString === 'function') {
    return cell.toISOString();
  }
  if (cell === null || cell === undefined || cell === '') {
    if (columnName === 'ai_tags_json') return '{}';
    if (columnName === 'item_ids_json') return '[]';
    return '';
  }
  return String(cell);
}

/**
 * 1行の配列がすべて空かどうか判定する
 * @param {Array<unknown>} row
 * @return {boolean}
 */
function isBlankRow(row) {
  if (!Array.isArray(row) || row.length === 0) return true;
  for (let i = 0; i < row.length; i += 1) {
    if (row[i] !== '' && row[i] !== null && row[i] !== undefined) {
      return false;
    }
  }
  return true;
}

/**
 * ヘッダー定義と1行分の配列からオブジェクトへ変換する
 * @param {Array<string>} schemaHeaders
 * @param {Array<unknown>} row
 * @param {Array<string>=} actualHeaders
 * @return {Object}
 */
function rowToObject(schemaHeaders, row, actualHeaders) {
  const headerIndexMap = {};
  const sourceHeaders = Array.isArray(actualHeaders) && actualHeaders.length > 0
    ? actualHeaders
    : schemaHeaders;
  for (let i = 0; i < sourceHeaders.length; i += 1) {
    const h = String(sourceHeaders[i] || '').trim();
    if (h) {
      headerIndexMap[h] = i;
    }
  }

  const obj = {};
  for (let i = 0; i < schemaHeaders.length; i += 1) {
    const col = schemaHeaders[i];
    const idx = headerIndexMap[col] !== undefined ? headerIndexMap[col] : -1;
    const rawVal = idx >= 0 && idx < row.length ? row[idx] : '';
    obj[col] = normalizeCellValue(rawVal, col);
  }
  return obj;
}

/**
 * オブジェクトからスキーマ列順の1行配列へ変換する
 * @param {Array<string>} schemaHeaders
 * @param {Object} obj
 * @return {Array<string>}
 */
function objectToRow(schemaHeaders, obj) {
  return schemaHeaders.map((col) => {
    const val = obj[col];
    if (val === null || val === undefined) {
      if (col === 'ai_tags_json') return '{}';
      if (col === 'item_ids_json') return '[]';
      return '';
    }
    return String(val);
  });
}

/**
 * シート全体の2次元配列（1行目ヘッダー＋2行目以降データ）をオブジェクト配列に変換する
 * @param {Array<string>} schemaHeaders
 * @param {Array<Array<unknown>>} sheetValues
 * @return {Array<Object>}
 */
function sheetValuesToObjects(schemaHeaders, sheetValues) {
  if (!Array.isArray(sheetValues) || sheetValues.length <= 1) {
    return [];
  }
  const actualHeaders = sheetValues[0].map((h) => String(h || '').trim());
  const results = [];
  for (let r = 1; r < sheetValues.length; r += 1) {
    const row = sheetValues[r];
    if (isBlankRow(row)) continue;
    results.push(rowToObject(schemaHeaders, row, actualHeaders));
  }
  return results;
}

/**
 * ISO-8601 `since` タイムスタンプでレコード配列をフィルタする（updated_at >= since）
 * @param {Array<Object>} records
 * @param {string | undefined | null} sinceIso
 * @return {Array<Object>}
 */
function filterBySince(records, sinceIso) {
  if (sinceIso === undefined || sinceIso === null || String(sinceIso).trim() === '') {
    return records;
  }
  const sinceMs = Date.parse(String(sinceIso).trim());
  if (Number.isNaN(sinceMs)) {
    throw createApiError('BAD_REQUEST', 'since は有効な ISO-8601 日時文字列である必要があります。');
  }
  return records.filter((rec) => {
    const updatedMs = Date.parse(String(rec.updated_at || ''));
    return !Number.isNaN(updatedMs) && updatedMs >= sinceMs;
  });
}

/**
 * storage_type のバリデーション
 * @param {unknown} val
 * @return {string}
 */
function validateStorageType(val) {
  const s = String(val || '').trim();
  if (VALID_STORAGE_TYPES.indexOf(s) === -1) {
    throw createApiError(
      'BAD_REQUEST',
      'storage_type は hanger, case, seasonal_box のいずれかを指定してください。'
    );
  }
  return s;
}

/**
 * status のバリデーション
 * @param {unknown} val
 * @return {string}
 */
function validateItemStatus(val) {
  const s = String(val || '').trim();
  if (VALID_ITEM_STATUSES.indexOf(s) === -1) {
    throw createApiError(
      'BAD_REQUEST',
      'status は active または archived を指定してください。'
    );
  }
  return s;
}

/**
 * カンマ区切り文字列フィールド（配列入力も許容）の正規化
 * @param {unknown} val
 * @param {string=} fallback
 * @return {string}
 */
function normalizeCsvField(val, fallback) {
  if (val === undefined) return fallback !== undefined ? fallback : '';
  if (val === null) return '';
  if (Array.isArray(val)) {
    return val
      .map((v) => String(v || '').trim())
      .filter(Boolean)
      .join(',');
  }
  return String(val).trim();
}

/**
 * JSON 文字列フィールドの検証・正規化
 * @param {unknown} val
 * @param {string} fieldName
 * @param {'object' | 'array'} expectedKind
 * @param {string} fallbackJson
 * @return {string}
 */
function normalizeJsonField(val, fieldName, expectedKind, fallbackJson) {
  if (val === undefined) return fallbackJson;
  if (val === null || val === '') {
    return expectedKind === 'array' ? '[]' : '{}';
  }
  if (typeof val === 'object') {
    if (expectedKind === 'array' && !Array.isArray(val)) {
      throw createApiError('BAD_REQUEST', fieldName + ' は JSON 配列である必要があります。');
    }
    if (expectedKind === 'object' && Array.isArray(val)) {
      throw createApiError('BAD_REQUEST', fieldName + ' は JSON オブジェクトである必要があります。');
    }
    return JSON.stringify(val);
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) {
      return expectedKind === 'array' ? '[]' : '{}';
    }
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (_err) {
      throw createApiError('BAD_REQUEST', fieldName + ' が有効な JSON 文字列ではありません。');
    }
    if (expectedKind === 'array' && !Array.isArray(parsed)) {
      throw createApiError('BAD_REQUEST', fieldName + ' は JSON 配列文字列である必要があります。');
    }
    if (expectedKind === 'object' && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))) {
      throw createApiError('BAD_REQUEST', fieldName + ' は JSON オブジェクト文字列である必要があります。');
    }
    return JSON.stringify(parsed);
  }
  throw createApiError('BAD_REQUEST', fieldName + ' の形式が不正です。');
}

/**
 * upsert_item 用のレコード組み立て（新規作成・既存更新の両対応）
 * @param {Object} payload
 * @param {Object | null} existingItem
 * @param {string} nowIso
 * @param {function(): string} uuidFn
 * @return {Object}
 */
function prepareUpsertItem(payload, existingItem, nowIso, uuidFn) {
  const raw = payload && typeof payload.item === 'object' && payload.item !== null && !Array.isArray(payload.item)
    ? payload.item
    : (payload || {});

  const prev = existingItem || null;
  const id = (prev && prev.id) || (raw.id ? String(raw.id).trim() : '') || uuidFn();

  const name = raw.name !== undefined
    ? String(raw.name || '').trim()
    : (prev ? String(prev.name || '').trim() : '');
  if (!name) {
    throw createApiError('BAD_REQUEST', 'アイテム名 (name) は必須です。');
  }

  const rawStorageType = raw.storage_type !== undefined
    ? raw.storage_type
    : (prev && prev.storage_type ? prev.storage_type : 'hanger');
  const storageType = validateStorageType(rawStorageType);

  const rawStatus = raw.status !== undefined
    ? raw.status
    : (prev && prev.status ? prev.status : 'active');
  const status = validateItemStatus(rawStatus);

  const pickString = (key) => {
    if (raw[key] !== undefined) {
      return raw[key] === null ? '' : String(raw[key]).trim();
    }
    return prev && prev[key] !== undefined ? String(prev[key]) : '';
  };

  const aiTagsFallback = prev && prev.ai_tags_json ? prev.ai_tags_json : '{}';
  const aiTagsJson = normalizeJsonField(raw.ai_tags_json, 'ai_tags_json', 'object', aiTagsFallback);

  const createdAt = prev && prev.created_at ? String(prev.created_at) : nowIso;

  return {
    id: id,
    name: name,
    category: pickString('category'),
    sub_category: pickString('sub_category'),
    colors: normalizeCsvField(raw.colors, prev ? prev.colors : ''),
    seasons: normalizeCsvField(raw.seasons, prev ? prev.seasons : ''),
    storage_type: storageType,
    storage_box: pickString('storage_box'),
    brand: pickString('brand'),
    size_label: pickString('size_label'),
    measurements_memo: pickString('measurements_memo'),
    material_memo: pickString('material_memo'),
    image_file_id: pickString('image_file_id'),
    thumb_file_id: pickString('thumb_file_id'),
    ai_tags_json: aiTagsJson,
    status: status,
    created_at: createdAt,
    updated_at: nowIso,
  };
}

/**
 * アイテムの論理削除（status = 'archived' + updated_at 更新）
 * @param {Object} existingItem
 * @param {string} nowIso
 * @return {Object}
 */
function applySoftDeleteItem(existingItem, nowIso) {
  if (!existingItem || !existingItem.id) {
    throw createApiError('NOT_FOUND', '指定された id のアイテムが見つかりません。');
  }
  return Object.assign({}, existingItem, {
    status: 'archived',
    updated_at: nowIso,
  });
}

/**
 * 衣替え・収納場所の一括移動変換処理（純粋関数）
 * @param {Array<Object>} items
 * @param {Object} payload
 * @param {string} nowIso
 * @return {{ nextItems: Array<Object>, result: Object }}
 */
function applyBatchMoveItems(items, payload, nowIso) {
  if (!payload || !Array.isArray(payload.item_ids) || payload.item_ids.length === 0) {
    throw createApiError('BAD_REQUEST', 'item_ids には1件以上の UUID 配列を指定してください。');
  }
  const storageType = validateStorageType(payload.storage_type);
  const storageBox = payload.storage_box === undefined || payload.storage_box === null
    ? ''
    : String(payload.storage_box).trim();

  const requestedIds = [];
  const requestedSet = {};
  for (let i = 0; i < payload.item_ids.length; i += 1) {
    const id = String(payload.item_ids[i] || '').trim();
    if (!id) {
      throw createApiError('BAD_REQUEST', 'item_ids に空の ID が含まれています。');
    }
    if (!requestedSet[id]) {
      requestedSet[id] = true;
      requestedIds.push(id);
    }
  }

  const foundSet = {};
  const updatedIds = [];

  const nextItems = items.map((item) => {
    const id = String(item.id || '').trim();
    if (requestedSet[id]) {
      foundSet[id] = true;
      updatedIds.push(id);
      return Object.assign({}, item, {
        storage_type: storageType,
        storage_box: storageBox,
        updated_at: nowIso,
      });
    }
    return item;
  });

  const missingIds = requestedIds.filter((id) => !foundSet[id]);

  return {
    nextItems: nextItems,
    result: {
      updated_count: updatedIds.length,
      updated_ids: updatedIds,
      missing_ids: missingIds,
      storage_type: storageType,
      storage_box: storageBox,
      updated_at: nowIso,
    },
  };
}

/**
 * upsert_location 用のレコード組み立て
 * @param {Object} payload
 * @param {Object | null} existingLocation
 * @param {string} nowIso
 * @param {function(): string} uuidFn
 * @return {Object}
 */
function prepareUpsertLocation(payload, existingLocation, nowIso, uuidFn) {
  const raw = payload && typeof payload.location === 'object' && payload.location !== null && !Array.isArray(payload.location)
    ? payload.location
    : (payload || {});
  const prev = existingLocation || null;
  const id = (prev && prev.id) || (raw.id ? String(raw.id).trim() : '') || uuidFn();

  const rawStorageType = raw.storage_type !== undefined
    ? raw.storage_type
    : (prev && prev.storage_type ? prev.storage_type : '');
  const storageType = validateStorageType(rawStorageType);

  const boxName = raw.box_name !== undefined
    ? String(raw.box_name || '').trim()
    : (prev ? String(prev.box_name || '').trim() : '');
  if (!boxName) {
    throw createApiError('BAD_REQUEST', '収納場所名 (box_name) は必須です。');
  }

  const memo = raw.memo !== undefined
    ? (raw.memo === null ? '' : String(raw.memo).trim())
    : (prev && prev.memo !== undefined ? String(prev.memo) : '');

  return {
    id: id,
    storage_type: storageType,
    box_name: boxName,
    memo: memo,
    updated_at: nowIso,
  };
}

/**
 * upsert_outfit 用のレコード組み立て
 * @param {Object} payload
 * @param {Object | null} existingOutfit
 * @param {string} nowIso
 * @param {function(): string} uuidFn
 * @return {Object}
 */
function prepareUpsertOutfit(payload, existingOutfit, nowIso, uuidFn) {
  const raw = payload && typeof payload.outfit === 'object' && payload.outfit !== null && !Array.isArray(payload.outfit)
    ? payload.outfit
    : (payload || {});
  const prev = existingOutfit || null;
  const id = (prev && prev.id) || (raw.id ? String(raw.id).trim() : '') || uuidFn();

  const title = raw.title !== undefined
    ? String(raw.title || '').trim()
    : (prev ? String(prev.title || '').trim() : '');
  if (!title) {
    throw createApiError('BAD_REQUEST', 'コーディネート名 (title) は必須です。');
  }

  const itemIdsFallback = prev && prev.item_ids_json ? prev.item_ids_json : '[]';
  const itemIdsJson = normalizeJsonField(raw.item_ids_json, 'item_ids_json', 'array', itemIdsFallback);

  const pickString = (key) => {
    if (raw[key] !== undefined) {
      return raw[key] === null ? '' : String(raw[key]).trim();
    }
    return prev && prev[key] !== undefined ? String(prev[key]) : '';
  };

  const createdAt = prev && prev.created_at ? String(prev.created_at) : nowIso;

  return {
    id: id,
    title: title,
    item_ids_json: itemIdsJson,
    tpo_tags: normalizeCsvField(raw.tpo_tags, prev ? prev.tpo_tags : ''),
    temp_range: pickString('temp_range'),
    ai_comment: pickString('ai_comment'),
    created_at: createdAt,
    updated_at: nowIso,
  };
}

/**
 * upload_image ペイロードの検証と Base64 正規化
 * @param {Object} payload
 * @return {{ target: 'photo' | 'thumb', filename: string, mime_type: string, clean_base64: string }}
 */
function parseUploadImagePayload(payload) {
  if (!payload || typeof payload !== 'object') {
    throw createApiError('BAD_REQUEST', 'アップロードパラメータが不正です。');
  }
  const target = String(payload.target || '').trim();
  if (VALID_UPLOAD_TARGETS.indexOf(target) === -1) {
    throw createApiError('BAD_REQUEST', 'target は photo または thumb を指定してください。');
  }
  const filename = String(payload.filename || '').trim();
  if (!filename) {
    throw createApiError('BAD_REQUEST', 'filename は必須です。');
  }
  const mimeType = String(payload.mime_type || '').trim();
  if (!mimeType || mimeType.indexOf('image/') !== 0) {
    throw createApiError('BAD_REQUEST', 'mime_type は image/* 形式で指定してください。');
  }
  const rawBase64 = String(payload.base64_data || '').trim();
  if (!rawBase64) {
    throw createApiError('BAD_REQUEST', 'base64_data は必須です。');
  }
  const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/, '');
  if (!cleanBase64) {
    throw createApiError('BAD_REQUEST', 'base64_data の中身が空です。');
  }
  return {
    target: target,
    filename: filename,
    mime_type: mimeType,
    clean_base64: cleanBase64,
  };
}

/**
 * GEMINI_TAG_MODEL スクリプトプロパティを解決・検証する（未設定時は gemini-2.5-flash）
 * @param {unknown} configuredModel
 * @return {string}
 */
function resolveGeminiTagModel(configuredModel) {
  let raw = configuredModel == null ? '' : String(configuredModel).trim();
  if (raw.indexOf('models/') === 0) {
    raw = raw.slice('models/'.length).trim();
  }
  const model = raw || DEFAULT_GEMINI_TAG_MODEL;
  if (!/^[a-zA-Z0-9._-]+$/.test(model)) {
    throw createApiError(
      'CONFIG_ERROR',
      'スクリプトプロパティ GEMINI_TAG_MODEL の形式が不正です: ' + model
    );
  }
  return model;
}

/**
 * analyze_image ペイロードを検証・正規化する（base64_data または file_id）
 * @param {Object} payload
 * @return {{ source: 'base64' | 'file_id', mime_type: string, clean_base64: string, file_id: string }}
 */
function parseAnalyzeImagePayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createApiError('BAD_REQUEST', 'analyze_image の payload が不正です。');
  }

  const rawBase64 = payload.base64_data != null ? String(payload.base64_data).trim() : '';
  const fileId = payload.file_id != null ? String(payload.file_id).trim() : '';

  if (rawBase64) {
    let inferredMime = '';
    let cleanBase64 = rawBase64;
    const dataUriMatch = rawBase64.match(/^data:([^;]+);base64,([\s\S]+)$/);
    if (dataUriMatch) {
      inferredMime = String(dataUriMatch[1] || '').trim().toLowerCase();
      cleanBase64 = String(dataUriMatch[2] || '').trim();
    }
    cleanBase64 = cleanBase64.replace(/\s+/g, '');
    const explicitMime = payload.mime_type != null
      ? String(payload.mime_type).trim().toLowerCase()
      : '';
    const mimeType = explicitMime || inferredMime;

    if (!mimeType || mimeType.indexOf('image/') !== 0) {
      throw createApiError(
        'BAD_REQUEST',
        'base64_data 解析時は image/* 形式の mime_type を指定してください。'
      );
    }
    if (!cleanBase64) {
      throw createApiError('BAD_REQUEST', 'base64_data の中身が空です。');
    }
    return {
      source: 'base64',
      mime_type: mimeType,
      clean_base64: cleanBase64,
      file_id: '',
    };
  }

  if (fileId) {
    return {
      source: 'file_id',
      mime_type: '',
      clean_base64: '',
      file_id: fileId,
    };
  }

  throw createApiError(
    'BAD_REQUEST',
    'analyze_image には base64_data または file_id のいずれかを指定してください。'
  );
}

/**
 * 衣類画像からの自動タグ抽出用 Gemini プロンプトを構築する
 * @return {string}
 */
function buildGeminiTaggingPrompt() {
  return [
    'あなたは個人向けワードローブ管理アプリ「HANGER」の衣類画像アナリストです。',
    '添付された衣類・ファッションアイテムの画像を観察し、以下の厳密な JSON オブジェクトのみを出力してください（Markdown のコードフェンスや説明文は不要です）。',
    '',
    '出力 JSON スキーマ:',
    '{',
    '  "name": "日本語の簡潔で自然なアイテム名（例: オックスフォード ボタンダウン白シャツ、ネイビー ウールシングルブレザー）",',
    '  "category": "tops | outerwear | bottoms | onepiece | shoes | bags | accessories のいずれか1つ",',
    '  "sub_category": "以下の対応リストから最も近い識別子を1つ（該当なしは空文字）",',
    '  "colors": ["white", "black", "gray", "charcoal", "navy", "blue", "sax", "beige", "brown", "olive", "green", "red", "yellow", "pink" から主要な色を最大3つ],',
    '  "seasons": ["spring", "summer", "autumn", "winter" から着用に適した季節を1〜4つ],',
    '  "material_memo": "見た目から推測される素材感・織り・お手入れの短い日本語メモ（例: コットンブロード系・通年向け）",',
    '  "confidence_note": "判定根拠や照明による色味誤差などの短い日本語補足（1文）"',
    '}',
    '',
    'sub_category 対応表:',
    '- tops: shirt, tshirt, knit, cardigan, sweat, polo',
    '- outerwear: coat, jacket, blouson, down',
    '- bottoms: slacks, denim, chino, wide_pants, shorts, skirt',
    '- onepiece: onepiece, setup, allinone',
    '- shoes: sneakers, leather_shoes, boots, sandals',
    '- bags: tote, backpack, shoulder, handbag',
    '- accessories: scarf, belt, hat, eyewear, watch',
  ].join('\n');
}

/**
 * Gemini generateContent レスポンス JSON からテキスト出力を取り出す
 * @param {Object} apiResponse
 * @return {string}
 */
function extractGeminiResponseText(apiResponse) {
  if (!apiResponse || typeof apiResponse !== 'object') {
    throw createApiError('AI_ERROR', 'Gemini API から有効な応答オブジェクトが得られませんでした。');
  }
  const candidates = Array.isArray(apiResponse.candidates) ? apiResponse.candidates : [];
  if (candidates.length === 0) {
    const blockReason = apiResponse.promptFeedback && apiResponse.promptFeedback.blockReason
      ? String(apiResponse.promptFeedback.blockReason)
      : 'NO_CANDIDATES';
    throw createApiError(
      'AI_ERROR',
      'Gemini API から解析結果が返されませんでした (' + blockReason + ')。別の画像でお試しください。'
    );
  }

  const first = candidates[0] || {};
  const parts = first.content && Array.isArray(first.content.parts) ? first.content.parts : [];
  const texts = [];
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (part && part.thought === true) continue;
    if (part && typeof part.text === 'string' && part.text.trim()) {
      texts.push(part.text.trim());
    }
  }

  const joined = texts.join('\n').trim();
  if (!joined) {
    throw createApiError('AI_ERROR', 'Gemini API の応答テキストが空でした。');
  }
  return joined;
}

/**
 * 小カテゴリ識別子から親カテゴリ識別子を逆引きする
 * @param {string} subCategory
 * @return {string}
 */
function findParentCategoryForSub_(subCategory) {
  if (!subCategory) return '';
  const cats = Object.keys(WARDROBE_CATEGORY_SUBCATEGORIES);
  for (let i = 0; i < cats.length; i += 1) {
    const cat = cats[i];
    if (WARDROBE_CATEGORY_SUBCATEGORIES[cat].indexOf(subCategory) !== -1) {
      return cat;
    }
  }
  return '';
}

/**
 * トークン配列または区切り文字列を配列へ展開する
 * @param {unknown} rawVal
 * @return {Array<string>}
 */
function splitRawTagTokens_(rawVal) {
  if (Array.isArray(rawVal)) {
    const out = [];
    for (let i = 0; i < rawVal.length; i += 1) {
      if (rawVal[i] == null) continue;
      const parts = String(rawVal[i]).split(/[,、/・\s]+/);
      for (let j = 0; j < parts.length; j += 1) {
        const trimmed = parts[j].trim();
        if (trimmed) out.push(trimmed);
      }
    }
    return out;
  }
  if (typeof rawVal === 'string') {
    return rawVal
      .split(/[,、/・\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Gemini の出力テキスト（またはオブジェクト）をサニタイズ・正規化する純粋関数。
 * Markdown コードフェンス、欠損キー、不正な列挙値、JSON 破損があっても例外を投げずに安全な構造体を返す。
 * @param {unknown} rawInput
 * @return {{
 *   name: string,
 *   category: string,
 *   sub_category: string,
 *   colors: Array<string>,
 *   seasons: Array<string>,
 *   material_memo: string,
 *   confidence_note: string
 * }}
 */
function sanitizeAiClothingAnalysis(rawInput) {
  let parsed = null;
  let parseFailed = false;

  if (rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput)) {
    parsed = rawInput;
  } else if (typeof rawInput === 'string') {
    let text = rawInput.trim();
    const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch && fenceMatch[1]) {
      text = fenceMatch[1].trim();
    }
    if (text) {
      try {
        const candidate = JSON.parse(text);
        if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
          parsed = candidate;
        } else {
          parseFailed = true;
        }
      } catch (_firstErr) {
        const startBrace = text.indexOf('{');
        const endBrace = text.lastIndexOf('}');
        if (startBrace !== -1 && endBrace > startBrace) {
          try {
            const extracted = JSON.parse(text.slice(startBrace, endBrace + 1));
            if (extracted && typeof extracted === 'object' && !Array.isArray(extracted)) {
              parsed = extracted;
            } else {
              parseFailed = true;
            }
          } catch (_secondErr) {
            parseFailed = true;
          }
        } else {
          parseFailed = true;
        }
      }
    } else {
      parseFailed = true;
    }
  } else {
    parseFailed = true;
  }

  const src = parsed || {};

  // 1. sub_category & category 正規化
  const rawSubKey = typeof src.sub_category === 'string' ? src.sub_category.trim() : '';
  const normalizedSubCandidate =
    SUBCATEGORY_ALIAS_MAP[rawSubKey] ||
    SUBCATEGORY_ALIAS_MAP[rawSubKey.toLowerCase()] ||
    '';

  const rawCatKey = typeof src.category === 'string' ? src.category.trim() : '';
  let category =
    CATEGORY_ALIAS_MAP[rawCatKey] ||
    CATEGORY_ALIAS_MAP[rawCatKey.toLowerCase()] ||
    '';

  const parentOfSub = findParentCategoryForSub_(normalizedSubCandidate);
  if (!category && parentOfSub) {
    category = parentOfSub;
  }

  let subCategory = normalizedSubCandidate;
  if (subCategory && category) {
    const allowedSubs = WARDROBE_CATEGORY_SUBCATEGORIES[category] || [];
    if (allowedSubs.indexOf(subCategory) === -1) {
      subCategory = '';
    }
  }

  // 2. colors 正規化（wardrobe.ts 定義の標準色トークンへマッピング＆重複排除）
  const rawColorTokens = splitRawTagTokens_(src.colors);
  const colors = [];
  const seenColors = {};
  for (let i = 0; i < rawColorTokens.length; i += 1) {
    const token = rawColorTokens[i];
    const mapped =
      COLOR_ALIAS_MAP[token] ||
      COLOR_ALIAS_MAP[token.toLowerCase()] ||
      '';
    if (mapped && !seenColors[mapped]) {
      seenColors[mapped] = true;
      colors.push(mapped);
      if (colors.length >= 5) break;
    }
  }

  // 3. seasons 正規化（春・夏・秋・冬の定義順で整列）
  const rawSeasonTokens = splitRawTagTokens_(src.seasons);
  const seasonSet = {};
  for (let i = 0; i < rawSeasonTokens.length; i += 1) {
    const token = rawSeasonTokens[i];
    const lower = token.toLowerCase();
    if (
      lower === 'all' ||
      lower === 'all_season' ||
      lower === 'allseason' ||
      token === 'オールシーズン' ||
      token === '通年'
    ) {
      for (let s = 0; s < VALID_SEASONS_ORDER.length; s += 1) {
        seasonSet[VALID_SEASONS_ORDER[s]] = true;
      }
      continue;
    }
    const mapped = SEASON_ALIAS_MAP[token] || SEASON_ALIAS_MAP[lower] || '';
    if (mapped) {
      seasonSet[mapped] = true;
    }
  }
  const seasons = VALID_SEASONS_ORDER.filter((s) => Boolean(seasonSet[s]));

  // 4. 文字列フィールドのサニタイズ
  const cleanSingleLine = (val, maxLen) => {
    if (typeof val !== 'string') return '';
    return val.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, maxLen);
  };

  let name = cleanSingleLine(src.name, 80);
  if (!name) {
    const primaryColorLabel = colors.length > 0 ? WARDROBE_COLOR_LABELS[colors[0]] || '' : '';
    const itemTypeLabel =
      (subCategory && WARDROBE_SUBCATEGORY_LABELS[subCategory]) ||
      (category && WARDROBE_CATEGORY_LABELS[category]) ||
      '衣類アイテム';
    name = primaryColorLabel ? primaryColorLabel + ' ' + itemTypeLabel : itemTypeLabel;
  }

  const materialMemo = cleanSingleLine(src.material_memo, 200);
  let confidenceNote = cleanSingleLine(src.confidence_note, 200);
  if (!confidenceNote && parseFailed) {
    confidenceNote = 'AI応答のJSON解析が不完全だったため、手動でタグを確認してください。';
  }

  return {
    name: name,
    category: category,
    sub_category: subCategory,
    colors: colors,
    seasons: seasons,
    material_memo: materialMemo,
    confidence_note: confidenceNote,
  };
}

/**
 * Drive inbox フォルダ内のファイル一覧をフィルタ・整形・新着順ソートする純粋関数
 * @param {Array<Object>} rawFiles
 * @return {Array<{
 *   file_id: string,
 *   name: string,
 *   mime_type: string,
 *   size_bytes: number,
 *   updated_at: string,
 *   thumb_url: string
 * }>}
 */
function formatInboxFiles(rawFiles) {
  if (!Array.isArray(rawFiles)) {
    return [];
  }

  const valid = [];
  for (let i = 0; i < rawFiles.length; i += 1) {
    const entry = rawFiles[i];
    if (!entry || typeof entry !== 'object') continue;
    if (entry.trashed === true) continue;

    const fileId = String(entry.file_id || '').trim();
    if (!fileId) continue;

    const mimeType = String(entry.mime_type || '').trim().toLowerCase();
    if (mimeType.indexOf('image/') !== 0) continue;

    const name = String(entry.name || '').trim() || fileId;
    const rawSize = Number(entry.size_bytes);
    const sizeBytes = Number.isFinite(rawSize) && rawSize >= 0 ? Math.floor(rawSize) : 0;

    let updatedIso = '';
    if (entry.updated_at && typeof entry.updated_at.toISOString === 'function') {
      updatedIso = entry.updated_at.toISOString();
    } else if (entry.updated_at != null && String(entry.updated_at).trim()) {
      const parsedMs = Date.parse(String(entry.updated_at).trim());
      updatedIso = Number.isNaN(parsedMs)
        ? String(entry.updated_at).trim()
        : new Date(parsedMs).toISOString();
    }

    valid.push({
      file_id: fileId,
      name: name,
      mime_type: mimeType,
      size_bytes: sizeBytes,
      updated_at: updatedIso,
      thumb_url: buildDriveImageUrl(fileId, 600),
    });
  }

  valid.sort((a, b) => {
    const msA = Date.parse(a.updated_at || '');
    const msB = Date.parse(b.updated_at || '');
    const validA = !Number.isNaN(msA);
    const validB = !Number.isNaN(msB);
    if (validA && validB && msA !== msB) {
      return msB - msA; // newest first
    }
    if (validA !== validB) {
      return validB ? 1 : -1;
    }
    return a.name.localeCompare(b.name);
  });

  return valid;
}

/**
 * import_inbox_file ペイロードの検証・正規化
 * @param {Object} payload
 * @return {{
 *   file_id: string,
 *   thumb: null | { filename: string, mime_type: string, clean_base64: string }
 * }}
 */
function parseImportInboxPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createApiError('BAD_REQUEST', 'import_inbox_file の payload が不正です。');
  }

  const fileId = payload.file_id != null ? String(payload.file_id).trim() : '';
  if (!fileId) {
    throw createApiError('BAD_REQUEST', '取り込み対象の file_id は必須です。');
  }

  const rawThumbBase64 = payload.thumb_base64 != null ? String(payload.thumb_base64).trim() : '';
  if (!rawThumbBase64) {
    return {
      file_id: fileId,
      thumb: null,
    };
  }

  let inferredMime = '';
  let cleanThumbBase64 = rawThumbBase64;
  const dataUriMatch = rawThumbBase64.match(/^data:([^;]+);base64,([\s\S]+)$/);
  if (dataUriMatch) {
    inferredMime = String(dataUriMatch[1] || '').trim().toLowerCase();
    cleanThumbBase64 = String(dataUriMatch[2] || '').trim();
  }
  cleanThumbBase64 = cleanThumbBase64.replace(/\s+/g, '');

  if (!cleanThumbBase64) {
    throw createApiError('BAD_REQUEST', 'thumb_base64 の中身が空です。');
  }

  const explicitMime = payload.thumb_mime_type != null
    ? String(payload.thumb_mime_type).trim().toLowerCase()
    : '';
  const thumbMimeType = explicitMime || inferredMime || 'image/webp';
  if (thumbMimeType.indexOf('image/') !== 0) {
    throw createApiError('BAD_REQUEST', 'thumb_mime_type は image/* 形式で指定してください。');
  }

  const defaultExt = thumbMimeType === 'image/jpeg' ? 'jpg' : 'webp';
  const thumbFilename =
    (payload.thumb_filename != null ? String(payload.thumb_filename).trim() : '') ||
    'item_' + fileId + '_thumb.' + defaultExt;

  return {
    file_id: fileId,
    thumb: {
      filename: thumbFilename,
      mime_type: thumbMimeType,
      clean_base64: cleanThumbBase64,
    },
  };
}

/**
 * 取り込み対象ファイルの親フォルダ構成を検証し、重複取り込みを防止する純粋関数
 * @param {Array<string>} parentFolderIds
 * @param {string} inboxFolderId
 * @param {string} photoFolderId
 * @return {boolean}
 */
function validateInboxFileMembership(parentFolderIds, inboxFolderId, photoFolderId) {
  const parents = Array.isArray(parentFolderIds) ? parentFolderIds : [];
  const cleanInboxId = String(inboxFolderId || '').trim();
  const cleanPhotoId = String(photoFolderId || '').trim();

  if (cleanInboxId && parents.indexOf(cleanInboxId) !== -1) {
    return true;
  }
  if (cleanPhotoId && parents.indexOf(cleanPhotoId) !== -1) {
    throw createApiError(
      'BAD_REQUEST',
      '指定されたファイルは既に photos フォルダへ取り込み済みです。'
    );
  }
  throw createApiError(
    'NOT_FOUND',
    '指定されたファイルは inbox フォルダ内に存在しません（移動または削除済みの可能性があります）。'
  );
}

/**
 * GEMINI_STYLIST_MODEL スクリプトプロパティを解決・検証する（未設定時は gemini-2.5-pro）
 * @param {unknown} configuredModel
 * @return {string}
 */
function resolveGeminiStylistModel(configuredModel) {
  let raw = configuredModel == null ? '' : String(configuredModel).trim();
  if (raw.indexOf('models/') === 0) {
    raw = raw.slice('models/'.length).trim();
  }
  const model = raw || DEFAULT_GEMINI_STYLIST_MODEL;
  if (!/^[a-zA-Z0-9._-]+$/.test(model)) {
    throw createApiError(
      'CONFIG_ERROR',
      'スクリプトプロパティ GEMINI_STYLIST_MODEL の形式が不正です: ' + model
    );
  }
  return model;
}

/**
 * 1行テキストを安全に整形する内部ヘルパー
 * @param {unknown} val
 * @param {number} maxLen
 * @return {string}
 */
function cleanAiTextField_(val, maxLen) {
  if (typeof val !== 'string') return '';
  return val
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Gemini の出力（オブジェクトまたは Markdown コードフェンス付き文字列）から JSON を安全に抽出する内部ヘルパー
 * @param {unknown} rawInput
 * @return {{ parsed: Object | Array<unknown> | null, parseFailed: boolean }}
 */
function extractStructuredJsonFromAiOutput_(rawInput) {
  if (rawInput && typeof rawInput === 'object') {
    return { parsed: rawInput, parseFailed: false };
  }
  if (typeof rawInput !== 'string') {
    return { parsed: null, parseFailed: true };
  }

  let text = rawInput.trim();
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    text = fenceMatch[1].trim();
  }
  if (!text) {
    return { parsed: null, parseFailed: true };
  }

  try {
    const direct = JSON.parse(text);
    if (direct && typeof direct === 'object') {
      return { parsed: direct, parseFailed: false };
    }
    return { parsed: null, parseFailed: true };
  } catch (_firstErr) {
    const firstBrace = text.indexOf('{');
    const lastBrace = text.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        const objCandidate = JSON.parse(text.slice(firstBrace, lastBrace + 1));
        if (objCandidate && typeof objCandidate === 'object') {
          return { parsed: objCandidate, parseFailed: false };
        }
      } catch (_secondErr) {
        // fall through to array fallback
      }
    }

    const firstBracket = text.indexOf('[');
    const lastBracket = text.lastIndexOf(']');
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      try {
        const arrCandidate = JSON.parse(text.slice(firstBracket, lastBracket + 1));
        if (Array.isArray(arrCandidate)) {
          return { parsed: arrCandidate, parseFailed: false };
        }
      } catch (_thirdErr) {
        // ignore
      }
    }
    return { parsed: null, parseFailed: true };
  }
}

/**
 * 候補ワードローブ要約リスト (`items_summary`) を検証・正規化する純粋関数
 * @param {unknown} rawList
 * @param {{ allowEmpty?: boolean }=} options
 * @return {Array<{
 *   id: string,
 *   name: string,
 *   category: string,
 *   sub_category: string,
 *   colors: string,
 *   seasons: string,
 *   storage_type: string,
 *   material_memo: string
 * }>}
 */
function sanitizeItemsSummaryList(rawList, options) {
  const allowEmpty = Boolean(options && options.allowEmpty);
  if (rawList === undefined || rawList === null) {
    if (allowEmpty) return [];
    throw createApiError('BAD_REQUEST', 'items_summary には衣類要約の配列を指定してください。');
  }
  if (!Array.isArray(rawList)) {
    throw createApiError('BAD_REQUEST', 'items_summary は配列である必要があります。');
  }

  const normalized = [];
  const seenIds = {};
  for (let i = 0; i < rawList.length; i += 1) {
    const item = rawList[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const id = item.id != null ? String(item.id).trim() : '';
    if (!id || seenIds[id]) continue;
    seenIds[id] = true;

    const name = cleanAiTextField_(item.name != null ? String(item.name) : '', 100) || '衣類アイテム';
    const category = cleanAiTextField_(item.category != null ? String(item.category) : '', 40);
    const subCategory = cleanAiTextField_(
      item.sub_category != null ? String(item.sub_category) : '',
      40
    );
    const colors = normalizeCsvField(item.colors, '').slice(0, 80);
    const seasons = normalizeCsvField(item.seasons, '').slice(0, 60);
    const storageType = cleanAiTextField_(
      item.storage_type != null ? String(item.storage_type) : '',
      30
    );
    const materialMemo = cleanAiTextField_(
      item.material_memo != null ? String(item.material_memo) : '',
      140
    );

    normalized.push({
      id: id,
      name: name,
      category: category,
      sub_category: subCategory,
      colors: colors,
      seasons: seasons,
      storage_type: storageType,
      material_memo: materialMemo,
    });

    if (normalized.length >= MAX_ITEMS_SUMMARY_COUNT) break;
  }

  if (!allowEmpty && normalized.length === 0) {
    throw createApiError(
      'BAD_REQUEST',
      'items_summary に有効なアイテム（id 付き）が1件も含まれていません。'
    );
  }

  return normalized;
}

/**
 * suggest_outfits ペイロードを検証・正規化する純粋関数
 * @param {unknown} payload
 * @return {{
 *   items_summary: Array<Object>,
 *   weather: Object | null,
 *   tpo: string,
 *   anchor_item_id: string,
 *   note: string
 * }}
 */
function parseSuggestOutfitsPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createApiError('BAD_REQUEST', 'suggest_outfits の payload が不正です。');
  }

  const itemsSummary = sanitizeItemsSummaryList(payload.items_summary, { allowEmpty: false });

  let weather = null;
  if (payload.weather !== undefined && payload.weather !== null) {
    if (typeof payload.weather !== 'object' || Array.isArray(payload.weather)) {
      throw createApiError('BAD_REQUEST', 'weather は JSON オブジェクトで指定してください。');
    }
    const w = payload.weather;
    const toFiniteOrNull = (v) => {
      if (v === undefined || v === null || v === '') return null;
      const num = Number(v);
      return Number.isFinite(num) ? Math.round(num * 10) / 10 : null;
    };
    weather = {
      location_name: cleanAiTextField_(w.location_name, 60),
      date: cleanAiTextField_(w.date, 20),
      temp_max_c: toFiniteOrNull(w.temp_max_c),
      temp_min_c: toFiniteOrNull(w.temp_min_c),
      precip_prob_max: toFiniteOrNull(w.precip_prob_max),
      weather_code: toFiniteOrNull(w.weather_code),
      weather_label: cleanAiTextField_(w.weather_label, 40),
      is_manual: Boolean(w.is_manual),
    };
  }

  const tpo = normalizeCsvField(payload.tpo, '').slice(0, 120);
  const anchorItemId = payload.anchor_item_id != null
    ? String(payload.anchor_item_id).trim()
    : '';

  if (anchorItemId) {
    let foundAnchor = false;
    for (let i = 0; i < itemsSummary.length; i += 1) {
      if (itemsSummary[i].id === anchorItemId) {
        foundAnchor = true;
        break;
      }
    }
    if (!foundAnchor) {
      throw createApiError(
        'BAD_REQUEST',
        '指定された起点アイテム (anchor_item_id) が items_summary 内に存在しません: ' + anchorItemId
      );
    }
  }

  const note = payload.note != null
    ? cleanAiTextField_(String(payload.note), 400)
    : '';

  return {
    items_summary: itemsSummary,
    weather: weather,
    tpo: tpo,
    anchor_item_id: anchorItemId,
    note: note,
  };
}

/**
 * suggest_outfits 用の Gemini プロンプトを構築する純粋関数
 * @param {Object} parsedPayload
 * @return {string}
 */
function buildGeminiOutfitPrompt(parsedPayload) {
  const weather = parsedPayload.weather;
  let weatherDesc = '未指定（季節とTPOに合わせて提案してください）';
  if (weather) {
    const parts = [];
    if (weather.location_name) parts.push('地域: ' + weather.location_name);
    if (weather.weather_label) parts.push('天気: ' + weather.weather_label);
    if (weather.temp_max_c !== null || weather.temp_min_c !== null) {
      parts.push(
        '気温: 最高' +
          (weather.temp_max_c !== null ? weather.temp_max_c + '℃' : '--') +
          ' / 最低' +
          (weather.temp_min_c !== null ? weather.temp_min_c + '℃' : '--')
      );
    }
    if (weather.precip_prob_max !== null) {
      parts.push('最大降水確率: ' + weather.precip_prob_max + '%');
    }
    if (parts.length > 0) {
      weatherDesc = parts.join(' / ');
    }
  }

  const anchorLine = parsedPayload.anchor_item_id
    ? '必須起点アイテムID (anchor_item_id): "' +
      parsedPayload.anchor_item_id +
      '" ※すべての提案の item_ids に必ずこの ID を含めて着回しを提案してください。'
    : '起点アイテム指定: なし（候補全体からバランス良く組み合わせてください）';

  return [
    'あなたは個人向けワードローブ管理アプリ「HANGER」の専属AIパーソナルスタイリストです。',
    '以下の候補ワードローブ一覧（items_summary）の中にある実在のアイテムIDのみを使い、今日の天気・TPO・気分に最適なコーディネートを最大3パターン提案してください。',
    'Markdown のコードフェンスや前後の説明文は一切含めず、厳密な JSON オブジェクトのみを出力してください。',
    '',
    '【重要な制約】',
    '1. item_ids には必ず items_summary 内に存在する "id" 文字列のみを指定してください（架空のIDや名前を入れないこと）。',
    '2. 1つのコーディネートは原則としてトップス＋ボトムス（またはワンピース）を軸に、気温・雨天に応じてアウター・シューズ・バッグ・小物を組み合わせてください。',
    '3. ' + anchorLine,
    '',
    '【今日の条件】',
    '- 天気情報: ' + weatherDesc,
    '- TPO・気分: ' + (parsedPayload.tpo || '日常・おまかせ'),
    '- 補足メモ: ' + (parsedPayload.note || 'なし'),
    '',
    '【候補ワードローブ (items_summary)】',
    JSON.stringify(parsedPayload.items_summary),
    '',
    '【出力 JSON スキーマ】',
    '{',
    '  "suggestions": [',
    '    {',
    '      "title": "日本語の魅力的でわかりやすいコーデ名（例: 雨の日も快適な撥水コート×知的カフェ作業スタイル）",',
    '      "item_ids": ["実在するアイテムID1", "実在するアイテムID2"],',
    '      "tpo_tags": ["雨の日", "カフェ作業"],',
    '      "temp_range": "想定気温帯（例: 10〜16℃）",',
    '      "reason": "この組み合わせを選んだ理由（気温・降水確率・配色・素材感の観点から日本語で簡潔に）",',
    '      "styling_tip": "袖まくり・タックイン・小物使いなど着こなしのワンポイントアドバイス（日本語1文）"',
    '    }',
    '  ]',
    '}',
  ].join('\n');
}

/**
 * suggest_outfits の Gemini 出力をサニタイズ・検証する純粋関数。
 * - Markdown コードフェンス除去
 * - items_summary に存在しない架空 item_id の除外＆重複排除
 * - anchor_item_id が指定されている場合は全提案で確実に維持
 * - 最大3件に制限
 * @param {unknown} rawInput
 * @param {Array<Object>} itemsSummary
 * @param {string=} anchorItemId
 * @return {{
 *   suggestions: Array<{
 *     title: string,
 *     item_ids: Array<string>,
 *     tpo_tags: Array<string>,
 *     temp_range: string,
 *     reason: string,
 *     styling_tip: string
 *   }>
 * }}
 */
function sanitizeOutfitSuggestions(rawInput, itemsSummary, anchorItemId) {
  const validIdSet = {};
  const summaryArr = Array.isArray(itemsSummary) ? itemsSummary : [];
  for (let i = 0; i < summaryArr.length; i += 1) {
    const entry = summaryArr[i];
    if (entry && entry.id != null) {
      const cleanId = String(entry.id).trim();
      if (cleanId) validIdSet[cleanId] = true;
    }
  }

  const cleanAnchor = anchorItemId != null ? String(anchorItemId).trim() : '';
  const validAnchorId = cleanAnchor && validIdSet[cleanAnchor] ? cleanAnchor : '';

  const extracted = extractStructuredJsonFromAiOutput_(rawInput);
  let rawList = [];
  if (Array.isArray(extracted.parsed)) {
    rawList = extracted.parsed;
  } else if (extracted.parsed && typeof extracted.parsed === 'object') {
    if (Array.isArray(extracted.parsed.suggestions)) {
      rawList = extracted.parsed.suggestions;
    } else if (Array.isArray(extracted.parsed.outfits)) {
      rawList = extracted.parsed.outfits;
    }
  }

  const suggestions = [];
  for (let i = 0; i < rawList.length; i += 1) {
    const item = rawList[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;

    const rawIds = Array.isArray(item.item_ids)
      ? item.item_ids
      : splitRawTagTokens_(item.item_ids);
    const validIds = [];
    const seenIds = {};

    for (let j = 0; j < rawIds.length; j += 1) {
      if (rawIds[j] == null) continue;
      const candidateId = String(rawIds[j]).trim();
      if (candidateId && validIdSet[candidateId] && !seenIds[candidateId]) {
        seenIds[candidateId] = true;
        validIds.push(candidateId);
      }
    }

    // 架空IDのみで構成されていた提案は除外する
    if (validIds.length === 0) continue;

    // 1着起点 (anchor_item_id) が有効な場合、先頭に確実に含める（重複なし）
    let finalIds = validIds;
    if (validAnchorId) {
      const restIds = validIds.filter((id) => id !== validAnchorId);
      finalIds = [validAnchorId].concat(restIds);
    }

    const rawTags = splitRawTagTokens_(item.tpo_tags);
    const tpoTags = [];
    const seenTags = {};
    for (let t = 0; t < rawTags.length; t += 1) {
      const tag = cleanAiTextField_(rawTags[t], 24);
      if (tag && !seenTags[tag]) {
        seenTags[tag] = true;
        tpoTags.push(tag);
        if (tpoTags.length >= 6) break;
      }
    }

    const title =
      cleanAiTextField_(item.title, 80) ||
      'おすすめコーディネート案 ' + (suggestions.length + 1);
    const tempRange = cleanAiTextField_(item.temp_range, 40);
    const reason = cleanAiTextField_(item.reason, 400);
    const stylingTip = cleanAiTextField_(item.styling_tip, 300);

    suggestions.push({
      title: title,
      item_ids: finalIds,
      tpo_tags: tpoTags,
      temp_range: tempRange,
      reason: reason,
      styling_tip: stylingTip,
    });

    if (suggestions.length >= 3) break;
  }

  return {
    suggestions: suggestions,
  };
}

/**
 * diagnose_purchase ペイロードを検証・正規化する純粋関数（画像はメモリ上のみ・Drive保存なし）
 * @param {unknown} payload
 * @return {{
 *   mime_type: string,
 *   clean_base64: string,
 *   items_summary: Array<Object>,
 *   note: string
 * }}
 */
function parseDiagnosePurchasePayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createApiError('BAD_REQUEST', 'diagnose_purchase の payload が不正です。');
  }

  const rawBase64 = payload.base64_data != null ? String(payload.base64_data).trim() : '';
  if (!rawBase64) {
    throw createApiError('BAD_REQUEST', 'diagnose_purchase には base64_data が必須です。');
  }

  let inferredMime = '';
  let cleanBase64 = rawBase64;
  const dataUriMatch = rawBase64.match(/^data:([^;]+);base64,([\s\S]+)$/);
  if (dataUriMatch) {
    inferredMime = String(dataUriMatch[1] || '').trim().toLowerCase();
    cleanBase64 = String(dataUriMatch[2] || '').trim();
  }
  cleanBase64 = cleanBase64.replace(/\s+/g, '');
  if (!cleanBase64) {
    throw createApiError('BAD_REQUEST', 'base64_data の中身が空です。');
  }

  const explicitMime = payload.mime_type != null
    ? String(payload.mime_type).trim().toLowerCase()
    : '';
  const mimeType = explicitMime || inferredMime;
  if (!mimeType || mimeType.indexOf('image/') !== 0) {
    throw createApiError(
      'BAD_REQUEST',
      'diagnose_purchase には image/* 形式の mime_type を指定してください。'
    );
  }

  const itemsSummary = sanitizeItemsSummaryList(payload.items_summary, { allowEmpty: true });
  const note = payload.note != null ? cleanAiTextField_(String(payload.note), 400) : '';

  return {
    mime_type: mimeType,
    clean_base64: cleanBase64,
    items_summary: itemsSummary,
    note: note,
  };
}

/**
 * diagnose_purchase 用の Gemini プロンプトを構築する純粋関数
 * @param {Object} parsedPayload
 * @return {string}
 */
function buildGeminiPurchasePrompt(parsedPayload) {
  return [
    'あなたは個人向けワードローブ管理アプリ「HANGER」の買い物アドバイザー兼スタイリストです。',
    '添付された「購入検討中の衣類・ファッションアイテムの写真」を観察し、ユーザーの現在の手持ちワードローブ（items_summary）と照らし合わせて、相性スコア・重複リスク・購入後の着回しシミュレーションを診断してください。',
    'Markdown のコードフェンスや前後の説明文は一切含めず、厳密な JSON オブジェクトのみを出力してください。',
    '',
    '【重要な制約】',
    '1. duplicate_warnings の item_id および suggested_outfits の item_ids には、必ず items_summary 内に実在する "id" のみを指定してください（購入検討中アイテム自身にはIDがないため item_ids に含めず、組み合わせる手持ちアイテムのIDのみを列挙してください）。',
    '2. compatibility_score は 0〜100 の整数で採点してください（着回し力が高く重複が少ないほど高得点、用途・色・シルエットが丸被りしている場合は減点）。',
    '3. verdict は "buy"（買い推奨・好相性）、"consider"（慎重に検討）、"hold"（見送り推奨・重複または着回し難）のいずれか1つにしてください。',
    '',
    '【ユーザーの補足メモ】',
    parsedPayload.note || '特になし',
    '',
    '【現在の手持ちワードローブ (items_summary)】',
    JSON.stringify(parsedPayload.items_summary),
    '',
    '【出力 JSON スキーマ】',
    '{',
    '  "verdict": "buy | consider | hold",',
    '  "compatibility_score": 82,',
    '  "duplicate_warnings": [',
    '    {',
    '      "item_id": "類似している手持ちアイテムの実在ID",',
    '      "reason": "色・カテゴリ・素材・着用シーンがどう重なるかの具体的な日本語説明"',
    '    }',
    '  ],',
    '  "suggested_outfits": [',
    '    {',
    '      "title": "購入検討アイテム＋手持ち服の着回しコーデ名（最大3件）",',
    '      "item_ids": ["組み合わせる手持ちアイテムの実在ID1", "実在ID2"],',
    '      "reason": "この手持ちアイテムと合わせるとどう映えるかの日本語解説"',
    '    }',
    '  ],',
    '  "summary_comment": "総合アドバイス（買うべきか・どんな条件なら買いか・手持ちとのバランス総評を日本語2〜3文で）"',
    '}',
  ].join('\n');
}

/**
 * 相性スコアを 0〜100 の整数へ安全にクランプする内部ヘルパー
 * @param {unknown} rawScore
 * @param {number} fallbackScore
 * @return {number}
 */
function clampCompatibilityScore_(rawScore, fallbackScore) {
  let num = NaN;
  if (typeof rawScore === 'number') {
    num = rawScore;
  } else if (typeof rawScore === 'string' && rawScore.trim() !== '') {
    const cleaned = rawScore.trim().replace(/[^0-9.+-]/g, '');
    if (cleaned) {
      num = Number(cleaned);
    }
  }
  if (!Number.isFinite(num)) {
    return fallbackScore;
  }
  return Math.min(100, Math.max(0, Math.round(num)));
}

/**
 * verdict 文字列を 'buy' | 'consider' | 'hold' へ正規化する内部ヘルパー
 * @param {unknown} rawVerdict
 * @param {number} score
 * @param {number} duplicateCount
 * @return {'buy' | 'consider' | 'hold'}
 */
function normalizePurchaseVerdict_(rawVerdict, score, duplicateCount) {
  const token = typeof rawVerdict === 'string' ? rawVerdict.trim().toLowerCase() : '';
  const map = {
    buy: 'buy',
    recommend: 'buy',
    recommended: 'buy',
    good: 'buy',
    great: 'buy',
    '買い': 'buy',
    'おすすめ': 'buy',
    '買い推奨': 'buy',
    consider: 'consider',
    caution: 'consider',
    neutral: 'consider',
    review: 'consider',
    '検討': 'consider',
    '要検討': 'consider',
    '慎重に検討': 'consider',
    hold: 'hold',
    skip: 'hold',
    pass: 'hold',
    avoid: 'hold',
    duplicate: 'hold',
    '見送り': 'hold',
    '見送り推奨': 'hold',
  };
  if (map[token]) {
    return map[token];
  }
  if (score >= 75 && duplicateCount === 0) {
    return 'buy';
  }
  if (score < 45) {
    return 'hold';
  }
  return 'consider';
}

/**
 * diagnose_purchase の Gemini 出力をサニタイズ・検証する純粋関数。
 * - compatibility_score を 0〜100 にクランプ
 * - duplicate_warnings / suggested_outfits 内の架空 item_id を除去
 * - 部分欠損や JSON 破損時も例外を投げずに安全な診断結果を返す
 * @param {unknown} rawInput
 * @param {Array<Object>} itemsSummary
 * @return {{
 *   verdict: 'buy' | 'consider' | 'hold',
 *   compatibility_score: number,
 *   duplicate_warnings: Array<{ item_id: string, reason: string }>,
 *   suggested_outfits: Array<{ title: string, item_ids: Array<string>, reason: string }>,
 *   summary_comment: string
 * }}
 */
function sanitizePurchaseDiagnosis(rawInput, itemsSummary) {
  const validIdSet = {};
  const summaryArr = Array.isArray(itemsSummary) ? itemsSummary : [];
  for (let i = 0; i < summaryArr.length; i += 1) {
    const entry = summaryArr[i];
    if (entry && entry.id != null) {
      const cleanId = String(entry.id).trim();
      if (cleanId) validIdSet[cleanId] = true;
    }
  }

  const extracted = extractStructuredJsonFromAiOutput_(rawInput);
  const src =
    extracted.parsed && !Array.isArray(extracted.parsed) ? extracted.parsed : {};

  const score = clampCompatibilityScore_(src.compatibility_score, 50);

  const duplicateWarnings = [];
  const seenDupIds = {};
  const rawDups = Array.isArray(src.duplicate_warnings) ? src.duplicate_warnings : [];
  for (let i = 0; i < rawDups.length; i += 1) {
    const dup = rawDups[i];
    if (!dup || typeof dup !== 'object' || Array.isArray(dup)) continue;
    const itemId = dup.item_id != null ? String(dup.item_id).trim() : '';
    if (!itemId || !validIdSet[itemId] || seenDupIds[itemId]) continue;
    seenDupIds[itemId] = true;

    const reason =
      cleanAiTextField_(dup.reason, 300) ||
      '色味やカテゴリの用途が近く、着用機会が重なる可能性があります。';
    duplicateWarnings.push({
      item_id: itemId,
      reason: reason,
    });
    if (duplicateWarnings.length >= 5) break;
  }

  const suggestedOutfits = [];
  const rawOutfits = Array.isArray(src.suggested_outfits) ? src.suggested_outfits : [];
  for (let i = 0; i < rawOutfits.length; i += 1) {
    const outfit = rawOutfits[i];
    if (!outfit || typeof outfit !== 'object' || Array.isArray(outfit)) continue;

    const rawIds = Array.isArray(outfit.item_ids)
      ? outfit.item_ids
      : splitRawTagTokens_(outfit.item_ids);
    const validIds = [];
    const seenIds = {};
    for (let j = 0; j < rawIds.length; j += 1) {
      if (rawIds[j] == null) continue;
      const cid = String(rawIds[j]).trim();
      if (cid && validIdSet[cid] && !seenIds[cid]) {
        seenIds[cid] = true;
        validIds.push(cid);
      }
    }
    if (validIds.length === 0) continue;

    const title =
      cleanAiTextField_(outfit.title, 80) ||
      '着回しシミュレーション案 ' + (suggestedOutfits.length + 1);
    const reason = cleanAiTextField_(outfit.reason, 350);

    suggestedOutfits.push({
      title: title,
      item_ids: validIds,
      reason: reason,
    });
    if (suggestedOutfits.length >= 3) break;
  }

  const verdict = normalizePurchaseVerdict_(
    src.verdict,
    score,
    duplicateWarnings.length
  );

  let summaryComment = cleanAiTextField_(src.summary_comment, 600);
  if (!summaryComment) {
    if (extracted.parseFailed) {
      summaryComment =
        'AI応答のJSON解析が不完全だったため参考値を表示しています。必要に応じて補足メモを添えて再診断してください。';
    } else if (verdict === 'buy') {
      summaryComment =
        '手持ちアイテムとの重複が少なく、既存のワードローブと幅広く着回せる好相性アイテムです。';
    } else if (verdict === 'hold') {
      summaryComment =
        '手持ちに用途の近いアイテムがあるか、着回しパターンが限られるため慎重な見極めをおすすめします。';
    } else {
      summaryComment =
        '手持ちとの組み合わせ候補と類似アイテムの有無を見比べながら、着用頻度を検討してみてください。';
    }
  }

  return {
    verdict: verdict,
    compatibility_score: score,
    duplicate_warnings: duplicateWarnings,
    suggested_outfits: suggestedOutfits,
    summary_comment: summaryComment,
  };
}

// ============================================================================
// Google Apps Script Runtime Layer (SpreadsheetApp / DriveApp / LockService)
// ============================================================================

/**
 * スクリプトプロパティ一式を取得する
 * @return {Object<string, string>}
 */
function getAppConfig_() {
  const props = PropertiesService.getScriptProperties().getProperties();
  return {
    apiPasscode: (props[SCRIPT_PROP_KEYS.API_PASSCODE] || '').trim(),
    photoFolderId: (props[SCRIPT_PROP_KEYS.PHOTO_FOLDER_ID] || '').trim(),
    thumbFolderId: (props[SCRIPT_PROP_KEYS.THUMB_FOLDER_ID] || '').trim(),
    inboxFolderId: (props[SCRIPT_PROP_KEYS.INBOX_FOLDER_ID] || '').trim(),
    geminiApiKey: (props[SCRIPT_PROP_KEYS.GEMINI_API_KEY] || '').trim(),
    geminiTagModel: resolveGeminiTagModel(props[SCRIPT_PROP_KEYS.GEMINI_TAG_MODEL]),
    geminiStylistModel: resolveGeminiStylistModel(
      props[SCRIPT_PROP_KEYS.GEMINI_STYLIST_MODEL]
    ),
  };
}

/**
 * JSON レスポンス用 TextOutput を生成する
 * @param {Object} bodyObj
 * @return {GoogleAppsScript.Content.TextOutput}
 */
function createJsonOutput_(bodyObj) {
  return ContentService
    .createTextOutput(JSON.stringify(bodyObj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * LockService.getScriptLock() で書き込み処理を直列化する
 * @param {function(): *} callback
 * @return {*}
 */
function withScriptLock_(callback) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(LOCK_TIMEOUT_MS);
  } catch (_lockErr) {
    throw createApiError(
      'LOCK_TIMEOUT',
      '他の更新処理が実行中のためロックを取得できませんでした。数秒後に再試行してください。'
    );
  }
  try {
    const result = callback();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

/**
 * 3つのシート（items, outfits, locations）を冪等に作成・ヘッダー初期化する。
 * GAS エディタから手動実行する初期セットアップ用関数。
 * @return {{ sheets: Array<string> }}
 */
function initSheets() {
  return withScriptLock_(() => {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) {
      throw createApiError(
        'CONFIG_ERROR',
        'アクティブなスプレッドシートが見つかりません。hanger-db にバインドされたスクリプトから実行してください。'
      );
    }

    const sheetNames = Object.keys(SCHEMAS);
    sheetNames.forEach((name) => {
      const expectedHeaders = SCHEMAS[name];
      let sheet = ss.getSheetByName(name);
      if (!sheet) {
        sheet = ss.insertSheet(name);
      }

      const lastRow = sheet.getLastRow();
      const lastCol = sheet.getLastColumn();

      if (lastRow === 0 || lastCol === 0) {
        sheet.getRange(1, 1, 1, expectedHeaders.length).setValues([expectedHeaders]);
        sheet.setFrozenRows(1);
      } else {
        const currentHeaders = sheet
          .getRange(1, 1, 1, lastCol)
          .getValues()[0]
          .map((h) => String(h || '').trim());
        const missingHeaders = expectedHeaders.filter((h) => currentHeaders.indexOf(h) === -1);
        if (missingHeaders.length > 0) {
          sheet
            .getRange(1, lastCol + 1, 1, missingHeaders.length)
            .setValues([missingHeaders]);
        }
        if (sheet.getFrozenRows() < 1) {
          sheet.setFrozenRows(1);
        }
      }
    });

    return { sheets: sheetNames };
  });
}

/**
 * 既存の全3シートを走査し、id が空のデータ行へ UUID を補完する。
 * スプレッドシート上で直接手入力した行がある場合に GAS エディタから実行可能。
 * @return {{ updated: Object<string, number> }}
 */
function backfillIds() {
  return withScriptLock_(() => {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const nowIso = new Date().toISOString();
    const summary = {};

    Object.keys(SCHEMAS).forEach((sheetName) => {
      const sheet = ss.getSheetByName(sheetName);
      if (!sheet || sheet.getLastRow() <= 1) {
        summary[sheetName] = 0;
        return;
      }

      const values = sheet.getDataRange().getValues();
      const headers = values[0].map((h) => String(h || '').trim());
      const idIdx = headers.indexOf('id');
      const createdIdx = headers.indexOf('created_at');
      const updatedIdx = headers.indexOf('updated_at');

      if (idIdx === -1) {
        summary[sheetName] = 0;
        return;
      }

      let count = 0;
      for (let r = 1; r < values.length; r += 1) {
        const row = values[r];
        if (isBlankRow(row)) continue;

        const currentId = String(row[idIdx] || '').trim();
        if (!currentId) {
          row[idIdx] = Utilities.getUuid();
          if (createdIdx !== -1 && !row[createdIdx]) {
            row[createdIdx] = nowIso;
          }
          if (updatedIdx !== -1 && !row[updatedIdx]) {
            row[updatedIdx] = nowIso;
          }
          sheet.getRange(r + 1, 1, 1, headers.length).setValues([row]);
          count += 1;
        }
      }
      summary[sheetName] = count;
    });

    return { updated: summary };
  });
}

/**
 * 対象シートを取得する（未作成の場合は CONFIG_ERROR）
 * @param {string} sheetName
 * @return {GoogleAppsScript.Spreadsheet.Sheet}
 */
function getRequiredSheet_(sheetName) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss ? ss.getSheetByName(sheetName) : null;
  if (!sheet) {
    throw createApiError(
      'CONFIG_ERROR',
      'シート "' + sheetName + '" が存在しません。GAS エディタで initSheets() を実行してください。'
    );
  }
  return sheet;
}

/**
 * シート内の全レコードと行インデックス情報を取得する
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {Array<string>} schemaHeaders
 * @return {{ actualHeaders: Array<string>, records: Array<{ rowNumber: number, data: Object }> }}
 */
function readSheetRecords_(sheet, schemaHeaders) {
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow === 0 || lastCol === 0) {
    return { actualHeaders: schemaHeaders.slice(), records: [] };
  }
  const values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const actualHeaders = values[0].map((h) => String(h || '').trim());
  const records = [];
  for (let r = 1; r < values.length; r += 1) {
    if (isBlankRow(values[r])) continue;
    records.push({
      rowNumber: r + 1, // 1-indexed sheet row number
      data: rowToObject(schemaHeaders, values[r], actualHeaders),
    });
  }
  return { actualHeaders: actualHeaders, records: records };
}

/**
 * オブジェクトをシートの実際の列順に合わせて1行配列へ変換する
 * @param {Array<string>} actualHeaders
 * @param {Array<string>} schemaHeaders
 * @param {Object} obj
 * @return {Array<string>}
 */
function mapObjectToSheetColumns_(actualHeaders, schemaHeaders, obj) {
  const cols = actualHeaders.length > 0 ? actualHeaders : schemaHeaders;
  return cols.map((col) => {
    if (obj[col] === undefined || obj[col] === null) {
      if (col === 'ai_tags_json') return '{}';
      if (col === 'item_ids_json') return '[]';
      return '';
    }
    return String(obj[col]);
  });
}

// ============================================================================
// Action Handlers
// ============================================================================

function handlePing_(config, serverTime) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheetsStatus = {
    items: Boolean(ss && ss.getSheetByName('items')),
    outfits: Boolean(ss && ss.getSheetByName('outfits')),
    locations: Boolean(ss && ss.getSheetByName('locations')),
  };
  const foldersConfigured = {
    photo: Boolean(config.photoFolderId),
    thumb: Boolean(config.thumbFolderId),
    inbox: Boolean(config.inboxFolderId),
  };

  return {
    status: 'ok',
    sheets: sheetsStatus,
    folders_configured: foldersConfigured,
    gemini_configured: Boolean(config.geminiApiKey),
    gemini_tag_model: config.geminiTagModel,
    gemini_stylist_model: config.geminiStylistModel,
    server_time: serverTime,
  };
}

function handleListAll_(payload, serverTime) {
  const since = payload && payload.since ? String(payload.since) : '';

  const readObjects = (sheetName) => {
    const sheet = getRequiredSheet_(sheetName);
    if (sheet.getLastRow() <= 1) return [];
    const values = sheet.getDataRange().getValues();
    const all = sheetValuesToObjects(SCHEMAS[sheetName], values);
    return filterBySince(all, since);
  };

  return {
    items: readObjects('items'),
    outfits: readObjects('outfits'),
    locations: readObjects('locations'),
    server_time: serverTime,
  };
}

function handleUpsertRecord_(sheetName, payload, prepareFn, responseKey, nowIso) {
  const schemaHeaders = SCHEMAS[sheetName];
  const sheet = getRequiredSheet_(sheetName);
  const snapshot = readSheetRecords_(sheet, schemaHeaders);

  const rawInner = payload && payload[responseKey] && typeof payload[responseKey] === 'object'
    ? payload[responseKey]
    : (payload || {});
  const targetId = rawInner.id ? String(rawInner.id).trim() : '';

  let existingEntry = null;
  if (targetId) {
    for (let i = 0; i < snapshot.records.length; i += 1) {
      if (snapshot.records[i].data.id === targetId) {
        existingEntry = snapshot.records[i];
        break;
      }
    }
  }

  const nextObj = prepareFn(
    payload,
    existingEntry ? existingEntry.data : null,
    nowIso,
    () => Utilities.getUuid()
  );

  const rowValues = mapObjectToSheetColumns_(snapshot.actualHeaders, schemaHeaders, nextObj);
  if (existingEntry) {
    sheet.getRange(existingEntry.rowNumber, 1, 1, rowValues.length).setValues([rowValues]);
  } else {
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, schemaHeaders.length).setValues([schemaHeaders]);
      sheet.setFrozenRows(1);
    }
    sheet.appendRow(objectToRow(
      snapshot.actualHeaders.length > 0 ? snapshot.actualHeaders : schemaHeaders,
      nextObj
    ));
  }

  const res = { created: !existingEntry };
  res[responseKey] = nextObj;
  return res;
}

function handleDeleteItem_(payload, nowIso) {
  const targetId = payload && payload.id ? String(payload.id).trim() : '';
  if (!targetId) {
    throw createApiError('BAD_REQUEST', '削除対象の id (UUID) は必須です。');
  }
  const hardDelete = Boolean(payload && payload.hard === true);
  const sheet = getRequiredSheet_('items');
  const snapshot = readSheetRecords_(sheet, SCHEMAS.items);

  let targetEntry = null;
  for (let i = 0; i < snapshot.records.length; i += 1) {
    if (snapshot.records[i].data.id === targetId) {
      targetEntry = snapshot.records[i];
      break;
    }
  }
  if (!targetEntry) {
    throw createApiError('NOT_FOUND', '指定された id のアイテムが見つかりません: ' + targetId);
  }

  if (hardDelete) {
    sheet.deleteRow(targetEntry.rowNumber);
    return {
      id: targetId,
      deleted: true,
      mode: 'hard',
      updated_at: nowIso,
    };
  }

  const archived = applySoftDeleteItem(targetEntry.data, nowIso);
  const rowValues = mapObjectToSheetColumns_(snapshot.actualHeaders, SCHEMAS.items, archived);
  sheet.getRange(targetEntry.rowNumber, 1, 1, rowValues.length).setValues([rowValues]);

  return {
    id: targetId,
    deleted: true,
    mode: 'archived',
    updated_at: nowIso,
  };
}

function handleHardDeleteById_(sheetName, payload) {
  const targetId = payload && payload.id ? String(payload.id).trim() : '';
  if (!targetId) {
    throw createApiError('BAD_REQUEST', '削除対象の id (UUID) は必須です。');
  }
  const sheet = getRequiredSheet_(sheetName);
  const snapshot = readSheetRecords_(sheet, SCHEMAS[sheetName]);

  let targetEntry = null;
  for (let i = 0; i < snapshot.records.length; i += 1) {
    if (snapshot.records[i].data.id === targetId) {
      targetEntry = snapshot.records[i];
      break;
    }
  }
  if (!targetEntry) {
    throw createApiError('NOT_FOUND', '指定された id のレコードが見つかりません: ' + targetId);
  }

  sheet.deleteRow(targetEntry.rowNumber);
  return {
    id: targetId,
    deleted: true,
  };
}

function handleBatchMoveItems_(payload, nowIso) {
  const sheet = getRequiredSheet_('items');
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();

  if (lastRow <= 1 || lastCol === 0) {
    const emptyOutcome = applyBatchMoveItems([], payload, nowIso);
    return emptyOutcome.result;
  }

  const range = sheet.getRange(1, 1, lastRow, lastCol);
  const values = range.getValues();
  const actualHeaders = values[0].map((h) => String(h || '').trim());

  const rowMapping = [];
  const currentItems = [];
  for (let r = 1; r < values.length; r += 1) {
    if (isBlankRow(values[r])) continue;
    rowMapping.push(r); // index into values[]
    currentItems.push(rowToObject(SCHEMAS.items, values[r], actualHeaders));
  }

  const outcome = applyBatchMoveItems(currentItems, payload, nowIso);

  if (outcome.result.updated_count > 0) {
    for (let i = 0; i < outcome.nextItems.length; i += 1) {
      const sheetRowIndex = rowMapping[i];
      values[sheetRowIndex] = mapObjectToSheetColumns_(
        actualHeaders,
        SCHEMAS.items,
        outcome.nextItems[i]
      );
    }
    range.setValues(values);
  }

  return outcome.result;
}

function handleUploadImage_(config, payload) {
  const parsed = parseUploadImagePayload(payload);
  const folderId = parsed.target === 'photo' ? config.photoFolderId : config.thumbFolderId;
  const propName = parsed.target === 'photo'
    ? SCRIPT_PROP_KEYS.PHOTO_FOLDER_ID
    : SCRIPT_PROP_KEYS.THUMB_FOLDER_ID;

  if (!folderId) {
    throw createApiError(
      'CONFIG_ERROR',
      'スクリプトプロパティ ' + propName + ' が設定されていません。'
    );
  }

  let folder;
  try {
    folder = DriveApp.getFolderById(folderId);
  } catch (_err) {
    throw createApiError(
      'CONFIG_ERROR',
      '指定された Google Drive フォルダ (' + propName + ') にアクセスできません。ID と権限を確認してください。'
    );
  }

  let bytes;
  try {
    bytes = Utilities.base64Decode(parsed.clean_base64);
  } catch (_err) {
    throw createApiError('BAD_REQUEST', 'base64_data のデコードに失敗しました。');
  }

  const blob = Utilities.newBlob(bytes, parsed.mime_type, parsed.filename);
  const file = folder.createFile(blob);
  const fileId = file.getId();

  return {
    file_id: fileId,
    url: buildDriveImageUrl(fileId, 600),
    target: parsed.target,
  };
}

function handleAnalyzeImage_(config, payload) {
  if (!config.geminiApiKey) {
    throw createApiError(
      'CONFIG_ERROR',
      'スクリプトプロパティ GEMINI_API_KEY が設定されていません。'
    );
  }

  const parsed = parseAnalyzeImagePayload(payload);
  let mimeType = parsed.mime_type;
  let cleanBase64 = parsed.clean_base64;

  if (parsed.source === 'file_id') {
    let file;
    try {
      file = DriveApp.getFileById(parsed.file_id);
    } catch (_err) {
      throw createApiError(
        'NOT_FOUND',
        '指定された Google Drive ファイルが見つかりません: ' + parsed.file_id
      );
    }
    if (typeof file.isTrashed === 'function' && file.isTrashed()) {
      throw createApiError(
        'NOT_FOUND',
        '指定された Google Drive ファイルはゴミ箱内にあります: ' + parsed.file_id
      );
    }
    const sizeBytes = typeof file.getSize === 'function' ? file.getSize() : 0;
    if (sizeBytes > MAX_ANALYZE_IMAGE_BYTES) {
      throw createApiError(
        'BAD_REQUEST',
        '解析対象の画像ファイルサイズが大きすぎます（上限 18MB）。'
      );
    }
    const blob = file.getBlob();
    mimeType = String(blob.getContentType() || file.getMimeType() || '')
      .trim()
      .toLowerCase();
    if (!mimeType || mimeType.indexOf('image/') !== 0) {
      throw createApiError(
        'BAD_REQUEST',
        '指定されたファイルは画像形式 (image/*) ではありません: ' + (mimeType || 'unknown')
      );
    }
    cleanBase64 = Utilities.base64Encode(blob.getBytes());
  }

  const model = config.geminiTagModel || DEFAULT_GEMINI_TAG_MODEL;
  const endpoint =
    'https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(model) +
    ':generateContent';

  const requestBody = {
    contents: [
      {
        role: 'user',
        parts: [
          { text: buildGeminiTaggingPrompt() },
          {
            inline_data: {
              mime_type: mimeType,
              data: cleanBase64,
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
    },
  };

  let httpResponse;
  try {
    httpResponse = UrlFetchApp.fetch(endpoint, {
      method: 'post',
      contentType: 'application/json',
      headers: {
        'x-goog-api-key': config.geminiApiKey,
      },
      payload: JSON.stringify(requestBody),
      muteHttpExceptions: true,
    });
  } catch (netErr) {
    throw createApiError(
      'AI_ERROR',
      'Gemini API への通信に失敗しました: ' +
        (netErr && netErr.message ? netErr.message : String(netErr))
    );
  }

  const statusCode = httpResponse.getResponseCode();
  const responseBodyText = httpResponse.getContentText();

  if (statusCode < 200 || statusCode >= 300) {
    let apiErrDetail = '';
    try {
      const errObj = JSON.parse(responseBodyText);
      if (errObj && errObj.error && errObj.error.message) {
        apiErrDetail = String(errObj.error.message);
      }
    } catch (_ignore) {
      apiErrDetail = String(responseBodyText || '').slice(0, 180);
    }
    throw createApiError(
      'AI_ERROR',
      'Gemini API 呼び出しに失敗しました (HTTP ' +
        statusCode +
        ', model: ' +
        model +
        ')' +
        (apiErrDetail ? ': ' + apiErrDetail : '')
    );
  }

  let parsedApiResponse;
  try {
    parsedApiResponse = JSON.parse(responseBodyText);
  } catch (_err) {
    throw createApiError('AI_ERROR', 'Gemini API からの応答を JSON として解析できませんでした。');
  }

  const candidateText = extractGeminiResponseText(parsedApiResponse);
  const normalized = sanitizeAiClothingAnalysis(candidateText);

  return Object.assign({}, normalized, {
    model: model,
  });
}

function handleListInbox_(config) {
  if (!config.inboxFolderId) {
    throw createApiError(
      'CONFIG_ERROR',
      'スクリプトプロパティ INBOX_FOLDER_ID が設定されていません。'
    );
  }

  let inboxFolder;
  try {
    inboxFolder = DriveApp.getFolderById(config.inboxFolderId);
  } catch (_err) {
    throw createApiError(
      'CONFIG_ERROR',
      '指定された Google Drive フォルダ (INBOX_FOLDER_ID) にアクセスできません。ID と権限を確認してください。'
    );
  }

  const rawFiles = [];
  const iter = inboxFolder.getFiles();
  while (iter.hasNext()) {
    const file = iter.next();
    rawFiles.push({
      file_id: file.getId(),
      name: file.getName(),
      mime_type: file.getMimeType(),
      size_bytes: file.getSize(),
      updated_at: file.getLastUpdated(),
      trashed: file.isTrashed(),
    });
  }

  const files = formatInboxFiles(rawFiles);
  return {
    files: files,
  };
}

function handleImportInboxFile_(config, payload) {
  const parsed = parseImportInboxPayload(payload);

  if (!config.inboxFolderId) {
    throw createApiError(
      'CONFIG_ERROR',
      'スクリプトプロパティ INBOX_FOLDER_ID が設定されていません。'
    );
  }
  if (!config.photoFolderId) {
    throw createApiError(
      'CONFIG_ERROR',
      'スクリプトプロパティ PHOTO_FOLDER_ID が設定されていません。'
    );
  }
  if (parsed.thumb && !config.thumbFolderId) {
    throw createApiError(
      'CONFIG_ERROR',
      'スクリプトプロパティ THUMB_FOLDER_ID が設定されていません。'
    );
  }

  let inboxFolder;
  let photoFolder;
  let thumbFolder = null;
  try {
    inboxFolder = DriveApp.getFolderById(config.inboxFolderId);
  } catch (_err) {
    throw createApiError(
      'CONFIG_ERROR',
      '指定された Google Drive フォルダ (INBOX_FOLDER_ID) にアクセスできません。'
    );
  }
  try {
    photoFolder = DriveApp.getFolderById(config.photoFolderId);
  } catch (_err) {
    throw createApiError(
      'CONFIG_ERROR',
      '指定された Google Drive フォルダ (PHOTO_FOLDER_ID) にアクセスできません。'
    );
  }
  if (parsed.thumb) {
    try {
      thumbFolder = DriveApp.getFolderById(config.thumbFolderId);
    } catch (_err) {
      throw createApiError(
        'CONFIG_ERROR',
        '指定された Google Drive フォルダ (THUMB_FOLDER_ID) にアクセスできません。'
      );
    }
  }

  let file;
  try {
    file = DriveApp.getFileById(parsed.file_id);
  } catch (_err) {
    throw createApiError(
      'NOT_FOUND',
      '取り込み対象の Google Drive ファイルが見つかりません: ' + parsed.file_id
    );
  }
  if (typeof file.isTrashed === 'function' && file.isTrashed()) {
    throw createApiError(
      'NOT_FOUND',
      '指定されたファイルはゴミ箱内にあります: ' + parsed.file_id
    );
  }

  const parentIds = [];
  const parentIter = file.getParents();
  while (parentIter.hasNext()) {
    parentIds.push(parentIter.next().getId());
  }
  validateInboxFileMembership(parentIds, inboxFolder.getId(), photoFolder.getId());

  const fileMime = String(file.getMimeType() || '').trim().toLowerCase();
  if (!fileMime || fileMime.indexOf('image/') !== 0) {
    throw createApiError(
      'BAD_REQUEST',
      '取り込み対象のファイルが画像形式 (image/*) ではありません: ' + (fileMime || 'unknown')
    );
  }

  if (typeof file.moveTo === 'function') {
    file.moveTo(photoFolder);
  } else {
    photoFolder.addFile(file);
    inboxFolder.removeFile(file);
  }
  const imageFileId = file.getId();

  let thumbFileId = '';
  if (parsed.thumb && thumbFolder) {
    let thumbBytes;
    try {
      thumbBytes = Utilities.base64Decode(parsed.thumb.clean_base64);
    } catch (_err) {
      throw createApiError('BAD_REQUEST', 'thumb_base64 のデコードに失敗しました。');
    }
    const thumbBlob = Utilities.newBlob(
      thumbBytes,
      parsed.thumb.mime_type,
      parsed.thumb.filename
    );
    const thumbFile = thumbFolder.createFile(thumbBlob);
    thumbFileId = thumbFile.getId();
  }

  const effectiveThumbId = thumbFileId || imageFileId;
  return {
    image_file_id: imageFileId,
    thumb_file_id: thumbFileId,
    thumb_url: buildDriveImageUrl(effectiveThumbId, 600),
  };
}

/**
 * Gemini REST API (generateContent) への共通呼び出しヘルパー
 * @param {string} apiKey
 * @param {string} model
 * @param {Array<Object>} parts
 * @param {number} temperature
 * @return {string}
 */
function invokeGeminiGenerateContent_(apiKey, model, parts, temperature) {
  const endpoint =
    'https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(model) +
    ':generateContent';

  const requestBody = {
    contents: [
      {
        role: 'user',
        parts: parts,
      },
    ],
    generationConfig: {
      temperature: typeof temperature === 'number' ? temperature : 0.3,
      responseMimeType: 'application/json',
    },
  };

  let httpResponse;
  try {
    httpResponse = UrlFetchApp.fetch(endpoint, {
      method: 'post',
      contentType: 'application/json',
      headers: {
        'x-goog-api-key': apiKey,
      },
      payload: JSON.stringify(requestBody),
      muteHttpExceptions: true,
    });
  } catch (netErr) {
    throw createApiError(
      'AI_ERROR',
      'Gemini API への通信に失敗しました: ' +
        (netErr && netErr.message ? netErr.message : String(netErr))
    );
  }

  const statusCode = httpResponse.getResponseCode();
  const responseBodyText = httpResponse.getContentText();

  if (statusCode < 200 || statusCode >= 300) {
    let apiErrDetail = '';
    try {
      const errObj = JSON.parse(responseBodyText);
      if (errObj && errObj.error && errObj.error.message) {
        apiErrDetail = String(errObj.error.message);
      }
    } catch (_ignore) {
      apiErrDetail = String(responseBodyText || '').slice(0, 180);
    }
    throw createApiError(
      'AI_ERROR',
      'Gemini API 呼び出しに失敗しました (HTTP ' +
        statusCode +
        ', model: ' +
        model +
        ')' +
        (apiErrDetail ? ': ' + apiErrDetail : '')
    );
  }

  let parsedApiResponse;
  try {
    parsedApiResponse = JSON.parse(responseBodyText);
  } catch (_err) {
    throw createApiError('AI_ERROR', 'Gemini API からの応答を JSON として解析できませんでした。');
  }

  return extractGeminiResponseText(parsedApiResponse);
}

/**
 * Step 3: 天気・TPO・1着起点に基づく AI コーディネート提案
 */
function handleSuggestOutfits_(config, payload) {
  if (!config.geminiApiKey) {
    throw createApiError(
      'CONFIG_ERROR',
      'スクリプトプロパティ GEMINI_API_KEY が設定されていません。'
    );
  }

  const parsed = parseSuggestOutfitsPayload(payload);
  const model = config.geminiStylistModel || DEFAULT_GEMINI_STYLIST_MODEL;
  const candidateText = invokeGeminiGenerateContent_(
    config.geminiApiKey,
    model,
    [{ text: buildGeminiOutfitPrompt(parsed) }],
    0.35
  );

  const sanitized = sanitizeOutfitSuggestions(
    candidateText,
    parsed.items_summary,
    parsed.anchor_item_id
  );

  return {
    suggestions: sanitized.suggestions,
    model: model,
  };
}

/**
 * Step 3: 購入検討アイテムの手持ち相性＆重複リスク AI 診断（メモリ内一時解析のみ・Drive保存なし）
 */
function handleDiagnosePurchase_(config, payload) {
  if (!config.geminiApiKey) {
    throw createApiError(
      'CONFIG_ERROR',
      'スクリプトプロパティ GEMINI_API_KEY が設定されていません。'
    );
  }

  const parsed = parseDiagnosePurchasePayload(payload);
  const estimatedBytes = Math.floor((parsed.clean_base64.length * 3) / 4);
  if (estimatedBytes > MAX_ANALYZE_IMAGE_BYTES) {
    throw createApiError(
      'BAD_REQUEST',
      '診断対象の画像データサイズが大きすぎます（上限 18MB）。'
    );
  }

  const model = config.geminiStylistModel || DEFAULT_GEMINI_STYLIST_MODEL;
  const candidateText = invokeGeminiGenerateContent_(
    config.geminiApiKey,
    model,
    [
      { text: buildGeminiPurchasePrompt(parsed) },
      {
        inline_data: {
          mime_type: parsed.mime_type,
          data: parsed.clean_base64,
        },
      },
    ],
    0.25
  );

  const sanitized = sanitizePurchaseDiagnosis(candidateText, parsed.items_summary);

  return Object.assign({}, sanitized, {
    model: model,
  });
}

// ============================================================================
// HTTP Entry Points (doGet / doPost)
// ============================================================================

/**
 * 軽量ヘルスチェック用エンドポイント（認証不要・データは一切返さない）
 */
function doGet(_e) {
  const serverTime = new Date().toISOString();
  return createJsonOutput_(
    okResponseData(
      {
        status: 'alive',
        service: 'hanger-gas-api',
        version: API_VERSION,
        server_time: serverTime,
      },
      serverTime
    )
  );
}

/**
 * JSON Web API メインエンドポイント
 * Content-Type: text/plain;charset=utf-8 または application/json を受理する。
 */
function doPost(e) {
  const serverTime = new Date().toISOString();
  try {
    const rawContents = e && e.postData && typeof e.postData.contents === 'string'
      ? e.postData.contents
      : '';
    const req = parseRequestBody(rawContents);
    const config = getAppConfig_();

    validatePasscode(req.passcode, config.apiPasscode);

    let data;
    switch (req.action) {
      case 'ping':
        data = handlePing_(config, serverTime);
        break;

      case 'list_all':
        data = handleListAll_(req.payload, serverTime);
        break;

      case 'upsert_item':
        data = withScriptLock_(() =>
          handleUpsertRecord_('items', req.payload, prepareUpsertItem, 'item', serverTime)
        );
        break;

      case 'delete_item':
        data = withScriptLock_(() => handleDeleteItem_(req.payload, serverTime));
        break;

      case 'batch_move_items':
        data = withScriptLock_(() => handleBatchMoveItems_(req.payload, serverTime));
        break;

      case 'upsert_location':
        data = withScriptLock_(() =>
          handleUpsertRecord_('locations', req.payload, prepareUpsertLocation, 'location', serverTime)
        );
        break;

      case 'delete_location':
        data = withScriptLock_(() => handleHardDeleteById_('locations', req.payload));
        break;

      case 'upsert_outfit':
        data = withScriptLock_(() =>
          handleUpsertRecord_('outfits', req.payload, prepareUpsertOutfit, 'outfit', serverTime)
        );
        break;

      case 'delete_outfit':
        data = withScriptLock_(() => handleHardDeleteById_('outfits', req.payload));
        break;

      case 'upload_image':
        data = withScriptLock_(() => handleUploadImage_(config, req.payload));
        break;

      case 'analyze_image':
        data = handleAnalyzeImage_(config, req.payload);
        break;

      case 'list_inbox':
        data = handleListInbox_(config);
        break;

      case 'import_inbox_file':
        data = withScriptLock_(() => handleImportInboxFile_(config, req.payload));
        break;

      case 'suggest_outfits':
        data = handleSuggestOutfits_(config, req.payload);
        break;

      case 'diagnose_purchase':
        data = handleDiagnosePurchase_(config, req.payload);
        break;

      default:
        throw createApiError('BAD_REQUEST', '未対応の action です: ' + req.action);
    }

    return createJsonOutput_(okResponseData(data, serverTime));
  } catch (err) {
    const code = err && err.isApiError && err.code ? err.code : 'INTERNAL_ERROR';
    const message = err && err.isApiError && err.message
      ? err.message
      : 'サーバー内部エラーが発生しました: ' + (err && err.message ? err.message : String(err));
    return createJsonOutput_(errorResponseData(code, message, serverTime));
  }
}

// Node.js / Vitest 単体テスト用エクスポート（GAS 実行環境では module が未定義のため無視される）
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    API_VERSION,
    DEFAULT_GEMINI_TAG_MODEL,
    DEFAULT_GEMINI_STYLIST_MODEL,
    SCHEMAS,
    VALID_STORAGE_TYPES,
    VALID_ITEM_STATUSES,
    WARDROBE_CATEGORY_SUBCATEGORIES,
    createApiError,
    constantTimeEquals,
    validatePasscode,
    parseRequestBody,
    buildDriveImageUrl,
    okResponseData,
    errorResponseData,
    normalizeCellValue,
    rowToObject,
    objectToRow,
    sheetValuesToObjects,
    filterBySince,
    prepareUpsertItem,
    applySoftDeleteItem,
    applyBatchMoveItems,
    prepareUpsertLocation,
    prepareUpsertOutfit,
    parseUploadImagePayload,
    resolveGeminiTagModel,
    resolveGeminiStylistModel,
    parseAnalyzeImagePayload,
    buildGeminiTaggingPrompt,
    extractGeminiResponseText,
    sanitizeAiClothingAnalysis,
    formatInboxFiles,
    parseImportInboxPayload,
    validateInboxFileMembership,
    sanitizeItemsSummaryList,
    parseSuggestOutfitsPayload,
    buildGeminiOutfitPrompt,
    sanitizeOutfitSuggestions,
    parseDiagnosePurchasePayload,
    buildGeminiPurchasePrompt,
    sanitizePurchaseDiagnosis,
  };
}
