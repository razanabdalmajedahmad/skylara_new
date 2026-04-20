/**
 * tandemSafety — tandem wing-loading + suspended-weight check endpoint.
 *
 * Pure calculation endpoint: accepts weights in either unit (kg or lbs),
 * normalizes to kg internally, and returns a safety-graded result.
 *
 * Staff-only (manifest / rigger / DZ staff). The result includes a "status"
 * that client UIs MUST render literally — never translate BLOCKED → OK.
 */
import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { normalizeToKg, type WeightUnit } from "../utils/units";
import { checkTandemWingLoading } from "../services/tandemWingLoadingService";

const STAFF_ROLES = [
  "MANIFEST_STAFF",
  "DZ_MANAGER",
  "DZ_OWNER",
  "DZ_OPERATOR",
  "PLATFORM_ADMIN",
  "ADMIN",
  "OPERATOR",
  "RIGGER",
  "SAFETY_OFFICER",
  "TANDEM_INSTRUCTOR",
] as const;

const WEIGHT_UNITS: readonly WeightUnit[] = ["kg", "lbs"] as const;

const bodySchema = z.object({
  unit: z.enum(["kg", "lbs"]).default("lbs"),
  studentWeight: z.number().positive().max(1000).nullable().optional(),
  instructorWeight: z.number().positive().max(1000).nullable().optional(),
  gearWeight: z.number().positive().max(200).nullable().optional(),
  /** Canopy size is ALWAYS in sq ft regardless of weight unit. */
  canopySizeSqft: z.number().positive().max(800).nullable().optional(),
  equipmentModelId: z.number().int().positive().nullable().optional(),
  rigIdentifier: z.string().max(120).nullable().optional(),
  dropzoneId: z.number().int().positive().nullable().optional(),
});

export async function tandemSafetyRoutes(fastify: FastifyInstance) {
  const { prisma } = fastify;

  fastify.post(
    "/tandem/wing-loading-check",
    { preHandler: [authenticate, authorize([...STAFF_ROLES])] },
    async (request, reply) => {
      try {
        const body = bodySchema.parse(request.body);
        const unit = (body.unit ?? "lbs") as WeightUnit;
        if (!WEIGHT_UNITS.includes(unit)) {
          return reply.code(400).send({ success: false, error: "Invalid unit" });
        }

        const result = await checkTandemWingLoading(prisma, {
          studentWeightKg: normalizeToKg(body.studentWeight ?? null, unit),
          instructorWeightKg: normalizeToKg(body.instructorWeight ?? null, unit),
          gearWeightKg: normalizeToKg(body.gearWeight ?? null, unit),
          canopySizeSqft: body.canopySizeSqft ?? null,
          equipmentModelId: body.equipmentModelId ?? null,
          rigIdentifier: body.rigIdentifier ?? null,
          dropzoneId:
            body.dropzoneId ??
            (parseInt(String((request as any).user?.dropzoneId ?? "0"), 10) || null),
        });

        return reply.send({ success: true, data: result });
      } catch (error) {
        if (error instanceof z.ZodError) {
          return reply.code(400).send({
            success: false,
            error: "Validation failed",
            issues: error.issues,
          });
        }
        fastify.log.error({ err: error }, "[tandemSafety] check failed");
        return reply.code(500).send({
          success: false,
          error: "Failed to run tandem wing-loading check",
        });
      }
    },
  );
}
