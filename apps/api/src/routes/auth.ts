import { FastifyInstance } from "fastify";
import { z } from "zod";
import { randomUUID } from "crypto";
import crypto from "crypto";
import { generateTokenPair } from "../utils/jwt";
import { hashPassword, comparePassword } from "../utils/password";
import { validatePasswordStrength } from "../utils/passwordValidation";
import { ValidationError, UnauthorizedError, ConflictError } from "../utils/errors";
import { authenticate } from "../middleware/authenticate";
import {
  sendWelcomeEmail,
  sendLoginAlertEmail,
  sendPasswordResetEmail,
  sendPasswordChangedEmail,
  sendContactVerificationCodeEmail,
} from "../services/emailService";
import { AuditService } from "../services/auditService";
import { validateE164 } from "../utils/notificationProviderConfig";
import { EVENTS } from "../services/notificationService";

/**
 * Enqueue or send email — uses BullMQ if available, falls back to direct call.
 */
async function enqueueOrSendEmail(
  fastify: FastifyInstance,
  emailFn: () => Promise<void>,
  queueData?: { to: string; subject: string; html: string; type?: string; metadata?: Record<string, any> }
): Promise<void> {
  const jobQueue = (fastify as any).jobQueue;
  if (jobQueue && queueData) {
    const jobId = await jobQueue.enqueueEmail(queueData);
    if (jobId) return; // Successfully enqueued
  }
  // Fallback: direct send
  await emailFn();
}

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
  phone: z.string().trim().min(1).max(30),
  password: z.string().min(8),
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  licenseeNumber: z.string().optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});

const refreshSchema = z.object({
  refreshToken: z.string(),
});

const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

const resetPasswordSchema = z.object({
  token: z.string(),
  password: z.string().min(8),
});

export async function authRoutes(fastify: FastifyInstance) {
  const auditService = new AuditService(fastify.prisma);

  function hashOtp(code: string, userId: number, channel: "EMAIL" | "SMS"): string {
    const secret = process.env.OTP_SECRET || "dev_otp_secret_change_me";
    const material = `${secret}:${userId}:${channel}:${code}`;
    return crypto.createHash("sha256").update(material).digest("hex");
  }

  function generateOtp(): string {
    return String(Math.floor(100000 + Math.random() * 900000));
  }

  fastify.post<{ Body: z.infer<typeof registerSchema> }>(
    "/auth/register",
    {
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
      schema: {
        tags: ["Auth"],
        summary: "Register a new user account",
        description: "Creates a new user with JUMPER role. Requires OTP verification for email + phone before issuing tokens.",
        body: {
          type: "object",
          required: ["email", "phone", "password", "firstName", "lastName"],
          properties: {
            email: { type: "string", format: "email" },
            phone: { type: "string" },
            password: { type: "string" },
            firstName: { type: "string" },
            lastName: { type: "string" },
            licenseeNumber: { type: "string" },
          },
        },
        response: {
          201: {
            type: "object",
            properties: {
              success: { type: "boolean" },
              data: {
                type: "object",
                properties: {
                  userId: { type: "number" },
                  email: { type: "string" },
                  phone: { type: "string" },
                  verificationRequired: { type: "boolean" },
                },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        const body = registerSchema.parse(request.body);
        const phoneE164 = validateE164(body.phone);
        if (!phoneE164) {
          reply.code(400).send({ success: false, error: "Phone must be a valid E.164 number (e.g. +971501234567)" });
          return;
        }

        // Advanced password validation
        const pwResult = validatePasswordStrength(body.password, body.email);
        if (!pwResult.valid) {
          reply.code(400).send({
            success: false,
            error: pwResult.message,
            passwordValidation: pwResult,
          });
          return;
        }

        // Check if user exists
        const existing = await fastify.prisma.user.findUnique({
          where: { email: body.email },
        });

        if (existing) {
          throw new ConflictError("Email already registered");
        }

        // Hash password
        const hashedPassword = await hashPassword(body.password);

        // Create user
        const user = await fastify.prisma.user.create({
          data: {
            uuid: randomUUID(),
            email: body.email,
            phone: phoneE164,
            passwordHash: hashedPassword,
            firstName: body.firstName,
            lastName: body.lastName,
          },
        });

        // Assign default JUMPER role
        const jumperRole = await fastify.prisma.role.findFirst({
          where: { name: "JUMPER" },
        });
        if (jumperRole) {
          await fastify.prisma.userRole.create({
            data: {
              userId: user.id,
              roleId: jumperRole.id,
            },
          });
        }

        const userRoles = jumperRole ? ["JUMPER"] : [];

        // Create initial OTPs (email + sms). Tokens are issued only after verification.
        const emailCode = generateOtp();
        const smsCode = generateOtp();
        const ttlMs = 10 * 60 * 1000;
        await fastify.prisma.authOtp.createMany({
          data: [
            {
              userId: user.id,
              channel: "EMAIL",
              destination: user.email,
              codeHash: hashOtp(emailCode, user.id, "EMAIL"),
              expiresAt: new Date(Date.now() + ttlMs),
            },
            {
              userId: user.id,
              channel: "SMS",
              destination: phoneE164,
              codeHash: hashOtp(smsCode, user.id, "SMS"),
              expiresAt: new Date(Date.now() + ttlMs),
            },
          ],
        });

        const regIp = request.ip || "unknown";
        const regUa = request.headers["user-agent"] || "unknown";
        await auditService.log({
          userId: user.id,
          dropzoneId: 0,
          action: "CREATE",
          entityType: "User",
          entityId: user.id,
          afterState: { email: user.email, source: "auth_register" },
          ipAddress: regIp,
          userAgent: regUa,
        });

        // Send OTPs (via queue if available)
        enqueueOrSendEmail(
          fastify,
          () => sendContactVerificationCodeEmail(user.email, emailCode),
        ).catch((err) => fastify.log.error(`Failed to send email OTP: ${err}`));

        fastify.twilioService
          .sendSMS(phoneE164, `SkyLara verification code: ${smsCode}`)
          .catch((err) => fastify.log.error(`Failed to send SMS OTP: ${err}`));

        return reply.code(201).send({
          success: true,
          data: {
            userId: user.id,
            email: user.email,
            phone: phoneE164,
            verificationRequired: true,
          },
        });
      } catch (error) {
        if (error instanceof ValidationError || error instanceof ConflictError) {
          return reply.code(error.statusCode).send({
            success: false,
            error: error.message,
          });
        } else {
          fastify.log.error(error);
          return reply.code(500).send({
            success: false,
            error: "Registration failed",
          });
        }
      }
    }
  );

  const verifySendSchema = z.object({
    userId: z.number().int().positive(),
    channel: z.enum(["EMAIL", "SMS"]),
  });

  fastify.post<{ Body: z.infer<typeof verifySendSchema> }>(
    "/auth/verify/send",
    { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } },
    async (request, reply) => {
      try {
        const body = verifySendSchema.parse(request.body);
        const user = await fastify.prisma.user.findUnique({ where: { id: body.userId } });
        if (!user) {
          reply.code(404).send({ success: false, error: "User not found" });
          return;
        }

        const destination = body.channel === "EMAIL" ? user.email : user.phone;
        if (!destination) {
          reply.code(400).send({ success: false, error: "Destination not available" });
          return;
        }

        const code = generateOtp();
        const ttlMs = 10 * 60 * 1000;
        await fastify.prisma.authOtp.create({
          data: {
            userId: user.id,
            channel: body.channel,
            destination,
            codeHash: hashOtp(code, user.id, body.channel),
            expiresAt: new Date(Date.now() + ttlMs),
          },
        });

        if (body.channel === "EMAIL") {
          enqueueOrSendEmail(fastify, () => sendContactVerificationCodeEmail(user.email, code)).catch((err) =>
            fastify.log.error(`Failed to send email OTP: ${err}`)
          );
        } else {
          fastify.twilioService
            .sendSMS(destination, `SkyLara verification code: ${code}`)
            .catch((err) => fastify.log.error(`Failed to send SMS OTP: ${err}`));
        }

        return reply.send({ success: true });
      } catch (error) {
        return reply.code(500).send({ success: false, error: "Failed to send verification code" });
      }
    }
  );

  const verifyConfirmSchema = z.object({
    userId: z.number().int().positive(),
    channel: z.enum(["EMAIL", "SMS"]),
    code: z.string().trim().min(4).max(12),
  });

  const setPhoneSchema = z.object({
    userId: z.number().int().positive(),
    phone: z.string().trim().min(1).max(30),
  });

  fastify.post<{ Body: z.infer<typeof verifyConfirmSchema> }>(
    "/auth/verify/confirm",
    { config: { rateLimit: { max: 10, timeWindow: "5 minutes" } } },
    async (request, reply) => {
      try {
        const body = verifyConfirmSchema.parse(request.body);
        const user = await fastify.prisma.user.findUnique({
          where: { id: body.userId },
          include: { userRoles: { include: { role: true } } },
        });
        if (!user) {
          reply.code(404).send({ success: false, error: "User not found" });
          return;
        }

        const now = new Date();
        const otp = await fastify.prisma.authOtp.findFirst({
          where: {
            userId: user.id,
            channel: body.channel,
            consumedAt: null,
            expiresAt: { gt: now },
          },
          orderBy: { createdAt: "desc" },
        });
        if (!otp) {
          reply.code(400).send({ success: false, error: "No active verification code. Request a new code." });
          return;
        }
        if (otp.attempts >= otp.maxAttempts) {
          reply.code(429).send({ success: false, error: "Too many attempts. Request a new code." });
          return;
        }

        const cleaned = String(body.code).replace(/[^\d]/g, "").slice(0, 6);
        const expected = hashOtp(cleaned, user.id, body.channel);
        const ok = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(otp.codeHash));

        await fastify.prisma.authOtp.update({
          where: { id: otp.id },
          data: ok ? { consumedAt: now } : { attempts: { increment: 1 } },
        });

        if (!ok) {
          reply.code(400).send({ success: false, error: "Invalid code" });
          return;
        }

        if (body.channel === "EMAIL") {
          await fastify.prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: now } });
        } else {
          await fastify.prisma.user.update({ where: { id: user.id }, data: { phoneVerifiedAt: now } });
        }

        const refreshed = await fastify.prisma.user.findUnique({
          where: { id: user.id },
          include: { userRoles: { include: { role: true } } },
        });
        const roles = (refreshed?.userRoles ?? []).map((ur) => ur.role.name);
        const fullyVerified = !!refreshed?.emailVerifiedAt && !!refreshed?.phoneVerifiedAt;

        if (!fullyVerified) {
          return reply.send({ success: true, data: { verified: true, fullyVerified: false } });
        }

        const { accessToken, refreshToken } = generateTokenPair({
          sub: String(user.id),
          email: user.email,
          dropzoneId: "",
          roles,
        });
        await fastify.prisma.refreshToken.create({
          data: {
            token: refreshToken,
            userId: user.id,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        });

        // Notify the user (welcome) + staff (new verified signup)
        try {
          const notificationService = (fastify as any).notificationService;
          if (notificationService) {
            await notificationService.notify(user.id, EVENTS.USER_REGISTERED, {
              timestamp: Date.now(),
              userId: user.id,
              dropzoneId: 0,
              email: user.email,
              firstName: user.firstName,
            });

            const staffUserIds: number[] = (
              await fastify.prisma.userRole.findMany({
                where: { role: { name: { in: ["PLATFORM_ADMIN", "SUPER_OWNER"] } } },
                select: { userId: true },
              })
            ).map((r) => r.userId);

            await Promise.all(
              Array.from(new Set(staffUserIds))
                .filter((id) => id !== user.id)
                .map((staffId) =>
                  notificationService.notify(staffId, EVENTS.NEW_USER_REGISTERED, {
                    timestamp: Date.now(),
                    userId: user.id,
                    dropzoneId: 0,
                    newUserId: user.id,
                    email: user.email,
                    firstName: user.firstName,
                    lastName: user.lastName,
                  })
                )
            );
          }
        } catch {
          // Non-blocking
        }

        return reply.send({
          success: true,
          data: {
            verified: true,
            fullyVerified: true,
            accessToken,
            refreshToken,
          },
        });
      } catch (error) {
        return reply.code(500).send({ success: false, error: "Failed to confirm verification code" });
      }
    }
  );

  // POST /auth/phone/set — set phone (E.164) and send SMS OTP (used for OAuth signups)
  fastify.post<{ Body: z.infer<typeof setPhoneSchema> }>(
    "/auth/phone/set",
    { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } },
    async (request, reply) => {
      try {
        const body = setPhoneSchema.parse(request.body);
        const phoneE164 = validateE164(body.phone);
        if (!phoneE164) {
          reply.code(400).send({ success: false, error: "Phone must be a valid E.164 number (e.g. +971501234567)" });
          return;
        }

        const user = await fastify.prisma.user.findUnique({ where: { id: body.userId } });
        if (!user) {
          reply.code(404).send({ success: false, error: "User not found" });
          return;
        }

        await fastify.prisma.user.update({ where: { id: user.id }, data: { phone: phoneE164 } });

        const code = generateOtp();
        const ttlMs = 10 * 60 * 1000;
        await fastify.prisma.authOtp.create({
          data: {
            userId: user.id,
            channel: "SMS",
            destination: phoneE164,
            codeHash: hashOtp(code, user.id, "SMS"),
            expiresAt: new Date(Date.now() + ttlMs),
          },
        });

        fastify.twilioService
          .sendSMS(phoneE164, `SkyLara verification code: ${code}`)
          .catch((err) => fastify.log.error(`Failed to send SMS OTP: ${err}`));

        return reply.send({ success: true, data: { phone: phoneE164 } });
      } catch {
        return reply.code(500).send({ success: false, error: "Failed to set phone" });
      }
    }
  );

  fastify.post<{ Body: z.infer<typeof loginSchema> }>(
    "/auth/login",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: {
        tags: ["Auth"],
        summary: "Log in with email and password",
        description: "Authenticates user credentials, returns JWT access and refresh tokens with user profile.",
        body: {
          type: "object",
          required: ["email", "password"],
          properties: {
            email: { type: "string", format: "email" },
            password: { type: "string" },
          },
        },
        response: {
          200: {
            type: "object",
            properties: {
              success: { type: "boolean" },
              data: {
                type: "object",
                properties: {
                  user: {
                    type: "object",
                    properties: {
                      id: { type: "number" },
                      email: { type: "string" },
                      firstName: { type: "string" },
                      lastName: { type: "string" },
                      roles: { type: "array", items: { type: "string" } },
                    },
                  },
                  accessToken: { type: "string" },
                  refreshToken: { type: "string" },
                },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        const body = loginSchema.parse(request.body);

        const user = await fastify.prisma.user.findUnique({
          where: { email: body.email },
          include: {
            userRoles: {
              include: { role: true },
            },
            wallets: true,
            emergencyProfile: true,
          },
        });

        if (!user) {
          throw new UnauthorizedError("Invalid email or password");
        }

        // Reject non-active accounts BEFORE password check so an attacker
        // can't learn whether a password is valid for a suspended/deleted user.
        // Ordering: status check → verification check → password check.
        if (user.status !== "ACTIVE") {
          const message =
            user.status === "SUSPENDED"
              ? "Account is suspended. Contact your dropzone manager."
              : user.status === "DELETED"
              ? "Account has been deleted."
              : "Account is not active.";
          reply.code(403).send({ success: false, error: message });
          return;
        }

        if (!user.emailVerifiedAt || !user.phoneVerifiedAt) {
          reply.code(403).send({
            success: false,
            error: "Account not verified. Please verify your email and phone number.",
          });
          return;
        }

        const passwordValid = await comparePassword(
          body.password,
          user.passwordHash
        );

        if (!passwordValid) {
          throw new UnauthorizedError("Invalid email or password");
        }

        const roleNames = user.userRoles.map((ur) => ur.role.name);
        const primaryDropzoneId = user.userRoles.find((ur) => ur.dropzoneId)?.dropzoneId;

        const { accessToken, refreshToken } = generateTokenPair({
          sub: String(user.id),
          email: user.email,
          dropzoneId: primaryDropzoneId ? String(primaryDropzoneId) : "",
          roles: roleNames,
        });

        // Store refresh token
        await fastify.prisma.refreshToken.create({
          data: {
            token: refreshToken,
            userId: user.id,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        });

        // Update lastLoginAt
        await fastify.prisma.user.update({
          where: { id: user.id },
          data: { lastLoginAt: new Date() },
        });

        const clientIp = request.ip || "unknown";
        const userAgent = request.headers["user-agent"] || "unknown";
        await auditService.log({
          userId: user.id,
          dropzoneId: primaryDropzoneId ?? 0,
          action: "LOGIN",
          entityType: "User",
          entityId: user.id,
          afterState: { email: user.email, method: "password" },
          ipAddress: clientIp,
          userAgent: userAgent,
        });

        // Send login alert email (non-blocking, via queue if available)
        enqueueOrSendEmail(
          fastify,
          () => sendLoginAlertEmail(user.email, user.firstName, clientIp, userAgent),
        ).catch((err) => fastify.log.error(`Failed to send login alert: ${err}`));

        return reply.code(200).send({
          success: true,
          data: {
            user: {
              id: user.id,
              email: user.email,
              firstName: user.firstName,
              lastName: user.lastName,
              roles: roleNames,
              wallet: user.wallets?.[0] || null,
              emergencyProfile: user.emergencyProfile,
            },
            accessToken,
            refreshToken,
          },
        });
      } catch (error) {
        if (error instanceof UnauthorizedError) {
          return reply.code(401).send({
            success: false,
            error: error.message,
          });
        } else {
          return reply.code(500).send({
            success: false,
            error: "Login failed",
          });
        }
      }
    }
  );

  fastify.post<{ Body: z.infer<typeof refreshSchema> }>(
    "/auth/refresh",
    {
      schema: {
        tags: ["Auth"],
        summary: "Refresh JWT tokens",
        description: "Exchanges a valid refresh token for a new access/refresh token pair. Old refresh token is invalidated.",
        body: {
          type: "object",
          required: ["refreshToken"],
          properties: {
            refreshToken: { type: "string" },
          },
        },
        response: {
          200: {
            type: "object",
            properties: {
              success: { type: "boolean" },
              data: {
                type: "object",
                properties: {
                  accessToken: { type: "string" },
                  refreshToken: { type: "string" },
                },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        const body = refreshSchema.parse(request.body);

        const storedToken = await fastify.prisma.refreshToken.findUnique({
          where: { token: body.refreshToken },
          include: {
            user: {
              include: { userRoles: { include: { role: true } } },
            },
          },
        });

        if (!storedToken || storedToken.expiresAt < new Date()) {
          throw new UnauthorizedError("Invalid or expired refresh token");
        }

        const user = storedToken.user;
        const roleNames = user.userRoles.map((ur) => ur.role.name);
        const primaryDropzoneId = user.userRoles.find((ur) => ur.dropzoneId)?.dropzoneId;

        const { accessToken, refreshToken } = generateTokenPair({
          sub: String(user.id),
          email: user.email,
          dropzoneId: primaryDropzoneId ? String(primaryDropzoneId) : "",
          roles: roleNames,
        });

        // Invalidate old token and store new
        await fastify.prisma.refreshToken.delete({
          where: { token: body.refreshToken },
        });

        await fastify.prisma.refreshToken.create({
          data: {
            token: refreshToken,
            userId: user.id,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        });

        reply.code(200).send({
          success: true,
          data: {
            accessToken,
            refreshToken,
          },
        });
      } catch (error) {
        if (error instanceof UnauthorizedError) {
          reply.code(401).send({
            success: false,
            error: error.message,
          });
        } else {
          reply.code(500).send({
            success: false,
            error: "Token refresh failed",
          });
        }
      }
    }
  );

  fastify.post(
    "/auth/logout",
    {
      schema: {
        tags: ["Auth"],
        summary: "Log out and invalidate tokens",
        description: "Invalidates all refresh tokens for the authenticated user.",
        security: [{ BearerAuth: [] }],
      },
      preHandler: authenticate,
    },
    async (request, reply) => {
      try {
        if (!request.user) {
          throw new UnauthorizedError();
        }

        const uid = parseInt(String(request.user.sub), 10);
        const clientIp = request.ip || "unknown";
        const userAgent = request.headers["user-agent"] || "unknown";
        await auditService.log({
          userId: uid,
          dropzoneId: 0,
          action: "LOGOUT",
          entityType: "User",
          entityId: uid,
          afterState: { source: "auth_logout" },
          ipAddress: clientIp,
          userAgent: userAgent,
        });

        // Invalidate all refresh tokens for user
        await fastify.prisma.refreshToken.deleteMany({
          where: { userId: uid },
        });

        reply.code(200).send({
          success: true,
          data: { message: "Logged out" },
        });
      } catch (error) {
        reply.code(500).send({
          success: false,
          error: "Logout failed",
        });
      }
    }
  );

  fastify.get(
    "/auth/me",
    {
      schema: {
        tags: ["Auth"],
        summary: "Get current authenticated user",
        description: "Returns profile, roles, wallet, and emergency profile for the JWT bearer.",
        security: [{ BearerAuth: [] }],
      },
      preHandler: authenticate,
    },
    async (request, reply) => {
      try {
        if (!request.user) {
          throw new UnauthorizedError();
        }

        const userId = parseInt(request.user.sub, 10);
        const user = await fastify.prisma.user.findUnique({
          where: { id: userId },
          include: {
            userRoles: { include: { role: true } },
            wallets: true,
            emergencyProfile: true,
          },
        });

        if (!user) {
          throw new UnauthorizedError();
        }

        // Resolve primary dropzone from user roles
        const primaryRole = user.userRoles.find((ur) => ur.dropzoneId);
        const dropzoneId = primaryRole?.dropzoneId || null;
        const organizationId = primaryRole?.organizationId || null;

        reply.code(200).send({
          success: true,
          data: {
            id: user.id,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            roles: user.userRoles.map((ur) => ur.role.name),
            dropzoneId,
            organizationId,
            wallet: user.wallets?.[0] || null,
            emergencyProfile: user.emergencyProfile,
          },
        });
      } catch (error) {
        reply.code(500).send({
          success: false,
          error: "Failed to fetch user",
        });
      }
    }
  );

  // ============================================================================
  // FORGOT PASSWORD — generates a reset token
  // ============================================================================
  fastify.post<{ Body: z.infer<typeof forgotPasswordSchema> }>(
    "/auth/forgot-password",
    {
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
      schema: {
        tags: ["Auth"],
        summary: "Request password reset email",
        description: "Generates a password reset token and sends email. Always returns success to prevent email enumeration.",
        body: {
          type: "object",
          required: ["email"],
          properties: {
            email: { type: "string", format: "email" },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        const { email } = forgotPasswordSchema.parse(request.body);

        const user = await fastify.prisma.user.findUnique({
          where: { email },
        });

        // Always return success to prevent email enumeration
        if (!user) {
          reply.code(200).send({
            success: true,
            message: "If that email is registered, a reset link has been generated.",
          });
          return;
        }

        // Invalidate any existing tokens
        await fastify.prisma.passwordResetToken.updateMany({
          where: { userId: user.id, usedAt: null },
          data: { usedAt: new Date() },
        });

        // Generate reset token (valid 1 hour)
        const token = randomUUID();
        await fastify.prisma.passwordResetToken.create({
          data: {
            token,
            userId: user.id,
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
          },
        });

        // Send password reset email (via queue if available)
        enqueueOrSendEmail(
          fastify,
          () => sendPasswordResetEmail(user.email, user.firstName, token),
        ).catch((err) => fastify.log.error(`Failed to send reset email: ${err}`));
        // Security: never log reset tokens — they grant password change access
        fastify.log.info({ email, event: "password_reset_requested" }, "Password reset token generated");

        reply.code(200).send({
          success: true,
          message: "If that email is registered, a reset link has been generated.",
          // Include token in dev mode so the frontend can use it directly
          ...(process.env.NODE_ENV === "development" && { resetToken: token }),
        });
      } catch (error) {
        fastify.log.error(error);
        reply.code(500).send({
          success: false,
          error: "Failed to process password reset",
        });
      }
    }
  );

  // ============================================================================
  // RESET PASSWORD — consumes a token and sets new password
  // ============================================================================
  fastify.post<{ Body: z.infer<typeof resetPasswordSchema> }>(
    "/auth/reset-password",
    {
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
      schema: {
        tags: ["Auth"],
        summary: "Reset password with token",
        description: "Consumes a password reset token and sets a new password. Invalidates all existing sessions.",
        body: {
          type: "object",
          required: ["token", "password"],
          properties: {
            token: { type: "string" },
            password: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        const { token, password } = resetPasswordSchema.parse(request.body);

        // Validate new password strength
        const pwResult = validatePasswordStrength(password);
        if (!pwResult.valid) {
          reply.code(400).send({
            success: false,
            error: pwResult.message,
            passwordValidation: pwResult,
          });
          return;
        }

        const resetToken = await fastify.prisma.passwordResetToken.findUnique({
          where: { token },
          include: { user: true },
        });

        if (!resetToken || resetToken.usedAt || resetToken.expiresAt < new Date()) {
          reply.code(400).send({
            success: false,
            error: "Invalid or expired reset token",
          });
          return;
        }

        // Hash new password & update
        const hashedPassword = await hashPassword(password);
        await fastify.prisma.user.update({
          where: { id: resetToken.userId },
          data: { passwordHash: hashedPassword },
        });

        // Mark token as used
        await fastify.prisma.passwordResetToken.update({
          where: { id: resetToken.id },
          data: { usedAt: new Date() },
        });

        // Invalidate all refresh tokens (force re-login on all devices)
        await fastify.prisma.refreshToken.deleteMany({
          where: { userId: resetToken.userId },
        });

        // Audit log the password reset with device info
        const userAgent = request.headers['user-agent'] || 'unknown';
        const clientIp = request.ip || 'unknown';
        // Find a dropzone the user belongs to for audit context (or use 0 as system-level)
        const userRole = await fastify.prisma.userRole.findFirst({
          where: { userId: resetToken.userId },
          select: { dropzoneId: true },
        });
        const auditPayload = { event: 'password_reset_completed', device: userAgent, ip: clientIp, allSessionsInvalidated: true };
        const payloadStr = JSON.stringify(auditPayload);
        const { createHash } = await import('crypto');
        const checksum = createHash('sha256').update(payloadStr).digest('hex');
        await fastify.prisma.auditLog.create({
          data: {
            userId: resetToken.userId,
            dropzoneId: userRole?.dropzoneId ?? 0,
            action: 'UPDATE',
            entityType: 'PasswordReset',
            entityId: resetToken.userId,
            afterState: auditPayload,
            checksum,
          },
        }).catch(() => {});

        // Send password changed confirmation email (via queue if available)
        enqueueOrSendEmail(
          fastify,
          () => sendPasswordChangedEmail(resetToken.user.email, resetToken.user.firstName),
        ).catch((err) => fastify.log.error(`Failed to send password changed email: ${err}`));

        reply.code(200).send({
          success: true,
          message: "Password has been reset. Please log in with your new password.",
        });
      } catch (error) {
        fastify.log.error(error);
        reply.code(500).send({
          success: false,
          error: "Failed to reset password",
        });
      }
    }
  );
}
