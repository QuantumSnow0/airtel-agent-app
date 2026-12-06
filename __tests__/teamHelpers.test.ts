import { describe, expect, it } from "vitest";
import {
  agentDisplayName,
  buildDirectorySummary,
  conversionPercent,
  filterDirectoryItems,
  formatDisplayPhone,
  formatJoinedDate,
  installerTeamCardTitle,
  inviteShareMessage,
  isInvitationExpired,
  membershipDirectoryStatus,
  agentInitials,
  countActionablePendingInvites,
  isActionablePersonalPendingInvite,
  isOpenShareLinkInvitation,
  teamHomeAvatarSlots,
} from "../lib/installer/teamHelpers";
import type { TeamMemberRow, TeamPendingInviteRow } from "../lib/installer/teamTypes";

function member(
  partial: Partial<TeamMemberRow> & { agentId: string; directoryStatus: "active" | "inactive" },
): TeamMemberRow {
  return {
    kind: "member",
    membershipId: "m1",
    membershipStatus: partial.directoryStatus === "active" ? "active" : "ended",
    source: "invite_accept",
    startedAt: "2026-10-12T00:00:00.000Z",
    endedAt: null,
    profile: {
      id: partial.agentId,
      name: "Grace Achieng",
      airtel_phone: "0712345678",
      safaricom_phone: null,
      status: "approved",
      town: "Kinoo",
      area: null,
      working_place: null,
      created_at: "2026-10-12T00:00:00.000Z",
      profileAvailable: true,
    },
    metrics: {
      inboundLeadsTotal: 8,
      inboundLeadsInstalled: 5,
      registrationsInstalled: 0,
    },
    ...partial,
  };
}

describe("teamHelpers", () => {
  it("maps membership status to directory badges", () => {
    expect(membershipDirectoryStatus("active")).toBe("active");
    expect(membershipDirectoryStatus("ended")).toBe("inactive");
  });

  it("computes conversion without fabricating", () => {
    expect(conversionPercent(null)).toBeNull();
    expect(
      conversionPercent({
        inboundLeadsTotal: 0,
        inboundLeadsInstalled: 0,
        registrationsInstalled: 0,
      }),
    ).toBeNull();
    expect(
      conversionPercent({
        inboundLeadsTotal: 8,
        inboundLeadsInstalled: 5,
        registrationsInstalled: 0,
      }),
    ).toBe(63);
  });

  it("filters directory by status and search", () => {
    const members = [
      member({ agentId: "a1", directoryStatus: "active" }),
      member({
        agentId: "a2",
        directoryStatus: "inactive",
        profile: {
          id: "a2",
          name: "John Doe",
          airtel_phone: null,
          safaricom_phone: "0722000000",
          status: "approved",
          town: null,
          area: null,
          working_place: null,
          created_at: null,
          profileAvailable: true,
        },
        metrics: null,
      }),
    ];
    const pending: TeamPendingInviteRow[] = [
      {
        kind: "invite",
        invitationId: "i1",
        inviteeAgentId: null,
        status: "pending",
        expiresAt: "2099-01-01T00:00:00.000Z",
        createdAt: "2026-11-18T00:00:00.000Z",
        shortCode: null,
        profile: null,
      },
      {
        kind: "invite",
        invitationId: "i2",
        inviteeAgentId: "a3",
        status: "pending",
        expiresAt: "2099-01-01T00:00:00.000Z",
        createdAt: "2026-11-18T00:00:00.000Z",
        shortCode: "WAM-7K4P9Q",
        profile: {
          id: "a3",
          name: "Waiting Agent",
          airtel_phone: null,
          safaricom_phone: null,
          status: "approved",
          town: null,
          area: null,
          working_place: null,
          created_at: null,
          profileAvailable: true,
        },
      },
    ];

    expect(filterDirectoryItems(members, pending, "active", "").length).toBe(1);
    expect(filterDirectoryItems(members, pending, "inactive", "").length).toBe(1);
    expect(filterDirectoryItems(members, pending, "pending", "").length).toBe(1);
    const allItems = filterDirectoryItems(members, pending, "all", "");
    expect(allItems.length).toBe(2);
    expect(allItems.every((item) => item.kind !== "invite")).toBe(true);
    expect(filterDirectoryItems(members, pending, "all", "grace").length).toBe(1);
    expect(filterDirectoryItems(members, pending, "all", "0722").length).toBe(1);
  });

  it("builds summary without earnings", () => {
    const summary = buildDirectorySummary(
      [
        member({ agentId: "a1", directoryStatus: "active" }),
        member({
          agentId: "a2",
          directoryStatus: "inactive",
          metrics: {
            inboundLeadsTotal: 2,
            inboundLeadsInstalled: 1,
            registrationsInstalled: 0,
          },
        }),
      ],
      [
        {
          kind: "invite",
          invitationId: "i1",
          inviteeAgentId: null,
          status: "pending",
          expiresAt: "2099-01-01T00:00:00.000Z",
          createdAt: "2026-11-18T00:00:00.000Z",
          shortCode: null,
          profile: null,
        },
      ],
    );
    expect(summary).toEqual({
      agentCount: 2,
      activeCount: 1,
      inactiveCount: 1,
      pendingCount: 0,
      agentLeads: 10,
      installs: 6,
    });
  });

  it("formats phone, join date, and invite share text", () => {
    expect(formatDisplayPhone("0712345678")).toBe("+254 712 345 678");
    expect(formatJoinedDate("2026-10-12T00:00:00.000Z")).toContain("12 Oct 2026");
    expect(agentDisplayName(null, "abcdefghijkl")).toBe("Agent abcdefgh");
    expect(isInvitationExpired("2000-01-01T00:00:00.000Z")).toBe(true);
    const share = inviteShareMessage("WAM-7K4P9Q", "Wanjiku");
    expect(share).toContain("WAM-7K4P9Q");
    expect(share).toContain(
      "https://www.airtel5grouter.co.ke/wam-apps/invite/WAM-7K4P9Q",
    );
    expect(share).not.toMatch(/[a-f0-9]{64}/);
    expect(share).toContain("join my team on WAM Apps");
    expect(share).not.toContain("wamapps://");
  });

  it("titles the installer My Team card from membership count", () => {
    expect(installerTeamCardTitle(0)).toBe("Build your team");
    expect(installerTeamCardTitle(1)).toBe("1 team agent");
    expect(installerTeamCardTitle(3)).toBe("3 team agents");
  });

  it("does not treat reusable open share-links as waiting agents", () => {
    expect(isOpenShareLinkInvitation(null)).toBe(true);
    expect(isOpenShareLinkInvitation("965fa42e-bfaf-4f0b-824d-e0042e1348c4")).toBe(
      false,
    );
    expect(
      isActionablePersonalPendingInvite(
        {
          inviteeAgentId: null,
          expiresAt: "2099-01-01T00:00:00.000Z",
        },
        [],
      ),
    ).toBe(false);
    expect(
      isActionablePersonalPendingInvite(
        {
          inviteeAgentId: "agent-martin",
          expiresAt: "2099-01-01T00:00:00.000Z",
        },
        ["agent-martin"],
      ),
    ).toBe(false);
    expect(
      isActionablePersonalPendingInvite(
        {
          inviteeAgentId: "agent-martin",
          expiresAt: "2099-01-01T00:00:00.000Z",
        },
        [],
      ),
    ).toBe(true);
    expect(
      countActionablePendingInvites(
        [
          { inviteeAgentId: null, expiresAt: "2099-01-01T00:00:00.000Z" },
          {
            inviteeAgentId: "agent-martin",
            expiresAt: "2000-01-01T00:00:00.000Z",
          },
          {
            inviteeAgentId: "agent-waiting",
            expiresAt: "2099-01-01T00:00:00.000Z",
          },
        ],
        ["agent-martin"],
      ),
    ).toBe(1);
  });

  it("builds My Team avatar slots for 0–3 members and overflow", () => {
    expect(teamHomeAvatarSlots([], 0).map((s) => s.kind)).toEqual([
      "placeholder",
      "placeholder",
      "placeholder",
    ]);
    expect(
      teamHomeAvatarSlots(
        [{ agentId: "a1", name: "Martin Mwiti", photoUrl: null }],
        1,
      ).map((s) => s.kind),
    ).toEqual(["member", "placeholder", "placeholder"]);
    expect(
      teamHomeAvatarSlots(
        [
          { agentId: "a1", name: "Martin Mwiti", photoUrl: null },
          { agentId: "a2", name: "Jane", photoUrl: null },
        ],
        2,
      ).map((s) => s.kind),
    ).toEqual(["member", "member", "placeholder"]);
    expect(
      teamHomeAvatarSlots(
        [
          { agentId: "a1", name: "A", photoUrl: null },
          { agentId: "a2", name: "B", photoUrl: null },
          { agentId: "a3", name: "C", photoUrl: null },
        ],
        3,
      ).map((s) => s.kind),
    ).toEqual(["member", "member", "member"]);
    const overflow = teamHomeAvatarSlots(
      [
        { agentId: "a1", name: "A", photoUrl: null },
        { agentId: "a2", name: "B", photoUrl: null },
        { agentId: "a3", name: "C", photoUrl: null },
      ],
      5,
    );
    expect(overflow.map((s) => s.kind)).toEqual([
      "member",
      "member",
      "member",
      "overflow",
    ]);
    expect(overflow[3]).toEqual({ kind: "overflow", extra: 2 });
    expect(agentInitials("Martin Mwiti")).toBe("MM");
    expect(agentInitials("Jane")).toBe("JA");
    expect(agentInitials(null)).toBeNull();
  });
});
