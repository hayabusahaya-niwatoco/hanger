/**
 * HANGER Shared Domain & GAS Web API Contract Types (Step 0)
 *
 * `docs/SPEC.md` および `gas/Code.gs` と 1 対 1 で対応する型定義。
 * 将来の Android コンパニオンアプリとも同一の JSON スキーマを共有する。
 */

export type StorageType = 'hanger' | 'case' | 'seasonal_box';

export type ItemStatus = 'active' | 'archived';

export type UploadTarget = 'photo' | 'thumb';

/**
 * `items` シート（全18列）
 */
export interface Item {
  id: string;
  name: string;
  category: string;
  sub_category: string;
  colors: string;
  seasons: string;
  storage_type: StorageType;
  storage_box: string;
  brand: string;
  size_label: string;
  measurements_memo: string;
  material_memo: string;
  image_file_id: string;
  thumb_file_id: string;
  ai_tags_json: string;
  status: ItemStatus;
  created_at: string;
  updated_at: string;
}

/**
 * `outfits` シート（全8列）
 */
export interface Outfit {
  id: string;
  title: string;
  item_ids_json: string;
  tpo_tags: string;
  temp_range: string;
  ai_comment: string;
  created_at: string;
  updated_at: string;
}

/**
 * `locations` シート（全5列）
 */
export interface Location {
  id: string;
  storage_type: StorageType;
  box_name: string;
  memo: string;
  updated_at: string;
}

// ============================================================================
// GAS Web API Envelopes & Action Payloads
// ============================================================================

export type GasAction =
  | 'ping'
  | 'list_all'
  | 'upsert_item'
  | 'delete_item'
  | 'batch_move_items'
  | 'upsert_location'
  | 'delete_location'
  | 'upsert_outfit'
  | 'delete_outfit'
  | 'upload_image'
  | 'analyze_image'
  | 'list_inbox'
  | 'import_inbox_file'
  | 'suggest_outfits'
  | 'diagnose_purchase';

export type GasErrorCode =
  | 'UNAUTHORIZED'
  | 'CONFIG_ERROR'
  | 'BAD_REQUEST'
  | 'NOT_FOUND'
  | 'LOCK_TIMEOUT'
  | 'AI_ERROR'
  | 'INTERNAL_ERROR';

export interface GasRequest<TPayload = Record<string, unknown>> {
  action: GasAction;
  passcode: string;
  payload: TPayload;
}

export interface GasSuccessResponse<TData> {
  ok: true;
  data: TData;
  server_time: string;
}

export interface GasErrorDetail {
  code: GasErrorCode;
  message: string;
}

export interface GasErrorResponse {
  ok: false;
  error: GasErrorDetail;
  server_time?: string;
}

export type GasResponse<TData> = GasSuccessResponse<TData> | GasErrorResponse;

// --- Action Specific Shapes ---

export interface PingSheetsStatus {
  items: boolean;
  outfits: boolean;
  locations: boolean;
}

export interface PingFoldersStatus {
  photo: boolean;
  thumb: boolean;
  inbox: boolean;
}

export interface PingData {
  status: string;
  sheets: PingSheetsStatus;
  folders_configured: PingFoldersStatus;
  gemini_configured?: boolean;
  gemini_tag_model?: string;
  gemini_stylist_model?: string;
  server_time?: string;
}

export interface ListAllPayload {
  since?: string;
}

export interface ListAllData {
  items: Item[];
  outfits: Outfit[];
  locations: Location[];
  server_time: string;
}

export interface UpsertItemPayload {
  id?: string;
  name: string;
  category?: string;
  sub_category?: string;
  colors?: string | string[];
  seasons?: string | string[];
  storage_type?: StorageType;
  storage_box?: string;
  brand?: string;
  size_label?: string;
  measurements_memo?: string;
  material_memo?: string;
  image_file_id?: string;
  thumb_file_id?: string;
  ai_tags_json?: string | Record<string, unknown>;
  status?: ItemStatus;
}

export interface UpsertItemData {
  item: Item;
  created: boolean;
}

export interface DeleteItemPayload {
  id: string;
  hard?: boolean;
}

export interface DeleteItemData {
  id: string;
  deleted: true;
  mode: 'archived' | 'hard';
  updated_at: string;
}

export interface BatchMoveItemsPayload {
  item_ids: string[];
  storage_type: StorageType;
  storage_box: string;
}

export interface BatchMoveItemsData {
  updated_count: number;
  updated_ids: string[];
  missing_ids: string[];
  storage_type: StorageType;
  storage_box: string;
  updated_at: string;
}

export interface UpsertLocationPayload {
  id?: string;
  storage_type: StorageType;
  box_name: string;
  memo?: string;
}

export interface UpsertLocationData {
  location: Location;
  created: boolean;
}

export interface DeleteRecordPayload {
  id: string;
}

export interface DeleteRecordData {
  id: string;
  deleted: true;
}

export interface UpsertOutfitPayload {
  id?: string;
  title: string;
  item_ids_json?: string | string[];
  tpo_tags?: string | string[];
  temp_range?: string;
  ai_comment?: string;
}

export interface UpsertOutfitData {
  outfit: Outfit;
  created: boolean;
}

export interface UploadImagePayload {
  target: UploadTarget;
  filename: string;
  mime_type: string;
  base64_data: string;
}

export interface UploadImageData {
  file_id: string;
  url: string;
  target: UploadTarget;
}

// --- Step 2: Gemini AI Auto-Tagging & Drive Inbox Batch Import ---

export type AnalyzeImagePayload =
  | {
      base64_data: string;
      mime_type: string;
      file_id?: undefined;
    }
  | {
      file_id: string;
      base64_data?: undefined;
      mime_type?: undefined;
    };

export interface ClothingAiSuggestion {
  name: string;
  category: string;
  sub_category: string;
  colors: string[];
  seasons: string[];
  material_memo: string;
  confidence_note: string;
}

export interface AnalyzeImageData extends ClothingAiSuggestion {
  model: string;
}

export interface InboxFile {
  file_id: string;
  name: string;
  mime_type: string;
  size_bytes: number;
  updated_at: string;
  thumb_url: string;
}

export type ListInboxPayload = Record<string, never>;

export interface ListInboxData {
  files: InboxFile[];
}

export interface ImportInboxFilePayload {
  file_id: string;
  thumb_base64?: string;
  thumb_mime_type?: string;
  thumb_filename?: string;
}

export interface ImportInboxFileData {
  image_file_id: string;
  thumb_file_id: string;
  thumb_url: string;
}

// --- Step 3: AI Outfit Stylist, Lookbook & Purchase Compatibility Advisor ---

export interface WardrobeItemSummary {
  id: string;
  name: string;
  category: string;
  sub_category: string;
  colors: string;
  seasons: string;
  storage_type: StorageType;
  material_memo: string;
}

export interface WeatherSummaryPayload {
  location_name?: string;
  date?: string;
  temp_max_c: number;
  temp_min_c: number;
  precip_prob_max: number;
  weather_code?: number;
  weather_label: string;
  is_manual?: boolean;
}

export interface SuggestOutfitsPayload {
  items_summary: WardrobeItemSummary[];
  weather?: WeatherSummaryPayload;
  tpo: string;
  anchor_item_id?: string;
  note?: string;
}

export interface AiOutfitSuggestion {
  title: string;
  item_ids: string[];
  tpo_tags: string[];
  temp_range: string;
  reason: string;
  styling_tip: string;
}

export interface SuggestOutfitsData {
  suggestions: AiOutfitSuggestion[];
  model: string;
}

export type PurchaseVerdict = 'buy' | 'consider' | 'hold';

export interface DiagnosePurchasePayload {
  base64_data: string;
  mime_type: string;
  items_summary: WardrobeItemSummary[];
  note?: string;
}

export interface PurchaseDuplicateWarning {
  item_id: string;
  reason: string;
}

export interface PurchaseSuggestedOutfit {
  title: string;
  item_ids: string[];
  reason: string;
}

export interface DiagnosePurchaseData {
  verdict: PurchaseVerdict;
  compatibility_score: number;
  duplicate_warnings: PurchaseDuplicateWarning[];
  suggested_outfits: PurchaseSuggestedOutfit[];
  summary_comment: string;
  model: string;
}


