import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { BatchMoveItemsData, Item } from '../types/models.ts';

interface GasModuleExports {
  SCHEMAS: {
    items: string[];
    outfits: string[];
    locations: string[];
  };
  validatePasscode: (input: unknown, configured: unknown) => boolean;
  parseRequestBody: (raw: string) => {
    action: string;
    passcode: string;
    payload: Record<string, unknown>;
  };
  buildDriveImageUrl: (fileId: string, width?: number) => string;
  rowToObject: (
    schemaHeaders: string[],
    row: unknown[],
    actualHeaders?: string[]
  ) => Record<string, string>;
  objectToRow: (schemaHeaders: string[], obj: Record<string, unknown>) => string[];
  sheetValuesToObjects: (
    schemaHeaders: string[],
    sheetValues: unknown[][]
  ) => Array<Record<string, string>>;
  filterBySince: <T extends { updated_at?: string }>(
    records: T[],
    sinceIso?: string | null
  ) => T[];
  prepareUpsertItem: (
    payload: Record<string, unknown>,
    existingItem: Item | null,
    nowIso: string,
    uuidFn: () => string
  ) => Item;
  applySoftDeleteItem: (existingItem: Item, nowIso: string) => Item;
  applyBatchMoveItems: (
    items: Item[],
    payload: Record<string, unknown>,
    nowIso: string
  ) => { nextItems: Item[]; result: BatchMoveItemsData };
  prepareUpsertLocation: (
    payload: Record<string, unknown>,
    existing: Record<string, string> | null,
    nowIso: string,
    uuidFn: () => string
  ) => Record<string, string>;
  prepareUpsertOutfit: (
    payload: Record<string, unknown>,
    existing: Record<string, string> | null,
    nowIso: string,
    uuidFn: () => string
  ) => Record<string, string>;
  parseUploadImagePayload: (payload: Record<string, unknown>) => {
    target: 'photo' | 'thumb';
    filename: string;
    mime_type: string;
    clean_base64: string;
  };
  DEFAULT_GEMINI_TAG_MODEL: string;
  resolveGeminiTagModel: (configuredModel: unknown) => string;
  parseAnalyzeImagePayload: (payload: unknown) => {
    source: 'base64' | 'file_id';
    mime_type: string;
    clean_base64: string;
    file_id: string;
  };
  extractGeminiResponseText: (apiResponse: unknown) => string;
  sanitizeAiClothingAnalysis: (rawInput: unknown) => {
    name: string;
    category: string;
    sub_category: string;
    colors: string[];
    seasons: string[];
    material_memo: string;
    confidence_note: string;
  };
  formatInboxFiles: (rawFiles: unknown) => Array<{
    file_id: string;
    name: string;
    mime_type: string;
    size_bytes: number;
    updated_at: string;
    thumb_url: string;
  }>;
  parseImportInboxPayload: (payload: unknown) => {
    file_id: string;
    thumb: null | {
      filename: string;
      mime_type: string;
      clean_base64: string;
    };
  };
  validateInboxFileMembership: (
    parentFolderIds: string[],
    inboxFolderId: string,
    photoFolderId: string
  ) => boolean;
  DEFAULT_GEMINI_STYLIST_MODEL: string;
  resolveGeminiStylistModel: (configuredModel: unknown) => string;
  parseSuggestOutfitsPayload: (payload: unknown) => {
    items_summary: Array<Record<string, string>>;
    weather: Record<string, unknown> | null;
    tpo: string;
    anchor_item_id: string;
    note: string;
  };
  buildGeminiOutfitPrompt: (parsedPayload: Record<string, unknown>) => string;
  sanitizeOutfitSuggestions: (
    rawInput: unknown,
    itemsSummary: Array<{ id: string }>,
    anchorItemId?: string
  ) => {
    suggestions: Array<{
      title: string;
      item_ids: string[];
      tpo_tags: string[];
      temp_range: string;
      reason: string;
      styling_tip: string;
    }>;
  };
  parseDiagnosePurchasePayload: (payload: unknown) => {
    mime_type: string;
    clean_base64: string;
    items_summary: Array<Record<string, string>>;
    note: string;
  };
  buildGeminiPurchasePrompt: (parsedPayload: Record<string, unknown>) => string;
  sanitizePurchaseDiagnosis: (
    rawInput: unknown,
    itemsSummary: Array<{ id: string }>
  ) => {
    verdict: 'buy' | 'consider' | 'hold';
    compatibility_score: number;
    duplicate_warnings: Array<{ item_id: string; reason: string }>;
    suggested_outfits: Array<{ title: string; item_ids: string[]; reason: string }>;
    summary_comment: string;
  };
}

function loadGasHelpers(): GasModuleExports {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const codeGsPath = path.resolve(currentDir, '../../../gas/Code.gs');
  const source = fs.readFileSync(codeGsPath, 'utf8');

  const moduleContainer = { exports: {} as GasModuleExports };
  const evaluateModule = new Function('module', 'exports', source) as (
    mod: typeof moduleContainer,
    exp: GasModuleExports
  ) => void;
  evaluateModule(moduleContainer, moduleContainer.exports);
  return moduleContainer.exports;
}

function expectGasErrorCode(fn: () => unknown, expectedCode: string): void {
  let caught: unknown;
  try {
    fn();
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeInstanceOf(Error);
  expect((caught as { code?: string }).code).toBe(expectedCode);
}

const gas = loadGasHelpers();

describe('gas/Code.gs pure helpers', () => {
  it('defines exact Google Sheets schemas matching SPEC.md', () => {
    expect(gas.SCHEMAS.items).toEqual([
      'id',
      'name',
      'category',
      'sub_category',
      'colors',
      'seasons',
      'storage_type',
      'storage_box',
      'brand',
      'size_label',
      'measurements_memo',
      'material_memo',
      'image_file_id',
      'thumb_file_id',
      'ai_tags_json',
      'status',
      'created_at',
      'updated_at',
    ]);
    expect(gas.SCHEMAS.outfits).toEqual([
      'id',
      'title',
      'item_ids_json',
      'tpo_tags',
      'temp_range',
      'ai_comment',
      'created_at',
      'updated_at',
    ]);
    expect(gas.SCHEMAS.locations).toEqual([
      'id',
      'storage_type',
      'box_name',
      'memo',
      'updated_at',
    ]);
  });

  describe('validatePasscode', () => {
    it('accepts matching passcode', () => {
      expect(gas.validatePasscode('secret-pass-123', 'secret-pass-123')).toBe(true);
    });

    it('throws UNAUTHORIZED on mismatched or empty input passcode', () => {
      expectGasErrorCode(
        () => gas.validatePasscode('wrong', 'secret-pass-123'),
        'UNAUTHORIZED'
      );
      expectGasErrorCode(
        () => gas.validatePasscode('', 'secret-pass-123'),
        'UNAUTHORIZED'
      );
    });

    it('throws CONFIG_ERROR if Script Property API_PASSCODE is unconfigured', () => {
      expectGasErrorCode(() => gas.validatePasscode('', ''), 'CONFIG_ERROR');
      expectGasErrorCode(() => gas.validatePasscode('anything', '   '), 'CONFIG_ERROR');
    });
  });

  describe('serialization (rowToObject / objectToRow / sheetValuesToObjects)', () => {
    it('converts Date cells to ISO-8601 strings and skips blank rows', () => {
      const createdDate = new Date('2026-12-01T08:00:00.000Z');
      const updatedDate = new Date('2026-12-05T10:30:00.000Z');

      const sheetValues: unknown[][] = [
        gas.SCHEMAS.items,
        [
          'uuid-1',
          'オックスフォードシャツ',
          'tops',
          'shirt',
          'white,blue',
          'spring,autumn',
          'hanger',
          'メインラック',
          'MUJI',
          'M',
          '着丈72',
          '綿100%',
          'file-photo-1',
          'file-thumb-1',
          '',
          'active',
          createdDate,
          updatedDate,
        ],
        new Array(18).fill(''),
      ];

      const objects = gas.sheetValuesToObjects(gas.SCHEMAS.items, sheetValues);
      expect(objects).toHaveLength(1);
      expect(objects[0]).toMatchObject({
        id: 'uuid-1',
        name: 'オックスフォードシャツ',
        storage_type: 'hanger',
        ai_tags_json: '{}',
        created_at: '2026-12-01T08:00:00.000Z',
        updated_at: '2026-12-05T10:30:00.000Z',
      });

      const roundTripRow = gas.objectToRow(gas.SCHEMAS.items, objects[0]);
      expect(roundTripRow).toHaveLength(18);
      expect(roundTripRow[0]).toBe('uuid-1');
      expect(roundTripRow[14]).toBe('{}');
      expect(roundTripRow[17]).toBe('2026-12-05T10:30:00.000Z');
    });
  });

  describe('prepareUpsertItem & applySoftDeleteItem', () => {
    it('assigns UUID and timestamps on create, and preserves created_at on update', () => {
      const created = gas.prepareUpsertItem(
        {
          name: 'ウールコート',
          category: 'outerwear',
          colors: ['navy', 'black'],
          storage_type: 'hanger',
        },
        null,
        '2026-12-05T12:00:00.000Z',
        () => 'generated-uuid-001'
      );

      expect(created.id).toBe('generated-uuid-001');
      expect(created.colors).toBe('navy,black');
      expect(created.status).toBe('active');
      expect(created.ai_tags_json).toBe('{}');
      expect(created.created_at).toBe('2026-12-05T12:00:00.000Z');
      expect(created.updated_at).toBe('2026-12-05T12:00:00.000Z');

      const updated = gas.prepareUpsertItem(
        {
          id: created.id,
          storage_type: 'seasonal_box',
          storage_box: '冬物ボックスA',
        },
        created,
        '2026-12-06T09:00:00.000Z',
        () => 'unused-uuid'
      );

      expect(updated.id).toBe('generated-uuid-001');
      expect(updated.name).toBe('ウールコート');
      expect(updated.storage_type).toBe('seasonal_box');
      expect(updated.storage_box).toBe('冬物ボックスA');
      expect(updated.created_at).toBe('2026-12-05T12:00:00.000Z');
      expect(updated.updated_at).toBe('2026-12-06T09:00:00.000Z');

      const archived = gas.applySoftDeleteItem(updated, '2026-12-07T00:00:00.000Z');
      expect(archived.status).toBe('archived');
      expect(archived.updated_at).toBe('2026-12-07T00:00:00.000Z');
    });

    it('rejects invalid storage_type', () => {
      expectGasErrorCode(
        () =>
          gas.prepareUpsertItem(
            { name: 'テストTシャツ', storage_type: 'floor' },
            null,
            '2026-12-05T12:00:00.000Z',
            () => 'uuid-x'
          ),
        'BAD_REQUEST'
      );
    });
  });

  describe('applyBatchMoveItems & filterBySince', () => {
    it('moves target item_ids atomically and reports missing_ids', () => {
      const baseItems: Item[] = [
        gas.prepareUpsertItem(
          { id: 'item-1', name: 'リネンシャツ', storage_type: 'hanger', storage_box: 'ラック1' },
          null,
          '2026-12-01T00:00:00.000Z',
          () => 'item-1'
        ),
        gas.prepareUpsertItem(
          { id: 'item-2', name: 'ショートパンツ', storage_type: 'case', storage_box: '引き出し1' },
          null,
          '2026-12-01T00:00:00.000Z',
          () => 'item-2'
        ),
        gas.prepareUpsertItem(
          { id: 'item-3', name: 'デニム', storage_type: 'hanger', storage_box: 'ラック1' },
          null,
          '2026-12-01T00:00:00.000Z',
          () => 'item-3'
        ),
      ];

      const moveTime = '2026-12-05T15:00:00.000Z';
      const { nextItems, result } = gas.applyBatchMoveItems(
        baseItems,
        {
          item_ids: ['item-1', 'item-2', 'item-1', 'missing-99'],
          storage_type: 'seasonal_box',
          storage_box: '夏物衣装ケース',
        },
        moveTime
      );

      expect(result).toEqual({
        updated_count: 2,
        updated_ids: ['item-1', 'item-2'],
        missing_ids: ['missing-99'],
        storage_type: 'seasonal_box',
        storage_box: '夏物衣装ケース',
        updated_at: moveTime,
      });

      expect(nextItems[0].storage_type).toBe('seasonal_box');
      expect(nextItems[0].storage_box).toBe('夏物衣装ケース');
      expect(nextItems[0].updated_at).toBe(moveTime);
      expect(nextItems[2].storage_type).toBe('hanger');
      expect(nextItems[2].updated_at).toBe('2026-12-01T00:00:00.000Z');

      const synced = gas.filterBySince(nextItems, '2026-12-05T00:00:00.000Z');
      expect(synced.map((i) => i.id)).toEqual(['item-1', 'item-2']);
    });
  });

  describe('parseUploadImagePayload & buildDriveImageUrl', () => {
    it('strips data URI prefix and builds lh3 thumbnail URL', () => {
      const parsed = gas.parseUploadImagePayload({
        target: 'thumb',
        filename: 'shirt.webp',
        mime_type: 'image/webp',
        base64_data: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4WA==',
      });
      expect(parsed).toEqual({
        target: 'thumb',
        filename: 'shirt.webp',
        mime_type: 'image/webp',
        clean_base64: 'UklGRh4AAABXRUJQVlA4WA==',
      });
      expect(gas.buildDriveImageUrl('driveFile123')).toBe(
        'https://lh3.googleusercontent.com/d/driveFile123=w600'
      );
    });
  });

  describe('Step 2: analyze_image pure helpers (Gemini model, payload & AI JSON sanitization)', () => {
    it('resolves GEMINI_TAG_MODEL defaulting to gemini-2.5-flash and allowing overrides', () => {
      expect(gas.DEFAULT_GEMINI_TAG_MODEL).toBe('gemini-2.5-flash');
      expect(gas.resolveGeminiTagModel(undefined)).toBe('gemini-2.5-flash');
      expect(gas.resolveGeminiTagModel('   ')).toBe('gemini-2.5-flash');
      expect(gas.resolveGeminiTagModel('gemini-2.5-pro')).toBe('gemini-2.5-pro');
      expect(gas.resolveGeminiTagModel('models/gemini-2.5-flash-lite')).toBe(
        'gemini-2.5-flash-lite'
      );
      expectGasErrorCode(
        () => gas.resolveGeminiTagModel('bad/model/with/slashes'),
        'CONFIG_ERROR'
      );
    });

    it('validates analyze_image payload for both base64_data and file_id modes', () => {
      const fromBase64 = gas.parseAnalyzeImagePayload({
        base64_data: 'data:image/webp;base64,UklGRh4AAABXRUJQ',
      });
      expect(fromBase64).toEqual({
        source: 'base64',
        mime_type: 'image/webp',
        clean_base64: 'UklGRh4AAABXRUJQ',
        file_id: '',
      });

      const fromFileId = gas.parseAnalyzeImagePayload({
        file_id: '  drive-inbox-file-001  ',
      });
      expect(fromFileId).toEqual({
        source: 'file_id',
        mime_type: '',
        clean_base64: '',
        file_id: 'drive-inbox-file-001',
      });

      expectGasErrorCode(() => gas.parseAnalyzeImagePayload({}), 'BAD_REQUEST');
      expectGasErrorCode(
        () =>
          gas.parseAnalyzeImagePayload({
            base64_data: 'UklGRh4=',
            mime_type: 'application/pdf',
          }),
        'BAD_REQUEST'
      );
    });

    it('extracts Gemini text ignoring thought parts and sanitizes markdown code fences & aliases', () => {
      const apiResponse = {
        candidates: [
          {
            content: {
              parts: [
                { thought: true, text: 'internal reasoning...' },
                {
                  text: [
                    '解析結果は以下の通りです:',
                    '```json',
                    '{',
                    '  "name": "  ウールギャバジン ステンカラーコート\\n",',
                    '  "category": "アウター",',
                    '  "sub_category": "coat",',
                    '  "colors": ["ネイビー", "navy", "neon_rainbow", "白"],',
                    '  "seasons": ["winter", "spring", "秋", "invalid_season"],',
                    '  "material_memo": "ウール混紡（ドライ推奨）",',
                    '  "confidence_note": "比翼仕立ての襟元から判定"',
                    '}',
                    '```',
                  ].join('\n'),
                },
              ],
            },
          },
        ],
      };

      const extracted = gas.extractGeminiResponseText(apiResponse);
      const sanitized = gas.sanitizeAiClothingAnalysis(extracted);

      expect(sanitized).toEqual({
        name: 'ウールギャバジン ステンカラーコート',
        category: 'outerwear',
        sub_category: 'coat',
        colors: ['navy', 'white'],
        seasons: ['spring', 'autumn', 'winter'],
        material_memo: 'ウール混紡（ドライ推奨）',
        confidence_note: '比翼仕立ての襟元から判定',
      });
    });

    it('gracefully handles missing fields, mismatched sub_category, and broken JSON without crashing', () => {
      // Infers parent category from sub_category and synthesizes Japanese fallback name
      const inferred = gas.sanitizeAiClothingAnalysis(
        JSON.stringify({
          name: '',
          category: 'unknown_category',
          sub_category: 'denim',
          colors: 'インディゴ',
          seasons: 'オールシーズン',
        })
      );
      expect(inferred).toEqual({
        name: 'ネイビー デニム',
        category: 'bottoms',
        sub_category: 'denim',
        colors: ['navy'],
        seasons: ['spring', 'summer', 'autumn', 'winter'],
        material_memo: '',
        confidence_note: '',
      });

      // Clears sub_category if it contradicts category
      const mismatch = gas.sanitizeAiClothingAnalysis({
        name: '白Tシャツ',
        category: 'tops',
        sub_category: 'sneakers',
        colors: ['white'],
        seasons: ['summer'],
      });
      expect(mismatch.category).toBe('tops');
      expect(mismatch.sub_category).toBe('');

      // Completely broken non-JSON string never throws
      const broken = gas.sanitizeAiClothingAnalysis('<<< NOT VALID JSON AT ALL >>>');
      expect(broken.name).toBe('衣類アイテム');
      expect(broken.colors).toEqual([]);
      expect(broken.seasons).toEqual([]);
      expect(broken.confidence_note).toContain('手動');
    });
  });

  describe('Step 2: list_inbox & import_inbox_file pure helpers', () => {
    it('filters non-image/trashed files and sorts inbox files newest first', () => {
      const formatted = gas.formatInboxFiles([
        {
          file_id: 'older-img',
          name: 'IMG_001.jpg',
          mime_type: 'image/jpeg',
          size_bytes: 120000,
          updated_at: new Date('2026-12-04T10:00:00.000Z'),
          trashed: false,
        },
        {
          file_id: 'note-doc',
          name: 'memo.txt',
          mime_type: 'text/plain',
          size_bytes: 500,
          updated_at: new Date('2026-12-05T16:00:00.000Z'),
          trashed: false,
        },
        {
          file_id: 'trashed-img',
          name: 'IMG_002.png',
          mime_type: 'image/png',
          size_bytes: 99000,
          updated_at: new Date('2026-12-05T18:00:00.000Z'),
          trashed: true,
        },
        {
          file_id: 'newest-img',
          name: 'IMG_003.webp',
          mime_type: 'image/webp',
          size_bytes: 245000,
          updated_at: '2026-12-05T15:30:00.000Z',
          trashed: false,
        },
      ]);

      expect(formatted).toEqual([
        {
          file_id: 'newest-img',
          name: 'IMG_003.webp',
          mime_type: 'image/webp',
          size_bytes: 245000,
          updated_at: '2026-12-05T15:30:00.000Z',
          thumb_url: 'https://lh3.googleusercontent.com/d/newest-img=w600',
        },
        {
          file_id: 'older-img',
          name: 'IMG_001.jpg',
          mime_type: 'image/jpeg',
          size_bytes: 120000,
          updated_at: '2026-12-04T10:00:00.000Z',
          thumb_url: 'https://lh3.googleusercontent.com/d/older-img=w600',
        },
      ]);
    });

    it('validates import_inbox_file payload and prevents duplicate imports', () => {
      const withoutThumb = gas.parseImportInboxPayload({ file_id: 'inbox-file-1' });
      expect(withoutThumb).toEqual({
        file_id: 'inbox-file-1',
        thumb: null,
      });

      const withThumb = gas.parseImportInboxPayload({
        file_id: 'inbox-file-2',
        thumb_base64: 'data:image/webp;base64,UklGRh4AAABXRUJQ',
        thumb_mime_type: 'image/webp',
        thumb_filename: 'custom_thumb.webp',
      });
      expect(withThumb).toEqual({
        file_id: 'inbox-file-2',
        thumb: {
          filename: 'custom_thumb.webp',
          mime_type: 'image/webp',
          clean_base64: 'UklGRh4AAABXRUJQ',
        },
      });

      expectGasErrorCode(() => gas.parseImportInboxPayload({}), 'BAD_REQUEST');

      // Membership / duplicate guard
      expect(
        gas.validateInboxFileMembership(['folder-inbox'], 'folder-inbox', 'folder-photo')
      ).toBe(true);
      expectGasErrorCode(
        () =>
          gas.validateInboxFileMembership(
            ['folder-photo'],
            'folder-inbox',
            'folder-photo'
          ),
        'BAD_REQUEST'
      );
      expectGasErrorCode(
        () =>
          gas.validateInboxFileMembership(
            ['some-other-folder'],
            'folder-inbox',
            'folder-photo'
          ),
        'NOT_FOUND'
      );
    });
  });

  describe('Step 3: suggest_outfits & diagnose_purchase pure helpers', () => {
    const sampleSummary = [
      {
        id: 'item-shirt-1',
        name: 'オックスフォード白シャツ',
        category: 'tops',
        sub_category: 'shirt',
        colors: 'white',
        seasons: 'spring,autumn,winter',
        storage_type: 'hanger',
        material_memo: '綿100%',
      },
      {
        id: 'item-coat-1',
        name: '撥水ステンカラーコート',
        category: 'outerwear',
        sub_category: 'coat',
        colors: 'beige',
        seasons: 'spring,autumn',
        storage_type: 'hanger',
        material_memo: '綿100% 撥水',
      },
      {
        id: 'item-slacks-1',
        name: 'チャコールスラックス',
        category: 'bottoms',
        sub_category: 'slacks',
        colors: 'charcoal',
        seasons: 'spring,autumn,winter',
        storage_type: 'hanger',
        material_memo: 'ウール混',
      },
      {
        id: 'item-shoes-1',
        name: 'グレースニーカー',
        category: 'shoes',
        sub_category: 'sneakers',
        colors: 'gray',
        seasons: 'spring,summer,autumn,winter',
        storage_type: 'case',
        material_memo: 'スエード',
      },
    ];

    it('resolves GEMINI_STYLIST_MODEL defaulting to gemini-2.5-pro and validates custom overrides', () => {
      expect(gas.DEFAULT_GEMINI_STYLIST_MODEL).toBe('gemini-2.5-pro');
      expect(gas.resolveGeminiStylistModel(undefined)).toBe('gemini-2.5-pro');
      expect(gas.resolveGeminiStylistModel('')).toBe('gemini-2.5-pro');
      expect(gas.resolveGeminiStylistModel('gemini-2.5-flash')).toBe('gemini-2.5-flash');
      expect(gas.resolveGeminiStylistModel('models/gemini-2.5-pro')).toBe('gemini-2.5-pro');
      expectGasErrorCode(
        () => gas.resolveGeminiStylistModel('invalid/model/path'),
        'CONFIG_ERROR'
      );
    });

    it('validates suggest_outfits payload and rejects empty items_summary or unknown anchor_item_id', () => {
      const parsed = gas.parseSuggestOutfitsPayload({
        items_summary: sampleSummary,
        weather: {
          location_name: '北九州',
          temp_max_c: 16.4,
          temp_min_c: 8.2,
          precip_prob_max: 60,
          weather_label: '小雨',
        },
        tpo: ['雨の日', 'カフェ作業'],
        anchor_item_id: 'item-shirt-1',
        note: '歩きやすさ重視',
      });

      expect(parsed.items_summary).toHaveLength(4);
      expect(parsed.tpo).toBe('雨の日,カフェ作業');
      expect(parsed.anchor_item_id).toBe('item-shirt-1');
      expect(parsed.weather).toMatchObject({
        location_name: '北九州',
        temp_max_c: 16.4,
        temp_min_c: 8.2,
        precip_prob_max: 60,
        weather_label: '小雨',
      });

      const prompt = gas.buildGeminiOutfitPrompt(parsed);
      expect(prompt).toContain('item-shirt-1');
      expect(prompt).toContain('北九州');
      expect(prompt).toContain('雨の日,カフェ作業');

      expectGasErrorCode(
        () => gas.parseSuggestOutfitsPayload({ items_summary: [], tpo: 'カジュアル' }),
        'BAD_REQUEST'
      );
      expectGasErrorCode(
        () =>
          gas.parseSuggestOutfitsPayload({
            items_summary: sampleSummary,
            tpo: 'カジュアル',
            anchor_item_id: 'non-existent-anchor-999',
          }),
        'BAD_REQUEST'
      );
    });

    it('sanitizes suggest_outfits JSON: strips fences, removes hallucinated item_ids, enforces anchor_item_id, and caps to 3', () => {
      const rawGeminiText = [
        '以下がおすすめのコーディネート案です:',
        '```json',
        JSON.stringify({
          suggestions: [
            {
              title: '  雨の日の撥水コート×白シャツコーデ\n',
              // Missing anchor_item_id 'item-shirt-1' and contains hallucinated ID -> sanitizer must drop hallucinated & prepend anchor!
              item_ids: ['hallucinated-999', 'item-coat-1', 'item-slacks-1', 'item-coat-1'],
              tpo_tags: ['雨の日', 'カフェ作業', '雨の日'],
              temp_range: '9〜16℃',
              reason: '撥水コートで小雨に対応します。',
              styling_tip: '室内では袖をひと折りして軽快に。',
            },
            {
              title: '全て架空IDの壊れた提案',
              item_ids: ['fake-id-1', 'fake-id-2'],
              tpo_tags: ['カジュアル'],
              temp_range: '15℃',
              reason: '除外されるべき提案',
              styling_tip: '',
            },
            {
              title: '白シャツ×スニーカー軽快コーデ',
              item_ids: ['item-slacks-1', 'item-shirt-1', 'item-shoes-1'],
              tpo_tags: 'カジュアル, カフェ作業',
              temp_range: '10〜17℃',
              reason: 'スエードスニーカーで歩きやすさ抜群。',
              styling_tip: '裾はノークッションで。',
            },
            {
              title: '提案3',
              item_ids: ['item-shirt-1', 'item-slacks-1'],
              tpo_tags: ['きれいめ'],
              temp_range: '14〜19℃',
              reason: 'シンプル構成',
              styling_tip: 'タックイン推奨',
            },
            {
              title: '4件目（上限3件により切り捨て）',
              item_ids: ['item-shirt-1', 'item-shoes-1'],
              tpo_tags: [],
              temp_range: '',
              reason: '',
              styling_tip: '',
            },
          ],
        }),
        '```',
      ].join('\n');

      const sanitized = gas.sanitizeOutfitSuggestions(
        rawGeminiText,
        sampleSummary,
        'item-shirt-1'
      );

      expect(sanitized.suggestions).toHaveLength(3);
      // 1st suggestion: hallucinated-999 removed, duplicate item-coat-1 deduped, anchor item-shirt-1 prepended!
      expect(sanitized.suggestions[0]).toEqual({
        title: '雨の日の撥水コート×白シャツコーデ',
        item_ids: ['item-shirt-1', 'item-coat-1', 'item-slacks-1'],
        tpo_tags: ['雨の日', 'カフェ作業'],
        temp_range: '9〜16℃',
        reason: '撥水コートで小雨に対応します。',
        styling_tip: '室内では袖をひと折りして軽快に。',
      });
      // All-hallucinated 2nd suggestion was dropped; valid 3rd became suggestions[1] with anchor first
      expect(sanitized.suggestions[1].item_ids).toEqual([
        'item-shirt-1',
        'item-slacks-1',
        'item-shoes-1',
      ]);
      expect(sanitized.suggestions[1].tpo_tags).toEqual(['カジュアル', 'カフェ作業']);

      // Malformed non-JSON never throws
      expect(
        gas.sanitizeOutfitSuggestions('<<< broken output >>>', sampleSummary)
      ).toEqual({ suggestions: [] });
    });

    it('validates diagnose_purchase payload and sanitizes score clamping (0-100), hallucinated item_ids, and malformed output', () => {
      const parsedPurchase = gas.parseDiagnosePurchasePayload({
        base64_data: 'data:image/webp;base64,UklGRh4AAABXRUJQ',
        items_summary: sampleSummary,
        note: '店頭で試着中',
      });
      expect(parsedPurchase.mime_type).toBe('image/webp');
      expect(parsedPurchase.clean_base64).toBe('UklGRh4AAABXRUJQ');
      expect(parsedPurchase.items_summary).toHaveLength(4);
      expect(gas.buildGeminiPurchasePrompt(parsedPurchase)).toContain('店頭で試着中');

      expectGasErrorCode(() => gas.parseDiagnosePurchasePayload({}), 'BAD_REQUEST');
      expectGasErrorCode(
        () =>
          gas.parseDiagnosePurchasePayload({
            base64_data: 'AAAA',
            mime_type: 'text/plain',
          }),
        'BAD_REQUEST'
      );

      // Score > 100 clamped to 100, hallucinated duplicate_warnings & suggested_outfits filtered
      const overMax = gas.sanitizePurchaseDiagnosis(
        '```json\n' +
          JSON.stringify({
            verdict: 'おすすめ',
            compatibility_score: 142,
            duplicate_warnings: [
              { item_id: 'hallucinated-dup', reason: '架空アイテム' },
              { item_id: 'item-coat-1', reason: 'ベージュのステンカラーコートと用途が近い' },
              { item_id: 'item-coat-1', reason: '重複エントリ' },
            ],
            suggested_outfits: [
              {
                title: '架空のみの着回し',
                item_ids: ['ghost-1', 'ghost-2'],
                reason: '除外対象',
              },
              {
                title: 'チャコールスラックス合わせ',
                item_ids: ['item-slacks-1', 'ghost-99', 'item-shoes-1'],
                reason: 'ダークトーンで引き締まります。',
              },
            ],
            summary_comment: '高相性ですが既存コートとの使い分けを確認してください。',
          }) +
          '\n```',
        sampleSummary
      );

      expect(overMax).toEqual({
        verdict: 'buy',
        compatibility_score: 100,
        duplicate_warnings: [
          {
            item_id: 'item-coat-1',
            reason: 'ベージュのステンカラーコートと用途が近い',
          },
        ],
        suggested_outfits: [
          {
            title: 'チャコールスラックス合わせ',
            item_ids: ['item-slacks-1', 'item-shoes-1'],
            reason: 'ダークトーンで引き締まります。',
          },
        ],
        summary_comment: '高相性ですが既存コートとの使い分けを確認してください。',
      });

      // Negative score clamped to 0 and verdict inferred as 'hold'
      const negativeScore = gas.sanitizePurchaseDiagnosis(
        JSON.stringify({
          verdict: 'unknown_verdict',
          compatibility_score: -25,
          duplicate_warnings: [],
          suggested_outfits: [],
          summary_comment: '',
        }),
        sampleSummary
      );
      expect(negativeScore.compatibility_score).toBe(0);
      expect(negativeScore.verdict).toBe('hold');
      expect(negativeScore.summary_comment).toContain('慎重');

      // Completely broken JSON returns safe neutral structure without throwing
      const broken = gas.sanitizePurchaseDiagnosis('not-json-at-all', sampleSummary);
      expect(broken.compatibility_score).toBe(50);
      expect(broken.verdict).toBe('consider');
      expect(broken.duplicate_warnings).toEqual([]);
      expect(broken.suggested_outfits).toEqual([]);
      expect(broken.summary_comment).toContain('不完全');
    });
  });
});
