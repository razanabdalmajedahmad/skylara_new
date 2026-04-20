/**
 * Needs Attention Today — single roll-up endpoint for the manager landing
 * widget. Returns five buckets of at-risk equipment state, each with a count
 * + a short top-N list so the widget can surface names without paginating.
 *
 * GET /equipment/needs-attention-today
 *
 * Buckets:
 *   1. pendingApprovals        — count + oldest waiting time
 *   2. riggerQueue             — pending reserve/AAD (rigger-gated)
 *   3. overdueMaintenance      — GearItem where derivedMaintenanceStatus is OVERDUE/GROUNDED_OVERDUE
 *   4. endOfLife               — GearItem where derivedMaintenanceStatus = END_OF_LIFE
 *   5. grounded                — GearItem.status = GROUNDED (manually or auto)
 *
 * Scoped to the caller's DZ. Role gated to the approval-review tier so
 * jumpers can't see this at-risk summary of other people's gear.
 */

import { FastifyInstance } from "fastify";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { tenantScope } from "../middleware/tenantScope";

const VIEW_ROLES = [
  "DZ_MANAGER",
  "DZ_OWNER",
  "RIGGER",
  "MANIFEST_STAFF",
  "PLATFORM_ADMIN",
  "SUPER_OWNER",
];

function getUserDzId(request: any): number {
  return parseInt(request.user?.dropzoneId ?? "0");
}

const TOP_N = 5;

export async function needsAttentionRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/equipment/needs-attention-today",
    { preHandler: [authenticate, tenantScope, authorize(VIEW_ROLES)] },
    async (request, reply) => {
      try {
        const dropzoneId = getUserDzId(request);
        const now = new Date();

        // Compose all five bucket queries in parallel. Each returns a count
        // + top N items in one round-trip for the manager's widget.
        const [
          pendingApprovals,
          pendingTopN,
          riggerCount,
          riggerTopN,
          overdueMaintCount,
          overdueMaintTopN,
          eolCount,
          eolTopN,
          groundedCount,
          groundedTopN,
        ] = await Promise.all([
          fastify.prisma.equipmentApprovalRequest.count({
            where: { dropzoneId, status: "PENDING" },
          }),
          fastify.prisma.equipmentApprovalRequest.findMany({
            where: { dropzoneId, status: "PENDING" },
            orderBy: { submittedAt: "asc" },
            take: TOP_N,
            include: {
              requester: { select: { firstName: true, lastName: true, email: true } },
              gearItem: {
                select: {
                  gearType: true,
                  manufacturer: true,
                  model: true,
                  equipmentModel: {
                    select: {
                      modelName: true,
                      requiresRigger: true,
                      brand: { select: { name: true } },
                    },
                  },
                },
              },
            },
          }),
          fastify.prisma.equipmentApprovalRequest.count({
            where: {
              dropzoneId,
              status: "PENDING",
              gearItem: {
                OR: [
                  { gearType: "RESERVE" },
                  { gearType: "AAD" },
                  { equipmentModel: { requiresRigger: true } },
                ],
              },
            },
          }),
          fastify.prisma.equipmentApprovalRequest.findMany({
            where: {
              dropzoneId,
              status: "PENDING",
              gearItem: {
                OR: [
                  { gearType: "RESERVE" },
                  { gearType: "AAD" },
                  { equipmentModel: { requiresRigger: true } },
                ],
              },
            },
            orderBy: { submittedAt: "asc" },
            take: TOP_N,
            include: {
              requester: { select: { firstName: true, lastName: true } },
              gearItem: {
                select: {
                  gearType: true,
                  manufacturer: true,
                  model: true,
                  serialNumber: true,
                },
              },
            },
          }),
          fastify.prisma.gearItem.count({
            where: {
              dropzoneId,
              derivedMaintenanceStatus: {
                in: ["OVERDUE", "GROUNDED_OVERDUE"],
              },
            },
          }),
          fastify.prisma.gearItem.findMany({
            where: {
              dropzoneId,
              derivedMaintenanceStatus: {
                in: ["OVERDUE", "GROUNDED_OVERDUE"],
              },
            },
            orderBy: { updatedAt: "desc" },
            take: TOP_N,
            select: {
              id: true,
              gearType: true,
              manufacturer: true,
              model: true,
              serialNumber: true,
              derivedMaintenanceStatus: true,
              owner: { select: { firstName: true, lastName: true } },
              aadDetails: {
                select: { nextServiceDueAt: true, batteryNextDueAt: true },
              },
            },
          }),
          fastify.prisma.gearItem.count({
            where: { dropzoneId, derivedMaintenanceStatus: "END_OF_LIFE" },
          }),
          fastify.prisma.gearItem.findMany({
            where: { dropzoneId, derivedMaintenanceStatus: "END_OF_LIFE" },
            orderBy: { updatedAt: "desc" },
            take: TOP_N,
            select: {
              id: true,
              gearType: true,
              manufacturer: true,
              model: true,
              serialNumber: true,
              owner: { select: { firstName: true, lastName: true } },
              aadDetails: { select: { endOfLifeAt: true } },
            },
          }),
          fastify.prisma.gearItem.count({
            where: { dropzoneId, status: "GROUNDED" },
          }),
          fastify.prisma.gearItem.findMany({
            where: { dropzoneId, status: "GROUNDED" },
            orderBy: { updatedAt: "desc" },
            take: TOP_N,
            select: {
              id: true,
              gearType: true,
              manufacturer: true,
              model: true,
              serialNumber: true,
              owner: { select: { firstName: true, lastName: true } },
            },
          }),
        ]);

        // Oldest-waiting-hours for the pending bucket header.
        let oldestWaitingHours: number | null = null;
        if (pendingTopN.length > 0) {
          const oldest = pendingTopN[0].submittedAt;
          oldestWaitingHours = Math.floor(
            (now.getTime() - new Date(oldest).getTime()) / (1000 * 60 * 60)
          );
        }

        return reply.send({
          success: true,
          data: {
            pendingApprovals: {
              count: pendingApprovals,
              oldestWaitingHours,
              items: pendingTopN,
            },
            riggerQueue: {
              count: riggerCount,
              items: riggerTopN,
            },
            overdueMaintenance: {
              count: overdueMaintCount,
              items: overdueMaintTopN,
            },
            endOfLife: {
              count: eolCount,
              items: eolTopN,
            },
            grounded: {
              count: groundedCount,
              items: groundedTopN,
            },
          },
        });
      } catch (error: any) {
        fastify.log.error({ err: error }, "[needsAttention] roll-up failed");
        return reply.code(500).send({
          success: false,
          error: "Failed to load Needs Attention summary",
        });
      }
    }
  );
}
