import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { OutfitFormModal } from '../components/OutfitFormModal.tsx';
import { StylistAdvisorView } from '../components/StylistAdvisorView.tsx';
import {
  DEMO_PURCHASE_CANDIDATE_PRESETS,
  INITIAL_DEMO_ITEMS,
  INITIAL_DEMO_OUTFITS,
  resolveDemoOutfitSuggestions,
  resolveDemoPurchaseDiagnosis,
} from '../data/demoData.ts';
import {
  buildCandidateItemsSummary,
  buildOutfitPayloadFromAiSuggestion,
  STYLIST_TPO_PRESETS,
} from '../utils/stylistHelper.ts';

describe('Step 3 AI Outfit Stylist, Lookbook CRUD & Purchase Compatibility Advisor', () => {
  it('filters candidate items to hanger+case by default, optionally includes seasonal_box, and generates Demo AI outfit suggestions respecting anchor_item_id', () => {
    const defaultCandidates = buildCandidateItemsSummary(INITIAL_DEMO_ITEMS, {
      includeSeasonalBox: false,
    });
    // Active hanger+case items only (excludes seasonal_box & archived)
    expect(
      defaultCandidates.every(
        (c) => c.storage_type === 'hanger' || c.storage_type === 'case'
      )
    ).toBe(true);
    expect(
      defaultCandidates.some((c) => c.id === 'demo-item-18-archived')
    ).toBe(false);

    const allActiveCandidates = buildCandidateItemsSummary(INITIAL_DEMO_ITEMS, {
      includeSeasonalBox: true,
    });
    expect(allActiveCandidates.length).toBeGreaterThan(defaultCandidates.length);
    expect(
      allActiveCandidates.some((c) => c.storage_type === 'seasonal_box')
    ).toBe(true);

    // Demo AI outfit suggestion with 1-item anchor ('demo-item-08' French Basque shirt)
    const anchoredRes = resolveDemoOutfitSuggestions({
      items_summary: defaultCandidates,
      weather: {
        location_name: '北九州',
        temp_max_c: 15,
        temp_min_c: 8,
        precip_prob_max: 60,
        weather_label: '小雨',
      },
      tpo: '雨の日,カフェ作業',
      anchor_item_id: 'demo-item-08',
      note: '歩きやすい靴希望',
    });

    expect(anchoredRes.suggestions).toHaveLength(3);
    for (const suggestion of anchoredRes.suggestions) {
      expect(suggestion.item_ids).toContain('demo-item-08');
      expect(
        suggestion.item_ids.every((id) =>
          defaultCandidates.some((c) => c.id === id)
        )
      ).toBe(true);
    }

    // Converts suggestion directly into an upsert_outfit Lookbook payload
    const savePayload = buildOutfitPayloadFromAiSuggestion(
      anchoredRes.suggestions[0]
    );
    expect(savePayload.title).toContain('コットンロード');
    expect(JSON.parse(String(savePayload.item_ids_json))).toContain(
      'demo-item-08'
    );
    expect(savePayload.tpo_tags).toBe('雨の日,カフェ作業');
    expect(savePayload.ai_comment).toContain('着こなしメモ:');
  });

  it('renders AIコーデ提案 sub-tab with Kitakyushu weather banner, TPO chips, 1-item anchor picker, seasonal_box toggle, manual button, and outfit cards', () => {
    const candidates = buildCandidateItemsSummary(INITIAL_DEMO_ITEMS, {
      includeSeasonalBox: false,
    });
    const demoSuggestions = resolveDemoOutfitSuggestions({
      items_summary: candidates,
      tpo: 'きれいめ',
      anchor_item_id: 'demo-item-01',
    });

    const html = renderToStaticMarkup(
      <StylistAdvisorView
        items={INITIAL_DEMO_ITEMS}
        outfits={INITIAL_DEMO_OUTFITS}
        demoMode={true}
        needsConnectionSetup={false}
        initialSubMode="suggest"
        initialSuggestions={demoSuggestions.suggestions}
        initialSuggestionModel={demoSuggestions.model}
        onSuggestOutfits={vi.fn()}
        onDiagnosePurchase={vi.fn()}
        onSaveOutfit={vi.fn()}
        onDeleteOutfit={vi.fn()}
        onOpenEditItem={vi.fn()}
        onEnableDemoMode={vi.fn()}
        onOpenSettingsTab={vi.fn()}
        onOpenRegisterTab={vi.fn()}
      />
    );

    // 3 segmented sub-tabs
    expect(html).toContain('AIコーデ提案');
    expect(html).toContain('ルックブック');
    expect(html).toContain('買い物相性診断');

    // Weather banner (Kitakyushu default + city presets + refresh + manual toggle)
    expect(html).toContain('北九州');
    expect(html).toContain('沖縄（那覇）');
    expect(html).toContain('岡山');
    expect(html).toContain('松江');
    expect(html).toContain('id="weather-refresh-btn"');
    expect(html).toContain('id="weather-manual-toggle"');

    // All 6 TPO preset chips
    for (const preset of STYLIST_TPO_PRESETS) {
      expect(html).toContain(preset);
    }

    // 1-item anchor picker & seasonal_box toggle & manual trigger button
    expect(html).toContain('id="anchor-item-select"');
    expect(html).toContain('id="include-seasonal-switch"');
    expect(html).toContain('id="run-suggest-outfits-btn"');
    expect(html).toContain('AIコーデを提案する');

    // Outfit cards with actual garment names, thumbnails, and one-tap Save to Lookbook button
    expect(html).toContain('提案 1');
    expect(html).toContain('オックスフォード ボタンダウン白シャツ');
    expect(html).toContain('id="save-suggestion-btn-0"');
    expect(html).toContain('ルックブックに保存');
  });

  it('renders Lookbook sub-tab with saved outfits and OutfitFormModal for manual creation, editing, and deletion', () => {
    const lookbookHtml = renderToStaticMarkup(
      <StylistAdvisorView
        items={INITIAL_DEMO_ITEMS}
        outfits={INITIAL_DEMO_OUTFITS}
        demoMode={true}
        needsConnectionSetup={false}
        initialSubMode="lookbook"
        onSuggestOutfits={vi.fn()}
        onDiagnosePurchase={vi.fn()}
        onSaveOutfit={vi.fn()}
        onDeleteOutfit={vi.fn()}
        onOpenEditItem={vi.fn()}
        onEnableDemoMode={vi.fn()}
        onOpenSettingsTab={vi.fn()}
        onOpenRegisterTab={vi.fn()}
      />
    );

    expect(lookbookHtml).toContain('お気に入りルックブック（3 件）');
    expect(lookbookHtml).toContain('id="open-create-outfit-btn"');
    expect(lookbookHtml).toContain('手動でコーデを作成');
    expect(lookbookHtml).toContain('秋のきれいめジャケパン通勤コーデ');
    expect(lookbookHtml).toContain('雨の日の撥水コート＆カフェ作業スタイル');
    expect(lookbookHtml).toContain('13〜19℃');

    // OutfitFormModal in edit mode renders item picker, TPO presets, save & delete controls
    const modalHtml = renderToStaticMarkup(
      <OutfitFormModal
        mode="edit"
        outfit={INITIAL_DEMO_OUTFITS[0]}
        items={INITIAL_DEMO_ITEMS}
        onSave={vi.fn()}
        onDelete={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(modalHtml).toContain('role="dialog"');
    expect(modalHtml).toContain('コーディネート詳細・編集');
    expect(modalHtml).toContain('id="outfit-title-input"');
    expect(modalHtml).toContain('ウールサージ シングルブレザー');
    expect(modalHtml).toContain('id="request-delete-outfit-btn"');
    expect(modalHtml).toContain('このコーデを削除');
  });

  it('renders Purchase Compatibility Diagnosis sub-tab with score badge, duplicate warning cards, and outfit simulation cards without saving to Drive', () => {
    const allSummaries = buildCandidateItemsSummary(INITIAL_DEMO_ITEMS, {
      includeSeasonalBox: true,
    });

    // 1. High compatibility buy-verdict preset
    const buyDiag = resolveDemoPurchaseDiagnosis({
      itemsSummary: allSummaries,
      presetId: 'purchase-preset-terracotta-knit',
    });
    expect(buyDiag.verdict).toBe('buy');
    expect(buyDiag.compatibility_score).toBeGreaterThanOrEqual(80);
    expect(buyDiag.duplicate_warnings).toHaveLength(0);
    expect(buyDiag.suggested_outfits.length).toBeGreaterThanOrEqual(2);

    // 2. Duplicate warning preset (Navy Blazer overlapping demo-item-02)
    const dupPreset = DEMO_PURCHASE_CANDIDATE_PRESETS.find(
      (p) => p.id === 'purchase-preset-navy-blazer'
    )!;
    const dupDiag = resolveDemoPurchaseDiagnosis({
      itemsSummary: allSummaries,
      presetId: dupPreset.id,
    });
    expect(dupDiag.verdict).toBe('hold');
    expect(dupDiag.duplicate_warnings).toHaveLength(1);
    expect(dupDiag.duplicate_warnings[0].item_id).toBe('demo-item-02');

    const purchaseHtml = renderToStaticMarkup(
      <StylistAdvisorView
        items={INITIAL_DEMO_ITEMS}
        outfits={INITIAL_DEMO_OUTFITS}
        demoMode={true}
        needsConnectionSetup={false}
        initialSubMode="purchase"
        initialPurchasePhotoUrl={dupPreset.dataUrl}
        initialDiagnosis={dupDiag}
        onSuggestOutfits={vi.fn()}
        onDiagnosePurchase={vi.fn()}
        onSaveOutfit={vi.fn()}
        onDeleteOutfit={vi.fn()}
        onOpenEditItem={vi.fn()}
        onEnableDemoMode={vi.fn()}
        onOpenSettingsTab={vi.fn()}
        onOpenRegisterTab={vi.fn()}
      />
    );

    expect(purchaseHtml).toContain('一時診断専用（Drive非保存）');
    expect(purchaseHtml).toContain('id="purchase-photo-file-input"');
    expect(purchaseHtml).toContain('id="run-purchase-diagnosis-btn"');
    expect(purchaseHtml).toContain('手持ちと相性診断する');
    // Score badge & Verdict
    expect(purchaseHtml).toContain('46');
    expect(purchaseHtml).toContain('/ 100');
    expect(purchaseHtml).toContain('見送り推奨');
    // Duplicate warning card referencing actual existing garment
    expect(purchaseHtml).toContain('重複注意アラート');
    expect(purchaseHtml).toContain('ウールサージ シングルブレザー');
    // Outfit simulation cards
    expect(purchaseHtml).toContain('着回しシミュレーション');
    expect(purchaseHtml).toContain('購入検討アイテム');
  });
});
