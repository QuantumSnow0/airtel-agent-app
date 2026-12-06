import { describe, expect, it } from "vitest";
import {
  extractInvitationIdFromPushData,
  isTeamInvitationNotificationData,
} from "../lib/dispatch/teamInviteBridge";
import {
  coverageFromInviteMetadata,
  filterPopupInviteQueue,
  isEligibleForTeamInvitePopup,
  mapTeamInviteRpcError,
  mergeInviteIntoQueue,
} from "../lib/installer/teamInviteQueue";
import type { IncomingTeamInvitation } from "../lib/installer/teamTypes";

function invite(
  partial: Partial<IncomingTeamInvitation> & { invitationId: string },
): IncomingTeamInvitation {
  return {
    installerId: "inst-1",
    installerName: "Grace",
    installerBusinessName: null,
    coverageLabel: null,
    status: "pending",
    expiresAt: "2099-01-01T00:00:00.000Z",
    createdAt: "2026-11-19T00:00:00.000Z",
    isExpired: false,
    ...partial,
  };
}

describe("team invite popup eligibility", () => {
  it("hides popup for installers", () => {
    expect(
      isEligibleForTeamInvitePopup({ isInstaller: true, status: "approved" }),
    ).toBe(false);
  });

  it("shows popup only for approved non-installers", () => {
    expect(
      isEligibleForTeamInvitePopup({ isInstaller: false, status: "approved" }),
    ).toBe(true);
    expect(
      isEligibleForTeamInvitePopup({ isInstaller: false, status: "pending" }),
    ).toBe(false);
  });
});

describe("team invite queue", () => {
  it("does not duplicate the same invitation", () => {
    const a = invite({ invitationId: "a" });
    const once = mergeInviteIntoQueue([], a);
    const twice = mergeInviteIntoQueue(once, a);
    expect(twice).toHaveLength(1);
  });

  it("skips session-dismissed and expired invites", () => {
    const live = invite({ invitationId: "live" });
    const snoozed = invite({ invitationId: "snoozed" });
    const expired = invite({ invitationId: "old", isExpired: true });
    const filtered = filterPopupInviteQueue(
      [live, snoozed, expired],
      new Set(["snoozed"]),
    );
    expect(filtered.map((i) => i.invitationId)).toEqual(["live"]);
  });

  it("queues a second invite behind the first", () => {
    const first = mergeInviteIntoQueue([], invite({ invitationId: "a" }));
    const queued = mergeInviteIntoQueue(first, invite({ invitationId: "b" }));
    expect(queued.map((i) => i.invitationId)).toEqual(["a", "b"]);
  });
});

describe("invite metadata and errors", () => {
  it("reads coverage only from authorized metadata fields", () => {
    expect(
      coverageFromInviteMetadata({
        installerArea: "Kinoo",
        installerTown: "Kiambu",
      }),
    ).toBe("Kinoo, Kiambu");
    expect(coverageFromInviteMetadata({ phone: "0712" })).toBeNull();
  });

  it("maps already-on-team without exposing tokens", () => {
    const mapped = mapTeamInviteRpcError(
      "AGENT_ALREADY_ON_TEAM: admin transfer required token=abc",
    );
    expect(mapped.terminal).toBe(true);
    expect(mapped.body.toLowerCase()).not.toContain("token");
    expect(mapped.title).toMatch(/already on a team/i);
  });
});

describe("team invite bridge extractors", () => {
  it("extracts invitation id from metadata, never tokens", () => {
    expect(
      extractInvitationIdFromPushData({
        type: "TEAM_INVITATION",
        metadata: { invitationId: "inv-1", token: "secret" },
      }),
    ).toBe("inv-1");
    expect(isTeamInvitationNotificationData({ type: "TEAM_INVITATION" })).toBe(
      true,
    );
    expect(isTeamInvitationNotificationData({ type: "LEAD_OFFER" })).toBe(
      false,
    );
  });
});
