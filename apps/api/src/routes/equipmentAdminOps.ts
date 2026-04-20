/**
 * Equipment Admin Ops — on-demand admin actions for the equipment module.
 *
 * GET  /equipment/admin/aad-recalc/status         — last scheduler run summary
 * POST /equipment/admin/aad-recalc/run-now        — trigger recalc fan-out now
 *
 * The nightly scheduler (AadRecalcScheduler) is bound to `fastify.aadRecalcScheduler`
 * in index.ts. These endpoints let a platform admin trigger the same work
 * on demand from the dashboard — useful after a maintenance-rule edit or
 * when onboarding a new DZ with a backlog of AADs that need fresh dates.
 */

import { FastifyInstance } from "fastify";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";

const PLATFORM_ROLES = ["PLATFORM_ADMIN", "SUPER_OWNER"];

export async function equipmentAdminOpsRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/equipment/admin/aad-recalc/status",
    { preHandler: [authenticate, authorize(PLATFORM_ROLES)] },
    async (_request, reply) => {
      const scheduler = (fastify as any).aadRecalcScheduler;
      if (!scheduler) {
        return reply
          .code(503)
          .send({ success: false, error: "AAD scheduler not initialized" });
      }
      return reply.send({
        success: true,
        data: {
          lastSummary: scheduler.getLastSummary?.() ?? null,
          enabled: scheduler.isEnabled?.() ?? false,
          intervalMs: scheduler.intervalMs?.() ?? null,
        },
      });
    }
  );

  fastify.post(
    "/equipment/admin/aad-recalc/run-now",
    { preHandler: [authenticate, authorize(PLATFORM_ROLES)] },
    async (request, reply) => {
      const scheduler = (fastify as any).aadRecalcScheduler;
      if (!scheduler) {
        return reply
          .code(503)
          .send({ success: false, error: "AAD scheduler not initialized" });
      }
      try {
        const actorId = parseInt((request as any).user?.sub ?? "0") || null;
        const summary = await scheduler.tick("manual", actorId);
        if (summary === null) {
          return reply
            .code(409)
            .send({ success: false, error: "A scheduler run is already in progress" });
        }
        return reply.send({ success: true, data: summary });
      } catch (error: any) {
        fastify.log.error({ err: error }, "[equipmentAdminOps] run-now failed");
        return reply.code(500).send({ success: false, error: "Run failed" });
      }
    }
  );

  // ── GET /equipment/admin/aad-recalc/history ──────────────────────────────
  // Persisted trend data. Query param `limit` (default 20, max 200).
  // `?format=csv` returns an attachment-formatted CSV instead of JSON so ops
  // can dump into a spreadsheet for trend analysis.
  fastify.get<{ Querystring: { limit?: string; format?: "csv" | "json" } }>(
    "/equipment/admin/aad-recalc/history",
    { preHandler: [authenticate, authorize(PLATFORM_ROLES)] },
    async (request, reply) => {
      try {
        const limit = Math.min(parseInt(request.query.limit || "20"), 200);
        const format = (request.query.format ?? "json") as "csv" | "json";
        const runs = await (fastify.prisma as any).aadRecalcRun.findMany({
          orderBy: [{ startedAt: "desc" }],
          take: limit,
        });

        if (format !== "csv") {
          return reply.send({ success: true, data: runs });
        }

        const csvCols = [
          "run_id",
          "started_at",
          "finished_at",
          "duration_seconds",
          "triggered_by",
          "triggered_by_user_id",
          "dropzones_processed",
          "aads_processed",
          "warnings",
          "errors",
        ] as const;

        const csvEscape = (v: any): string => {
          if (v === null || v === undefined) return "";
          const s = String(v);
          if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
          return s;
        };

        const rows = runs.map((r: any) => {
          const duration = Math.max(
            0,
            Math.round(
              (new Date(r.finishedAt).getTime() -
                new Date(r.startedAt).getTime()) /
                1000
            )
          );
          return {
            run_id: r.id,
            started_at: new Date(r.startedAt).toISOString(),
            finished_at: new Date(r.finishedAt).toISOString(),
            duration_seconds: duration,
            triggered_by: r.triggeredBy,
            triggered_by_user_id: r.triggeredByUserId ?? "",
            dropzones_processed: r.dropzonesProcessed,
            aads_processed: r.aadsProcessed,
            warnings: r.warnings,
            errors: r.errors,
          } as Record<string, any>;
        });

        const headerLine = csvCols.join(",");
        const bodyCsv = rows
          .map((r: Record<string, any>) =>
            csvCols.map((c) => csvEscape(r[c])).join(",")
          )
          .join("\n");
        const csv = [headerLine, bodyCsv].filter(Boolean).join("\n") + "\n";

        reply
          .header("Content-Type", "text/csv; charset=utf-8")
          .header(
            "Content-Disposition",
            `attachment; filename="skylara-aad-recalc-history-${new Date()
              .toISOString()
              .slice(0, 10)}.csv"`
          );
        return reply.send(csv);
      } catch (error: any) {
        fastify.log.error({ err: error }, "[equipmentAdminOps] history failed");
        return reply
          .code(500)
          .send({ success: false, error: "Failed to fetch history" });
      }
    }
  );
}
