import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ItemFormModal } from '../components/ItemFormModal.tsx';
import { PhotoStudioControls } from '../components/PhotoStudioControls.tsx';
import { RegisterImportView } from '../components/RegisterImportView.tsx';
import {
  INITIAL_DEMO_ITEMS,
  INITIAL_DEMO_LOCATIONS,
  loadPendingDemoInboxFiles,
  resolveDemoAiSuggestion,
} from '../data/demoData.ts';
import {
  advanceInboxQueue,
  createLoadedInboxQueue,
  getInboxQueueProgress,
} from '../utils/inboxQueue.ts';
import { DEFAULT_CROP_PARAMS } from '../utils/imagePipeline.ts';
import {
  applyAiSuggestionToDraft,
  buildUpsertItemPayload,
  createItemFormDraft,
} from '../utils/modalGuard.ts';

describe('Step 2 Registration, Demo AI Auto-Tagging & Drive inbox Batch Import', () => {
  it('renders Single Registration sub-mode with camera/file inputs, Demo presets, and manual AI auto-tag button', () => {
    const html = renderToStaticMarkup(
      <RegisterImportView
        items={INITIAL_DEMO_ITEMS}
        locations={INITIAL_DEMO_LOCATIONS}
        demoMode={true}
        needsConnectionSetup={false}
        initialSubMode="single"
        onAnalyzeImage={vi.fn()}
        onUploadDualImages={vi.fn()}
        onSaveItem={vi.fn()}
        onListInbox={vi.fn()}
        onImportInboxAndCreateItem={vi.fn()}
        onEnableDemoMode={vi.fn()}
        onOpenSettingsTab={vi.fn()}
        onOpenClosetTab={vi.fn()}
      />
    );

    expect(html).toContain('単体登録（カメラ／写真）');
    expect(html).toContain('Drive inbox 一括取り込み');
    expect(html).toContain('id="single-photo-file-input"');
    expect(html).toContain('accept="image/*"');
    expect(html).toContain('カメラで撮影');
    expect(html).toContain('サックスBDシャツを読み込む');
    expect(html).toContain('id="single-ai-tag-btn"');
    expect(html).toContain('AIで自動タグ付け');
    expect(html).toContain('クローゼットに登録する');
  });

  it('renders PhotoStudioControls with 3:4 / 1:1 / original crop options and optional background removal button', () => {
    const html = renderToStaticMarkup(
      <PhotoStudioControls
        sourceDataUrl="data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E"
        croppedPreviewUrl=""
        bgRemovedPreviewUrl=""
        cropParams={DEFAULT_CROP_PARAMS}
        onChangeCropParams={vi.fn()}
        onRunBgRemoval={vi.fn()}
        onRevertBgRemoval={vi.fn()}
        isRemovingBg={false}
        bgNotice={{
          kind: 'warn',
          text: '背景透過がタイムアウトしました。トリミング済みの元画像をそのまま使用して登録を続けられます。',
        }}
        idPrefix="test-studio"
      />
    );

    expect(html).toContain('3:4（縦長・推奨）');
    expect(html).toContain('1:1（正方形）');
    expect(html).toContain('元の比率');
    expect(html).toContain('id="test-studio-bg-remove-btn"');
    expect(html).toContain('背景透過（任意）');
    expect(html).toContain('タイムアウト');
  });

  it('renders Drive inbox Batch Import sub-mode with 1 / 5 件 queue progress, AI auto-tagging, Skip, and Import & Next', () => {
    const demoInboxFiles = loadPendingDemoInboxFiles();
    expect(demoInboxFiles).toHaveLength(5);

    const html = renderToStaticMarkup(
      <RegisterImportView
        items={INITIAL_DEMO_ITEMS}
        locations={INITIAL_DEMO_LOCATIONS}
        demoMode={true}
        needsConnectionSetup={false}
        initialSubMode="inbox"
        initialInboxFiles={demoInboxFiles}
        onAnalyzeImage={vi.fn()}
        onUploadDualImages={vi.fn()}
        onSaveItem={vi.fn()}
        onListInbox={vi.fn()}
        onImportInboxAndCreateItem={vi.fn()}
        onEnableDemoMode={vi.fn()}
        onOpenSettingsTab={vi.fn()}
        onOpenClosetTab={vi.fn()}
      />
    );

    expect(html).toContain('1 / 5 件');
    expect(html).toContain('残り 5 件');
    expect(html).toContain('IMG_5105_chambray_work_shirt.jpg');
    expect(html).toContain('id="inbox-ai-tag-btn"');
    expect(html).toContain('AIで自動タグ付け');
    expect(html).toContain('id="inbox-skip-btn"');
    expect(html).toContain('スキップ');
    expect(html).toContain('id="inbox-import-next-btn"');
    expect(html).toContain('登録して次へ');
    // Storage fields available during batch import
    expect(html).toContain('メインクローゼット左');
  });

  it('tracks inbox queue progress across import and skip transitions and applies Demo AI suggestions cleanly', () => {
    const demoInboxFiles = loadPendingDemoInboxFiles();
    let q = createLoadedInboxQueue(demoInboxFiles);
    expect(getInboxQueueProgress(q)).toMatchObject({
      currentIndexOneBased: 1,
      totalCount: 5,
      remainingCount: 5,
      progressLabel: '1 / 5 件',
    });

    // Simulate AI auto-tagging for first Demo inbox item
    const aiSuggestion = resolveDemoAiSuggestion({
      fileId: q.pendingFiles[0].file_id,
    });
    expect(aiSuggestion.name).toContain('シャンブレー');
    expect(aiSuggestion.category).toBe('tops');
    expect(aiSuggestion.sub_category).toBe('shirt');

    const baseDraft = createItemFormDraft(null, {
      storage_type: 'hanger',
      storage_box: 'メインクローゼット左',
    });
    const taggedDraft = applyAiSuggestionToDraft(baseDraft, aiSuggestion);
    const upsertPayload = buildUpsertItemPayload(taggedDraft, null, {
      image_file_id: 'imported-photo-1',
      thumb_file_id: 'imported-thumb-1',
      ai_tags_json: JSON.stringify(aiSuggestion),
    });

    expect(upsertPayload).toMatchObject({
      name: 'インディゴ シャンブレーワークシャツ',
      category: 'tops',
      sub_category: 'shirt',
      colors: 'blue,sax',
      seasons: 'spring,autumn',
      storage_type: 'hanger',
      storage_box: 'メインクローゼット左',
      image_file_id: 'imported-photo-1',
      thumb_file_id: 'imported-thumb-1',
    });

    // Import 1st item -> advances to 2 / 5 件
    q = advanceInboxQueue(q, 'imported');
    expect(getInboxQueueProgress(q)).toMatchObject({
      currentIndexOneBased: 2,
      totalCount: 5,
      remainingCount: 4,
      progressLabel: '2 / 5 件',
    });
    expect(q.importedCount).toBe(1);

    // Skip 2nd item -> advances to 3 / 5 件
    q = advanceInboxQueue(q, 'skipped');
    expect(getInboxQueueProgress(q)).toMatchObject({
      currentIndexOneBased: 3,
      totalCount: 5,
      remainingCount: 3,
      progressLabel: '3 / 5 件',
    });
    expect(q.skippedCount).toBe(1);
  });

  it('renders photo addition/replacement and AI tag controls inside ItemFormModal', () => {
    const itemWithPhoto = {
      ...INITIAL_DEMO_ITEMS[0],
      image_file_id: 'drivePhotoId100',
      thumb_file_id: 'driveThumbId100',
    };

    const html = renderToStaticMarkup(
      <ItemFormModal
        mode="edit"
        item={itemWithPhoto}
        locations={INITIAL_DEMO_LOCATIONS}
        allItems={INITIAL_DEMO_ITEMS}
        onSave={vi.fn()}
        onArchive={vi.fn()}
        onUploadDualImages={vi.fn()}
        onAnalyzeImage={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect(html).toContain('id="modal-select-photo-btn"');
    expect(html).toContain('写真を変更');
    expect(html).toContain('id="modal-ai-tag-btn"');
    expect(html).toContain('AIで自動タグ付け');
  });
});
