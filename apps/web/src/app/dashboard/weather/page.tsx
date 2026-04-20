'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { apiGet, apiPost } from '@/lib/api';
import {
  Cloud,
  Wind,
  Droplets,
  Eye,
  AlertTriangle,
  CheckCircle2,
  Gauge,
  Loader2,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Info,
} from 'lucide-react';

type NearbyDzRec = {
  dropzone: { id: number; name: string; organization?: { name: string }; distanceKm: number };
  weather: { overallDecision: 'CLEAR' | 'WARNING' | 'HOLD'; windSpeedKts: number; windDirection: string; confidence: string } | null;
  busyness: { label: string } | null;
  score: number;
};

// ── TYPES ────────────────────────────────────────────
interface WeatherData {
  ji: number;
  status: string;
  ground: string;
  alt3k: string;
  alt6k: string;
  base: string;
  vis: string;
  temp: number;
  sunset: string;
  cloudCover: number;
  weatherCode: number;
  dropzone: string;
  source: string;
  updatedAt: string;
}

interface ActivityResult {
  activity: string;
  decision: 'CLEAR' | 'WARNING' | 'HOLD';
  reasons: string[];
}

/**
 * Phase 5 (2026-04-15) — Hourly trend shape.
 * KEEP-IN-SYNC with apps/api/src/services/weather/trendService.ts.
 */
type TrendStatus = 'GREEN' | 'YELLOW' | 'RED';
interface TrendEntry {
  hourIso: string;
  hourLabel: string;
  hoursFromNow: number;
  windSpeedKts: number;
  windGustKts: number | null;
  gustSpreadKts: number | null;
  windDirectionDeg: number;
  visibilityMiles: number;
  cloudCoverPct: number;
  weatherCode: number;
  jumpabilityIndex: number;
  jumpStatus: TrendStatus;
}
interface TrendSummary {
  worstJi: number;
  worstJiHour: string | null;
  bestJi: number;
  bestJiHour: string | null;
  averageJi: number;
  isDeteriorating: boolean;
  isImproving: boolean;
  firstHoldHour: string | null;
  firstClearHour: string | null;
  headline: string;
}
interface TrendReport {
  dropzone: { id: number; name: string };
  hours: number;
  entries: TrendEntry[];
  summary: TrendSummary;
  source: 'OPEN_METEO_HOURLY';
  fetchedAt: string;
}

/**
 * Phase 4 (2026-04-15) — Weather alerts shape.
 * KEEP-IN-SYNC with apps/api/src/services/weather/weatherAlertStore.ts.
 */
type AlertSeverity = 'INFO' | 'WARNING' | 'HOLD';
type AlertStatus = 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED';
interface WeatherAlert {
  id: number;
  dropzoneId: number;
  type: string;
  severity: AlertSeverity;
  source: 'AUTO' | 'MANUAL';
  title: string;
  message: string;
  triggerKey: string;
  status: AlertStatus;
  createdAt: string;
  createdBy?: { id: number; firstName: string | null; lastName: string | null } | null;
  acknowledgedAt: string | null;
  acknowledgedBy?: { id: number; firstName: string | null; lastName: string | null } | null;
  resolvedAt: string | null;
  resolvedBy?: { id: number; firstName: string | null; lastName: string | null } | null;
  resolvedReason: string | null;
}
interface WeatherAlertsResponse {
  dropzone: { id: number; name: string };
  alerts: WeatherAlert[];
  reconcile: { inserted: number; resolved: number; unchanged: number };
}

/**
 * Phase 3 (2026-04-15) — Landing direction state shape.
 * KEEP-IN-SYNC with apps/api/src/services/weather/landingDirectionService.ts.
 */
type LandingPatternHand = 'LEFT' | 'RIGHT';
type LandingConfidence = 'LIVE' | 'RECENT' | 'STALE' | 'UNAVAILABLE';
interface LandingResponse {
  dropzone: { id: number; name: string };
  recommended: {
    headingDeg: number;
    headingCompass: string;
    patternHand: LandingPatternHand;
    crosswindKts: number;
    headwindKts: number;
    gustSpreadKts: number;
    notes: string[];
    isCalm: boolean;
    confidence: LandingConfidence;
  };
  active: {
    headingDeg: number;
    headingCompass: string;
    patternHand: LandingPatternHand;
    source: 'RECOMMENDED' | 'OVERRIDE';
    confidence: LandingConfidence;
  };
  override: {
    id: number;
    headingDeg: number;
    headingCompass: string;
    patternHand: LandingPatternHand;
    reason: string;
    setBy?: { id: number; firstName: string | null; lastName: string | null } | null;
    setAt: string;
    expiresAt: string | null;
  } | null;
  notes: string[];
  advisory: string;
}

/**
 * Phase 2 Slice 1 (2026-04-15) — Drift / jump run report shape.
 * KEEP-IN-SYNC with apps/api/src/services/weather/jumpRunService.ts.
 */
interface DriftVector {
  distanceFt: number;
  directionDeg: number;
  bearingCompass: string;
  durationSec: number;
}
interface DriftReport {
  dropzone: { id: number; name: string };
  /** Phase 5 — discipline that drove the defaults. */
  discipline?: { activity: string; note: string };
  conditions: {
    windSpeedKts: number;
    windDirectionCompass: string;
    fetchedAt: string;
    confidence: 'LIVE' | 'RECENT' | 'STALE' | 'ESTIMATED' | 'UNAVAILABLE' | string;
    freshnessLabel: string;
  };
  windsAloft: Array<{
    altitudeFt: number;
    windSpeedKts: number;
    windDirectionDeg: number;
    bearingFromCompass: string;
    source: string;
    confidence: string;
  }>;
  freefallDrift: DriftVector;
  canopyDrift: DriftVector;
  totalDrift: DriftVector;
  spot: {
    offsetFt: number;
    bearingDeg: number;
    bearingCompass: string;
    description: string;
  };
  jumpRun: {
    headingDeg: number;
    headingCompass: string;
    rationale: string;
    confidence: string;
  };
  assumptions: {
    exitAltitudeFt: number;
    openingAltitudeFt: number;
    landingAltitudeFt: number;
    canopyDescentRateFps: number;
    note: string;
  };
  confidence: 'LIVE' | 'RECENT' | 'STALE' | 'ESTIMATED' | 'UNAVAILABLE' | string;
  advisory: string;
  windsAloftSource: 'LIVE_PROVIDER' | 'CACHED_PROVIDER' | 'ESTIMATED_FROM_GROUND';
}

interface WeatherSummary {
  current: {
    temperatureF: number;
    windSpeedKts: number;
    windGustKts: number | null;
    gustSpread: number | null;
    windDirection: string;
    windDirectionDeg: number;
    visibilityMiles: number;
    cloudCoverPct: number;
    cloudBaseFt: number | null;
    weatherCode: number;
    humidity: number | null;
    sunsetLocal: string | null;
  };
  jumpabilityIndex: number;
  jiExplanation?: {
    baseScore: number;
    factors: Array<{ factor: string; penalty: number; detail: string }>;
    finalScore: number;
    limitingFactor: string | null;
  };
  jumpStatus: string;
  overallDecision: 'CLEAR' | 'WARNING' | 'HOLD';
  activities: ActivityResult[];
  source: string; // OPEN_METEO | OPEN_METEO_CACHED (Slice 1B)
  fetchedAt: string;
  // Slice 1B freshness envelope
  confidence: 'LIVE' | 'RECENT' | 'STALE' | 'UNAVAILABLE' | string;
  ageSeconds?: number | null;
  isSafeForOps?: boolean;
  freshnessLabel?: string;
  dropzone: string;
}

const ACTIVITY_LABELS: Record<string, string> = {
  STUDENT: 'Student',
  TANDEM: 'Tandem',
  FUN_JUMP: 'Fun Jump',
  WINGSUIT: 'Wingsuit',
  CANOPY_COURSE: 'Canopy Course',
  NIGHT_JUMP: 'Night Jump',
  DEMO_JUMP: 'Demo Jump',
  HOP_N_POP: 'Hop & Pop',
};

const DECISION_STYLES: Record<string, { bg: string; text: string; border: string; dot: string }> = {
  CLEAR: {
    bg: 'bg-emerald-50 dark:bg-emerald-900/20',
    text: 'text-emerald-700 dark:text-emerald-300',
    border: 'border-emerald-300 dark:border-emerald-600',
    dot: 'bg-emerald-500',
  },
  WARNING: {
    bg: 'bg-amber-50 dark:bg-amber-900/20',
    text: 'text-amber-700 dark:text-amber-300',
    border: 'border-amber-300 dark:border-amber-600',
    dot: 'bg-amber-500',
  },
  HOLD: {
    bg: 'bg-red-50 dark:bg-red-900/20',
    text: 'text-red-700 dark:text-red-300',
    border: 'border-red-300 dark:border-red-600',
    dot: 'bg-red-500',
  },
};

/**
 * Slice 1B — colored freshness chip used in the page header and summary
 * footer. Keeps the confidence vocabulary consistent with the API's
 * classifyFreshness() buckets.
 */
function ConfidenceChip({
  confidence,
  label,
  className = '',
}: {
  confidence: string;
  label: string;
  className?: string;
}) {
  const styles: Record<string, string> = {
    LIVE: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
    RECENT: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',
    STALE: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
    UNAVAILABLE: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  };
  const cls = styles[confidence] || 'bg-gray-100 text-gray-600';
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded ${cls} ${className}`}
      title={label}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {confidence}
    </span>
  );
}

function parseWind(windStr: string): { speed: number; direction: string } {
  const match = windStr.match(/^(\d+)\s*kts?\s+(.+)$/i);
  if (match) return { speed: parseInt(match[1]), direction: match[2] };
  return { speed: 0, direction: 'N/A' };
}

function getJumpStatusMessage(status: string): string {
  if (status === 'GREEN') return 'Conditions suitable for jumping';
  if (status === 'YELLOW') return 'Marginal conditions — use caution';
  return 'Conditions not suitable for jumping';
}

function getJumpStatusDetails(data: WeatherData): string[] {
  const details: string[] = [];
  const groundWind = parseWind(data.ground);
  if (groundWind.speed <= 14) details.push('Ground wind within limits');
  else details.push(`Ground wind elevated: ${groundWind.speed} kts`);
  if (data.vis.includes('10+')) details.push('Visibility excellent');
  else details.push(`Visibility: ${data.vis}`);
  if (data.cloudCover < 50) details.push('Cloud cover minimal');
  else details.push(`Cloud cover: ${data.cloudCover}%`);
  if (data.weatherCode === 0) details.push('No precipitation');
  else if (data.weatherCode < 50) details.push('Fog or haze possible');
  else details.push('Precipitation active');
  return details;
}

function estimateDrift(groundSpeed: number): { distance: number; direction: string } {
  // Rough estimate: ~50ft drift per knot of wind during canopy flight
  return { distance: Math.round(groundSpeed * 53), direction: 'downwind' };
}

// ── UTILITY FUNCTIONS ────────────────────────────────────────
const getJumpStatusClasses = (
  status: string
): { bg: string; text: string; border: string; badgeBg: string } => {
  const statusMap: Record<string, { bg: string; text: string; border: string; badgeBg: string }> = {
    GREEN: {
      bg: 'bg-emerald-50 dark:bg-emerald-900/30',
      text: 'text-emerald-700 dark:text-emerald-300',
      border: 'border-emerald-500 dark:border-emerald-400',
      badgeBg: 'bg-emerald-500 dark:bg-emerald-400',
    },
    YELLOW: {
      bg: 'bg-amber-50 dark:bg-amber-900/30',
      text: 'text-amber-700 dark:text-amber-300',
      border: 'border-amber-500 dark:border-amber-400',
      badgeBg: 'bg-amber-500 dark:bg-amber-400',
    },
    RED: {
      bg: 'bg-red-50 dark:bg-red-900/30',
      text: 'text-red-700 dark:text-red-300',
      border: 'border-red-500 dark:border-red-400',
      badgeBg: 'bg-red-500 dark:bg-red-400',
    },
  };
  return statusMap[status] || statusMap.GREEN;
};

const getWindCategory = (speed: number): string => {
  if (speed < 8) return 'LIGHT';
  if (speed < 15) return 'MODERATE';
  if (speed < 20) return 'STRONG';
  return 'VERY STRONG';
};

// ── MAIN COMPONENT ────────────────────────────────────────
export default function WeatherPage() {
  const { user } = useAuth();
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [summary, setSummary] = useState<WeatherSummary | null>(null);
  const [driftReport, setDriftReport] = useState<DriftReport | null>(null);
  const [landing, setLanding] = useState<LandingResponse | null>(null);
  const [alerts, setAlerts] = useState<WeatherAlert[]>([]);
  const [trend, setTrend] = useState<TrendReport | null>(null);
  // Phase 5 — discipline selector for drift card. Default SPORT.
  const [selectedActivity, setSelectedActivity] = useState<string>('SPORT');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Override modal state (Phase 3)
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideHeading, setOverrideHeading] = useState<string>('');
  const [overridePattern, setOverridePattern] = useState<'LEFT' | 'RIGHT'>('LEFT');
  const [overrideReason, setOverrideReason] = useState('');
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const [overrideSubmitting, setOverrideSubmitting] = useState(false);

  // Roles allowed to write the override (mirrors HOLD_WRITE_ROLES on the API)
  const canOverrideLanding = !!user?.roles?.some((r: string) =>
    ['PLATFORM_ADMIN', 'DZ_OWNER', 'DZ_MANAGER', 'MANIFEST_STAFF', 'SAFETY_OFFICER'].includes(r),
  );
  // Same role set governs alert resolution.
  const canResolveAlerts = canOverrideLanding;
  const [expandedChip, setExpandedChip] = useState<string | null>(null);
  const [jiExplanationOpen, setJiExplanationOpen] = useState(false);

  const [nearby, setNearby] = useState<NearbyDzRec[] | null>(null);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyError, setNearbyError] = useState<string | null>(null);

  const loadNearby = useCallback(async () => {
    try {
      setNearbyError(null);
      setNearbyLoading(true);
      if (!navigator.geolocation) {
        setNearbyError('Geolocation not supported in this browser.');
        return;
      }
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 8000 });
      });
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const res = await apiGet<{ success: boolean; data: { recommendations: NearbyDzRec[] } }>(
        `/dropzones/nearby?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}&radiusKm=160&limit=8`
      );
      if (res.success) {
        setNearby(res.data.recommendations || []);
      } else {
        setNearbyError('Nearby dropzones unavailable.');
      }
    } catch (err: any) {
      setNearbyError(err?.message || 'Nearby dropzones unavailable.');
    } finally {
      setNearbyLoading(false);
    }
  }, []);

  const fetchWeather = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [weatherRes, summaryRes, driftRes, landingRes, alertsRes, trendRes] = await Promise.allSettled([
        apiGet<{ success: boolean; data: WeatherData }>('/weather'),
        apiGet<{ success: boolean; data: WeatherSummary }>('/weather/summary'),
        apiGet<{ success: boolean; data: DriftReport }>(`/weather/drift?activity=${encodeURIComponent(selectedActivity)}`),
        apiGet<{ success: boolean; data: LandingResponse }>('/weather/landing'),
        apiGet<{ success: boolean; data: WeatherAlertsResponse }>('/weather/alerts?status=ACTIVE'),
        apiGet<{ success: boolean; data: TrendReport }>('/weather/trend?hours=8'),
      ]);

      if (weatherRes.status === 'fulfilled' && weatherRes.value.success && weatherRes.value.data) {
        setWeather(weatherRes.value.data);
      } else {
        setError('Unexpected response from weather API');
      }

      if (summaryRes.status === 'fulfilled' && summaryRes.value.success && summaryRes.value.data) {
        setSummary(summaryRes.value.data);
      }

      // Drift is best-effort: a 503 (no snapshot yet) shouldn't block the page.
      if (driftRes.status === 'fulfilled' && driftRes.value.success && driftRes.value.data) {
        setDriftReport(driftRes.value.data);
      } else {
        setDriftReport(null);
      }

      // Landing is also best-effort
      if (landingRes.status === 'fulfilled' && landingRes.value.success && landingRes.value.data) {
        setLanding(landingRes.value.data);
      } else {
        setLanding(null);
      }

      // Alerts are best-effort
      if (alertsRes.status === 'fulfilled' && alertsRes.value.success && alertsRes.value.data) {
        setAlerts(alertsRes.value.data.alerts);
      } else {
        setAlerts([]);
      }

      // Trend is best-effort
      if (trendRes.status === 'fulfilled' && trendRes.value.success && trendRes.value.data) {
        setTrend(trendRes.value.data);
      } else {
        setTrend(null);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to reach weather service');
    } finally {
      setIsLoading(false);
    }
  }, [selectedActivity]);

  useEffect(() => {
    fetchWeather();
    // Refresh every 5 minutes
    const interval = setInterval(fetchWeather, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [fetchWeather]);

  // Phase 3 — landing override actions
  const submitOverride = useCallback(async () => {
    if (!landing) return;
    setOverrideError(null);
    const headingNum = parseInt(overrideHeading, 10);
    if (!Number.isFinite(headingNum) || headingNum < 0 || headingNum > 359) {
      setOverrideError('Heading must be 0–359°');
      return;
    }
    if (!overrideReason.trim()) {
      setOverrideError('Reason required');
      return;
    }
    setOverrideSubmitting(true);
    try {
      const res = await apiPost<{ success: boolean; error?: string }>(
        '/weather/landing/override',
        {
          dropzoneId: landing.dropzone.id,
          headingDeg: headingNum,
          patternHand: overridePattern,
          reason: overrideReason.trim(),
        },
      );
      if (!res.success) throw new Error(res.error || 'Failed to set override');
      setOverrideOpen(false);
      setOverrideHeading('');
      setOverrideReason('');
      setOverridePattern('LEFT');
      await fetchWeather();
    } catch (err: any) {
      setOverrideError(err?.message || 'Failed to set override');
    } finally {
      setOverrideSubmitting(false);
    }
  }, [landing, overrideHeading, overridePattern, overrideReason, fetchWeather]);

  const clearLandingOverride = useCallback(async () => {
    if (!landing) return;
    if (!confirm('Clear the active landing override and revert to the system recommendation?')) return;
    try {
      await apiPost('/weather/landing/clear-override', { dropzoneId: landing.dropzone.id });
      await fetchWeather();
    } catch (err) {
      // best-effort — surface on next fetch
    }
  }, [landing, fetchWeather]);

  // Phase 4 — alert actions
  const acknowledgeAlert = useCallback(async (alertId: number) => {
    try {
      await apiPost(`/weather/alerts/${alertId}/acknowledge`, {});
      await fetchWeather();
    } catch {}
  }, [fetchWeather]);

  const resolveAlert = useCallback(async (alertId: number) => {
    const reason = prompt('Resolution reason (optional):') ?? undefined;
    try {
      await apiPost(`/weather/alerts/${alertId}/resolve`, { reason });
      await fetchWeather();
    } catch {}
  }, [fetchWeather]);

  if (isLoading) {
    return (
      <div className="p-4 sm:p-6 bg-gray-50 dark:bg-slate-900 min-h-screen flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-8 h-8 animate-spin text-secondary-500 mx-auto" />
          <p className="text-gray-500 dark:text-gray-400 mt-3">Loading weather data...</p>
        </div>
      </div>
    );
  }

  if (error || !weather) {
    return (
      <div className="p-4 sm:p-6 bg-gray-50 dark:bg-slate-900 min-h-screen">
        <div className="max-w-6xl mx-auto">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-6">Weather Dashboard</h1>
          <div className="bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 rounded-lg p-6 text-center">
            <AlertTriangle className="w-8 h-8 text-amber-600 dark:text-amber-400 mx-auto mb-3" />
            <p className="text-amber-800 dark:text-amber-200 font-medium">{error || 'No weather data available'}</p>
            <p className="text-amber-700 dark:text-amber-300 text-sm mt-1">Weather data could not be loaded. Check your connection or try again.</p>
            <button
              onClick={fetchWeather}
              className="mt-4 px-4 py-2 bg-amber-600 dark:bg-amber-500 text-white rounded-lg hover:bg-amber-700 dark:hover:bg-amber-600 inline-flex items-center gap-2 text-sm font-medium"
            >
              <RefreshCw size={14} />
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  const statusClasses = getJumpStatusClasses(weather.status);
  const groundWind = parseWind(weather.ground);
  const alt3kWind = parseWind(weather.alt3k);
  const alt6kWind = parseWind(weather.alt6k);
  const drift = estimateDrift(groundWind.speed);
  const jumpDetails = getJumpStatusDetails(weather);

  return (
    <div className="p-4 sm:p-6 bg-gray-50 dark:bg-slate-900 min-h-screen">
      <div className="max-w-6xl mx-auto">
        {/* Header — Slice 1B: freshness envelope replaces the old
            `source === 'fallback'` checks. Slice 1 removed the silent
            mock fallback from the API, so "fallback" as a source value no
            longer exists. New confidence values: LIVE | RECENT | STALE |
            UNAVAILABLE. */}
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Weather Dashboard</h1>
            <p className="text-gray-500 dark:text-gray-400 mt-1">
              {weather.dropzone} — Last updated: {new Date(weather.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              {summary?.confidence && (
                <ConfidenceChip
                  confidence={summary.confidence}
                  label={summary.freshnessLabel || summary.confidence}
                  className="ml-2"
                />
              )}
            </p>
          </div>
          <button
            onClick={fetchWeather}
            className="px-3 py-2 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white border border-gray-300 dark:border-slate-600 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 inline-flex items-center gap-1.5"
          >
            <RefreshCw size={14} />
            Refresh
          </button>
        </div>

        {/* Slice 1B: show the stale banner whenever the API says the data
            is not safe for ops — that covers STALE + UNAVAILABLE without
            hard-coding any single string. */}
        {summary && summary.isSafeForOps === false && (
          <div className="mb-4 px-4 py-2 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 rounded-lg text-sm text-amber-800 dark:text-amber-200">
            Weather data is <strong>{summary.confidence}</strong>
            {summary.ageSeconds != null &&
              ` (${Math.floor(summary.ageSeconds / 60)} min old)`}
            . Do not use for load dispatch decisions until a fresh reading arrives.
          </div>
        )}

        {/* Slice: Nearby DZs (read-only) */}
        <div className="mb-6 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-gray-900 dark:text-white">Nearby dropzones</div>
              <div className="text-xs text-gray-500 dark:text-gray-400">
                Uses your browser location to rank nearby DZs by distance + weather + busyness (estimate).
              </div>
            </div>
            <button
              onClick={loadNearby}
              className="px-3 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-60"
              disabled={nearbyLoading}
            >
              {nearbyLoading ? 'Locating…' : nearby ? 'Refresh' : 'Use my location'}
            </button>
          </div>
          {nearbyError && (
            <div className="mt-3 text-sm text-amber-700 dark:text-amber-300">{nearbyError}</div>
          )}
          {nearby && nearby.length > 0 && (
            <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
              {nearby.slice(0, 4).map((r) => (
                <div key={r.dropzone.id} className="p-3 rounded-lg border border-gray-200 dark:border-slate-700">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-gray-900 dark:text-white truncate">{r.dropzone.name}</div>
                      <div className="text-xs text-gray-500 dark:text-gray-400">
                        {Math.round(r.dropzone.distanceKm)} km • busyness: {r.busyness?.label ?? '—'}
                      </div>
                    </div>
                    <span className={`text-xs px-2 py-1 rounded-full font-semibold ${
                      r.weather?.overallDecision === 'CLEAR'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200'
                        : r.weather?.overallDecision === 'WARNING'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-200'
                          : 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-200'
                    }`}>
                      {r.weather?.overallDecision ?? '—'}
                    </span>
                  </div>
                  {r.weather && (
                    <div className="mt-2 text-xs text-gray-600 dark:text-gray-300">
                      Wind {r.weather.windSpeedKts}kt {r.weather.windDirection} • confidence {r.weather.confidence}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

          <>
            {/* Phase 4 — Active alerts panel */}
            {alerts.length > 0 && (
              <div className="mb-6 space-y-2">
                {alerts.map((a) => {
                  const sevClass =
                    a.severity === 'HOLD'
                      ? 'border-red-300 bg-red-50 dark:border-red-700 dark:bg-red-900/20 text-red-700 dark:text-red-300'
                      : a.severity === 'WARNING'
                        ? 'border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300'
                        : 'border-sky-300 bg-sky-50 dark:border-sky-700 dark:bg-sky-900/20 text-sky-700 dark:text-sky-300';
                  return (
                    <div key={a.id} className={`p-4 rounded-lg border-2 ${sevClass}`}>
                      <div className="flex items-start gap-3">
                        {a.severity === 'HOLD' ? (
                          <AlertTriangle size={22} className="flex-shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle size={22} className="flex-shrink-0 mt-0.5 opacity-80" />
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2 flex-wrap">
                            <h4 className="font-bold text-sm">{a.title}</h4>
                            <div className="flex items-center gap-2">
                              <span className="text-xs px-2 py-0.5 rounded bg-white/60 dark:bg-black/30 font-mono">
                                {a.source}
                              </span>
                              <span className="text-xs px-2 py-0.5 rounded bg-white/60 dark:bg-black/30 font-mono">
                                {a.status}
                              </span>
                            </div>
                          </div>
                          <p className="text-sm mt-1 opacity-90">{a.message}</p>
                          <div className="mt-2 flex items-center justify-between flex-wrap gap-2">
                            <p className="text-xs opacity-70">
                              {new Date(a.createdAt).toLocaleString()}
                              {a.acknowledgedBy && (
                                <> · ack&apos;d by {a.acknowledgedBy.firstName ?? ''} {a.acknowledgedBy.lastName ?? ''}</>
                              )}
                            </p>
                            <div className="flex gap-2">
                              {a.status === 'ACTIVE' && (
                                <button
                                  onClick={() => acknowledgeAlert(a.id)}
                                  className="text-xs px-2 py-1 rounded border border-current hover:bg-white/30 dark:hover:bg-black/20"
                                >
                                  Acknowledge
                                </button>
                              )}
                              {canResolveAlerts && a.status !== 'RESOLVED' && (
                                <button
                                  onClick={() => resolveAlert(a.id)}
                                  className="text-xs px-2 py-1 rounded bg-current text-white hover:opacity-90"
                                  style={{ color: 'white' }}
                                >
                                  <span className={
                                    a.severity === 'HOLD' ? 'text-red-700' :
                                    a.severity === 'WARNING' ? 'text-amber-700' :
                                    'text-sky-700'
                                  }>Resolve</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Jump Status Alert — enhanced with overall decision */}
            <div
              className={`mb-6 p-4 rounded-lg border-2 flex items-start gap-4 ${statusClasses.bg} ${statusClasses.border}`}
            >
              <div>
                {weather.status === 'GREEN' ? (
                  <CheckCircle2 size={28} className={statusClasses.text} />
                ) : (
                  <AlertTriangle size={28} className={statusClasses.text} />
                )}
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-3 flex-wrap">
                  <h2 className={`font-bold text-lg ${statusClasses.text}`}>
                    {weather.status === 'GREEN' ? 'Jump Conditions: GO'
                      : weather.status === 'YELLOW' ? 'Jump Conditions: CAUTION'
                      : 'Jump Conditions: NO-GO'}
                  </h2>
                  <span className={`text-xs font-bold px-2 py-0.5 rounded ${statusClasses.badgeBg} text-white`}>
                    JI {weather.ji}/100
                  </span>
                  {summary && (
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded ${DECISION_STYLES[summary.overallDecision]?.bg} ${DECISION_STYLES[summary.overallDecision]?.text}`}>
                      {summary.activities.filter((a) => a.decision === 'CLEAR').length}/{summary.activities.length} activities GO
                    </span>
                  )}
                </div>
                <p className={`text-sm mt-1 font-medium ${statusClasses.text}`}>
                  {getJumpStatusMessage(weather.status)}
                </p>
                <ul className="mt-2 space-y-1">
                  {jumpDetails.map((detail, i) => (
                    <li key={i} className={`text-xs ${statusClasses.text}`}>
                      {weather.status === 'GREEN' ? '\u2713' : '!'} {detail}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Current Conditions Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
              {/* Temperature */}
              <div className="bg-white dark:bg-slate-800 rounded-lg p-4 border border-gray-200 dark:border-slate-700">
                <div className="text-xs text-gray-500 dark:text-gray-400 font-semibold uppercase tracking-wider">
                  Temperature
                </div>
                <div className="text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white mt-2">
                  {weather.temp}°F
                </div>
                <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  Sunset at {weather.sunset}
                </div>
              </div>

              {/* Wind Speed + Gust */}
              <div className="bg-white dark:bg-slate-800 rounded-lg p-4 border border-gray-200 dark:border-slate-700">
                <div className="flex items-center gap-2">
                  <Wind size={16} className="text-sky-600 dark:text-sky-400" />
                  <span className="text-xs text-gray-500 dark:text-gray-400 font-semibold uppercase tracking-wider">
                    Ground Wind
                  </span>
                </div>
                <div className="text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white mt-2">
                  {groundWind.speed} kt
                </div>
                <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  From {groundWind.direction} — {getWindCategory(groundWind.speed)}
                </div>
                {summary?.current?.windGustKts != null && (
                  <div className={`text-xs font-semibold mt-1.5 flex items-center gap-1 ${
                    summary.current.gustSpread != null && summary.current.gustSpread > 8
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-gray-500 dark:text-gray-400'
                  }`}>
                    {summary.current.gustSpread != null && summary.current.gustSpread > 8 && (
                      <AlertTriangle size={12} />
                    )}
                    Gust {summary.current.windGustKts} kt (+{summary.current.gustSpread ?? 0})
                  </div>
                )}
              </div>

              {/* Visibility */}
              <div className="bg-white dark:bg-slate-800 rounded-lg p-4 border border-gray-200 dark:border-slate-700">
                <div className="flex items-center gap-2">
                  <Eye size={16} className="text-emerald-600 dark:text-emerald-400" />
                  <span className="text-xs text-gray-500 dark:text-gray-400 font-semibold uppercase tracking-wider">
                    Visibility
                  </span>
                </div>
                <div className="text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white mt-2">
                  {weather.vis}
                </div>
                <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  {weather.vis.includes('10+') ? 'Excellent' : 'Reduced'}
                </div>
              </div>

              {/* Cloud Base */}
              <div className="bg-white dark:bg-slate-800 rounded-lg p-4 border border-gray-200 dark:border-slate-700">
                <div className="flex items-center gap-2">
                  <Cloud size={16} className="text-gray-500 dark:text-gray-400" />
                  <span className="text-xs text-gray-500 dark:text-gray-400 font-semibold uppercase tracking-wider">
                    Cloud Base
                  </span>
                </div>
                <div className="text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white mt-2">
                  {weather.base}
                </div>
                <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  Cover: {weather.cloudCover}%
                </div>
              </div>

              {/* Jumpability Index */}
              <div className="bg-white dark:bg-slate-800 rounded-lg p-4 border border-gray-200 dark:border-slate-700">
                <div className="flex items-center gap-2">
                  <Gauge size={16} className="text-sky-600 dark:text-sky-400" />
                  <span className="text-xs text-gray-500 dark:text-gray-400 font-semibold uppercase tracking-wider">
                    Jumpability
                  </span>
                </div>
                <div className="text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white mt-2">
                  {weather.ji}/100
                </div>
                <div className={`text-xs mt-1 ${statusClasses.text}`}>
                  {weather.status}
                </div>
              </div>

              {/* Sunset */}
              <div className="bg-white dark:bg-slate-800 rounded-lg p-4 border border-gray-200 dark:border-slate-700">
                <div className="flex items-center gap-2">
                  <Droplets size={16} className="text-orange-500 dark:text-orange-400" />
                  <span className="text-xs text-gray-500 dark:text-gray-400 font-semibold uppercase tracking-wider">
                    Sunset
                  </span>
                </div>
                <div className="text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white mt-2">
                  {weather.sunset}
                </div>
                <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  Local time
                </div>
              </div>
            </div>

            {/* JI Explanation Expander (Phase 1 §1.8) */}
            {summary?.jiExplanation && (
              <div className="mb-6 bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 overflow-hidden">
                <button
                  onClick={() => setJiExplanationOpen((p) => !p)}
                  className="w-full flex items-center gap-2 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-slate-750 transition-colors"
                >
                  <Info size={14} className="text-gray-400 dark:text-gray-500 flex-shrink-0" />
                  <span className="text-sm text-gray-600 dark:text-gray-400 flex-1">
                    Why is Jumpability {summary.jumpabilityIndex}/100?
                  </span>
                  {jiExplanationOpen
                    ? <ChevronUp size={14} className="text-gray-400" />
                    : <ChevronDown size={14} className="text-gray-400" />
                  }
                </button>
                {jiExplanationOpen && (
                  <div className="px-4 pb-4 border-t border-gray-100 dark:border-slate-700">
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-3 mb-3">
                      Score starts at 100 and is reduced by current weather conditions:
                    </p>
                    {summary.jiExplanation.factors.length === 0 ? (
                      <p className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                        No penalties — all conditions ideal
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {summary.jiExplanation.factors.map((f, i) => (
                          <div key={i} className="flex items-start gap-3">
                            <span className="text-sm font-bold text-red-500 dark:text-red-400 w-10 text-right flex-shrink-0 tabular-nums">
                              −{f.penalty}
                            </span>
                            <span className="text-sm text-gray-600 dark:text-gray-400">{f.detail}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center gap-3 mt-3 pt-3 border-t border-gray-100 dark:border-slate-700">
                      <span className="text-sm font-bold text-gray-900 dark:text-white">
                        Final: {summary.jiExplanation.finalScore}/100
                      </span>
                      {summary.jiExplanation.limitingFactor && (
                        <span className="text-xs text-gray-400 dark:text-gray-500">
                          Primary limiting factor: {summary.jiExplanation.limitingFactor}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Gust Spread Explanation (Phase 1 §1.8) */}
            {summary?.current?.gustSpread != null && summary.current.gustSpread > 8 && (
              <div className="mb-6 px-4 py-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-lg flex items-start gap-3">
                <AlertTriangle size={16} className="text-amber-500 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                <div className="text-sm text-amber-800 dark:text-amber-200">
                  <span className="font-semibold">Gust spread +{summary.current.gustSpread} kts.</span>{' '}
                  A gust spread above 8 knots increases turbulence risk during canopy flight, especially for students and tandem operations. Consider holding lower-experience jumps.
                </div>
              </div>
            )}

            {/* Discipline Suitability Grid (Phase 1 §1.5) */}
            {summary && summary.activities.length > 0 && (
              <div className="mb-6">
                <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-3">Discipline Suitability</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {summary.activities.map((act) => {
                    const styles = DECISION_STYLES[act.decision] || DECISION_STYLES.CLEAR;
                    const isExpanded = expandedChip === act.activity;
                    return (
                      <button
                        key={act.activity}
                        onClick={() => setExpandedChip(isExpanded ? null : act.activity)}
                        className={`text-left rounded-lg border p-3 transition-colors ${styles.bg} ${styles.border} hover:opacity-90`}
                      >
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`w-2.5 h-2.5 rounded-full ${styles.dot}`} />
                          <span className={`text-sm font-bold ${styles.text}`}>
                            {ACTIVITY_LABELS[act.activity] || act.activity}
                          </span>
                        </div>
                        <span className={`text-xs font-semibold ${styles.text}`}>
                          {act.decision === 'CLEAR' ? 'GO' : act.decision}
                        </span>
                        {isExpanded && act.reasons.filter((r) => r !== 'All conditions within limits').length > 0 && (
                          <ul className="mt-2 space-y-0.5">
                            {act.reasons.filter((r) => r !== 'All conditions within limits').map((r, i) => (
                              <li key={i} className="text-xs text-gray-600 dark:text-gray-400">{r}</li>
                            ))}
                          </ul>
                        )}
                        {isExpanded && act.reasons.every((r) => r === 'All conditions within limits') && (
                          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">All conditions within limits</p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Wind Profile */}
            <div className="bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 p-4 sm:p-6 mb-6">
              <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">Wind Profile by Altitude</h2>
              <div className="space-y-4">
                {[
                  { altitude: 'Ground', speed: groundWind.speed, direction: groundWind.direction },
                  { altitude: '3,000 ft', speed: alt3kWind.speed, direction: alt3kWind.direction },
                  { altitude: '6,000 ft', speed: alt6kWind.speed, direction: alt6kWind.direction },
                ].map((layer, i) => (
                  <div key={i} className="border-b border-gray-200 dark:border-slate-700 pb-4 last:border-0">
                    <div className="flex items-center justify-between mb-2">
                      <div className="font-semibold text-gray-900 dark:text-white text-sm">
                        {layer.altitude}
                      </div>
                      <div className="text-sm text-gray-500 dark:text-gray-400">
                        {layer.speed} kt from {layer.direction}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex-1 bg-gray-200 dark:bg-slate-700 rounded-full h-2 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${layer.speed > 18 ? 'bg-amber-500 dark:bg-amber-400' : 'bg-sky-500 dark:bg-sky-400'}`}
                          style={{
                            width: `${Math.min((layer.speed / 25) * 100, 100)}%`,
                          }}
                        />
                      </div>
                      <div className="text-xs font-semibold text-gray-700 dark:text-gray-300 w-16">
                        {getWindCategory(layer.speed)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Spot Landing Calculator */}
            <div className="bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 p-4 sm:p-6">
              <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
                Spot Landing Estimate
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h3 className="font-semibold text-gray-900 dark:text-white text-sm mb-4">
                    Current Wind Data
                  </h3>
                  <div className="space-y-3">
                    <div>
                      <div className="text-xs text-gray-500 dark:text-gray-400 font-semibold">
                        Ground Wind
                      </div>
                      <div className="text-lg font-bold text-gray-900 dark:text-white">
                        {groundWind.speed} kt {groundWind.direction}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-gray-500 dark:text-gray-400 font-semibold">
                        Total Drift
                      </div>
                      {/* Phase 5 — replaced the old `~50ft/kt` dummy estimate
                          with real drift values from /weather/drift. The
                          rough fallback is kept only when the drift report
                          is unavailable. */}
                      <div className="text-lg font-bold text-gray-900 dark:text-white">
                        {driftReport
                          ? `${driftReport.totalDrift.distanceFt} ft`
                          : `~${drift.distance} ft`}
                      </div>
                      <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                        {driftReport
                          ? `${driftReport.totalDrift.bearingCompass} (${driftReport.discipline?.activity ?? 'sport'})`
                          : `Rough estimate — drift report unavailable`}
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <h3 className="font-semibold text-gray-900 dark:text-white text-sm mb-4">
                    Landing Recommendations
                  </h3>
                  <ul className="space-y-2">
                    {[
                      driftReport
                        ? driftReport.spot.description
                        : `Plan landing area ~${drift.distance} ft ${drift.direction}`,
                      'Monitor wind changes during descent',
                      groundWind.speed > 15
                        ? 'Strong winds — consider holding for students/tandems'
                        : 'Conditions within normal limits',
                    ].map((rec, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300"
                      >
                        <span className="flex-shrink-0 w-5 h-5 rounded-full flex items-center justify-center bg-emerald-500 dark:bg-emerald-400 text-white text-xs font-bold mt-0.5">
                          {'\u2713'}
                        </span>
                        {rec}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* Phase 5 — Hourly trend timeline */}
            {trend && trend.entries.length > 0 && (
              <div className="mt-6 bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 p-6">
                <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
                  <div>
                    <h3 className="text-base font-semibold text-gray-900 dark:text-white">
                      Next {trend.entries.length}h Trend
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                      {trend.summary.headline}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {trend.summary.isDeteriorating && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                        DEGRADING
                      </span>
                    )}
                    {trend.summary.isImproving && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                        IMPROVING
                      </span>
                    )}
                    {trend.summary.firstHoldHour && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300">
                        Hold by {trend.summary.firstHoldHour}
                      </span>
                    )}
                  </div>
                </div>

                {/* Hour bars */}
                <div className="flex items-end gap-1 h-24">
                  {trend.entries.map((e) => {
                    const heightPct = Math.max(8, e.jumpabilityIndex);
                    const colorClass =
                      e.jumpStatus === 'GREEN'
                        ? 'bg-emerald-500'
                        : e.jumpStatus === 'YELLOW'
                          ? 'bg-amber-500'
                          : 'bg-red-500';
                    return (
                      <div key={e.hourIso} className="flex-1 flex flex-col items-center">
                        <div className="w-full flex items-end" style={{ height: '100%' }}>
                          <div
                            className={`w-full rounded-t ${colorClass} transition-all`}
                            style={{ height: `${heightPct}%` }}
                            title={`${e.hourLabel} · JI ${e.jumpabilityIndex} · ${e.windSpeedKts} kt${e.windGustKts ? ` G${e.windGustKts}` : ''}`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Hour labels */}
                <div className="flex gap-1 mt-1">
                  {trend.entries.map((e, i) => (
                    <div key={e.hourIso} className="flex-1 text-center">
                      {i === 0 || i === trend.entries.length - 1 || i === Math.floor(trend.entries.length / 2) ? (
                        <span className="text-xs text-gray-500 dark:text-gray-400 font-mono">{e.hourLabel}</span>
                      ) : null}
                    </div>
                  ))}
                </div>

                {/* Summary stats */}
                <div className="mt-4 grid grid-cols-3 gap-3 text-xs">
                  <div className="rounded border border-gray-200 dark:border-slate-700 p-2">
                    <p className="text-gray-500 dark:text-gray-400">Best</p>
                    <p className="font-bold text-emerald-600 dark:text-emerald-400">JI {trend.summary.bestJi}</p>
                    <p className="text-gray-500 dark:text-gray-400">{trend.summary.bestJiHour}</p>
                  </div>
                  <div className="rounded border border-gray-200 dark:border-slate-700 p-2">
                    <p className="text-gray-500 dark:text-gray-400">Average</p>
                    <p className="font-bold text-gray-900 dark:text-white">JI {trend.summary.averageJi}</p>
                  </div>
                  <div className="rounded border border-gray-200 dark:border-slate-700 p-2">
                    <p className="text-gray-500 dark:text-gray-400">Worst</p>
                    <p className="font-bold text-red-600 dark:text-red-400">JI {trend.summary.worstJi}</p>
                    <p className="text-gray-500 dark:text-gray-400">{trend.summary.worstJiHour}</p>
                  </div>
                </div>
              </div>
            )}

            {/* Phase 3 — Landing direction + override card */}
            {landing && (
              <div className={`mt-6 bg-white dark:bg-slate-800 rounded-lg border p-6 ${
                landing.active.source === 'OVERRIDE'
                  ? 'border-amber-300 dark:border-amber-700'
                  : 'border-gray-200 dark:border-slate-700'
              }`}>
                <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
                  <div>
                    <h3 className="text-base font-semibold text-gray-900 dark:text-white">
                      Landing Direction
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                      {landing.active.source === 'OVERRIDE'
                        ? 'Staff override active'
                        : 'Computed from current wind'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {landing.active.source === 'OVERRIDE' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                        <span className="w-1.5 h-1.5 rounded-full bg-current" />
                        OVERRIDE
                      </span>
                    ) : (
                      <ConfidenceChip
                        confidence={landing.active.confidence}
                        label={`Recommendation · ${landing.active.confidence}`}
                      />
                    )}
                    {canOverrideLanding && landing.active.source === 'OVERRIDE' && (
                      <button
                        type="button"
                        onClick={clearLandingOverride}
                        className="text-xs px-2 py-1 rounded border border-amber-300 text-amber-700 hover:bg-amber-50 dark:text-amber-300 dark:border-amber-700"
                      >
                        Clear override
                      </button>
                    )}
                    {canOverrideLanding && landing.active.source === 'RECOMMENDED' && (
                      <button
                        type="button"
                        onClick={() => {
                          setOverrideHeading(String(landing.recommended.headingDeg));
                          setOverridePattern(landing.recommended.patternHand);
                          setOverrideReason('');
                          setOverrideError(null);
                          setOverrideOpen(true);
                        }}
                        className="text-xs px-2 py-1 rounded bg-secondary-600 text-white hover:bg-secondary-700"
                      >
                        Set override
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Active panel */}
                  <div className={`rounded-lg border p-4 ${
                    landing.active.source === 'OVERRIDE'
                      ? 'border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-900/20'
                      : 'border-emerald-300 bg-emerald-50 dark:border-emerald-700 dark:bg-emerald-900/20'
                  }`}>
                    <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                      Active
                    </p>
                    <p className="mt-2 text-3xl font-bold text-gray-900 dark:text-white">
                      {landing.active.headingDeg}°
                    </p>
                    <p className="text-sm text-gray-700 dark:text-gray-200">
                      {landing.active.headingCompass} · {landing.active.patternHand} pattern
                    </p>
                    {landing.override && (
                      <div className="mt-3 pt-3 border-t border-amber-200 dark:border-amber-700/50">
                        <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">Reason</p>
                        <p className="text-sm text-gray-800 dark:text-gray-100">{landing.override.reason}</p>
                        {landing.override.setBy && (
                          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                            Set by {landing.override.setBy.firstName ?? ''} {landing.override.setBy.lastName ?? ''} ·{' '}
                            {new Date(landing.override.setAt).toLocaleString()}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Recommendation panel (always visible for comparison) */}
                  <div className="rounded-lg border border-gray-200 dark:border-slate-700 p-4">
                    <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                      System Recommendation
                    </p>
                    <p className="mt-2 text-3xl font-bold text-gray-900 dark:text-white">
                      {landing.recommended.headingDeg}°
                    </p>
                    <p className="text-sm text-gray-700 dark:text-gray-200">
                      {landing.recommended.headingCompass} · {landing.recommended.patternHand} pattern
                    </p>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <p className="text-gray-500 dark:text-gray-400">Headwind</p>
                        <p className="font-semibold text-gray-900 dark:text-white">{landing.recommended.headwindKts} kt</p>
                      </div>
                      <div>
                        <p className="text-gray-500 dark:text-gray-400">Gust spread</p>
                        <p className="font-semibold text-gray-900 dark:text-white">{landing.recommended.gustSpreadKts} kt</p>
                      </div>
                    </div>
                    {landing.recommended.isCalm && (
                      <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">Wind is calm — pattern advisory only.</p>
                    )}
                  </div>
                </div>

                {/* Notes */}
                {landing.notes.length > 0 && (
                  <ul className="mt-4 space-y-1">
                    {landing.notes.slice(0, 4).map((n, i) => (
                      <li key={i} className="text-xs text-gray-600 dark:text-gray-300">• {n}</li>
                    ))}
                  </ul>
                )}

                <p className="mt-3 text-xs text-gray-500 dark:text-gray-400 italic">{landing.advisory}</p>
              </div>
            )}

            {/* Override modal — Phase 3 */}
            {overrideOpen && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
                <div className="bg-white dark:bg-slate-800 rounded-lg shadow-xl max-w-md w-full p-6">
                  <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">
                    Override Landing Direction
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
                    All overrides are audit-logged and broadcast to every connected client.
                  </p>

                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Heading (°)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={359}
                    value={overrideHeading}
                    onChange={(e) => setOverrideHeading(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg dark:bg-slate-900 dark:text-white text-sm mb-3"
                  />

                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Pattern hand
                  </label>
                  <div className="flex gap-2 mb-3">
                    {(['LEFT', 'RIGHT'] as const).map((hand) => (
                      <button
                        key={hand}
                        type="button"
                        onClick={() => setOverridePattern(hand)}
                        className={`flex-1 px-3 py-2 rounded-lg border text-sm font-medium ${
                          overridePattern === hand
                            ? 'border-secondary-500 bg-secondary-50 text-secondary-700 dark:bg-secondary-900/30'
                            : 'border-gray-300 dark:border-slate-600 text-gray-700 dark:text-gray-300'
                        }`}
                      >
                        {hand}
                      </button>
                    ))}
                  </div>

                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Reason (required)
                  </label>
                  <textarea
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    rows={3}
                    placeholder="e.g. Wind shifted; recommendation lags"
                    className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg dark:bg-slate-900 dark:text-white text-sm mb-3"
                  />

                  {overrideError && (
                    <p className="text-xs text-red-600 dark:text-red-400 mb-3">{overrideError}</p>
                  )}

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setOverrideOpen(false)}
                      disabled={overrideSubmitting}
                      className="px-4 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={submitOverride}
                      disabled={overrideSubmitting}
                      className="px-4 py-2 text-sm bg-secondary-600 text-white rounded-lg hover:bg-secondary-700 disabled:opacity-50"
                    >
                      {overrideSubmitting ? 'Setting…' : 'Set Override'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Phase 2 Slice 1 — Drift, jump run, spot card (Phase 5 — discipline selector) */}
            {driftReport && (
              <div className="mt-6 bg-white dark:bg-slate-800 rounded-lg border border-gray-200 dark:border-slate-700 p-6">
                <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
                  <div>
                    <h3 className="text-base font-semibold text-gray-900 dark:text-white">
                      Jump Run, Drift &amp; Spot
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                      Read-only operational guidance — not a dispatch authorization
                      {driftReport.discipline && (
                        <> · <span className="font-medium">{driftReport.discipline.activity}</span> profile</>
                      )}
                    </p>
                  </div>
                  <ConfidenceChip
                    confidence={driftReport.confidence}
                    label={`${driftReport.confidence} · winds aloft from ${driftReport.windsAloftSource.replace(/_/g, ' ').toLowerCase()}`}
                  />
                </div>

                {/* Phase 5 — Discipline selector */}
                <div className="mb-4 flex flex-wrap gap-2">
                  {(['SPORT', 'TANDEM', 'STUDENT', 'WINGSUIT', 'HOP_N_POP', 'CANOPY_COURSE'] as const).map((act) => (
                    <button
                      key={act}
                      type="button"
                      onClick={() => setSelectedActivity(act)}
                      className={`text-xs px-3 py-1.5 rounded-full border transition ${
                        selectedActivity === act
                          ? 'bg-secondary-600 border-secondary-600 text-white'
                          : 'bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-600 text-gray-700 dark:text-gray-300 hover:border-secondary-300'
                      }`}
                    >
                      {act === 'HOP_N_POP' ? 'Hop & Pop' : act === 'CANOPY_COURSE' ? 'Canopy' : act.charAt(0) + act.slice(1).toLowerCase()}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Jump run */}
                  <div className="rounded-lg border border-gray-200 dark:border-slate-700 p-4">
                    <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">Jump Run</p>
                    <p className="mt-2 text-2xl font-bold text-gray-900 dark:text-white">
                      {driftReport.jumpRun.headingDeg}°
                    </p>
                    <p className="text-sm text-gray-600 dark:text-gray-300">{driftReport.jumpRun.headingCompass}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">{driftReport.jumpRun.rationale}</p>
                  </div>

                  {/* Freefall + canopy drift */}
                  <div className="rounded-lg border border-gray-200 dark:border-slate-700 p-4">
                    <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">Drift</p>
                    <div className="mt-2 space-y-1.5 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-gray-600 dark:text-gray-300">Freefall</span>
                        <span className="font-semibold text-gray-900 dark:text-white">
                          {driftReport.freefallDrift.distanceFt} ft {driftReport.freefallDrift.bearingCompass}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-gray-600 dark:text-gray-300">Canopy</span>
                        <span className="font-semibold text-gray-900 dark:text-white">
                          {driftReport.canopyDrift.distanceFt} ft {driftReport.canopyDrift.bearingCompass}
                        </span>
                      </div>
                      <div className="flex items-center justify-between border-t border-gray-200 dark:border-slate-700 pt-1.5 mt-1.5">
                        <span className="text-gray-700 dark:text-gray-200 font-semibold">Total</span>
                        <span className="font-bold text-gray-900 dark:text-white">
                          {driftReport.totalDrift.distanceFt} ft {driftReport.totalDrift.bearingCompass}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Spot recommendation */}
                  <div className="rounded-lg border border-secondary-300 dark:border-secondary-700 bg-secondary-50 dark:bg-secondary-900/20 p-4">
                    <p className="text-xs font-semibold text-secondary-700 dark:text-secondary-300 uppercase tracking-wide">Recommended Spot</p>
                    <p className="mt-2 text-2xl font-bold text-gray-900 dark:text-white">
                      {driftReport.spot.offsetFt} ft
                    </p>
                    <p className="text-sm text-gray-700 dark:text-gray-200">
                      {driftReport.spot.bearingCompass} of target
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">{driftReport.spot.description}</p>
                  </div>
                </div>

                {/* Winds aloft layer table */}
                <div className="mt-4">
                  <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-2">Winds Aloft</p>
                  <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-slate-700">
                    <table className="min-w-full text-xs">
                      <thead className="bg-gray-50 dark:bg-slate-900/50">
                        <tr className="text-left text-gray-500 dark:text-gray-400">
                          <th className="px-3 py-2 font-medium">Altitude</th>
                          <th className="px-3 py-2 font-medium">Speed</th>
                          <th className="px-3 py-2 font-medium">From</th>
                          <th className="px-3 py-2 font-medium">Source</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200 dark:divide-slate-700">
                        {driftReport.windsAloft.map((layer) => (
                          <tr key={layer.altitudeFt} className="text-gray-700 dark:text-gray-300">
                            <td className="px-3 py-2 font-mono">{layer.altitudeFt.toLocaleString()} ft</td>
                            <td className="px-3 py-2">{layer.windSpeedKts} kt</td>
                            <td className="px-3 py-2">{layer.bearingFromCompass} ({layer.windDirectionDeg}°)</td>
                            <td className="px-3 py-2">
                              <ConfidenceChip
                                confidence={layer.confidence}
                                label={layer.source.replace(/_/g, ' ').toLowerCase()}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <p className="mt-3 text-xs text-gray-500 dark:text-gray-400 italic">
                  {driftReport.advisory}
                </p>
              </div>
            )}

            {/* Source + Freshness Footer (Phase 1 §1.6 / Slice 1B) */}
            {summary && (
              <div className="mt-6 flex items-center justify-center gap-2 flex-wrap text-xs text-gray-400 dark:text-gray-500">
                <span>
                  Source: {summary.source}
                  {summary.fetchedAt &&
                    ` \u00B7 Updated ${new Date(summary.fetchedAt).toLocaleTimeString(
                      [],
                      { hour: '2-digit', minute: '2-digit' },
                    )}`}
                  {summary.freshnessLabel && ` \u00B7 ${summary.freshnessLabel}`}
                </span>
                {summary.confidence && (
                  <ConfidenceChip
                    confidence={summary.confidence}
                    label={summary.freshnessLabel || summary.confidence}
                  />
                )}
              </div>
            )}
          </>
      </div>
    </div>
  );
}
