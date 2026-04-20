import { PrismaClient } from "@prisma/client";
import { ValidationGatesService, GateResult } from "./validationGates";

// ──────────────────────────────────────────────────────────────────────
// ManifestIssueService — aggregator that turns the raw compliance-gate
// output plus load-level operational signals into a single flat issue
// list that the dashboard can render on load cards and detail pages.
//
// Each issue carries:
//   • severity (BLOCKING | WARNING | INFO)
//   • source (COMPLIANCE | OPERATIONAL | WEATHER | AIRCRAFT | PILOT)
//   • a machine-readable code (WAIVER, LICENSE, LOAD_HELD, PAYLOAD_OVER, …)
//   • scope (which load, which slot, which user the issue belongs to)
//   • plain-operational-language message
//   • a fixPath / fixLabel the operator can click to go directly to the
//     right place to resolve it
//   • canOverride + overrideRoles when the underlying gate was overridable
//
// This service is READ-ONLY. It never mutates state. It calls
// ValidationGatesService for slot-level compliance and reads the load +
// aircraft + hold tables directly to synthesize load-level issues.
//
// Reuses:
//   - ValidationGatesService.checkCompliance for per-slot gates
//   - Existing Load.aircraft.maxWeight / maxCapacity columns
//   - AircraftStatus enum (ACTIVE, MX_HOLD, …)
//   - WeatherHold model (optional — synthesized if a hold is active)
// ──────────────────────────────────────────────────────────────────────

export type ManifestIssueSeverity = "BLOCKING" | "WARNING" | "INFO";

export type ManifestIssueSource =
  | "COMPLIANCE"
  | "OPERATIONAL"
  | "WEATHER"
  | "AIRCRAFT"
  | "PILOT";

export interface ManifestIssue {
  id: string;
  severity: ManifestIssueSeverity;
  source: ManifestIssueSource;
  code: string;
  scope: {
    loadId: number;
    slotId?: number;
    userId?: number;
    userName?: string;
  };
  message: string;
  fixPath: string;
  fixLabel: string;
  canOverride: boolean;
  overrideRoles: string[];
  createdAt: string;
}

export interface LoadIssueReport {
  loadId: number;
  issues: ManifestIssue[];
  blockingCount: number;
  warningCount: number;
  infoCount: number;
  checkedAt: string;
}

// ──────────────────────────────────────────────────────────────────────
// Deep-link routing table
//
// Given a compliance gate code (or a synthesized operational code), return
// the correct place inside the dashboard to fix the issue. Used by the
// issue aggregator to build click-through buttons.
// ──────────────────────────────────────────────────────────────────────

interface FixLink {
  path: string;
  label: string;
}

function deepLinkForComplianceGate(
  gate: string,
  userId: number | undefined,
  loadId: number,
): FixLink {
  const uid = userId ?? 0;
  switch (gate) {
    case "WAIVER":
      return { path: `/dashboard/athletes/${uid}?tab=waiver`, label: "Open waiver" };
    case "LICENSE":
      return { path: `/dashboard/athletes/${uid}?tab=license`, label: "Verify license" };
    case "CURRENCY":
      return { path: `/dashboard/athletes/${uid}?tab=jumps`, label: "Review currency" };
    case "GEAR_CHECK":
      return { path: `/dashboard/gear?user=${uid}`, label: "Run gear check" };
    case "RESERVE_REPACK":
      return { path: `/dashboard/gear?user=${uid}&filter=reserve`, label: "Open reserve repack" };
    case "AAD":
      return { path: `/dashboard/gear?user=${uid}&filter=aad`, label: "Open AAD" };
    case "RIG_MAINTENANCE":
      return { path: `/dashboard/gear?user=${uid}&filter=rig`, label: "Open rig" };
    case "WEIGHT":
      return { path: `/dashboard/athletes/${uid}?tab=profile`, label: "Update weight" };
    case "PILOT_DUTY":
      return { path: `/dashboard/manifest/${loadId}`, label: "Review pilot duty" };
    case "AIRCRAFT_AIRWORTHINESS":
      return { path: `/dashboard/manifest/${loadId}`, label: "Open aircraft status" };
    default:
      return { path: `/dashboard/athletes/${uid}`, label: "Open jumper profile" };
  }
}

function deepLinkForOperationalCode(code: string, loadId: number): FixLink {
  switch (code) {
    case "LOAD_HELD":
      return { path: `/dashboard/manifest/${loadId}?action=release-hold`, label: "Release hold" };
    case "LOAD_DELAYED":
      return { path: `/dashboard/manifest/${loadId}?action=review-delay`, label: "Review delay" };
    case "WEATHER_HOLD_ACTIVE":
      return { path: `/dashboard/weather`, label: "Open weather ops" };
    case "PAYLOAD_OVER":
      return { path: `/dashboard/manifest/${loadId}?action=review-payload`, label: "Review payload" };
    case "PAYLOAD_MARGIN_LOW":
      return { path: `/dashboard/manifest/${loadId}?action=review-payload`, label: "Review payload" };
    case "PILOT_MISSING":
      return { path: `/dashboard/manifest/${loadId}?action=change-pilot`, label: "Assign pilot" };
    case "SECOND_PILOT_MISSING":
      return { path: `/dashboard/manifest/${loadId}?action=change-pilot`, label: "Assign second pilot" };
    case "AIRCRAFT_MISSING":
      return { path: `/dashboard/manifest/${loadId}?action=change-aircraft`, label: "Assign aircraft" };
    case "AIRCRAFT_MX_HOLD":
      return { path: `/dashboard/aircraft`, label: "Open aircraft" };
    case "LOAD_NO_SLOTS":
      return { path: `/dashboard/manifest/${loadId}`, label: "Add jumpers" };
    default:
      return { path: `/dashboard/manifest/${loadId}`, label: "Open load" };
  }
}

// Gate → issue source mapping (compliance gates split into jumper- vs
// load-level source so the UI can group them differently).
function sourceForGate(gate: string): ManifestIssueSource {
  if (gate === "PILOT_DUTY") return "PILOT";
  if (gate === "AIRCRAFT_AIRWORTHINESS") return "AIRCRAFT";
  return "COMPLIANCE";
}

// Gate → severity mapping: FAIL → BLOCKING, WARNING → WARNING. NOT_CHECKED
// and PASS are filtered out (we only surface problems).
function severityForGateStatus(status: string): ManifestIssueSeverity | null {
  if (status === "FAIL") return "BLOCKING";
  if (status === "WARNING") return "WARNING";
  return null;
}

export class ManifestIssueService {
  constructor(
    private prisma: PrismaClient,
    private validationGates: ValidationGatesService,
  ) {}

  async getLoadIssues(loadId: number, dropzoneId: number): Promise<LoadIssueReport> {
    const issues: ManifestIssue[] = [];
    const now = new Date().toISOString();

    // Tenant-scoped load fetch with everything we need to synthesize the
    // load-level issues in one pass. Include the Phase A5 operational
    // weight columns so we can sum payload correctly.
    const load: any = await this.prisma.load.findFirst({
      where: { id: loadId, dropzoneId },
      include: {
        slots: {
          where: { status: { not: "CANCELLED" } },
          include: { user: { select: { id: true, firstName: true, lastName: true } } },
        },
        aircraft: {
          select: {
            id: true,
            registration: true,
            status: true,
            maxCapacity: true,
            maxWeight: true,
            next100hrDue: true,
            annualDue: true,
          },
        },
      },
    });

    if (!load) {
      return {
        loadId,
        issues: [],
        blockingCount: 0,
        warningCount: 0,
        infoCount: 0,
        checkedAt: now,
      };
    }

    // ── 1. Per-slot compliance gates ─────────────────────────────────
    // Run the existing ValidationGatesService for each manifested jumper
    // and lift FAIL/WARNING gates into the issue list with deep-links.
    for (const slot of load.slots) {
      if (!slot.userId) continue;
      try {
        const compliance = await this.validationGates.checkCompliance(
          slot.userId,
          dropzoneId,
          slot.weight ?? undefined,
          slot.slotType ?? undefined,
        );
        const userName = slot.user
          ? `${slot.user.firstName} ${slot.user.lastName}`.trim()
          : undefined;
        for (const gate of compliance.gates) {
          const severity = severityForGateStatus(gate.status);
          if (!severity) continue;
          const link = deepLinkForComplianceGate(gate.gate, slot.userId, loadId);
          issues.push({
            id: `slot:${slot.id}:${gate.gate}`,
            severity,
            source: sourceForGate(gate.gate),
            code: gate.gate,
            scope: { loadId, slotId: slot.id, userId: slot.userId, userName },
            message: gate.message,
            fixPath: link.path,
            fixLabel: link.label,
            canOverride: gate.canOverride,
            overrideRoles: gate.overrideRoles ?? [],
            createdAt: now,
          });
        }
      } catch {
        // If checkCompliance blows up for one slot, we keep going — the
        // rest of the load should still render. Add an INFO issue so the
        // operator can see that a slot's compliance couldn't be checked.
        issues.push({
          id: `slot:${slot.id}:COMPLIANCE_ERROR`,
          severity: "INFO",
          source: "COMPLIANCE",
          code: "COMPLIANCE_ERROR",
          scope: {
            loadId,
            slotId: slot.id,
            userId: slot.userId ?? undefined,
          },
          message: "Compliance check unavailable for this jumper",
          fixPath: `/dashboard/athletes/${slot.userId}`,
          fixLabel: "Open jumper",
          canOverride: false,
          overrideRoles: [],
          createdAt: now,
        });
      }
    }

    // ── 2. Load-level operational issues ─────────────────────────────
    // Aircraft missing / MX hold
    if (!load.aircraft) {
      issues.push(this.makeOpIssue(loadId, "AIRCRAFT_MISSING", "BLOCKING", "AIRCRAFT", "No aircraft assigned to this load"));
    } else if ((load.aircraft.status as string) === "MX_HOLD") {
      issues.push(
        this.makeOpIssue(
          loadId,
          "AIRCRAFT_MX_HOLD",
          "BLOCKING",
          "AIRCRAFT",
          `Aircraft ${load.aircraft.registration} is on maintenance hold`,
        ),
      );
    }

    // Pilot missing
    if (!load.pilotId) {
      issues.push(this.makeOpIssue(loadId, "PILOT_MISSING", "BLOCKING", "PILOT", "No pilot assigned to this load"));
    }

    // Capacity / payload synthesis — use slot count + estimated
    // operational weight (body + 12kg equipment) to flag overweight
    // and low-margin loads. When body weight is missing we still count
    // the slot but flag it separately so the operator knows the estimate
    // is incomplete.
    if (load.aircraft && load.slots.length > 0) {
      const maxKg = load.aircraft.maxWeight
        ? Number(load.aircraft.maxWeight) * 0.453592
        : 0;
      // Prefer the persisted operationalWeightKg (Phase A5) which already
      // includes the +12 kg equipment buffer. Fall back to the legacy lbs
      // body weight conversion for rows that haven't been re-manifested
      // since the migration.
      const estimatedKg = load.slots.reduce((sum: number, s: any) => {
        if (s.operationalWeightKg != null) return sum + Number(s.operationalWeightKg);
        const bodyKg = s.weight ? Number(s.weight) * 0.453592 : 0;
        const equip = s.equipmentWeightKg != null ? Number(s.equipmentWeightKg) : 12;
        return sum + bodyKg + equip;
      }, 0);
      if (maxKg > 0 && estimatedKg > maxKg) {
        issues.push(
          this.makeOpIssue(
            loadId,
            "PAYLOAD_OVER",
            "BLOCKING",
            "OPERATIONAL",
            `Estimated payload ${Math.round(estimatedKg)} kg exceeds aircraft MTOW ${Math.round(maxKg)} kg`,
          ),
        );
      } else if (maxKg > 0 && estimatedKg > maxKg * 0.9) {
        issues.push(
          this.makeOpIssue(
            loadId,
            "PAYLOAD_MARGIN_LOW",
            "WARNING",
            "OPERATIONAL",
            `Estimated payload ${Math.round(estimatedKg)} kg is within 10% of aircraft MTOW ${Math.round(maxKg)} kg`,
          ),
        );
      }
    }

    // Empty load info
    if (load.slots.length === 0) {
      issues.push(
        this.makeOpIssue(loadId, "LOAD_NO_SLOTS", "INFO", "OPERATIONAL", "No jumpers manifested yet"),
      );
    }

    // ── 3. Active hold via the new LoadHold overlay table ────────────
    // The LoadHold model is Phase A4. Until that migration lands, this
    // lookup is best-effort via a raw query that returns [] gracefully
    // if the table doesn't exist yet. Once the migration runs, this
    // surfaces real hold rows as BLOCKING issues.
    try {
      const rawHolds: any[] = await (this.prisma as any).loadHold?.findMany?.({
        where: { loadId, releasedAt: null },
        orderBy: { createdAt: "desc" },
      }) ?? [];
      for (const hold of rawHolds) {
        issues.push({
          id: `load:${loadId}:HOLD:${hold.id}`,
          severity: "BLOCKING",
          source: "OPERATIONAL",
          code: "LOAD_HELD",
          scope: { loadId },
          message: `Load is on hold: ${hold.reasonCode}${hold.reasonDetail ? ` — ${hold.reasonDetail}` : ""}`,
          fixPath: `/dashboard/manifest/${loadId}?action=release-hold&holdId=${hold.id}`,
          fixLabel: "Release hold",
          canOverride: false,
          overrideRoles: [],
          createdAt: (hold.createdAt as Date).toISOString(),
        });
      }
    } catch {
      // LoadHold table not yet migrated; ignore silently.
    }

    // ── 4. Weather hold overlay ───────────────────────────────────────
    // WeatherHold model already exists. Query for an active one and
    // synthesize a BLOCKING issue if the DZ is weather-held.
    try {
      const activeWeatherHold: any = await (this.prisma as any).weatherHold?.findFirst?.({
        where: { dropzoneId, releasedAt: null },
        orderBy: { activatedAt: "desc" },
      });
      if (activeWeatherHold) {
        issues.push({
          id: `dz:${dropzoneId}:WEATHER_HOLD`,
          severity: "BLOCKING",
          source: "WEATHER",
          code: "WEATHER_HOLD_ACTIVE",
          scope: { loadId },
          message:
            activeWeatherHold.reason || "Weather hold active at the dropzone",
          fixPath: `/dashboard/weather`,
          fixLabel: "Open weather ops",
          canOverride: true,
          overrideRoles: ["DZ_MANAGER", "DZ_OWNER"],
          createdAt: (activeWeatherHold.activatedAt as Date).toISOString(),
        });
      }
    } catch {
      // Model not present or query shape different; skip silently.
    }

    // ── 5. Sort: BLOCKING first, then WARNING, then INFO ─────────────
    const severityRank: Record<ManifestIssueSeverity, number> = {
      BLOCKING: 0,
      WARNING: 1,
      INFO: 2,
    };
    issues.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

    const blockingCount = issues.filter((i) => i.severity === "BLOCKING").length;
    const warningCount = issues.filter((i) => i.severity === "WARNING").length;
    const infoCount = issues.filter((i) => i.severity === "INFO").length;

    return { loadId, issues, blockingCount, warningCount, infoCount, checkedAt: now };
  }

  private makeOpIssue(
    loadId: number,
    code: string,
    severity: ManifestIssueSeverity,
    source: ManifestIssueSource,
    message: string,
  ): ManifestIssue {
    const link = deepLinkForOperationalCode(code, loadId);
    return {
      id: `load:${loadId}:${code}`,
      severity,
      source,
      code,
      scope: { loadId },
      message,
      fixPath: link.path,
      fixLabel: link.label,
      canOverride: false,
      overrideRoles: [],
      createdAt: new Date().toISOString(),
    };
  }
}

export function createManifestIssueService(
  prisma: PrismaClient,
  validationGates: ValidationGatesService,
): ManifestIssueService {
  return new ManifestIssueService(prisma, validationGates);
}
