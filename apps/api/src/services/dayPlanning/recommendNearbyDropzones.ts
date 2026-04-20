import { haversineKm } from "./geo";
import { computeBusynessScore } from "./busynessScore";
import { buildSuitabilityForUser, type SuitabilityActivity } from "./suitabilityForUser";

export type NearbyDzInput = {
  userId: number | null;
  lat: number;
  lng: number;
  radiusKm: number;
  limit: number;
};

export type NearbyDzRow = {
  id: number;
  uuid: string;
  name: string;
  slug: string;
  icaoCode: string | null;
  latitude: number;
  longitude: number;
  timezone: string;
  windLimitKnots: number;
  status: string;
  organization: { id: number; name: string };
};

export type NearbyDzRecommendation = {
  dropzone: NearbyDzRow & { distanceKm: number };
  weather: {
    overallDecision: "CLEAR" | "WARNING" | "HOLD";
    ji: number;
    jumpStatus: string;
    windSpeedKts: number;
    windGustKts: number | null;
    gustSpreadKts: number | null;
    windDirection: string;
    visibilityMiles: number;
    cloudBaseFt: number | null;
    source: string;
    fetchedAt: string;
    confidence: string;
    freshnessLabel: string;
  } | null;
  suitabilityForUser: {
    derived: { licenseBand: string; jumpBand: string; disciplineFocus: string };
    activities: Array<{ activity: string; decision: string; reasons: string[] }>;
    overallDecision: string;
  } | null;
  busyness: Awaited<ReturnType<typeof computeBusynessScore>>;
  reasons: string[];
  score: number;
};

export async function recommendNearbyDropzones(opts: {
  prisma: any;
  weatherThresholdEngine: { evaluate: (c: any, a: SuitabilityActivity[], ctx: any) => Promise<any> };
  readWeatherSummary: (dz: { id: number; name: string; latitude: number; longitude: number }) => Promise<any | null>;
  input: NearbyDzInput;
}): Promise<{ recommendations: NearbyDzRecommendation[]; note: string }> {
  const { prisma, weatherThresholdEngine, readWeatherSummary, input } = opts;
  const radiusKm = Math.max(1, Math.min(500, input.radiusKm));
  const limit = Math.max(1, Math.min(25, input.limit));

  const rows: NearbyDzRow[] = await prisma.dropzone.findMany({
    where: { status: "active" },
    select: {
      id: true,
      uuid: true,
      name: true,
      slug: true,
      icaoCode: true,
      latitude: true,
      longitude: true,
      timezone: true,
      windLimitKnots: true,
      status: true,
      organization: { select: { id: true, name: true } },
    },
    take: 2000, // bounded; still local-only. Can be indexed/geo-optimized later.
  });

  const origin = { lat: input.lat, lng: input.lng };
  const within = rows
    .map((dz) => ({
      dz,
      distanceKm: haversineKm(origin, { lat: Number(dz.latitude), lng: Number(dz.longitude) }),
    }))
    .filter((x) => Number.isFinite(x.distanceKm) && x.distanceKm <= radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit);

  const suitability =
    input.userId != null ? await buildSuitabilityForUser(prisma, { userId: input.userId, dropzoneId: 0 }) : null;
  const activitiesToEvaluate = suitability?.activitiesToEvaluate ?? (["FUN_JUMP", "STUDENT", "TANDEM"] as SuitabilityActivity[]);

  const recs: NearbyDzRecommendation[] = [];
  for (const item of within) {
    const dz = item.dz;
    const weather = await readWeatherSummary({
      id: dz.id,
      name: dz.name,
      latitude: Number(dz.latitude),
      longitude: Number(dz.longitude),
    });

    const busyness = await computeBusynessScore(prisma, dz.id);

    let suitabilityForUser: NearbyDzRecommendation["suitabilityForUser"] = null;
    let overallDecision = "UNKNOWN";
    if (weather) {
      const evaluation = await weatherThresholdEngine.evaluate(
        {
          windSpeedKnots: weather.current.windSpeedKts,
          windGustKnots: weather.current.windGustKts ?? undefined,
          visibilityMiles: weather.current.visibilityMiles,
          cloudCeilingFt: weather.current.cloudBaseFt ?? undefined,
          precipitationCode: weather.current.weatherCode,
        },
        activitiesToEvaluate,
        { dropzoneId: dz.id }
      );
      overallDecision = evaluation.overallDecision;
      suitabilityForUser = {
        derived: suitability?.derived ?? { licenseBand: "UNKNOWN", jumpBand: "UNKNOWN", disciplineFocus: "GENERAL" },
        activities: evaluation.activities,
        overallDecision: evaluation.overallDecision,
      };
    }

    // Scoring: distance + weather + busyness + freshness (heuristic).
    const distanceScore = Math.max(0, 100 - Math.round(item.distanceKm)); // 0–100-ish
    const weatherScore =
      !weather ? 0 :
        weather.overallDecision === "CLEAR" ? 100 :
          weather.overallDecision === "WARNING" ? 70 :
            30;
    const freshnessPenalty =
      !weather ? 50 :
        weather.confidence === "LIVE" ? 0 :
          weather.confidence === "RECENT" ? 5 :
            weather.confidence === "STALE" ? 15 : 40;
    const busynessPenalty =
      busyness.label === "quiet" ? 0 :
        busyness.label === "moderate" ? 5 :
          busyness.label === "busy" ? 12 : 20;

    const score = Math.max(
      0,
      Math.round(distanceScore * 0.35 + weatherScore * 0.55 - freshnessPenalty - busynessPenalty)
    );

    const reasons: string[] = [];
    reasons.push(`Distance: ${Math.round(item.distanceKm * 10) / 10} km`);
    if (weather) reasons.push(`Weather: ${weather.overallDecision} (JI ${weather.jumpabilityIndex}/100)`);
    reasons.push(`Busyness: ${busyness.label} (est.)`);
    if (suitabilityForUser) reasons.push(`For you: ${overallDecision}`);

    recs.push({
      dropzone: { ...dz, latitude: Number(dz.latitude), longitude: Number(dz.longitude), distanceKm: item.distanceKm },
      weather: weather
        ? {
            overallDecision: weather.overallDecision,
            ji: weather.jumpabilityIndex,
            jumpStatus: weather.jumpStatus,
            windSpeedKts: weather.current.windSpeedKts,
            windGustKts: weather.current.windGustKts,
            gustSpreadKts: weather.current.gustSpread,
            windDirection: weather.current.windDirection,
            visibilityMiles: weather.current.visibilityMiles,
            cloudBaseFt: weather.current.cloudBaseFt,
            source: weather.source,
            fetchedAt: weather.fetchedAt,
            confidence: weather.confidence,
            freshnessLabel: weather.freshnessLabel,
          }
        : null,
      suitabilityForUser,
      busyness,
      reasons,
      score,
    });
  }

  recs.sort((a, b) => b.score - a.score);

  return {
    recommendations: recs,
    note: "Heuristic ranking: distance + weather suitability + freshness + busyness estimate. Advisory only.",
  };
}

