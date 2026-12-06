/**
 * Exclusive incoming popups: competitive lead offers outrank team leads,
 * which outrank installer handovers, which outrank team invitations.
 * Only one sheet is visible at a time.
 */

export type IncomingPopupKind =
  | "lead_offer"
  | "team_lead"
  | "team_handover"
  | "team_invite";

const PRIORITY: Record<IncomingPopupKind, number> = {
  lead_offer: 4,
  team_lead: 3,
  team_handover: 2,
  team_invite: 1,
};

let active: IncomingPopupKind | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  for (const handler of listeners) {
    try {
      handler();
    } catch (e) {
      console.warn("incomingPopupCoordinator listener error:", e);
    }
  }
}

export function getActiveIncomingPopup(): IncomingPopupKind | null {
  return active;
}

export function canPresentIncomingPopup(kind: IncomingPopupKind): boolean {
  if (active == null || active === kind) return true;
  return PRIORITY[kind] > PRIORITY[active];
}

export function setIncomingPopupActive(
  kind: IncomingPopupKind,
  isActive: boolean,
): void {
  if (isActive) {
    if (active && active !== kind && PRIORITY[kind] < PRIORITY[active]) {
      return;
    }
    if (active === kind) return;
    active = kind;
    notify();
    return;
  }
  if (active !== kind) return;
  active = null;
  notify();
}

export function subscribeIncomingPopupChange(handler: () => void): () => void {
  listeners.add(handler);
  return () => listeners.delete(handler);
}

/** Test helper — do not call from UI. */
export function resetIncomingPopupCoordinatorForTests(): void {
  active = null;
  listeners.clear();
}
