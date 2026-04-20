import { FastifyInstance } from "fastify";
import fp from "fastify-plugin";
import { NotificationService } from "../services/notificationService";
import { PushService } from "../services/pushService";
import { TwilioService } from "../services/twilioService";
import { EscalationManager } from "../services/escalationManager";
import { registerNotificationProviders } from "../services/notificationProviderRegistry";
import { sendEmailViaProvider } from "../services/emailService";

export default fp(async (fastify: FastifyInstance) => {
  // Initialize provider services
  const pushService = new PushService(fastify);
  const twilioService = new TwilioService(fastify);
  const escalationManager = new EscalationManager(fastify);

  // Decorate fastify so NotificationService and routes can access them
  fastify.decorate("pushService", pushService);
  fastify.decorate("twilioService", twilioService);
  fastify.decorate("escalationManager", escalationManager);

  // Register providers in the module-level registry so pure services
  // (e.g., validationGates → fatigueNotificationService → dispatcher)
  // can reach out to push/sms/email without taking a Fastify dependency.
  registerNotificationProviders({
    pushService: {
      sendPush: (userId, title, body, data, eventType) =>
        pushService.sendPush(userId, title, body, data, eventType),
    },
    twilioService: {
      sendSMS: async (to, body) => {
        // TwilioService.sendSMS signature may vary; look up per-instance.
        const fn = (twilioService as any).sendSMS?.bind(twilioService);
        if (typeof fn !== "function") {
          throw new Error("TwilioService.sendSMS is not exposed");
        }
        return fn(to, body);
      },
    },
    sendEmail: async (to, subject, html, _type, _meta) => {
      // sendEmailViaProvider(to, subject, html, from).
      // `from` comes from env SENDGRID_FROM_EMAIL when blank.
      await sendEmailViaProvider(to, subject, html, "");
    },
  });

  // Initialize the main notification orchestrator
  const notificationService = new NotificationService(fastify);
  fastify.decorate("notificationService", notificationService);

  fastify.log.info("[Notifications] All notification services initialized (push, sms, whatsapp, email, escalation)");
});

declare module "fastify" {
  interface FastifyInstance {
    notificationService: NotificationService;
    pushService: PushService;
    twilioService: TwilioService;
    escalationManager: EscalationManager;
  }
}
