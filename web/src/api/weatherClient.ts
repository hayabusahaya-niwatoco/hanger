import type { WeatherSummaryPayload } from '../types/models.ts';

export const OPEN_METEO_FORECAST_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';

export const WEATHER_STORAGE_KEYS = {
  LOCATION: 'hanger.weather.location.v1',
  MANUAL_OVERRIDE: 'hanger.weather.manualOverride.v1',
} as const;

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
}

export type WeatherConditionCategory =
  | 'clear'
  | 'cloudy'
  | 'fog'
  | 'rain'
  | 'snow'
  | 'thunder';

export interface WeatherLocationPref {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
}

export const DEFAULT_WEATHER_LOCATION: WeatherLocationPref = {
  id: 'kitakyushu',
  name: '北九州',
  latitude: 33.8834,
  longitude: 130.8751,
};

export const WEATHER_CITY_PRESETS: readonly WeatherLocationPref[] = [
  DEFAULT_WEATHER_LOCATION,
  {
    id: 'naha',
    name: '沖縄（那覇）',
    latitude: 26.2124,
    longitude: 127.6809,
  },
  {
    id: 'fukuoka',
    name: '福岡',
    latitude: 33.5902,
    longitude: 130.4017,
  },
  {
    id: 'okayama',
    name: '岡山',
    latitude: 34.6551,
    longitude: 133.9195,
  },
  {
    id: 'matsue',
    name: '松江',
    latitude: 35.4681,
    longitude: 133.0484,
  },
  {
    id: 'osaka',
    name: '大阪',
    latitude: 34.6937,
    longitude: 135.5023,
  },
  {
    id: 'nagoya',
    name: '名古屋',
    latitude: 35.1815,
    longitude: 136.9066,
  },
  {
    id: 'tokyo',
    name: '東京',
    latitude: 35.6762,
    longitude: 139.6503,
  },
  {
    id: 'sendai',
    name: '仙台',
    latitude: 38.2682,
    longitude: 140.8694,
  },
  {
    id: 'sapporo',
    name: '札幌',
    latitude: 43.0618,
    longitude: 141.3545,
  },
] as const;

export interface WeatherSnapshot {
  locationName: string;
  latitude: number;
  longitude: number;
  date: string;
  tempMaxC: number;
  tempMinC: number;
  precipProbMax: number;
  weatherCode: number;
  weatherLabel: string;
  category: WeatherConditionCategory;
  fetchedAt: string;
}

export interface ManualWeatherOverride {
  enabled: boolean;
  tempMaxC: number;
  tempMinC: number;
  precipProbMax: number;
  weatherLabel: string;
}

export const DEFAULT_MANUAL_WEATHER_OVERRIDE: ManualWeatherOverride = {
  enabled: false,
  tempMaxC: 16,
  tempMinC: 8,
  precipProbMax: 20,
  weatherLabel: '晴れ時々曇り',
};

export const MANUAL_WEATHER_CONDITION_OPTIONS: readonly string[] = [
  '快晴',
  '晴れ',
  '晴れ時々曇り',
  '曇り',
  '小雨',
  '雨',
  '雪',
] as const;

export class WeatherClientError extends Error {
  public readonly code: 'NETWORK_ERROR' | 'HTTP_ERROR' | 'PARSE_ERROR';

  constructor(
    code: 'NETWORK_ERROR' | 'HTTP_ERROR' | 'PARSE_ERROR',
    message: string
  ) {
    super(message);
    this.name = 'WeatherClientError';
    this.code = code;
  }
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // ignore private browsing / node environment
  }
  return null;
}

/**
 * WMO Weather interpretation codes (WW) を日本語ラベルと天候区分にマッピングする純粋関数
 */
export function mapWmoWeatherCode(rawCode: number | null | undefined): {
  code: number;
  label: string;
  category: WeatherConditionCategory;
} {
  if (typeof rawCode !== 'number' || !Number.isFinite(rawCode)) {
    return { code: -1, label: '天気情報なし', category: 'cloudy' };
  }
  const code = Math.round(rawCode);

  switch (code) {
    case 0:
      return { code, label: '快晴', category: 'clear' };
    case 1:
      return { code, label: '晴れ', category: 'clear' };
    case 2:
      return { code, label: '晴れ時々曇り', category: 'cloudy' };
    case 3:
      return { code, label: '曇り', category: 'cloudy' };
    case 45:
    case 48:
      return { code, label: '霧', category: 'fog' };
    case 51:
    case 53:
    case 55:
    case 56:
    case 57:
      return { code, label: '霧雨', category: 'rain' };
    case 61:
      return { code, label: '小雨', category: 'rain' };
    case 63:
      return { code, label: '雨', category: 'rain' };
    case 65:
      return { code, label: '大雨', category: 'rain' };
    case 66:
    case 67:
      return { code, label: 'みぞれ・着氷性の雨', category: 'rain' };
    case 71:
    case 73:
    case 75:
    case 77:
      return { code, label: '雪', category: 'snow' };
    case 80:
    case 81:
    case 82:
      return { code, label: 'にわか雨', category: 'rain' };
    case 85:
    case 86:
      return { code, label: 'にわか雪', category: 'snow' };
    case 95:
    case 96:
    case 99:
      return { code, label: '雷雨', category: 'thunder' };
    default:
      return { code, label: '天気情報なし', category: 'cloudy' };
  }
}

/**
 * Open-Meteo Forecast API のリクエスト URL を構築する純粋関数
 */
export function buildOpenMeteoForecastUrl(
  latitude: number,
  longitude: number
): string {
  const lat = Number.isFinite(latitude) ? latitude : DEFAULT_WEATHER_LOCATION.latitude;
  const lon = Number.isFinite(longitude) ? longitude : DEFAULT_WEATHER_LOCATION.longitude;

  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    daily:
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone: 'Asia/Tokyo',
    forecast_days: '1',
  });

  return `${OPEN_METEO_FORECAST_ENDPOINT}?${params.toString()}`;
}

/**
 * Open-Meteo JSON レスポンスを検証・パースして `WeatherSnapshot` を生成する純粋関数
 */
export function parseOpenMeteoForecastResponse(
  raw: unknown,
  location: WeatherLocationPref,
  nowIso = new Date().toISOString()
): WeatherSnapshot {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new WeatherClientError(
      'PARSE_ERROR',
      'Open-Meteo からの応答形式が不正です。'
    );
  }

  const record = raw as Record<string, unknown>;
  const daily = record.daily;
  if (!daily || typeof daily !== 'object' || Array.isArray(daily)) {
    throw new WeatherClientError(
      'PARSE_ERROR',
      'Open-Meteo 応答に daily データが含まれていません。'
    );
  }

  const d = daily as Record<string, unknown>;
  const maxArr = Array.isArray(d.temperature_2m_max) ? d.temperature_2m_max : [];
  const minArr = Array.isArray(d.temperature_2m_min) ? d.temperature_2m_min : [];
  const precipArr = Array.isArray(d.precipitation_probability_max)
    ? d.precipitation_probability_max
    : [];
  const codeArr = Array.isArray(d.weather_code)
    ? d.weather_code
    : Array.isArray(d.weathercode)
      ? d.weathercode
      : [];
  const timeArr = Array.isArray(d.time) ? d.time : [];

  const rawMax = Number(maxArr[0]);
  const rawMin = Number(minArr[0]);
  if (!Number.isFinite(rawMax) || !Number.isFinite(rawMin)) {
    throw new WeatherClientError(
      'PARSE_ERROR',
      'Open-Meteo 応答から当日の最高・最低気温を取得できませんでした。'
    );
  }

  const rawPrecip = precipArr.length > 0 && precipArr[0] != null
    ? Number(precipArr[0])
    : 0;
  const precipProbMax = Number.isFinite(rawPrecip)
    ? Math.min(100, Math.max(0, Math.round(rawPrecip)))
    : 0;

  const rawCode =
    codeArr.length > 0 && codeArr[0] != null ? Number(codeArr[0]) : undefined;
  const mapped = mapWmoWeatherCode(rawCode);
  const dateStr =
    typeof timeArr[0] === 'string' && timeArr[0].trim()
      ? timeArr[0].trim()
      : nowIso.slice(0, 10);

  return {
    locationName: location.name,
    latitude: location.latitude,
    longitude: location.longitude,
    date: dateStr,
    tempMaxC: Math.round(rawMax * 10) / 10,
    tempMinC: Math.round(rawMin * 10) / 10,
    precipProbMax,
    weatherCode: mapped.code,
    weatherLabel: mapped.label,
    category: mapped.category,
    fetchedAt: nowIso,
  };
}

/**
 * オフライン・通信ブロック時のフォールバック気象スナップショットを生成する
 */
export function createFallbackWeatherSnapshot(
  location: WeatherLocationPref = DEFAULT_WEATHER_LOCATION,
  nowIso = new Date().toISOString()
): WeatherSnapshot {
  return {
    locationName: location.name,
    latitude: location.latitude,
    longitude: location.longitude,
    date: nowIso.slice(0, 10),
    tempMaxC: DEFAULT_MANUAL_WEATHER_OVERRIDE.tempMaxC,
    tempMinC: DEFAULT_MANUAL_WEATHER_OVERRIDE.tempMinC,
    precipProbMax: DEFAULT_MANUAL_WEATHER_OVERRIDE.precipProbMax,
    weatherCode: 2,
    weatherLabel: DEFAULT_MANUAL_WEATHER_OVERRIDE.weatherLabel,
    category: 'cloudy',
    fetchedAt: nowIso,
  };
}

/**
 * Open-Meteo API から当日の天気情報を取得する
 */
export async function fetchTodayWeather(
  location: WeatherLocationPref = DEFAULT_WEATHER_LOCATION,
  options?: {
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
  }
): Promise<WeatherSnapshot> {
  const fetchFn = options?.fetchImpl ?? globalThis.fetch;
  const url = buildOpenMeteoForecastUrl(location.latitude, location.longitude);

  let response: Response;
  try {
    response = await fetchFn(url, {
      method: 'GET',
      signal: options?.signal,
    });
  } catch (err) {
    throw new WeatherClientError(
      'NETWORK_ERROR',
      err instanceof Error && err.name === 'AbortError'
        ? '天気情報の取得がキャンセルされました。'
        : '天気API (Open-Meteo) への通信に失敗しました。オフラインまたは接続制限時は手動入力をご利用ください。'
    );
  }

  if (!response.ok) {
    throw new WeatherClientError(
      'HTTP_ERROR',
      `天気API (Open-Meteo) がエラーを返しました (HTTP ${response.status})。`
    );
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new WeatherClientError(
      'PARSE_ERROR',
      '天気API (Open-Meteo) の応答を JSON として読み取れませんでした。'
    );
  }

  return parseOpenMeteoForecastResponse(json, location);
}

/**
 * Open-Meteo API を呼び出し、通信エラーやブロック発生時は例外で画面を止めず
 * 安全なフォールバック値とエラーメッセージを返すラッパー関数
 */
export async function fetchTodayWeatherWithFallback(
  location: WeatherLocationPref = DEFAULT_WEATHER_LOCATION,
  options?: {
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    previousSnapshot?: WeatherSnapshot | null;
  }
): Promise<{
  snapshot: WeatherSnapshot;
  isFallback: boolean;
  errorMessage?: string;
}> {
  try {
    const snapshot = await fetchTodayWeather(location, options);
    return {
      snapshot,
      isFallback: false,
    };
  } catch (err) {
    const fallback =
      options?.previousSnapshot &&
      options.previousSnapshot.locationName === location.name
        ? options.previousSnapshot
        : createFallbackWeatherSnapshot(location);
    return {
      snapshot: fallback,
      isFallback: true,
      errorMessage:
        err instanceof Error
          ? err.message
          : '天気情報の取得に失敗したため、仮の気温を表示しています。手動入力で調整できます。',
    };
  }
}

/**
 * 保存済みの天気ロケーション設定を `localStorage` から読み込む（未保存時は北九州を既定値とする）
 */
export function loadSavedWeatherLocation(
  storage: StorageLike | null = getDefaultStorage()
): WeatherLocationPref {
  if (!storage) return { ...DEFAULT_WEATHER_LOCATION };
  try {
    const raw = storage.getItem(WEATHER_STORAGE_KEYS.LOCATION);
    if (!raw) return { ...DEFAULT_WEATHER_LOCATION };
    const parsed = JSON.parse(raw) as Partial<WeatherLocationPref>;
    if (
      parsed &&
      typeof parsed.id === 'string' &&
      typeof parsed.name === 'string' &&
      typeof parsed.latitude === 'number' &&
      Number.isFinite(parsed.latitude) &&
      parsed.latitude >= -90 &&
      parsed.latitude <= 90 &&
      typeof parsed.longitude === 'number' &&
      Number.isFinite(parsed.longitude) &&
      parsed.longitude >= -180 &&
      parsed.longitude <= 180
    ) {
      return {
        id: parsed.id.trim() || 'custom',
        name: parsed.name.trim() || '指定地点',
        latitude: parsed.latitude,
        longitude: parsed.longitude,
      };
    }
  } catch {
    // fallback to default
  }
  return { ...DEFAULT_WEATHER_LOCATION };
}

/**
 * 天気ロケーション設定を `localStorage` に保存する
 */
export function saveWeatherLocation(
  location: WeatherLocationPref,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(WEATHER_STORAGE_KEYS.LOCATION, JSON.stringify(location));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * 手動気温・降水確率オーバーライド設定を `localStorage` から読み込む
 */
export function loadSavedManualWeather(
  storage: StorageLike | null = getDefaultStorage()
): ManualWeatherOverride {
  if (!storage) return { ...DEFAULT_MANUAL_WEATHER_OVERRIDE };
  try {
    const raw = storage.getItem(WEATHER_STORAGE_KEYS.MANUAL_OVERRIDE);
    if (!raw) return { ...DEFAULT_MANUAL_WEATHER_OVERRIDE };
    const parsed = JSON.parse(raw) as Partial<ManualWeatherOverride>;
    if (parsed && typeof parsed === 'object') {
      const tempMaxC = Number.isFinite(Number(parsed.tempMaxC))
        ? Math.min(50, Math.max(-30, Math.round(Number(parsed.tempMaxC))))
        : DEFAULT_MANUAL_WEATHER_OVERRIDE.tempMaxC;
      const tempMinC = Number.isFinite(Number(parsed.tempMinC))
        ? Math.min(50, Math.max(-30, Math.round(Number(parsed.tempMinC))))
        : DEFAULT_MANUAL_WEATHER_OVERRIDE.tempMinC;
      const precipProbMax = Number.isFinite(Number(parsed.precipProbMax))
        ? Math.min(100, Math.max(0, Math.round(Number(parsed.precipProbMax))))
        : DEFAULT_MANUAL_WEATHER_OVERRIDE.precipProbMax;
      const weatherLabel =
        typeof parsed.weatherLabel === 'string' && parsed.weatherLabel.trim()
          ? parsed.weatherLabel.trim()
          : DEFAULT_MANUAL_WEATHER_OVERRIDE.weatherLabel;
      return {
        enabled: Boolean(parsed.enabled),
        tempMaxC,
        tempMinC,
        precipProbMax,
        weatherLabel,
      };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_MANUAL_WEATHER_OVERRIDE };
}

/**
 * 手動気温・降水確率オーバーライド設定を `localStorage` に保存する
 */
export function saveManualWeather(
  override: ManualWeatherOverride,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(
      WEATHER_STORAGE_KEYS.MANUAL_OVERRIDE,
      JSON.stringify(override)
    );
  } catch {
    // ignore
  }
}

/**
 * ブラウザの Geolocation API で現在地座標を取得する
 */
export function requestBrowserGeolocation(
  geolocationImpl?: Geolocation | null
): Promise<WeatherLocationPref> {
  const geo =
    geolocationImpl !== undefined
      ? geolocationImpl
      : typeof navigator !== 'undefined' && navigator.geolocation
        ? navigator.geolocation
        : null;

  return new Promise((resolve, reject) => {
    if (!geo) {
      reject(
        new Error(
          'お使いのブラウザは現在地取得（Geolocation）に対応していません。都市プリセットまたは手動入力をご利用ください。'
        )
      );
      return;
    }

    geo.getCurrentPosition(
      (pos) => {
        const lat = Math.round(pos.coords.latitude * 10000) / 10000;
        const lon = Math.round(pos.coords.longitude * 10000) / 10000;
        resolve({
          id: 'geolocation',
          name: `現在地 (${lat.toFixed(2)}, ${lon.toFixed(2)})`,
          latitude: lat,
          longitude: lon,
        });
      },
      (geoErr) => {
        if (geoErr && geoErr.code === 1) {
          reject(
            new Error(
              '位置情報の利用が許可されませんでした。都市プリセットを選択するか手動気温入力をご利用ください。'
            )
          );
          return;
        }
        reject(
          new Error(
            '現在地の取得に失敗しました。都市プリセットを選択するか手動気温入力をご利用ください。'
          )
        );
      },
      {
        enableHighAccuracy: false,
        timeout: 8000,
        maximumAge: 10 * 60 * 1000,
      }
    );
  });
}

/**
 * 現在の有効な気象状態（Open-Meteo 取得値または手動上書き値）を GAS API 送信用 `WeatherSummaryPayload` へ変換する
 */
export function buildActiveWeatherPayload(
  snapshot: WeatherSnapshot,
  manual: ManualWeatherOverride
): WeatherSummaryPayload {
  if (manual.enabled) {
    const safeMax = Math.max(manual.tempMaxC, manual.tempMinC);
    const safeMin = Math.min(manual.tempMaxC, manual.tempMinC);
    return {
      location_name: `${snapshot.locationName}（手動設定）`,
      date: snapshot.date,
      temp_max_c: safeMax,
      temp_min_c: safeMin,
      precip_prob_max: manual.precipProbMax,
      weather_label: manual.weatherLabel,
      is_manual: true,
    };
  }

  return {
    location_name: snapshot.locationName,
    date: snapshot.date,
    temp_max_c: snapshot.tempMaxC,
    temp_min_c: snapshot.tempMinC,
    precip_prob_max: snapshot.precipProbMax,
    weather_code: snapshot.weatherCode,
    weather_label: snapshot.weatherLabel,
    is_manual: false,
  };
}
