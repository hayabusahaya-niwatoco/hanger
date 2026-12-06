# Google Apps Script バックエンド セットアップ手順 (`gas/SETUP.md`)

このドキュメントでは、Google スプレッドシート `hanger-db` に `gas/Code.gs` を組み込み、HANGER の Web API（`/exec`）として公開・疎通確認するまでの手順を説明します。

---

## 1. Google Drive フォルダとフォルダ ID の確認

Google Drive 上の `hanger/` フォルダ内に以下の構成が揃っていることを確認します。

```text
hanger/
├── hanger-db      （Google スプレッドシート）
├── inbox/         （※フォルダ名が indox 等になっている場合は必要に応じて inbox へ変更してください）
├── photos/        （元画像保存用フォルダ）
└── thumbs/        （サムネイル保存用フォルダ）
```

### フォルダ ID の控え方
1. Google Drive で `photos/`、`thumbs/`、`inbox/` の各フォルダを順番に開きます。
2. ブラウザのアドレスバーの末尾にある文字列を控えます。
   - 例: `https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz` の場合、`1AbCdEfGhIjKlMnOpQrStUvWxYz` がフォルダ ID です。

### 画像表示用の共有設定（推奨）
PWA や Android アプリから `https://lh3.googleusercontent.com/d/{fileId}=w600` 形式でサムネイル・元画像・`inbox/` プレビューを直接表示するため、`photos/`、`thumbs/`、`inbox/` の各フォルダに対して以下の設定を行っておきます。
1. フォルダを右クリック → **「共有」** → **「共有」** を開く。
2. 「一般的なアクセス」を **「リンクを知っている全員」**（役割: **閲覧者**）に変更して保存する。
   - ※フォルダ単位で設定しておくと、今後 API 経由で保存・移動される画像ファイルにも自動で閲覧権限が継承されます。

---

## 2. `Code.gs` の貼り付け

1. Google Drive からスプレッドシート **`hanger-db`** を開きます。
2. 上部メニューの **「拡張機能」** → **「Apps Script」** をクリックします。
3. エディタが開いたら、左側のファイル一覧にある `コード.gs`（または `Code.gs`）を選択します。
4. 既存の初期コード（`function myFunction() {}`）をすべて削除し、このリポジトリの `gas/Code.gs` の内容を **全文そのままコピー＆ペースト** して保存（`Ctrl + S`）します。
5. プロジェクト名をわかりやすい名前（例: `hanger-gas-api`）に変更しておきます。

---

## 3. スクリプト プロパティの設定

機密情報やフォルダ ID、AI モデル名はコードにハードコードせず、すべてスクリプト プロパティに登録します。

1. Apps Script エディタ左メニューの **歯車アイコン（プロジェクトの設定）** を開きます。
2. ページ下部の **「スクリプト プロパティ」** セクションで **「スクリプト プロパティを追加」** をクリックし、以下のプロパティを登録します。

| プロパティ | 値の説明 | 必須度 |
| :--- | :--- | :---: |
| `API_PASSCODE` | クライアント認証用の任意のパスコード文字列（十分に推測しづらい文字列を設定） | **必須** |
| `PHOTO_FOLDER_ID` | `photos/` フォルダの ID（単体登録および `import_inbox_file` の移動先） | **必須** |
| `THUMB_FOLDER_ID` | `thumbs/` フォルダの ID（WebP サムネイル保存先） | **必須** |
| `INBOX_FOLDER_ID` | `inbox/` フォルダの ID（Step 2 の `list_inbox` / `import_inbox_file` で使用） | **Step 2 一括取込で必須** |
| `GEMINI_API_KEY` | Google AI Studio 等で発行した Gemini API キー（`analyze_image` / `suggest_outfits` / `diagnose_purchase` で使用） | AI機能利用時必須 |
| `GEMINI_TAG_MODEL` | `analyze_image`（衣類画像の自動タグ付け）で使用する Gemini モデル名（未設定時は既定値 `gemini-2.5-flash` を使用） | 任意 |
| `GEMINI_STYLIST_MODEL` | `suggest_outfits`（AIコーデ提案）および `diagnose_purchase`（買い物相性診断）で使用する Gemini モデル名（未設定時は既定値 `gemini-2.5-pro` を使用） | 任意 |

3. **「スクリプト プロパティを保存」** をクリックします。

---

## 4. シート初期化 (`initSheets`) の実行と権限承認

1. Apps Script エディタ左メニューの **`< >`（エディタ）** に戻ります。
2. エディタ上部ツールバーの関数選択ドロップダウンから **`initSheets`** を選択し、**「実行」** をクリックします。
3. 初回実行時（および外部 API 通信 `UrlFetchApp` が追加された後の再承認時）は「承認が必要です」ダイアログが表示されるため、以下の手順で承認します。
   1. **「権限を確認」** をクリック → 自分の Google アカウントを選択。
   2. 「このアプリは Google で確認されていません」と表示されたら、左下の **「詳細」** → **「hanger-gas-api（安全ではないページ）に移動」** をクリック。
   3. スプレッドシート、Google Drive、および外部サービスへの接続権限（Gemini REST API 呼び出し用）を確認し、**「許可」** をクリック。
4. 実行ログに「実行完了」と表示されたら、`hanger-db` スプレッドシートを開き、以下の 3 シートが固定ヘッダー付きで作成されていることを確認します。
   - `items`（18列）
   - `outfits`（8列）
   - `locations`（5列）
   - ※最初からあった空の `シート1` は不要であれば削除して構いません。
   - ※今後もしスプレッドシート上で直接行を手入力して `id` 列が空になった場合は、同じ手順で **`backfillIds`** を実行すると UUID が自動採番されます。

---

## 5. Web アプリとしてデプロイ

1. Apps Script エディタ右上の **「デプロイ」** → **「新しいデプロイ」** をクリックします。
2. 「種類の選択」の歯車アイコンをクリックし、**「ウェブアプリ」** を選択します。
3. 以下の通り設定します。
   - **説明**: `Step 3 AI outfit stylist, lookbook & purchase check`（任意）
   - **次のユーザーとして実行**: **自分**（Execute as: Me）
   - **アクセスできるユーザー**: **全員**（Who has access: Anyone）
     - ※ここが「全員」になっていないと、PWA からのアクセス時に CORS エラーまたは Google ログイン HTML が返されます（実データの保護は `API_PASSCODE` で行います）。
4. **「デプロイ」** をクリックし、表示された **ウェブアプリの URL**（末尾が `/exec` の URL）をコピーして控えます。

> **重要（コード更新時の注意）**:
> `Code.gs` を Step 3 版へ更新した際は、保存しただけでは `/exec` に反映されません。必ず **「デプロイ」→「デプロイを管理」→ 鉛筆アイコン（編集）→ バージョン「新バージョン」→「デプロイ」** を実行してください（この手順なら URL を変えずに更新できます）。

---

## 6. 疎通テスト手順

### 6.1 シークレットウィンドウ（ブラウザ）での `GET` 確認
1. ブラウザの **シークレットウィンドウ（プライベートブラウズ）** を開きます（Google アカウント未ログイン状態で権限設定が正しいか確認するため）。
2. コピーした `/exec` URL をアドレスバーに貼り付けて開きます。
3. ログイン画面に飛ばされず、以下のような JSON が表示されれば公開設定は正常です。

```json
{"ok":true,"data":{"status":"alive","service":"hanger-gas-api","version":"0.3.0","server_time":"..."}}
```

### 6.2 PowerShell (`Invoke-RestMethod`) での `POST` 確認
Windows PowerShell から `ping` および各アクション（`list_inbox`, `analyze_image`, `suggest_outfits`, `diagnose_purchase` 等）をテストできます（文字化け防止のため UTF-8 バイト列として送信します）。

```powershell
$GasUrl = "https://script.google.com/macros/s/<YOUR_DEPLOYMENT_ID>/exec"
$Passcode = "<YOUR_API_PASSCODE>"

# 1. ping テスト
$PingBody = @{
  action   = "ping"
  passcode = $Passcode
  payload  = @{}
} | ConvertTo-Json -Compress

Invoke-RestMethod `
  -Method Post `
  -Uri $GasUrl `
  -ContentType "text/plain;charset=utf-8" `
  -Body ([System.Text.Encoding]::UTF8.GetBytes($PingBody)) | ConvertTo-Json -Depth 5

# 2. list_inbox テスト（inbox/ 内の未処理画像一覧を新着順で取得）
$InboxBody = @{
  action   = "list_inbox"
  passcode = $Passcode
  payload  = @{}
} | ConvertTo-Json -Compress

Invoke-RestMethod `
  -Method Post `
  -Uri $GasUrl `
  -ContentType "text/plain;charset=utf-8" `
  -Body ([System.Text.Encoding]::UTF8.GetBytes($InboxBody)) | ConvertTo-Json -Depth 5
```

`ping` で以下のように `ok: true` と全シート・フォルダの設定状況（および `gemini_configured` / `gemini_tag_model` / `gemini_stylist_model`）が返ればセットアップ完了です。

```json
{
  "ok": true,
  "data": {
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
  },
  "server_time": "2026-12-05T14:30:00.000Z"
}
```

### 6.3 Step 2 追加アクションの概要
- **`analyze_image`**: `{ base64_data, mime_type }` または `{ file_id }` を渡し、Gemini API (`GEMINI_TAG_MODEL`、既定 `gemini-2.5-flash`) で `{ name, category, sub_category, colors, seasons, material_memo, confidence_note }` を抽出します。
- **`list_inbox`**: `INBOX_FOLDER_ID` 内の画像ファイル一覧（`file_id`, `name`, `mime_type`, `size_bytes`, `updated_at`, `thumb_url`）を新着順で返します。
- **`import_inbox_file`**: `LockService` 排他制御のもと、指定した `file_id` を `INBOX_FOLDER_ID` から `PHOTO_FOLDER_ID` へ移動し（重複取り込み防止）、任意の WebP サムネイル（`thumb_base64`）を `THUMB_FOLDER_ID` に保存して `{ image_file_id, thumb_file_id, thumb_url }` を返します。

### 6.4 Step 3 追加アクションの概要
- **`suggest_outfits`**: `{ items_summary, weather?, tpo, anchor_item_id?, note? }` を渡し、Gemini API（`GEMINI_STYLIST_MODEL`、未設定時の既定値 `gemini-2.5-pro`）で手持ち衣類の組み合わせを最大 3 件提案します。架空の `item_ids` はサーバー側で自動除外され、`anchor_item_id`（1着起点）を指定した場合は全提案に確実に含まれます。気に入った提案は `upsert_outfit` で `outfits` シート（ルックブック）へそのまま保存できます。
- **`diagnose_purchase`**: `{ base64_data, mime_type, items_summary, note? }` を渡し、Gemini API（`GEMINI_STYLIST_MODEL`、既定 `gemini-2.5-pro`）で店頭・EC の購入検討アイテム写真と手持ちワードローブの相性スコア（`0`〜`100`）、類似アイテム重複注意アラート、着回しシミュレーションを診断します。診断画像はメモリ上でのみ解析され、Google Drive には一切保存されません。
  - ※コストや応答速度を優先したい場合は、スクリプト プロパティ `GEMINI_STYLIST_MODEL` に `gemini-2.5-flash` 等を設定することでモデルを切り替えられます。

続けて PWA（`web/`）を起動し、「設定」タブから **「接続テスト (Ping)」**、「登録・取込」タブから写真登録・一括取り込み、および **「コーデ・診断」** タブから AI コーデ提案・ルックブック管理・買い物相性診断を利用できます。

