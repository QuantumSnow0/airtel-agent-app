import type { IncomingTeamInvitation } from "./teamTypes";

export function isEligibleForTeamInvitePopup(input: {
  isInstaller: boolean | null | undefined;
  status: string | null | undefined;
}): boolean {
  if (input.isInstaller) return false;
  return input.status === "approved";
}

export function isPendingLiveInvite(invite: IncomingTeamInvitation): boolean {
  return invite.status === "pending" && !invite.isExpired;
}

export function mergeInviteIntoQueue(
  queue: IncomingTeamInvitation[],
  invite: IncomingTeamInvitation,
): IncomingTeamInvitation[] {
  if (queue.some((item) => item.invitationId === invite.invitationId)) {
    return queue;
  }
  return [...queue, invite];
}

export function filterPopupInviteQueue(
  invites: IncomingTeamInvitation[],
  dismissedIds: ReadonlySet<string>,
): IncomingTeamInvitation[] {
  return invites.filter(
    (invite) =>
      isPendingLiveInvite(invite) && !dismissedIds.has(invite.invitationId),
  );
}

export function mapTeamInviteRpcError(message: string | null | undefined): {
  title: string;
  body: string;
  terminal: boolean;
} {
  const msg = String(message ?? "").trim();
  const upper = msg.toUpperCase();
  if (upper.includes("AGENT_ALREADY_ON_TEAM")) {
    return {
      title: "Already on a team",
      body: "You already have an assigned installer. Ask WAM Admin if you need a transfer.",
      terminal: true,
    };
  }
  if (upper.includes("EXPIRED") || upper.includes("INVITATION HAS EXPIRED")) {
    return {
      title: "Invitation expired",
      body: "This invitation is no longer valid. Ask the installer to send a new one.",
      terminal: true,
    };
  }
  if (upper.includes("REVOKED")) {
    return {
      title: "Invitation withdrawn",
      body: "The installer revoked this invitation.",
      terminal: true,
    };
  }
  if (upper.includes("DECLINED") || upper.includes("NOT PENDING")) {
    return {
      title: "Invitation unavailable",
      body: "This invitation is no longer pending.",
      terminal: true,
    };
  }
  if (upper.includes("ADDRESSED TO A DIFFERENT") || upper.includes("NOT FOUND")) {
    return {
      title: "Invitation not for you",
      body: "This invitation is missing or was sent to a different agent.",
      terminal: true,
    };
  }
  return {
    title: "Could not update invitation",
    body: msg || "Please try again.",
    terminal: false,
  };
}

export function coverageFromInviteMetadata(
  metadata: Record<string, unknown> | null | undefined,
): string | null {
  if (!metadata) return null;
  const label = str(metadata.coverageLabel) || str(metadata.installerCoverage);
  if (label) return label;
  const place =
    str(metadata.workingPlaceName) || str(metadata.installerWorkingPlace);
  const area = str(metadata.installerArea) || str(metadata.area);
  const town = str(metadata.installerTown) || str(metadata.town);
  const parts = [place, area, town].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

function str(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}
