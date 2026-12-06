import type {
  AnalyzeImageData,
  AnalyzeImagePayload,
  BatchMoveItemsData,
  BatchMoveItemsPayload,
  DeleteItemData,
  DeleteItemPayload,
  DeleteRecordData,
  DeleteRecordPayload,
  DiagnosePurchaseData,
  DiagnosePurchasePayload,
  GasAction,
  GasErrorCode,
  GasRequest,
  GasResponse,
  GasSuccessResponse,
  ImportInboxFileData,
  ImportInboxFilePayload,
  ListAllData,
  ListAllPayload,
  ListInboxData,
  ListInboxPayload,
  PingData,
  SuggestOutfitsData,
  SuggestOutfitsPayload,
  UploadImageData,
  UploadImagePayload,
  UpsertItemData,
  UpsertItemPayload,
  UpsertLocationData,
  UpsertLocationPayload,
  UpsertOutfitData,
  UpsertOutfitPayload,
} from '../types/models.ts';

export type ClientErrorCode =
  | GasErrorCode
  | 'INVALID_CONFIG'
  | 'NETWORK_ERROR'
  | 'HTML_RESPONSE'
  | 'INVALID_JSON';

export interface GasConnectionConfig {
  webAppUrl: string;
  passcode: string;
  fetchImpl?: typeof fetch;
}

export interface GasCallOptions {
  signal?: AbortSignal;
}

/**
 * GAS Web API 通信時の構造化エラークラス
 */
export class GasClientError extends Error {
  public readonly code: ClientErrorCode;
  public readonly httpStatus?: number;
  public readonly hint?: string;

  constructor(
    code: ClientErrorCode,
    message: string,
    options?: { httpStatus?: number; hint?: string }
  ) {
    super(message);
    this.name = 'GasClientError';
    this.code = code;
    this.httpStatus = options?.httpStatus;
    this.hint = options?.hint;
  }
}

/**
 * Google Drive の画像表示・サムネイル URL を構築する
 */
export function getDriveImageUrl(fileId: string, width = 600): string {
  const trimmed = fileId.trim();
  if (!trimmed) return '';
  const safeWidth = Number.isFinite(width) && width > 0 ? Math.floor(width) : 600;
  return `https://lh3.googleusercontent.com/d/${encodeURIComponent(trimmed)}=w${safeWidth}`;
}

/**
 * Drive ファイル ID またはインライン data:/blob:/https: URL を表示用 URL へ解決する
 */
export function resolveImagePreviewSrc(fileIdOrUrl: string, width = 600): string {
  const trimmed = fileIdOrUrl.trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://')
  ) {
    return trimmed;
  }
  return getDriveImageUrl(trimmed, width);
}

/**
 * GAS Web App URL の形式を事前検証し、よくある入力ミス（/edit や /dev）を案内する
 */
export function validateGasWebAppUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new GasClientError(
      'INVALID_CONFIG',
      'GAS Web App URL が入力されていません。',
      { hint: 'Apps Script の「新しいデプロイ」で発行された /exec URL を入力してください。' }
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new GasClientError(
      'INVALID_CONFIG',
      'GAS Web App URL の形式が正しくありません。',
      { hint: 'https://script.google.com/macros/s/.../exec の形式で入力してください。' }
    );
  }

  const isLocalhost =
    parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !(isLocalhost && parsed.protocol === 'http:')) {
    throw new GasClientError(
      'INVALID_CONFIG',
      'GAS Web App URL は https:// で始まる必要があります。'
    );
  }

  if (parsed.hostname === 'script.google.com') {
    if (parsed.pathname.endsWith('/edit')) {
      throw new GasClientError(
        'INVALID_CONFIG',
        'Apps Script エディタの URL (/edit) が入力されています。',
        {
          hint: '「デプロイ」→「デプロイを管理」に表示される末尾が /exec のウェブアプリ URL を使用してください。',
        }
      );
    }
    if (!parsed.pathname.endsWith('/exec')) {
      throw new GasClientError(
        'INVALID_CONFIG',
        'GAS Web App URL の末尾が /exec になっていません。',
        {
          hint: 'テスト用 (/dev) ではなく本番デプロイされた末尾 /exec の URL を指定してください。',
        }
      );
    }
  }

  return trimmed;
}

function looksLikeHtml(body: string, contentType: string | null): boolean {
  if (contentType && contentType.toLowerCase().includes('text/html')) {
    return true;
  }
  const head = body.trimStart().slice(0, 200).toLowerCase();
  return head.startsWith('<!doctype html') || head.startsWith('<html');
}

function defaultHintForErrorCode(
  code: GasErrorCode,
  action: GasAction,
  serverMessage: string
): string | undefined {
  switch (code) {
    case 'UNAUTHORIZED':
      return '入力したパスコードと GAS 側のスクリプトプロパティ API_PASSCODE が一致しているか確認してください。';
    case 'CONFIG_ERROR': {
      if (
        serverMessage.includes('GEMINI_STYLIST_MODEL') ||
        action === 'suggest_outfits' ||
        action === 'diagnose_purchase'
      ) {
        return 'GAS のスクリプトプロパティに GEMINI_API_KEY（および任意で GEMINI_STYLIST_MODEL、未設定時は gemini-2.5-pro）を設定し、「デプロイを管理」→「新バージョン」で反映してください。';
      }
      if (serverMessage.includes('GEMINI_API_KEY') || action === 'analyze_image') {
        return 'GAS のスクリプトプロパティに GEMINI_API_KEY（および任意で GEMINI_TAG_MODEL）を設定し、「デプロイを管理」→「新バージョン」で反映してください。未設定のまま手動でタグ入力・保存することも可能です。';
      }
      if (
        serverMessage.includes('INBOX_FOLDER_ID') ||
        action === 'list_inbox' ||
        (action === 'import_inbox_file' && !serverMessage.includes('PHOTO_FOLDER_ID'))
      ) {
        return 'GAS のスクリプトプロパティに INBOX_FOLDER_ID（Google Drive の inbox フォルダ ID）を設定し、フォルダへのアクセス権限を確認してください。';
      }
      if (
        serverMessage.includes('PHOTO_FOLDER_ID') ||
        serverMessage.includes('THUMB_FOLDER_ID')
      ) {
        return 'GAS のスクリプトプロパティ PHOTO_FOLDER_ID / THUMB_FOLDER_ID の設定と Drive フォルダ共有権限を確認してください。';
      }
      return 'GAS 側のスクリプトプロパティ設定および initSheets() の実行が完了しているか確認してください。';
    }
    case 'AI_ERROR':
      if (action === 'suggest_outfits' || action === 'diagnose_purchase') {
        return 'Gemini API でエラーが発生しました。API キー・クォータ上限・GEMINI_STYLIST_MODEL（例: gemini-2.5-pro / gemini-2.5-flash）の設定を確認してください。';
      }
      return 'Gemini API でエラーが発生しました。API キー・クォータ上限・GEMINI_TAG_MODEL の設定を確認するか、そのままフォームを手動編集して保存してください。';
    case 'LOCK_TIMEOUT':
      return '他の更新処理と競合しました。数秒待ってから再度実行してください。';
    default:
      return undefined;
  }
}

/**
 * CORS プリフライトを回避するため `Content-Type: text/plain;charset=utf-8` で GAS へ POST する
 */
export async function callGasApi<TData, TPayload = Record<string, unknown>>(
  config: GasConnectionConfig,
  action: GasAction,
  payload: TPayload,
  options?: GasCallOptions
): Promise<GasSuccessResponse<TData>> {
  const url = validateGasWebAppUrl(config.webAppUrl);
  const passcode = config.passcode.trim();
  if (!passcode) {
    throw new GasClientError(
      'INVALID_CONFIG',
      'パスコードが入力されていません。',
      { hint: 'GAS のスクリプトプロパティ API_PASSCODE に設定した文字列を入力してください。' }
    );
  }

  const fetchFn = config.fetchImpl ?? globalThis.fetch;
  const requestBody: GasRequest<TPayload> = {
    action,
    passcode,
    payload,
  };

  let response: Response;
  try {
    response = await fetchFn(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(requestBody),
      redirect: 'follow',
      signal: options?.signal,
    });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    throw new GasClientError(
      'NETWORK_ERROR',
      isAbort
        ? '通信がキャンセルされました。'
        : 'GAS Web API への接続に失敗しました（ネットワークまたは CORS エラー）。',
      {
        hint: isAbort
          ? undefined
          : 'デプロイ設定の「アクセスできるユーザー」が「全員 (Anyone)」になっているか、URL が正しいか確認してください。',
      }
    );
  }

  const rawText = await response.text();
  const contentType = response.headers.get('content-type');

  if (looksLikeHtml(rawText, contentType)) {
    throw new GasClientError(
      'HTML_RESPONSE',
      'GAS から JSON ではなく HTML ページが返されました。',
      {
        httpStatus: response.status,
        hint: 'デプロイ設定で「アクセスできるユーザー: 全員」が選択されていない（Google ログイン画面へ誘導されている）、またはスクリプト実行時エラーが発生している可能性があります。シークレットウィンドウで /exec URL を開いて確認してください。',
      }
    );
  }

  let parsed: GasResponse<TData>;
  try {
    parsed = JSON.parse(rawText) as GasResponse<TData>;
  } catch {
    throw new GasClientError(
      'INVALID_JSON',
      'GAS からの応答を JSON として解釈できませんでした。',
      {
        httpStatus: response.status,
        hint: 'Code.gs の最新版が「デプロイを管理」→「新バージョン」として反映されているか確認してください。',
      }
    );
  }

  if (!parsed || typeof parsed !== 'object' || typeof parsed.ok !== 'boolean') {
    throw new GasClientError(
      'INVALID_JSON',
      'GAS からの JSON レスポンス形式が仕様と一致しません。',
      { httpStatus: response.status }
    );
  }

  if (!parsed.ok) {
    const code: GasErrorCode = parsed.error?.code ?? 'INTERNAL_ERROR';
    const message = parsed.error?.message || 'GAS API がエラーを返しました。';
    throw new GasClientError(code, message, {
      httpStatus: response.status,
      hint: defaultHintForErrorCode(code, action, message),
    });
  }

  return parsed;
}

/**
 * 設定済みの GAS クライアントアダプタを生成する
 */
export function createGasClient(config: GasConnectionConfig) {
  return {
    ping: (options?: GasCallOptions) =>
      callGasApi<PingData, Record<string, never>>(config, 'ping', {}, options),

    listAll: (payload: ListAllPayload = {}, options?: GasCallOptions) =>
      callGasApi<ListAllData, ListAllPayload>(config, 'list_all', payload, options),

    upsertItem: (payload: UpsertItemPayload, options?: GasCallOptions) =>
      callGasApi<UpsertItemData, UpsertItemPayload>(config, 'upsert_item', payload, options),

    deleteItem: (payload: DeleteItemPayload, options?: GasCallOptions) =>
      callGasApi<DeleteItemData, DeleteItemPayload>(config, 'delete_item', payload, options),

    batchMoveItems: (payload: BatchMoveItemsPayload, options?: GasCallOptions) =>
      callGasApi<BatchMoveItemsData, BatchMoveItemsPayload>(
        config,
        'batch_move_items',
        payload,
        options
      ),

    upsertLocation: (payload: UpsertLocationPayload, options?: GasCallOptions) =>
      callGasApi<UpsertLocationData, UpsertLocationPayload>(
        config,
        'upsert_location',
        payload,
        options
      ),

    deleteLocation: (payload: DeleteRecordPayload, options?: GasCallOptions) =>
      callGasApi<DeleteRecordData, DeleteRecordPayload>(
        config,
        'delete_location',
        payload,
        options
      ),

    upsertOutfit: (payload: UpsertOutfitPayload, options?: GasCallOptions) =>
      callGasApi<UpsertOutfitData, UpsertOutfitPayload>(
        config,
        'upsert_outfit',
        payload,
        options
      ),

    deleteOutfit: (payload: DeleteRecordPayload, options?: GasCallOptions) =>
      callGasApi<DeleteRecordData, DeleteRecordPayload>(
        config,
        'delete_outfit',
        payload,
        options
      ),

    uploadImage: (payload: UploadImagePayload, options?: GasCallOptions) =>
      callGasApi<UploadImageData, UploadImagePayload>(
        config,
        'upload_image',
        payload,
        options
      ),

    analyzeImage: (payload: AnalyzeImagePayload, options?: GasCallOptions) =>
      callGasApi<AnalyzeImageData, AnalyzeImagePayload>(
        config,
        'analyze_image',
        payload,
        options
      ),

    listInbox: (options?: GasCallOptions) =>
      callGasApi<ListInboxData, ListInboxPayload>(config, 'list_inbox', {}, options),

    importInboxFile: (payload: ImportInboxFilePayload, options?: GasCallOptions) =>
      callGasApi<ImportInboxFileData, ImportInboxFilePayload>(
        config,
        'import_inbox_file',
        payload,
        options
      ),

    suggestOutfits: (payload: SuggestOutfitsPayload, options?: GasCallOptions) =>
      callGasApi<SuggestOutfitsData, SuggestOutfitsPayload>(
        config,
        'suggest_outfits',
        payload,
        options
      ),

    diagnosePurchase: (payload: DiagnosePurchasePayload, options?: GasCallOptions) =>
      callGasApi<DiagnosePurchaseData, DiagnosePurchasePayload>(
        config,
        'diagnose_purchase',
        payload,
        options
      ),
  };
}


