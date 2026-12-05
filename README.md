# HANGER

Google Sheets（データベース）・Google Drive（画像ストレージ）・Google Apps Script（Web API `/exec`）をバックエンドに用いる、個人向けワードローブ管理 PWA & Android コンパニオンアプリです。

## ディレクトリ構成

- [`docs/SPEC.md`](docs/SPEC.md) — Google Sheets 3テーブル定義・GAS JSON Web API 共通仕様書
- [`gas/Code.gs`](gas/Code.gs) — `hanger-db` スプレッドシートにバインドする GAS Web API 実装
- [`gas/SETUP.md`](gas/SETUP.md) — GAS 手動セットアップ・デプロイ・疎通テスト手順書
- `web/` — Vite + React + TypeScript 製 PWA クライアント
- `android/` — Android コンパニオンアプリ（Step 5 以降で追加予定）

## 開発・検証コマンド (`web/`)

```bash
cd web
npm install
npm run dev       # 開発サーバー起動
npm test          # Vitest 単体テスト実行
npx tsc --noEmit  # TypeScript 型チェック
npm run build     # 本番用静的ビルド生成
```
