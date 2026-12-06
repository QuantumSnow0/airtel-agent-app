import { describe, expect, it } from "vitest";
import {
  agentWorkflowBucket,
  agentWorkflowLocationLabel,
  countAgentWorkflowMetrics,
  filterAgentWorkflowLeads,
  matchesAgentLeadSearch,
} from "../lib/installer/agentLeadsPresentation";
import {
  formatClockTime,
  formatTeamLeadVisit,
  teamLeadPackageLine,
  teamLeadPlanLine,
  teamLeadProgressCaption,
} from "../lib/installer/teamLeadDetailsPresentation";
import type { InboundLead } from "../lib/dispatch/types";

function lead(partial: Partial<InboundLead> = {}): InboundLead {
  return {
    id: "1",
    created_at: "2026-11-18T07:24:00.000Z",
    updated_at: "2026-11-18T07:32:00.000Z",
    source: "agent_own",
    product: "airtel",
    status: "assigned",
    county: "Nairobi",
    installation_town: "Westlands",
    installation_area: "Kangemi",
    delivery_landmark: "Kangemi High School",
    customer_name: "Grace Wanjiku",
    primary_phone: "0724832556",
    alternate_phone: null,
    email: "grace@gmail.com",
    preferred_package: "premium",
    plan_label: null,
    plan_group: null,
    visit_date: "2026-11-21",
    visit_time: "11:00",
    national_id: null,
    date_of_birth: null,
    assigned_agent_id: "installer-1",
    submitted_by_agent_id: "agent-1",
    responsible_installer_id: "installer-1",
    attributed_agent_id: "agent-1",
    accepted_at: "2026-11-18T07:32:00.000Z",
    call_initiated_at: null,
    contact_verified_at: null,
    contact_verified_phone: null,
    contact_verification_method: null,
    kyc_started_at: null,
    kyc_completed_at: null,
    installed_at: null,
    kyc_outcome: null,
    airtel_sr_number: null,
    safaricom_imei: null,
    registration_id: null,
    metadata: { teamRouting: { mode: "direct_assign" } },
    ...partial,
  } as InboundLead;
}

describe("agent leads dashboard metrics and cards", () => {
  it("counts total, assigned, in progress and installed from real statuses", () => {
    const metrics = countAgentWorkflowMetrics([
      lead({ status: "assigned" }),
      lead({ id: "2", status: "assigned" }),
      lead({ id: "3", status: "kyc_completed" }),
      lead({ id: "4", status: "installed" }),
    ]);
    expect(metrics).toEqual({
      total: 4,
      assigned: 2,
      inProgress: 1,
      installed: 1,
    });
  });

  it("formats location as area, county", () => {
    expect(agentWorkflowLocationLabel(lead())).toBe("Kangemi, Nairobi");
  });

  it("filters by status and search without mixing installer and customer names", () => {
    const rows = [
      lead(),
      lead({
        id: "2",
        customer_name: "Martin Mwiti",
        status: "installed",
        assigned_agent_id: "installer-2",
      }),
    ];
    const names = new Map([["installer-1", "Bonface Muthuri"]]);
    const assigned = filterAgentWorkflowLeads(
      rows,
      "assigned",
      "",
      names,
      (item) => item.assigned_agent_id,
    );
    expect(assigned.map((r) => r.customer_name)).toEqual(["Grace Wanjiku"]);
    expect(matchesAgentLeadSearch(lead(), "bonface", "Bonface Muthuri")).toBe(
      true,
    );
    expect(agentWorkflowBucket("pending_install")).toBe("in_progress");
    expect(
      agentWorkflowBucket(
        "assigned",
        lead({
          status: "assigned",
          metadata: {
            operationalUnsuccessful: {
              reasonId: "not_interested",
              at: "2026-11-20T11:00:00.000Z",
            },
          },
        }),
      ),
    ).toBe("other");
  });
});

describe("agent lead details presentation", () => {
  it("shows package and speed/plan from real fields", () => {
    expect(teamLeadPackageLine(lead())).toBe("Airtel 5G Premium");
    expect(teamLeadPlanLine(lead())).toBe("Premium");
  });

  it("formats visit time like the approved details screen", () => {
    expect(formatClockTime("11:00")).toBe("11:00 AM");
    expect(formatTeamLeadVisit("2026-11-21", "11:00")).toContain("21 Nov 2026");
    expect(formatTeamLeadVisit("2026-11-21", "11:00")).toContain("11:00 AM");
  });

  it("uses recorded progress captions without inventing extra steps", () => {
    expect(teamLeadProgressCaption("submitted", null)).toBe(
      "You registered this customer.",
    );
    expect(teamLeadProgressCaption("assigned", "Bonface Muthuri")).toBe(
      "Bonface Muthuri is handling the installation.",
    );
  });
});
