import { FastifyRequest } from "fastify";

interface UserPayload {
  sub: string;
  email: string;
  dropzoneId?: string;
  roles: string[];
  type?: "access" | "refresh";
  jti?: string;
}

declare module "fastify" {
  interface FastifyRequest {
    user: UserPayload;
    dropzoneId?: string;
    /** Request context for tracing — set by requestContext middleware */
    requestContext?: {
      id: string;
      startTime: bigint;
      ip: string;
      userAgent: string;
    };
  }

  interface FastifyInstance {
    prisma: any;
    authenticate: (request: FastifyRequest) => Promise<void>;
    broadcastToDropzone: (dropzoneId: string, event: any) => void;
    addToRoom: (dropzoneId: string, socket: any) => void;
    removeFromRoom: (dropzoneId: string, socket: any) => void;
  }

  // OpenAPI/Swagger schema extensions (@fastify/swagger)
  interface FastifySchema {
    tags?: string[];
    summary?: string;
    description?: string;
    security?: Array<Record<string, string[]>>;
    hide?: boolean;
    deprecated?: boolean;
    operationId?: string;
    externalDocs?: { url: string; description?: string };
    consumes?: string[];
    produces?: string[];
  }
}

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: UserPayload;
    user: UserPayload;
  }
}

export {};
