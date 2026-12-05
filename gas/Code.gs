/**
 * HANGER - Google Apps Script Web API Backend (Step 0)
 *
 * `hanger-db` スプレッドシートにコンテナバインドして使用する Web API 実装。
 * シークレット・フォルダIDはすべて PropertiesService.getScriptProperties() から取得し、
 * コード内には一切ハードコードしない。
 */

const API_VERSION = '0.1.0';
const LOCK_TIMEOUT_MS = 10000;

const SCRIPT_PROP_KEYS = {
  API_PASSCODE: 'API_PASSCODE',
  PHOTO_FOLDER_ID: 'PHOTO_FOLDER_ID',
  THUMB_FOLDER_ID: 'THUMB_FOLDER_ID',
  INBOX_FOLDER_ID: 'INBOX_FOLDER_ID',
  GEMINI_API_KEY: 'GEMINI_API_KEY',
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
    SCHEMAS,
    VALID_STORAGE_TYPES,
    VALID_ITEM_STATUSES,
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
  };
}
