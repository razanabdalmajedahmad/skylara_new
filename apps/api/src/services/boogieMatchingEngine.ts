import { PrismaClient } from "@prisma/client";

// ============================================================================
// BOOGIE MATCHING ENGINE — Event-requirement-based participant grouping.
//
// Previously contained platform-authored canopy / wing-loading / experience
// recommendations (e.g. "wing loading > 1.8 → warn", "< 100 jumps → recommend
// canopy coaching"). Those have been removed: SkyLara is a platform for
// records and approvals, not a canopy-progression authority. Any safety or
// downsizing gates for a boogie must come from:
//   - the event's explicit minJumps / minLicense / minTunnelHours / aadRequired
//     / ownRigRequired settings (authored by the boogie organizer), or
//   - the hosting dropzone's published DzPolicy documents (DOWNSIZING, SAFETY,
//     etc. — see dzPolicies routes), surfaced separately to users, or
//   - the dropzone's OperationalRule engine.
// ============================================================================

export interface MatchAssessment {
  registrationId: number;
  participantName: string;
  freefallFitScore: number;     // 0-100
  canopySafetyScore: number;    // 0-100
  tunnelReadinessScore: number; // 0-100
  gearReadinessScore: number;   // 0-100
  overallScore: number;         // 0-100
  suggestedGroup: string | null;
  suggestedDiscipline: string | null;
  blockers: string[];
  warnings: string[];
  explanation: string;
  confidence: 'STRONG_FIT' | 'GOOD_FIT' | 'NEEDS_REVIEW' | 'RISKY' | 'BLOCKED';
}

interface EventRequirements {
  minJumps?: number | null;
  minLicense?: string | null;
  minTunnelHours?: number | null;
  aadRequired?: boolean;
  ownRigRequired?: boolean;
  discipline?: string | null;
}

const LICENSE_RANK: Record<string, number> = { STUDENT: 0, A: 1, B: 2, C: 3, D: 4 };

export class BoogieMatchingEngine {
  constructor(private prisma: PrismaClient) {}

  async assessAll(boogieId: number): Promise<MatchAssessment[]> {
    const boogie = await this.prisma.boogie.findUnique({ where: { id: boogieId } });
    if (!boogie) return [];

    const registrations = await this.prisma.boogieRegistration.findMany({
      where: { boogieId, status: { in: ['APPROVED', 'PENDING'] } },
    });

    const requirements: EventRequirements = {
      minJumps: boogie.minJumps,
      minLicense: boogie.minLicense,
      minTunnelHours: boogie.minTunnelHours,
      aadRequired: boogie.aadRequired,
      ownRigRequired: boogie.ownRigRequired,
      discipline: boogie.discipline,
    };

    return registrations.map(reg => this.assessOne(reg, requirements));
  }

  private assessOne(reg: any, req: EventRequirements): MatchAssessment {
    const blockers: string[] = [];
    const warnings: string[] = [];

    // ── Neutral experience signal ──────────────────────────────────────
    // Observational only. The engine reports a jumps-based fit score so the
    // organizer has a summary number, but does NOT attach platform-authored
    // safety warnings or blockers to it. Whether a jumper is "ready" for
    // this boogie is the event organizer's + hosting DZ's call, not
    // SkyLara's.
    let freefallFit = 50;
    const jumps = reg.numberOfJumps || 0;
    if (jumps >= 500) freefallFit = 95;
    else if (jumps >= 200) freefallFit = 80;
    else if (jumps >= 100) freefallFit = 65;
    else if (jumps >= 50) freefallFit = 50;
    else if (jumps >= 25) freefallFit = 35;
    else freefallFit = 20;

    // ── Event-specified minimum jumps (organizer-authored) ─────────────
    if (req.minJumps && jumps < req.minJumps) {
      blockers.push(`Minimum ${req.minJumps} jumps required, has ${jumps}`);
      freefallFit = Math.max(0, freefallFit - 30);
    }

    // ── Event-specified minimum license (organizer-authored) ───────────
    const licenseLevel = LICENSE_RANK[reg.licenseType?.toUpperCase()] ?? -1;
    const reqLevel = req.minLicense ? (LICENSE_RANK[req.minLicense.toUpperCase()] ?? 0) : 0;
    if (licenseLevel < reqLevel) {
      blockers.push(`Minimum ${req.minLicense} license required, has ${reg.licenseType || 'None'}`);
    }

    // ── Canopy / wing-loading thresholds: REMOVED. ─────────────────────
    // These were platform-authored (e.g. "wing loading > 1.8 → warn"). If
    // the hosting dropzone has a DOWNSIZING or SAFETY policy, surface it
    // separately in the UI — do not bake platform rules here.
    //
    // Canopy score is kept as a metric surface but intentionally neutral;
    // it defaults to 70 (no platform signal) and only moves when the event
    // itself specifies a gear requirement the jumper fails.
    let canopyScore = 70;

    // ── Tunnel readiness — neutral observation ─────────────────────────
    let tunnelScore = 50;
    const tunnel = reg.tunnelTime || 0;
    if (tunnel >= 10) tunnelScore = 90;
    else if (tunnel >= 5) tunnelScore = 70;
    else if (tunnel >= 2) tunnelScore = 50;
    else if (tunnel > 0) tunnelScore = 30;
    else tunnelScore = 10;

    // ── Event-specified minimum tunnel time (organizer-authored) ───────
    if (req.minTunnelHours && tunnel < req.minTunnelHours) {
      warnings.push(`Event requires ${req.minTunnelHours}h tunnel time, has ${tunnel}h`);
    }

    // Gear Readiness
    let gearScore = 100;
    if (req.aadRequired && !reg.aadConfirmed) {
      blockers.push('AAD confirmation required');
      gearScore -= 40;
    }
    if (req.ownRigRequired && reg.gearOwnership !== 'OWN_RIG') {
      blockers.push('Own rig required, participant needs rental');
      gearScore -= 30;
    }
    if (reg.gearOwnership === 'RENTAL_NEEDED') {
      warnings.push('Needs rental gear — verify availability');
      gearScore -= 10;
    }

    // Overall score
    const overall = Math.round(
      freefallFit * 0.35 + canopyScore * 0.20 + tunnelScore * 0.15 + gearScore * 0.30
    );

    // Confidence level
    let confidence: MatchAssessment['confidence'] = 'GOOD_FIT';
    if (blockers.length > 0) confidence = 'BLOCKED';
    else if (overall >= 80) confidence = 'STRONG_FIT';
    else if (overall >= 60) confidence = 'GOOD_FIT';
    else if (overall >= 40) confidence = 'NEEDS_REVIEW';
    else confidence = 'RISKY';

    // Suggested group
    let suggestedGroup = null;
    const suggestedDiscipline = req.discipline || null;
    if (jumps >= 500) suggestedGroup = 'Advanced';
    else if (jumps >= 200) suggestedGroup = 'Intermediate+';
    else if (jumps >= 100) suggestedGroup = 'Intermediate';
    else suggestedGroup = 'Beginner/Coach';

    const explanation = blockers.length > 0
      ? `BLOCKED: ${blockers.join('; ')}`
      : `${confidence}: ${jumps} jumps, ${tunnel}h tunnel, ${reg.licenseType || 'no'} license. ${warnings.join('. ')}`;

    return {
      registrationId: reg.id,
      participantName: `${reg.firstName} ${reg.lastName}`,
      freefallFitScore: Math.max(0, Math.min(100, freefallFit)),
      canopySafetyScore: Math.max(0, Math.min(100, canopyScore)),
      tunnelReadinessScore: Math.max(0, Math.min(100, tunnelScore)),
      gearReadinessScore: Math.max(0, Math.min(100, gearScore)),
      overallScore: Math.max(0, Math.min(100, overall)),
      suggestedGroup,
      suggestedDiscipline,
      blockers,
      warnings,
      explanation,
      confidence,
    };
  }

  /**
   * Auto-build recommended groups from assessments.
   * Groups participants by skill band, respecting maxGroupSize.
   */
  async autoBuildGroups(boogieId: number, maxGroupSize: number = 8): Promise<{ groupsCreated: number; assignments: number }> {
    const assessments = await this.assessAll(boogieId);
    const eligible = assessments.filter(a => a.confidence !== 'BLOCKED');

    // Bucket by suggested group
    const buckets: Record<string, typeof eligible> = {};
    for (const a of eligible) {
      const band = a.suggestedGroup || 'Mixed';
      if (!buckets[band]) buckets[band] = [];
      buckets[band].push(a);
    }

    let groupsCreated = 0;
    let assignments = 0;

    for (const [band, members] of Object.entries(buckets)) {
      // Split into groups of maxGroupSize
      for (let i = 0; i < members.length; i += maxGroupSize) {
        const chunk = members.slice(i, i + maxGroupSize);
        const groupNum = Math.floor(i / maxGroupSize) + 1;

        const group = await this.prisma.boogieGroup.create({
          data: {
            boogieId,
            name: `${band} ${groupNum}`,
            groupType: 'JUMP',
            targetSkillBand: band.toUpperCase().replace(/[^A-Z]/g, '_'),
            maxSize: maxGroupSize,
            safetyFlags: [],
          },
        });

        for (const member of chunk) {
          await this.prisma.boogieGroupMember.create({
            data: {
              groupId: group.id,
              registrationId: member.registrationId,
              role: 'PARTICIPANT',
              fitScore: member.overallScore,
            },
          }).catch(() => {}); // Skip if already assigned
          assignments++;
        }
        groupsCreated++;
      }
    }

    return { groupsCreated, assignments };
  }
}
