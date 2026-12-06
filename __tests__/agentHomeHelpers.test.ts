import { describe, expect, it } from "vitest";
import {
  agentLeadProductLabel,
  agentLeadStatusBadge,
  cleanAgentGreeting,
  countAgentLeadStats,
  isPendingInstallStatus,
  resolveAgentInstallerChatTarget,
} from "../lib/installer/agentHomeHelpers";

describe("agentHomeHelpers", () => {
  it("cleans greeting emoji", () => {
    expect(cleanAgentGreeting("Good evening 👋,")).toBe("Good evening");
    expect(cleanAgentGreeting("Hello,")).toBe("Hello");
  });

  it("maps lead status badges", () => {
    expect(agentLeadStatusBadge("pending_dispatch")).toEqual({
      label: "New",
      tone: "new",
    });
    expect(agentLeadStatusBadge("assigned")).toEqual({
      label: "Follow-up",
      tone: "follow_up",
    });
    expect(agentLeadStatusBadge("pending_install")).toEqual({
      label: "Scheduled",
      tone: "scheduled",
    });
    expect(agentLeadStatusBadge("installed").tone).toBe("installed");
  });

  it("labels products", () => {
    expect(agentLeadProductLabel("airtel")).toBe("Airtel 5G");
    expect(agentLeadProductLabel("safaricom")).toBe("Safaricom 5G");
  });

  it("counts real lead stats for the current month installs", () => {
    const now = new Date("2026-11-19T12:00:00.000Z");
    const stats = countAgentLeadStats(
      [
        { status: "pending_dispatch", created_at: "2026-11-19T10:00:00.000Z" },
        { status: "assigned", created_at: "2026-11-18T10:00:00.000Z" },
        {
          status: "installed",
          installed_at: "2026-11-05T10:00:00.000Z",
          created_at: "2026-10-01T10:00:00.000Z",
        },
        {
          status: "installed",
          installed_at: "2026-10-05T10:00:00.000Z",
          created_at: "2026-09-01T10:00:00.000Z",
        },
        { status: "pending_install", created_at: "2026-11-10T10:00:00.000Z" },
      ],
      now,
    );

    expect(stats.myLeads).toBe(5);
    expect(stats.newLeads).toBe(1);
    expect(stats.pendingInstalls).toBe(2);
    expect(stats.successfulInstalls).toBe(1);
    expect(isPendingInstallStatus("kyc_completed")).toBe(true);
  });

  it("opens Team Chat with the assigned installer and skips users without one", () => {
    expect(resolveAgentInstallerChatTarget({ installerId: null })).toBeNull();
    expect(
      resolveAgentInstallerChatTarget({
        installerId: "  ",
        conversationId: "conv-1",
      }),
    ).toBeNull();
    expect(
      resolveAgentInstallerChatTarget({
        installerId: "installer-1",
        conversationId: "conv-1",
      }),
    ).toEqual({ peerId: "installer-1", conversationId: "conv-1" });
    expect(
      resolveAgentInstallerChatTarget({
        installerId: "installer-1",
        conversationId: null,
      }),
    ).toEqual({ peerId: "installer-1", conversationId: null });
  });
});
