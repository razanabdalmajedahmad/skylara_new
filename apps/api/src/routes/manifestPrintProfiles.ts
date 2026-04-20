/**
 * Manifest Print Profile + Weight + Print-Readiness routes.
 *
 * Phase 4 / Phase 5 / 2026-04-17. Spec:
 * docs/SkyLara_Manifest_Print_Profile_Final.md.
 *
 * ── Scope ───────────────────────────────────────────────────────────
 * Additive only. This file adds NEW endpoints; it does not modify or
 * re-route existing /manifest/* endpoints. The exit-order algorithm,
 * Load FSM, slot compliance gates, and live manifest board behaviour
 * are all untouched in this PR.
 *
 * ── Routes ──────────────────────────────────────────────────────────
 *   Profiles (DZ-scoped, write-gated):
 *     GET    /manifest-print-profiles?dropzoneId=X
 *     GET    /manifest-print-profiles/:id
 *     POST   /manifest-print-profiles
 *     PUT    /manifest-print-profiles/:id
 *     DELETE /manifest-print-profiles/:id                  (soft-delete)
 *     POST   /manifest-print-profiles/:id/set-default
 *
 *   Load print-readiness + weight (read-only):
 *     GET    /loads/:loadId/weight-summary
 *     GET    /loads/:loadId/print-readiness
 *
 * ── RBAC ────────────────────────────────────────────────────────────
 *   Reads  — authenticate only
 *   Writes — authenticate + DZ_MANAGER / DZ_OWNER / PLATFORM_ADMIN
 */
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate';
import { authorize } from '../middleware/authorize';
import { loadWeightSummary } from '../services/loadWeightService';
import { getPrintReadiness } from '../services/printReadinessService';

const WRITE_ROLES = ['DZ_MANAGER', 'DZ_OWNER', 'PLATFORM_ADMIN'] as const;

const ManifestColumnKeyValues = [
  'EXIT_ORDER',
  'JUMP_TYPE',
  'GROUP_NAMES',
  'CANOPY_SIZE',
  'LICENSE_LEVEL',
  'RIG_NUMBER',
  'BODY_WEIGHT',
  'EXIT_WEIGHT',
  'NOTES',
  'WARNINGS',
] as const;

const ManifestHighlightRuleKeyValues = [
  'TRACKING_CAUTION',
  'MISSING_DATA',
  'STUDENT_ROW',
  'TANDEM_ROW',
  'WINGSUIT_ROW',
  'MANUAL_REVIEW',
  'SPECIAL_LOAD',
] as const;

const ProfileCreateSchema = z.object({
  dropzoneId: z.number().int().positive(),
  name: z.string().min(1).max(120),
  description: z.string().optional(),
  appliesToScreen: z.boolean().optional(),
  appliesToPrint: z.boolean().optional(),
  isDefault: z.boolean().optional(),
  paperSize: z.enum(['A4', 'A3', 'LETTER', 'LEGAL']).optional(),
  orientation: z.enum(['PORTRAIT', 'LANDSCAPE']).optional(),
  fitMode: z.enum(['FIT_WIDTH', 'FIT_PAGE', 'SCALE_PERCENT']).optional(),
  scalePercent: z.number().int().min(25).max(200).nullable().optional(),
  fontSizePt: z.number().int().min(6).max(18).optional(),
  rowSpacingPt: z.number().int().min(0).max(12).optional(),
  colorMode: z.enum(['FULL_COLOR', 'GRAYSCALE', 'BLACK_ONLY']).optional(),
  includeLogo: z.boolean().optional(),
  includeTimestamp: z.boolean().optional(),
  includeLoadMetadata: z.boolean().optional(),
  columnSettings: z
    .array(
      z.object({
        columnKey: z.enum(ManifestColumnKeyValues),
        visibleOnScreen: z.boolean().optional(),
        visibleOnPrint: z.boolean().optional(),
        printOrder: z.number().int().min(0).max(100).optional(),
        widthPreset: z.enum(['NARROW', 'NORMAL', 'WIDE']).optional(),
      }),
    )
    .optional(),
  highlightRules: z
    .array(
      z.object({
        ruleKey: z.enum(ManifestHighlightRuleKeyValues),
        enabled: z.boolean().optional(),
        colorKey: z.string().min(1).max(40),
        appliesToScreen: z.boolean().optional(),
        appliesToPrint: z.boolean().optional(),
      }),
    )
    .optional(),
});

const ProfileUpdateSchema = ProfileCreateSchema.partial().omit({
  dropzoneId: true,
});

function parseIntId(value: unknown): number | null {
  const n = parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export async function manifestPrintProfileRoutes(fastify: FastifyInstance) {
  const { prisma } = fastify;

  // ──────────────────────────────────────────────────────────────────
  // GET /manifest-print-profiles?dropzoneId=X
  // ──────────────────────────────────────────────────────────────────
  fastify.get(
    '/manifest-print-profiles',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const query = request.query as { dropzoneId?: string };
      const dropzoneId = parseIntId(query.dropzoneId);
      if (!dropzoneId) {
        return reply
          .code(400)
          .send({ success: false, error: 'dropzoneId is required' });
      }
      const profiles = await prisma.manifestPrintProfile.findMany({
        where: { dropzoneId, deletedAt: null },
        include: {
          columnSettings: { orderBy: { printOrder: 'asc' } },
          highlightRules: true,
        },
        orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
      });
      return reply.send({ success: true, data: profiles });
    },
  );

  // GET /manifest-print-profiles/:id
  fastify.get(
    '/manifest-print-profiles/:id',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const id = parseIntId((request.params as { id?: string }).id);
      if (!id) {
        return reply.code(400).send({ success: false, error: 'Invalid id' });
      }
      const profile = await prisma.manifestPrintProfile.findUnique({
        where: { id },
        include: {
          columnSettings: { orderBy: { printOrder: 'asc' } },
          highlightRules: true,
        },
      });
      if (!profile || profile.deletedAt) {
        return reply.code(404).send({ success: false, error: 'Not found' });
      }
      return reply.send({ success: true, data: profile });
    },
  );

  // POST /manifest-print-profiles
  fastify.post(
    '/manifest-print-profiles',
    {
      preHandler: [authenticate, authorize([...WRITE_ROLES])],
    },
    async (request, reply) => {
      const parsed = ProfileCreateSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ success: false, error: parsed.error.flatten() });
      }
      const data = parsed.data;
      const userId = (request.user as { id?: number } | undefined)?.id;

      const created = await prisma.$transaction(async (tx) => {
        // If this profile is marked isDefault=true, clear any other
        // default for the DZ first. Keeps at most one default.
        if (data.isDefault === true) {
          await tx.manifestPrintProfile.updateMany({
            where: { dropzoneId: data.dropzoneId, isDefault: true },
            data: { isDefault: false },
          });
        }
        const profile = await tx.manifestPrintProfile.create({
          data: {
            dropzoneId: data.dropzoneId,
            name: data.name,
            description: data.description,
            appliesToScreen: data.appliesToScreen ?? true,
            appliesToPrint: data.appliesToPrint ?? true,
            isDefault: data.isDefault ?? false,
            paperSize: data.paperSize ?? 'A4',
            orientation: data.orientation ?? 'PORTRAIT',
            fitMode: data.fitMode ?? 'FIT_WIDTH',
            scalePercent: data.scalePercent ?? null,
            fontSizePt: data.fontSizePt ?? 10,
            rowSpacingPt: data.rowSpacingPt ?? 4,
            colorMode: data.colorMode ?? 'FULL_COLOR',
            includeLogo: data.includeLogo ?? true,
            includeTimestamp: data.includeTimestamp ?? true,
            includeLoadMetadata: data.includeLoadMetadata ?? true,
            createdByUserId: userId ?? null,
            updatedByUserId: userId ?? null,
          },
        });
        if (data.columnSettings?.length) {
          await tx.manifestPrintColumnSetting.createMany({
            data: data.columnSettings.map((c, idx) => ({
              profileId: profile.id,
              columnKey: c.columnKey,
              visibleOnScreen: c.visibleOnScreen ?? true,
              visibleOnPrint: c.visibleOnPrint ?? true,
              printOrder: c.printOrder ?? idx,
              widthPreset: c.widthPreset ?? 'NORMAL',
            })),
          });
        }
        if (data.highlightRules?.length) {
          await tx.manifestPrintHighlightRule.createMany({
            data: data.highlightRules.map((h) => ({
              profileId: profile.id,
              ruleKey: h.ruleKey,
              enabled: h.enabled ?? true,
              colorKey: h.colorKey,
              appliesToScreen: h.appliesToScreen ?? true,
              appliesToPrint: h.appliesToPrint ?? true,
            })),
          });
        }
        return profile;
      });

      const full = await prisma.manifestPrintProfile.findUnique({
        where: { id: created.id },
        include: {
          columnSettings: { orderBy: { printOrder: 'asc' } },
          highlightRules: true,
        },
      });
      return reply.code(201).send({ success: true, data: full });
    },
  );

  // PUT /manifest-print-profiles/:id
  fastify.put(
    '/manifest-print-profiles/:id',
    {
      preHandler: [authenticate, authorize([...WRITE_ROLES])],
    },
    async (request, reply) => {
      const id = parseIntId((request.params as { id?: string }).id);
      if (!id) {
        return reply.code(400).send({ success: false, error: 'Invalid id' });
      }
      const parsed = ProfileUpdateSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ success: false, error: parsed.error.flatten() });
      }
      const data = parsed.data;
      const existing = await prisma.manifestPrintProfile.findUnique({
        where: { id },
      });
      if (!existing || existing.deletedAt) {
        return reply.code(404).send({ success: false, error: 'Not found' });
      }
      const userId = (request.user as { id?: number } | undefined)?.id;

      const updated = await prisma.$transaction(async (tx) => {
        if (data.isDefault === true) {
          await tx.manifestPrintProfile.updateMany({
            where: {
              dropzoneId: existing.dropzoneId,
              isDefault: true,
              NOT: { id },
            },
            data: { isDefault: false },
          });
        }
        await tx.manifestPrintProfile.update({
          where: { id },
          data: {
            name: data.name ?? undefined,
            description: data.description ?? undefined,
            appliesToScreen: data.appliesToScreen ?? undefined,
            appliesToPrint: data.appliesToPrint ?? undefined,
            isDefault: data.isDefault ?? undefined,
            paperSize: data.paperSize ?? undefined,
            orientation: data.orientation ?? undefined,
            fitMode: data.fitMode ?? undefined,
            scalePercent:
              data.scalePercent === undefined ? undefined : data.scalePercent,
            fontSizePt: data.fontSizePt ?? undefined,
            rowSpacingPt: data.rowSpacingPt ?? undefined,
            colorMode: data.colorMode ?? undefined,
            includeLogo: data.includeLogo ?? undefined,
            includeTimestamp: data.includeTimestamp ?? undefined,
            includeLoadMetadata: data.includeLoadMetadata ?? undefined,
            updatedByUserId: userId ?? existing.updatedByUserId,
          },
        });
        if (data.columnSettings) {
          await tx.manifestPrintColumnSetting.deleteMany({
            where: { profileId: id },
          });
          if (data.columnSettings.length > 0) {
            await tx.manifestPrintColumnSetting.createMany({
              data: data.columnSettings.map((c, idx) => ({
                profileId: id,
                columnKey: c.columnKey,
                visibleOnScreen: c.visibleOnScreen ?? true,
                visibleOnPrint: c.visibleOnPrint ?? true,
                printOrder: c.printOrder ?? idx,
                widthPreset: c.widthPreset ?? 'NORMAL',
              })),
            });
          }
        }
        if (data.highlightRules) {
          await tx.manifestPrintHighlightRule.deleteMany({
            where: { profileId: id },
          });
          if (data.highlightRules.length > 0) {
            await tx.manifestPrintHighlightRule.createMany({
              data: data.highlightRules.map((h) => ({
                profileId: id,
                ruleKey: h.ruleKey,
                enabled: h.enabled ?? true,
                colorKey: h.colorKey,
                appliesToScreen: h.appliesToScreen ?? true,
                appliesToPrint: h.appliesToPrint ?? true,
              })),
            });
          }
        }
        return tx.manifestPrintProfile.findUnique({
          where: { id },
          include: {
            columnSettings: { orderBy: { printOrder: 'asc' } },
            highlightRules: true,
          },
        });
      });
      return reply.send({ success: true, data: updated });
    },
  );

  // DELETE /manifest-print-profiles/:id  (soft-delete)
  fastify.delete(
    '/manifest-print-profiles/:id',
    {
      preHandler: [authenticate, authorize([...WRITE_ROLES])],
    },
    async (request, reply) => {
      const id = parseIntId((request.params as { id?: string }).id);
      if (!id) {
        return reply.code(400).send({ success: false, error: 'Invalid id' });
      }
      const existing = await prisma.manifestPrintProfile.findUnique({
        where: { id },
      });
      if (!existing) {
        return reply.code(404).send({ success: false, error: 'Not found' });
      }
      if (existing.isDefault) {
        return reply.code(409).send({
          success: false,
          error: 'Cannot delete the default profile; set another default first',
        });
      }
      await prisma.manifestPrintProfile.update({
        where: { id },
        data: { deletedAt: new Date() },
      });
      return reply.send({ success: true });
    },
  );

  // POST /manifest-print-profiles/:id/set-default
  fastify.post(
    '/manifest-print-profiles/:id/set-default',
    {
      preHandler: [authenticate, authorize([...WRITE_ROLES])],
    },
    async (request, reply) => {
      const id = parseIntId((request.params as { id?: string }).id);
      if (!id) {
        return reply.code(400).send({ success: false, error: 'Invalid id' });
      }
      const existing = await prisma.manifestPrintProfile.findUnique({
        where: { id },
      });
      if (!existing || existing.deletedAt) {
        return reply.code(404).send({ success: false, error: 'Not found' });
      }
      await prisma.$transaction([
        prisma.manifestPrintProfile.updateMany({
          where: {
            dropzoneId: existing.dropzoneId,
            isDefault: true,
            NOT: { id },
          },
          data: { isDefault: false },
        }),
        prisma.manifestPrintProfile.update({
          where: { id },
          data: { isDefault: true },
        }),
      ]);
      return reply.send({ success: true });
    },
  );

  // ──────────────────────────────────────────────────────────────────
  // Load-level weight + readiness reads
  // ──────────────────────────────────────────────────────────────────
  fastify.get(
    '/loads/:loadId/weight-summary',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const loadId = parseIntId((request.params as { loadId?: string }).loadId);
      if (!loadId) {
        return reply
          .code(400)
          .send({ success: false, error: 'Invalid loadId' });
      }
      const summary = await loadWeightSummary(prisma, loadId);
      if (!summary) {
        return reply
          .code(404)
          .send({ success: false, error: 'Load not found' });
      }
      return reply.send({ success: true, data: summary });
    },
  );

  fastify.get(
    '/loads/:loadId/print-readiness',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const loadId = parseIntId((request.params as { loadId?: string }).loadId);
      if (!loadId) {
        return reply
          .code(400)
          .send({ success: false, error: 'Invalid loadId' });
      }
      const readiness = await getPrintReadiness(prisma, loadId);
      if (!readiness) {
        return reply
          .code(404)
          .send({ success: false, error: 'Load not found' });
      }
      return reply.send({ success: true, data: readiness });
    },
  );

  // ═══════════════════════════════════════════════════════════════════════
  // Final print snapshots — Phase 1 freeze workflow (Section 5 of spec)
  // Draft is always legal; freeze requires print-readiness canFreeze=true;
  // supersession is handled when a NEW version is generated after a freeze.
  // ═══════════════════════════════════════════════════════════════════════

  const SNAPSHOT_ROLES = [
    ...WRITE_ROLES,
    'MANIFEST_STAFF',
    'DZ_OPERATOR',
  ] as const;

  async function buildManifestJsonSnapshot(loadId: number) {
    const load = await prisma.load.findUnique({
      where: { id: loadId },
      select: {
        id: true,
        uuid: true,
        dropzoneId: true,
        status: true,
        scheduledAt: true,
        exitAltitudeFt: true,
        notes: true,
        aircraft: {
          select: { id: true, registration: true, model: true, maxCapacity: true },
        },
        pilot: { select: { id: true, firstName: true, lastName: true } },
        secondPilot: { select: { id: true, firstName: true, lastName: true } },
        slots: {
          orderBy: [{ exitGroup: 'asc' }, { exitOrder: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            position: true,
            exitGroup: true,
            exitOrder: true,
            jumpType: true,
            slotType: true,
            status: true,
            weight: true,
            bodyWeightKg: true,
            equipmentWeightKg: true,
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                athlete: { select: { licenseLevel: true } },
              },
            },
          },
        },
      },
    });
    return load;
  }

  // POST /loads/:loadId/print-snapshots — generate a new DRAFT snapshot
  fastify.post(
    '/loads/:loadId/print-snapshots',
    { preHandler: [authenticate, authorize([...SNAPSHOT_ROLES])] },
    async (request, reply) => {
      const loadId = parseIntId((request.params as { loadId?: string }).loadId);
      if (!loadId) return reply.code(400).send({ success: false, error: 'Invalid loadId' });

      const body = (request.body ?? {}) as { profileId?: string };
      const load = await prisma.load.findUnique({ where: { id: loadId }, select: { id: true, dropzoneId: true } });
      if (!load) return reply.code(404).send({ success: false, error: 'Load not found' });

      // Default to the DZ's default profile when one isn't supplied.
      let profileId = body.profileId ?? null;
      if (!profileId) {
        const def = await prisma.manifestPrintProfile.findFirst({
          where: { dropzoneId: load.dropzoneId, isDefault: true, deletedAt: null },
          select: { id: true },
        });
        profileId = def?.id ?? null;
      }
      if (!profileId) {
        return reply
          .code(409)
          .send({ success: false, error: 'No default manifest print profile set for this dropzone' });
      }

      const [manifestSnapshot, weight, readiness] = await Promise.all([
        buildManifestJsonSnapshot(loadId),
        loadWeightSummary(prisma, loadId),
        getPrintReadiness(prisma, loadId),
      ]);

      // Next version number per load.
      const lastVersion = await prisma.finalLoadPrintSnapshot.findFirst({
        where: { loadId },
        orderBy: { versionNumber: 'desc' },
        select: { versionNumber: true, id: true, isFrozen: true },
      });
      const nextVersion = (lastVersion?.versionNumber ?? 0) + 1;

      const snapshot = await prisma.finalLoadPrintSnapshot.create({
        data: {
          loadId,
          dropzoneId: load.dropzoneId ?? 0,
          printProfileId: profileId,
          versionNumber: nextVersion,
          manifestJsonSnapshot: (manifestSnapshot ?? {}) as any,
          loadWeightSummaryJson: (weight ?? {}) as any,
          safetyNotesJson: [] as any,
          warningsJson: (readiness?.warnings ?? []) as any,
          printReadinessAtGen: (readiness?.state ?? 'DRAFT') as any,
          generatedByUserId: parseInt(String((request as any).user?.sub)) || null,
          isFrozen: false,
        },
      });

      return reply.code(201).send({ success: true, data: snapshot });
    },
  );

  // GET /loads/:loadId/print-snapshots — list snapshots for a load
  fastify.get(
    '/loads/:loadId/print-snapshots',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const loadId = parseIntId((request.params as { loadId?: string }).loadId);
      if (!loadId) return reply.code(400).send({ success: false, error: 'Invalid loadId' });
      const snapshots = await prisma.finalLoadPrintSnapshot.findMany({
        where: { loadId },
        orderBy: { versionNumber: 'desc' },
        select: {
          id: true,
          versionNumber: true,
          isFrozen: true,
          generatedAt: true,
          frozenAt: true,
          supersededBySnapshotId: true,
          printReadinessAtGen: true,
          printProfileId: true,
        },
      });
      return reply.send({ success: true, data: snapshots });
    },
  );

  // GET /print-snapshots/:id — fetch a single snapshot (for the print view page)
  fastify.get(
    '/print-snapshots/:id',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const id = parseIntId((request.params as { id?: string }).id);
      if (!id) return reply.code(400).send({ success: false, error: 'Invalid id' });
      const snapshot = await prisma.finalLoadPrintSnapshot.findUnique({
        where: { id },
        include: {
          printProfile: {
            include: {
              columnSettings: { orderBy: { printOrder: 'asc' } },
              highlightRules: true,
            },
          },
        },
      });
      if (!snapshot) return reply.code(404).send({ success: false, error: 'Snapshot not found' });
      return reply.send({ success: true, data: snapshot });
    },
  );

  // POST /loads/:loadId/print-snapshots/:versionNumber/freeze — mark a snapshot frozen
  fastify.post(
    '/loads/:loadId/print-snapshots/:versionNumber/freeze',
    { preHandler: [authenticate, authorize([...SNAPSHOT_ROLES])] },
    async (request, reply) => {
      const loadId = parseIntId((request.params as { loadId?: string }).loadId);
      const versionNumber = parseIntId((request.params as { versionNumber?: string }).versionNumber);
      if (!loadId || !versionNumber) {
        return reply.code(400).send({ success: false, error: 'Invalid loadId or versionNumber' });
      }

      const snapshot = await prisma.finalLoadPrintSnapshot.findUnique({
        where: { loadId_versionNumber: { loadId, versionNumber } },
      });
      if (!snapshot) return reply.code(404).send({ success: false, error: 'Snapshot not found' });
      if (snapshot.isFrozen) {
        return reply.code(409).send({ success: false, error: 'Snapshot already frozen' });
      }

      // Verify freeze is allowed right now.
      const readiness = await getPrintReadiness(prisma, loadId);
      if (readiness && !readiness.canFreeze && readiness.state !== 'FINAL_FROZEN') {
        return reply.code(409).send({
          success: false,
          error: 'Freeze blocked',
          blockers: readiness.blockers.forFreeze,
          state: readiness.state,
        });
      }

      const now = new Date();
      const userId = parseInt(String((request as any).user?.sub)) || null;

      // If there's an existing active (unsuperseded) frozen snapshot on this load, mark
      // it as superseded by this new freeze — preserves the audit trail of post-freeze edits.
      const activeFrozen = await prisma.finalLoadPrintSnapshot.findFirst({
        where: { loadId, isFrozen: true, supersededBySnapshotId: null, id: { not: snapshot.id } },
        select: { id: true },
      });

      const [frozen] = await prisma.$transaction([
        prisma.finalLoadPrintSnapshot.update({
          where: { id: snapshot.id },
          data: { isFrozen: true, frozenAt: now, frozenByUserId: userId },
        }),
        ...(activeFrozen
          ? [
              prisma.finalLoadPrintSnapshot.update({
                where: { id: activeFrozen.id },
                data: { supersededBySnapshotId: snapshot.id },
              }),
            ]
          : []),
      ]);

      return reply.send({ success: true, data: frozen });
    },
  );
}
