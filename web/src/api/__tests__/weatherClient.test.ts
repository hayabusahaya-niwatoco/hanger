import { describe, expect, it, vi } from 'vitest';
import {
  buildActiveWeatherPayload,
  buildOpenMeteoForecastUrl,
  DEFAULT_WEATHER_LOCATION,
  fetchTodayWeather,
  fetchTodayWeatherWithFallback,
  loadSavedManualWeather,
  loadSavedWeatherLocation,
  mapWmoWeatherCode,
  parseOpenMeteoForecastResponse,
  requestBrowserGeolocation,
  saveManualWeather,
  saveWeatherLocation,
  WEATHER_CITY_PRESETS,
  WeatherClientError,
  type StorageLike,
} from '../weatherClient.ts';

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, val) => {
      store.set(key, val);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

describe('web/src/api/weatherClient.ts', () => {
  it('defaults to Kitakyushu (33.8834, 130.8751) and persists city & manual weather preferences in localStorage', () => {
    const storage = createMemoryStorage();
    const initialLoc = loadSavedWeatherLocation(storage);
    expect(initialLoc).toEqual({
      id: 'kitakyushu',
      name: '北九州',
      latitude: 33.8834,
      longitude: 130.8751,
    });

    const tokyo = WEATHER_CITY_PRESETS.find((c) => c.id === 'tokyo')!;
    saveWeatherLocation(tokyo, storage);
    expect(loadSavedWeatherLocation(storage)).toEqual(tokyo);

    const initialManual = loadSavedManualWeather(storage);
    expect(initialManual.enabled).toBe(false);

    saveManualWeather(
      {
        enabled: true,
        tempMaxC: 12,
        tempMinC: 4,
        precipProbMax: 80,
        weatherLabel: '雨',
      },
      storage
    );
    expect(loadSavedManualWeather(storage)).toEqual({
      enabled: true,
      tempMaxC: 12,
      tempMinC: 4,
      precipProbMax: 80,
      weatherLabel: '雨',
    });
  });

  it('includes existing presets and Naha, Okayama, Matsue with valid coordinates and unique IDs', () => {
    expect(WEATHER_CITY_PRESETS[0]).toEqual(DEFAULT_WEATHER_LOCATION);

    const ids = WEATHER_CITY_PRESETS.map((c) => c.id);
    expect(new Set(ids).size).toBe(WEATHER_CITY_PRESETS.length);

    for (const preset of WEATHER_CITY_PRESETS) {
      expect(preset.name.trim().length).toBeGreaterThan(0);
      expect(Number.isFinite(preset.latitude)).toBe(true);
      expect(preset.latitude).toBeGreaterThanOrEqual(-90);
      expect(preset.latitude).toBeLessThanOrEqual(90);
      expect(Number.isFinite(preset.longitude)).toBe(true);
      expect(preset.longitude).toBeGreaterThanOrEqual(-180);
      expect(preset.longitude).toBeLessThanOrEqual(180);
    }

    expect(WEATHER_CITY_PRESETS).toEqual(
      expect.arrayContaining([
        { id: 'kitakyushu', name: '北九州', latitude: 33.8834, longitude: 130.8751 },
        { id: 'fukuoka', name: '福岡', latitude: 33.5902, longitude: 130.4017 },
        { id: 'osaka', name: '大阪', latitude: 34.6937, longitude: 135.5023 },
        { id: 'nagoya', name: '名古屋', latitude: 35.1815, longitude: 136.9066 },
        { id: 'tokyo', name: '東京', latitude: 35.6762, longitude: 139.6503 },
        { id: 'sendai', name: '仙台', latitude: 38.2682, longitude: 140.8694 },
        { id: 'sapporo', name: '札幌', latitude: 43.0618, longitude: 141.3545 },
        { id: 'naha', name: '沖縄（那覇）', latitude: 26.2124, longitude: 127.6809 },
        { id: 'okayama', name: '岡山', latitude: 34.6551, longitude: 133.9195 },
        { id: 'matsue', name: '松江', latitude: 35.4681, longitude: 133.0484 },
      ])
    );
  });

  it('maps WMO weather codes to clean Japanese labels and categories', () => {
    expect(mapWmoWeatherCode(0)).toEqual({
      code: 0,
      label: '快晴',
      category: 'clear',
    });
    expect(mapWmoWeatherCode(2)).toEqual({
      code: 2,
      label: '晴れ時々曇り',
      category: 'cloudy',
    });
    expect(mapWmoWeatherCode(61)).toEqual({
      code: 61,
      label: '小雨',
      category: 'rain',
    });
    expect(mapWmoWeatherCode(73)).toEqual({
      code: 73,
      label: '雪',
      category: 'snow',
    });
    expect(mapWmoWeatherCode(95)).toEqual({
      code: 95,
      label: '雷雨',
      category: 'thunder',
    });
    expect(mapWmoWeatherCode(undefined)).toEqual({
      code: -1,
      label: '天気情報なし',
      category: 'cloudy',
    });
  });

  it('builds Open-Meteo forecast URL and parses daily max/min temp, precipitation probability, and weather_code', async () => {
    const url = buildOpenMeteoForecastUrl(33.8834, 130.8751);
    expect(url).toContain('https://api.open-meteo.com/v1/forecast?');
    expect(url).toContain('latitude=33.8834');
    expect(url).toContain('longitude=130.8751');
    expect(url).toContain('temperature_2m_max');
    expect(url).toContain('precipitation_probability_max');

    const mockOpenMeteoResponse = {
      latitude: 33.88,
      longitude: 130.88,
      daily: {
        time: ['2026-12-06'],
        weather_code: [61],
        temperature_2m_max: [15.64],
        temperature_2m_min: [7.32],
        precipitation_probability_max: [70],
      },
    };

    const fetchMock = vi.fn(
      async (): Promise<Response> =>
        new Response(JSON.stringify(mockOpenMeteoResponse), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
    );

    const snapshot = await fetchTodayWeather(DEFAULT_WEATHER_LOCATION, {
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(snapshot).toMatchObject({
      locationName: '北九州',
      date: '2026-12-06',
      tempMaxC: 15.6,
      tempMinC: 7.3,
      precipProbMax: 70,
      weatherCode: 61,
      weatherLabel: '小雨',
      category: 'rain',
    });

    // Active payload switches cleanly between live snapshot and manual override
    expect(
      buildActiveWeatherPayload(snapshot, {
        enabled: false,
        tempMaxC: 25,
        tempMinC: 18,
        precipProbMax: 0,
        weatherLabel: '快晴',
      })
    ).toMatchObject({
      location_name: '北九州',
      temp_max_c: 15.6,
      temp_min_c: 7.3,
      precip_prob_max: 70,
      weather_label: '小雨',
      is_manual: false,
    });

    expect(
      buildActiveWeatherPayload(snapshot, {
        enabled: true,
        tempMaxC: 9,
        tempMinC: 14, // intentionally inverted to verify auto min/max ordering
        precipProbMax: 90,
        weatherLabel: '雨',
      })
    ).toMatchObject({
      location_name: '北九州（手動設定）',
      temp_max_c: 14,
      temp_min_c: 9,
      precip_prob_max: 90,
      weather_label: '雨',
      is_manual: true,
    });
  });

  it('gracefully falls back when Open-Meteo is offline, blocked, or returns malformed data', async () => {
    expect(() =>
      parseOpenMeteoForecastResponse({ daily: {} }, DEFAULT_WEATHER_LOCATION)
    ).toThrow(WeatherClientError);

    const failingFetch = vi.fn(async (): Promise<Response> => {
      throw new TypeError('Failed to fetch');
    });

    const fallbackRes = await fetchTodayWeatherWithFallback(
      DEFAULT_WEATHER_LOCATION,
      {
        fetchImpl: failingFetch as unknown as typeof fetch,
      }
    );

    expect(fallbackRes.isFallback).toBe(true);
    expect(fallbackRes.errorMessage).toContain('Open-Meteo');
    expect(fallbackRes.snapshot.locationName).toBe('北九州');
    expect(typeof fallbackRes.snapshot.tempMaxC).toBe('number');
    expect(typeof fallbackRes.snapshot.tempMinC).toBe('number');

    const http503Fetch = vi.fn(
      async (): Promise<Response> => new Response('Service Unavailable', { status: 503 })
    );
    const httpFallback = await fetchTodayWeatherWithFallback(
      DEFAULT_WEATHER_LOCATION,
      {
        fetchImpl: http503Fetch as unknown as typeof fetch,
      }
    );
    expect(httpFallback.isFallback).toBe(true);
    expect(httpFallback.errorMessage).toContain('503');
  });

  it('resolves browser geolocation coordinates or rejects with a clear Japanese message when denied', async () => {
    const mockSuccessGeo = {
      getCurrentPosition: (success: PositionCallback) => {
        success({
          coords: {
            latitude: 35.681236,
            longitude: 139.767125,
          },
        } as GeolocationPosition);
      },
    } as unknown as Geolocation;

    const geoLoc = await requestBrowserGeolocation(mockSuccessGeo);
    expect(geoLoc).toEqual({
      id: 'geolocation',
      name: '現在地 (35.68, 139.77)',
      latitude: 35.6812,
      longitude: 139.7671,
    });

    const mockDeniedGeo = {
      getCurrentPosition: (_s: PositionCallback, error?: PositionErrorCallback) => {
        error?.({ code: 1 } as GeolocationPositionError);
      },
    } as unknown as Geolocation;

    await expect(requestBrowserGeolocation(mockDeniedGeo)).rejects.toThrow(
      '許可されませんでした'
    );
  });
});
