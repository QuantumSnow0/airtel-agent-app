import { describe, expect, it, beforeEach } from "vitest";
import {
  canPresentIncomingPopup,
  resetIncomingPopupCoordinatorForTests,
  setIncomingPopupActive,
} from "../lib/dispatch/incomingPopupCoordinator";
import { eventFromAgentNotification } from "../lib/installer/agentActivity";
import {
  countInstallerHomeLeads,
  type InstallerHomeLeadRow,
} from "../lib/installer/installerHomeStats";
import { canRequestTeamLeadHandover, handoverPreviewHasCustomerPii, mergeHandoverIntoQueue, parseHandoverRow } from "../lib/installer/teamLeadHandover";
import { inboundLeadToHomeActivities } from "../lib/services/homeActivityMapping";

const BONFACE = "f700b74d-ac1e-4033-85d0-840df1087698";
const MARTIN = "965fa42e-bfaf-4f0b-824d-e0042e1348c4";
const OTHER = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

const teamLead: InstallerHomeLeadRow = {
  id: "lead-1",
  source: "agent_own",
  status: "assigned",
  created_at: "2026-11-20T08:09:12.479Z",
  installed_at: null,
  assigned_agent_id: BONFACE,
  submitted_by_agent_id: MARTIN,
  attributed_agent_id: MARTIN,
  responsible_installer_id: BONFACE,
  metadata: { teamRouting: { mode: "direct_assign" } },
};

describe("handover authorization helpers", () => {
  it("lets only the current handler request a handover", () => {
    expect(
      canRequestTeamLeadHandover({
        isCurrentHandler: true,
        isOriginatingAgent: false,
        isTeamDirect: true,
        leadStatus: "assigned",
        pendingHandover: false,
      }).enabled,
    ).toBe(true);
    expect(
      canRequestTeamLeadHandover({
        isCurrentHandler: false,
        isOriginatingAgent: true,
        isTeamDirect: true,
        leadStatus: "assigned",
        pendingHandover: false,
      }).enabled,
    ).toBe(false);
  });

  it("blocks installed leads and pending duplicate requests", () => {
    expect(
      canRequestTeamLeadHandover({
        isCurrentHandler: true,
        isOriginatingAgent: false,
        isTeamDirect: true,
        leadStatus: "installed",
        pendingHandover: false,
      }).enabled,
    ).toBe(false);
    expect(
      canRequestTeamLeadHandover({
        isCurrentHandler: true,
        isOriginatingAgent: false,
        isTeamDirect: true,
        leadStatus: "pending_install",
        pendingHandover: true,
      }).enabled,
    ).toBe(false);
    expect(
      canRequestTeamLeadHandover({
        isCurrentHandler: true,
        isOriginatingAgent: false,
        isTeamDirect: true,
        leadStatus: "pending_install",
        pendingHandover: false,
      }).enabled,
    ).toBe(true);
  });
});

describe("handover preview and queue", () => {
  it("keeps customer PII out of the recipient preview", () => {
    expect(
      handoverPreviewHasCustomerPii({
        town: "Meru",
        packageLabel: "Airtel 5G",
        fromInstallerName: "Bonface",
        reason: "Too far",
      }),
    ).toBe(false);
  });

  it("drops resolved rows from the incoming queue", () => {
    const pending = parseHandoverRow({
      id: "h1",
      lead_id: "lead-1",
      from_installer_id: BONFACE,
      to_installer_id: OTHER,
      reason: "Coverage",
      status: "pending",
      preview_payload: { town: "Meru" },
      expires_at: "2026-11-21T00:00:00.000Z",
      requested_at: "2026-11-20T12:00:00.000Z",
    });
    expect(pending).not.toBeNull();
    const after = mergeHandoverIntoQueue([pending!], {
      ...pending!,
      status: "accepted",
    });
    expect(after).toHaveLength(0);
  });
});

describe("attribution and dashboard after transfer", () => {
  it("moves Agent Leads to the receiving installer without rewriting origin", () => {
    const transferred: InstallerHomeLeadRow = {
      ...teamLead,
      assigned_agent_id: OTHER,
    };
    expect(countInstallerHomeLeads([teamLead], BONFACE)).toEqual({
      myLeads: 0,
      agentLeads: 1,
    });
    expect(countInstallerHomeLeads([transferred], BONFACE)).toEqual({
      myLeads: 0,
      agentLeads: 0,
    });
    expect(countInstallerHomeLeads([transferred], OTHER)).toEqual({
      myLeads: 0,
      agentLeads: 1,
    });
    expect(transferred.attributed_agent_id).toBe(MARTIN);
    expect(transferred.submitted_by_agent_id).toBe(MARTIN);
    expect(transferred.responsible_installer_id).toBe(BONFACE);
  });

  it("does not treat a handover as a pool Lead accepted event", () => {
    const events = inboundLeadToHomeActivities({
      id: "lead-1",
      customer_name: "Grace Wanjiku",
      status: "assigned",
      product: "airtel",
      source: "agent_own",
      created_at: "2026-11-20T08:09:12.479Z",
      accepted_at: "2026-11-20T08:09:12.479Z",
      submitted_by_agent_id: MARTIN,
      attributed_agent_id: MARTIN,
      responsible_installer_id: BONFACE,
      assigned_agent_id: OTHER,
      metadata: { teamRouting: { mode: "direct_assign" } },
    });
    expect(events[0]?.title).toBe("New team lead");
  });
});

describe("notifications and popup isolation", () => {
  beforeEach(() => {
    resetIncomingPopupCoordinatorForTests();
  });

  it("maps accepted handover notifications into agent activity", () => {
    const event = eventFromAgentNotification({
      id: "n1",
      type: "TEAM_LEAD_HANDOVER_ACCEPTED",
      title: "Installer reassigned",
      message: "Jane is now handling your customer.",
      isRead: false,
      createdAt: "2026-11-20T12:00:00.000Z",
      relatedId: "lead-1",
      metadata: { leadId: "lead-1", handoverId: "h1" },
    });
    expect(event?.kind).toBe("installer_reassigned");
    expect(event?.href).toBe("/lead/lead-1");
  });

  it("does not invent activity from the recipient request popup type", () => {
    expect(
      eventFromAgentNotification({
        id: "n2",
        type: "TEAM_LEAD_HANDOVER_REQUESTED",
        title: "Installation handover",
        message: "Take over",
        isRead: false,
        createdAt: "2026-11-20T12:00:00.000Z",
        relatedId: "h1",
        metadata: { handoverId: "h1", leadId: "lead-1" },
      }),
    ).toBeNull();
  });

  it("does not let a handover steal a competitive offer or team-lead popup", () => {
    setIncomingPopupActive("lead_offer", true);
    expect(canPresentIncomingPopup("team_handover")).toBe(false);
    setIncomingPopupActive("lead_offer", false);
    setIncomingPopupActive("team_lead", true);
    expect(canPresentIncomingPopup("team_handover")).toBe(false);
    expect(canPresentIncomingPopup("lead_offer")).toBe(true);
  });
});
