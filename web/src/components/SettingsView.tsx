import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createGasClient, GasClientError } from '../api/gasClient.ts';
import { useElapsedSeconds } from '../hooks/useElapsedSeconds.ts';
import type { GasSuccessResponse, PingData } from '../types/models.ts';

export type PingViewState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | {
      kind: 'success';
      response: GasSuccessResponse<PingData>;
      elapsedSeconds: number;
    }
  | {
      kind: 'error';
      code: string;
      message: string;
      hint?: string;
      elapsedSeconds: number;
    };

import { formatSyncedAt } from '../utils/localCache.ts';

export interface SettingsViewProps {
  webAppUrl: string;
  passcode: string;
  savedSnapshot: { url: string; passcode: string };
  demoMode: boolean;
  demoItemCount: number;
  demoOutfitCount?: number;
  demoLocationCount: number;
  isOfflineReadOnly?: boolean;
  lastSyncedAt?: string;
  cachedItemCount?: number;
  onClearLiveCache?: () => void;
  onChangeWebAppUrl: (url: string) => void;
  onChangePasscode: (passcode: string) => void;
  onSaveConnectionSettings: (url: string, passcode: string) => boolean;
  onClearConnectionSettings: () => void;
  onToggleDemoMode: (nextDemoMode: boolean) => void;
  onResetDemoData: () => void;
  onSwitchToLiveAndSync: () => void;
}

export function SettingsView({
  webAppUrl,
  passcode,
  savedSnapshot,
  demoMode,
  demoItemCount,
  demoOutfitCount,
  demoLocationCount,
  isOfflineReadOnly = false,
  lastSyncedAt,
  cachedItemCount = 0,
  onClearLiveCache,
  onChangeWebAppUrl,
  onChangePasscode,
  onSaveConnectionSettings,
  onClearConnectionSettings,
  onToggleDemoMode,
  onResetDemoData,
  onSwitchToLiveAndSync,
}: SettingsViewProps) {
  const [showPasscode, setShowPasscode] = useState<boolean>(false);
  const [saveNotice, setSaveNotice] = useState<string>('');
  const [pingState, setPingState] = useState<PingViewState>({ kind: 'idle' });
  const abortRef = useRef<AbortController | null>(null);

  const liveElapsedSeconds = useElapsedSeconds(pingState.kind === 'loading');

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const isDirty =
    webAppUrl !== savedSnapshot.url || passcode !== savedSnapshot.passcode;

  const handleSaveSettings = () => {
    const ok = onSaveConnectionSettings(webAppUrl.trim(), passcode);
    setSaveNotice(
      ok
        ? 'ブラウザの localStorage に保存しました'
        : 'localStorage への保存に失敗しました'
    );
  };

  const handleClearSettings = () => {
    abortRef.current?.abort();
    onClearConnectionSettings();
    setPingState({ kind: 'idle' });
    setSaveNotice('保存済みの接続設定を消去しました');
  };

  const handlePingTest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    abortRef.current?.abort();

    const trimmedUrl = webAppUrl.trim();
    onChangeWebAppUrl(trimmedUrl);
    const savedOk = onSaveConnectionSettings(trimmedUrl, passcode);
    setSaveNotice(
      savedOk
        ? 'ブラウザの localStorage に保存しました'
        : 'localStorage への保存に失敗しました'
    );

    const controller = new AbortController();
    abortRef.current = controller;

    const startedAt = performance.now();
    setPingState({ kind: 'loading' });

    try {
      const client = createGasClient({
        webAppUrl: trimmedUrl,
        passcode,
      });
      const res = await client.ping({ signal: controller.signal });
      const elapsedSeconds = (performance.now() - startedAt) / 1000;
      setPingState({
        kind: 'success',
        response: res,
        elapsedSeconds,
      });
    } catch (err) {
      const elapsedSeconds = (performance.now() - startedAt) / 1000;
      if (err instanceof GasClientError) {
        setPingState({
          kind: 'error',
          code: err.code,
          message: err.message,
          hint: err.hint,
          elapsedSeconds,
        });
      } else {
        setPingState({
          kind: 'error',
          code: 'UNKNOWN_ERROR',
          message: err instanceof Error ? err.message : '不明なエラーが発生しました。',
          elapsedSeconds,
        });
      }
    }
  };

  return (
    <div className="settings-view-stack">
      {/* デモデータモード切り替えカード */}
      <section className="surface-card" aria-labelledby="demo-mode-heading">
        <div className="demo-card-header">
          <div>
            <div className="demo-heading-row">
              <h2 id="demo-mode-heading" className="card-heading">
                デモデータモード
              </h2>
              <span className={`badge ${demoMode ? 'badge-ok' : 'badge-neutral'}`}>
                {demoMode ? 'ON（サンプル表示中）' : 'OFF（GAS本番通信）'}
              </span>
            </div>
            <p className="card-description demo-card-description">
              GAS 未デプロイ・オフライン環境でも、日本の一般的なワードローブ（ハンガー・衣装ケース・衣替えクリアケース）のサンプルデータで全機能を検証できます。
            </p>
          </div>

          <button
            id="demo-mode-switch"
            type="button"
            role="switch"
            aria-checked={demoMode}
            aria-label="デモデータモード切替"
            className={`switch-toggle ${demoMode ? 'is-on' : ''}`}
            onClick={() => onToggleDemoMode(!demoMode)}
          >
            <span className="switch-thumb" />
          </button>
        </div>

        {demoMode && (
          <div className="demo-status-strip">
            <span className="demo-stats-text">
              現在のデモデータ: アイテム <strong>{demoItemCount}</strong> 件 /{' '}
              {demoOutfitCount !== undefined && (
                <>
                  コーデ <strong>{demoOutfitCount}</strong> 件 /{' '}
                </>
              )}
              収納場所 <strong>{demoLocationCount}</strong> 件（端末内 localStorage に保持）
            </span>
            <button
              id="reset-demo-data-btn"
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onResetDemoData}
            >
              初期サンプルに戻す
            </button>
          </div>
        )}
      </section>

      {/* Step 0 GAS 接続設定 & Ping 疎通確認カード */}
      <section className="surface-card" aria-labelledby="settings-heading">
        <h2 id="settings-heading" className="card-heading">
          GAS バックエンド接続設定
        </h2>
        <p className="card-description">
          <code>hanger-db</code> にデプロイした Google Apps Script ウェブアプリの URL（末尾{' '}
          <code>/exec</code>）とパスコードを設定します。入力内容は端末内の{' '}
          <code>localStorage</code> にのみ保存されます。
        </p>

        <form className="form-stack" onSubmit={handlePingTest} noValidate>
          <div className="field-group">
            <div className="field-label-row">
              <label htmlFor="gas-url-input" className="field-label">
                GAS Web App URL
              </label>
            </div>
            <input
              id="gas-url-input"
              type="url"
              className="text-input"
              placeholder="https://script.google.com/macros/s/.../exec"
              value={webAppUrl}
              onChange={(e) => {
                onChangeWebAppUrl(e.target.value);
                setSaveNotice('');
              }}
              autoComplete="url"
              spellCheck={false}
            />
            <p className="field-helper">
              Apps Script の「新しいデプロイ」で発行されたウェブアプリ URL を貼り付けてください。
            </p>
          </div>

          <div className="field-group">
            <div className="field-label-row">
              <label htmlFor="gas-passcode-input" className="field-label">
                Passcode (`API_PASSCODE`)
              </label>
            </div>
            <div className="password-input-wrap">
              <input
                id="gas-passcode-input"
                type={showPasscode ? 'text' : 'password'}
                className="text-input"
                placeholder="スクリプトプロパティに設定したパスコード"
                value={passcode}
                onChange={(e) => {
                  onChangePasscode(e.target.value);
                  setSaveNotice('');
                }}
                autoComplete="current-password"
              />
              <button
                id="toggle-passcode-btn"
                type="button"
                className="btn btn-toggle"
                onClick={() => setShowPasscode((prev) => !prev)}
                aria-pressed={showPasscode}
              >
                {showPasscode ? '非表示' : '表示'}
              </button>
            </div>
          </div>

          <div className="action-bar">
            <div className="secondary-actions">
              <button
                id="save-settings-btn"
                type="button"
                className="btn btn-secondary"
                onClick={handleSaveSettings}
                disabled={pingState.kind === 'loading'}
              >
                設定を保存
              </button>
              <button
                id="clear-settings-btn"
                type="button"
                className="btn btn-ghost"
                onClick={handleClearSettings}
                disabled={pingState.kind === 'loading'}
              >
                クリア
              </button>
              <span
                className={`save-feedback ${!isDirty && savedSnapshot.url ? 'is-saved' : ''}`}
                aria-live="polite"
              >
                {saveNotice ||
                  (isDirty
                    ? '未保存の変更があります'
                    : savedSnapshot.url
                      ? '保存済み'
                      : '未設定')}
              </span>
            </div>

            <button
              id="ping-test-btn"
              type="submit"
              className="btn btn-primary"
              disabled={pingState.kind === 'loading' || isOfflineReadOnly}
            >
              {pingState.kind === 'loading' ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  <span>接続中... ({liveElapsedSeconds.toFixed(1)}s)</span>
                </>
              ) : (
                <span>接続テスト (Ping)</span>
              )}
            </button>
          </div>
        </form>

        {!demoMode && (
          <div className="cache-status-strip">
            <span className="cache-status-text">
              オフライン閲覧キャッシュ:{' '}
              {lastSyncedAt ? (
                <>
                  <strong>最終同期 {formatSyncedAt(lastSyncedAt)}</strong>（
                  {cachedItemCount} 件保持）
                </>
              ) : (
                '未作成（初回同期後に自動保存されます）'
              )}
            </span>
            {lastSyncedAt && onClearLiveCache && (
              <button
                id="clear-live-cache-btn"
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={onClearLiveCache}
              >
                キャッシュを削除
              </button>
            )}
          </div>
        )}
      </section>

      {pingState.kind !== 'idle' && (
        <section className="surface-card" aria-live="polite">
          <h2 className="card-heading">接続テスト結果</h2>

          {pingState.kind === 'loading' && (
            <div className="status-banner is-loading">
              <div className="status-header-row">
                <div className="status-title">
                  <span className="spinner" aria-hidden="true" />
                  <span>GAS Web API へ Ping リクエストを送信しています...</span>
                </div>
                <span className="elapsed-pill">
                  経過: {liveElapsedSeconds.toFixed(1)} 秒
                </span>
              </div>
              <p className="status-message">
                初回アクセス時（コールドスタート）は応答まで 2〜6 秒ほどかかる場合があります。
              </p>
            </div>
          )}

          {pingState.kind === 'error' && (
            <div className="status-banner is-error">
              <div className="status-header-row">
                <div className="status-title">
                  <span>接続エラー</span>
                  <span className="error-code-badge">{pingState.code}</span>
                </div>
                <span className="elapsed-pill">
                  経過: {pingState.elapsedSeconds.toFixed(2)} 秒
                </span>
              </div>
              <p className="status-message">{pingState.message}</p>
              {pingState.hint && <p className="status-hint">{pingState.hint}</p>}
            </div>
          )}

          {pingState.kind === 'success' && (
            <>
              <div className="status-banner is-success">
                <div className="status-header-row">
                  <div className="status-title">
                    <span>接続成功 (status: {pingState.response.data.status})</span>
                  </div>
                  <span className="elapsed-pill">
                    応答時間: {pingState.elapsedSeconds.toFixed(2)} 秒
                  </span>
                </div>
                <p className="status-message">
                  サーバー時刻: <code>{pingState.response.server_time}</code>
                </p>
                {demoMode && (
                  <div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={onSwitchToLiveAndSync}
                    >
                      デモモードを OFF にして本番データを同期する
                    </button>
                  </div>
                )}
              </div>

              <div className="readiness-section">
                <div className="readiness-box">
                  <h3 className="readiness-box-title">
                    Google Sheets 初期化状態 (`initSheets`)
                  </h3>
                  <ul className="check-list">
                    {(['items', 'outfits', 'locations'] as const).map((sheetName) => {
                      const ready = pingState.response.data.sheets[sheetName];
                      return (
                        <li key={sheetName} className="check-item">
                          <span className="check-name">{sheetName}</span>
                          <span className={`badge ${ready ? 'badge-ok' : 'badge-warn'}`}>
                            {ready ? '作成済み' : '未作成'}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <div className="readiness-box">
                  <h3 className="readiness-box-title">
                    スクリプト プロパティ設定状態
                  </h3>
                  <ul className="check-list">
                    {(
                      [
                        ['photo', 'PHOTO_FOLDER_ID'],
                        ['thumb', 'THUMB_FOLDER_ID'],
                        ['inbox', 'INBOX_FOLDER_ID'],
                      ] as const
                    ).map(([key, propLabel]) => {
                      const configured =
                        pingState.response.data.folders_configured[key];
                      return (
                        <li key={key} className="check-item">
                          <span className="check-name">{propLabel}</span>
                          <span
                            className={`badge ${configured ? 'badge-ok' : 'badge-warn'}`}
                          >
                            {configured ? '設定済み' : '未設定'}
                          </span>
                        </li>
                      );
                    })}
                    <li className="check-item">
                      <span className="check-name">GEMINI_API_KEY</span>
                      <span
                        className={`badge ${
                          pingState.response.data.gemini_configured
                            ? 'badge-ok'
                            : 'badge-neutral'
                        }`}
                      >
                        {pingState.response.data.gemini_configured
                          ? '設定済み'
                          : '未設定 (AI機能任意)'}
                      </span>
                    </li>
                    {pingState.response.data.gemini_tag_model && (
                      <li className="check-item">
                        <span className="check-name">GEMINI_TAG_MODEL</span>
                        <span className="badge badge-neutral">
                          {pingState.response.data.gemini_tag_model}
                        </span>
                      </li>
                    )}
                    {pingState.response.data.gemini_stylist_model && (
                      <li className="check-item">
                        <span className="check-name">GEMINI_STYLIST_MODEL</span>
                        <span className="badge badge-neutral">
                          {pingState.response.data.gemini_stylist_model}
                        </span>
                      </li>
                    )}
                  </ul>
                </div>
              </div>

              <details id="raw-json-details" className="raw-json-details">
                <summary className="raw-json-summary">
                  レスポンス JSON を表示
                </summary>
                <pre className="raw-json-pre">
                  {JSON.stringify(pingState.response, null, 2)}
                </pre>
              </details>
            </>
          )}
        </section>
      )}
    </div>
  );
}
