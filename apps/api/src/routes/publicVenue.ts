import { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  NotFoundError,
  ValidationError,
  ConflictError,
} from "../utils/errors";
import { VenueBookingStatus, VenueSpaceStatus } from "@prisma/client";

/** Same overlap semantics as venueCommercial (no COMPLETED blocking). */
const BOOKING_BLOCKING: VenueBookingStatus[] = [
  VenueBookingStatus.AWAITING_APPROVAL,
  VenueBookingStatus.APPROVED,
  VenueBookingStatus.QUOTED,
  VenueBookingStatus.CONFIRMED,
  VenueBookingStatus.PAID_PARTIAL,
];

const publicBookingRequestSchema = z.object({
  title: z.string().min(2).max(255),
  organizerName: z.string().min(1).max(200),
  organizerEmail: z.string().email(),
  organizerPhone: z.string().max(40).optional(),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  message: z.string().max(8000).optional(),
  intent: z.enum(["quote", "request"]).optional().default("request"),
});

export async function publicVenueRoutes(fastify: FastifyInstance) {
  async function resolveDropzone(slug: string) {
    const dz = await fastify.prisma.dropzone.findFirst({
      where: { slug, status: "active" },
      select: { id: true, name: true, slug: true, currency: true, timezone: true },
    });
    return dz;
  }

  async function assertNoOverlap(
    dropzoneId: number,
    venueSpaceId: number,
    startAt: Date,
    endAt: Date
  ) {
    if (startAt >= endAt) {
      throw new ValidationError({}, "endAt must be after startAt");
    }
    const overlap = await fastify.prisma.venueBooking.findFirst({
      where: {
        dropzoneId,
        venueSpaceId,
        status: { in: BOOKING_BLOCKING },
        AND: [{ startAt: { lt: endAt } }, { endAt: { gt: startAt } }],
      },
    });
    if (overlap) {
      throw new ConflictError("Requested time range is not available");
    }
  }

  fastify.get<{ Params: { dropzoneSlug: string } }>(
    "/public/dropzones/:dropzoneSlug/venue-spaces",
    async (request, reply) => {
      const slug = request.params.dropzoneSlug;
      const dz = await resolveDropzone(slug);
      if (!dz) {
        return reply.code(404).send({ success: false, error: "Dropzone not found" });
      }

      const spaces = await fastify.prisma.venueSpace.findMany({
        where: {
          dropzoneId: dz.id,
          status: VenueSpaceStatus.ACTIVE,
        },
        select: {
          id: true,
          uuid: true,
          name: true,
          slug: true,
          description: true,
          spaceType: true,
          useMode: true,
          capacity: true,
          indoor: true,
          basePriceCents: true,
          currency: true,
        },
        orderBy: { name: "asc" },
        take: 200,
      });

      reply.send({
        success: true,
        data: {
          dropzone: dz,
          spaces,
        },
      });
    }
  );

  fastify.get<{
    Params: { dropzoneSlug: string; spaceUuid: string };
  }>("/public/dropzones/:dropzoneSlug/venue-spaces/:spaceUuid", async (request, reply) => {
    const { dropzoneSlug, spaceUuid } = request.params;
    const dz = await resolveDropzone(dropzoneSlug);
    if (!dz) {
      return reply.code(404).send({ success: false, error: "Dropzone not found" });
    }

    const space = await fastify.prisma.venueSpace.findFirst({
      where: {
        uuid: spaceUuid,
        dropzoneId: dz.id,
        status: VenueSpaceStatus.ACTIVE,
      },
    });

    if (!space) {
      return reply.code(404).send({ success: false, error: "Venue space not found" });
    }

    reply.send({
      success: true,
      data: {
        dropzone: dz,
        space,
      },
    });
  });

  fastify.post<{
    Params: { dropzoneSlug: string; spaceUuid: string };
  }>(
    "/public/dropzones/:dropzoneSlug/venue-spaces/:spaceUuid/booking-requests",
    async (request, reply) => {
      const { dropzoneSlug, spaceUuid } = request.params;
      const body = publicBookingRequestSchema.parse(request.body);

      const dz = await resolveDropzone(dropzoneSlug);
      if (!dz) {
        return reply.code(404).send({ success: false, error: "Dropzone not found" });
      }

      const space = await fastify.prisma.venueSpace.findFirst({
        where: {
          uuid: spaceUuid,
          dropzoneId: dz.id,
          status: VenueSpaceStatus.ACTIVE,
        },
      });
      if (!space) {
        return reply.code(404).send({ success: false, error: "Venue space not found" });
      }

      const startAt = new Date(body.startAt);
      const endAt = new Date(body.endAt);
      await assertNoOverlap(dz.id, space.id, startAt, endAt);

      const intentLabel = body.intent === "quote" ? "Quote request" : "Booking request";
      const descriptionParts = [
        `[Public ${intentLabel}]`,
        body.message?.trim() || undefined,
      ].filter(Boolean);
      const description =
        descriptionParts.length > 0 ? descriptionParts.join("\n\n") : `[Public ${intentLabel}]`;

      const booking = await fastify.prisma.venueBooking.create({
        data: {
          dropzoneId: dz.id,
          venueSpaceId: space.id,
          title: body.title,
          description,
          organizerName: body.organizerName,
          organizerEmail: body.organizerEmail,
          organizerPhone: body.organizerPhone,
          startAt,
          endAt,
          status: VenueBookingStatus.DRAFT_INQUIRY,
          currency: space.currency || dz.currency || "USD",
        },
      });

      reply.code(201).send({
        success: true,
        data: {
          id: booking.id,
          uuid: booking.uuid,
          status: booking.status,
          message:
            "Request received. The dropzone will review your inquiry and follow up by email.",
        },
      });
    }
  );
}
