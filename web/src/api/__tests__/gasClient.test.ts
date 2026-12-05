import { describe, expect, it, vi } from 'vitest';
import {
  createGasClient,
  GasClientError,
  getDriveImageUrl,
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
  });
});
