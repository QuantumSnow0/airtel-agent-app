/**
 * Bridges LEAD_TEAM_ASSIGNED push / realtime → TeamLeadManager.
 * Push payloads must not include customer PII — only a lead id.
 */

export type TeamLeadPromptOptions = {
  playSound?: boolean;
};

export type TeamLeadPromptHandler = (
  leadId: string | null,
  options?: TeamLeadPromptOptions,
) => void;

const handlers = new Set<TeamLeadPromptHandler>();
let pendingPrompt:
  | { leadId: string | null; options?: TeamLeadPromptOptions }
  | undefined;

export function subscribeToTeamLeadPrompts(
  handler: TeamLeadPromptHandler,
): () => void {
  handlers.add(handler);
  if (pendingPrompt !== undefined) {
    const queued = pendingPrompt;
    pendingPrompt = undefined;
    try {
      handler(queued.leadId, queued.options);
    } catch (e) {
      console.warn("teamLeadBridge pending prompt error:", e);
    }
  }
  return () => handlers.delete(handler);
}

/** leadId null → refresh recent assigned team leads. */
export function promptTeamLeadModal(
  leadId: string | null,
  options?: TeamLeadPromptOptions,
): void {
  if (handlers.size === 0) {
    pendingPrompt = { leadId, options };
    return;
  }
  for (const handler of handlers) {
    try {
      handler(leadId, options);
    } catch (e) {
      console.warn("teamLeadBridge handler error:", e);
    }
  }
}

function parseMetadata(raw: unknown): Record<string, unknown> | null {
  if (raw == null) return null;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return typeof parsed === "object" && parsed !== null
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  if (typeof raw === "object") return raw as Record<string, unknown>;
  return null;
}

export function extractTeamLeadIdFromPushData(
  data: Record<string, unknown> | null | undefined,
): string | null {
  if (!data) return null;
  const meta = parseMetadata(data.metadata);
  const candidates = [
    meta?.leadId,
    meta?.lead_id,
    data.leadId,
    data.relatedId,
    data.related_id,
  ];
  for (const value of candidates) {
    if (value != null && String(value).trim()) return String(value).trim();
  }
  return null;
}

export function isTeamLeadAssignedNotificationData(
  data: Record<string, unknown> | null | undefined,
): boolean {
  if (!data) return false;
  if (data.type === "LEAD_TEAM_ASSIGNED") return true;
  const meta = parseMetadata(data.metadata);
  return (
    data.type === "LEAD_OFFER" &&
    (data.kind === "team_direct_assign" ||
      meta?.kind === "team_direct_assign")
  );
}

export function shouldPlayTeamLeadInAppSound(input: {
  appActive: boolean;
  source: "realtime" | "push-foreground" | "resume" | "notification-tap";
}): boolean {
  if (!input.appActive) return false;
  return input.source === "realtime" || input.source === "push-foreground";
}
