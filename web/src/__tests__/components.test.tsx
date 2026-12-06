import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import App from '../App.tsx';
import { ClosetView } from '../components/ClosetView.tsx';
import { GarmentThumbnail } from '../components/GarmentThumbnail.tsx';
import { ItemFormModal } from '../components/ItemFormModal.tsx';
import { LocationFormModal } from '../components/LocationFormModal.tsx';
import { SettingsView } from '../components/SettingsView.tsx';
import { StorageMapView } from '../components/StorageMapView.tsx';
import { INITIAL_DEMO_ITEMS, INITIAL_DEMO_LOCATIONS } from '../data/demoData.ts';

describe('Step 1 React UI components rendering', () => {
  it('renders Drive thumbnail (=w600) when thumbFileId exists and SVG placeholder otherwise', () => {
    const withDriveThumb = renderToStaticMarkup(
      <GarmentThumbnail
        name="白シャツ"
        category="tops"
        subCategory="shirt"
        colors="white"
        thumbFileId="driveThumbId999"
      />
    );
    expect(withDriveThumb).toContain(
      'https://lh3.googleusercontent.com/d/driveThumbId999=w600'
    );

    const withPlaceholder = renderToStaticMarkup(
      <GarmentThumbnail
        name="ネイビーブレザー"
        category="outerwear"
        subCategory="jacket"
        colors="navy"
      />
    );
    expect(withPlaceholder).toContain('<svg');
    expect(withPlaceholder).toContain('プレースホルダー画像');
  });

  it('renders App shell in Demo Mode with 5 navigation tabs (including 登録・取込 and コーデ・診断), sync button, and closet items', () => {
    const html = renderToStaticMarkup(<App />);
    expect(html).toContain('HANGER');
    expect(html).toContain('クローゼット');
    expect(html).toContain('収納マップ');
    expect(html).toContain('登録・取込');
    expect(html).toContain('コーデ・診断');
    expect(html).toContain('設定');
    expect(html).toContain('同期');
    expect(html).toContain('衣替え・一括移動');
    // Active demo item is shown, archived demo item is hidden by default
    expect(html).toContain('オックスフォード ボタンダウン白シャツ');
    expect(html).not.toContain('ヴィンテージスリム チノトラウザーズ（手放し済）');
  });

  it('renders ClosetView filter chips and StorageMapView 3 storage sections', () => {
    const closetHtml = renderToStaticMarkup(
      <ClosetView
        items={INITIAL_DEMO_ITEMS}
        locations={INITIAL_DEMO_LOCATIONS}
        needsConnectionSetup={false}
        onOpenCreateItem={vi.fn()}
        onOpenEditItem={vi.fn()}
        onBatchMove={vi.fn()}
        onEnableDemoMode={vi.fn()}
        onOpenSettingsTab={vi.fn()}
      />
    );
    expect(closetHtml).toContain('トップス');
    expect(closetHtml).toContain('ネイビー');
    expect(closetHtml).toContain('衣替えクリアケース');
    expect(closetHtml).toContain('アーカイブ済みを表示');

    const storageHtml = renderToStaticMarkup(
      <StorageMapView
        items={INITIAL_DEMO_ITEMS}
        locations={INITIAL_DEMO_LOCATIONS}
        needsConnectionSetup={false}
        onOpenCreateLocation={vi.fn()}
        onOpenEditLocation={vi.fn()}
        onOpenCreateItemInBox={vi.fn()}
        onOpenEditItem={vi.fn()}
        onEnableDemoMode={vi.fn()}
        onOpenSettingsTab={vi.fn()}
      />
    );
    expect(storageHtml).toContain('ハンガー');
    expect(storageHtml).toContain('衣装ケース');
    expect(storageHtml).toContain('衣替えクリアケース');
    expect(storageHtml).toContain('メインクローゼット左');
    expect(storageHtml).toContain('ベッド下クリアケースA（冬物）');
    expect(storageHtml).toContain('未設定');
  });

  it('renders ItemFormModal, LocationFormModal, and SettingsView (preserving Step 0 Ping inputs)', () => {
    const itemModalHtml = renderToStaticMarkup(
      <ItemFormModal
        mode="edit"
        item={INITIAL_DEMO_ITEMS[0]}
        locations={INITIAL_DEMO_LOCATIONS}
        allItems={INITIAL_DEMO_ITEMS}
        onSave={vi.fn()}
        onArchive={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(itemModalHtml).toContain('role="dialog"');
    expect(itemModalHtml).toContain('aria-modal="true"');
    expect(itemModalHtml).toContain('アイテム詳細・編集');
    expect(itemModalHtml).toContain('手放す（アーカイブ）');

    const locModalHtml = renderToStaticMarkup(
      <LocationFormModal
        mode="edit"
        location={INITIAL_DEMO_LOCATIONS[0]}
        onSave={vi.fn()}
        onDelete={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(locModalHtml).toContain('収納場所・ボックスを編集');
    expect(locModalHtml).toContain('この場所を削除');

    const settingsHtml = renderToStaticMarkup(
      <SettingsView
        webAppUrl=""
        passcode=""
        savedSnapshot={{ url: '', passcode: '' }}
        demoMode={true}
        demoItemCount={18}
        demoLocationCount={8}
        onChangeWebAppUrl={vi.fn()}
        onChangePasscode={vi.fn()}
        onSaveConnectionSettings={() => true}
        onClearConnectionSettings={vi.fn()}
        onToggleDemoMode={vi.fn()}
        onResetDemoData={vi.fn()}
        onSwitchToLiveAndSync={vi.fn()}
      />
    );
    expect(settingsHtml).toContain('デモデータモード');
    expect(settingsHtml).toContain('id="demo-mode-switch"');
    expect(settingsHtml).toContain('id="gas-url-input"');
    expect(settingsHtml).toContain('id="gas-passcode-input"');
    expect(settingsHtml).toContain('id="ping-test-btn"');
    expect(settingsHtml).toContain('接続テスト (Ping)');
  });
});
