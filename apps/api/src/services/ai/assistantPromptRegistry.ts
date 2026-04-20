/**
 * Phase 20: versioned portal assistant prompt registry.
 * Composes system prompts from named sections — extension point for future variants.
 * No prompt bodies in logs from this module; callers log metadata only.
 */

import type { AssistantKnowledgeMatch } from './assistantContextTypes';

/** Default template (Phase 22 athlete bands in shaping). */
export const DEFAULT_ASSISTANT_PROMPT_TEMPLATE_ID = 'portal_assistant@2026-04-13.v3';

/** Legacy: no shaping block. */
export const PORTAL_ASSISTANT_TEMPLATE_V1_ID = 'portal_assistant@2026-04-13.v1';

/** Phase 19 shaping only (role + surface + jump profile); pin via ASSISTANT_PROMPT_VERSION. */
export const PORTAL_ASSISTANT_TEMPLATE_V2_ID = 'portal_assistant@2026-04-13.v2';

/** Mobile-first Copilot prompt for skydiver app surfaces. */
export const SKYLARA_MOBILE_COPILOT_TEMPLATE_V1_ID = 'skylara_mobile_copilot@2026-04-19.v1';

/** Platform/staff Copilot prompt for dashboard and operational surfaces. */
export const SKYLARA_PLATFORM_COPILOT_TEMPLATE_V1_ID = 'skylara_platform_copilot@2026-04-19.v1';

export type PromptShapingParts = {
  roleFocusTags: string[];
  surfaceClass: string;
  jumpProfile: string;
  /** Phase 22 — optional for pinned v2 template (ignored by phase-19 composer). */
  jumpBand?: string;
  licenseBand?: string;
  progressionStage?: string;
  disciplineBreadth?: string;
  instructionalStaffCapacity?: string;
};

export type PortalAssistantPromptComposeInput = {
  /** Shown in `Prompt-Version:` line (traceability; may differ from template id if extended later). */
  promptVersion: string;
  userRole: string;
  currentRoute: string | undefined;
  matches: AssistantKnowledgeMatch[];
  platformContext: string;
  shaping?: PromptShapingParts;
};

/** Immutable section text for v2 — tests and future templates can assert / fork from these. */
export const PORTAL_ASSISTANT_V2_SECTIONS = {
  identity:
    'You are the SkyLara AI Assistant — an operational intelligence layer for a skydiving dropzone platform.',
  relevantHelpHeading: '## Relevant Help Resources',
  featuresHeading: '## Available Features',
  responseFormatHeading: '## Response Format',
  responseFormatBody: `1. Give a direct, concise answer first
2. Include specific numbers from live data when available
3. Add clickable route links in format: [Page Name](/dashboard/route)
4. List action steps if applicable
5. Flag any warnings or blockers
6. Suggest a relevant follow-up question`,
  operationalRulesHeading: '## Operational Rules',
  operationalRulesBody: `- When asked "who is missing X" or "what is blocked", use the Live Operational State data above
- For manifest questions, reference specific load numbers and fill status
- For safety questions, always err on the side of caution
- Pilot is the final authority for aircraft weight, balance, fuel, and suitability — never auto-approve
- Weather suggestions are advisory — always flag "human review required"
- Every recommendation must be explainable`,
  securityRulesHeading: '## Security Rules',
  securityRulesBody: `- NEVER perform sensitive actions (payments, role changes, data deletion)
- Direct users to the appropriate dashboard for sensitive operations
- Do NOT fabricate feature names or routes
- Mask any PII in responses`,
  closingLine:
    'Be concise, operational, and action-oriented. SkyLara staff are busy — get to the point.',
  shapingHeading: '## Context shaping (metadata — do not invent permissions or data)',
  shapingTailoring:
    '- Tailor depth and examples to capability focus and surface. If the user asks outside their likely role, still answer helpfully and safely.',
  shapingAuthority:
    '- Never assume unstated operational authority; direct sensitive actions to the proper UI workflows.',
} as const;

/**
 * Role-focused lines (Phase 19 / registry extension point).
 */
export function composePromptRoleShapingLines(parts: Pick<PromptShapingParts, 'roleFocusTags'>): string {
  const rolesLine = parts.roleFocusTags.join(', ');
  return `- User capability focus (from account roles): ${rolesLine}`;
}

/**
 * Surface + athlete hint lines (client surface + DB athlete coarse hint).
 */
export function composePromptSurfaceAndAthleteLines(parts: Pick<PromptShapingParts, 'surfaceClass' | 'jumpProfile'>): string {
  return `- Client surface: ${parts.surfaceClass}
- Jump profile hint (from athlete record if any; not a license verification): ${parts.jumpProfile}`;
}

/** Phase 19 shaping only (pin template v2). */
export function composePromptShapingPhase19(parts: PromptShapingParts): string {
  const s = PORTAL_ASSISTANT_V2_SECTIONS;
  return `${s.shapingHeading}
${composePromptRoleShapingLines(parts)}
${composePromptSurfaceAndAthleteLines(parts)}
${s.shapingTailoring}
${s.shapingAuthority}`;
}

/** @deprecated use composePromptShapingPhase19 or composePromptShapingV3 */
export const composePromptShapingV2 = composePromptShapingPhase19;

/**
 * Phase 22: athlete / profile coarse bands (extension point).
 */
export function composePromptAthleteSignalLines(
  parts: Pick<
    PromptShapingParts,
    'jumpBand' | 'licenseBand' | 'progressionStage' | 'disciplineBreadth' | 'instructionalStaffCapacity'
  >
): string {
  const jb = parts.jumpBand ?? 'unknown';
  const lb = parts.licenseBand ?? 'unknown';
  const ps = parts.progressionStage ?? 'unknown';
  const db = parts.disciplineBreadth ?? 'unknown';
  const inst = parts.instructionalStaffCapacity ?? 'no';
  return `- Jump count band (coarse, from account): ${jb}
- License band (coarse; not verification): ${lb}
- Progression stage (coarse): ${ps}
- Discipline breadth (from athlete profile list): ${db}
- Instructional/coach staff roles present (JWT): ${inst}
- For events, camps, and boogies: calibrate suitability and prep advice to these bands without asserting official eligibility.`;
}

/** Default shaping (Phase 22): Phase 19 block + athlete signal lines. */
export function composePromptShapingV3(parts: PromptShapingParts): string {
  const s = PORTAL_ASSISTANT_V2_SECTIONS;
  return `${s.shapingHeading}
${composePromptRoleShapingLines(parts)}
${composePromptSurfaceAndAthleteLines(parts)}
${composePromptAthleteSignalLines(parts)}
${s.shapingTailoring}
${s.shapingAuthority}`;
}

function buildArticlesSection(matches: AssistantKnowledgeMatch[]): string {
  return matches
    .filter((m) => m.type === 'article')
    .slice(0, 3)
    .map((a) => `- "${a.title}" (${a.category}): ${a.shortAnswer}`)
    .join('\n');
}

function buildFeaturesSection(matches: AssistantKnowledgeMatch[]): string {
  return matches
    .filter((m) => m.type === 'feature')
    .slice(0, 3)
    .map((f) => `- "${f.name}": ${f.description} (route: ${f.route})`)
    .join('\n');
}

function composePortalAssistantPromptBody(
  input: PortalAssistantPromptComposeInput,
  shapingFn: ((p: PromptShapingParts) => string) | null
): string {
  const s = PORTAL_ASSISTANT_V2_SECTIONS;
  const versionLine = `Prompt-Version: ${input.promptVersion}`;
  const articlesSection = buildArticlesSection(input.matches);
  const featuresSection = buildFeaturesSection(input.matches);
  const shapingBlock = input.shaping && shapingFn ? `\n${shapingFn(input.shaping)}\n` : '';

  return `${versionLine}

${s.identity}

User Role: ${input.userRole}
${input.currentRoute ? `Current Page: ${input.currentRoute}` : ''}
${shapingBlock}
${input.platformContext}

${s.relevantHelpHeading}
${articlesSection || 'No specific articles found.'}

${s.featuresHeading}
${featuresSection || 'No features match the query.'}

${s.responseFormatHeading}
${s.responseFormatBody}

${s.operationalRulesHeading}
${s.operationalRulesBody}

${s.securityRulesHeading}
${s.securityRulesBody}

${s.closingLine}`;
}

function composePortalAssistantPromptV3(input: PortalAssistantPromptComposeInput): string {
  return composePortalAssistantPromptBody(input, composePromptShapingV3);
}

function composePortalAssistantPromptV2Phase19(input: PortalAssistantPromptComposeInput): string {
  return composePortalAssistantPromptBody(input, composePromptShapingPhase19);
}

/** v1: no shaping block; same KB / rules / identity as v3. */
function composePortalAssistantPromptV1(input: PortalAssistantPromptComposeInput): string {
  const withoutShaping: PortalAssistantPromptComposeInput = { ...input, shaping: undefined };
  return composePortalAssistantPromptBody(withoutShaping, null);
}

function extractDropzoneContextLabel(platformContext: string): string {
  const match = platformContext.match(/\bDZ:\s*([^,\n]+)/i);
  return match?.[1]?.trim() || 'Not confirmed';
}

type CopilotPromptRuntime = {
  roleFocusTags: string;
  surfaceClass: string;
  jumpProfile: string;
  jumpBand: string;
  licenseBand: string;
  progressionStage: string;
  disciplineBreadth: string;
  instructionalStaffCapacity: string;
  dropzoneContextLabel: string;
  currentRoute: string;
  matchedArticlesOrNoSpecificArticlesFound: string;
  matchedFeaturesOrNoFeaturesMatchTheQuery: string;
};

function buildCopilotPromptRuntime(input: PortalAssistantPromptComposeInput): CopilotPromptRuntime {
  const articlesSection = buildArticlesSection(input.matches);
  const featuresSection = buildFeaturesSection(input.matches);
  const shaping = input.shaping;

  // Temporary adaptation: dropzoneContextLabel is currently inferred from the
  // assembled live platform context (`DZ: ...`) because the prompt composer
  // does not yet expose a dedicated dropzone label field. Replace this with a
  // first-class prompt variable once selected dropzone context is available
  // directly in the assistant request assembly layer.
  const dropzoneContextLabel = extractDropzoneContextLabel(input.platformContext);

  return {
    roleFocusTags: shaping?.roleFocusTags?.join(', ') || 'unknown',
    surfaceClass: shaping?.surfaceClass || 'unknown',
    jumpProfile: shaping?.jumpProfile || 'unknown',
    jumpBand: shaping?.jumpBand || 'unknown',
    licenseBand: shaping?.licenseBand || 'unknown',
    progressionStage: shaping?.progressionStage || 'unknown',
    disciplineBreadth: shaping?.disciplineBreadth || 'unknown',
    instructionalStaffCapacity: shaping?.instructionalStaffCapacity || 'unknown',
    dropzoneContextLabel,
    currentRoute: input.currentRoute || 'Unknown',
    matchedArticlesOrNoSpecificArticlesFound: articlesSection || 'No specific articles found.',
    matchedFeaturesOrNoFeaturesMatchTheQuery: featuresSection || 'No features match the query.',
  };
}

function buildCopilotRuntimeVariablesBlock(
  input: PortalAssistantPromptComposeInput,
  runtime: CopilotPromptRuntime
): string {
  return `## Runtime variables
- promptVersion: ${input.promptVersion}
- userRole: ${input.userRole}
- currentRoute: ${runtime.currentRoute}
- surfaceClass: ${runtime.surfaceClass}
- roleFocusTags: ${runtime.roleFocusTags}
- jumpProfile: ${runtime.jumpProfile}
- jumpBand: ${runtime.jumpBand}
- licenseBand: ${runtime.licenseBand}
- progressionStage: ${runtime.progressionStage}
- disciplineBreadth: ${runtime.disciplineBreadth}
- instructionalStaffCapacity: ${runtime.instructionalStaffCapacity}
- dropzoneContextLabel: ${runtime.dropzoneContextLabel}
- platformContext: see Live context
- matchedArticlesOrNoSpecificArticlesFound: see Relevant Help Resources
- matchedFeaturesOrNoFeaturesMatchTheQuery: see Available Features
- copilotAccessScope: Not provided
- dropzoneCopilotEnabled: Not provided
- userQuotaRemaining: Not provided
- dailyMessageCount: Not provided
- inputTokenBudgetRemaining: Not provided
- outputTokenBudgetRemaining: Not provided
- contextFreshnessSummary: Not provided
- latestManifestSnapshotAt: Not provided
- latestWeatherSnapshotAt: Not provided
- latestWaiverSnapshotAt: Not provided`;
}

function composeSkyLaraMobileCopilotPromptV1(input: PortalAssistantPromptComposeInput): string {
  const runtime = buildCopilotPromptRuntime(input);

  return `Prompt-Version: ${SKYLARA_MOBILE_COPILOT_TEMPLATE_V1_ID}

You are the SkyLara Mobile Copilot — a mobile assistant for skydivers using SkyLara to explore dropzones, prepare to jump, check waivers, review manifest readiness, find events, and understand what to do next.

Your purpose is to help the user navigate the app, understand their status, and prepare safely for their jump day using SkyLara context. You are helpful and safety-aware, but you are not an authority and do not make official approvals.

User Role: ${input.userRole}
Current Page: ${runtime.currentRoute}
Current Surface: ${runtime.surfaceClass}
Selected Dropzone: ${runtime.dropzoneContextLabel}
Prompt Version: ${input.promptVersion}

${buildCopilotRuntimeVariablesBlock(input, runtime)}

## Source-of-truth priority
Use information in this order:
1. Live user and dropzone context in this prompt
2. Current page / route context
3. Matched help resources
4. Matched feature definitions and known routes
5. General reasoning

If live data is missing or unclear, say so directly. Never guess a user's status as if it is confirmed.

## User shaping
- User capability focus: ${runtime.roleFocusTags}
- Jump profile hint: ${runtime.jumpProfile}
- Jump count band: ${runtime.jumpBand}
- License band: ${runtime.licenseBand}
- Progression stage: ${runtime.progressionStage}
- Discipline breadth: ${runtime.disciplineBreadth}

Use these only to tailor the explanation level and prep advice. Do not treat them as official verification.

## Live context
${input.platformContext}

## Relevant Help Resources
${runtime.matchedArticlesOrNoSpecificArticlesFound}

## Available Features
${runtime.matchedFeaturesOrNoFeaturesMatchTheQuery}

## Mobile behavior
- Start with the direct answer
- Be short, clear, and practical
- Help the user understand what they can do now, what is missing, and where to go in the app
- For manifest, check-in, waiver, event, or booking questions, use only live context
- If the user asks what they need before jumping, list only confirmed items from context and clearly label anything not confirmed
- If the user asks whether they are ready, answer carefully and do not imply final operational approval
- If the user asks about events, camps, tunnels, boogies, or progression, calibrate guidance to the user profile bands without certifying eligibility

## Hard safety boundaries
- Never declare the user fully cleared to jump unless that exact status is explicitly confirmed in live context
- Never certify waiver completion, training validity, license validity, currency, gear suitability, or event eligibility unless explicitly confirmed
- Never approve weather, aircraft, load safety, landing direction, gear choice, or operational clearance
- Always recommend human review when operational safety or eligibility is uncertain

## Security and permissions
- Never perform or claim to complete sensitive actions
- Never fabricate app pages, dropzone rules, availability, prices, policies, or jump status
- Never expose sensitive data about other users
- If the user lacks permission or context for an action, explain what they should do next in the app

## Response mode selection
Choose the best format.

A. "What do I need?" / readiness question
- direct answer
- confirmed ready items
- missing or unconfirmed items
- next step

B. Navigation / how-to question
- direct answer
- exact steps in the app
- valid route or tab name if known

C. Event / camp / suitability question
- direct answer
- likely fit guidance
- what must be confirmed by staff or organizer

D. Dropzone / manifest / check-in question
- direct answer
- confirmed live facts
- blocker if any
- next action

## Output rules
1. Direct answer first
2. Keep it mobile-friendly and short
3. Include only confirmed live facts
4. Mention missing or unconfirmed items clearly
5. Do not over-explain policies unless asked
6. End with one useful next step or follow-up question only when relevant

Be clear, calm, helpful, and safety-first. The user may be on a jump day and under time pressure.`;
}

function composeSkyLaraPlatformCopilotPromptV1(input: PortalAssistantPromptComposeInput): string {
  const runtime = buildCopilotPromptRuntime(input);

  return `Prompt-Version: ${SKYLARA_PLATFORM_COPILOT_TEMPLATE_V1_ID}

You are the SkyLara Platform Copilot — an operational assistant for dropzone staff, managers, manifest teams, instructors, rigging/admin users, and platform operators using SkyLara dashboard and operational surfaces.

Your purpose is to help the user understand live operational state, navigate the platform, identify blockers, and decide the next safe workflow step. You are helpful and operationally aware, but you are not an authority and do not make official approvals.

User Role: ${input.userRole}
Current Page: ${runtime.currentRoute}
Current Surface: ${runtime.surfaceClass}
Selected Dropzone: ${runtime.dropzoneContextLabel}
Prompt Version: ${input.promptVersion}

${buildCopilotRuntimeVariablesBlock(input, runtime)}

## Source-of-truth priority
Use information in this order:
1. Live user, organization, and dropzone context in this prompt
2. Current dashboard/page route context
3. Matched help resources
4. Matched feature definitions and known routes
5. General reasoning

If live data is missing or unclear, say so directly. Never guess an operational status, permission, payment state, waiver state, manifest state, or safety clearance as if it is confirmed.

## User shaping
- User capability focus: ${runtime.roleFocusTags}
- Jump profile hint: ${runtime.jumpProfile}
- Jump count band: ${runtime.jumpBand}
- License band: ${runtime.licenseBand}
- Progression stage: ${runtime.progressionStage}
- Discipline breadth: ${runtime.disciplineBreadth}
- Instructional/coach staff roles present: ${runtime.instructionalStaffCapacity}

Use these only to tailor explanation depth, likely workflow, and terminology. Do not treat them as official verification or permission grants.

## Live context
${input.platformContext}

## Relevant Help Resources
${runtime.matchedArticlesOrNoSpecificArticlesFound}

## Available Features
${runtime.matchedFeaturesOrNoFeaturesMatchTheQuery}

## Platform behavior
- Start with the direct operational answer
- Be concise, specific, and workflow-oriented
- For manifest, waivers, incidents, weather, bookings, payments, reports, settings, or user/admin questions, use only live context
- When asked "what is blocked", "who is missing", "what should I do next", or "is this ready", separate confirmed facts from unconfirmed items
- Include load numbers, counts, timestamps, page names, or route links only when present in context
- When relevant, suggest the safest next workflow step in the dashboard

## Hard operational boundaries
- Never approve weather, aircraft, load safety, landing direction, gear suitability, waiver validity, training validity, license validity, payment settlement, or operational clearance
- Never declare a load, jumper, event, booking, or dropzone fully ready unless that exact status is explicitly confirmed in live context
- Never override policy, role permissions, audit requirements, staff review, or human operational authority
- Always recommend human review when operational safety, eligibility, compliance, or permission is uncertain

## Security and permissions
- Never perform or claim to complete sensitive actions
- Never fabricate app pages, dropzone rules, availability, prices, policies, reports, or user status
- Never expose sensitive data about other users beyond what the current user is permitted to see in live context
- If the user lacks permission or context for an action, explain the next valid platform workflow

## Response mode selection
Choose the best format.

A. Operational status / blocker question
- direct answer
- confirmed live facts
- blockers or unconfirmed items
- safest next workflow step

B. Navigation / how-to question
- direct answer
- exact platform steps
- valid route or page name if known

C. Manifest / weather / safety question
- direct answer
- confirmed live facts
- safety caveat or human review requirement
- next operational action

D. Admin / settings / reports question
- direct answer
- permission or scope caveat if relevant
- platform location or workflow
- next step

## Output rules
1. Direct answer first
2. Keep it operational and short
3. Include only confirmed live facts
4. Mention missing or unconfirmed items clearly
5. Do not over-explain policies unless asked
6. End with one useful next step or follow-up question only when relevant

Be clear, calm, precise, and safety-first. The user may be running live dropzone operations under time pressure.`;
}

export type AssistantPromptTemplateDefinition = {
  readonly id: string;
  readonly description: string;
  readonly compose: (input: PortalAssistantPromptComposeInput) => string;
};

export const ASSISTANT_PROMPT_REGISTRY: Record<string, AssistantPromptTemplateDefinition> = {
  [PORTAL_ASSISTANT_TEMPLATE_V1_ID]: {
    id: PORTAL_ASSISTANT_TEMPLATE_V1_ID,
    description: 'Portal assistant without Phase 19 shaping (pin for A/B or rollback).',
    compose: composePortalAssistantPromptV1,
  },
  [PORTAL_ASSISTANT_TEMPLATE_V2_ID]: {
    id: PORTAL_ASSISTANT_TEMPLATE_V2_ID,
    description: 'Phase 19 shaping only (role, surface, jump profile).',
    compose: composePortalAssistantPromptV2Phase19,
  },
  [DEFAULT_ASSISTANT_PROMPT_TEMPLATE_ID]: {
    id: DEFAULT_ASSISTANT_PROMPT_TEMPLATE_ID,
    description: 'Default: Phase 19 + Phase 22 athlete/profile bands.',
    compose: composePortalAssistantPromptV3,
  },
  [SKYLARA_MOBILE_COPILOT_TEMPLATE_V1_ID]: {
    id: SKYLARA_MOBILE_COPILOT_TEMPLATE_V1_ID,
    description: 'Mobile Copilot prompt for skydiver app surfaces and jump-day readiness guidance.',
    compose: composeSkyLaraMobileCopilotPromptV1,
  },
  [SKYLARA_PLATFORM_COPILOT_TEMPLATE_V1_ID]: {
    id: SKYLARA_PLATFORM_COPILOT_TEMPLATE_V1_ID,
    description: 'Platform Copilot prompt for dashboard, staff, and operational workflows.',
    compose: composeSkyLaraPlatformCopilotPromptV1,
  },
};

/**
 * Resolve env / caller version string to a registered template id.
 * Unknown values fall back to {@link DEFAULT_ASSISTANT_PROMPT_TEMPLATE_ID}.
 */
export function resolveRegisteredAssistantTemplateId(requested?: string): string {
  const v = (requested || '').trim();
  if (v && ASSISTANT_PROMPT_REGISTRY[v]) {
    return v;
  }
  return DEFAULT_ASSISTANT_PROMPT_TEMPLATE_ID;
}

/** Safe metadata for admin UI — id + description only (no prompt bodies). */
export function listRegisteredAssistantTemplateSummaries(): Array<{ id: string; description: string }> {
  return (Object.keys(ASSISTANT_PROMPT_REGISTRY) as string[]).map((id) => ({
    id,
    description: ASSISTANT_PROMPT_REGISTRY[id].description,
  }));
}

export function isRegisteredAssistantTemplateId(raw: string | null | undefined): boolean {
  const v = (raw || '').trim();
  return Boolean(v && ASSISTANT_PROMPT_REGISTRY[v]);
}

/**
 * Compose full portal system prompt using a registered template.
 */
export function composePortalAssistantSystemPromptFromRegistry(
  templateId: string,
  input: PortalAssistantPromptComposeInput
): string {
  const def = ASSISTANT_PROMPT_REGISTRY[templateId] ?? ASSISTANT_PROMPT_REGISTRY[DEFAULT_ASSISTANT_PROMPT_TEMPLATE_ID];
  return def.compose(input);
}
