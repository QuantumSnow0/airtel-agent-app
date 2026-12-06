/**
 * Bridges TEAM_INVITATION notifications → in-app popup manager.
 * Mirrors leadOfferBridge: no React coupling, pending prompt if unmounted.
 */

export type TeamInvitePromptHandler = (invitationId: string | null) => void;
export type TeamInviteUiRefreshHandler = () => void;

const promptHandlers = new Set<TeamInvitePromptHandler>();
const uiRefreshHandlers = new Set<TeamInviteUiRefreshHandler>();
let pendingPrompt: string | null | undefined;

export function subscribeToTeamInvitePrompts(
  handler: TeamInvitePromptHandler,
): () => void {
  promptHandlers.add(handler);
  if (pendingPrompt !== undefined) {
    const invitationId = pendingPrompt;
    pendingPrompt = undefined;
    try {
      handler(invitationId);
    } catch (e) {
      console.warn("teamInviteBridge pending prompt error:", e);
    }
  }
  return () => promptHandlers.delete(handler);
}

/** invitationId null → present next pending invitation. */
export function promptTeamInviteModal(invitationId: string | null): void {
  if (promptHandlers.size === 0) {
    pendingPrompt = invitationId;
    return;
  }
  for (const handler of promptHandlers) {
    try {
      handler(invitationId);
    } catch (e) {
      console.warn("teamInviteBridge handler error:", e);
    }
  }
}

export function subscribeToTeamInviteUiRefresh(
  handler: TeamInviteUiRefreshHandler,
): () => void {
  uiRefreshHandlers.add(handler);
  return () => uiRefreshHandlers.delete(handler);
}

/** Home My Installer + invitation inbox should reload. */
export function notifyTeamInviteUiRefresh(): void {
  for (const handler of uiRefreshHandlers) {
    try {
      handler();
    } catch (e) {
      console.warn("teamInviteBridge ui refresh error:", e);
    }
  }
}

let rosterDebounce: ReturnType<typeof setTimeout> | null = null;

/** Coalesce bursty membership/invitation events into one UI refresh. */
export function notifyTeamInviteUiRefreshDebounced(delayMs = 400): void {
  if (rosterDebounce) clearTimeout(rosterDebounce);
  rosterDebounce = setTimeout(() => {
    rosterDebounce = null;
    notifyTeamInviteUiRefresh();
  }, delayMs);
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

export function extractInvitationIdFromPushData(
  data: Record<string, unknown> | null | undefined,
): string | null {
  if (!data) return null;
  const meta = parseMetadata(data.metadata);
  const candidates = [
    meta?.invitationId,
    meta?.invitation_id,
    data.invitationId,
    data.relatedId,
  ];
  for (const value of candidates) {
    if (value != null && String(value).trim()) return String(value).trim();
  }
  return null;
}

export function isTeamInvitationNotificationData(
  data: Record<string, unknown> | null | undefined,
): boolean {
  return data?.type === "TEAM_INVITATION";
}
