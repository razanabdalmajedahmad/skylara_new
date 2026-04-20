/**
 * Policy service — shared helpers used by all policy routes
 * (dz-policies, platform-policies, policy-versions, me-policies).
 */

import * as crypto from "crypto";

/**
 * Strip markdown into plain text for search, exports, and acceptance
 * snapshotting. Deliberately simple — does not try to be a full markdown
 * engine. Enough to make the plainTextSnapshot useful for grep / audit.
 */
export function markdownToPlainText(md: string): string {
  if (!md) return "";
  return md
    // code blocks
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    // images + links: keep link text
    .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    // headings / emphasis markers
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    // blockquotes, list bullets
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    // HTML comments + tags
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, "")
    // collapse whitespace
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Compute a SHA-256 checksum for a policy version. Used as a tamper-chain
 * marker for audit — acceptance records reference the version, so body +
 * acceptance text cannot silently change after publish.
 */
export function policyVersionChecksum(args: {
  body: string;
  acceptanceText: string | null;
  prevChecksum: string | null;
}): string {
  const h = crypto.createHash("sha256");
  h.update(args.body);
  h.update("\n::acceptance::\n");
  h.update(args.acceptanceText ?? "");
  h.update("\n::prev::\n");
  h.update(args.prevChecksum ?? "");
  return h.digest("hex");
}

/**
 * Resolve the currently-active PolicyVersion for either a platform policy
 * or a dropzone policy. A version is "active" when:
 *   - publishedAt is not null and ≤ now
 *   - (effectiveFrom is null OR ≤ now)
 *   - (effectiveTo is null OR > now)
 * Returns the version with the latest publishedAt that matches, or null.
 */
export async function currentActiveVersionFor(
  prisma: any,
  scope: { platformPolicyId?: number; dropzonePolicyId?: number },
  at: Date = new Date()
) {
  const where: any = {
    publishedAt: { not: null, lte: at },
    AND: [
      { OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: at } }] },
      { OR: [{ effectiveTo: null }, { effectiveTo: { gt: at } }] },
    ],
  };
  if (scope.platformPolicyId) where.platformPolicyId = scope.platformPolicyId;
  if (scope.dropzonePolicyId) where.dropzonePolicyId = scope.dropzonePolicyId;
  return prisma.policyVersion.findFirst({ where, orderBy: { publishedAt: "desc" } });
}

/**
 * Write a policy-specific audit row (in addition to the global AuditLog).
 * Non-fatal if this fails — logs a warning and moves on. The global audit
 * log is the canonical chain; this table is for fast per-policy timelines.
 */
export async function logPolicyAudit(
  prisma: any,
  args: {
    scope: "SKYLARA_OWNER" | "DROPZONE";
    platformPolicyId?: number | null;
    dropzonePolicyId?: number | null;
    policyVersionId?: number | null;
    action:
      | "CREATE"
      | "UPDATE"
      | "PUBLISH"
      | "UNPUBLISH"
      | "ARCHIVE"
      | "RESTORE"
      | "ACCEPT"
      | "ATTACHMENT_ADD"
      | "ATTACHMENT_REMOVE"
      | "DISPLAY_MAP"
      | "DISPLAY_UNMAP";
    actorUserId: number;
    dropzoneId?: number | null;
    beforeState?: any;
    afterState?: any;
    notes?: string;
    request?: any;
  }
) {
  try {
    const ipAddress =
      (args.request?.headers?.["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() ??
      args.request?.ip ??
      null;
    const userAgent =
      ((args.request?.headers?.["user-agent"] as string | undefined) ?? "").slice(0, 255) || null;
    await prisma.policyDocAuditLog.create({
      data: {
        scope: args.scope,
        platformPolicyId: args.platformPolicyId ?? null,
        dropzonePolicyId: args.dropzonePolicyId ?? null,
        policyVersionId: args.policyVersionId ?? null,
        action: args.action,
        actorUserId: args.actorUserId,
        dropzoneId: args.dropzoneId ?? null,
        ipAddress,
        userAgent,
        beforeState: args.beforeState ?? undefined,
        afterState: args.afterState ?? undefined,
        notes: args.notes ?? null,
      },
    });
  } catch {
    // Non-fatal: the main operation succeeded; the per-policy audit row is a convenience.
  }
}
