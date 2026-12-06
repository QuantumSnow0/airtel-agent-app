import { describe, expect, it } from "vitest";
import {
  currentHandlingInstallerId,
  isTeamDirectAssignedLead,
  originatingAgentId,
  resolveTeamLeadViewerRole,
  teamLeadActionAvailability,
  teamLeadNotes,
} from "../lib/installer/teamLeadClassification";
import type { InboundLead } from "../lib/dispatch/types";

const installerId = "f700b74d-ac1e-4033-85d0-840df1087698";
const agentId = "965fa42e-bfaf-4f0b-824d-e0042e1348c4";

function lead(
  partial: Partial<InboundLead> = {},
): Pick<
  InboundLead,
  | "source"
  | "metadata"
  | "submitted_by_agent_id"
  | "attributed_agent_id"
  | "responsible_installer_id"
  | "assigned_agent_id"
> {
  return {
    source: "agent_own",
    metadata: { teamRouting: { mode: "direct_assign", atomic: true } },
    submitted_by_agent_id: agentId,
    attributed_agent_id: agentId,
    responsible_installer_id: installerId,
    assigned_agent_id: installerId,
    ...partial,
  };
}

describe("isTeamDirectAssignedLead", () => {
  it("classifies explicit direct_assign metadata as a team lead", () => {
    expect(isTeamDirectAssignedLead(lead())).toBe(true);
  });

  it("classifies attribution stamps without metadata as a team lead", () => {
    expect(
      isTeamDirectAssignedLead(
        lead({
          metadata: {},
          attributed_agent_id: agentId,
          responsible_installer_id: installerId,
        }),
      ),
    ).toBe(true);
  });

  it("does not treat pool or website inbound leads as team leads", () => {
    expect(
      isTeamDirectAssignedLead(
        lead({
          source: "airtel5grouter",
          metadata: {},
          submitted_by_agent_id: null,
          attributed_agent_id: null,
          responsible_installer_id: null,
          assigned_agent_id: installerId,
        }),
      ),
    ).toBe(false);
    expect(
      isTeamDirectAssignedLead(
        lead({
          source: "agent_own",
          metadata: {},
          submitted_by_agent_id: agentId,
          attributed_agent_id: null,
          responsible_installer_id: null,
          assigned_agent_id: agentId,
        }),
      ),
    ).toBe(false);
  });
});

describe("team lead actions", () => {
  it("keeps reassign off by default and never routes report-issue through pool release", () => {
    const actions = teamLeadActionAvailability({
      hasPhone: true,
      hasMapPin: true,
      isTerminal: false,
      hasCalled: true,
      hasContacted: false,
      canSubmitInstall: false,
    });
    expect(actions.callCustomer).toBe(true);
    expect(actions.callLaterLocal).toBe(true);
    expect(actions.updateStatus.enabled).toBe(true);
    expect(actions.reassignInstaller.enabled).toBe(false);
    expect(actions.reportIssue.enabled).toBe(true);
    expect(actions.reportIssue.reason).not.toMatch(/inbound pool|RPC/i);
    expect(actions.reassignInstaller.reason).not.toMatch(/backend|RPC/i);
  });

  it("keeps originating agent and handling installer on ID fields", () => {
    expect(originatingAgentId(lead())).toBe(agentId);
    expect(currentHandlingInstallerId(lead())).toBe(installerId);
    expect(
      resolveTeamLeadViewerRole({ viewerId: agentId, lead: lead() }),
    ).toBe("agent");
    expect(
      resolveTeamLeadViewerRole({ viewerId: installerId, lead: lead() }),
    ).toBe("installer");
  });

  it("hides notes when none were submitted", () => {
    expect(teamLeadNotes({ metadata: {} })).toBeNull();
    expect(teamLeadNotes({ metadata: { notes: "Call after 10am" } })).toBe(
      "Call after 10am",
    );
  });
});
