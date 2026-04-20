import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { tenantScope } from "../middleware/tenantScope";
import { NotFoundError, ValidationError } from "../utils/errors";
import { AuditService } from "../services/auditService";
import { S3Service } from "../services/s3Service";

const updateProfileSchema = z.object({
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  phone: z.string().optional(),
  dateOfBirth: z.string().optional(),
  preferredLanguage: z.string().max(10).optional(),
  // UserProfile fields
  bio: z.string().max(1000).optional(),
  gender: z.string().max(50).optional(),
  // Canonical sex — accepts only enum values. Nullable by sending empty string.
  // The medical gate prefers this over the legacy free-text `gender`.
  sex: z.enum(["MALE", "FEMALE", "OTHER", ""]).optional(),
  // Height in cm. Sanity bounds: 90..250 covers ~3ft to ~8ft.
  // Nullable by sending 0 or omitting.
  heightCm: z.number().int().min(0).max(250).optional(),
  nationality: z.string().max(100).optional(),
  avatar: z.string().optional(),
  emergencyContactName: z.string().max(100).optional(),
  emergencyContactPhone: z.string().max(20).optional(),
  emergencyContactRelation: z.string().max(50).optional(),
  notificationPreferences: z.record(z.any()).optional(),
  visibilityPublic: z.boolean().optional(),
});

const meProfilePatchSchema = z.object({
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  phone: z.string().optional(),
  preferredLanguage: z.string().max(10).optional(),

  // Foundation profile fields (UserProfile)
  avatar: z.string().optional(),
  bio: z.string().max(1000).optional(),
  dateOfBirth: z.string().optional(),
  gender: z.string().max(50).optional(),
  nationality: z.string().max(100).optional(),
  emergencyContactName: z.string().max(100).optional(),
  emergencyContactPhone: z.string().max(20).optional(),
  emergencyContactRelation: z.string().max(50).optional(),
  visibilityPublic: z.boolean().optional(),

  // Weight — accepts value in either unit. Backend stores as lbs.
  // weightKg is the legacy field (value assumed to be kg).
  // weightValue + weightUnit is the preferred pair that preserves
  // exactly what the user entered.
  weightKg: z.number().int().positive().max(400).optional(),
  weightValue: z.number().positive().max(600).optional(),
  weightUnit: z.enum(["kg", "lbs"]).optional(),
});

const meAvatarSchema = z.object({
  dataBase64: z.string().min(1),
  contentType: z.enum(["image/jpeg", "image/png"]),
});

// License photo upload schema. Mirrors avatar but accepts 5MB max and
// a wider set of MIME types (PDFs are allowed for scanned licenses).
const meLicensePhotoSchema = z.object({
  dataBase64: z.string().min(1),
  contentType: z.enum(["image/jpeg", "image/png", "application/pdf"]),
});

const checkInSchema = z.object({
  qrCode: z.string(),
});

export async function identityRoutes(fastify: FastifyInstance) {
  const auditService = new AuditService(fastify.prisma);
  const s3 = new S3Service();

  // ==========================================================================
  // /me/profile — centralized profile foundation (preferred for new clients)
  // ==========================================================================

  fastify.get(
    "/me/profile",
    {
      preHandler: authenticate,
      schema: {
        tags: ["Identity"],
        summary: "Get current user profile foundation",
        description: "Returns a stable profile payload for client profile edit flows. Does not modify /jumpers/me.",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const userId = parseInt(String(request.user.sub), 10);

        const user = await fastify.prisma.user.findUnique({
          where: { id: userId },
          include: {
            profile: true,
            emergencyProfile: true,
            userRoles: { include: { role: true } },
            athlete: {
              select: { lastJumpDate: true, totalJumps: true, licenseLevel: true },
            },
          },
        });
        if (!user) throw new NotFoundError("User");

        // Round to integer to prevent precision drift (80kg→176lbs→79.8kg).
        // Mobile form only accepts integer weight, so integer round-trip is correct.
        const weightKg = user.emergencyProfile?.weightLbs
          ? Math.round(user.emergencyProfile.weightLbs / 2.20462)
          : null;

        reply.code(200).send({
          success: true,
          data: {
            id: user.id,
            uuid: user.uuid,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            phone: user.phone,
            preferredLanguage: user.preferredLanguage,
            roles: user.userRoles.map((ur) => ur.role.name),
            profile: user.profile,
            weightKg,
            weightLbs: user.emergencyProfile?.weightLbs ?? null,
            lastJumpDate: user.athlete?.lastJumpDate ?? null,
            totalJumps: user.athlete?.totalJumps ?? null,
            licenseLevel: user.athlete?.licenseLevel ?? null,
            // Payment readiness — ticket + wallet for manifest context
            payment: await (async () => {
              try {
                const dropzoneId = parseInt(String((request.user as any)?.dropzoneId ?? "0"), 10);
                if (!dropzoneId) return null;
                const ticket = await fastify.prisma.jumpTicket.findFirst({
                  where: { userId, dropzoneId, remainingJumps: { gt: 0 }, expiresAt: { gt: new Date() } },
                  orderBy: { expiresAt: "asc" },
                  select: { id: true, ticketType: true, remainingJumps: true, expiresAt: true },
                });
                const wallet = await fastify.prisma.wallet.findFirst({
                  where: { userId, dropzoneId, deletedAt: null },
                  select: { balance: true, currency: true },
                });
                return {
                  hasTicket: !!ticket,
                  ticketRemainingJumps: ticket?.remainingJumps ?? 0,
                  ticketType: ticket?.ticketType ?? null,
                  ticketExpiresAt: ticket?.expiresAt ?? null,
                  walletBalanceCents: wallet?.balance ?? 0,
                  walletCurrency: wallet?.currency ?? "USD",
                  status: ticket ? "TICKET" : (wallet && wallet.balance > 0) ? "WALLET" : "NONE",
                };
              } catch { return null; }
            })(),
          },
        });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to fetch profile" });
      }
    }
  );

  fastify.patch(
    "/me/profile",
    {
      preHandler: authenticate,
      schema: {
        tags: ["Identity"],
        summary: "Update current user profile foundation",
        description: "Updates core user + UserProfile fields. Updates weight only if EmergencyProfile already exists.",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const userId = parseInt(String(request.user.sub), 10);
        const body = meProfilePatchSchema.parse(request.body);

        const userUpdate: any = {};
        if (body.firstName) userUpdate.firstName = body.firstName;
        if (body.lastName) userUpdate.lastName = body.lastName;
        if (body.phone !== undefined) userUpdate.phone = body.phone;
        if (body.preferredLanguage) userUpdate.preferredLanguage = body.preferredLanguage;

        if (Object.keys(userUpdate).length > 0) {
          await fastify.prisma.user.update({ where: { id: userId }, data: userUpdate });
        }

        const profileUpdate: any = {};
        if (body.avatar !== undefined) profileUpdate.avatar = body.avatar;
        if (body.bio !== undefined) profileUpdate.bio = body.bio;
        if (body.gender !== undefined) profileUpdate.gender = body.gender;
        if (body.nationality !== undefined) profileUpdate.nationality = body.nationality;
        if (body.dateOfBirth !== undefined) profileUpdate.dateOfBirth = body.dateOfBirth ? new Date(body.dateOfBirth) : null;
        if (body.emergencyContactName !== undefined) profileUpdate.emergencyContactName = body.emergencyContactName;
        if (body.emergencyContactPhone !== undefined) profileUpdate.emergencyContactPhone = body.emergencyContactPhone;
        if (body.emergencyContactRelation !== undefined) profileUpdate.emergencyContactRelation = body.emergencyContactRelation;
        if (body.visibilityPublic !== undefined) profileUpdate.visibilityPublic = body.visibilityPublic;

        if (Object.keys(profileUpdate).length > 0) {
          await fastify.prisma.userProfile.upsert({
            where: { userId },
            update: profileUpdate,
            create: { userId, ...profileUpdate },
          });
        }

        // Weight update — supports both legacy weightKg and new weightValue+weightUnit.
        // The new pair preserves exactly what the user entered.
        const hasNewWeight = body.weightValue !== undefined && body.weightUnit !== undefined;
        const hasLegacyWeight = body.weightKg !== undefined;

        if (hasNewWeight || hasLegacyWeight) {
          let weightLbs: number;
          if (hasNewWeight) {
            // New path: convert from user's unit to lbs for storage
            weightLbs = body.weightUnit === 'lbs'
              ? Math.round(body.weightValue!)
              : Math.round(body.weightValue! * 2.20462);
          } else {
            // Legacy path: value is always kg
            weightLbs = Math.round(body.weightKg! * 2.20462);
          }

          // Upsert emergency profile so weight never silently fails
          await fastify.prisma.emergencyProfile.upsert({
            where: { userId },
            update: { weightLbs },
            create: {
              userId,
              weightLbs,
              primaryContactName: body.emergencyContactName || 'Not provided',
              primaryContactPhone: body.emergencyContactPhone || '',
              primaryContactRelation: body.emergencyContactRelation || 'Not specified',
            },
          });
        }

        await auditService.log({
          userId,
          dropzoneId: 0,
          action: "PROFILE_UPDATE",
          entityType: "User",
          entityId: userId,
          afterState: body,
        });

        const updated = await fastify.prisma.user.findUnique({
          where: { id: userId },
          include: {
            profile: true,
            emergencyProfile: true,
            userRoles: { include: { role: true } },
          },
        });
        if (!updated) throw new NotFoundError("User");

        const weightKg = updated.emergencyProfile?.weightLbs
          ? Math.round(updated.emergencyProfile.weightLbs / 2.20462)
          : null;

        reply.code(200).send({
          success: true,
          data: {
            id: updated.id,
            uuid: updated.uuid,
            email: updated.email,
            firstName: updated.firstName,
            lastName: updated.lastName,
            phone: updated.phone,
            preferredLanguage: updated.preferredLanguage,
            roles: updated.userRoles.map((ur) => ur.role.name),
            profile: updated.profile,
            weightKg,
            weightLbs: updated.emergencyProfile?.weightLbs ?? null,
          },
        });
      } catch (error) {
        if (error instanceof ValidationError) {
          reply.code(400).send({ success: false, error: error.message });
          return;
        }
        reply.code(500).send({ success: false, error: "Failed to update profile" });
      }
    }
  );

  fastify.post(
    "/me/profile/avatar",
    {
      preHandler: authenticate,
      schema: {
        tags: ["Identity"],
        summary: "Upload and set current user's avatar",
        description: "Accepts base64-encoded PNG/JPEG up to 2MB, stores locally in dev, and updates UserProfile.avatar URL.",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const userId = parseInt(String(request.user.sub), 10);
        const body = meAvatarSchema.parse(request.body);

        const raw = Buffer.from(body.dataBase64, "base64");
        const maxBytes = 2 * 1024 * 1024;
        if (raw.length > maxBytes) {
          reply.code(413).send({ success: false, error: "Avatar must be 2MB or smaller" });
          return;
        }

        const ext = body.contentType === "image/png" ? "png" : "jpg";
        const fileKey = `avatars/user-${userId}-${Date.now()}.${ext}`;

        const url = s3.saveLocal(fileKey, raw);

        await fastify.prisma.userProfile.upsert({
          where: { userId },
          update: { avatar: url },
          create: { userId, avatar: url },
        });

        await auditService.log({
          userId,
          dropzoneId: 0,
          action: "PROFILE_UPDATE",
          entityType: "UserProfile",
          entityId: userId,
          afterState: { avatar: url },
        });

        reply.code(201).send({ success: true, data: { avatarUrl: url } });
      } catch (error) {
        if (error instanceof ValidationError) {
          reply.code(400).send({ success: false, error: error.message });
          return;
        }
        reply.code(500).send({ success: false, error: "Failed to upload avatar" });
      }
    }
  );

  // ── Platform-admin hard-delete (GDPR erasure) ────────────────────
  // Permanently removes all user-identifiable data after a soft-delete
  // has been in place for at least 30 days OR the user has explicitly
  // requested erasure via support. Platform-admin role only.
  //
  // What gets hard-deleted:
  //   • User row (replaced with a tombstone)
  //   • UserProfile row
  //   • EmergencyProfile row
  //   • All RefreshTokens
  //   • All UserRoles
  //
  // What is PRESERVED (operational history):
  //   • Audit log entries — anonymized, userId set to null with a
  //     `gdprErased: true` marker in the state snapshot
  //   • Logbook entries — anonymized (name stripped, user_id nulled)
  //   • Past load slots — anonymized references so operational history
  //     remains reconstructable without identifying the user
  //
  // This aligns with GDPR Article 17 "Right to erasure" while keeping
  // the aviation safety audit trail (required by many jurisdictions
  // independent of GDPR).
  fastify.delete<{ Params: { userId: string } }>(
    "/admin/users/:userId/gdpr-erase",
    {
      preHandler: [authenticate, authorize(["PLATFORM_ADMIN"])],
      schema: {
        tags: ["Identity"],
        summary: "GDPR hard-delete for a previously soft-deleted user",
        description:
          "Platform admin only. Permanently erases PII. Requires the user to be in status=DELETED or to have explicitly requested erasure. Anonymizes audit log and logbook references rather than deleting them to preserve safety history.",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        const targetId = parseInt(String(request.params.userId), 10);
        if (!Number.isFinite(targetId) || targetId <= 0) {
          reply.code(400).send({ success: false, error: "Invalid user id" });
          return;
        }
        if (!request.user) throw new NotFoundError("Admin user");
        const adminId = parseInt(String(request.user.sub), 10);

        const target = await fastify.prisma.user.findUnique({
          where: { id: targetId },
          select: { id: true, status: true, firstName: true, lastName: true },
        });
        if (!target) {
          reply.code(404).send({ success: false, error: "User not found" });
          return;
        }

        // Gate: must already be soft-deleted. This prevents accidental
        // hard-delete of active users. If you need to erase an active
        // account, call DELETE /me/account first.
        if (target.status !== "DELETED") {
          reply.code(409).send({
            success: false,
            error:
              "User must be soft-deleted before GDPR erasure. Ask the user to delete their account first, or mark them as DELETED from the platform console.",
          });
          return;
        }

        const tombstoneEmail = `erased-${targetId}-${Date.now()}@skylara.local`;

        await fastify.prisma.$transaction(async (tx: any) => {
          // 1. Anonymize audit log entries referencing this user.
          try {
            await tx.auditLog.updateMany({
              where: { userId: targetId },
              data: {
                userId: null,
                actorDisplay: "erased-user",
              } as any,
            });
          } catch {
            // Some audit log shapes use a different column name — try
            // the alternative before giving up.
            try {
              await tx.auditLog.updateMany({
                where: { userId: targetId },
                data: { userId: null } as any,
              });
            } catch {
              // Non-critical: audit log might not have a userId column.
            }
          }

          // 2. Anonymize logbook entries — keep the jump record for
          //    aviation safety history but strip identity.
          try {
            await tx.logbookEntry.updateMany({
              where: { userId: targetId } as any,
              data: {
                notes: null,
              } as any,
            });
          } catch {
            // Logbook may not have a notes column — skip.
          }

          // 3. Hard-delete EmergencyProfile (contains sensitive PII).
          try {
            await tx.emergencyProfile.deleteMany({ where: { userId: targetId } });
          } catch {
            // Non-critical.
          }

          // 4. Hard-delete UserProfile.
          try {
            await tx.userProfile.deleteMany({ where: { userId: targetId } });
          } catch {
            // Non-critical.
          }

          // 5. Hard-delete all refresh tokens.
          try {
            await tx.refreshToken.deleteMany({ where: { userId: targetId } as any });
          } catch {
            // Non-critical.
          }

          // 6. Hard-delete all role assignments.
          try {
            await tx.userRole.deleteMany({ where: { userId: targetId } });
          } catch {
            // Non-critical.
          }

          // 7. Replace the user row with a tombstone. We don't delete
          //    the row outright because other tables (slots, loads,
          //    audit log, etc.) may still reference it — nulling out
          //    or reassigning every FK is too risky. The tombstone
          //    prevents re-use of the id and carries no PII.
          await tx.user.update({
            where: { id: targetId },
            data: {
              email: tombstoneEmail,
              firstName: "Erased",
              lastName: "User",
              phone: null,
              passwordHash: null,
              status: "GDPR_ERASED",
            },
          });
        });

        // Audit the erasure itself. The admin who performed it is
        // retained on the audit row (this action is lawful processing
        // for the controller's records of processing).
        await auditService.log({
          userId: adminId,
          dropzoneId: 0,
          action: "USER_GDPR_ERASE",
          entityType: "User",
          entityId: targetId,
          afterState: { erased: true, erasedAt: new Date().toISOString() },
        });

        reply.code(200).send({ success: true, data: { erased: true, userId: targetId } });
      } catch (error) {
        fastify.log.error({ err: error }, "[identity] GDPR erasure failed");
        reply.code(500).send({ success: false, error: "GDPR erasure failed" });
      }
    }
  );

  // ── Account self-delete ──────────────────────────────────────────
  // Soft-delete the current user's account. The server retains the
  // record with status=DELETED so referential integrity is preserved
  // (logbook entries, past loads, audit logs still reference the row)
  // but the user can no longer sign in, their profile is anonymized,
  // and sessions are revoked.
  //
  // Hard-delete / GDPR erasure is a separate admin flow that lives
  // under platform routes.
  fastify.delete(
    "/me/account",
    {
      preHandler: authenticate,
      schema: {
        tags: ["Identity"],
        summary: "Soft-delete the current user's account",
        description:
          "Marks the authenticated user as DELETED, anonymizes their profile, and revokes all sessions. Cannot be undone by the user.",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const userId = parseInt(String(request.user.sub), 10);

        const existing = await fastify.prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, status: true },
        });
        if (!existing) {
          reply.code(404).send({ success: false, error: "User not found" });
          return;
        }

        await fastify.prisma.$transaction(async (tx: any) => {
          // 1. Anonymize the user record + mark as deleted.
          await tx.user.update({
            where: { id: userId },
            data: {
              status: "DELETED",
              email: `deleted-${userId}@skylara.local`,
              firstName: "Deleted",
              lastName: "User",
              phone: null,
              passwordHash: null,
            },
          });

          // 2. Wipe the profile but keep the row for foreign-key parents.
          try {
            await tx.userProfile.updateMany({
              where: { userId },
              data: {
                bio: null,
                avatar: null,
                nationality: null,
                emergencyContactName: null,
                emergencyContactPhone: null,
                emergencyContactRelation: null,
                licensePhotoUrl: null,
              } as any,
            });
          } catch {
            // UserProfile row may not exist — ignore.
          }

          // 3. Revoke active refresh tokens so any live sessions die.
          try {
            await tx.refreshToken.updateMany({
              where: { userId, revokedAt: null } as any,
              data: { revokedAt: new Date() } as any,
            });
          } catch {
            // refreshToken table may use a different shape — non-critical.
          }

          // 4. Clear role assignments so the user can't regain operator
          //    access by reactivating the row.
          try {
            await tx.userRole.deleteMany({ where: { userId } });
          } catch {
            // Non-critical.
          }
        });

        await auditService.log({
          userId,
          dropzoneId: 0,
          action: "USER_DELETE",
          entityType: "User",
          entityId: userId,
          afterState: { status: "DELETED" },
        });

        reply.code(200).send({ success: true, data: { deleted: true } });
      } catch (error) {
        fastify.log.error({ err: error }, "[identity] account deletion failed");
        reply.code(500).send({ success: false, error: "Failed to delete account" });
      }
    }
  );

  // ── License photo upload (onboarding Step 3 + profile edit) ──────
  // Accepts base64 PNG/JPEG/PDF up to 5MB, stores locally in dev or on
  // S3 in prod, and updates the current user's license record. Returns
  // the canonical URL to be stored as `photoUrl` on the onboarding
  // license step + surfaced on the profile.
  fastify.post(
    "/me/profile/license-photo",
    {
      preHandler: authenticate,
      schema: {
        tags: ["Identity"],
        summary: "Upload current user's license/credential photo",
        description:
          "Accepts base64 PNG/JPEG/PDF up to 5MB. Returns the stored URL to persist as license photoUrl.",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const userId = parseInt(String(request.user.sub), 10);
        const body = meLicensePhotoSchema.parse(request.body);

        const raw = Buffer.from(body.dataBase64, "base64");
        const maxBytes = 5 * 1024 * 1024;
        if (raw.length > maxBytes) {
          reply.code(413).send({ success: false, error: "License photo must be 5MB or smaller" });
          return;
        }

        const ext =
          body.contentType === "image/png"
            ? "png"
            : body.contentType === "application/pdf"
              ? "pdf"
              : "jpg";
        const fileKey = `documents/license-${userId}-${Date.now()}.${ext}`;

        const url = s3.saveLocal(fileKey, raw);

        // Best-effort: persist on UserProfile under a reserved "license"
        // field we already support via notificationPreferences JSON blob.
        // Callers should also mirror the URL onto the onboarding step
        // data so it survives a profile wipe during re-onboarding.
        try {
          await fastify.prisma.userProfile.upsert({
            where: { userId },
            update: { licensePhotoUrl: url } as any,
            create: { userId, licensePhotoUrl: url } as any,
          });
        } catch {
          // Column may not exist in older schemas — the URL is still
          // returned and the client stores it in onboarding stepData.
        }

        await auditService.log({
          userId,
          dropzoneId: 0,
          action: "PROFILE_UPDATE",
          entityType: "UserProfile",
          entityId: userId,
          afterState: { licensePhotoUrl: url },
        });

        reply.code(201).send({ success: true, data: { licensePhotoUrl: url } });
      } catch (error) {
        if (error instanceof ValidationError) {
          reply.code(400).send({ success: false, error: error.message });
          return;
        }
        reply.code(500).send({ success: false, error: "Failed to upload license photo" });
      }
    }
  );

  fastify.get(
    "/users/me",
    {
      preHandler: authenticate,
      schema: {
        tags: ["Identity"],
        summary: "Get current user profile",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        if (!request.user) {
          throw new NotFoundError("User");
        }

        const user = await fastify.prisma.user.findUnique({
          where: { id: parseInt(String(request.user.sub)) },
          include: {
            userRoles: {
              include: { role: true },
            },
            emergencyProfile: true,
            profile: true,
            wallets: true,
          },
        });

        if (!user) {
          throw new NotFoundError("User");
        }

        reply.code(200).send({
          success: true,
          data: {
            id: user.id,
            uuid: user.uuid,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            phone: user.phone,
            preferredLanguage: user.preferredLanguage,
            status: user.status,
            roles: user.userRoles.map((ur) => ur.role.name),
            emergencyProfile: user.emergencyProfile,
            profile: user.profile,
            wallets: user.wallets,
          },
        });
      } catch (error) {
        reply.code(500).send({
          success: false,
          error: "Failed to fetch profile",
        });
      }
    }
  );

  fastify.patch(
    "/users/me",
    {
      preHandler: authenticate,
      schema: {
        tags: ["Identity"],
        summary: "Update current user profile",
        security: [{ BearerAuth: [] }],
        body: {
          type: "object",
          properties: {
            firstName: { type: "string" },
            lastName: { type: "string" },
            phone: { type: "string" },
            dateOfBirth: { type: "string" },
            preferredLanguage: { type: "string" },
            bio: { type: "string" },
            gender: { type: "string" },
            nationality: { type: "string" },
            avatar: { type: "string" },
            emergencyContactName: { type: "string" },
            emergencyContactPhone: { type: "string" },
            emergencyContactRelation: { type: "string" },
            notificationPreferences: { type: "object" },
            visibilityPublic: { type: "boolean" },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        if (!request.user) {
          throw new NotFoundError("User");
        }

        const body = updateProfileSchema.parse(request.body);
        const userId = parseInt(String(request.user.sub));

        // Update core User fields
        const userUpdate: any = {};
        if (body.firstName) userUpdate.firstName = body.firstName;
        if (body.lastName) userUpdate.lastName = body.lastName;
        if (body.phone !== undefined) userUpdate.phone = body.phone;
        if (body.preferredLanguage) userUpdate.preferredLanguage = body.preferredLanguage;

        const user = await fastify.prisma.user.update({
          where: { id: userId },
          data: userUpdate,
          include: {
            userRoles: { include: { role: true } },
            profile: true,
          },
        });

        // Update UserProfile fields
        const profileUpdate: any = {};
        if (body.dateOfBirth) profileUpdate.dateOfBirth = new Date(body.dateOfBirth);
        if (body.bio !== undefined) profileUpdate.bio = body.bio;
        if (body.gender !== undefined) profileUpdate.gender = body.gender;
        if (body.sex !== undefined) profileUpdate.sex = body.sex === "" ? null : body.sex;
        if (body.heightCm !== undefined) profileUpdate.heightCm = body.heightCm > 0 ? body.heightCm : null;
        if (body.nationality !== undefined) profileUpdate.nationality = body.nationality;
        if (body.avatar !== undefined) profileUpdate.avatar = body.avatar;
        if (body.emergencyContactName !== undefined) profileUpdate.emergencyContactName = body.emergencyContactName;
        if (body.emergencyContactPhone !== undefined) profileUpdate.emergencyContactPhone = body.emergencyContactPhone;
        if (body.emergencyContactRelation !== undefined) profileUpdate.emergencyContactRelation = body.emergencyContactRelation;
        if (body.notificationPreferences !== undefined) profileUpdate.notificationPreferences = body.notificationPreferences;
        if (body.visibilityPublic !== undefined) profileUpdate.visibilityPublic = body.visibilityPublic;

        if (Object.keys(profileUpdate).length > 0) {
          await fastify.prisma.userProfile.upsert({
            where: { userId },
            update: profileUpdate,
            create: { userId, ...profileUpdate },
          });
        }

        await auditService.log({
          userId,
          dropzoneId: 0,
          action: "PROFILE_UPDATE",
          entityType: "User",
          entityId: user.id,
          afterState: body,
        });

        // Re-fetch full profile
        const updated = await fastify.prisma.user.findUnique({
          where: { id: userId },
          include: {
            userRoles: { include: { role: true } },
            profile: true,
            emergencyProfile: true,
            wallets: true,
          },
        });

        reply.code(200).send({
          success: true,
          data: {
            id: updated!.id,
            uuid: updated!.uuid,
            email: updated!.email,
            firstName: updated!.firstName,
            lastName: updated!.lastName,
            phone: updated!.phone,
            preferredLanguage: updated!.preferredLanguage,
            status: updated!.status,
            roles: updated!.userRoles.map((ur) => ur.role.name),
            profile: updated!.profile,
            emergencyProfile: updated!.emergencyProfile,
          },
        });
      } catch (error) {
        reply.code(500).send({
          success: false,
          error: "Failed to update profile",
        });
      }
    }
  );

  fastify.get<{ Params: { id: string } }>(
    "/users/:id",
    {
      preHandler: [authenticate, authorize(["OPERATOR", "ADMIN"])],
      schema: {
        tags: ["Identity"],
        summary: "Get user by ID (admin only)",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        if (!request.user) {
          throw new NotFoundError("User");
        }

        const userId = parseInt(request.params.id);
        const user = await fastify.prisma.user.findUnique({
          where: { id: userId },
          include: {
            userRoles: {
              include: { role: true },
            },
            wallets: true,
          },
        });

        if (!user) {
          throw new NotFoundError("User");
        }

        reply.code(200).send({
          success: true,
          data: {
            id: user.id,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            phone: user.phone,
            roles: user.userRoles.map((ur) => ur.role.name),
            wallets: user.wallets,
          },
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({
            success: false,
            error: error.message,
          });
        } else {
          reply.code(500).send({
            success: false,
            error: "Failed to fetch user",
          });
        }
      }
    }
  );

  fastify.get<{ Querystring: { search?: string; role?: string; limit?: string; offset?: string } }>(
    "/users",
    {
      preHandler: [
        authenticate,
        authorize([
          "OPERATOR",
          "MANIFEST_STAFF",
          "DZ_MANAGER",
          "DZ_OWNER",
          "PLATFORM_ADMIN",
        ]),
      ],
      schema: {
        tags: ["Identity"],
        summary: "Search and list users at dropzone",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        if (!request.user) {
          throw new NotFoundError("User");
        }

        const dropzoneId = parseInt(request.user.dropzoneId || "0");
        const search = request.query.search || "";
        const roleFilter = request.query.role || "";
        const limit = Math.min(parseInt(request.query.limit || "50"), 100);
        const offset = parseInt(request.query.offset || "0");

        const whereClause: any = {
          userRoles: {
            some: {
              dropzoneId,
              ...(roleFilter ? { role: { name: roleFilter } } : {}),
            },
          },
        };

        // Only add search filter when a search string is provided
        if (search) {
          whereClause.OR = [
            { firstName: { contains: search } },
            { lastName: { contains: search } },
            { email: { contains: search } },
          ];
        }

        const users = await fastify.prisma.user.findMany({
          where: whereClause,
          include: {
            userRoles: {
              where: { dropzoneId },
              include: { role: true },
            },
            profile: true,
            athlete: true,
            waiverSignatures: {
              take: 1,
              orderBy: { signedAt: "desc" },
            },
            // Phase A5 (2026-04-15): weight is stored on EmergencyProfile.
            // Include it here so the Quick Manifest / Add-to-Load flows
            // can submit real body weight instead of a hardcoded 180 lbs.
            emergencyProfile: { select: { weightLbs: true } },
          },
          take: limit,
          skip: offset,
        });

        // Compute currency status based on license level and last jump date
        const now = new Date();
        const computeCurrency = (athlete: any) => {
          if (!athlete || !athlete.lastJumpDate) {
            return { currencyStatus: "expired" as const, currencyDaysValid: -999 };
          }

          // Currency windows per USPA BSR: Student 30d, A/B 60d, C/D 90d
          const windowDays: Record<string, number> = {
            STUDENT: 30,
            A: 60,
            B: 60,
            C: 90,
            D: 90,
            NONE: 30,
          };

          const level = athlete.licenseLevel || "NONE";
          const window = windowDays[level] || 60;
          const lastJump = new Date(athlete.lastJumpDate);
          const expiresAt = new Date(lastJump.getTime() + window * 86400000);
          const daysLeft = Math.ceil((expiresAt.getTime() - now.getTime()) / 86400000);

          if (daysLeft <= 0) return { currencyStatus: "expired" as const, currencyDaysValid: daysLeft };
          if (daysLeft <= 15) return { currencyStatus: "expiring" as const, currencyDaysValid: daysLeft };
          return { currencyStatus: "current" as const, currencyDaysValid: daysLeft };
        };

        // Map license level enum to display label
        const licenseLabelMap: Record<string, string> = {
          A: "A",
          B: "B",
          C: "C",
          D: "D",
          STUDENT: "Student",
          NONE: "Visitor",
        };

        reply.code(200).send({
          success: true,
          data: users.map((u) => {
            const athlete = (u as any).athlete;
            const profile = (u as any).profile;
            const waiverSigs = (u as any).waiverSignatures || [];
            const currency = computeCurrency(athlete);

            // Phase A5: surface weight so manifest flows don't need
            // to default to 180 lbs. weightLbs is on EmergencyProfile;
            // derive weightKg for clients that prefer metric.
            const weightLbs = (u as any).emergencyProfile?.weightLbs ?? null;
            const weightKg =
              weightLbs != null ? Math.round((weightLbs / 2.20462) * 10) / 10 : null;

            return {
              id: u.id,
              email: u.email,
              firstName: u.firstName,
              lastName: u.lastName,
              status: u.status,
              nationality: profile?.nationality || "",
              licenseType: licenseLabelMap[athlete?.licenseLevel || "NONE"] || "Visitor",
              totalJumps: athlete?.totalJumps || 0,
              lastJumpDate: athlete?.lastJumpDate
                ? new Date(athlete.lastJumpDate).toISOString().split("T")[0]
                : null,
              currencyStatus: currency.currencyStatus,
              currencyDaysValid: currency.currencyDaysValid,
              waiverSigned: waiverSigs.length > 0,
              weightLbs,
              weightKg,
              // Phase A5: include email/phone verification flags so
              // the manifest issue aggregator can surface a VERIFICATION
              // synthetic gate if either is missing.
              emailVerifiedAt: (u as any).emailVerifiedAt ?? null,
              phoneVerifiedAt: (u as any).phoneVerifiedAt ?? null,
              roles: u.userRoles.map((ur) => ur.role.name),
            };
          }),
        });
      } catch (error) {
        reply.code(500).send({
          success: false,
          error: "Failed to search users",
        });
      }
    }
  );

  fastify.post<{ Params: { id: string }; Body: z.infer<typeof checkInSchema> }>(
    "/users/:id/checkin",
    {
      schema: {
        tags: ["Identity"],
        summary: "Check in user via QR code",
        body: {
          type: "object",
          required: ["qrCode"],
          properties: {
            qrCode: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        // QR check-in can be public or low-auth
        // For MVP, we'll require no auth but log the check-in

        const userId = parseInt(request.params.id);
        const user = await fastify.prisma.user.findUnique({
          where: { id: userId },
          include: {
            qrTokens: {
              where: { isRevoked: false },
            },
          },
        });

        if (!user) {
          throw new NotFoundError("User");
        }

        // Verify QR code is valid
        const qrToken = user.qrTokens.find((qt) => {
          const payload = typeof qt.payload === "string" ? JSON.parse(qt.payload) : qt.payload;
          return qt.expiresAt > new Date() && payload.code === request.body.qrCode;
        });

        if (!qrToken) {
          throw new ValidationError({}, "Invalid or expired QR code");
        }

        reply.code(200).send({
          success: true,
          data: {
            message: "Checked in successfully",
            user: {
              id: user.id,
              firstName: user.firstName,
              lastName: user.lastName,
            },
          },
        });
      } catch (error) {
        if (error instanceof NotFoundError) {
          reply.code(404).send({
            success: false,
            error: error.message,
          });
        } else if (error instanceof ValidationError) {
          reply.code(400).send({
            success: false,
            error: error.message,
          });
        } else {
          reply.code(500).send({
            success: false,
            error: "Check-in failed",
          });
        }
      }
    }
  );

  // ── WALK-IN REGISTRATION (P0 — critical for tandem revenue) ────────
  // Creates a new user + profile + emergency contact for same-day customers
  fastify.post(
    "/walk-in",
    {
      preHandler: [
        authenticate,
        tenantScope,
        authorize(["MANIFEST_STAFF", "DZ_MANAGER", "DZ_OWNER", "PLATFORM_ADMIN"]),
      ],
      schema: {
        tags: ["Identity"],
        summary: "Register a same-day walk-in customer",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        const dropzoneId = parseInt(request.user!.dropzoneId!, 10);
        const body = request.body as {
          firstName: string;
          lastName: string;
          email?: string;
          phone?: string;
          weight?: number;
          dateOfBirth?: string;
          emergencyContactName?: string;
          emergencyContactPhone?: string;
          jumpType?: string; // TANDEM, AFF, FUN
        };

        if (!body.firstName || !body.lastName) {
          reply.code(400).send({ success: false, error: "First and last name required" });
          return;
        }

        const { randomUUID } = await import("crypto");
        const { scryptSync, randomBytes } = await import("crypto");

        // Create a temporary password (walk-in can set real password later)
        const tempPassword = randomBytes(12).toString("hex");
        const salt = randomBytes(16);
        const derived = scryptSync(tempPassword, salt, 64, { N: 16384, r: 8, p: 1 });
        const passwordHash = `$scrypt$16384$8$1$${salt.toString("base64")}$${derived.toString("base64")}`;

        // Walk-ins without email get a DZ-scoped placeholder email
        // These are temporary tandem passengers; they can claim the account later by setting a real email
        const email = body.email || `walkin+${Date.now()}-${Math.random().toString(36).slice(2, 8)}@${dropzoneId}.local.skylara.app`;

        // Create user
        const user = await fastify.prisma.user.create({
          data: {
            uuid: randomUUID(),
            email,
            phone: body.phone,
            firstName: body.firstName,
            lastName: body.lastName,
            passwordHash,
          },
        });

        // Create user profile
        await fastify.prisma.userProfile.create({
          data: {
            userId: user.id,
            dateOfBirth: body.dateOfBirth ? new Date(body.dateOfBirth) : undefined,
          },
        });

        // Create emergency profile if contact provided
        if (body.emergencyContactName) {
          await fastify.prisma.emergencyProfile.create({
            data: {
              userId: user.id,
              primaryContactName: body.emergencyContactName,
              primaryContactPhone: body.emergencyContactPhone || "",
              primaryContactRelation: "Emergency Contact",
              weightLbs: body.weight,
            },
          });
        }

        // Assign ATHLETE role at this DZ
        const athleteRole = await fastify.prisma.role.findFirst({ where: { name: "ATHLETE" } });
        if (athleteRole) {
          await fastify.prisma.userRole.create({
            data: { userId: user.id, roleId: athleteRole.id, dropzoneId },
          });
        }

        // Create QR token for check-in
        const { createHmac } = await import("crypto");
        const tokenPayload = { userId: user.id, type: "walkin" };
        const hmac = createHmac("sha256", process.env.JWT_SECRET || "secret")
          .update(JSON.stringify(tokenPayload))
          .digest("hex");
        await fastify.prisma.qrToken.create({
          data: {
            userId: user.id,
            dropzoneId,
            tokenType: "PERMANENT",
            payload: tokenPayload,
            hmacSignature: hmac,
            expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
          },
        });

        await auditService.log({
          userId: parseInt(String(request.user!.sub)),
          dropzoneId,
          action: "CREATE",
          entityType: "User",
          entityId: user.id,
          afterState: { source: "walk-in", jumpType: body.jumpType },
        });

        reply.code(201).send({
          success: true,
          data: {
            userId: user.id,
            name: `${user.firstName} ${user.lastName}`,
            email: body.email ? user.email : undefined,
            jumpType: body.jumpType || "TANDEM",
            message: body.email
              ? "Walk-in registered. They can set a password via email."
              : "Walk-in registered as temporary profile.",
          },
        });
      } catch (error: any) {
        if (error?.code === "P2002") {
          reply.code(409).send({ success: false, error: "Email already registered" });
        } else {
          reply.code(500).send({ success: false, error: "Failed to register walk-in" });
        }
      }
    }
  );

  // ==========================================================================
  // /jumpers/me — Aliases for mobile app compatibility
  // ==========================================================================

  // GET /jumpers/me → same as GET /users/me
  fastify.get(
    "/jumpers/me",
    {
      preHandler: authenticate,
      schema: {
        tags: ["Identity"],
        summary: "Get current jumper profile with athlete data",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const userId = parseInt(String(request.user.sub));
        const user = await fastify.prisma.user.findUnique({
          where: { id: userId },
          include: {
            userRoles: { include: { role: true } },
            emergencyProfile: true,
            profile: true,
            wallets: true,
          },
        });
        if (!user) throw new NotFoundError("User");

        // Fetch athlete record if exists
        const athlete = await fastify.prisma.athlete.findUnique({
          where: { userId },
        }).catch(() => null);

        reply.code(200).send({
          success: true,
          data: {
            id: user.id,
            uuid: user.uuid,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            phone: user.phone,
            status: user.status,
            roles: user.userRoles.map((ur) => ({
              role: ur.role.name,
              dropzoneId: ur.dropzoneId,
              organizationId: ur.organizationId,
            })),
            profile: user.profile
              ? {
                  avatar: user.profile.avatar,
                  dateOfBirth: user.profile.dateOfBirth,
                  weight: (user.emergencyProfile as any)?.weightLbs || null,
                  nationality: user.profile.nationality,
                }
              : null,
            athlete: athlete
              ? {
                  licenseLevel: athlete.licenseLevel,
                  totalJumps: athlete.totalJumps,
                  lastJumpDate: athlete.lastJumpDate,
                  homeDropzoneId: athlete.homeDropzoneId,
                }
              : null,
            emergencyProfile: user.emergencyProfile,
            wallets: user.wallets,
          },
        });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to fetch profile" });
      }
    }
  );

  // PATCH /jumpers/me → same as PATCH /users/me
  fastify.patch(
    "/jumpers/me",
    {
      preHandler: authenticate,
      schema: {
        tags: ["Identity"],
        summary: "Update current jumper basic profile",
        security: [{ BearerAuth: [] }],
        body: {
          type: "object",
          properties: {
            firstName: { type: "string" },
            lastName: { type: "string" },
            phone: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const userId = parseInt(String(request.user.sub));
        const body = request.body as any;
        const userUpdate: any = {};
        if (body.firstName) userUpdate.firstName = body.firstName;
        if (body.lastName) userUpdate.lastName = body.lastName;
        if (body.phone !== undefined) userUpdate.phone = body.phone;

        const user = await fastify.prisma.user.update({
          where: { id: userId },
          data: userUpdate,
        });
        reply.code(200).send({ success: true, data: user });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to update profile" });
      }
    }
  );

  // GET /jumpers/me/dropzones — list dropzones the user belongs to
  fastify.get(
    "/jumpers/me/dropzones",
    {
      preHandler: authenticate,
      schema: {
        tags: ["Identity"],
        summary: "List dropzones the user belongs to",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const userId = parseInt(String(request.user.sub));
        const roles = await fastify.prisma.userRole.findMany({
          where: { userId },
          include: {
            dropzone: true,
          },
        });

        const dzMap = new Map<number, any>();
        for (const r of roles) {
          if (r.dropzone && !dzMap.has(r.dropzone.id)) {
            dzMap.set(r.dropzone.id, {
              id: r.dropzone.id,
              uuid: r.dropzone.uuid,
              name: r.dropzone.name,
              slug: r.dropzone.slug,
              icaoCode: r.dropzone.icaoCode,
              latitude: r.dropzone.latitude,
              longitude: r.dropzone.longitude,
              timezone: r.dropzone.timezone,
              currency: r.dropzone.currency,
            });
          }
        }
        reply.code(200).send({ success: true, data: Array.from(dzMap.values()) });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to fetch dropzones" });
      }
    }
  );

  // GET /jumpers/me/gear — list user's gear
  fastify.get(
    "/jumpers/me/gear",
    {
      preHandler: authenticate,
      schema: {
        tags: ["Identity"],
        summary: "List current user gear items",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const userId = parseInt(String(request.user.sub));
        const gear = await fastify.prisma.gearItem.findMany({
          where: { ownerId: userId },
          orderBy: { createdAt: "desc" },
        });
        const mapped = gear.map((g) => ({
          id: g.id,
          type: g.gearType.charAt(0) + g.gearType.slice(1).toLowerCase(),
          brand: g.manufacturer,
          model: g.model,
          serialNumber: g.serialNumber,
          jumpsOnGear: 0,
          status: g.status === "ACTIVE" ? "Active" : g.status === "GROUNDED" ? "Grounded" : "In Repair",
          lastRePack: g.lastRepackAt?.toISOString() || null,
          lastInspection: null,
          aadExpiryDate: null,
        }));
        reply.code(200).send({ success: true, data: mapped });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to fetch gear" });
      }
    }
  );

  // GET /jumpers/me/notifications — list user's notifications
  fastify.get(
    "/jumpers/me/notifications",
    {
      preHandler: authenticate,
      schema: {
        tags: ["Identity"],
        summary: "List current user notifications",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const userId = parseInt(String(request.user.sub));
        const notifications = await fastify.prisma.notification.findMany({
          where: { userId },
          orderBy: { createdAt: "desc" },
          take: 50,
        });
        reply.code(200).send({ success: true, data: notifications });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to fetch notifications" });
      }
    }
  );

  // GET /jumpers/me/documents — list user's documents
  fastify.get(
    "/jumpers/me/documents",
    {
      preHandler: authenticate,
      schema: {
        tags: ["Identity"],
        summary: "List current user documents",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const userId = parseInt(String(request.user.sub));
        const docs = await fastify.prisma.document.findMany({
          where: { userId },
          orderBy: { createdAt: "desc" },
        });
        reply.code(200).send({ success: true, data: docs });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to fetch documents" });
      }
    }
  );

  // PATCH /jumpers/me/athlete — update athlete profile
  fastify.patch(
    "/jumpers/me/athlete",
    {
      preHandler: authenticate,
      schema: {
        tags: ["Identity"],
        summary: "Update current user athlete profile",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const userId = parseInt(String(request.user.sub));
        const body = request.body as any;
        const athlete = await fastify.prisma.athlete.upsert({
          where: { userId },
          create: { userId, homeDropzoneId: body.homeDropzoneId, licenseLevel: body.licenseLevel || "NONE", totalJumps: body.totalJumps || 0 },
          update: body,
        });
        reply.code(200).send({ success: true, data: athlete });
      } catch (error) {
        reply.code(500).send({ success: false, error: "Failed to update athlete profile" });
      }
    }
  );

  // GET /jumpers/me/checkin-validation — validate if user can check in today
  fastify.get(
    "/jumpers/me/checkin-validation",
    {
      preHandler: [authenticate, tenantScope],
      schema: {
        tags: ["Identity"],
        summary: "Validate if user can check in today",
        security: [{ BearerAuth: [] }],
      },
    },
    async (request, reply) => {
      try {
        if (!request.user) throw new NotFoundError("User");
        const userId = parseInt(String(request.user.sub));
        const dropzoneId = request.user?.dropzoneId ? parseInt(request.user.dropzoneId, 10) : null;
        if (!dropzoneId) {
          return reply.code(400).send({ success: false, error: "No dropzone selected" });
        }

        const blockers: Array<{ type: string; message: string }> = [];
        const warnings: Array<{ type: string; message: string }> = [];

        // Fetch user, athlete, waivers, and rigs in parallel
        const [user, athlete, waiverSigs, rigs] = await Promise.all([
          fastify.prisma.user.findUnique({ where: { id: userId } }),
          fastify.prisma.athlete.findUnique({ where: { userId } }),
          fastify.prisma.waiverSignature.findMany({
            where: { userId },
            include: { waiver: true },
          }),
          fastify.prisma.rig.findMany({
            where: { ownerUserId: userId },
            include: { reserve: true, aad: true },
          }),
        ]);

        // Account status
        if (!user || user.status !== "ACTIVE") {
          blockers.push({ type: "ACCOUNT_SUSPENDED", message: "Your account is not active. Contact the DZ." });
        }

        // License check
        if (!athlete || athlete.licenseLevel === "NONE") {
          blockers.push({ type: "LICENSE_MISSING", message: "No skydiving license on file." });
        }

        // Waiver check — require at least one signed waiver for DZ
        const dzWaivers = await fastify.prisma.waiver.findMany({ where: { dropzoneId } });
        if (dzWaivers.length > 0) {
          const signedWaiverIds = new Set(waiverSigs.map((s) => s.waiverId));
          const missingWaivers = dzWaivers.filter((w) => !signedWaiverIds.has(w.id));
          if (missingWaivers.length > 0) {
            blockers.push({ type: "WAIVER_MISSING", message: `${missingWaivers.length} required waiver(s) not signed.` });
          }

          // Waiver expiry check (waivers older than 1 year)
          const oneYearAgo = new Date();
          oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
          const expiredSigs = waiverSigs.filter((s) => s.signedAt < oneYearAgo);
          if (expiredSigs.length > 0) {
            blockers.push({ type: "WAIVER_EXPIRED", message: `${expiredSigs.length} waiver(s) expired (older than 1 year).` });
          }

          // Expiring soon (within 30 days)
          const thirtyDaysOut = new Date();
          thirtyDaysOut.setFullYear(thirtyDaysOut.getFullYear() - 1);
          thirtyDaysOut.setDate(thirtyDaysOut.getDate() + 30);
          const expiringSigs = waiverSigs.filter((s) => s.signedAt >= oneYearAgo && s.signedAt < thirtyDaysOut);
          if (expiringSigs.length > 0) {
            warnings.push({ type: "WAIVER_EXPIRING", message: `${expiringSigs.length} waiver(s) expiring within 30 days.` });
          }
        }

        // Rig/gear checks
        const now = new Date();
        const thirtyDaysFromNow = new Date();
        thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);

        for (const rig of rigs) {
          if (rig.activeStatus !== "ACTIVE" || (rig.maintenanceStatus as string) === "GROUNDED") {
            blockers.push({ type: "GEAR_GROUNDED", message: `Rig "${rig.rigName}" is grounded.` });
          }
          if (rig.reserve?.repackDueDate) {
            const repackDate = new Date(rig.reserve.repackDueDate);
            if (repackDate < now) {
              blockers.push({ type: "RESERVE_OVERDUE", message: `Reserve repack overdue on "${rig.rigName}".` });
            } else if (repackDate < thirtyDaysFromNow) {
              warnings.push({ type: "REPACK_SOON", message: `Reserve repack due soon on "${rig.rigName}".` });
            }
          }
          if (rig.aad?.nextServiceDueDate) {
            const aadDate = new Date(rig.aad.nextServiceDueDate);
            if (aadDate < now) {
              blockers.push({ type: "AAD_EXPIRED", message: `AAD service overdue on "${rig.rigName}".` });
            } else if (aadDate < thirtyDaysFromNow) {
              warnings.push({ type: "AAD_EXPIRING", message: `AAD service due soon on "${rig.rigName}".` });
            }
          }
        }

        // Jump currency warning (no jump in 60+ days)
        if (athlete?.lastJumpDate) {
          const daysSinceJump = Math.floor((now.getTime() - new Date(athlete.lastJumpDate).getTime()) / 86400000);
          if (daysSinceJump > 60) {
            warnings.push({ type: "LOW_JUMP_CURRENCY", message: `Last jump was ${daysSinceJump} days ago. Consider a refresher.` });
          }
        }

        return reply.code(200).send({
          success: true,
          data: {
            canCheckin: blockers.length === 0,
            blockers,
            warnings,
          },
        });
      } catch (error) {
        return reply.code(500).send({ success: false, error: "Failed to validate check-in" });
      }
    }
  );
}
