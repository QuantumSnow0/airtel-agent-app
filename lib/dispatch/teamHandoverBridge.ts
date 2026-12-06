export type TeamHandoverPromptHandler = (handoverId: string | null) => void;

const promptHandlers = new Set<TeamHandoverPromptHandler>();
let pendingPrompt: string | null | undefined;

export function subscribeToTeamHandoverPrompts(
  handler: TeamHandoverPromptHandler,
): () => void {
  promptHandlers.add(handler);
  if (pendingPrompt !== undefined) {
    const handoverId = pendingPrompt;
    pendingPrompt = undefined;
    try {
      handler(handoverId);
    } catch (e) {
      console.warn("teamHandoverBridge pending prompt error:", e);
    }
  }
  return () => promptHandlers.delete(handler);
}

export function promptTeamHandoverModal(handoverId: string | null): void {
  if (promptHandlers.size === 0) {
    pendingPrompt = handoverId;
    return;
  }
  for (const handler of promptHandlers) {
    try {
      handler(handoverId);
    } catch (e) {
      console.warn("teamHandoverBridge handler error:", e);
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

export function extractHandoverIdFromPushData(
  data: Record<string, unknown> | null | undefined,
): string | null {
  if (!data) return null;
  const meta = parseMetadata(data.metadata);
  const candidates = [
    meta?.handoverId,
    meta?.handover_id,
    data.handoverId,
    data.relatedId,
  ];
  for (const value of candidates) {
    if (value != null && String(value).trim()) return String(value).trim();
  }
  return null;
}

export function isTeamHandoverNotificationData(
  data: Record<string, unknown> | null | undefined,
): boolean {
  return data?.type === "TEAM_LEAD_HANDOVER_REQUESTED";
}
