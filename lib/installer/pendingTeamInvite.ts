import AsyncStorage from "@react-native-async-storage/async-storage";
import { normalizeTeamInviteShortCode } from "./teamInviteLinks";

const KEY = "wam.pendingTeamInvite.v1";

export type PendingTeamInvite = {
  code?: string;
  token?: string;
  invitationId?: string;
  storedAt: string;
};

export async function stashPendingTeamInvite(
  input: Omit<PendingTeamInvite, "storedAt">,
): Promise<void> {
  const code = normalizeTeamInviteShortCode(input.code ?? null) ?? undefined;
  const payload: PendingTeamInvite = {
    code,
    token: input.token?.trim() || undefined,
    invitationId: input.invitationId?.trim() || undefined,
    storedAt: new Date().toISOString(),
  };
  if (!payload.code && !payload.token && !payload.invitationId) return;
  await AsyncStorage.setItem(KEY, JSON.stringify(payload));
}

export async function peekPendingTeamInvite(): Promise<PendingTeamInvite | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingTeamInvite;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function takePendingTeamInvite(): Promise<PendingTeamInvite | null> {
  const pending = await peekPendingTeamInvite();
  if (pending) await AsyncStorage.removeItem(KEY);
  return pending;
}

export function pendingInviteHref(pending: PendingTeamInvite): string {
  if (pending.invitationId) return `/team-invite/${pending.invitationId}`;
  if (pending.code) {
    return `/team-invite?code=${encodeURIComponent(pending.code)}`;
  }
  if (pending.token) {
    return `/team-invite?token=${encodeURIComponent(pending.token)}`;
  }
  return "/team-invites";
}
