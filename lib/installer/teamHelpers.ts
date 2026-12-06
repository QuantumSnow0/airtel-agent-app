import { parseGooglePlace } from "../google-places/parseGooglePlace";
import { inviteShareMessageFromShortCode } from "./teamInviteLinks";
import { normalizeKePhone } from "../auth/normalizeKePhone";
import type {
  TeamAgentMetrics,
  TeamAgentProfile,
  TeamDirectoryFilter,
  TeamDirectoryItem,
  TeamDirectorySummary,
  TeamHomeAvatarSlot,
  TeamHomePreviewMember,
  TeamMemberRow,
  TeamPendingInviteRow,
} from "./teamTypes";

export function pickAgentPhone(
  profile: Pick<TeamAgentProfile, "airtel_phone" | "safaricom_phone"> | null,
): string | null {
  if (!profile) return null;
  return profile.airtel_phone || profile.safaricom_phone || null;
}

export function formatDisplayPhone(raw: string | null | undefined): string {
  const normalized = normalizeKePhone(raw);
  if (!normalized) return raw?.trim() || "—";
  if (normalized.startsWith("254") && normalized.length === 12) {
    return `+${normalized.slice(0, 3)} ${normalized.slice(3, 6)} ${normalized.slice(6, 9)} ${normalized.slice(9)}`;
  }
  return `+${normalized}`;
}

export function whatsappUrlForPhone(raw: string | null | undefined): string | null {
  const normalized = normalizeKePhone(raw);
  if (!normalized) return null;
  return `https://wa.me/${normalized}`;
}

export function telUrlForPhone(raw: string | null | undefined): string | null {
  const normalized = normalizeKePhone(raw);
  if (!normalized) return null;
  return `tel:+${normalized}`;
}

export function formatJoinedDate(iso: string | null | undefined): string {
  if (!iso) return "Joined —";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "Joined —";
  const day = d.getDate();
  const month = d.toLocaleString("en-GB", { month: "short" });
  const year = d.getFullYear();
  return `Joined ${day} ${month} ${year}`;
}

export function coverageLabel(
  profile: Pick<TeamAgentProfile, "town" | "area" | "working_place"> | null,
): string {
  if (!profile) return "—";
  const place = parseGooglePlace(profile.working_place);
  if (place?.name) return place.name;
  const parts = [profile.area, profile.town].filter(
    (p): p is string => !!p && p.trim().length > 0,
  );
  return parts.length ? parts.join(", ") : "—";
}

export function conversionPercent(metrics: TeamAgentMetrics | null): number | null {
  if (!metrics || metrics.inboundLeadsTotal <= 0) return null;
  return Math.round(
    (metrics.inboundLeadsInstalled / metrics.inboundLeadsTotal) * 100,
  );
}

export function agentDisplayName(profile: TeamAgentProfile | null, agentId?: string): string {
  const name = profile?.name?.trim();
  if (name) return name;
  if (agentId) return `Agent ${agentId.slice(0, 8)}`;
  return "Agent";
}

export function membershipDirectoryStatus(
  membershipStatus: "active" | "ended",
): "active" | "inactive" {
  return membershipStatus === "active" ? "active" : "inactive";
}

export function installerTeamCardTitle(activeCount: number): string {
  if (activeCount <= 0) return "Build your team";
  if (activeCount === 1) return "1 team agent";
  return `${activeCount} team agents`;
}

/** Reusable share-link rows have no invitee; they are not a waiting agent. */
export function isOpenShareLinkInvitation(
  inviteeAgentId: string | null | undefined,
): boolean {
  return inviteeAgentId == null || inviteeAgentId.trim() === "";
}

export function isActionablePersonalPendingInvite(
  invite: { inviteeAgentId: string | null; expiresAt: string },
  activeAgentIds: Iterable<string>,
  nowMs = Date.now(),
): boolean {
  if (isOpenShareLinkInvitation(invite.inviteeAgentId)) return false;
  if (isInvitationExpired(invite.expiresAt, nowMs)) return false;
  const active = activeAgentIds instanceof Set
    ? activeAgentIds
    : new Set(activeAgentIds);
  return !active.has(invite.inviteeAgentId as string);
}

export function countActionablePendingInvites(
  pending: Array<{ inviteeAgentId: string | null; expiresAt: string }>,
  activeAgentIds: Iterable<string>,
  nowMs = Date.now(),
): number {
  return pending.filter((inv) =>
    isActionablePersonalPendingInvite(inv, activeAgentIds, nowMs),
  ).length;
}

export function agentInitials(name: string | null | undefined): string | null {
  const parts = name?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (!parts.length) return null;
  if (parts.length === 1) {
    const word = parts[0];
    return word.slice(0, Math.min(2, word.length)).toUpperCase();
  }
  const first = parts[0][0] ?? "";
  const last = parts[parts.length - 1][0] ?? "";
  const letters = `${first}${last}`.toUpperCase();
  return letters || null;
}

export function teamHomeAvatarSlots(
  members: TeamHomePreviewMember[],
  activeCount = members.length,
): TeamHomeAvatarSlot[] {
  const count = Math.max(0, activeCount);
  if (count <= 0) {
    return [
      { kind: "placeholder", key: "p0" },
      { kind: "placeholder", key: "p1" },
      { kind: "placeholder", key: "p2" },
    ];
  }

  const shown = members.slice(0, Math.min(3, count));
  const slots: TeamHomeAvatarSlot[] = shown.map((m) => ({
    kind: "member",
    agentId: m.agentId,
    name: m.name,
    photoUrl: m.photoUrl,
  }));
  while (slots.length < 3) {
    slots.push({ kind: "placeholder", key: `p${slots.length}` });
  }
  const extra = count - 3;
  if (extra > 0) {
    slots.push({ kind: "overflow", extra });
  }
  return slots;
}

export function buildDirectorySummary(
  members: TeamMemberRow[],
  pending: TeamPendingInviteRow[],
): TeamDirectorySummary {
  const activeCount = members.filter((m) => m.directoryStatus === "active").length;
  const inactiveCount = members.filter((m) => m.directoryStatus === "inactive").length;
  const activeAgentIds = members
    .filter((m) => m.directoryStatus === "active")
    .map((m) => m.agentId);
  let agentLeads = 0;
  let installs = 0;
  for (const m of members) {
    if (!m.metrics) continue;
    agentLeads += m.metrics.inboundLeadsTotal;
    installs += m.metrics.inboundLeadsInstalled;
  }
  return {
    agentCount: members.length,
    activeCount,
    inactiveCount,
    pendingCount: countActionablePendingInvites(pending, activeAgentIds),
    agentLeads,
    installs,
  };
}

export function filterDirectoryItems(
  members: TeamMemberRow[],
  pending: TeamPendingInviteRow[],
  filter: TeamDirectoryFilter,
  search: string,
): TeamDirectoryItem[] {
  const q = search.trim().toLowerCase();

  const matchesSearch = (item: TeamDirectoryItem): boolean => {
    if (!q) return true;
    if (item.kind === "invite") {
      const name = item.profile?.name?.toLowerCase() ?? "";
      const phone = pickAgentPhone(item.profile)?.toLowerCase() ?? "";
      const id = item.inviteeAgentId?.toLowerCase() ?? "";
      const openLink = isOpenShareLinkInvitation(item.inviteeAgentId);
      return (
        name.includes(q) ||
        phone.includes(q) ||
        id.includes(q) ||
        "invite".includes(q) ||
        "pending".includes(q) ||
        (openLink && ("share".includes(q) || "link".includes(q) || "open".includes(q)))
      );
    }
    const name = agentDisplayName(item.profile, item.agentId).toLowerCase();
    const phone = pickAgentPhone(item.profile)?.toLowerCase() ?? "";
    return name.includes(q) || phone.includes(q) || item.agentId.toLowerCase().includes(q);
  };

  if (filter === "pending") {
    return pending
      .filter((inv) => !isOpenShareLinkInvitation(inv.inviteeAgentId))
      .filter(matchesSearch);
  }

  let list: TeamDirectoryItem[] = members;
  if (filter === "active") {
    list = members.filter((m) => m.directoryStatus === "active");
  } else if (filter === "inactive") {
    list = members.filter((m) => m.directoryStatus === "inactive");
  }

  return list.filter(matchesSearch);
}

export function isInvitationExpired(expiresAt: string, nowMs = Date.now()): boolean {
  const t = new Date(expiresAt).getTime();
  if (!Number.isFinite(t)) return true;
  return t <= nowMs;
}

/**
 * Shareable invite copy. Prefers the short code + HTTPS link.
 * Never includes the 64-character security token.
 */
export function inviteShareMessage(
  shortCode: string,
  installerName?: string | null,
): string {
  return inviteShareMessageFromShortCode(shortCode, installerName);
}

export function formatAgentCoverage(input: {
  coverageLabel?: string | null;
  town?: string | null;
  area?: string | null;
}): string {
  const label = input.coverageLabel?.trim();
  if (label) return label;
  const parts = [input.area, input.town].filter(
    (p): p is string => !!p && p.trim().length > 0,
  );
  return parts.length ? parts.join(", ") : "Area not set";
}
