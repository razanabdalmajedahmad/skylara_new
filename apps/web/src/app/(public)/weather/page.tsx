'use client';

import { useState, useEffect } from 'react';
import { API_BASE_URL, DEFAULT_PUBLIC_DROPZONE_ID } from '@/lib/constants';
import {
  Loader2,
  Cloud,
  Wind,
  Thermometer,
  Eye,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Info,
} from 'lucide-react';

/**
 * Public weather response shape — matches `/public/weather[/:dropzoneId]`
 * as refactored in Phase 1 Slice 1B (2026-04-15). The Slice 1B freshness
 * envelope (confidence / freshnessLabel / ageSeconds / isSafeForOps) is
 * rendered in the source footer and as a banner when the data is STALE.
 */
interface PublicWeatherResponse {
  dropzone: { id: number; name: string };
  current: {
    temperatureC: number;
    temperatureF: number;
    windSpeedKnots: number;
    windGustKnots: number | null;
    windDirection: string;
    cloudCover: number;
    visibilityMiles: number;
    weatherCode: number;
  };
  jumpability: {
    score: number;
    label: string; // GREAT | GOOD | MARGINAL | NO_GO
    windLimit: number | null;
    isWindHold: boolean;
  };
  sunset: string | null;
  source: string; // OPEN_METEO | OPEN_METEO_CACHED
  fetchedAt: string;
  ageSeconds: number | null;
  confidence: 'LIVE' | 'RECENT' | 'STALE' | 'UNAVAILABLE' | string;
  isSafeForOps: boolean;
  freshnessLabel: string;
}

function JumpabilityBadge({
  label,
  score,
}: {
  label: string;
  score: number;
}) {
  const isGo = label === 'GREAT' || label === 'GOOD';
  const isMarginal = label === 'MARGINAL';
  const classes = isGo
    ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 border-green-300 dark:border-green-700'
    : isMarginal
      ? 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-700'
      : 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 border-red-300 dark:border-red-700';
  const Icon = isGo ? CheckCircle : isMarginal ? AlertTriangle : XCircle;
  return (
    <div className={`flex items-center gap-2 px-4 py-2 rounded-lg border ${classes}`}>
      <Icon className="w-5 h-5" />
      <span className="text-sm font-semibold">{label.replace('_', '-')}</span>
      <span className="text-xs opacity-80">({score}%)</span>
    </div>
  );
}

/**
 * Slice 1B freshness badge — colored chip + tooltip text for LIVE / RECENT
 * / STALE / UNAVAILABLE. Goes into the source footer so non-technical
 * visitors can see at a glance whether the data is current.
 */
function ConfidenceBadge({
  confidence,
  freshnessLabel,
}: {
  confidence: string;
  freshnessLabel: string;
}) {
  const style: Record<string, string> = {
    LIVE: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
    RECENT: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',
    STALE: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
    UNAVAILABLE: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  };
  const cls = style[confidence] || 'bg-gray-100 text-gray-600';
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded ${cls}`}
      title={freshnessLabel}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {confidence}
    </span>
  );
}

export default function PublicWeatherPage() {
  const [weather, setWeather] = useState<PublicWeatherResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchWeather = async () => {
      try {
        // Prefer an explicit DZ id if the host configured one; otherwise
        // hit the no-param route and let the API resolve the default.
        const url =
          DEFAULT_PUBLIC_DROPZONE_ID != null
            ? `${API_BASE_URL}/public/weather/${DEFAULT_PUBLIC_DROPZONE_ID}`
            : `${API_BASE_URL}/public/weather`;
        const res = await fetch(url);
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.error || 'Failed to load weather');
        }
        setWeather(json.data as PublicWeatherResponse);
      } catch (err: any) {
        setError(err.message || 'Failed to load weather data');
      } finally {
        setLoading(false);
      }
    };
    fetchWeather();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-32">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center py-32">
        <p className="text-red-600 dark:text-red-400 text-sm">{error}</p>
      </div>
    );
  }

  if (!weather) {
    return (
      <div className="flex flex-col items-center justify-center py-32">
        <Cloud className="w-12 h-12 text-gray-300 dark:text-gray-600 mb-4" />
        <p className="text-gray-500 dark:text-gray-400">No weather data available</p>
      </div>
    );
  }

  const isStale = weather.confidence === 'STALE';

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">
        {weather.dropzone.name} Weather
      </h1>
      <p className="text-gray-500 dark:text-gray-400 mb-8">
        Current conditions and jumpability
      </p>

      {/* Stale banner — Slice 1B */}
      {isStale && (
        <div className="mb-6 px-4 py-3 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 flex items-start gap-2">
          <Info className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
          <p className="text-sm text-amber-800 dark:text-amber-200">
            Displayed data is cached and may not reflect current conditions.
            Live provider is temporarily unavailable.
          </p>
        </div>
      )}

      {/* Jumpability */}
      <div className="mb-6">
        <JumpabilityBadge
          label={weather.jumpability.label}
          score={weather.jumpability.score}
        />
      </div>

      {/* Current Conditions */}
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-6 mb-6">
        <h2 className="text-base font-semibold text-gray-900 dark:text-white mb-4">
          Current Conditions
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-6">
          <div className="text-center">
            <Thermometer className="w-6 h-6 text-orange-500 mx-auto mb-2" />
            <p className="text-2xl font-bold text-gray-900 dark:text-white">
              {weather.current.temperatureF}°F
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">Temperature</p>
          </div>
          <div className="text-center">
            <Wind className="w-6 h-6 text-teal-500 mx-auto mb-2" />
            <p className="text-2xl font-bold text-gray-900 dark:text-white">
              {weather.current.windSpeedKnots} kts
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Wind {weather.current.windDirection}
              {weather.current.windGustKnots !== null &&
                ` (G${weather.current.windGustKnots})`}
            </p>
          </div>
          <div className="text-center">
            <Cloud className="w-6 h-6 text-gray-400 mx-auto mb-2" />
            <p className="text-2xl font-bold text-gray-900 dark:text-white">
              {weather.current.cloudCover}%
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">Cloud Cover</p>
          </div>
          <div className="text-center">
            <Eye className="w-6 h-6 text-indigo-500 mx-auto mb-2" />
            <p className="text-2xl font-bold text-gray-900 dark:text-white">
              {weather.current.visibilityMiles} mi
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">Visibility</p>
          </div>
        </div>

        {/* Source + Freshness footer — Slice 1B */}
        <div className="mt-4 pt-4 border-t border-gray-100 dark:border-gray-700 flex items-center justify-between flex-wrap gap-2">
          <p className="text-xs text-gray-400 dark:text-gray-500">
            Source: {weather.source} · Updated{' '}
            {new Date(weather.fetchedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </p>
          <ConfidenceBadge
            confidence={weather.confidence}
            freshnessLabel={weather.freshnessLabel}
          />
        </div>
      </div>
    </div>
  );
}
