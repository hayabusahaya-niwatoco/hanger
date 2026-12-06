import { describe, expect, it, vi } from 'vitest';
import {
  createGasClient,
  GasClientError,
  getDriveImageUrl,
  resolveImagePreviewSrc,
  validateGasWebAppUrl,
} from '../gasClient.ts';

const SAMPLE_EXEC_URL = 'https://script.google.com/macros/s/AKfycbxSampleDeployId/exec';

describe('web/src/api/gasClient.ts', () => {
  it('sends POST with Content-Type text/plain;charset=utf-8 and parses ping success', async () => {
    const mockPayload = {
      ok: true,
      data: {
        status: 'ok',
        sheets: { items: true, outfits: true, locations: true },
        folders_configured: { photo: true, thumb: true, inbox: true },
        gemini_configured: false,
      },
      server_time: '2026-12-05T14:30:00.000Z',
    };

    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit): Promise<Response> =>
        new Response(JSON.stringify(mockPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        })
    );

    const client = createGasClient({
      webAppUrl: SAMPLE_EXEC_URL,
      passcode: 'my-passcode',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const res = await client.ping();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe(SAMPLE_EXEC_URL);
    expect(calledInit?.method).toBe('POST');
    expect(calledInit?.headers).toEqual({
      'Content-Type': 'text/plain;charset=utf-8',
    });
    expect(JSON.parse(String(calledInit?.body))).toEqual({
      action: 'ping',
      passcode: 'my-passcode',
      payload: {},
    });

    expect(res.ok).toBe(true);
    expect(res.data.sheets.items).toBe(true);
    expect(res.server_time).toBe('2026-12-05T14:30:00.000Z');
  });

  it('throws GasClientError with UNAUTHORIZED when GAS returns auth error JSON', async () => {
    const fetchMock = vi.fn(
      async (): Promise<Response> =>
        new Response(
          JSON.stringify({
            ok: false,
            error: {
              code: 'UNAUTHORIZED',
              message: 'パスコードが一致しません。',
            },
            server_time: '2026-12-05T14:30:00.000Z',
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }
        )
    );

    const client = createGasClient({
      webAppUrl: SAMPLE_EXEC_URL,
      passcode: 'wrong-passcode',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    let caught: unknown;
    try {
      await client.ping();
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(GasClientError);
    expect(caught).toMatchObject({
      name: 'GasClientError',
      code: 'UNAUTHORIZED',
      message: 'パスコードが一致しません。',
    });
  });

  it('detects HTML fallback responses (e.g. Google login page) and throws HTML_RESPONSE error', async () => {
    const htmlLoginPage =
      '<!DOCTYPE html><html lang="ja"><head><title>Google アカウント: ログイン</title></head><body>Sign in</body></html>';

    const fetchMock = vi.fn(
      async (): Promise<Response> =>
        new Response(htmlLoginPage, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        })
    );

    const client = createGasClient({
      webAppUrl: SAMPLE_EXEC_URL,
      passcode: 'my-passcode',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    let caught: unknown;
    try {
      await client.ping();
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(GasClientError);
    const gasErr = caught as GasClientError;
    expect(gasErr.code).toBe('HTML_RESPONSE');
    expect(gasErr.hint).toContain('全員');
  });

  it('validates GAS /exec URLs and builds Drive thumbnail URLs', () => {
    let caught: unknown;
    try {
      validateGasWebAppUrl('https://script.google.com/home/projects/123/edit');
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(GasClientError);
    expect((caught as GasClientError).code).toBe('INVALID_CONFIG');

    expect(getDriveImageUrl('abc_123')).toBe(
      'https://lh3.googleusercontent.com/d/abc_123=w600'
    );
    expect(resolveImagePreviewSrc('data:image/webp;base64,AAAA')).toBe(
      'data:image/webp;base64,AAAA'
    );
    expect(resolveImagePreviewSrc('driveFile777', 800)).toBe(
      'https://lh3.googleusercontent.com/d/driveFile777=w800'
    );
  });

  it('calls analyze_image, list_inbox, and import_inbox_file with typed payloads', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            data: {
              name: 'オックスフォード白シャツ',
              category: 'tops',
              sub_category: 'shirt',
              colors: ['white'],
              seasons: ['spring', 'autumn'],
              material_memo: '綿100%',
              confidence_note: '襟元から判定',
              model: 'gemini-2.5-flash',
            },
            server_time: '2026-12-05T15:00:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            data: {
              files: [
                {
                  file_id: 'inbox-001',
                  name: 'IMG_001.jpg',
                  mime_type: 'image/jpeg',
                  size_bytes: 512000,
                  updated_at: '2026-12-05T14:59:00.000Z',
                  thumb_url: 'https://lh3.googleusercontent.com/d/inbox-001=w600',
                },
              ],
            },
            server_time: '2026-12-05T15:01:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            data: {
              image_file_id: 'inbox-001',
              thumb_file_id: 'thumb-999',
              thumb_url: 'https://lh3.googleusercontent.com/d/thumb-999=w600',
            },
            server_time: '2026-12-05T15:02:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    const client = createGasClient({
      webAppUrl: SAMPLE_EXEC_URL,
      passcode: 'secret-pass',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const aiRes = await client.analyzeImage({ file_id: 'inbox-001' });
    expect(aiRes.data.category).toBe('tops');
    expect(aiRes.data.model).toBe('gemini-2.5-flash');
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      action: 'analyze_image',
      passcode: 'secret-pass',
      payload: { file_id: 'inbox-001' },
    });

    const inboxRes = await client.listInbox();
    expect(inboxRes.data.files).toHaveLength(1);
    expect(inboxRes.data.files[0].file_id).toBe('inbox-001');
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({
      action: 'list_inbox',
      passcode: 'secret-pass',
      payload: {},
    });

    const importRes = await client.importInboxFile({
      file_id: 'inbox-001',
      thumb_base64: 'UklGRh4=',
      thumb_mime_type: 'image/webp',
      thumb_filename: 'item_thumb.webp',
    });
    expect(importRes.data).toEqual({
      image_file_id: 'inbox-001',
      thumb_file_id: 'thumb-999',
      thumb_url: 'https://lh3.googleusercontent.com/d/thumb-999=w600',
    });
  });

  it('provides actionable hints for missing GEMINI_API_KEY, INBOX_FOLDER_ID, and AI_ERROR', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: false,
            error: {
              code: 'CONFIG_ERROR',
              message: 'スクリプトプロパティ GEMINI_API_KEY が設定されていません。',
            },
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: false,
            error: {
              code: 'CONFIG_ERROR',
              message: 'スクリプトプロパティ INBOX_FOLDER_ID が設定されていません。',
            },
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: false,
            error: {
              code: 'AI_ERROR',
              message: 'Gemini API 呼び出しに失敗しました (HTTP 429)',
            },
          }),
          { status: 200 }
        )
      );

    const client = createGasClient({
      webAppUrl: SAMPLE_EXEC_URL,
      passcode: 'secret-pass',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await expect(
      client.analyzeImage({ base64_data: 'AAAA', mime_type: 'image/webp' })
    ).rejects.toMatchObject({
      code: 'CONFIG_ERROR',
      hint: expect.stringContaining('GEMINI_API_KEY'),
    });

    await expect(client.listInbox()).rejects.toMatchObject({
      code: 'CONFIG_ERROR',
      hint: expect.stringContaining('INBOX_FOLDER_ID'),
    });

    await expect(
      client.analyzeImage({ file_id: 'inbox-001' })
    ).rejects.toMatchObject({
      code: 'AI_ERROR',
      hint: expect.stringContaining('Gemini API'),
    });
  });

  it('calls Step 3 suggest_outfits and diagnose_purchase actions and surfaces GEMINI_STYLIST_MODEL hints', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            data: {
              suggestions: [
                {
                  title: '撥水コート×白シャツの雨天カフェコーデ',
                  item_ids: ['demo-item-04', 'demo-item-01', 'demo-item-05'],
                  tpo_tags: ['雨の日', 'カフェ作業'],
                  temp_range: '10〜16℃',
                  reason: '撥水ギャバジン素材で小雨にも対応。',
                  styling_tip: '室内では袖口を軽くロールアップ。',
                },
              ],
              model: 'gemini-2.5-pro',
            },
            server_time: '2026-12-06T01:00:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            data: {
              verdict: 'consider',
              compatibility_score: 62,
              duplicate_warnings: [
                {
                  item_id: 'demo-item-02',
                  reason: '既存のネイビーブレザーと役割が重なります。',
                },
              ],
              suggested_outfits: [
                {
                  title: 'チャコールスラックス合わせ',
                  item_ids: ['demo-item-01', 'demo-item-05'],
                  reason: 'オンタイムにそのまま着回せます。',
                },
              ],
              summary_comment: '素材感で使い分けられるか確認してください。',
              model: 'gemini-2.5-pro',
            },
            server_time: '2026-12-06T01:01:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: false,
            error: {
              code: 'CONFIG_ERROR',
              message: 'スクリプトプロパティ GEMINI_API_KEY が設定されていません。',
            },
          }),
          { status: 200 }
        )
      );

    const client = createGasClient({
      webAppUrl: SAMPLE_EXEC_URL,
      passcode: 'secret-pass',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const summary = [
      {
        id: 'demo-item-01',
        name: '白BDシャツ',
        category: 'tops',
        sub_category: 'shirt',
        colors: 'white',
        seasons: 'spring,autumn',
        storage_type: 'hanger' as const,
        material_memo: '綿100%',
      },
    ];

    const suggestRes = await client.suggestOutfits({
      items_summary: summary,
      weather: {
        location_name: '北九州',
        temp_max_c: 16,
        temp_min_c: 9,
        precip_prob_max: 60,
        weather_label: '小雨',
      },
      tpo: '雨の日,カフェ作業',
      anchor_item_id: 'demo-item-01',
    });

    expect(suggestRes.data.model).toBe('gemini-2.5-pro');
    expect(suggestRes.data.suggestions).toHaveLength(1);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({
      action: 'suggest_outfits',
      passcode: 'secret-pass',
      payload: {
        tpo: '雨の日,カフェ作業',
        anchor_item_id: 'demo-item-01',
      },
    });

    const diagRes = await client.diagnosePurchase({
      base64_data: 'UklGRh4=',
      mime_type: 'image/webp',
      items_summary: summary,
      note: '店頭試着',
    });
    expect(diagRes.data.verdict).toBe('consider');
    expect(diagRes.data.compatibility_score).toBe(62);
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({
      action: 'diagnose_purchase',
      passcode: 'secret-pass',
      payload: {
        base64_data: 'UklGRh4=',
        mime_type: 'image/webp',
        items_summary: summary,
        note: '店頭試着',
      },
    });

    await expect(
      client.suggestOutfits({ items_summary: summary, tpo: 'きれいめ' })
    ).rejects.toMatchObject({
      code: 'CONFIG_ERROR',
      hint: expect.stringContaining('GEMINI_STYLIST_MODEL'),
    });
  });
});
