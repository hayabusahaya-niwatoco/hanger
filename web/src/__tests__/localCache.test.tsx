import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ClosetView } from '../components/ClosetView.tsx';
import { ItemFormModal } from '../components/ItemFormModal.tsx';
import { SettingsView } from '../components/SettingsView.tsx';
import {
  DEMO_STORAGE_KEYS,
  INITIAL_DEMO_ITEMS,
  INITIAL_DEMO_LOCATIONS,
  INITIAL_DEMO_OUTFITS,
} from '../data/demoData.ts';
import {
  clearWardrobeCache,
  formatSyncedAt,
  LIVE_CACHE_STORAGE_KEY,
  loadWardrobeCache,
  saveWardrobeCache,
  type StorageLike,
} from '../utils/localCache.ts';

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
}

describe('Step 4 Local Read Cache (localCache.ts)', () => {
  it('saves, hydrates, and clears last-synced wardrobe snapshots separately from Demo Mode keys', () => {
    const storage = createMemoryStorage();

    // Ensure cache key is completely separate from Demo Mode keys
    const demoKeys = Object.values(DEMO_STORAGE_KEYS) as string[];
    expect(demoKeys).not.toContain(LIVE_CACHE_STORAGE_KEY);

    const saved = saveWardrobeCache(
      {
        items: INITIAL_DEMO_ITEMS.slice(0, 3),
        outfits: INITIAL_DEMO_OUTFITS.slice(0, 1),
        locations: INITIAL_DEMO_LOCATIONS.slice(0, 2),
        synced_at: '2026-12-06T03:15:00.000Z',
        server_time: '2026-12-06T03:15:00.000Z',
        source_url: 'https://script.google.com/macros/s/demo-exec/exec',
      },
      storage
    );

    expect(saved).not.toBeNull();
    expect(storage.getItem(LIVE_CACHE_STORAGE_KEY)).toBeTruthy();

    const loaded = loadWardrobeCache({
      expectedSourceUrl: 'https://script.google.com/macros/s/demo-exec/exec',
      storage,
    });
    expect(loaded).not.toBeNull();
    expect(loaded?.items).toHaveLength(3);
    expect(loaded?.outfits).toHaveLength(1);
    expect(loaded?.locations).toHaveLength(2);
    expect(loaded?.synced_at).toBe('2026-12-06T03:15:00.000Z');

    // Different GAS endpoint should not hydrate stale cache from another spreadsheet
    const mismatched = loadWardrobeCache({
      expectedSourceUrl: 'https://script.google.com/macros/s/another-exec/exec',
      storage,
    });
    expect(mismatched).toBeNull();

    // Clear removes cached snapshot cleanly
    clearWardrobeCache(storage);
    expect(loadWardrobeCache({ storage })).toBeNull();
  });

  it('recovers safely without throwing on corrupted JSON, invalid schema, or storage errors', () => {
    const storage = createMemoryStorage();

    // 1. Corrupted JSON
    storage.setItem(LIVE_CACHE_STORAGE_KEY, '{invalid-json');
    expect(loadWardrobeCache({ storage })).toBeNull();

    // 2. Wrong version
    storage.setItem(
      LIVE_CACHE_STORAGE_KEY,
      JSON.stringify({
        version: 99,
        items: [],
        outfits: [],
        locations: [],
        synced_at: '2026-12-06T03:15:00.000Z',
      })
    );
    expect(loadWardrobeCache({ storage })).toBeNull();

    // 3. Invalid timestamp
    storage.setItem(
      LIVE_CACHE_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        items: [],
        outfits: [],
        locations: [],
        synced_at: 'not-a-date',
      })
    );
    expect(loadWardrobeCache({ storage })).toBeNull();

    // 4. Corrupted item record inside items array
    storage.setItem(
      LIVE_CACHE_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        items: [{ bad: true }],
        outfits: [],
        locations: [],
        synced_at: '2026-12-06T03:15:00.000Z',
      })
    );
    expect(loadWardrobeCache({ storage })).toBeNull();

    // 5. Throwing storage (e.g., QuotaExceededError / private browsing)
    const throwingStorage: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    expect(
      saveWardrobeCache(
        { items: [], outfits: [], locations: [] },
        throwingStorage
      )
    ).toBeNull();
    expect(loadWardrobeCache({ storage: throwingStorage })).toBeNull();
    expect(() => clearWardrobeCache(throwingStorage)).not.toThrow();
  });

  it('formats synced_at ISO timestamps into YYYY/MM/DD HH:mm and returns empty string for invalid inputs', () => {
    const formatted = formatSyncedAt('2026-12-06T03:05:00.000Z');
    expect(formatted).toMatch(/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}$/);
    expect(formatSyncedAt('')).toBe('');
    expect(formatSyncedAt(undefined)).toBe('');
    expect(formatSyncedAt('invalid-date')).toBe('');
  });
});

describe('Step 4 Offline Read-Only UI Guards & Cache Status Rendering', () => {
  it('disables mutating buttons in ClosetView and ItemFormModal while offline read-only, and renders cache status in SettingsView', () => {
    const closetOfflineHtml = renderToStaticMarkup(
      <ClosetView
        items={INITIAL_DEMO_ITEMS}
        locations={INITIAL_DEMO_LOCATIONS}
        needsConnectionSetup={false}
        isOfflineReadOnly={true}
        onOpenCreateItem={vi.fn()}
        onOpenEditItem={vi.fn()}
        onBatchMove={vi.fn()}
        onEnableDemoMode={vi.fn()}
        onOpenSettingsTab={vi.fn()}
      />
    );
    expect(closetOfflineHtml).toContain('id="toggle-batch-move-btn"');
    expect(closetOfflineHtml).toMatch(/id="toggle-batch-move-btn"[^>]*disabled/);
    expect(closetOfflineHtml).toMatch(/id="header-add-item-btn"[^>]*disabled/);
    expect(closetOfflineHtml).toMatch(/id="fab-add-item-btn"[^>]*disabled/);

    const modalOfflineHtml = renderToStaticMarkup(
      <ItemFormModal
        mode="edit"
        item={INITIAL_DEMO_ITEMS[0]}
        locations={INITIAL_DEMO_LOCATIONS}
        allItems={INITIAL_DEMO_ITEMS}
        isOfflineReadOnly={true}
        onSave={vi.fn()}
        onArchive={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(modalOfflineHtml).toContain('オフライン閲覧モード');
    expect(modalOfflineHtml).toMatch(/id="item-modal-save-btn"[^>]*disabled/);
    expect(modalOfflineHtml).toMatch(/id="request-archive-item-btn"[^>]*disabled/);

    const settingsHtml = renderToStaticMarkup(
      <SettingsView
        webAppUrl="https://script.google.com/macros/s/demo/exec"
        passcode="secret"
        savedSnapshot={{
          url: 'https://script.google.com/macros/s/demo/exec',
          passcode: 'secret',
        }}
        demoMode={false}
        demoItemCount={0}
        demoLocationCount={0}
        isOfflineReadOnly={true}
        lastSyncedAt="2026-12-06T03:05:00.000Z"
        cachedItemCount={12}
        onClearLiveCache={vi.fn()}
        onChangeWebAppUrl={vi.fn()}
        onChangePasscode={vi.fn()}
        onSaveConnectionSettings={() => true}
        onClearConnectionSettings={vi.fn()}
        onToggleDemoMode={vi.fn()}
        onResetDemoData={vi.fn()}
        onSwitchToLiveAndSync={vi.fn()}
      />
    );
    expect(settingsHtml).toContain('オフライン閲覧キャッシュ');
    expect(settingsHtml).toContain('12 件保持');
    expect(settingsHtml).toContain('id="clear-live-cache-btn"');
    expect(settingsHtml).toMatch(/id="ping-test-btn"[^>]*disabled/);
  });
});
