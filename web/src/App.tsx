import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createGasClient, GasClientError } from './api/gasClient.ts';
import type { GasSuccessResponse, PingData } from './types/models.ts';

const STORAGE_KEYS = {
  WEB_APP_URL: 'hanger.gasWebAppUrl',
  PASSCODE: 'hanger.gasPasscode',
} as const;

type PingViewState =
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

function readInitialStorage(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

export default function App() {
  const [webAppUrl, setWebAppUrl] = useState<string>(() =>
    readInitialStorage(STORAGE_KEYS.WEB_APP_URL)
  );
  const [passcode, setPasscode] = useState<string>(() =>
    readInitialStorage(STORAGE_KEYS.PASSCODE)
  );
  const [savedSnapshot, setSavedSnapshot] = useState<{ url: string; passcode: string }>(
    () => ({
      url: readInitialStorage(STORAGE_KEYS.WEB_APP_URL),
      passcode: readInitialStorage(STORAGE_KEYS.PASSCODE),
    })
  );
  const [showPasscode, setShowPasscode] = useState<boolean>(false);
  const [saveNotice, setSaveNotice] = useState<string>('');
  const [pingState, setPingState] = useState<PingViewState>({ kind: 'idle' });
  const [liveElapsedSeconds, setLiveElapsedSeconds] = useState<number>(0);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (pingState.kind !== 'loading') {
      return undefined;
    }
    const startedAt = performance.now();
    setLiveElapsedSeconds(0);

    const timerId = window.setInterval(() => {
      const sec = (performance.now() - startedAt) / 1000;
      setLiveElapsedSeconds(sec);
    }, 100);

    return () => {
      window.clearInterval(timerId);
    };
  }, [pingState.kind]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const isDirty =
    webAppUrl !== savedSnapshot.url || passcode !== savedSnapshot.passcode;

  const persistToLocalStorage = (nextUrl: string, nextPasscode: string) => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.WEB_APP_URL, nextUrl);
      window.localStorage.setItem(STORAGE_KEYS.PASSCODE, nextPasscode);
      setSavedSnapshot({ url: nextUrl, passcode: nextPasscode });
      setSaveNotice('ブラウザの localStorage に保存しました');
    } catch {
      setSaveNotice('localStorage への保存に失敗しました');
    }
  };

  const handleSaveSettings = () => {
    persistToLocalStorage(webAppUrl.trim(), passcode);
  };

  const handleClearSettings = () => {
    abortRef.current?.abort();
    try {
      window.localStorage.removeItem(STORAGE_KEYS.WEB_APP_URL);
      window.localStorage.removeItem(STORAGE_KEYS.PASSCODE);
    } catch {
      // ignore storage errors
    }
    setWebAppUrl('');
    setPasscode('');
    setSavedSnapshot({ url: '', passcode: '' });
    setPingState({ kind: 'idle' });
    setSaveNotice('保存済みの接続設定を消去しました');
  };

  const handlePingTest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    abortRef.current?.abort();

    const trimmedUrl = webAppUrl.trim();
    setWebAppUrl(trimmedUrl);
    persistToLocalStorage(trimmedUrl, passcode);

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
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner">
          <div className="brand-group">
            <span className="brand-mark" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 128 128" fill="none">
                <path
                  d="M64 30c-7.2 0-13 5.8-13 13 0 2.8 2.2 5 5 5s5-2.2 5-5c0-1.7 1.3-3 3-3s3 1.3 3 3c0 2.1-1.3 3.9-3.3 4.6L59 49.3c-3.1 1.1-5 4-5 7.3v3.1L22.6 79.1C18.8 81.4 17 85.6 17 90c0 6.6 5.4 12 12 12h70c6.6 0 12-5.4 12-12 0-4.4-1.8-8.6-5.6-10.9L74 59.7v-3.1c0-.9-.2-1.8-.5-2.6 5.1-2.7 8.5-8 8.5-14 0-7.2-5.8-10-18-10zM29 92c-1.1 0-2-.9-2-2 0-.9.5-1.8 1.3-2.3L64 65.7l35.7 22c.8.5 1.3 1.4 1.3 2.3 0 1.1-.9 2-2 2H29z"
                  fill="currentColor"
                />
              </svg>
            </span>
            <div>
              <h1 className="brand-title">HANGER</h1>
              <p className="brand-subtitle">Personal Wardrobe &amp; Closet Sync</p>
            </div>
          </div>
          <span className="step-tag">Step 0 接続設定</span>
        </div>
      </header>

      <main className="app-main">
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
                  setWebAppUrl(e.target.value);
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
                    setPasscode(e.target.value);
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
                disabled={pingState.kind === 'loading'}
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
                            : '未設定 (Step 3〜)'}
                        </span>
                      </li>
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
      </main>
    </div>
  );
}
