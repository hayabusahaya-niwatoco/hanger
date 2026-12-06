# HANGER 共通仕様書 (Step 0 - Step 3)

本書は個人向けワードローブ管理アプリ **HANGER** のバックエンド（Google Sheets / Google Drive / Google Apps Script）とクライアント（PWA `web/` および将来追加される Android アプリ `android/`）が共有するデータベーススキーマおよび JSON Web API 契約を定義します。

---

## 1. アーキテクチャ概要

- **データベース**: Google スプレッドシート（`hanger-db`）内の 3 シート（`items`, `outfits`, `locations`）
- **画像ストレージ**: Google Drive フォルダ（`photos/`, `thumbs/`, `inbox/`）
- **API サーバー**: `hanger-db` にコンテナバインドされた Google Apps Script（Web アプリ `/exec` エンドポイント）
- **クライアント**:
  - `web/`: Vite + React + TypeScript によるホワイトベース PWA（静的ホスティング / GitHub Pages 対応）
  - `android/`（Step 5 以降）: 同一の GAS JSON API 契約を利用する Android コンパニオンアプリ

### 設計原則
1. **UUID 主キー**: すべてのレコードは UUID v4 文字列の `id` を主キーとして持ち、シートの行番号には一切依存しない。
2. **ISO-8601 UTC タイムスタンプ**: `created_at` および `updated_at` はすべて UTC の ISO-8601 文字列（例: `2026-12-05T14:30:00.000Z`）で統一する。Google Sheets 側でセルが `Date` 型に自動変換された場合でも、GAS 応答時に必ず ISO-8601 文字列へ正規化する。
3. **シークレット分離**: API パスコード、Drive フォルダ ID、Gemini API キー等はリポジトリに一切ハードコードせず、`PropertiesService.getScriptProperties()` のみから読み取る。
4. **排他制御**: すべての書き込み系操作は `LockService.getScriptLock()`（最大 10,000ms 待機）で直列化する。

---

## 2. Google Sheets スキーマ定義

各シートの **1 行目は固定ヘッダー行** とし、以下の列順・列名と完全一致させます。API が返す JSON オブジェクトのプロパティ名もこの列名と 1 対 1 で対応します。

### 2.1 `items` シート（衣類・ファッションアイテム：全 18 列）

| 列順 | 列名 | 型 / 許容値 | 必須 | 説明 |
| ---: | :--- | :--- | :---: | :--- |
| 1 | `id` | `string` (UUID v4) | ○ | 主キー（新規作成時に未指定なら GAS 側で自動採番） |
| 2 | `name` | `string` | ○ | アイテム名（例: `オックスフォード白シャツ`） |
| 3 | `category` | `string` | - | 大カテゴリ（例: `tops`, `bottoms`, `outerwear`, `shoes`, `bags`, `accessories`） |
| 4 | `sub_category` | `string` | - | 小カテゴリ（例: `shirt`, `knit`, `slacks`） |
| 5 | `colors` | `string` | - | カンマ区切り色タグ（例: `white,navy`） |
| 6 | `seasons` | `string` | - | カンマ区切り季節タグ（例: `spring,autumn`） |
| 7 | `storage_type` | `'hanger' \| 'case' \| 'seasonal_box'` | ○ | 保管形態（ハンガー掛け / 引き出し・ケース / 衣替えボックス） |
| 8 | `storage_box` | `string` | - | 保管場所・ボックス識別名（例: `クローゼット左`, `衣装ケースA-2`） |
| 9 | `brand` | `string` | - | ブランド名 |
| 10 | `size_label` | `string` | - | 表記サイズ（例: `M`, `L`, `27.0cm`） |
| 11 | `measurements_memo` | `string` | - | 実寸メモ（例: `着丈72 身幅56 肩幅48`） |
| 12 | `material_memo` | `string` | - | 素材・洗濯表示メモ（例: `綿100%`） |
| 13 | `image_file_id` | `string` | - | Google Drive `photos/` 内の元画像ファイル ID |
| 14 | `thumb_file_id` | `string` | - | Google Drive `thumbs/` 内のサムネイル画像ファイル ID |
| 15 | `ai_tags_json` | `string` (JSON) | - | AI 自動タグ情報 JSON 文字列（既定値: `"{}"`） |
| 16 | `status` | `'active' \| 'archived'` | ○ | 状態（既定値: `'active'`、手放し・論理削除時は `'archived'`） |
| 17 | `created_at` | `string` (ISO-8601) | ○ | 作成日時（UTC） |
| 18 | `updated_at` | `string` (ISO-8601) | ○ | 最終更新日時（UTC） |

### 2.2 `outfits` シート（コーディネート記録・提案：全 8 列）

| 列順 | 列名 | 型 / 許容値 | 必須 | 説明 |
| ---: | :--- | :--- | :---: | :--- |
| 1 | `id` | `string` (UUID v4) | ○ | 主キー |
| 2 | `title` | `string` | ○ | コーディネート名 |
| 3 | `item_ids_json` | `string` (JSON Array) | ○ | 構成アイテム UUID 配列の JSON 文字列（例: `'["uuid-1","uuid-2"]'`、既定値: `'[]'`） |
| 4 | `tpo_tags` | `string` | - | カンマ区切り TPO タグ（例: `office,rainy`） |
| 5 | `temp_range` | `string` | - | 想定気温帯（例: `15-20C`） |
| 6 | `ai_comment` | `string` | - | AI からのコメント・着こなしメモ |
| 7 | `created_at` | `string` (ISO-8601) | ○ | 作成日時（UTC） |
| 8 | `updated_at` | `string` (ISO-8601) | ○ | 最終更新日時（UTC） |

### 2.3 `locations` シート（収納ロケーション・ボックス管理：全 5 列）

| 列順 | 列名 | 型 / 許容値 | 必須 | 説明 |
| ---: | :--- | :--- | :---: | :--- |
| 1 | `id` | `string` (UUID v4) | ○ | 主キー |
| 2 | `storage_type` | `'hanger' \| 'case' \| 'seasonal_box'` | ○ | 保管形態 |
| 3 | `box_name` | `string` | ○ | ラック・引き出し・ボックス名 |
| 4 | `memo` | `string` | - | 収納場所の詳細・防虫剤交換日などのメモ |
| 5 | `updated_at` | `string` (ISO-8601) | ○ | 最終更新日時（UTC） |

---

## 3. Google Drive 画像 URL 規約

Google Drive に保存された画像ファイルは、以下の直接表示・サムネイル URL 形式でクライアントから参照します。

```text
https://lh3.googleusercontent.com/d/{fileId}=w600
```

- `{fileId}` には `thumb_file_id` または `image_file_id` を指定します。
- 用途に応じて末尾のサイズ指定（例: 一覧サムネイル `=w600`、詳細拡大表示 `=w1600`）を変更可能です。
- **共有設定の前提**: ブラウザの `<img>` タグや Android アプリから認証ヘッダーなしで表示する場合、Google Drive の `photos/` および `thumbs/` フォルダの共有設定を「リンクを知っている全員（閲覧者）」に設定しておきます（フォルダ単位で設定すれば配下のアップロード画像に自動継承されます）。

---

## 4. GAS Web API JSON 契約

### 4.1 エンドポイントと CORS 回避規約

- **エンドポイント**: `https://script.google.com/macros/s/{DEPLOYMENT_ID}/exec`
- **HTTP メソッド & Content-Type**:
  - **ブラウザ（PWA）からの `POST`**:
    - `Content-Type: text/plain;charset=utf-8` を指定し、リクエストボディに JSON 文字列を格納して送信します。
    - GAS Web アプリは CORS プリフライト（`OPTIONS` メソッド）に応答しない仕様のため、Fetch 仕様上の Simple Request となる `text/plain;charset=utf-8` を使うことでプリフライトを発生させずに通信します。
  - **Android / CLI からの `POST`**:
    - `text/plain;charset=utf-8` と `application/json` のどちらでも同一フォーマットの JSON 文字列として受理します。
  - **リダイレクト追従**:
    - GAS は処理完了時に `302 Moved Temporarily` で `script.googleusercontent.com` へリダイレクトして JSON を返すため、クライアントは `redirect: "follow"`（標準動作）で応答を取得します。

### 4.2 共通リクエスト形式 (`POST /exec`)

```json
{
  "action": "ping",
  "passcode": "YOUR_API_PASSCODE",
  "payload": {}
}
```

| フィールド | 型 | 必須 | 説明 |
| :--- | :--- | :---: | :--- |
| `action` | `string` | ○ | 実行するアクション名 |
| `passcode` | `string` | ○ | スクリプトプロパティ `API_PASSCODE` と照合する共有パスコード |
| `payload` | `object` | - | アクション固有のパラメータオブジェクト（不要な場合は省略または `{}`） |

### 4.3 共通レスポンス形式

#### 成功レスポンス (`ok: true`)
```json
{
  "ok": true,
  "data": { ... },
  "server_time": "2026-12-05T14:30:00.000Z"
}
```

#### エラーレスポンス (`ok: false`)
```json
{
  "ok": false,
  "error": {
    "code": "UNAUTHORIZED",
    "message": "パスコードが一致しません。"
  },
  "server_time": "2026-12-05T14:30:00.000Z"
}
```

#### エラーコード一覧

| `error.code` | 発生条件 |
| :--- | :--- |
| `UNAUTHORIZED` | `passcode` が未指定、または `API_PASSCODE` と一致しない |
| `CONFIG_ERROR` | GAS 側の必須スクリプトプロパティ（`API_PASSCODE`, 対象フォルダ ID, `GEMINI_API_KEY` 等）が未設定または形式不正 |
| `BAD_REQUEST` | JSON パース失敗、未知の `action`、必須項目不足、列挙値（`storage_type` 等）や取り込み状態の不正 |
| `NOT_FOUND` | 指定された UUID (`id`) のレコードや Drive ファイル・対象シートが存在しない |
| `LOCK_TIMEOUT` | `LockService.getScriptLock()` の待機タイムアウト（10 秒超過） |
| `AI_ERROR` | Gemini REST API との通信エラー、クォータ超過、または応答生成エラー |
| `INTERNAL_ERROR` | Drive / Spreadsheet 操作中の予期しない例外 |

> **クライアント実装上の注意（HTML レスポンス検知）**:
> デプロイ権限が「全員（Anyone）」になっていない場合や URL が `/edit` になっている場合、Google 側のログイン画面等の HTML（`<!DOCTYPE html>...`）が返されます。クライアントは `JSON.parse` 前に HTML 応答を検知し、デプロイ設定の確認を促す明確なエラーを表示します。

---

## 5. アクション別仕様

### 5.1 `GET /exec`（軽量ステータス確認）
ブラウザのシークレットウィンドウ等から URL の生存確認を行うためのエンドポイントです。機密情報やシート内データは一切返しません。

- **レスポンス例**:
```json
{
  "ok": true,
  "data": {
    "status": "alive",
    "service": "hanger-gas-api",
    "version": "0.3.0",
    "server_time": "2026-12-05T14:30:00.000Z"
  },
  "server_time": "2026-12-05T14:30:00.000Z"
}
```

### 5.2 `ping`（認証・環境準備チェック）
パスコードを検証し、3 シートの存在有無とスクリプトプロパティの設定状況を返します。

- **`payload`**: `{}`（省略可）
- **`data` レスポンス**:
```json
{
  "status": "ok",
  "sheets": {
    "items": true,
    "outfits": true,
    "locations": true
  },
  "folders_configured": {
    "photo": true,
    "thumb": true,
    "inbox": true
  },
  "gemini_configured": true,
  "gemini_tag_model": "gemini-2.5-flash",
  "gemini_stylist_model": "gemini-2.5-pro",
  "server_time": "2026-12-05T14:30:00.000Z"
}
```

### 5.3 `list_all`（全件取得・差分取得）
3 シートのデータを一括返却します。`since`（ISO-8601 文字列）が指定された場合、`updated_at >= since` を満たすレコードのみを返します。

- **`payload`**:
```json
{
  "since": "2026-12-01T00:00:00.000Z"
}
```
（※全件取得時は `payload: {}` または `since` 省略）
- **`data` レスポンス**:
```json
{
  "items": [ /* Item[] */ ],
  "outfits": [ /* Outfit[] */ ],
  "locations": [ /* Location[] */ ],
  "server_time": "2026-12-05T14:30:00.000Z"
}
```

### 5.4 `upsert_item`（アイテムの新規追加・更新）
`id` が指定され既存行に一致する場合はその行を更新（`created_at` は維持し `updated_at` を現在時刻へ更新）し、未指定または未存在の場合は新規行として追加します。

- **`payload`**:
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "name": "オックスフォード白シャツ",
  "category": "tops",
  "sub_category": "shirt",
  "colors": "white",
  "seasons": "spring,autumn",
  "storage_type": "hanger",
  "storage_box": "メインラック",
  "brand": "UNIQLO",
  "size_label": "M",
  "measurements_memo": "",
  "material_memo": "綿100%",
  "image_file_id": "",
  "thumb_file_id": "",
  "ai_tags_json": "{}",
  "status": "active"
}
```
- **`data` レスポンス**: `{ "item": Item, "created": boolean }`

### 5.5 `delete_item`（アイテムの削除）
UUID（`id`）で行を検索します。既定（`hard: false` または省略時）では論理削除（`status = "archived"`, `updated_at` 更新）を行い、`hard: true` 指定時は該当行を物理削除します。

- **`payload`**: `{ "id": "<uuid>", "hard": false }`
- **`data` レスポンス**: `{ "id": "<uuid>", "deleted": true, "mode": "archived" | "hard", "updated_at": "<ISO-8601>" }`

### 5.6 `batch_move_items`（衣替え・収納場所の一括移動）
単一ロック内で複数の `item_ids` の `storage_type`, `storage_box`, `updated_at` をまとめて更新します。

- **`payload`**:
```json
{
  "item_ids": ["uuid-1", "uuid-2"],
  "storage_type": "seasonal_box",
  "storage_box": "冬物衣装ケース1"
}
```
- **`data` レスポンス**:
```json
{
  "updated_count": 2,
  "updated_ids": ["uuid-1", "uuid-2"],
  "missing_ids": [],
  "storage_type": "seasonal_box",
  "storage_box": "冬物衣装ケース1",
  "updated_at": "2026-12-05T14:30:00.000Z"
}
```

### 5.7 `upsert_location` / `delete_location`
- **`upsert_location` payload**: `{ "id"?: "<uuid>", "storage_type": "case", "box_name": "引き出し1段目", "memo"?: "Tシャツ類" }`
  - **`data` レスポンス**: `{ "location": Location, "created": boolean }`
- **`delete_location` payload**: `{ "id": "<uuid>" }`
  - **`data` レスポンス**: `{ "id": "<uuid>", "deleted": true }`

### 5.8 `upsert_outfit` / `delete_outfit`
- **`upsert_outfit` payload**: `{ "id"?: "<uuid>", "title": "春の通勤コーデ", "item_ids_json": "[\"uuid-1\",\"uuid-2\"]", "tpo_tags"?: "office", "temp_range"?: "15-20C", "ai_comment"?: "" }`（`item_ids_json` に文字列配列が渡された場合は GAS 側で JSON 文字列へシリアライズ）
  - **`data` レスポンス**: `{ "outfit": Outfit, "created": boolean }`
- **`delete_outfit` payload**: `{ "id": "<uuid>" }`
  - **`data` レスポンス**: `{ "id": "<uuid>", "deleted": true }`

### 5.9 `upload_image`（Google Drive への画像アップロード）
Base64 エンコードされた画像データ（純粋な Base64 文字列または `data:image/jpeg;base64,...` 形式）を受け取り、`target` に応じて `PHOTO_FOLDER_ID` または `THUMB_FOLDER_ID` の Drive フォルダへ保存します。

- **`payload`**:
```json
{
  "target": "thumb",
  "filename": "item_550e8400_thumb.webp",
  "mime_type": "image/webp",
  "base64_data": "UklGR..."
}
```
- **`data` レスポンス**:
```json
{
  "file_id": "1AbCdEfGhIjKlMnOpQrStUvWxYz",
  "url": "https://lh3.googleusercontent.com/d/1AbCdEfGhIjKlMnOpQrStUvWxYz=w600",
  "target": "thumb"
}
```

### 5.10 `analyze_image`（Gemini AI による衣類画像の自動タグ抽出）
単体登録時のトリミング済み画像（`base64_data` + `mime_type`）または Google Drive `inbox/` 内の画像ファイル（`file_id`）を入力として受け取り、Gemini REST API (`generateContent`) を呼び出して HANGER 標準のカテゴリ・色・季節分類に準拠したメタデータ候補を返します。

- **利用するスクリプトプロパティ**:
  - `GEMINI_API_KEY`（必須・未設定時は `CONFIG_ERROR`）
  - `GEMINI_TAG_MODEL`（任意・未設定時は `gemini-2.5-flash` を既定値として使用）
- **`payload`（パターン A: クライアント側の Base64 画像）**:
```json
{
  "base64_data": "UklGR...",
  "mime_type": "image/webp"
}
```
- **`payload`（パターン B: Drive 上のファイル ID 指定）**:
```json
{
  "file_id": "1InboxDriveFileIdExample"
}
```
- **`data` レスポンス**:
  GAS 側の純粋関数で Markdown コードフェンス除去・未知値の正規化・重複排除を行った安全な JSON を返します。
```json
{
  "name": "オックスフォード ボタンダウン白シャツ",
  "category": "tops",
  "sub_category": "shirt",
  "colors": ["white"],
  "seasons": ["spring", "autumn", "winter"],
  "material_memo": "コットンブロード・オックスフォード系（推定）",
  "confidence_note": "ボタンダウン襟と織り目からシャツと判定しました。",
  "model": "gemini-2.5-flash"
}
```

### 5.11 `list_inbox`（Google Drive `inbox/` 内の未処理画像一覧取得）
スクリプトプロパティ `INBOX_FOLDER_ID` で指定されたフォルダ直下にある画像ファイル（`image/*` かつゴミ箱外）を取得し、最終更新日時（`updated_at`）の新しい順（降順）で返します。

- **`payload`**: `{}`（省略可）
- **`data` レスポンス**:
```json
{
  "files": [
    {
      "file_id": "1InboxDriveFileIdExample",
      "name": "IMG_4821.JPG",
      "mime_type": "image/jpeg",
      "size_bytes": 1843200,
      "updated_at": "2026-12-05T14:20:00.000Z",
      "thumb_url": "https://lh3.googleusercontent.com/d/1InboxDriveFileIdExample=w600"
    }
  ]
}
```

### 5.12 `import_inbox_file`（`inbox/` 画像の本登録フォルダ移動＆サムネイル保存）
`LockService.getScriptLock()` の排他制御下で実行されます。指定された `file_id` が現在 `INBOX_FOLDER_ID` に存在することを検証したうえで `PHOTO_FOLDER_ID` へ移動し（重複取り込みを防止）、オプションでクライアント生成の WebP サムネイル（`thumb_base64`）が渡された場合は `THUMB_FOLDER_ID` へ保存します。

- **`payload`**:
```json
{
  "file_id": "1InboxDriveFileIdExample",
  "thumb_base64": "UklGR...",
  "thumb_mime_type": "image/webp",
  "thumb_filename": "item_550e8400_thumb.webp"
}
```
（※ `thumb_base64`, `thumb_mime_type`, `thumb_filename` は省略可能。省略時は `thumb_file_id` は空文字 `""` となり、`thumb_url` は移動後の `image_file_id` を参照します）
- **`data` レスポンス**:
```json
{
  "image_file_id": "1InboxDriveFileIdExample",
  "thumb_file_id": "1GeneratedThumbFileIdExample",
  "thumb_url": "https://lh3.googleusercontent.com/d/1GeneratedThumbFileIdExample=w600"
}
```

### 5.13 `suggest_outfits`（天気・TPO・1着起点に基づく AI コーディネート提案）
候補となる手持ち衣類のコンパクトな要約リスト（`items_summary`）と、当日の天気情報（Open-Meteo 取得値または手動上書き値）、TPO・気分、任意の起点アイテム（`anchor_item_id`）、補足メモを受け取り、Gemini REST API を呼び出して最大 3 件のコーディネート提案を返します。

- **利用するスクリプトプロパティ**:
  - `GEMINI_API_KEY`（必須・未設定時は `CONFIG_ERROR`）
  - `GEMINI_STYLIST_MODEL`（任意・未設定時は `gemini-2.5-pro` を既定値として使用）
- **`payload`**:
```json
{
  "items_summary": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "name": "オックスフォード白シャツ",
      "category": "tops",
      "sub_category": "shirt",
      "colors": "white",
      "seasons": "spring,autumn,winter",
      "storage_type": "hanger",
      "material_memo": "綿100%"
    }
  ],
  "weather": {
    "location_name": "北九州",
    "temp_max_c": 16.2,
    "temp_min_c": 8.5,
    "precip_prob_max": 60,
    "weather_code": 61,
    "weather_label": "小雨",
    "is_manual": false
  },
  "tpo": "雨の日,カフェ作業",
  "anchor_item_id": "550e8400-e29b-41d4-a716-446655440000",
  "note": "夕方から冷える予報なので羽織りものを含めたい"
}
```
  - `weather`, `anchor_item_id`, `note` は省略可能。`anchor_item_id` を指定する場合は `items_summary` 内に存在する `id` である必要があります（未存在時は `BAD_REQUEST`）。
- **`data` レスポンス**:
  GAS 側の純粋関数（`sanitizeOutfitSuggestions`）で Markdown コードフェンス除去・`items_summary` に存在しない架空 `item_ids` のフィルタリング・`anchor_item_id` 指定時の確実な維持を行い、最大 3 件の安全な JSON を返します。
```json
{
  "suggestions": [
    {
      "title": "小雨の日も安心な撥水コート×白シャツのカフェ作業コーデ",
      "item_ids": [
        "550e8400-e29b-41d4-a716-446655440000",
        "660e8400-e29b-41d4-a716-446655440001",
        "770e8400-e29b-41d4-a716-446655440002"
      ],
      "tpo_tags": ["雨の日", "カフェ作業"],
      "temp_range": "9〜16℃",
      "reason": "最高16℃・降水確率60%に合わせ、起点の白シャツに撥水ステンカラーコートを重ねて体温調節しやすくまとめました。",
      "styling_tip": "室内ではコートを脱ぎ、シャツの袖をひと折りすると軽やかな作業スタイルになります。"
    }
  ],
  "model": "gemini-2.5-pro"
}
```

### 5.14 `diagnose_purchase`（買い物相性＆重複アイテム AI 診断）
店頭や EC サイトで購入を検討している衣類の写真（`base64_data` + `mime_type`）と現在の手持ちワードローブ要約（`items_summary`）をマルチモーダル入力として Gemini REST API で解析し、相性スコア・既存アイテムとの重複注意アラート・購入後の着回しシミュレーションを返します。
**※診断用の画像はメモリ上でのみ一時解析され、Google Drive やスプレッドシートには一切保存されません。**

- **利用するスクリプトプロパティ**:
  - `GEMINI_API_KEY`（必須・未設定時は `CONFIG_ERROR`）
  - `GEMINI_STYLIST_MODEL`（任意・未設定時は `gemini-2.5-pro` を既定値として使用）
- **`payload`**:
```json
{
  "base64_data": "UklGR...",
  "mime_type": "image/webp",
  "items_summary": [ /* WardrobeItemSummary[] */ ],
  "note": "店頭で試着中（19,800円）。春秋の通勤にも使えるか知りたい"
}
```
- **`data` レスポンス**:
  GAS 側の純粋関数（`sanitizePurchaseDiagnosis`）で `compatibility_score` の `0`〜`100` クランプ、`verdict`（`'buy' | 'consider' | 'hold'`）の正規化、`items_summary` に存在しない架空 `item_id` 参照の除外、および部分欠損・不正 JSON への安全なフォールバックを行って返します。
```json
{
  "verdict": "consider",
  "compatibility_score": 64,
  "duplicate_warnings": [
    {
      "item_id": "demo-item-02",
      "reason": "手持ちの「ウールサージ シングルブレザー」と色味（ネイビー）・用途（きれいめ羽織り）が近く、着用シーンが重なりやすい点に注意が必要です。"
    }
  ],
  "suggested_outfits": [
    {
      "title": "検討中アイテム × チャコールスラックスの通勤きれいめコーデ",
      "item_ids": ["demo-item-01", "demo-item-05", "demo-item-12"],
      "reason": "手持ちの白BDシャツとチャコールスラックスにそのまま馴染み、オン・オフ両方で着回せます。"
    }
  ],
  "summary_comment": "シルエットや着回し力は高い一方、既存のネイビージャケットと役割が重なります。素材感（季節の違いや洗濯性）で明確な使い分けができる場合のみ購入をおすすめします。",
  "model": "gemini-2.5-pro"
}
```


