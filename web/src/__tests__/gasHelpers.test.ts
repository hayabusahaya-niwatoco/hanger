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
});
