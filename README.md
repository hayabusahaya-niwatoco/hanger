# HANGER

Google Sheets（データベース）・Google Drive（画像ストレージ）・Google Apps Script（Web API `/exec`）をバックエンドに用いる、個人向けワードローブ・衣替え管理 PWA です。

## 主な機能

- **クローゼット**: キーワード検索・カテゴリ／色／季節／収納形態の 2 タップ高速絞り込み、衣替え・一括移動モード
- **収納マップ & ワードローブ分析**:
  - `ハンガー` / `衣装ケース` / `衣替えクリアケース` ごとの保管数・ボックス中身ドリルダウン
  - セグメント切替で利用できる **ワードローブ分析**（KPI サマリー、カラーバランス、カテゴリ内訳、季節カバー率、収納分布、ルールベース所見、クローゼット絞り込みへの 1 タップ遷移）
- **登録・取込**: カメラ／写真からの単体登録（WebP 2 段階自動圧縮・任意背景透過・Gemini AI 自動タグ）および Google Drive `inbox/` からの連続取り込み
- **コーデ・診断**: 天気連動の AI コーデ提案、お気に入りルックブック管理、買い物前の手持ち相性診断
- **オフライン閲覧キャッシュ & PWA 対応**: 最終同期スナップショットを端末内 `localStorage` に保持し、電波の弱い店舗内でも手持ち服・実寸を高速閲覧可能（オフライン時は書き込み系操作を安全に無効化）。ホーム画面へのインストール（`standalone`）にも対応

## ディレクトリ構成

- [`docs/SPEC.md`](docs/SPEC.md) — Google Sheets 3 テーブル定義・GAS JSON Web API 共通仕様書
- [`gas/Code.gs`](gas/Code.gs) — `hanger-db` スプレッドシートにバインドする GAS Web API 実装
- [`gas/SETUP.md`](gas/SETUP.md) — GAS 手動セットアップ・デプロイ・疎通テスト手順書
- `web/` — Vite + React + TypeScript 製 PWA クライアント
  - `web/public/manifest.webmanifest` / `web/public/icons/` / `web/public/sw.js` — PWA マニフェスト・アイコン・App Shell 用 Service Worker
- `.github/workflows/`
  - [`ci.yml`](.github/workflows/ci.yml) — PR / `main` push 時のテスト・型チェック・ビルド検証
  - [`deploy-pages.yml`](.github/workflows/deploy-pages.yml) — `main` push 時の GitHub Pages 自動デプロイ
- `android/` — Android コンパニオンアプリ（Step 5 以降で追加予定）

## セットアップ手順

1. **GAS バックエンドの準備**: [`gas/SETUP.md`](gas/SETUP.md) に沿って Google Sheets (`hanger-db`)・Google Drive フォルダ・スクリプトプロパティ・GAS ウェブアプリ (`/exec`) をデプロイします（API 仕様の詳細は [`docs/SPEC.md`](docs/SPEC.md) を参照）。
2. **PWA から接続**: 公開 URL またはローカル起動したアプリの **設定** タブで `GAS Web App URL` と `API_PASSCODE` を入力し、「接続テスト (Ping)」で疎通確認後に本番同期を開始します（未設定状態でも **デモデータモード** で全画面を体験できます）。

## GitHub Pages の有効化手順（2 ステップ）

`.github/workflows/deploy-pages.yml` が `main` ブランチへのマージ時に `VITE_BASE_PATH="/hanger/"` で自動ビルド＆デプロイを行います。初回のみリポジトリ側で以下を設定してください。

1. GitHub リポジトリの **Settings** → **Pages** を開く
2. **Build and deployment** の **Source** で **GitHub Actions** を選択して保存する

設定後、`main` への push（または **Actions** タブから `Deploy PWA to GitHub Pages` の手動実行）で `https://<ユーザー名>.github.io/hanger/` に自動公開されます。スマートフォンのブラウザから開き、「ホーム画面に追加」でアプリとして利用できます。

## ローカル開発・検証コマンド (`web/`)

```bash
cd web
npm install
npm run dev       # 開発サーバー起動
npm test          # Vitest 単体・コンポーネントテスト実行
npx tsc --noEmit  # TypeScript 型チェック
npm run build     # 本番用静的ビルド生成（GitHub Pages 用は VITE_BASE_PATH="/hanger/" npm run build）
```
