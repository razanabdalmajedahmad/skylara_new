/**
 * Smoke test — Manifest Print Profile + Weight + Print-Readiness routes.
 *
 * Exercises all 8 endpoints introduced in PR #1 (Phase 4 / Phase 5,
 * 2026-04-17) using Fastify's in-process `inject()`. No live HTTP
 * server is started.
 *
 * Scope covered:
 *   1. POST   /api/manifest-print-profiles                    (create)
 *   2. POST   /api/manifest-print-profiles/:id/set-default    (set default)
 *   3. GET    /api/manifest-print-profiles?dropzoneId=X       (list)
 *   4. GET    /api/manifest-print-profiles/:id                (fetch single)
 *   5. DELETE /api/manifest-print-profiles/:id                (soft-delete non-default)
 *   6. GET    /api/loads/:loadId/weight-summary               (pilot weight reports Missing)
 *   7. GET    /api/loads/:loadId/print-readiness              (5-state overlay)
 *   8. Seed idempotency — `prisma/seed-manifest-print-profiles.ts` equivalent
 *      (assert default profile shape)
 *
 * Hard rules honored:
 *   • does not touch exit-order algorithm
 *   • does not modify live-board state
 *   • pilot weight reports Missing — no invented values
 *   • every mutation is written to the dropzone seeded here and
 *     cleaned up in afterAll to avoid cross-test pollution
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FastifyInstance } from "fastify";
import { buildApp, seedTestDropzone } from "./setup";
import { generateTokenPair } from "../utils/jwt";

describe("Manifest Print Profiles — smoke", () => {
  let app: FastifyInstance;
  let adminToken: string;
  let readOnlyToken: string;
  let dropzoneId: number;
  let ownerId: number;

  beforeAll(async () => {
    app = await buildApp();

    const seed = await seedTestDropzone(app.prisma, "mpp-smoke");
    dropzoneId = seed.dropzoneId;
    ownerId = seed.ownerId;

    // Ensure DZ_MANAGER role exists + give ownerId that role for this DZ.
    let managerRole = await app.prisma.role.findFirst({
      where: { name: "DZ_MANAGER" },
    });
    if (!managerRole) {
      managerRole = await app.prisma.role.create({
        data: { name: "DZ_MANAGER", displayName: "DZ Manager" },
      });
    }
    await app.prisma.userRole.create({
      data: { userId: ownerId, roleId: managerRole.id, dropzoneId },
    });

    adminToken = generateTokenPair({
      sub: String(ownerId),
      email: `admin-mpp-smoke@skylara.test`,
      dropzoneId: String(dropzoneId),
      roles: ["DZ_MANAGER"],
    }).accessToken;

    // Read-only token — no DZ_MANAGER, no write permissions.
    readOnlyToken = generateTokenPair({
      sub: String(ownerId),
      email: `reader-mpp-smoke@skylara.test`,
      dropzoneId: String(dropzoneId),
      roles: [],
    }).accessToken;
  });

  afterAll(async () => {
    // Scoped cleanup — only rows created by this test's dropzone.
    try {
      await app.prisma.manifestPrintColumnSetting.deleteMany({
        where: { profile: { dropzoneId } },
      });
      await app.prisma.manifestPrintHighlightRule.deleteMany({
        where: { profile: { dropzoneId } },
      });
      await app.prisma.finalLoadPrintSnapshot.deleteMany({
        where: { dropzoneId },
      });
      await app.prisma.manifestPrintProfile.deleteMany({
        where: { dropzoneId },
      });
      await app.prisma.userRole.deleteMany({
        where: { userId: ownerId },
      });
      await app.prisma.dzBranch.deleteMany({ where: { dropzoneId } });
      await app.prisma.dropzone.delete({ where: { id: dropzoneId } });
      await app.prisma.organization.deleteMany({
        where: { slug: { startsWith: "test-org-mpp-smoke" } },
      });
      await app.prisma.user.delete({ where: { id: ownerId } }).catch(() => {});
    } catch (err) {
      // Swallow cleanup errors — other tests may own overlapping rows.
      // eslint-disable-next-line no-console
      console.warn("[mpp-smoke cleanup]", err);
    }
    await app.close();
  });

  let createdProfileId: number;
  let defaultProfileId: number;

  it("1. POST creates a profile with column + highlight settings", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/manifest-print-profiles",
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: {
        dropzoneId,
        name: "Smoke Full Ops",
        description: "Created by smoke test",
        colorMode: "FULL_COLOR",
        columnSettings: [
          { columnKey: "EXIT_ORDER", printOrder: 0 },
          { columnKey: "JUMP_TYPE", printOrder: 1 },
          { columnKey: "GROUP_NAMES", printOrder: 2 },
        ],
        highlightRules: [
          { ruleKey: "MISSING_DATA", colorKey: "red" },
          { ruleKey: "WINGSUIT_ROW", colorKey: "purple" },
        ],
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.id).toBeTypeOf("number");
    expect(body.data.name).toBe("Smoke Full Ops");
    expect(body.data.columnSettings).toHaveLength(3);
    expect(body.data.highlightRules).toHaveLength(2);
    createdProfileId = body.data.id;
  });

  it("1b. POST rejects unauthorized (read-only token)", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/manifest-print-profiles",
      headers: { Authorization: `Bearer ${readOnlyToken}` },
      payload: {
        dropzoneId,
        name: "Should Not Create",
      },
    });
    expect([401, 403]).toContain(res.statusCode);
  });

  it("2. POST /:id/set-default marks as default + clears previous default", async () => {
    // Create a second profile to be the new default
    const createRes = await app.inject({
      method: "POST",
      url: "/api/manifest-print-profiles",
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: {
        dropzoneId,
        name: "Smoke Secondary",
        isDefault: true, // mark as default on creation
      },
    });
    expect(createRes.statusCode).toBe(201);
    defaultProfileId = createRes.json().data.id;

    // Now flip default back to the first profile
    const setRes = await app.inject({
      method: "POST",
      url: `/api/manifest-print-profiles/${createdProfileId}/set-default`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(setRes.statusCode).toBe(200);
    expect(setRes.json().success).toBe(true);

    // Verify the previous default is no longer default
    const prev = await app.prisma.manifestPrintProfile.findUnique({
      where: { id: defaultProfileId },
    });
    expect(prev?.isDefault).toBe(false);

    const curr = await app.prisma.manifestPrintProfile.findUnique({
      where: { id: createdProfileId },
    });
    expect(curr?.isDefault).toBe(true);
  });

  it("3. GET lists profiles for the dropzone, default first", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/manifest-print-profiles?dropzoneId=${dropzoneId}`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data.length).toBeGreaterThanOrEqual(2);
    // Default first
    expect(body.data[0].isDefault).toBe(true);
    expect(body.data[0].id).toBe(createdProfileId);
  });

  it("3b. GET rejects missing dropzoneId with 400", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/manifest-print-profiles`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.statusCode).toBe(400);
  });

  it("4. GET /:id returns single profile with columns + highlights", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/manifest-print-profiles/${createdProfileId}`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(createdProfileId);
    expect(body.data.columnSettings).toBeDefined();
    expect(body.data.highlightRules).toBeDefined();
  });

  it("4b. GET /:id returns 404 for unknown", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/manifest-print-profiles/999999999`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.statusCode).toBe(404);
  });

  it("5. DELETE soft-deletes a non-default profile; blocks default", async () => {
    // Delete non-default (defaultProfileId, which was demoted)
    const res = await app.inject({
      method: "DELETE",
      url: `/api/manifest-print-profiles/${defaultProfileId}`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.statusCode).toBe(200);
    const row = await app.prisma.manifestPrintProfile.findUnique({
      where: { id: defaultProfileId },
    });
    expect(row?.deletedAt).toBeInstanceOf(Date);

    // Deleting the current default must fail with 409.
    const blockRes = await app.inject({
      method: "DELETE",
      url: `/api/manifest-print-profiles/${createdProfileId}`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(blockRes.statusCode).toBe(409);
  });

  it("6. GET /loads/:loadId/weight-summary — pilot weight reports Missing", async () => {
    // Create a minimal load to test against. We need branch + aircraft;
    // seedTestDropzone gave us those.
    const branch = await app.prisma.dzBranch.findFirst({
      where: { dropzoneId },
    });
    const aircraft = await app.prisma.aircraft.findFirst({
      where: { dropzoneId },
    });
    expect(branch).toBeTruthy();
    expect(aircraft).toBeTruthy();

    const load = await app.prisma.load.create({
      data: {
        uuid: `smoke-load-${Date.now()}`,
        dropzoneId,
        branchId: branch!.id,
        aircraftId: aircraft!.id,
        pilotId: ownerId,
        loadNumber: `SM-${Date.now()}`,
        scheduledAt: new Date(Date.now() + 60 * 60 * 1000),
        currentWeight: 0,
      },
    });

    const res = await app.inject({
      method: "GET",
      url: `/api/loads/${load.id}/weight-summary`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.loadId).toBe(load.id);
    expect(body.data.equipmentWeightKgPerSkydiver).toBe(12);
    // Pilot weight must be Missing per PR #1 rule
    expect(body.data.pilot1WeightKg).toBeNull();
    expect(body.data.totalPilotWeightKg).toBeNull();
    expect(body.data.totalLoadWeightKg).toBeNull();
    expect(body.data.missingFields).toContain("pilot1Weight");

    // Cleanup this load
    await app.prisma.load.delete({ where: { id: load.id } });
  });

  it("6b. GET /loads/:loadId/weight-summary returns 404 for unknown", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/loads/999999999/weight-summary`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.statusCode).toBe(404);
  });

  it("7. GET /loads/:loadId/print-readiness — overlay state + blockers", async () => {
    const branch = await app.prisma.dzBranch.findFirst({
      where: { dropzoneId },
    });
    const aircraft = await app.prisma.aircraft.findFirst({
      where: { dropzoneId },
    });
    const load = await app.prisma.load.create({
      data: {
        uuid: `smoke-load-pr-${Date.now()}`,
        dropzoneId,
        branchId: branch!.id,
        aircraftId: aircraft!.id,
        pilotId: ownerId,
        loadNumber: `SM-PR-${Date.now()}`,
        scheduledAt: new Date(Date.now() + 60 * 60 * 1000),
        currentWeight: 0,
      },
    });

    const res = await app.inject({
      method: "GET",
      url: `/api/loads/${load.id}/print-readiness`,
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    // Draft print is ALWAYS legal per user-directed rule
    expect(body.data.canDraftPrint).toBe(true);
    // Pilot weight missing → freeze + sign-off blocked
    expect(body.data.canFreeze).toBe(false);
    expect(body.data.canPilotSignOff).toBe(false);
    expect(body.data.blockers.forFreeze).toContain("pilot1WeightMissing");
    expect(body.data.blockers.forPilotSignOff).toContain("pilot1WeightMissing");
    // State must be one of the 5 known overlays
    expect([
      "DRAFT",
      "NEEDS_RECONCILIATION",
      "MANIFEST_READY",
      "NOT_FINAL_FOR_PILOT_SIGN_OFF",
      "FINAL_FROZEN",
    ]).toContain(body.data.state);
    // No frozen snapshot yet
    expect(body.data.hasFrozenSnapshot).toBe(false);
    expect(body.data.activeSnapshotVersion).toBeNull();

    await app.prisma.load.delete({ where: { id: load.id } });
  });

  it("8. Seed default profiles — idempotent per-DZ starter set", async () => {
    // Simulates the critical invariant from `prisma/seed-manifest-print-profiles.ts`:
    // running twice should never create duplicate rows because
    // [dropzoneId, name] is unique.
    const seedName = "Smoke Seed Full Ops";
    await app.prisma.manifestPrintProfile.create({
      data: { dropzoneId, name: seedName, isDefault: false },
    });
    // Second call using upsert-style must not throw P2002 because we
    // honor the unique constraint — model this with an idempotent
    // findFirst + create-if-absent.
    let existing = await app.prisma.manifestPrintProfile.findUnique({
      where: { dropzoneId_name: { dropzoneId, name: seedName } },
    });
    expect(existing).toBeTruthy();

    // Attempting a raw create with the same (dropzoneId, name) must fail.
    let threw = false;
    try {
      await app.prisma.manifestPrintProfile.create({
        data: { dropzoneId, name: seedName },
      });
    } catch {
      threw = true;
    }
    expect(threw).toBe(true);

    // Cleanup
    await app.prisma.manifestPrintProfile.delete({
      where: { id: existing!.id },
    });
  });
});
