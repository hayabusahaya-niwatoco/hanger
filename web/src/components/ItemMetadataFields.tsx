import { useMemo, useState } from 'react';
import {
  CATEGORY_OPTIONS,
  COLOR_OPTIONS,
  getColorMeta,
  SEASON_OPTIONS,
  STORAGE_TYPE_META,
  STORAGE_TYPE_ORDER,
} from '../constants/wardrobe.ts';
import type { Item, Location } from '../types/models.ts';
import { parseCsvTokens } from '../utils/closetFilter.ts';
import type { ItemFormDraft } from '../utils/modalGuard.ts';
import { getSuggestedBoxNames } from '../utils/storageMap.ts';

export interface ItemMetadataFieldsProps {
  draft: ItemFormDraft;
  onChangeDraft: (updater: (prev: ItemFormDraft) => ItemFormDraft) => void;
  locations: readonly Location[];
  allItems: readonly Item[];
  idPrefix: string;
  disabled?: boolean;
}

export function ItemMetadataFields({
  draft,
  onChangeDraft,
  locations,
  allItems,
  idPrefix,
  disabled = false,
}: ItemMetadataFieldsProps) {
  const [customColorInput, setCustomColorInput] = useState('');

  const activeCategoryOption = useMemo(
    () => CATEGORY_OPTIONS.find((c) => c.value === draft.category) ?? null,
    [draft.category]
  );

  const suggestedBoxes = useMemo(
    () => getSuggestedBoxNames(draft.storage_type, locations, allItems),
    [draft.storage_type, locations, allItems]
  );

  const customColors = useMemo(
    () =>
      draft.colors.filter(
        (c) => !COLOR_OPTIONS.some((opt) => opt.value === c.toLowerCase())
      ),
    [draft.colors]
  );

  const toggleColor = (colorValue: string) => {
    if (disabled) return;
    onChangeDraft((prev) => {
      const lower = colorValue.toLowerCase();
      const exists = prev.colors.some((c) => c.toLowerCase() === lower);
      const nextColors = exists
        ? prev.colors.filter((c) => c.toLowerCase() !== lower)
        : [...prev.colors, colorValue];
      return { ...prev, colors: nextColors };
    });
  };

  const handleAddCustomColor = () => {
    if (disabled) return;
    const tokens = parseCsvTokens(customColorInput);
    if (tokens.length === 0) return;
    onChangeDraft((prev) => {
      const merged = [...prev.colors];
      for (const t of tokens) {
        if (!merged.some((c) => c.toLowerCase() === t.toLowerCase())) {
          merged.push(t);
        }
      }
      return { ...prev, colors: merged };
    });
    setCustomColorInput('');
  };

  const toggleSeason = (seasonValue: string) => {
    if (disabled) return;
    onChangeDraft((prev) => {
      const exists = prev.seasons.includes(seasonValue);
      const nextSeasons = exists
        ? prev.seasons.filter((s) => s !== seasonValue)
        : [...prev.seasons, seasonValue];
      return { ...prev, seasons: nextSeasons };
    });
  };

  const handleToggleAllSeasons = () => {
    if (disabled) return;
    const allValues = SEASON_OPTIONS.map((s) => s.value);
    const hasAll = allValues.every((v) => draft.seasons.includes(v));
    onChangeDraft((prev) => ({
      ...prev,
      seasons: hasAll ? [] : allValues,
    }));
  };

  return (
    <div className="metadata-fields-stack">
      {/* アイテム名 */}
      <div className="field-group">
        <label htmlFor={`${idPrefix}-name-input`} className="field-label">
          アイテム名 <span className="required-mark">*</span>
        </label>
        <input
          id={`${idPrefix}-name-input`}
          type="text"
          className="text-input"
          placeholder="例: オックスフォード ボタンダウン白シャツ"
          value={draft.name}
          onChange={(e) =>
            onChangeDraft((prev) => ({ ...prev, name: e.target.value }))
          }
          disabled={disabled}
          required
        />
      </div>

      {/* 大カテゴリ（1タップチップ） */}
      <div className="field-group">
        <span className="field-label">大カテゴリ（1タップ選択）</span>
        <div className="chip-wrap-row" role="group" aria-label="大カテゴリ">
          {CATEGORY_OPTIONS.map((cat) => {
            const active = draft.category === cat.value;
            return (
              <button
                key={cat.value}
                id={`${idPrefix}-cat-${cat.value}`}
                type="button"
                className={`chip ${active ? 'is-selected' : ''}`}
                aria-pressed={active}
                onClick={() =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    category: cat.value,
                    sub_category:
                      prev.category === cat.value ? prev.sub_category : '',
                  }))
                }
                disabled={disabled}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 小カテゴリ（1タップチップ＋自由入力） */}
      <div className="field-group">
        <label htmlFor={`${idPrefix}-subcategory-input`} className="field-label">
          小カテゴリ
        </label>
        {activeCategoryOption && activeCategoryOption.subCategories.length > 0 && (
          <div className="quick-suggestion-row">
            {activeCategoryOption.subCategories.map((sub) => {
              const active = draft.sub_category === sub.value;
              return (
                <button
                  key={sub.value}
                  type="button"
                  className={`chip chip-sm ${active ? 'is-selected' : ''}`}
                  aria-pressed={active}
                  onClick={() =>
                    onChangeDraft((prev) => ({
                      ...prev,
                      sub_category: active ? '' : sub.value,
                    }))
                  }
                  disabled={disabled}
                >
                  {sub.label}
                </button>
              );
            })}
          </div>
        )}
        <input
          id={`${idPrefix}-subcategory-input`}
          type="text"
          className="text-input text-input-compact"
          placeholder="上のチップをタップ、または直接入力（例: shirt, knit）"
          value={draft.sub_category}
          onChange={(e) =>
            onChangeDraft((prev) => ({ ...prev, sub_category: e.target.value }))
          }
          disabled={disabled}
        />
      </div>

      {/* カラー（1タップ複数選択） */}
      <div className="field-group">
        <span className="field-label">カラー（複数選択可）</span>
        <div className="color-picker-grid">
          {COLOR_OPTIONS.map((col) => {
            const selected = draft.colors.some(
              (c) => c.toLowerCase() === col.value
            );
            return (
              <button
                key={col.value}
                type="button"
                className={`chip chip-color ${selected ? 'is-selected' : ''}`}
                onClick={() => toggleColor(col.value)}
                aria-pressed={selected}
                disabled={disabled}
              >
                <span
                  className="swatch-dot"
                  style={{
                    backgroundColor: col.hex,
                    borderColor: col.borderHex ?? 'rgba(0,0,0,0.14)',
                  }}
                />
                <span>{col.label}</span>
              </button>
            );
          })}
          {customColors.map((customCol) => {
            const meta = getColorMeta(customCol);
            return (
              <button
                key={customCol}
                type="button"
                className="chip chip-color is-selected"
                onClick={() => toggleColor(customCol)}
                aria-pressed={true}
                disabled={disabled}
              >
                <span
                  className="swatch-dot"
                  style={{ backgroundColor: meta.hex }}
                />
                <span>{meta.label} ×</span>
              </button>
            );
          })}
        </div>
        <div className="inline-input-row">
          <input
            id={`${idPrefix}-custom-color-input`}
            type="text"
            className="text-input text-input-compact"
            placeholder="その他の色を追加（例: burgundy, ivory）"
            value={customColorInput}
            onChange={(e) => setCustomColorInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddCustomColor();
              }
            }}
            disabled={disabled}
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleAddCustomColor}
            disabled={disabled || !customColorInput.trim()}
          >
            色を追加
          </button>
        </div>
      </div>

      {/* 季節 */}
      <div className="field-group">
        <div className="field-label-row">
          <span className="field-label">着用シーズン</span>
          <button
            type="button"
            className="btn-inline-link"
            onClick={handleToggleAllSeasons}
            disabled={disabled}
          >
            オールシーズン切替
          </button>
        </div>
        <div className="chip-wrap-row">
          {SEASON_OPTIONS.map((season) => {
            const selected = draft.seasons.includes(season.value);
            return (
              <button
                key={season.value}
                type="button"
                className={`chip ${selected ? 'is-selected' : ''}`}
                onClick={() => toggleSeason(season.value)}
                aria-pressed={selected}
                disabled={disabled}
              >
                {season.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 保管形態 & 収納場所 */}
      <div className="storage-form-section">
        <div className="field-group">
          <span className="field-label">保管形態 (`storage_type`)</span>
          <div
            className="segmented-control"
            role="radiogroup"
            aria-label="保管形態"
          >
            {STORAGE_TYPE_ORDER.map((st) => {
              const meta = STORAGE_TYPE_META[st];
              const active = draft.storage_type === st;
              return (
                <button
                  key={st}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`segmented-btn ${active ? 'is-active' : ''}`}
                  onClick={() =>
                    onChangeDraft((prev) => ({ ...prev, storage_type: st }))
                  }
                  disabled={disabled}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="field-group">
          <label
            htmlFor={`${idPrefix}-storage-box-input`}
            className="field-label"
          >
            収納場所・ボックス名 (`storage_box`)
          </label>
          <input
            id={`${idPrefix}-storage-box-input`}
            type="text"
            className="text-input"
            list={`${idPrefix}-storage-box-datalist`}
            placeholder="既存の場所をタップするか、場所名を入力（例: メインクローゼット左）"
            value={draft.storage_box}
            onChange={(e) =>
              onChangeDraft((prev) => ({
                ...prev,
                storage_box: e.target.value,
              }))
            }
            disabled={disabled}
          />
          <datalist id={`${idPrefix}-storage-box-datalist`}>
            {suggestedBoxes.map((boxName) => (
              <option key={boxName} value={boxName} />
            ))}
          </datalist>
          {suggestedBoxes.length > 0 && (
            <div className="quick-suggestion-row">
              {suggestedBoxes.map((boxName) => {
                const selected = draft.storage_box.trim() === boxName;
                return (
                  <button
                    key={boxName}
                    type="button"
                    className={`chip chip-sm ${selected ? 'is-selected' : ''}`}
                    onClick={() =>
                      onChangeDraft((prev) => ({
                        ...prev,
                        storage_box: selected ? '' : boxName,
                      }))
                    }
                    disabled={disabled}
                  >
                    {boxName}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ブランド & サイズ */}
      <div className="field-row-2col">
        <div className="field-group">
          <label htmlFor={`${idPrefix}-brand-input`} className="field-label">
            ブランド
          </label>
          <input
            id={`${idPrefix}-brand-input`}
            type="text"
            className="text-input"
            placeholder="例: UNIQLO, MUJI, AURALEE"
            value={draft.brand}
            onChange={(e) =>
              onChangeDraft((prev) => ({ ...prev, brand: e.target.value }))
            }
            disabled={disabled}
          />
        </div>

        <div className="field-group">
          <label htmlFor={`${idPrefix}-size-input`} className="field-label">
            表記サイズ
          </label>
          <input
            id={`${idPrefix}-size-input`}
            type="text"
            className="text-input"
            placeholder="例: M, L, 30, 27.0cm"
            value={draft.size_label}
            onChange={(e) =>
              onChangeDraft((prev) => ({ ...prev, size_label: e.target.value }))
            }
            disabled={disabled}
          />
        </div>
      </div>

      {/* 実寸 & 素材メモ */}
      <div className="field-row-2col">
        <div className="field-group">
          <label
            htmlFor={`${idPrefix}-measurements-input`}
            className="field-label"
          >
            実寸メモ
          </label>
          <textarea
            id={`${idPrefix}-measurements-input`}
            className="textarea-input"
            rows={2}
            placeholder="例: 着丈72 身幅56 肩幅48"
            value={draft.measurements_memo}
            onChange={(e) =>
              onChangeDraft((prev) => ({
                ...prev,
                measurements_memo: e.target.value,
              }))
            }
            disabled={disabled}
          />
        </div>

        <div className="field-group">
          <label htmlFor={`${idPrefix}-material-input`} className="field-label">
            素材・お手入れメモ
          </label>
          <textarea
            id={`${idPrefix}-material-input`}
            className="textarea-input"
            rows={2}
            placeholder="例: 綿100%・ネット使用洗濯機可"
            value={draft.material_memo}
            onChange={(e) =>
              onChangeDraft((prev) => ({
                ...prev,
                material_memo: e.target.value,
              }))
            }
            disabled={disabled}
          />
        </div>
      </div>
    </div>
  );
}
