/**
 * Operational Rules Service — evaluates DB-configured rules.
 *
 * Reads from `operational_rules` table. Supports:
 *   - Global defaults (dropzoneId = null)
 *   - DZ-specific overrides (dropzoneId = N)
 *   - Severity: INFO / WARNING / HARD_BLOCK / APPROVAL_REQUIRED
 *   - Override roles per rule
 *   - Enabled/disabled toggle
 *   - Effective date windows
 *
 * DZ-specific rules take precedence over global defaults (same key).
 */

// ────────────────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────────────────

export type RuleSeverity = "INFO" | "WARNING" | "HARD_BLOCK" | "APPROVAL_REQUIRED";

export interface RuleDefinition {
  id: number;
  key: string;
  category: string;
  label: string;
  description: string | null;
  severity: RuleSeverity;
  enabled: boolean;
  valueType: string;
  value: string;
  unit: string | null;
  overrideRoles: string[];
  appliesToRoles: string[];
  isGlobal: boolean;
}

export interface RuleEvaluation {
  key: string;
  category: string;
  label: string;
  severity: RuleSeverity;
  triggered: boolean;
  message: string;
  threshold: string;
  actual: string;
  overrideRoles: string[];
  canOverride: boolean;
}

// ────────────────────────────────────────────────────────────────────
// Service
// ────────────────────────────────────────────────────────────────────

export class OperationalRulesService {
  constructor(private prisma: any) {}

  /**
   * Get the effective value for a rule key at a specific DZ.
   * DZ-specific overrides win over global defaults.
   */
  async getRule(key: string, dropzoneId: number): Promise<RuleDefinition | null> {
    const now = new Date();

    // Try DZ-specific first
    const dzRule = await this.prisma.operationalRule.findFirst({
      where: {
        key,
        dropzoneId,
        enabled: true,
        OR: [
          { effectiveFrom: null },
          { effectiveFrom: { lte: now } },
        ],
      },
    });

    if (dzRule && (!dzRule.effectiveTo || dzRule.effectiveTo >= now)) {
      return this.toDefinition(dzRule);
    }

    // Fall back to global default
    const globalRule = await this.prisma.operationalRule.findFirst({
      where: {
        key,
        dropzoneId: null,
        enabled: true,
        OR: [
          { effectiveFrom: null },
          { effectiveFrom: { lte: now } },
        ],
      },
    });

    if (globalRule && (!globalRule.effectiveTo || globalRule.effectiveTo >= now)) {
      return this.toDefinition(globalRule);
    }

    return null;
  }

  /**
   * Get all rules for a category at a DZ.
   * Merges global defaults with DZ-specific overrides.
   */
  async getRulesForCategory(category: string, dropzoneId: number): Promise<RuleDefinition[]> {
    const now = new Date();

    // Get all global rules for this category
    const globals = await this.prisma.operationalRule.findMany({
      where: {
        category,
        dropzoneId: null,
        OR: [
          { effectiveFrom: null },
          { effectiveFrom: { lte: now } },
        ],
      },
    });

    // Get DZ-specific rules
    const dzRules = await this.prisma.operationalRule.findMany({
      where: {
        category,
        dropzoneId,
        OR: [
          { effectiveFrom: null },
          { effectiveFrom: { lte: now } },
        ],
      },
    });

    // Merge: DZ-specific wins over global for same key
    const dzKeyMap = new Map(dzRules.map((r: any) => [r.key, r]));
    const merged: any[] = [];

    for (const g of globals) {
      const dz = dzKeyMap.get(g.key);
      merged.push(dz ?? g);
      if (dz) dzKeyMap.delete(g.key);
    }
    // Add any DZ-only rules (no global counterpart)
    for (const remaining of dzKeyMap.values()) {
      merged.push(remaining);
    }

    return merged
      .filter((r: any) => !r.effectiveTo || r.effectiveTo >= now)
      .map((r: any) => this.toDefinition(r));
  }

  /**
   * Evaluate a numeric rule against an actual value.
   * Returns whether the rule is triggered and the severity/message.
   */
  evaluateNumeric(
    rule: RuleDefinition,
    actual: number,
    context?: string,
  ): RuleEvaluation {
    const threshold = parseFloat(rule.value);
    const triggered = actual >= threshold;

    return {
      key: rule.key,
      category: rule.category,
      label: rule.label,
      severity: triggered ? rule.severity : "INFO",
      triggered,
      message: triggered
        ? `${rule.label}: ${actual} ${rule.unit ?? ''} exceeds limit of ${threshold} ${rule.unit ?? ''}`
        : `${rule.label}: ${actual} ${rule.unit ?? ''} within limit of ${threshold} ${rule.unit ?? ''}`,
      threshold: `${threshold} ${rule.unit ?? ''}`.trim(),
      actual: `${actual} ${rule.unit ?? ''}`.trim(),
      overrideRoles: rule.overrideRoles,
      canOverride: rule.overrideRoles.length > 0,
    };
  }

  /**
   * Evaluate a boolean rule.
   */
  evaluateBoolean(
    rule: RuleDefinition,
    condition: boolean,
  ): RuleEvaluation {
    const required = rule.value === "true";
    const triggered = condition && required;

    return {
      key: rule.key,
      category: rule.category,
      label: rule.label,
      severity: triggered ? rule.severity : "INFO",
      triggered,
      message: triggered ? `${rule.label}: active` : `${rule.label}: not triggered`,
      threshold: rule.value,
      actual: String(condition),
      overrideRoles: rule.overrideRoles,
      canOverride: rule.overrideRoles.length > 0,
    };
  }

  /**
   * Get the numeric value of a rule with a fallback default.
   */
  async getNumericValue(key: string, dropzoneId: number, fallback: number): Promise<number> {
    const rule = await this.getRule(key, dropzoneId);
    if (!rule) return fallback;
    const parsed = parseFloat(rule.value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  /**
   * Get the boolean value of a rule.
   */
  async getBooleanValue(key: string, dropzoneId: number, fallback: boolean): Promise<boolean> {
    const rule = await this.getRule(key, dropzoneId);
    if (!rule) return fallback;
    return rule.value === "true";
  }

  private toDefinition(row: any): RuleDefinition {
    return {
      id: row.id,
      key: row.key,
      category: row.category,
      label: row.label,
      description: row.description,
      severity: row.severity as RuleSeverity,
      enabled: row.enabled,
      valueType: row.valueType,
      value: row.value,
      unit: row.unit,
      overrideRoles: row.overrideRoles ? row.overrideRoles.split(",").map((s: string) => s.trim()) : [],
      appliesToRoles: row.appliesToRoles ? row.appliesToRoles.split(",").map((s: string) => s.trim()) : [],
      isGlobal: row.dropzoneId === null,
    };
  }
}

export function createOperationalRulesService(prisma: any): OperationalRulesService {
  return new OperationalRulesService(prisma);
}
