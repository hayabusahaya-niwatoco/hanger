import { useCallback, useEffect, useRef, useState } from 'react';
import { createGasClient, GasClientError } from './api/gasClient.ts';
import { ClosetView } from './components/ClosetView.tsx';
import { ItemFormModal } from './components/ItemFormModal.tsx';
import { LocationFormModal } from './components/LocationFormModal.tsx';
import { RegisterImportView } from './components/RegisterImportView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { StorageMapView } from './components/StorageMapView.tsx';
import { StylistAdvisorView } from './components/StylistAdvisorView.tsx';
import { getStorageTypeLabel } from './constants/wardrobe.ts';
import {
  DEMO_STORAGE_KEYS,
  generateLocalUuid,
  loadDemoStateFromStorage,
  loadPendingDemoInboxFiles,
  markDemoInboxFileImported,
  readInitialDemoMode,
  resetDemoStateInStorage,
  resolveDemoAiSuggestion,
  resolveDemoOutfitSuggestions,
  resolveDemoPurchaseDiagnosis,
  saveDemoStateToStorage,
} from './data/demoData.ts';
import { useElapsedSeconds } from './hooks/useElapsedSeconds.ts';
import type {
  AnalyzeImageData,
  BatchMoveItemsPayload,
  DiagnosePurchaseData,
  InboxFile,
  Item,
  Location,
  Outfit,
  StorageType,
  SuggestOutfitsData,
  SuggestOutfitsPayload,
  UpsertItemPayload,
  UpsertLocationPayload,
  UpsertOutfitPayload,
  WardrobeItemSummary,
} from './types/models.ts';
import { applyLocalBatchMove } from './utils/batchMove.ts';
import {
  DEFAULT_CLOSET_FILTER,
  serializeCsvTokens,
  type ClosetFilterState,
} from './utils/closetFilter.ts';
import type {
  DualCompressedResult,
  EncodedImageAsset,
} from './utils/imagePipeline.ts';
import {
  clearWardrobeCache,
  formatSyncedAt,
  loadWardrobeCache,
  saveWardrobeCache,
} from './utils/localCache.ts';

export type PrimaryTab =
  | 'closet'
  | 'storage'
  | 'register'
  | 'stylist'
  | 'settings';

const STORAGE_KEYS = {
  WEB_APP_URL: 'hanger.gasWebAppUrl',
  PASSCODE: 'hanger.gasPasscode',
} as const;

function readInitialStorage(key: string): string {
  try {
    if (typeof window === 'undefined') return '';
    return window.localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    globalThis.setTimeout(resolve, ms);
  });
}

type ItemModalState =
  | { open: false }
  | {
      open: true;
      mode: 'create';
      defaultStorageType?: StorageType;
      defaultStorageBox?: string;
    }
  | {
      open: true;
      mode: 'edit';
      item: Item;
    };

type LocationModalState =
  | { open: false }
  | {
      open: true;
      mode: 'create';
      defaultStorageType?: StorageType;
      defaultBoxName?: string;
    }
  | {
      open: true;
      mode: 'edit';
      location: Location;
    };

interface ToastState {
  id: number;
  kind: 'success' | 'info' | 'error';
  message: string;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<PrimaryTab>('closet');
  const [closetFilter, setClosetFilter] = useState<ClosetFilterState>(
    DEFAULT_CLOSET_FILTER
  );

  const [webAppUrl, setWebAppUrl] = useState<string>(() =>
    readInitialStorage(STORAGE_KEYS.WEB_APP_URL)
  );
  const [passcode, setPasscode] = useState<string>(() =>
    readInitialStorage(STORAGE_KEYS.PASSCODE)
  );
  const [savedSnapshot, setSavedSnapshot] = useState<{
    url: string;
    passcode: string;
  }>(() => ({
    url: readInitialStorage(STORAGE_KEYS.WEB_APP_URL),
    passcode: readInitialStorage(STORAGE_KEYS.PASSCODE),
  }));

  const [demoMode, setDemoMode] = useState<boolean>(() =>
    readInitialDemoMode(Boolean(readInitialStorage(STORAGE_KEYS.WEB_APP_URL).trim()))
  );

  const [isOnline, setIsOnline] = useState<boolean>(() => {
    if (typeof navigator === 'undefined') return true;
    return navigator.onLine !== false;
  });

  const [demoData, setDemoData] = useState<{
    items: Item[];
    outfits: Outfit[];
    locations: Location[];
  }>(() => loadDemoStateFromStorage());

  const [liveData, setLiveData] = useState<{
    items: Item[];
    outfits: Outfit[];
    locations: Location[];
    loadedOnce: boolean;
    hydratedFromCache: boolean;
    lastSyncedAt?: string;
    lastServerTime?: string;
  }>(() => {
    const initialUrl = readInitialStorage(STORAGE_KEYS.WEB_APP_URL).trim();
    const cached = loadWardrobeCache({
      expectedSourceUrl: initialUrl || undefined,
    });
    if (cached) {
      return {
        items: cached.items,
        outfits: cached.outfits,
        locations: cached.locations,
        loadedOnce: false,
        hydratedFromCache: true,
        lastSyncedAt: cached.synced_at,
        lastServerTime: cached.server_time,
      };
    }
    return {
      items: [],
      outfits: [],
      locations: [],
      loadedOnce: false,
      hydratedFromCache: false,
    };
  });

  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<{
    code: string;
    message: string;
    hint?: string;
  } | null>(null);

  const [itemModal, setItemModal] = useState<ItemModalState>({ open: false });
  const [locationModal, setLocationModal] = useState<LocationModalState>({
    open: false,
  });
  const [toast, setToast] = useState<ToastState | null>(null);

  const syncAbortRef = useRef<AbortController | null>(null);
  const syncElapsedSeconds = useElapsedSeconds(isSyncing);
  const isOfflineReadOnly = !demoMode && !isOnline;

  const showToast = useCallback(
    (kind: ToastState['kind'], message: string) => {
      const id = Date.now();
      setToast({ id, kind, message });
    },
    []
  );

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleOnline = () => {
      setIsOnline(true);
      showToast('info', 'オンラインに復帰しました');
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [showToast]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => {
      setToast((prev) => (prev?.id === toast.id ? null : prev));
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const updateLiveDataAndCache = useCallback(
    (
      updater: (prev: {
        items: Item[];
        outfits: Outfit[];
        locations: Location[];
        loadedOnce: boolean;
        hydratedFromCache: boolean;
        lastSyncedAt?: string;
        lastServerTime?: string;
      }) => {
        items: Item[];
        outfits: Outfit[];
        locations: Location[];
        loadedOnce: boolean;
        hydratedFromCache: boolean;
        lastSyncedAt?: string;
        lastServerTime?: string;
      },
      sourceUrlOverride?: string
    ) => {
      setLiveData((prev) => {
        const next = updater(prev);
        const syncedAt = next.lastSyncedAt ?? new Date().toISOString();
        saveWardrobeCache({
          items: next.items,
          outfits: next.outfits,
          locations: next.locations,
          synced_at: syncedAt,
          server_time: next.lastServerTime,
          source_url: sourceUrlOverride ?? savedSnapshot.url,
        });
        return {
          ...next,
          lastSyncedAt: syncedAt,
        };
      });
    },
    [savedSnapshot.url]
  );

  const persistConnectionSettings = useCallback(
    (nextUrl: string, nextPasscode: string): boolean => {
      try {
        window.localStorage.setItem(STORAGE_KEYS.WEB_APP_URL, nextUrl);
        window.localStorage.setItem(STORAGE_KEYS.PASSCODE, nextPasscode);
        setSavedSnapshot({ url: nextUrl, passcode: nextPasscode });
        return true;
      } catch {
        return false;
      }
    },
    []
  );

  const clearConnectionSettings = useCallback(() => {
    syncAbortRef.current?.abort();
    try {
      window.localStorage.removeItem(STORAGE_KEYS.WEB_APP_URL);
      window.localStorage.removeItem(STORAGE_KEYS.PASSCODE);
    } catch {
      // ignore storage errors
    }
    clearWardrobeCache();
    setWebAppUrl('');
    setPasscode('');
    setSavedSnapshot({ url: '', passcode: '' });
    setLiveData({
      items: [],
      outfits: [],
      locations: [],
      loadedOnce: false,
      hydratedFromCache: false,
    });
    setSyncError(null);
  }, []);

  const handleClearLiveCache = useCallback(() => {
    clearWardrobeCache();
    setLiveData((prev) => ({
      ...prev,
      hydratedFromCache: false,
      lastSyncedAt: undefined,
    }));
    showToast('info', '端末内のオフライン閲覧キャッシュを削除しました');
  }, [showToast]);

  const syncFromGas = useCallback(
    async (overrideConfig?: { url: string; passcode: string }) => {
      if (!isOnline) {
        showToast(
          'info',
          'オフライン中のため同期できません。オンライン復帰後に再試行してください。'
        );
        return;
      }

      const targetUrl = (overrideConfig?.url ?? webAppUrl).trim();
      const targetPasscode = overrideConfig?.passcode ?? passcode;

      if (!targetUrl || !targetPasscode.trim()) {
        setActiveTab('settings');
        showToast('info', 'GAS Web App URL とパスコードを設定してください');
        return;
      }

      syncAbortRef.current?.abort();
      const controller = new AbortController();
      syncAbortRef.current = controller;

      const startedAt = performance.now();
      setIsSyncing(true);
      setSyncError(null);

      try {
        const client = createGasClient({
          webAppUrl: targetUrl,
          passcode: targetPasscode,
        });
        const res = await client.listAll({}, { signal: controller.signal });
        const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
        const syncedAt = new Date().toISOString();
        const serverTime = res.data.server_time || res.server_time;
        saveWardrobeCache({
          items: res.data.items,
          outfits: res.data.outfits,
          locations: res.data.locations,
          synced_at: syncedAt,
          server_time: serverTime,
          source_url: targetUrl,
        });
        setLiveData({
          items: res.data.items,
          outfits: res.data.outfits,
          locations: res.data.locations,
          loadedOnce: true,
          hydratedFromCache: false,
          lastSyncedAt: syncedAt,
          lastServerTime: serverTime,
        });
        showToast(
          'success',
          `GAS から最新データを同期しました（${res.data.items.length} 件 / ${elapsed}s）`
        );
      } catch (err) {
        if (err instanceof GasClientError && err.message.includes('キャンセル')) {
          return;
        }
        if (err instanceof GasClientError) {
          setSyncError({
            code: err.code,
            message: err.message,
            hint: err.hint,
          });
        } else {
          setSyncError({
            code: 'SYNC_ERROR',
            message:
              err instanceof Error ? err.message : 'データ同期に失敗しました。',
          });
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [isOnline, webAppUrl, passcode, showToast]
  );

  // 初回起動・GAS モード切替・オンライン復帰時にバックグラウンド同期を実行
  useEffect(() => {
    if (
      !demoMode &&
      isOnline &&
      !liveData.loadedOnce &&
      savedSnapshot.url.trim() &&
      savedSnapshot.passcode.trim()
    ) {
      void syncFromGas({
        url: savedSnapshot.url,
        passcode: savedSnapshot.passcode,
      });
    }
  }, [demoMode, isOnline, liveData.loadedOnce, savedSnapshot, syncFromGas]);

  useEffect(() => {
    return () => {
      syncAbortRef.current?.abort();
    };
  }, []);

  const handleToggleDemoMode = useCallback(
    (nextMode: boolean) => {
      setDemoMode(nextMode);
      setSyncError(null);
      try {
        window.localStorage.setItem(
          DEMO_STORAGE_KEYS.ENABLED,
          nextMode ? 'true' : 'false'
        );
      } catch {
        // ignore
      }
      if (nextMode) {
        setDemoData(loadDemoStateFromStorage());
        showToast('info', 'デモデータモードを有効にしました');
      } else {
        const cached = loadWardrobeCache({
          expectedSourceUrl: savedSnapshot.url.trim() || undefined,
        });
        if (cached) {
          setLiveData((prev) =>
            prev.loadedOnce
              ? prev
              : {
                  items: cached.items,
                  outfits: cached.outfits,
                  locations: cached.locations,
                  loadedOnce: false,
                  hydratedFromCache: true,
                  lastSyncedAt: cached.synced_at,
                  lastServerTime: cached.server_time,
                }
          );
        }
        showToast('info', 'GAS 本番通信モードに切り替えました');
      }
    },
    [savedSnapshot.url, showToast]
  );

  const handleResetDemoData = useCallback(() => {
    const fresh = resetDemoStateInStorage();
    setDemoData(fresh);
    showToast('success', 'デモデータを初期サンプル状態に戻しました');
  }, [showToast]);

  const handleTopBarReload = useCallback(async () => {
    if (demoMode) {
      setIsSyncing(true);
      await sleep(220);
      setDemoData(loadDemoStateFromStorage());
      setIsSyncing(false);
      showToast('info', 'デモデータを再読み込みしました');
      return;
    }
    await syncFromGas();
  }, [demoMode, syncFromGas, showToast]);

  const handleDrillDownFromAnalytics = useCallback(
    (filterPatch: Partial<ClosetFilterState>, label?: string) => {
      setClosetFilter({
        ...DEFAULT_CLOSET_FILTER,
        ...filterPatch,
      });
      setActiveTab('closet');
      if (label) {
        showToast('info', `「${label}」でクローゼットを絞り込みました`);
      }
      try {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {
        // ignore in non-browser test environments
      }
    },
    [showToast]
  );

  const assertOnlineForLiveWrite = () => {
    if (!demoMode && !isOnline) {
      throw new Error(
        'オフライン中のため保存・変更できません。オンライン復帰後に再度お試しください。'
      );
    }
  };

  const getActiveClient = () =>
    createGasClient({
      webAppUrl: webAppUrl.trim(),
      passcode,
    });

  // --- CRUD Handlers (Demo Mode & Live GAS Mode unified) ---

  const handleSaveItem = async (payload: UpsertItemPayload) => {
    const startedAt = performance.now();

    if (demoMode) {
      await sleep(200);
      const nowIso = new Date().toISOString();
      const colorsStr = Array.isArray(payload.colors)
        ? serializeCsvTokens(payload.colors)
        : (payload.colors ?? '');
      const seasonsStr = Array.isArray(payload.seasons)
        ? serializeCsvTokens(payload.seasons)
        : (payload.seasons ?? '');

      setDemoData((prev) => {
        const existing = payload.id
          ? prev.items.find((i) => i.id === payload.id)
          : undefined;
        const nextItem: Item = {
          id: existing?.id ?? payload.id ?? generateLocalUuid(),
          name: payload.name.trim(),
          category: payload.category ?? '',
          sub_category: payload.sub_category ?? '',
          colors: colorsStr,
          seasons: seasonsStr,
          storage_type: payload.storage_type ?? 'hanger',
          storage_box: payload.storage_box ?? '',
          brand: payload.brand ?? '',
          size_label: payload.size_label ?? '',
          measurements_memo: payload.measurements_memo ?? '',
          material_memo: payload.material_memo ?? '',
          image_file_id: payload.image_file_id ?? existing?.image_file_id ?? '',
          thumb_file_id: payload.thumb_file_id ?? existing?.thumb_file_id ?? '',
          ai_tags_json:
            typeof payload.ai_tags_json === 'string'
              ? payload.ai_tags_json
              : existing?.ai_tags_json ?? '{}',
          status: payload.status ?? 'active',
          created_at: existing?.created_at ?? nowIso,
          updated_at: nowIso,
        };

        const nextItems = existing
          ? prev.items.map((i) => (i.id === nextItem.id ? nextItem : i))
          : [nextItem, ...prev.items];

        saveDemoStateToStorage(nextItems, prev.locations, prev.outfits);
        return { ...prev, items: nextItems };
      });

      const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
      showToast(
        'success',
        `「${payload.name}」を保存しました（デモモード / ${elapsed}s）`
      );
      return;
    }

    assertOnlineForLiveWrite();
    const res = await getActiveClient().upsertItem(payload);
    const saved = res.data.item;
    updateLiveDataAndCache((prev) => {
      const exists = prev.items.some((i) => i.id === saved.id);
      const nextItems = exists
        ? prev.items.map((i) => (i.id === saved.id ? saved : i))
        : [saved, ...prev.items];
      return {
        ...prev,
        items: nextItems,
        lastSyncedAt: new Date().toISOString(),
        lastServerTime: res.server_time,
      };
    });
    const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
    showToast('success', `「${saved.name}」を保存しました（${elapsed}s）`);
  };

  const handleArchiveItem = async (itemId: string) => {
    const startedAt = performance.now();

    if (demoMode) {
      await sleep(200);
      const nowIso = new Date().toISOString();
      setDemoData((prev) => {
        const nextItems = prev.items.map((item) =>
          item.id === itemId
            ? { ...item, status: 'archived' as const, updated_at: nowIso }
            : item
        );
        saveDemoStateToStorage(nextItems, prev.locations, prev.outfits);
        return { ...prev, items: nextItems };
      });
      const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
      showToast(
        'info',
        `アイテムをアーカイブしました（デモモード / ${elapsed}s）`
      );
      return;
    }

    assertOnlineForLiveWrite();
    const res = await getActiveClient().deleteItem({ id: itemId, hard: false });
    updateLiveDataAndCache((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === itemId
          ? {
              ...item,
              status: 'archived' as const,
              updated_at: res.data.updated_at,
            }
          : item
      ),
      lastSyncedAt: new Date().toISOString(),
      lastServerTime: res.server_time,
    }));
    const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
    showToast('info', `アイテムをアーカイブしました（${elapsed}s）`);
  };

  const handleBatchMove = async (payload: BatchMoveItemsPayload) => {
    const startedAt = performance.now();
    const destLabel = payload.storage_box
      ? `${getStorageTypeLabel(payload.storage_type)} / ${payload.storage_box}`
      : getStorageTypeLabel(payload.storage_type);

    if (demoMode) {
      await sleep(240);
      const nowIso = new Date().toISOString();
      let movedCount = 0;
      setDemoData((prev) => {
        const { nextItems, data } = applyLocalBatchMove(
          prev.items,
          payload,
          nowIso
        );
        movedCount = data.updated_count;
        saveDemoStateToStorage(nextItems, prev.locations, prev.outfits);
        return { ...prev, items: nextItems };
      });
      const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
      showToast(
        'success',
        `${movedCount || payload.item_ids.length} 件のアイテムを「${destLabel}」へ一括移動しました（${elapsed}s）`
      );
      return;
    }

    assertOnlineForLiveWrite();
    const res = await getActiveClient().batchMoveItems(payload);
    updateLiveDataAndCache((prev) => {
      const { nextItems } = applyLocalBatchMove(
        prev.items,
        payload,
        res.data.updated_at
      );
      return {
        ...prev,
        items: nextItems,
        lastSyncedAt: new Date().toISOString(),
        lastServerTime: res.server_time,
      };
    });
    const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
    showToast(
      'success',
      `${res.data.updated_count} 件のアイテムを「${destLabel}」へ一括移動しました（${elapsed}s）`
    );
  };

  const handleSaveLocation = async (payload: UpsertLocationPayload) => {
    const startedAt = performance.now();

    if (demoMode) {
      await sleep(200);
      const nowIso = new Date().toISOString();
      setDemoData((prev) => {
        const existing = payload.id
          ? prev.locations.find((l) => l.id === payload.id)
          : undefined;
        const nextLoc: Location = {
          id: existing?.id ?? payload.id ?? generateLocalUuid(),
          storage_type: payload.storage_type,
          box_name: payload.box_name.trim(),
          memo: (payload.memo ?? '').trim(),
          updated_at: nowIso,
        };
        const nextLocations = existing
          ? prev.locations.map((l) => (l.id === nextLoc.id ? nextLoc : l))
          : [...prev.locations, nextLoc];

        saveDemoStateToStorage(prev.items, nextLocations, prev.outfits);
        return { ...prev, locations: nextLocations };
      });
      const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
      showToast(
        'success',
        `収納場所「${payload.box_name}」を保存しました（デモモード / ${elapsed}s）`
      );
      return;
    }

    assertOnlineForLiveWrite();
    const res = await getActiveClient().upsertLocation(payload);
    const saved = res.data.location;
    updateLiveDataAndCache((prev) => {
      const exists = prev.locations.some((l) => l.id === saved.id);
      const nextLocations = exists
        ? prev.locations.map((l) => (l.id === saved.id ? saved : l))
        : [...prev.locations, saved];
      return {
        ...prev,
        locations: nextLocations,
        lastSyncedAt: new Date().toISOString(),
        lastServerTime: res.server_time,
      };
    });
    const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
    showToast('success', `収納場所「${saved.box_name}」を保存しました（${elapsed}s）`);
  };

  const handleDeleteLocation = async (locationId: string) => {
    const startedAt = performance.now();

    if (demoMode) {
      await sleep(200);
      setDemoData((prev) => {
        const nextLocations = prev.locations.filter((l) => l.id !== locationId);
        saveDemoStateToStorage(prev.items, nextLocations, prev.outfits);
        return { ...prev, locations: nextLocations };
      });
      const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
      showToast('info', `収納場所を削除しました（デモモード / ${elapsed}s）`);
      return;
    }

    assertOnlineForLiveWrite();
    const res = await getActiveClient().deleteLocation({ id: locationId });
    updateLiveDataAndCache((prev) => ({
      ...prev,
      locations: prev.locations.filter((l) => l.id !== locationId),
      lastSyncedAt: new Date().toISOString(),
      lastServerTime: res.server_time,
    }));
    const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
    showToast('info', `収納場所を削除しました（${elapsed}s）`);
  };

  // --- Step 2: Image Upload, Gemini AI Auto-Tagging & Drive Inbox Handlers ---

  const handleAnalyzeImage = async (params: {
    base64Data?: string;
    mimeType?: string;
    fileId?: string;
    filename?: string;
  }): Promise<AnalyzeImageData> => {
    if (demoMode) {
      await sleep(340);
      return resolveDemoAiSuggestion({
        fileId: params.fileId,
        filename: params.filename,
      });
    }

    assertOnlineForLiveWrite();
    const client = getActiveClient();
    if (params.base64Data) {
      const res = await client.analyzeImage({
        base64_data: params.base64Data,
        mime_type: params.mimeType || 'image/webp',
      });
      return res.data;
    }

    if (params.fileId) {
      const res = await client.analyzeImage({
        file_id: params.fileId,
      });
      return res.data;
    }

    throw new Error('解析対象の画像が指定されていません。');
  };

  const handleUploadDualImages = async (
    assets: DualCompressedResult
  ): Promise<{ imageFileId: string; thumbFileId: string }> => {
    if (demoMode) {
      await sleep(180);
      return {
        imageFileId: assets.thumb.dataUrl,
        thumbFileId: assets.thumb.dataUrl,
      };
    }

    assertOnlineForLiveWrite();
    const client = getActiveClient();
    // LockService 競合を避けるため photo -> thumb の順で直列アップロード
    const photoRes = await client.uploadImage({
      target: 'photo',
      filename: assets.photo.filename,
      mime_type: assets.photo.mimeType,
      base64_data: assets.photo.base64Data,
    });
    const thumbRes = await client.uploadImage({
      target: 'thumb',
      filename: assets.thumb.filename,
      mime_type: assets.thumb.mimeType,
      base64_data: assets.thumb.base64Data,
    });

    return {
      imageFileId: photoRes.data.file_id,
      thumbFileId: thumbRes.data.file_id,
    };
  };

  const handleListInbox = async (): Promise<InboxFile[]> => {
    if (demoMode) {
      await sleep(220);
      return loadPendingDemoInboxFiles();
    }
    assertOnlineForLiveWrite();
    const res = await getActiveClient().listInbox();
    return res.data.files;
  };

  const handleImportInboxAndCreateItem = async (params: {
    file: InboxFile;
    thumbAsset?: EncodedImageAsset;
    itemPayload: Omit<UpsertItemPayload, 'image_file_id' | 'thumb_file_id'>;
  }): Promise<void> => {
    if (demoMode) {
      await sleep(240);
      markDemoInboxFileImported(params.file.file_id);
      const previewUrl = params.thumbAsset?.dataUrl || params.file.thumb_url;
      await handleSaveItem({
        ...params.itemPayload,
        image_file_id: previewUrl,
        thumb_file_id: previewUrl,
      });
      return;
    }

    assertOnlineForLiveWrite();
    const client = getActiveClient();
    const importRes = await client.importInboxFile({
      file_id: params.file.file_id,
      ...(params.thumbAsset
        ? {
            thumb_base64: params.thumbAsset.base64Data,
            thumb_mime_type: params.thumbAsset.mimeType,
            thumb_filename: params.thumbAsset.filename,
          }
        : {}),
    });

    await handleSaveItem({
      ...params.itemPayload,
      image_file_id: importRes.data.image_file_id,
      thumb_file_id: importRes.data.thumb_file_id,
    });
  };

  // --- Step 3: AI Outfit Stylist, Lookbook CRUD & Purchase Diagnosis Handlers ---

  const handleSaveOutfit = async (payload: UpsertOutfitPayload): Promise<Outfit> => {
    const startedAt = performance.now();

    if (demoMode) {
      await sleep(220);
      const nowIso = new Date().toISOString();
      const itemIdsJson = Array.isArray(payload.item_ids_json)
        ? JSON.stringify(payload.item_ids_json)
        : (payload.item_ids_json ?? '[]');
      const tpoTagsStr = Array.isArray(payload.tpo_tags)
        ? serializeCsvTokens(payload.tpo_tags)
        : (payload.tpo_tags ?? '');

      let savedOutfit!: Outfit;
      setDemoData((prev) => {
        const existing = payload.id
          ? prev.outfits.find((o) => o.id === payload.id)
          : undefined;
        const nextOutfit: Outfit = {
          id: existing?.id ?? payload.id ?? generateLocalUuid(),
          title: payload.title.trim(),
          item_ids_json: itemIdsJson,
          tpo_tags: tpoTagsStr,
          temp_range: (payload.temp_range ?? '').trim(),
          ai_comment: (payload.ai_comment ?? '').trim(),
          created_at: existing?.created_at ?? nowIso,
          updated_at: nowIso,
        };
        savedOutfit = nextOutfit;

        const nextOutfits = existing
          ? prev.outfits.map((o) => (o.id === nextOutfit.id ? nextOutfit : o))
          : [nextOutfit, ...prev.outfits];

        saveDemoStateToStorage(prev.items, prev.locations, nextOutfits);
        return { ...prev, outfits: nextOutfits };
      });

      const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
      showToast(
        'success',
        `ルックブックに「${payload.title}」を保存しました（デモモード / ${elapsed}s）`
      );
      return savedOutfit;
    }

    assertOnlineForLiveWrite();
    const res = await getActiveClient().upsertOutfit(payload);
    const saved = res.data.outfit;
    updateLiveDataAndCache((prev) => {
      const exists = prev.outfits.some((o) => o.id === saved.id);
      const nextOutfits = exists
        ? prev.outfits.map((o) => (o.id === saved.id ? saved : o))
        : [saved, ...prev.outfits];
      return {
        ...prev,
        outfits: nextOutfits,
        lastSyncedAt: new Date().toISOString(),
        lastServerTime: res.server_time,
      };
    });
    const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
    showToast('success', `ルックブックに「${saved.title}」を保存しました（${elapsed}s）`);
    return saved;
  };

  const handleDeleteOutfit = async (outfitId: string): Promise<void> => {
    const startedAt = performance.now();

    if (demoMode) {
      await sleep(200);
      setDemoData((prev) => {
        const nextOutfits = prev.outfits.filter((o) => o.id !== outfitId);
        saveDemoStateToStorage(prev.items, prev.locations, nextOutfits);
        return { ...prev, outfits: nextOutfits };
      });
      const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
      showToast(
        'info',
        `コーディネートを削除しました（デモモード / ${elapsed}s）`
      );
      return;
    }

    assertOnlineForLiveWrite();
    const res = await getActiveClient().deleteOutfit({ id: outfitId });
    updateLiveDataAndCache((prev) => ({
      ...prev,
      outfits: prev.outfits.filter((o) => o.id !== outfitId),
      lastSyncedAt: new Date().toISOString(),
      lastServerTime: res.server_time,
    }));
    const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
    showToast('info', `コーディネートを削除しました（${elapsed}s）`);
  };

  const handleSuggestOutfits = async (
    payload: SuggestOutfitsPayload
  ): Promise<SuggestOutfitsData> => {
    if (demoMode) {
      await sleep(420);
      return resolveDemoOutfitSuggestions(payload);
    }
    assertOnlineForLiveWrite();
    const res = await getActiveClient().suggestOutfits(payload);
    return res.data;
  };

  const handleDiagnosePurchase = async (params: {
    base64Data: string;
    mimeType: string;
    itemsSummary: WardrobeItemSummary[];
    note?: string;
    filename?: string;
    presetId?: string;
  }): Promise<DiagnosePurchaseData> => {
    if (demoMode) {
      await sleep(460);
      return resolveDemoPurchaseDiagnosis({
        itemsSummary: params.itemsSummary,
        note: params.note,
        filename: params.filename,
        presetId: params.presetId,
      });
    }
    assertOnlineForLiveWrite();
    const res = await getActiveClient().diagnosePurchase({
      base64_data: params.base64Data,
      mime_type: params.mimeType,
      items_summary: params.itemsSummary,
      ...(params.note ? { note: params.note } : {}),
    });
    return res.data;
  };

  const activeItems = demoMode ? demoData.items : liveData.items;
  const activeOutfits = demoMode ? demoData.outfits : liveData.outfits;
  const activeLocations = demoMode ? demoData.locations : liveData.locations;
  const needsConnectionSetup =
    !demoMode && (!savedSnapshot.url.trim() || !savedSnapshot.passcode.trim());

  return (
    <div className="app-shell">
      {/* トップアプリケーションバー */}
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
              <p className="brand-subtitle">Personal Wardrobe &amp; Storage</p>
            </div>
          </div>

          {/* デスクトップ用ナビゲーションタブ（5タブ） */}
          <nav className="desktop-nav" aria-label="メインナビゲーション">
            <button
              id="desktop-tab-closet"
              type="button"
              className={`desktop-nav-tab ${
                activeTab === 'closet' ? 'is-active' : ''
              }`}
              onClick={() => setActiveTab('closet')}
              aria-current={activeTab === 'closet' ? 'page' : undefined}
            >
              クローゼット
            </button>
            <button
              id="desktop-tab-storage"
              type="button"
              className={`desktop-nav-tab ${
                activeTab === 'storage' ? 'is-active' : ''
              }`}
              onClick={() => setActiveTab('storage')}
              aria-current={activeTab === 'storage' ? 'page' : undefined}
            >
              収納マップ
            </button>
            <button
              id="desktop-tab-register"
              type="button"
              className={`desktop-nav-tab ${
                activeTab === 'register' ? 'is-active' : ''
              }`}
              onClick={() => setActiveTab('register')}
              aria-current={activeTab === 'register' ? 'page' : undefined}
            >
              登録・取込
            </button>
            <button
              id="desktop-tab-stylist"
              type="button"
              className={`desktop-nav-tab ${
                activeTab === 'stylist' ? 'is-active' : ''
              }`}
              onClick={() => setActiveTab('stylist')}
              aria-current={activeTab === 'stylist' ? 'page' : undefined}
            >
              コーデ・診断
            </button>
            <button
              id="desktop-tab-settings"
              type="button"
              className={`desktop-nav-tab ${
                activeTab === 'settings' ? 'is-active' : ''
              }`}
              onClick={() => setActiveTab('settings')}
              aria-current={activeTab === 'settings' ? 'page' : undefined}
            >
              設定
            </button>
          </nav>

          {/* 右側ステータス＆同期リロードボタン */}
          <div className="header-right-actions">
            {demoMode && (
              <button
                type="button"
                className="mode-indicator-pill is-demo"
                onClick={() => setActiveTab('settings')}
                title="クリックして設定画面を開く"
              >
                デモモード
              </button>
            )}

            {!demoMode && liveData.lastSyncedAt && (
              <span
                id="header-last-synced"
                className="last-synced-caption"
                title={`最終同期: ${formatSyncedAt(liveData.lastSyncedAt)}`}
              >
                最終同期: {formatSyncedAt(liveData.lastSyncedAt)}
              </span>
            )}

            <button
              id="header-sync-btn"
              type="button"
              className="btn-sync"
              onClick={handleTopBarReload}
              disabled={isSyncing || isOfflineReadOnly}
              aria-label="データを同期・再読み込み"
              title={
                isOfflineReadOnly
                  ? 'オフライン中のため同期できません'
                  : '最新データを同期'
              }
            >
              {isSyncing ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  <span className="sync-elapsed-text">
                    {syncElapsedSeconds.toFixed(1)}s
                  </span>
                </>
              ) : (
                <>
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                    <path d="M3 3v5h5" />
                    <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                    <path d="M16 16h5v5" />
                  </svg>
                  <span className="sync-btn-label">同期</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* トースト通知 */}
      {toast && (
        <div
          className={`app-toast is-${toast.kind}`}
          role="status"
          aria-live="polite"
        >
          <span>{toast.message}</span>
          <button
            type="button"
            className="toast-close-btn"
            aria-label="通知を閉じる"
            onClick={() => setToast(null)}
          >
            ✕
          </button>
        </div>
      )}

      {/* メインコンテンツ領域 */}
      <main className="app-main">
        {!isOnline && (
          <div
            id="offline-status-banner"
            className="offline-status-banner"
            role="status"
            aria-live="polite"
          >
            <span className="offline-dot" aria-hidden="true" />
            <div className="offline-banner-copy">
              <strong>オフライン表示中</strong>
              <span>
                {demoMode
                  ? '（デモデータモードのため端末内で引き続き操作できます）'
                  : ' — 最後に同期したワードローブを閲覧できます。新規登録・編集・AI診断などの書き込み操作はオンライン復帰後に利用できます。'}
              </span>
              {!demoMode && liveData.lastSyncedAt && (
                <span className="offline-synced-pill">
                  最終同期: {formatSyncedAt(liveData.lastSyncedAt)}
                </span>
              )}
            </div>
          </div>
        )}

        {demoMode && activeTab !== 'settings' && (
          <div className="demo-mode-inline-bar">
            <span>
              <strong>デモデータモード表示中:</strong>{' '}
              サンプルのワードローブで検索・写真登録・AIコーデ提案・ルックブック・買い物相性診断をお試しいただけます。
            </span>
            <button
              type="button"
              className="btn-inline-link"
              onClick={() => setActiveTab('settings')}
            >
              設定 / GAS接続へ →
            </button>
          </div>
        )}

        {!demoMode && syncError && activeTab !== 'settings' && (
          <div className="status-banner is-error" role="alert">
            <div className="status-header-row">
              <div className="status-title">
                <span>GAS 同期エラー</span>
                <span className="error-code-badge">{syncError.code}</span>
              </div>
              <div className="secondary-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void syncFromGas()}
                  disabled={isOfflineReadOnly}
                >
                  再試行
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setActiveTab('settings')}
                >
                  接続設定を確認
                </button>
              </div>
            </div>
            <p className="status-message">{syncError.message}</p>
            {syncError.hint && <p className="status-hint">{syncError.hint}</p>}
          </div>
        )}

        {activeTab === 'closet' && (
          <ClosetView
            items={activeItems}
            locations={activeLocations}
            needsConnectionSetup={needsConnectionSetup}
            filter={closetFilter}
            onChangeFilter={setClosetFilter}
            isOfflineReadOnly={isOfflineReadOnly}
            onOpenCreateItem={() =>
              setItemModal({ open: true, mode: 'create' })
            }
            onOpenEditItem={(item) =>
              setItemModal({ open: true, mode: 'edit', item })
            }
            onBatchMove={handleBatchMove}
            onEnableDemoMode={() => handleToggleDemoMode(true)}
            onOpenSettingsTab={() => setActiveTab('settings')}
          />
        )}

        {activeTab === 'storage' && (
          <StorageMapView
            items={activeItems}
            outfits={activeOutfits}
            locations={activeLocations}
            needsConnectionSetup={needsConnectionSetup}
            isOfflineReadOnly={isOfflineReadOnly}
            onOpenCreateLocation={(defaults) =>
              setLocationModal({
                open: true,
                mode: 'create',
                defaultStorageType: defaults?.storageType,
                defaultBoxName: defaults?.boxName,
              })
            }
            onOpenEditLocation={(location) =>
              setLocationModal({
                open: true,
                mode: 'edit',
                location,
              })
            }
            onOpenCreateItemInBox={(storageType, storageBox) =>
              setItemModal({
                open: true,
                mode: 'create',
                defaultStorageType: storageType,
                defaultStorageBox: storageBox,
              })
            }
            onOpenCreateItem={() =>
              setItemModal({ open: true, mode: 'create' })
            }
            onOpenEditItem={(item) =>
              setItemModal({ open: true, mode: 'edit', item })
            }
            onDrillDownToCloset={handleDrillDownFromAnalytics}
            onEnableDemoMode={() => handleToggleDemoMode(true)}
            onOpenSettingsTab={() => setActiveTab('settings')}
          />
        )}

        {activeTab === 'register' && (
          <RegisterImportView
            items={activeItems}
            locations={activeLocations}
            demoMode={demoMode}
            needsConnectionSetup={needsConnectionSetup}
            isOfflineReadOnly={isOfflineReadOnly}
            onAnalyzeImage={handleAnalyzeImage}
            onUploadDualImages={handleUploadDualImages}
            onSaveItem={handleSaveItem}
            onListInbox={handleListInbox}
            onImportInboxAndCreateItem={handleImportInboxAndCreateItem}
            onEnableDemoMode={() => handleToggleDemoMode(true)}
            onOpenSettingsTab={() => setActiveTab('settings')}
            onOpenClosetTab={() => setActiveTab('closet')}
          />
        )}

        {activeTab === 'stylist' && (
          <StylistAdvisorView
            items={activeItems}
            outfits={activeOutfits}
            demoMode={demoMode}
            needsConnectionSetup={needsConnectionSetup}
            isOfflineReadOnly={isOfflineReadOnly}
            onSuggestOutfits={handleSuggestOutfits}
            onDiagnosePurchase={handleDiagnosePurchase}
            onSaveOutfit={handleSaveOutfit}
            onDeleteOutfit={handleDeleteOutfit}
            onOpenEditItem={(item) =>
              setItemModal({ open: true, mode: 'edit', item })
            }
            onEnableDemoMode={() => handleToggleDemoMode(true)}
            onOpenSettingsTab={() => setActiveTab('settings')}
            onOpenRegisterTab={() => setActiveTab('register')}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            webAppUrl={webAppUrl}
            passcode={passcode}
            savedSnapshot={savedSnapshot}
            demoMode={demoMode}
            demoItemCount={demoData.items.length}
            demoOutfitCount={demoData.outfits.length}
            demoLocationCount={demoData.locations.length}
            isOfflineReadOnly={isOfflineReadOnly}
            lastSyncedAt={liveData.lastSyncedAt}
            cachedItemCount={liveData.items.length}
            onClearLiveCache={handleClearLiveCache}
            onChangeWebAppUrl={setWebAppUrl}
            onChangePasscode={setPasscode}
            onSaveConnectionSettings={persistConnectionSettings}
            onClearConnectionSettings={clearConnectionSettings}
            onToggleDemoMode={handleToggleDemoMode}
            onResetDemoData={handleResetDemoData}
            onSwitchToLiveAndSync={() => {
              handleToggleDemoMode(false);
              setActiveTab('closet');
              void syncFromGas({
                url: webAppUrl.trim(),
                passcode,
              });
            }}
          />
        )}
      </main>

      {/* モバイル用ボトムナビゲーションバー（5タブ） */}
      <nav className="mobile-bottom-nav" aria-label="モバイルナビゲーション">
        <button
          id="mobile-tab-closet"
          type="button"
          className={`mobile-nav-item ${
            activeTab === 'closet' ? 'is-active' : ''
          }`}
          onClick={() => setActiveTab('closet')}
          aria-current={activeTab === 'closet' ? 'page' : undefined}
        >
          <svg
            width="21"
            height="21"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 6a2 2 0 1 0-2-2" />
            <path d="M12 6v2l8.5 5.2A1.8 1.8 0 0 1 19.6 16H4.4a1.8 1.8 0 0 1-.9-2.8L12 8" />
            <path d="M5 16v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3" />
          </svg>
          <span>クローゼット</span>
        </button>

        <button
          id="mobile-tab-storage"
          type="button"
          className={`mobile-nav-item ${
            activeTab === 'storage' ? 'is-active' : ''
          }`}
          onClick={() => setActiveTab('storage')}
          aria-current={activeTab === 'storage' ? 'page' : undefined}
        >
          <svg
            width="21"
            height="21"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="4" width="18" height="7" rx="1.5" />
            <rect x="3" y="13" width="18" height="7" rx="1.5" />
            <line x1="10" y1="7.5" x2="14" y2="7.5" />
            <line x1="10" y1="16.5" x2="14" y2="16.5" />
          </svg>
          <span>収納マップ</span>
        </button>

        <button
          id="mobile-tab-register"
          type="button"
          className={`mobile-nav-item ${
            activeTab === 'register' ? 'is-active' : ''
          }`}
          onClick={() => setActiveTab('register')}
          aria-current={activeTab === 'register' ? 'page' : undefined}
        >
          <svg
            width="21"
            height="21"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
            <circle cx="12" cy="13" r="3" />
          </svg>
          <span>登録・取込</span>
        </button>

        <button
          id="mobile-tab-stylist"
          type="button"
          className={`mobile-nav-item ${
            activeTab === 'stylist' ? 'is-active' : ''
          }`}
          onClick={() => setActiveTab('stylist')}
          aria-current={activeTab === 'stylist' ? 'page' : undefined}
        >
          <svg
            width="21"
            height="21"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" />
          </svg>
          <span>コーデ・診断</span>
        </button>

        <button
          id="mobile-tab-settings"
          type="button"
          className={`mobile-nav-item ${
            activeTab === 'settings' ? 'is-active' : ''
          }`}
          onClick={() => setActiveTab('settings')}
          aria-current={activeTab === 'settings' ? 'page' : undefined}
        >
          <svg
            width="21"
            height="21"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <line x1="4" y1="6" x2="20" y2="6" />
            <line x1="4" y1="12" x2="20" y2="12" />
            <line x1="4" y1="18" x2="20" y2="18" />
            <circle cx="9" cy="6" r="2" fill="currentColor" />
            <circle cx="15" cy="12" r="2" fill="currentColor" />
            <circle cx="10" cy="18" r="2" fill="currentColor" />
          </svg>
          <span>設定</span>
        </button>
      </nav>

      {/* アイテム追加・編集モーダル */}
      {itemModal.open && (
        <ItemFormModal
          mode={itemModal.mode}
          item={itemModal.mode === 'edit' ? itemModal.item : null}
          defaultStorageType={
            itemModal.mode === 'create'
              ? itemModal.defaultStorageType
              : undefined
          }
          defaultStorageBox={
            itemModal.mode === 'create'
              ? itemModal.defaultStorageBox
              : undefined
          }
          locations={activeLocations}
          allItems={activeItems}
          isOfflineReadOnly={isOfflineReadOnly}
          onSave={handleSaveItem}
          onArchive={itemModal.mode === 'edit' ? handleArchiveItem : undefined}
          onUploadDualImages={handleUploadDualImages}
          onAnalyzeImage={handleAnalyzeImage}
          onClose={() => setItemModal({ open: false })}
        />
      )}

      {/* 収納場所追加・編集モーダル */}
      {locationModal.open && (
        <LocationFormModal
          mode={locationModal.mode}
          location={
            locationModal.mode === 'edit' ? locationModal.location : null
          }
          defaultStorageType={
            locationModal.mode === 'create'
              ? locationModal.defaultStorageType
              : undefined
          }
          defaultBoxName={
            locationModal.mode === 'create'
              ? locationModal.defaultBoxName
              : undefined
          }
          onSave={handleSaveLocation}
          onDelete={
            locationModal.mode === 'edit' ? handleDeleteLocation : undefined
          }
          onClose={() => setLocationModal({ open: false })}
        />
      )}
    </div>
  );
}
