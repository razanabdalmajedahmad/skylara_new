import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { tenantScope } from "../middleware/tenantScope";
import {
  NotFoundError,
  ValidationError,
  ForbiddenError,
  ConflictError,
  AppError,
} from "../utils/errors";
import { AuditService } from "../services/auditService";
import {
  AuditAction,
  Prisma,
  CommercialAssetInventoryStatus,
  AssetRentalLifecycleStatus,
} from "@prisma/client";
import { randomUUID } from "crypto";

const COMMERCIAL_ROLES = [
  "PLATFORM_ADMIN",
  "REGION_ADMIN",
  "DZ_OWNER",
  "DZ_MANAGER",
  "DZ_OPERATOR",
  "FACILITY_MANAGER",
  "COMMERCIAL_ADMIN",
  "MARKETING_MANAGER",
  "AD_OPS_ADMIN",
  "AD_OPS_STAFF",
];

function requireDropzoneId(request: { user?: { dropzoneId?: string | number } }): number {
  const raw = request.user?.dropzoneId;
  const n =
    typeof raw === "string" ? parseInt(raw, 10) : typeof raw === "number" ? raw : NaN;
  if (!Number.isFinite(n) || n <= 0) {
    throw new ForbiddenError("Dropzone context required for this operation");
  }
  return n;
}

const ACTIVE_RENTAL_STATUSES: AssetRentalLifecycleStatus[] = [
  AssetRentalLifecycleStatus.RESERVED,
  AssetRentalLifecycleStatus.CHECKED_OUT,
];

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
}

const categoryCreateSchema = z.object({
  name: z.string().min(1).max(120),
  slug: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  description: z.string().max(4000).optional(),
  sortOrder: z.number().int().optional(),
});

const assetCreateSchema = z.object({
  categoryId: z.number().int().positive(),
  name: z.string().min(2).max(255),
  description: z.string().max(8000).optional(),
  sku: z.string().max(80).optional().nullable(),
  inventoryStatus: z.nativeEnum(CommercialAssetInventoryStatus).optional(),
  dailyRateCents: z.number().int().nonnegative().optional().nullable(),
  currency: z.string().length(3).optional(),
  venueSpaceId: z.number().int().positive().optional().nullable(),
});

const reserveSchema = z.object({
  assetId: z.number().int().positive(),
  renterUserId: z.number().int().positive(),
  venueBookingId: z.number().int().positive().optional().nullable(),
  plannedStartAt: z.string().datetime().optional(),
  plannedEndAt: z.string().datetime().optional(),
  notes: z.string().max(4000).optional(),
});

const checkoutSchema = z.object({
  conditionOut: z.string().max(120).optional(),
});

const returnSchema = z.object({
  conditionIn: z.string().max(120).optional(),
  damageNotes: z.string().max(8000).optional().nullable(),
});

const assetListQuerySchema = z.object({
  categoryId: z
    .string()
    .optional()
    .transform((s) => {
      if (s === undefined || s === "") return undefined;
      const n = parseInt(s, 10);
      return Number.isFinite(n) && n > 0 ? n : undefined;
    }),
  status: z.nativeEnum(CommercialAssetInventoryStatus).optional(),
});

const rentalListQuerySchema = z.object({
  status: z.nativeEnum(AssetRentalLifecycleStatus).optional(),
  assetId: z
    .string()
    .optional()
    .transform((s) => {
      if (s === undefined || s === "") return undefined;
      const n = parseInt(s, 10);
      return Number.isFinite(n) && n > 0 ? n : undefined;
    }),
  venueBookingId: z
    .string()
    .optional()
    .transform((s) => {
      if (s === undefined || s === "") return undefined;
      const n = parseInt(s, 10);
      return Number.isFinite(n) && n > 0 ? n : undefined;
    }),
});

export async function commercialAssetsRoutes(fastify: FastifyInstance) {
  const audit = new AuditService(fastify.prisma);

  const pre = [authenticate, tenantScope, authorize(COMMERCIAL_ROLES)] as const;

  async function assertNoActiveRental(assetId: number, excludeRentalId?: number) {
    const active = await fastify.prisma.assetRental.findFirst({
      where: {
        assetId,
        status: { in: ACTIVE_RENTAL_STATUSES },
        id: excludeRentalId ? { not: excludeRentalId } : undefined,
      },
    });
    if (active) {
      throw new ConflictError("Asset already has an active rental (reserved or checked out)");
    }
  }

  // ── Categories ──────────────────────────────────────────────────────────

  fastify.get("/asset-categories", { preHandler: [...pre] }, async (request, reply) => {
    const dropzoneId = requireDropzoneId(request);
    const rows = await fastify.prisma.assetCategory.findMany({
      where: { dropzoneId },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      take: 500,
    });
    reply.send({ success: true, data: rows });
  });

  fastify.post("/asset-categories", { preHandler: [...pre] }, async (request, reply) => {
    const dropzoneId = requireDropzoneId(request);
    const userId = parseInt(String(request.user!.sub), 10);
    const body = categoryCreateSchema.parse(request.body);
    let slug = body.slug ?? slugify(body.name);
    const clash = await fastify.prisma.assetCategory.findFirst({
      where: { dropzoneId, slug },
    });
    if (clash) slug = `${slug}-${randomUUID().slice(0, 6)}`;

    const row = await fastify.prisma.assetCategory.create({
      data: {
        dropzoneId,
        name: body.name,
        slug,
        description: body.description,
        sortOrder: body.sortOrder ?? 0,
      },
    });

    await audit.log({
      userId,
      dropzoneId,
      action: AuditAction.CREATE,
      entityType: "AssetCategory",
      entityId: row.id,
      afterState: { id: row.id, slug: row.slug },
      ipAddress: request.ip,
      userAgent: request.headers["user-agent"],
    });

    reply.code(201).send({ success: true, data: row });
  });

  fastify.patch("/asset-categories/:id", { preHandler: [...pre] }, async (request, reply) => {
    const dropzoneId = requireDropzoneId(request);
    const userId = parseInt(String(request.user!.sub), 10);
    const id = parseInt((request.params as { id: string }).id, 10);
    const existing = await fastify.prisma.assetCategory.findFirst({
      where: { id, dropzoneId },
    });
    if (!existing) throw new NotFoundError("Category");

    const body = categoryCreateSchema.partial().parse(request.body);
    if (body.slug !== undefined && body.slug !== existing.slug) {
      const slugClash = await fastify.prisma.assetCategory.findFirst({
        where: { dropzoneId, slug: body.slug, id: { not: id } },
      });
      if (slugClash) {
        throw new ConflictError("Another category already uses this slug");
      }
    }
    const row = await fastify.prisma.assetCategory.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.slug !== undefined ? { slug: body.slug } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
      },
    });

    await audit.log({
      userId,
      dropzoneId,
      action: AuditAction.UPDATE,
      entityType: "AssetCategory",
      entityId: row.id,
      beforeState: { name: existing.name },
      afterState: { name: row.name },
      ipAddress: request.ip,
      userAgent: request.headers["user-agent"],
    });

    reply.send({ success: true, data: row });
  });

  fastify.delete("/asset-categories/:id", { preHandler: [...pre] }, async (request, reply) => {
    const dropzoneId = requireDropzoneId(request);
    const userId = parseInt(String(request.user!.sub), 10);
    const id = parseInt((request.params as { id: string }).id, 10);
    const existing = await fastify.prisma.assetCategory.findFirst({
      where: { id, dropzoneId },
    });
    if (!existing) throw new NotFoundError("Category");

    const cnt = await fastify.prisma.asset.count({ where: { categoryId: id } });
    if (cnt > 0) {
      throw new AppError("Cannot delete category with assets. Reassign assets first.", 400);
    }

    await fastify.prisma.assetCategory.delete({ where: { id } });

    await audit.log({
      userId,
      dropzoneId,
      action: AuditAction.DELETE,
      entityType: "AssetCategory",
      entityId: id,
      beforeState: { name: existing.name },
      ipAddress: request.ip,
      userAgent: request.headers["user-agent"],
    });

    reply.send({ success: true, data: { id } });
  });

  // ── Assets ──────────────────────────────────────────────────────────────

  fastify.get("/commercial-assets", { preHandler: [...pre] }, async (request, reply) => {
    const dropzoneId = requireDropzoneId(request);
    const q = assetListQuerySchema.parse(request.query);
    const where: Prisma.AssetWhereInput = { dropzoneId };
    if (q.categoryId !== undefined) where.categoryId = q.categoryId;
    if (q.status !== undefined) where.inventoryStatus = q.status;
    const rows = await fastify.prisma.asset.findMany({
      where,
      include: { category: { select: { id: true, name: true, slug: true } } },
      orderBy: { updatedAt: "desc" },
      take: 500,
    });
    reply.send({ success: true, data: rows });
  });

  fastify.post("/commercial-assets", { preHandler: [...pre] }, async (request, reply) => {
    const dropzoneId = requireDropzoneId(request);
    const userId = parseInt(String(request.user!.sub), 10);
    const body = assetCreateSchema.parse(request.body);

    const cat = await fastify.prisma.assetCategory.findFirst({
      where: { id: body.categoryId, dropzoneId },
    });
    if (!cat) throw new NotFoundError("Category");

    if (body.venueSpaceId) {
      const vs = await fastify.prisma.venueSpace.findFirst({
        where: { id: body.venueSpaceId, dropzoneId },
      });
      if (!vs) throw new NotFoundError("Venue space");
    }

    const row = await fastify.prisma.asset.create({
      data: {
        dropzoneId,
        categoryId: body.categoryId,
        name: body.name,
        description: body.description,
        sku: body.sku ?? undefined,
        inventoryStatus: body.inventoryStatus ?? CommercialAssetInventoryStatus.AVAILABLE,
        dailyRateCents: body.dailyRateCents ?? undefined,
        currency: body.currency ?? "USD",
        venueSpaceId: body.venueSpaceId ?? undefined,
        createdByUserId: userId,
      },
      include: { category: { select: { id: true, name: true, slug: true } } },
    });

    await audit.log({
      userId,
      dropzoneId,
      action: AuditAction.CREATE,
      entityType: "CommercialAsset",
      entityId: row.id,
      afterState: { id: row.id, name: row.name },
      ipAddress: request.ip,
      userAgent: request.headers["user-agent"],
    });

    reply.code(201).send({ success: true, data: row });
  });

  fastify.get("/commercial-assets/:id", { preHandler: [...pre] }, async (request, reply) => {
    const dropzoneId = requireDropzoneId(request);
    const id = parseInt((request.params as { id: string }).id, 10);
    const row = await fastify.prisma.asset.findFirst({
      where: { id, dropzoneId },
      include: { category: true },
    });
    if (!row) throw new NotFoundError("Asset");
    reply.send({ success: true, data: row });
  });

  fastify.patch("/commercial-assets/:id", { preHandler: [...pre] }, async (request, reply) => {
    const dropzoneId = requireDropzoneId(request);
    const userId = parseInt(String(request.user!.sub), 10);
    const id = parseInt((request.params as { id: string }).id, 10);
    const existing = await fastify.prisma.asset.findFirst({
      where: { id, dropzoneId },
    });
    if (!existing) throw new NotFoundError("Asset");
    const body = assetCreateSchema.partial().parse(request.body);

    if (
      body.inventoryStatus !== undefined &&
      body.inventoryStatus !== existing.inventoryStatus
    ) {
      await assertNoActiveRental(id);
    }

    if (body.categoryId !== undefined) {
      const cat = await fastify.prisma.assetCategory.findFirst({
        where: { id: body.categoryId, dropzoneId },
      });
      if (!cat) throw new NotFoundError("Category");
    }
    if (body.venueSpaceId) {
      const vs = await fastify.prisma.venueSpace.findFirst({
        where: { id: body.venueSpaceId, dropzoneId },
      });
      if (!vs) throw new NotFoundError("Venue space");
    }

    const row = await fastify.prisma.asset.update({
      where: { id },
      data: {
        ...(body.categoryId !== undefined ? { categoryId: body.categoryId } : {}),
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.sku !== undefined ? { sku: body.sku } : {}),
        ...(body.inventoryStatus !== undefined ? { inventoryStatus: body.inventoryStatus } : {}),
        ...(body.dailyRateCents !== undefined ? { dailyRateCents: body.dailyRateCents } : {}),
        ...(body.currency !== undefined ? { currency: body.currency } : {}),
        ...(body.venueSpaceId !== undefined ? { venueSpaceId: body.venueSpaceId } : {}),
      },
      include: { category: { select: { id: true, name: true, slug: true } } },
    });

    await audit.log({
      userId,
      dropzoneId,
      action: AuditAction.UPDATE,
      entityType: "CommercialAsset",
      entityId: row.id,
      beforeState: { inventoryStatus: existing.inventoryStatus },
      afterState: { inventoryStatus: row.inventoryStatus },
      ipAddress: request.ip,
      userAgent: request.headers["user-agent"],
    });

    reply.send({ success: true, data: row });
  });

  // ── Rentals ────────────────────────────────────────────────────────────

  fastify.get("/asset-rentals", { preHandler: [...pre] }, async (request, reply) => {
    const dropzoneId = requireDropzoneId(request);
    const q = rentalListQuerySchema.parse(request.query);
    const where: Prisma.AssetRentalWhereInput = { dropzoneId };
    if (q.status !== undefined) where.status = q.status;
    if (q.assetId !== undefined) where.assetId = q.assetId;
    if (q.venueBookingId !== undefined) where.venueBookingId = q.venueBookingId;

    const rows = await fastify.prisma.assetRental.findMany({
      where,
      include: {
        asset: { select: { id: true, name: true, sku: true } },
        renter: { select: { id: true, email: true, firstName: true, lastName: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    reply.send({ success: true, data: rows });
  });

  fastify.post("/asset-rentals", { preHandler: [...pre] }, async (request, reply) => {
    const dropzoneId = requireDropzoneId(request);
    const userId = parseInt(String(request.user!.sub), 10);
    const body = reserveSchema.parse(request.body);

    const asset = await fastify.prisma.asset.findFirst({
      where: { id: body.assetId, dropzoneId },
    });
    if (!asset) throw new NotFoundError("Asset");
    if (asset.inventoryStatus === CommercialAssetInventoryStatus.MAINTENANCE) {
      throw new ConflictError("Asset is in maintenance");
    }
    if (asset.inventoryStatus === CommercialAssetInventoryStatus.RETIRED) {
      throw new ConflictError("Asset is retired");
    }
    if (asset.inventoryStatus === CommercialAssetInventoryStatus.OUT_ON_RENT) {
      throw new ConflictError("Asset is already out on rent");
    }

    await assertNoActiveRental(body.assetId);

    const renter = await fastify.prisma.user.findFirst({
      where: { id: body.renterUserId },
    });
    if (!renter) throw new NotFoundError("User");

    let venueBookingId: number | null = body.venueBookingId ?? null;
    if (venueBookingId) {
      const vb = await fastify.prisma.venueBooking.findFirst({
        where: { id: venueBookingId, dropzoneId },
      });
      if (!vb) throw new NotFoundError("Venue booking");
    }

    const row = await fastify.prisma.assetRental.create({
      data: {
        dropzoneId,
        assetId: body.assetId,
        renterUserId: body.renterUserId,
        createdByUserId: userId,
        venueBookingId: venueBookingId ?? undefined,
        status: AssetRentalLifecycleStatus.RESERVED,
        plannedStartAt: body.plannedStartAt ? new Date(body.plannedStartAt) : undefined,
        plannedEndAt: body.plannedEndAt ? new Date(body.plannedEndAt) : undefined,
        notes: body.notes,
      },
      include: {
        asset: { select: { id: true, name: true } },
        renter: { select: { id: true, email: true, firstName: true, lastName: true } },
      },
    });

    await audit.log({
      userId,
      dropzoneId,
      action: AuditAction.CREATE,
      entityType: "AssetRental",
      entityId: row.id,
      afterState: { assetId: body.assetId, status: row.status, venueBookingId },
      ipAddress: request.ip,
      userAgent: request.headers["user-agent"],
    });

    reply.code(201).send({ success: true, data: row });
  });

  fastify.get("/asset-rentals/:id", { preHandler: [...pre] }, async (request, reply) => {
    const dropzoneId = requireDropzoneId(request);
    const id = parseInt((request.params as { id: string }).id, 10);
    const row = await fastify.prisma.assetRental.findFirst({
      where: { id, dropzoneId },
      include: {
        asset: true,
        renter: { select: { id: true, email: true, firstName: true, lastName: true } },
        venueBooking: { select: { id: true, title: true, status: true } },
      },
    });
    if (!row) throw new NotFoundError("Rental");
    reply.send({ success: true, data: row });
  });

  fastify.post("/asset-rentals/:id/checkout", { preHandler: [...pre] }, async (request, reply) => {
    const dropzoneId = requireDropzoneId(request);
    const userId = parseInt(String(request.user!.sub), 10);
    const id = parseInt((request.params as { id: string }).id, 10);
    const body = checkoutSchema.parse(request.body ?? {});

    const rental = await fastify.prisma.assetRental.findFirst({
      where: { id, dropzoneId },
      include: { asset: true },
    });
    if (!rental) throw new NotFoundError("Rental");
    if (rental.status !== AssetRentalLifecycleStatus.RESERVED) {
      throw new ValidationError({}, "Checkout only from RESERVED");
    }

    const [updatedRental] = await fastify.prisma.$transaction([
      fastify.prisma.assetRental.update({
        where: { id },
        data: {
          status: AssetRentalLifecycleStatus.CHECKED_OUT,
          checkedOutAt: new Date(),
          conditionOut: body.conditionOut,
        },
        include: {
          asset: { select: { id: true, name: true } },
          renter: { select: { id: true, email: true, firstName: true, lastName: true } },
        },
      }),
      fastify.prisma.asset.update({
        where: { id: rental.assetId },
        data: { inventoryStatus: CommercialAssetInventoryStatus.OUT_ON_RENT },
      }),
    ]);

    await audit.log({
      userId,
      dropzoneId,
      action: AuditAction.UPDATE,
      entityType: "AssetRental",
      entityId: id,
      beforeState: { status: rental.status },
      afterState: { status: AssetRentalLifecycleStatus.CHECKED_OUT },
      ipAddress: request.ip,
      userAgent: request.headers["user-agent"],
    });

    reply.send({ success: true, data: updatedRental });
  });

  fastify.post("/asset-rentals/:id/return", { preHandler: [...pre] }, async (request, reply) => {
    const dropzoneId = requireDropzoneId(request);
    const userId = parseInt(String(request.user!.sub), 10);
    const id = parseInt((request.params as { id: string }).id, 10);
    const body = returnSchema.parse(request.body ?? {});

    const rental = await fastify.prisma.assetRental.findFirst({
      where: { id, dropzoneId },
      include: { asset: true },
    });
    if (!rental) throw new NotFoundError("Rental");
    if (rental.status !== AssetRentalLifecycleStatus.CHECKED_OUT) {
      throw new ValidationError({}, "Return only from CHECKED_OUT");
    }

    await fastify.prisma.$transaction([
      fastify.prisma.assetRental.update({
        where: { id },
        data: {
          status: AssetRentalLifecycleStatus.RETURNED,
          checkedInAt: new Date(),
          conditionIn: body.conditionIn,
          damageNotes: body.damageNotes ?? undefined,
        },
      }),
      fastify.prisma.asset.update({
        where: { id: rental.assetId },
        data: {
          inventoryStatus:
            body.damageNotes && body.damageNotes.length > 0
              ? CommercialAssetInventoryStatus.MAINTENANCE
              : CommercialAssetInventoryStatus.AVAILABLE,
        },
      }),
    ]);

    const updated = await fastify.prisma.assetRental.findFirst({
      where: { id },
      include: {
        asset: { select: { id: true, name: true, inventoryStatus: true } },
        renter: { select: { id: true, email: true, firstName: true, lastName: true } },
      },
    });

    await audit.log({
      userId,
      dropzoneId,
      action: AuditAction.UPDATE,
      entityType: "AssetRental",
      entityId: id,
      beforeState: { status: rental.status },
      afterState: { status: AssetRentalLifecycleStatus.RETURNED },
      ipAddress: request.ip,
      userAgent: request.headers["user-agent"],
    });

    reply.send({ success: true, data: updated });
  });

  fastify.post("/asset-rentals/:id/cancel", { preHandler: [...pre] }, async (request, reply) => {
    const dropzoneId = requireDropzoneId(request);
    const userId = parseInt(String(request.user!.sub), 10);
    const id = parseInt((request.params as { id: string }).id, 10);

    const rental = await fastify.prisma.assetRental.findFirst({
      where: { id, dropzoneId },
    });
    if (!rental) throw new NotFoundError("Rental");
    if (
      rental.status === AssetRentalLifecycleStatus.RETURNED ||
      rental.status === AssetRentalLifecycleStatus.CANCELLED
    ) {
      throw new ValidationError({}, "Rental already terminal");
    }

    if (rental.status === AssetRentalLifecycleStatus.RESERVED) {
      await fastify.prisma.assetRental.update({
        where: { id },
        data: { status: AssetRentalLifecycleStatus.CANCELLED },
      });
    } else if (rental.status === AssetRentalLifecycleStatus.CHECKED_OUT) {
      await fastify.prisma.$transaction([
        fastify.prisma.assetRental.update({
          where: { id },
          data: { status: AssetRentalLifecycleStatus.CANCELLED, checkedInAt: new Date() },
        }),
        fastify.prisma.asset.update({
          where: { id: rental.assetId },
          data: { inventoryStatus: CommercialAssetInventoryStatus.AVAILABLE },
        }),
      ]);
    }

    const updated = await fastify.prisma.assetRental.findFirst({ where: { id } });

    await audit.log({
      userId,
      dropzoneId,
      action: AuditAction.UPDATE,
      entityType: "AssetRental",
      entityId: id,
      beforeState: { status: rental.status },
      afterState: { status: AssetRentalLifecycleStatus.CANCELLED },
      ipAddress: request.ip,
      userAgent: request.headers["user-agent"],
    });

    reply.send({ success: true, data: updated });
  });

  fastify.post("/asset-rentals/:id/follow-up-task", { preHandler: [...pre] }, async (request, reply) => {
    const dropzoneId = requireDropzoneId(request);
    const userId = parseInt(String(request.user!.sub), 10);
    const id = parseInt((request.params as { id: string }).id, 10);

    const rental = await fastify.prisma.assetRental.findFirst({
      where: { id, dropzoneId },
      include: { asset: { select: { name: true } } },
    });
    if (!rental) throw new NotFoundError("Rental");

    if (rental.followUpTaskId) {
      const existingTask = await fastify.prisma.task.findFirst({
        where: { id: rental.followUpTaskId, dropzoneId },
      });
      if (existingTask) {
        reply.send({
          success: true,
          data: {
            task: existingTask,
            assetRentalId: id,
            idempotent: true,
          },
        });
        return;
      }
    }

    const task = await fastify.prisma.task.create({
      data: {
        dropzoneId,
        createdById: userId,
        title: `Asset rental follow-up: ${rental.asset.name} (#${rental.id})`,
        description: rental.damageNotes || rental.notes || undefined,
        priority: "MEDIUM",
        status: "OPEN",
        category: "OPERATIONS",
      },
    });

    await fastify.prisma.assetRental.update({
      where: { id },
      data: { followUpTaskId: task.id },
    });

    await audit.log({
      userId,
      dropzoneId,
      action: AuditAction.CREATE,
      entityType: "Task",
      entityId: task.id,
      afterState: { assetRentalId: id, taskId: task.id },
      ipAddress: request.ip,
      userAgent: request.headers["user-agent"],
    });

    reply.code(201).send({
      success: true,
      data: { task, assetRentalId: id, idempotent: false },
    });
  });
}
