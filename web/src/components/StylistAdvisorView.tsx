import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { GasClientError } from '../api/gasClient.ts';
import {
  buildActiveWeatherPayload,
  createFallbackWeatherSnapshot,
  fetchTodayWeatherWithFallback,
  loadSavedManualWeather,
  loadSavedWeatherLocation,
  MANUAL_WEATHER_CONDITION_OPTIONS,
  requestBrowserGeolocation,
  saveManualWeather,
  saveWeatherLocation,
  WEATHER_CITY_PRESETS,
  type ManualWeatherOverride,
  type WeatherLocationPref,
  type WeatherSnapshot,
} from '../api/weatherClient.ts';
import {
  CATEGORY_OPTIONS,
  getCategoryLabel,
  getStorageTypeLabel,
} from '../constants/wardrobe.ts';
import { DEMO_PURCHASE_CANDIDATE_PRESETS } from '../data/demoData.ts';
import { useElapsedSeconds } from '../hooks/useElapsedSeconds.ts';
import type {
  AiOutfitSuggestion,
  DiagnosePurchaseData,
  Item,
  Outfit,
  SuggestOutfitsData,
  SuggestOutfitsPayload,
  UpsertOutfitPayload,
  WardrobeItemSummary,
} from '../types/models.ts';
import { parseCsvTokens } from '../utils/closetFilter.ts';
import {
  formatByteSize,
  generateDualCompressedImages,
  readFileAsDataUrl,
  stripDataUrlPrefix,
} from '../utils/imagePipeline.ts';
import { parseOutfitItemIds } from '../utils/modalGuard.ts';
import {
  buildCandidateItemsSummary,
  buildOutfitPayloadFromAiSuggestion,
  PURCHASE_VERDICT_META,
  STYLIST_TPO_PRESETS,
} from '../utils/stylistHelper.ts';
import { GarmentThumbnail } from './GarmentThumbnail.tsx';
import { OutfitFormModal } from './OutfitFormModal.tsx';

export type StylistSubMode = 'suggest' | 'lookbook' | 'purchase';

export interface StylistAdvisorViewProps {
  items: readonly Item[];
  outfits: readonly Outfit[];
  demoMode: boolean;
  needsConnectionSetup: boolean;
  isOfflineReadOnly?: boolean;
  initialSubMode?: StylistSubMode;
  initialSuggestions?: readonly AiOutfitSuggestion[];
  initialSuggestionModel?: string;
  initialDiagnosis?: DiagnosePurchaseData | null;
  initialPurchasePhotoUrl?: string;
  onSuggestOutfits: (payload: SuggestOutfitsPayload) => Promise<SuggestOutfitsData>;
  onDiagnosePurchase: (params: {
    base64Data: string;
    mimeType: string;
    itemsSummary: WardrobeItemSummary[];
    note?: string;
    filename?: string;
    presetId?: string;
  }) => Promise<DiagnosePurchaseData>;
  onSaveOutfit: (payload: UpsertOutfitPayload) => Promise<Outfit>;
  onDeleteOutfit: (outfitId: string) => Promise<void>;
  onOpenEditItem: (item: Item) => void;
  onEnableDemoMode: () => void;
  onOpenSettingsTab: () => void;
  onOpenRegisterTab: () => void;
}

type OutfitModalState =
  | { open: false }
  | { open: true; mode: 'create' }
  | { open: true; mode: 'edit'; outfit: Outfit };

function formatShortDate(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  return new Intl.DateTimeFormat('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ts));
}

export function StylistAdvisorView({
  items,
  outfits,
  demoMode,
  needsConnectionSetup,
  isOfflineReadOnly = false,
  initialSubMode = 'suggest',
  initialSuggestions,
  initialSuggestionModel = '',
  initialDiagnosis = null,
  initialPurchasePhotoUrl = '',
  onSuggestOutfits,
  onDiagnosePurchase,
  onSaveOutfit,
  onDeleteOutfit,
  onOpenEditItem,
  onEnableDemoMode,
  onOpenSettingsTab,
  onOpenRegisterTab,
}: StylistAdvisorViewProps) {
  const [subMode, setSubMode] = useState<StylistSubMode>(initialSubMode);

  const itemMap = useMemo(() => {
    const map = new Map<string, Item>();
    for (const item of items) {
      map.set(item.id, item);
    }
    return map;
  }, [items]);

  const activeItems = useMemo(
    () => items.filter((item) => item.status === 'active'),
    [items]
  );

  const outNowItemsCount = useMemo(
    () =>
      activeItems.filter(
        (i) => i.storage_type === 'hanger' || i.storage_type === 'case'
      ).length,
    [activeItems]
  );

  const seasonalBoxCount = useMemo(
    () => activeItems.filter((i) => i.storage_type === 'seasonal_box').length,
    [activeItems]
  );

  // =========================================================================
  // Weather State (Open-Meteo + localStorage + Geolocation + Manual Override)
  // =========================================================================
  const [weatherLocation, setWeatherLocation] = useState<WeatherLocationPref>(() =>
    loadSavedWeatherLocation()
  );
  const [weatherSnapshot, setWeatherSnapshot] = useState<WeatherSnapshot>(() =>
    createFallbackWeatherSnapshot(loadSavedWeatherLocation())
  );
  const [manualWeather, setManualWeather] = useState<ManualWeatherOverride>(() =>
    loadSavedManualWeather()
  );
  const [isFetchingWeather, setIsFetchingWeather] = useState<boolean>(false);
  const [isLocatingGeo, setIsLocatingGeo] = useState<boolean>(false);
  const [weatherNotice, setWeatherNotice] = useState<string>('');
  const weatherAbortRef = useRef<AbortController | null>(null);
  const weatherSnapshotRef = useRef<WeatherSnapshot>(weatherSnapshot);
  weatherSnapshotRef.current = weatherSnapshot;

  const refreshWeather = useCallback(
    async (targetLoc: WeatherLocationPref) => {
      weatherAbortRef.current?.abort();
      const controller = new AbortController();
      weatherAbortRef.current = controller;

      setIsFetchingWeather(true);
      setWeatherNotice('');
      try {
        const res = await fetchTodayWeatherWithFallback(targetLoc, {
          signal: controller.signal,
          previousSnapshot: weatherSnapshotRef.current,
        });
        if (controller.signal.aborted) return;
        setWeatherSnapshot(res.snapshot);
        if (res.isFallback && res.errorMessage) {
          setWeatherNotice(res.errorMessage);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsFetchingWeather(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    void refreshWeather(weatherLocation);
    return () => {
      weatherAbortRef.current?.abort();
    };
  }, [weatherLocation, refreshWeather]);

  const handleSelectCityPreset = (presetId: string) => {
    const found = WEATHER_CITY_PRESETS.find((c) => c.id === presetId);
    if (!found) return;
    setWeatherLocation(found);
    saveWeatherLocation(found);
  };

  const handleUseBrowserGeolocation = async () => {
    setIsLocatingGeo(true);
    setWeatherNotice('');
    try {
      const geoLoc = await requestBrowserGeolocation();
      setWeatherLocation(geoLoc);
      saveWeatherLocation(geoLoc);
    } catch (err) {
      setWeatherNotice(
        err instanceof Error
          ? err.message
          : '現在地の取得に失敗しました。都市プリセットまたは手動入力をご利用ください。'
      );
    } finally {
      setIsLocatingGeo(false);
    }
  };

  const updateManualWeather = (patch: Partial<ManualWeatherOverride>) => {
    setManualWeather((prev) => {
      const next = { ...prev, ...patch };
      saveManualWeather(next);
      return next;
    });
  };

  const activeWeatherPayload = useMemo(
    () => buildActiveWeatherPayload(weatherSnapshot, manualWeather),
    [weatherSnapshot, manualWeather]
  );

  // =========================================================================
  // Sub-Tab 1: AIコーデ提案 State
  // =========================================================================
  const [selectedTpoTags, setSelectedTpoTags] = useState<string[]>([]);
  const [anchorItemId, setAnchorItemId] = useState<string>('');
  const [showVisualAnchorPicker, setShowVisualAnchorPicker] = useState<boolean>(false);
  const [includeSeasonalBox, setIncludeSeasonalBox] = useState<boolean>(false);
  const [stylistNote, setStylistNote] = useState<string>('');

  const [suggestions, setSuggestions] = useState<AiOutfitSuggestion[]>(() =>
    initialSuggestions ? [...initialSuggestions] : []
  );
  const [suggestionModel, setSuggestionModel] = useState<string>(
    initialSuggestionModel
  );
  const [lastAnchorIdUsed, setLastAnchorIdUsed] = useState<string>('');
  const [isSuggesting, setIsSuggesting] = useState<boolean>(false);
  const [suggestError, setSuggestError] = useState<{
    message: string;
    hint?: string;
  } | null>(null);

  const [savingSuggestionIndex, setSavingSuggestionIndex] = useState<number | null>(
    null
  );
  const [savedSuggestionKeys, setSavedSuggestionKeys] = useState<Set<string>>(
    () => new Set()
  );

  const suggestElapsed = useElapsedSeconds(isSuggesting);

  const candidateSummaryList = useMemo(
    () =>
      buildCandidateItemsSummary(items, {
        includeSeasonalBox,
        anchorItemId,
      }),
    [items, includeSeasonalBox, anchorItemId]
  );

  const selectedAnchorItem = useMemo(
    () => (anchorItemId ? itemMap.get(anchorItemId) ?? null : null),
    [anchorItemId, itemMap]
  );

  const pickerPoolForAnchor = useMemo(
    () =>
      includeSeasonalBox
        ? activeItems
        : activeItems.filter(
            (i) =>
              i.storage_type === 'hanger' ||
              i.storage_type === 'case' ||
              i.id === anchorItemId
          ),
    [activeItems, includeSeasonalBox, anchorItemId]
  );

  const toggleStylistTpo = (tag: string) => {
    setSelectedTpoTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleRunSuggestOutfits = async () => {
    if (candidateSummaryList.length === 0) {
      setSuggestError({
        message:
          '提案対象となる衣類がありません。衣替えボックスを含めるか、先にアイテムを登録してください。',
      });
      return;
    }

    setIsSuggesting(true);
    setSuggestError(null);
    try {
      const payload: SuggestOutfitsPayload = {
        items_summary: candidateSummaryList,
        weather: activeWeatherPayload,
        tpo: selectedTpoTags.join(','),
        ...(anchorItemId ? { anchor_item_id: anchorItemId } : {}),
        ...(stylistNote.trim() ? { note: stylistNote.trim() } : {}),
      };

      const res = await onSuggestOutfits(payload);
      setSuggestions(res.suggestions);
      setSuggestionModel(res.model);
      setLastAnchorIdUsed(anchorItemId);
      setSavedSuggestionKeys(new Set());
    } catch (err) {
      if (err instanceof GasClientError) {
        setSuggestError({ message: err.message, hint: err.hint });
      } else {
        setSuggestError({
          message:
            err instanceof Error
              ? err.message
              : 'AIコーディネート提案の取得に失敗しました。',
        });
      }
    } finally {
      setIsSuggesting(false);
    }
  };

  const handleSaveSuggestedOutfit = async (
    suggestion: AiOutfitSuggestion,
    idx: number
  ) => {
    const key = `${idx}:${suggestion.title}:${suggestion.item_ids.join(',')}`;
    if (savedSuggestionKeys.has(key)) return;

    setSavingSuggestionIndex(idx);
    try {
      const payload = buildOutfitPayloadFromAiSuggestion(suggestion);
      await onSaveOutfit(payload);
      setSavedSuggestionKeys((prev) => {
        const next = new Set(prev);
        next.add(key);
        return next;
      });
    } catch (err) {
      setSuggestError({
        message:
          err instanceof Error
            ? err.message
            : 'ルックブックへの保存に失敗しました。',
      });
    } finally {
      setSavingSuggestionIndex(null);
    }
  };

  // =========================================================================
  // Sub-Tab 2: ルックブック (`outfits` CRUD) State
  // =========================================================================
  const [outfitModal, setOutfitModal] = useState<OutfitModalState>({ open: false });
  const [lookbookTpoFilter, setLookbookTpoFilter] = useState<string>('all');
  const [inlineDeleteOutfitId, setInlineDeleteOutfitId] = useState<string>('');
  const [isDeletingInline, setIsDeletingInline] = useState<boolean>(false);

  const sortedOutfits = useMemo(() => {
    return [...outfits].sort((a, b) => {
      const msA = Date.parse(a.updated_at || '');
      const msB = Date.parse(b.updated_at || '');
      if (!Number.isNaN(msA) && !Number.isNaN(msB) && msA !== msB) {
        return msB - msA;
      }
      return a.title.localeCompare(b.title);
    });
  }, [outfits]);

  const availableLookbookTags = useMemo(() => {
    const tags = new Set<string>();
    for (const o of sortedOutfits) {
      for (const token of parseCsvTokens(o.tpo_tags)) {
        tags.add(token);
      }
    }
    return [...tags];
  }, [sortedOutfits]);

  const filteredOutfits = useMemo(() => {
    if (lookbookTpoFilter === 'all') return sortedOutfits;
    return sortedOutfits.filter((o) =>
      parseCsvTokens(o.tpo_tags).includes(lookbookTpoFilter)
    );
  }, [sortedOutfits, lookbookTpoFilter]);

  const handleConfirmInlineDeleteOutfit = async (outfitId: string) => {
    setIsDeletingInline(true);
    try {
      await onDeleteOutfit(outfitId);
      setInlineDeleteOutfitId('');
    } finally {
      setIsDeletingInline(false);
    }
  };

  // =========================================================================
  // Sub-Tab 3: 買い物相性診断 (Temporary Photo Check - Never Saved to Drive)
  // =========================================================================
  const purchaseFileInputRef = useRef<HTMLInputElement | null>(null);
  const purchaseCameraInputRef = useRef<HTMLInputElement | null>(null);

  const [purchasePreviewUrl, setPurchasePreviewUrl] = useState<string>(
    initialPurchasePhotoUrl
  );
  const [purchaseBase64, setPurchaseBase64] = useState<string>('');
  const [purchaseMimeType, setPurchaseMimeType] = useState<string>('image/webp');
  const [purchaseByteSize, setPurchaseByteSize] = useState<number>(0);
  const [purchaseFilename, setPurchaseFilename] = useState<string>('');
  const [purchasePresetId, setPurchasePresetId] = useState<string>('');
  const [purchaseNote, setPurchaseNote] = useState<string>('');
  const [isPurchaseDragOver, setIsPurchaseDragOver] = useState<boolean>(false);

  const [diagnosisResult, setDiagnosisResult] =
    useState<DiagnosePurchaseData | null>(initialDiagnosis);
  const [isDiagnosing, setIsDiagnosing] = useState<boolean>(false);
  const [diagnosisError, setDiagnosisError] = useState<{
    message: string;
    hint?: string;
  } | null>(null);

  const diagnoseElapsed = useElapsedSeconds(isDiagnosing);

  // 買い物重複チェックではオフシーズン服との丸被りも防ぐため全アクティブ服を比較対象とする
  const allActiveSummaryList = useMemo(
    () => buildCandidateItemsSummary(items, { includeSeasonalBox: true }),
    [items]
  );

  const preparePurchaseImageFromDataUrl = async (
    rawDataUrl: string,
    filename: string,
    options?: { presetId?: string; defaultNote?: string }
  ) => {
    setPurchaseFilename(filename);
    setPurchasePresetId(options?.presetId ?? '');
    if (options?.defaultNote !== undefined) {
      setPurchaseNote(options.defaultNote);
    }
    setDiagnosisResult(null);
    setDiagnosisError(null);

    try {
      // imagePipeline でクライアント側 WebP 軽量圧縮（Drive へは一切送信・保存しない）
      const dual = await generateDualCompressedImages(rawDataUrl, {
        cropParams: { aspect: 'original', zoom: 1, centerX: 0.5, centerY: 0.5 },
        filenameStem: filename || 'purchase_candidate',
      });
      setPurchasePreviewUrl(dual.thumb.dataUrl);
      setPurchaseBase64(dual.thumb.base64Data);
      setPurchaseMimeType(dual.thumb.mimeType);
      setPurchaseByteSize(dual.thumb.byteSize);
    } catch {
      const stripped = stripDataUrlPrefix(rawDataUrl);
      setPurchasePreviewUrl(rawDataUrl);
      setPurchaseBase64(stripped.base64Data || rawDataUrl);
      setPurchaseMimeType(stripped.mimeType || 'image/jpeg');
      setPurchaseByteSize(Math.floor(((stripped.base64Data || '').length * 3) / 4));
    }
  };

  const handleSelectPurchaseFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setDiagnosisError({
        message: '画像ファイル（JPEG / PNG / WebP 等）を選択してください。',
      });
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      await preparePurchaseImageFromDataUrl(dataUrl, file.name);
    } catch (err) {
      setDiagnosisError({
        message:
          err instanceof Error ? err.message : '画像の読み込みに失敗しました。',
      });
    }
  };

  const handlePurchaseFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    void handleSelectPurchaseFile(file);
    e.target.value = '';
  };

  const handlePurchaseDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsPurchaseDragOver(false);
    const file = e.dataTransfer.files?.[0];
    void handleSelectPurchaseFile(file);
  };

  const handleClearPurchasePhoto = () => {
    setPurchasePreviewUrl('');
    setPurchaseBase64('');
    setPurchaseByteSize(0);
    setPurchaseFilename('');
    setPurchasePresetId('');
    setDiagnosisResult(null);
    setDiagnosisError(null);
  };

  const handleRunPurchaseDiagnosis = async () => {
    if (!purchasePreviewUrl) {
      setDiagnosisError({
        message: '先に購入を検討しているアイテムの写真を選択（または撮影）してください。',
      });
      return;
    }

    setIsDiagnosing(true);
    setDiagnosisError(null);
    try {
      const effectiveBase64 =
        purchaseBase64 ||
        stripDataUrlPrefix(purchasePreviewUrl).base64Data ||
        purchasePreviewUrl;

      const res = await onDiagnosePurchase({
        base64Data: effectiveBase64,
        mimeType: purchaseMimeType || 'image/webp',
        itemsSummary: allActiveSummaryList,
        note: purchaseNote.trim() || undefined,
        filename: purchaseFilename,
        presetId: purchasePresetId || undefined,
      });
      setDiagnosisResult(res);
    } catch (err) {
      if (err instanceof GasClientError) {
        setDiagnosisError({ message: err.message, hint: err.hint });
      } else {
        setDiagnosisError({
          message:
            err instanceof Error
              ? err.message
              : '買い物相性診断の実行に失敗しました。',
        });
      }
    } finally {
      setIsDiagnosing(false);
    }
  };

  // =========================================================================
  // Onboarding Guard when GAS Live Mode is unconfigured
  // =========================================================================
  if (needsConnectionSetup) {
    return (
      <section className="onboarding-empty-card">
        <div className="onboarding-icon" aria-hidden="true">
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" />
          </svg>
        </div>
        <h2 className="onboarding-title">
          AIコーデ提案・ルックブック・買い物診断を始める
        </h2>
        <p className="onboarding-desc">
          GAS Web API（および Gemini API キー）を接続するか、デモデータモードを ON にすると今すぐ天気連動AIコーデ提案・ルックブック保存・買い物相性診断をお試しいただけます。
        </p>
        <div className="onboarding-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={onOpenSettingsTab}
          >
            設定画面で GAS を接続する
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onEnableDemoMode}
          >
            デモデータモードで試す
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="stylist-advisor-view">
      {/* 上部モード切替ヘッダー（3セグメントサブタブ） */}
      <section className="surface-card stylist-mode-header-card">
        <div className="stylist-header-top">
          <div>
            <h2 className="section-page-title">コーデ・買い物AIアドバイザー</h2>
            <p className="section-page-subtitle">
              天気＆TPOに合わせた着回し提案、お気に入りルックブック、店頭・ECでの重複＆相性チェック
            </p>
          </div>

          <div
            className="stylist-submode-tabs"
            role="tablist"
            aria-label="コーデ・診断サブメニュー"
          >
            <button
              id="stylist-subtab-suggest"
              type="button"
              role="tab"
              aria-selected={subMode === 'suggest'}
              className={`submode-tab-btn ${
                subMode === 'suggest' ? 'is-active' : ''
              }`}
              onClick={() => setSubMode('suggest')}
            >
              <span>AIコーデ提案</span>
            </button>
            <button
              id="stylist-subtab-lookbook"
              type="button"
              role="tab"
              aria-selected={subMode === 'lookbook'}
              className={`submode-tab-btn ${
                subMode === 'lookbook' ? 'is-active' : ''
              }`}
              onClick={() => setSubMode('lookbook')}
            >
              <span>ルックブック</span>
              <span className="submode-count-pill">{outfits.length}</span>
            </button>
            <button
              id="stylist-subtab-purchase"
              type="button"
              role="tab"
              aria-selected={subMode === 'purchase'}
              className={`submode-tab-btn ${
                subMode === 'purchase' ? 'is-active' : ''
              }`}
              onClick={() => setSubMode('purchase')}
            >
              <span>買い物相性診断</span>
            </button>
          </div>
        </div>
      </section>

      {/* =====================================================================
          Sub-Tab 1: AIコーデ提案
          ===================================================================== */}
      {subMode === 'suggest' && (
        <div className="stylist-subview-stack">
          {/* コンパクト天気バナー (Open-Meteo + 手動オーバーライド) */}
          <section
            className="surface-card weather-banner-card"
            aria-label="今日の天気と気温"
          >
            <div className="weather-banner-main">
              <div className="weather-metrics-group">
                <span
                  className={`weather-condition-pill is-${
                    manualWeather.enabled ? 'manual' : weatherSnapshot.category
                  }`}
                >
                  {activeWeatherPayload.weather_label}
                </span>
                <div className="weather-temp-pair">
                  <span className="weather-temp-max">
                    最高 <strong>{activeWeatherPayload.temp_max_c}℃</strong>
                  </span>
                  <span className="weather-temp-sep">/</span>
                  <span className="weather-temp-min">
                    最低 <strong>{activeWeatherPayload.temp_min_c}℃</strong>
                  </span>
                </div>
                <span className="weather-rain-pill">
                  降水確率 <strong>{activeWeatherPayload.precip_prob_max}%</strong>
                </span>
                <span className="weather-location-caption">
                  📍 {activeWeatherPayload.location_name}
                </span>
              </div>

              <div className="weather-controls-group">
                <select
                  id="weather-city-select"
                  className="select-input select-input-compact weather-city-select"
                  aria-label="天気を取得する地域を選択"
                  value={
                    WEATHER_CITY_PRESETS.some((c) => c.id === weatherLocation.id)
                      ? weatherLocation.id
                      : 'geolocation'
                  }
                  onChange={(e) => handleSelectCityPreset(e.target.value)}
                  disabled={manualWeather.enabled || isFetchingWeather}
                >
                  {WEATHER_CITY_PRESETS.map((city) => (
                    <option key={city.id} value={city.id}>
                      {city.name}
                    </option>
                  ))}
                  {!WEATHER_CITY_PRESETS.some(
                    (c) => c.id === weatherLocation.id
                  ) && (
                    <option value="geolocation">{weatherLocation.name}</option>
                  )}
                </select>

                <button
                  id="weather-geo-btn"
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={() => void handleUseBrowserGeolocation()}
                  disabled={manualWeather.enabled || isLocatingGeo}
                  title="ブラウザの位置情報から現在地の天気を取得"
                >
                  {isLocatingGeo ? '測位中...' : '現在地'}
                </button>

                <button
                  id="weather-refresh-btn"
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={() => void refreshWeather(weatherLocation)}
                  disabled={manualWeather.enabled || isFetchingWeather}
                  aria-label="天気情報を再取得"
                >
                  {isFetchingWeather ? '取得中...' : '更新'}
                </button>

                <button
                  id="weather-manual-toggle"
                  type="button"
                  className={`chip chip-sm ${
                    manualWeather.enabled ? 'is-selected' : ''
                  }`}
                  aria-pressed={manualWeather.enabled}
                  onClick={() =>
                    updateManualWeather({ enabled: !manualWeather.enabled })
                  }
                >
                  手動気温・雨設定
                </button>
              </div>
            </div>

            {weatherNotice && !manualWeather.enabled && (
              <div className="weather-inline-notice" role="status">
                <span>{weatherNotice}</span>
                <button
                  type="button"
                  className="btn-inline-link"
                  onClick={() => updateManualWeather({ enabled: true })}
                >
                  手動設定を開く
                </button>
              </div>
            )}

            {manualWeather.enabled && (
              <div className="weather-manual-panel">
                <div className="weather-manual-field">
                  <label htmlFor="manual-weather-condition" className="field-label">
                    天気
                  </label>
                  <select
                    id="manual-weather-condition"
                    className="select-input select-input-compact"
                    value={manualWeather.weatherLabel}
                    onChange={(e) =>
                      updateManualWeather({ weatherLabel: e.target.value })
                    }
                  >
                    {MANUAL_WEATHER_CONDITION_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="weather-manual-field">
                  <label htmlFor="manual-temp-max" className="field-label">
                    最高気温 (℃)
                  </label>
                  <input
                    id="manual-temp-max"
                    type="number"
                    min={-25}
                    max={45}
                    className="text-input text-input-compact"
                    value={manualWeather.tempMaxC}
                    onChange={(e) =>
                      updateManualWeather({
                        tempMaxC: Number(e.target.value) || 0,
                      })
                    }
                  />
                </div>

                <div className="weather-manual-field">
                  <label htmlFor="manual-temp-min" className="field-label">
                    最低気温 (℃)
                  </label>
                  <input
                    id="manual-temp-min"
                    type="number"
                    min={-30}
                    max={40}
                    className="text-input text-input-compact"
                    value={manualWeather.tempMinC}
                    onChange={(e) =>
                      updateManualWeather({
                        tempMinC: Number(e.target.value) || 0,
                      })
                    }
                  />
                </div>

                <div className="weather-manual-field">
                  <label htmlFor="manual-precip-prob" className="field-label">
                    降水確率 (%)
                  </label>
                  <input
                    id="manual-precip-prob"
                    type="number"
                    min={0}
                    max={100}
                    step={10}
                    className="text-input text-input-compact"
                    value={manualWeather.precipProbMax}
                    onChange={(e) =>
                      updateManualWeather({
                        precipProbMax: Math.min(
                          100,
                          Math.max(0, Number(e.target.value) || 0)
                        ),
                      })
                    }
                  />
                </div>
              </div>
            )}
          </section>

          {/* 条件指定パネル（TPO・1着起点ピッカー・収納対象切替・自由メモ） */}
          <section className="surface-card stylist-controls-card">
            <div className="form-stack">
              {/* TPO / 気分プリセットチップ */}
              <div className="field-group">
                <div className="field-label-row">
                  <span className="field-label">
                    TPO・今日の気分（複数選択可）
                  </span>
                  {selectedTpoTags.length > 0 && (
                    <button
                      type="button"
                      className="btn-inline-link"
                      onClick={() => setSelectedTpoTags([])}
                    >
                      選択クリア
                    </button>
                  )}
                </div>
                <div
                  className="chip-wrap-row"
                  role="group"
                  aria-label="TPO・気分プリセット"
                >
                  {STYLIST_TPO_PRESETS.map((preset) => {
                    const active = selectedTpoTags.includes(preset);
                    return (
                      <button
                        key={preset}
                        id={`tpo-preset-${preset}`}
                        type="button"
                        className={`chip ${active ? 'is-selected' : ''}`}
                        aria-pressed={active}
                        onClick={() => toggleStylistTpo(preset)}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 1着起点（着回し）ピッカー & 収納範囲トグル */}
              <div className="stylist-options-2col">
                <div className="field-group">
                  <div className="field-label-row">
                    <label htmlFor="anchor-item-select" className="field-label">
                      1着起点（この服を着回す・任意）
                    </label>
                    <button
                      id="toggle-visual-anchor-picker-btn"
                      type="button"
                      className="btn-inline-link"
                      onClick={() =>
                        setShowVisualAnchorPicker((prev) => !prev)
                      }
                    >
                      {showVisualAnchorPicker
                        ? 'サムネイル一覧を閉じる'
                        : 'サムネイルから選ぶ'}
                    </button>
                  </div>

                  <select
                    id="anchor-item-select"
                    className="select-input"
                    value={anchorItemId}
                    onChange={(e) => setAnchorItemId(e.target.value)}
                  >
                    <option value="">
                      指定なし（クローゼット全体から提案）
                    </option>
                    {CATEGORY_OPTIONS.map((cat) => {
                      const catItems = pickerPoolForAnchor.filter(
                        (i) => i.category === cat.value
                      );
                      if (catItems.length === 0) return null;
                      return (
                        <optgroup key={cat.value} label={cat.label}>
                          {catItems.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                              {item.storage_type === 'seasonal_box'
                                ? '（衣替えケース内）'
                                : ''}
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </select>

                  {selectedAnchorItem && (
                    <div className="anchor-selected-card">
                      <div className="anchor-selected-thumb">
                        <GarmentThumbnail
                          name={selectedAnchorItem.name}
                          category={selectedAnchorItem.category}
                          subCategory={selectedAnchorItem.sub_category}
                          colors={selectedAnchorItem.colors}
                          thumbFileId={selectedAnchorItem.thumb_file_id}
                          imageFileId={selectedAnchorItem.image_file_id}
                          size="mini"
                        />
                      </div>
                      <div className="anchor-selected-info">
                        <span className="anchor-selected-badge">起点アイテム固定中</span>
                        <strong className="anchor-selected-name">
                          {selectedAnchorItem.name}
                        </strong>
                        <span className="anchor-selected-sub">
                          {getCategoryLabel(selectedAnchorItem.category)} ·{' '}
                          {getStorageTypeLabel(selectedAnchorItem.storage_type)}
                          {selectedAnchorItem.storage_box
                            ? ` / ${selectedAnchorItem.storage_box}`
                            : ''}
                        </span>
                      </div>
                      <button
                        id="clear-anchor-item-btn"
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => setAnchorItemId('')}
                      >
                        解除
                      </button>
                    </div>
                  )}
                </div>

                <div className="field-group">
                  <span className="field-label">提案に使う収納範囲</span>
                  <div className="seasonal-scope-box">
                    <div className="seasonal-scope-text">
                      <strong>
                        {includeSeasonalBox
                          ? `全アクティブ衣類（${candidateSummaryList.length} 着）`
                          : `今すぐ着られる服のみ（${outNowItemsCount} 着）`}
                      </strong>
                      <p>
                        既定では「ハンガー＋衣装ケース」の服で提案します。衣替えクリアケース（{seasonalBoxCount} 着）も含める場合はONにしてください。
                      </p>
                    </div>
                    <button
                      id="include-seasonal-switch"
                      type="button"
                      role="switch"
                      aria-checked={includeSeasonalBox}
                      aria-label="衣替えクリアケースのアイテムを含める"
                      className={`switch-toggle ${
                        includeSeasonalBox ? 'is-on' : ''
                      }`}
                      onClick={() => setIncludeSeasonalBox((prev) => !prev)}
                    >
                      <span className="switch-thumb" />
                    </button>
                  </div>
                </div>
              </div>

              {showVisualAnchorPicker && (
                <div className="anchor-visual-drawer">
                  <div className="field-label-row">
                    <span className="field-label">
                      タップして起点アイテムを選択
                    </span>
                    {anchorItemId && (
                      <button
                        type="button"
                        className="btn-inline-link"
                        onClick={() => {
                          setAnchorItemId('');
                          setShowVisualAnchorPicker(false);
                        }}
                      >
                        指定なしに戻す
                      </button>
                    )}
                  </div>
                  <div className="anchor-visual-grid">
                    {pickerPoolForAnchor.map((item) => {
                      const active = item.id === anchorItemId;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`outfit-picker-card ${
                            active ? 'is-selected' : ''
                          }`}
                          onClick={() => {
                            setAnchorItemId(active ? '' : item.id);
                            setShowVisualAnchorPicker(false);
                          }}
                        >
                          <div className="outfit-picker-thumb">
                            <GarmentThumbnail
                              name={item.name}
                              category={item.category}
                              subCategory={item.sub_category}
                              colors={item.colors}
                              thumbFileId={item.thumb_file_id}
                              imageFileId={item.image_file_id}
                              size="mini"
                            />
                          </div>
                          <div className="outfit-picker-meta">
                            <span className="outfit-picker-cat">
                              {getCategoryLabel(item.category)}
                            </span>
                            <span className="outfit-picker-name">
                              {item.name}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 自由メモ */}
              <div className="field-group">
                <label htmlFor="stylist-note-input" className="field-label">
                  補足メモ（任意）
                </label>
                <input
                  id="stylist-note-input"
                  type="text"
                  className="text-input"
                  placeholder="例: 夕方から冷えるので脱ぎ着しやすい重ね着希望、たくさん歩くのでスニーカー中心"
                  value={stylistNote}
                  onChange={(e) => setStylistNote(e.target.value)}
                />
              </div>

              {suggestError && (
                <div className="status-banner is-error" role="alert">
                  <p className="status-message">{suggestError.message}</p>
                  {suggestError.hint && (
                    <p className="status-hint">{suggestError.hint}</p>
                  )}
                </div>
              )}

              {/* オンデマンド提案実行バー（自動発火しない） */}
              <div className="stylist-submit-bar">
                <span className="stylist-submit-caption">
                  候補 {candidateSummaryList.length} 着 ×{' '}
                  {activeWeatherPayload.weather_label}（最高
                  {activeWeatherPayload.temp_max_c}℃）でAIが最大3案を作成します
                </span>
                <button
                  id="run-suggest-outfits-btn"
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void handleRunSuggestOutfits()}
                  disabled={
                    isSuggesting ||
                    candidateSummaryList.length === 0 ||
                    isOfflineReadOnly
                  }
                >
                  {isSuggesting ? (
                    <>
                      <span className="spinner" aria-hidden="true" />
                      <span>
                        AIコーデを考案中... ({suggestElapsed.toFixed(1)}s)
                      </span>
                    </>
                  ) : (
                    <span>AIコーデを提案する</span>
                  )}
                </button>
              </div>
            </div>
          </section>

          {/* 提案結果カード一覧（最大3件） */}
          {suggestions.length > 0 && (
            <section
              className="stylist-results-section"
              aria-label="AIコーディネート提案結果"
            >
              <div className="stylist-results-header">
                <h3 className="card-heading">
                  AIからのコーディネート提案（{suggestions.length} 件）
                </h3>
                {suggestionModel && (
                  <span className="ai-model-tag">model: {suggestionModel}</span>
                )}
              </div>

              <div className="outfit-suggestions-grid">
                {suggestions.map((suggestion, idx) => {
                  const saveKey = `${idx}:${suggestion.title}:${suggestion.item_ids.join(',')}`;
                  const isSaved = savedSuggestionKeys.has(saveKey);
                  const isSavingThis = savingSuggestionIndex === idx;

                  return (
                    <article
                      key={saveKey}
                      className="surface-card outfit-suggestion-card"
                    >
                      <div className="outfit-card-top">
                        <div className="outfit-card-badges">
                          <span className="proposal-num-badge">
                            提案 {idx + 1}
                          </span>
                          {suggestion.temp_range && (
                            <span className="temp-range-pill">
                              🌡 {suggestion.temp_range}
                            </span>
                          )}
                          {suggestion.tpo_tags.map((tag) => (
                            <span key={tag} className="outfit-tpo-chip">
                              {tag}
                            </span>
                          ))}
                        </div>
                        <h4 className="outfit-card-title">{suggestion.title}</h4>
                      </div>

                      {/* 実際のアイテムサムネイル一覧 */}
                      <div className="outfit-garments-grid">
                        {suggestion.item_ids.map((itemId) => {
                          const found = itemMap.get(itemId);
                          if (!found) return null;
                          const isAnchor =
                            lastAnchorIdUsed !== '' &&
                            found.id === lastAnchorIdUsed;

                          return (
                            <button
                              key={itemId}
                              type="button"
                              className={`outfit-garment-tile ${
                                isAnchor ? 'is-anchor' : ''
                              }`}
                              onClick={() => onOpenEditItem(found)}
                              title={`${found.name} の詳細を開く`}
                            >
                              <div className="outfit-garment-thumb-wrap">
                                <GarmentThumbnail
                                  name={found.name}
                                  category={found.category}
                                  subCategory={found.sub_category}
                                  colors={found.colors}
                                  thumbFileId={found.thumb_file_id}
                                  imageFileId={found.image_file_id}
                                  size="card"
                                />
                                {isAnchor && (
                                  <span className="tile-anchor-badge">起点</span>
                                )}
                              </div>
                              <div className="outfit-garment-meta">
                                <span className="outfit-garment-cat">
                                  {getCategoryLabel(found.category)}
                                </span>
                                <span className="outfit-garment-name">
                                  {found.name}
                                </span>
                                <span
                                  className={`storage-pill storage-pill--${found.storage_type}`}
                                >
                                  <span className="storage-pill-box">
                                    {found.storage_box ||
                                      getStorageTypeLabel(found.storage_type)}
                                  </span>
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* AI 選定理由 & 着こなしティップス */}
                      <div className="outfit-reasoning-box">
                        {suggestion.reason && (
                          <p className="outfit-reason-text">
                            <strong>選定理由:</strong> {suggestion.reason}
                          </p>
                        )}
                        {suggestion.styling_tip && (
                          <p className="outfit-tip-text">
                            <strong>着こなしポイント:</strong>{' '}
                            {suggestion.styling_tip}
                          </p>
                        )}
                      </div>

                      <div className="outfit-card-footer">
                        {isSaved ? (
                          <div className="saved-lookbook-status">
                            <span className="badge badge-ok">
                              ルックブックに保存済み ✓
                            </span>
                            <button
                              type="button"
                              className="btn-inline-link"
                              onClick={() => setSubMode('lookbook')}
                            >
                              ルックブックを見る →
                            </button>
                          </div>
                        ) : (
                          <button
                            id={`save-suggestion-btn-${idx}`}
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() =>
                              void handleSaveSuggestedOutfit(suggestion, idx)
                            }
                            disabled={savingSuggestionIndex !== null}
                          >
                            {isSavingThis ? (
                              <>
                                <span className="spinner" aria-hidden="true" />
                                <span>保存中...</span>
                              </>
                            ) : (
                              <span>ルックブックに保存</span>
                            )}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {activeItems.length === 0 && (
            <section className="empty-state-card">
              <h3 className="empty-state-title">
                まだアクティブな衣類が登録されていません
              </h3>
              <p className="empty-state-desc">
                まずは「登録・取込」タブから手持ちの服を追加すると、天気やTPOに合わせたAIコーディネート提案が利用できます。
              </p>
              <div className="empty-state-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={onOpenRegisterTab}
                >
                  衣類を登録する
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      {/* =====================================================================
          Sub-Tab 2: ルックブック (`outfits` 一覧・手動作成・編集・削除)
          ===================================================================== */}
      {subMode === 'lookbook' && (
        <div className="stylist-subview-stack">
          <section className="surface-card lookbook-toolbar-card">
            <div className="lookbook-toolbar-top">
              <div>
                <h3 className="card-heading">
                  お気に入りルックブック（{outfits.length} 件）
                </h3>
                <p className="card-description inbox-card-desc">
                  AI提案で気に入った組み合わせや、定番の着こなしメモを保存していつでも見返せます。
                </p>
              </div>
              <button
                id="open-create-outfit-btn"
                type="button"
                className="btn btn-primary"
                onClick={() => setOutfitModal({ open: true, mode: 'create' })}
                disabled={isOfflineReadOnly}
              >
                ＋ 手動でコーデを作成
              </button>
            </div>

            {availableLookbookTags.length > 0 && (
              <div
                className="chip-scroll-rail lookbook-filter-rail"
                role="group"
                aria-label="ルックブックTPO絞り込み"
              >
                <span className="rail-label">TPO絞り込み:</span>
                <button
                  type="button"
                  className={`chip chip-sm ${
                    lookbookTpoFilter === 'all' ? 'is-selected' : ''
                  }`}
                  onClick={() => setLookbookTpoFilter('all')}
                >
                  すべて ({sortedOutfits.length})
                </button>
                {availableLookbookTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className={`chip chip-sm ${
                      lookbookTpoFilter === tag ? 'is-selected' : ''
                    }`}
                    onClick={() => setLookbookTpoFilter(tag)}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            )}
          </section>

          {filteredOutfits.length === 0 ? (
            <section className="empty-state-card">
              <h3 className="empty-state-title">
                {outfits.length === 0
                  ? '保存されたコーディネートはまだありません'
                  : '条件に一致するコーディネートがありません'}
              </h3>
              <p className="empty-state-desc">
                「AIコーデ提案」からワンタップで保存するか、「手動でコーデを作成」から手持ち服を自由に組み合わせて記録できます。
              </p>
              <div className="empty-state-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setOutfitModal({ open: true, mode: 'create' })}
                >
                  手動でコーデを作成
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setSubMode('suggest')}
                >
                  AIコーデ提案を開く
                </button>
              </div>
            </section>
          ) : (
            <div className="lookbook-cards-grid">
              {filteredOutfits.map((outfit) => {
                const itemIds = parseOutfitItemIds(outfit.item_ids_json);
                const tpoList = parseCsvTokens(outfit.tpo_tags);
                const confirmingInline = inlineDeleteOutfitId === outfit.id;

                return (
                  <article
                    key={outfit.id}
                    className="surface-card lookbook-card"
                  >
                    <div className="outfit-card-top">
                      <div className="outfit-card-badges">
                        {outfit.temp_range && (
                          <span className="temp-range-pill">
                            🌡 {outfit.temp_range}
                          </span>
                        )}
                        {tpoList.map((tag) => (
                          <span key={tag} className="outfit-tpo-chip">
                            {tag}
                          </span>
                        ))}
                      </div>
                      <h4 className="outfit-card-title">{outfit.title}</h4>
                    </div>

                    <div className="outfit-garments-grid">
                      {itemIds.map((id) => {
                        const found = itemMap.get(id);
                        if (!found) {
                          return (
                            <div
                              key={id}
                              className="outfit-garment-tile is-missing"
                            >
                              <div className="outfit-garment-thumb-wrap is-missing-box">
                                <span>削除済アイテム</span>
                              </div>
                              <div className="outfit-garment-meta">
                                <span className="outfit-garment-name">
                                  ID: {id.slice(0, 8)}
                                </span>
                              </div>
                            </div>
                          );
                        }

                        return (
                          <button
                            key={id}
                            type="button"
                            className="outfit-garment-tile"
                            onClick={() => onOpenEditItem(found)}
                            title={`${found.name} の詳細を開く`}
                          >
                            <div className="outfit-garment-thumb-wrap">
                              <GarmentThumbnail
                                name={found.name}
                                category={found.category}
                                subCategory={found.sub_category}
                                colors={found.colors}
                                thumbFileId={found.thumb_file_id}
                                imageFileId={found.image_file_id}
                                size="card"
                              />
                              {found.status === 'archived' && (
                                <span className="archived-overlay-pill">
                                  手放し済
                                </span>
                              )}
                            </div>
                            <div className="outfit-garment-meta">
                              <span className="outfit-garment-cat">
                                {getCategoryLabel(found.category)}
                              </span>
                              <span className="outfit-garment-name">
                                {found.name}
                              </span>
                              <span
                                className={`storage-pill storage-pill--${found.storage_type}`}
                              >
                                <span className="storage-pill-box">
                                  {found.storage_box ||
                                    getStorageTypeLabel(found.storage_type)}
                                </span>
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {outfit.ai_comment && (
                      <div className="outfit-reasoning-box">
                        <p className="outfit-reason-text">{outfit.ai_comment}</p>
                      </div>
                    )}

                    <div className="lookbook-card-footer">
                      <span className="lookbook-date-text">
                        更新: {formatShortDate(outfit.updated_at)}
                      </span>

                      {confirmingInline ? (
                        <div className="lookbook-inline-confirm">
                          <span className="lookbook-confirm-label">
                            削除しますか？
                          </span>
                          <button
                            type="button"
                            className="btn btn-secondary btn-xs"
                            onClick={() => setInlineDeleteOutfitId('')}
                            disabled={isDeletingInline}
                          >
                            キャンセル
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-xs"
                            onClick={() =>
                              void handleConfirmInlineDeleteOutfit(outfit.id)
                            }
                            disabled={isDeletingInline}
                          >
                            {isDeletingInline ? '削除中...' : '削除する'}
                          </button>
                        </div>
                      ) : (
                        <div className="lookbook-card-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() =>
                              setOutfitModal({
                                open: true,
                                mode: 'edit',
                                outfit,
                              })
                            }
                          >
                            編集
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost-danger btn-sm"
                            onClick={() => setInlineDeleteOutfitId(outfit.id)}
                          >
                            削除
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          Sub-Tab 3: 買い物相性診断 (一時写真チェック・Drive非保存)
          ===================================================================== */}
      {subMode === 'purchase' && (
        <div className="register-workspace-grid purchase-workspace-grid">
          {/* 左カラム: 店頭・EC 写真アップロード（メモリ内一時処理のみ） */}
          <section className="surface-card register-studio-column">
            <div className="studio-column-header">
              <h3 className="card-heading">1. 検討中のアイテム写真</h3>
              {purchasePreviewUrl && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={handleClearPurchasePhoto}
                  disabled={isDiagnosing}
                >
                  写真をクリア
                </button>
              )}
            </div>

            <div className="privacy-ephemeral-banner">
              <strong>一時診断専用（Drive非保存）:</strong>{' '}
              選択した写真はクライアント側で軽量圧縮のうえメモリ上でのみAI診断に使用され、Google Drive やシートには一切保存されません。
            </div>

            <input
              ref={purchaseFileInputRef}
              id="purchase-photo-file-input"
              type="file"
              accept="image/*"
              className="sr-only-file-input"
              onChange={handlePurchaseFileChange}
            />
            <input
              ref={purchaseCameraInputRef}
              id="purchase-photo-camera-input"
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only-file-input"
              onChange={handlePurchaseFileChange}
            />

            {!purchasePreviewUrl ? (
              <div
                className={`photo-dropzone ${
                  isPurchaseDragOver ? 'is-dragover' : ''
                }`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsPurchaseDragOver(true);
                }}
                onDragLeave={() => setIsPurchaseDragOver(false)}
                onDrop={handlePurchaseDrop}
              >
                <div className="dropzone-icon-circle" aria-hidden="true">
                  <svg
                    width="26"
                    height="26"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
                    <path d="M3 6h18" />
                    <path d="M16 10a4 4 0 0 1-8 0" />
                  </svg>
                </div>
                <p className="dropzone-title">
                  店頭の値札・試着写真やECのスクショを選択
                </p>
                <p className="dropzone-desc">
                  買う前に手持ち{allActiveSummaryList.length}着との重複リスクと着回し力をチェックできます
                </p>
                <div className="dropzone-actions">
                  <button
                    id="purchase-camera-btn"
                    type="button"
                    className="btn btn-primary"
                    onClick={() => purchaseCameraInputRef.current?.click()}
                  >
                    カメラで撮影
                  </button>
                  <button
                    id="purchase-file-btn"
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => purchaseFileInputRef.current?.click()}
                  >
                    画像ファイルを選択
                  </button>
                </div>

                {demoMode && (
                  <div className="demo-sample-photo-box">
                    <span className="demo-sample-photo-label">
                      デモ用サンプル商品（ワンタップで読込）:
                    </span>
                    <div className="purchase-preset-stack">
                      {DEMO_PURCHASE_CANDIDATE_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          id={`btn-${preset.id}`}
                          type="button"
                          className="purchase-preset-btn"
                          onClick={() =>
                            void preparePurchaseImageFromDataUrl(
                              preset.dataUrl,
                              preset.filename,
                              {
                                presetId: preset.id,
                                defaultNote: preset.defaultNote,
                              }
                            )
                          }
                        >
                          <span className="purchase-preset-name">
                            {preset.label}
                          </span>
                          <span className="purchase-preset-sub">
                            {preset.subLabel}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="purchase-preview-panel">
                <div className="inbox-preview-frame purchase-preview-frame">
                  <img
                    src={purchasePreviewUrl}
                    alt="購入検討中のアイテムプレビュー"
                    className="inbox-preview-img"
                  />
                </div>
                <div className="compression-spec-strip">
                  <span>
                    軽量送信データ準備完了
                    {purchaseByteSize > 0
                      ? `（約 ${formatByteSize(purchaseByteSize)} · ${purchaseMimeType}）`
                      : ''}
                  </span>
                </div>
                {demoMode && (
                  <div className="quick-suggestion-row">
                    {DEMO_PURCHASE_CANDIDATE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className={`chip chip-sm ${
                          purchasePresetId === preset.id ? 'is-selected' : ''
                        }`}
                        onClick={() =>
                          void preparePurchaseImageFromDataUrl(
                            preset.dataUrl,
                            preset.filename,
                            {
                              presetId: preset.id,
                              defaultNote: preset.defaultNote,
                            }
                          )
                        }
                        disabled={isDiagnosing}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 右カラム: メモ入力・オンデマンド診断ボタン・診断レポート */}
          <section className="surface-card register-form-column">
            <h3 className="card-heading">2. 手持ちワードローブとの相性・重複診断</h3>

            <div className="form-stack">
              <div className="field-group">
                <label htmlFor="purchase-note-input" className="field-label">
                  検討メモ（価格・狙っている用途・気になっている点など・任意）
                </label>
                <textarea
                  id="purchase-note-input"
                  className="textarea-input"
                  rows={2}
                  placeholder="例: 19,800円。春秋の通勤アウターとして使いたいが、手持ちのコートと被らないか知りたい"
                  value={purchaseNote}
                  onChange={(e) => setPurchaseNote(e.target.value)}
                />
                <p className="field-helper">
                  比較対象: 衣替えケース内を含むアクティブ衣類 全{' '}
                  <strong>{allActiveSummaryList.length}</strong> 着
                </p>
              </div>

              {diagnosisError && (
                <div className="status-banner is-error" role="alert">
                  <p className="status-message">{diagnosisError.message}</p>
                  {diagnosisError.hint && (
                    <p className="status-hint">{diagnosisError.hint}</p>
                  )}
                </div>
              )}

              <div className="stylist-submit-bar">
                <span className="stylist-submit-caption">
                  ボタンを押したときのみ Gemini AI へ一時送信して診断します
                </span>
                <button
                  id="run-purchase-diagnosis-btn"
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void handleRunPurchaseDiagnosis()}
                  disabled={
                    isDiagnosing || !purchasePreviewUrl || isOfflineReadOnly
                  }
                >
                  {isDiagnosing ? (
                    <>
                      <span className="spinner" aria-hidden="true" />
                      <span>
                        手持ちと照合診断中... ({diagnoseElapsed.toFixed(1)}s)
                      </span>
                    </>
                  ) : (
                    <span>手持ちと相性診断する</span>
                  )}
                </button>
              </div>
            </div>

            {/* 診断結果レポート */}
            {diagnosisResult && (
              <div
                className="diagnosis-report-stack"
                aria-label="買い物相性診断結果"
              >
                {/* スコア＆総合判定カード */}
                <div
                  className={`diagnosis-score-hero ${
                    PURCHASE_VERDICT_META[diagnosisResult.verdict].toneClass
                  }`}
                >
                  <div className="diagnosis-score-badge-box">
                    <span className="diagnosis-score-caption">相性スコア</span>
                    <div className="diagnosis-score-num-row">
                      <strong className="diagnosis-score-num">
                        {diagnosisResult.compatibility_score}
                      </strong>
                      <span className="diagnosis-score-max">/ 100</span>
                    </div>
                    <div
                      className="diagnosis-meter-track"
                      aria-hidden="true"
                    >
                      <div
                        className="diagnosis-meter-fill"
                        style={{
                          width: `${diagnosisResult.compatibility_score}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div className="diagnosis-summary-body">
                    <div className="diagnosis-verdict-row">
                      <span
                        className={`badge ${
                          PURCHASE_VERDICT_META[diagnosisResult.verdict]
                            .badgeClass
                        }`}
                      >
                        判定:{' '}
                        {PURCHASE_VERDICT_META[diagnosisResult.verdict].label}
                      </span>
                      {diagnosisResult.model && (
                        <span className="ai-model-tag">
                          model: {diagnosisResult.model}
                        </span>
                      )}
                    </div>
                    <p className="diagnosis-summary-comment">
                      {diagnosisResult.summary_comment}
                    </p>
                  </div>
                </div>

                {/* 重複注意アラート */}
                <div className="diagnosis-section-block">
                  <div className="field-label-row">
                    <h4 className="diagnosis-section-title">
                      重複注意アラート（類似する手持ちアイテム）
                    </h4>
                    <span
                      className={`badge ${
                        diagnosisResult.duplicate_warnings.length > 0
                          ? 'badge-warn'
                          : 'badge-ok'
                      }`}
                    >
                      {diagnosisResult.duplicate_warnings.length > 0
                        ? `${diagnosisResult.duplicate_warnings.length} 件の類似アイテム`
                        : '重複なし'}
                    </span>
                  </div>

                  {diagnosisResult.duplicate_warnings.length === 0 ? (
                    <div className="duplicate-safe-banner">
                      手持ちのワードローブ内に用途・色味が丸被りするアイテムは見当たりませんでした。新しいバリエーションとして迎え入れやすい一着です。
                    </div>
                  ) : (
                    <div className="duplicate-warnings-list">
                      {diagnosisResult.duplicate_warnings.map((warn) => {
                        const existing = itemMap.get(warn.item_id);
                        return (
                          <div
                            key={warn.item_id}
                            className="duplicate-warning-card"
                          >
                            <div className="duplicate-warning-thumb">
                              {existing ? (
                                <GarmentThumbnail
                                  name={existing.name}
                                  category={existing.category}
                                  subCategory={existing.sub_category}
                                  colors={existing.colors}
                                  thumbFileId={existing.thumb_file_id}
                                  imageFileId={existing.image_file_id}
                                  size="mini"
                                />
                              ) : (
                                <span className="missing-item-dot">!</span>
                              )}
                            </div>
                            <div className="duplicate-warning-content">
                              <div className="duplicate-warning-head">
                                <strong>
                                  {existing ? existing.name : warn.item_id}
                                </strong>
                                {existing && (
                                  <span
                                    className={`storage-pill storage-pill--${existing.storage_type}`}
                                  >
                                    <span className="storage-pill-box">
                                      {existing.storage_box ||
                                        getStorageTypeLabel(
                                          existing.storage_type
                                        )}
                                    </span>
                                  </span>
                                )}
                              </div>
                              <p className="duplicate-warning-reason">
                                {warn.reason}
                              </p>
                            </div>
                            {existing && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-xs"
                                onClick={() => onOpenEditItem(existing)}
                              >
                                詳細
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 着回しシミュレーション */}
                <div className="diagnosis-section-block">
                  <div className="field-label-row">
                    <h4 className="diagnosis-section-title">
                      着回しシミュレーション（購入検討アイテム＋手持ち服）
                    </h4>
                    <span className="badge badge-neutral">
                      {diagnosisResult.suggested_outfits.length} パターン
                    </span>
                  </div>

                  {diagnosisResult.suggested_outfits.length === 0 ? (
                    <p className="field-helper">
                      手持ちアイテムとの具体的な着回し候補は生成されませんでした。
                    </p>
                  ) : (
                    <div className="simulation-outfits-list">
                      {diagnosisResult.suggested_outfits.map((sim, idx) => (
                        <div key={`${sim.title}-${idx}`} className="simulation-outfit-card">
                          <h5 className="simulation-outfit-title">
                            {sim.title}
                          </h5>
                          <div className="simulation-thumbs-row">
                            {purchasePreviewUrl && (
                              <div className="simulation-candidate-tile">
                                <div className="simulation-candidate-img-wrap">
                                  <img
                                    src={purchasePreviewUrl}
                                    alt="購入検討中アイテム"
                                  />
                                  <span className="candidate-pill-tag">
                                    検討中
                                  </span>
                                </div>
                                <span className="simulation-tile-label">
                                  購入検討アイテム
                                </span>
                              </div>
                            )}

                            <span
                              className="simulation-plus-sign"
                              aria-hidden="true"
                            >
                              ＋
                            </span>

                            {sim.item_ids.map((id) => {
                              const found = itemMap.get(id);
                              if (!found) return null;
                              return (
                                <button
                                  key={id}
                                  type="button"
                                  className="simulation-wardrobe-tile"
                                  onClick={() => onOpenEditItem(found)}
                                  title={`${found.name} の詳細を開く`}
                                >
                                  <div className="simulation-wardrobe-thumb">
                                    <GarmentThumbnail
                                      name={found.name}
                                      category={found.category}
                                      subCategory={found.sub_category}
                                      colors={found.colors}
                                      thumbFileId={found.thumb_file_id}
                                      imageFileId={found.image_file_id}
                                      size="mini"
                                    />
                                  </div>
                                  <span className="simulation-tile-label">
                                    {found.name}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                          {sim.reason && (
                            <p className="simulation-outfit-reason">
                              {sim.reason}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ルックブック作成・編集モーダル（Step 1 と同一の未保存破棄確認＆枠外クリック防止ガード付き） */}
      {outfitModal.open && (
        <OutfitFormModal
          mode={outfitModal.mode}
          outfit={outfitModal.mode === 'edit' ? outfitModal.outfit : null}
          items={items}
          onSave={onSaveOutfit}
          onDelete={outfitModal.mode === 'edit' ? onDeleteOutfit : undefined}
          onClose={() => setOutfitModal({ open: false })}
        />
      )}
    </div>
  );
}
