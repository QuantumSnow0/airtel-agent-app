import { describe, expect, it, beforeEach } from "vitest";
import {
  canPresentIncomingPopup,
  getActiveIncomingPopup,
  resetIncomingPopupCoordinatorForTests,
  setIncomingPopupActive,
} from "../lib/dispatch/incomingPopupCoordinator";
import {
  extractTeamLeadIdFromPushData,
  isTeamLeadAssignedNotificationData,
  shouldPlayTeamLeadInAppSound,
} from "../lib/dispatch/teamLeadBridge";
import {
  canInstallerAccessAssignedLead,
  filterTeamLeadQueue,
  isEligibleForTeamLeadPopup,
  mergeTeamLeadIntoQueue,
} from "../lib/installer/teamLeadQueue";
import { mapInboundLeadToTeamPopup } from "../lib/installer/teamLeadMapping";
import type { InboundLead } from "../lib/dispatch/types";

const installerId = "f700b74d-ac1e-4033-85d0-840df1087698";
const agentId = "965fa42e-bfaf-4f0b-824d-e0042e1348c4";

function lead(partial: Partial<InboundLead> = {}): InboundLead {
  return {
    id: "lead-1",
    created_at: "2026-11-20T07:00:00.000Z",
    updated_at: "2026-11-20T07:00:00.000Z",
    source: "agent_own",
    product: "airtel",
    status: "assigned",
    county: "Nairobi",
    installation_town: "Westlands",
    installation_area: "Parklands",
    delivery_landmark: "Sarit Centre",
    customer_name: "Jane Customer",
    primary_phone: "0712345678",
    alternate_phone: null,
    email: null,
    preferred_package: "5G 30 Mbps",
    plan_label: null,
    plan_group: null,
    visit_date: "2026-11-21",
    visit_time: "10:00",
    national_id: null,
    date_of_birth: null,
    assigned_agent_id: installerId,
    submitted_by_agent_id: agentId,
    responsible_installer_id: installerId,
    attributed_agent_id: agentId,
    accepted_at: "2026-11-20T07:00:00.000Z",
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
    metadata: {
      googlePlace: {
        placeId: "abc",
        name: "Sarit Centre",
        formattedAddress: "Parklands, Nairobi",
        lat: -1.26,
        lng: 36.8,
      },
      notes: "Call after 10am",
    },
    ...partial,
  };
}

describe("team lead popup eligibility and authorization", () => {
  it("shows only for approved installers", () => {
    expect(
      isEligibleForTeamLeadPopup({ isInstaller: true, status: "approved" }),
    ).toBe(true);
    expect(
      isEligibleForTeamLeadPopup({ isInstaller: false, status: "approved" }),
    ).toBe(false);
    expect(
      isEligibleForTeamLeadPopup({ isInstaller: true, status: "pending" }),
    ).toBe(false);
  });

  it("rejects unauthorized installers", () => {
    expect(
      canInstallerAccessAssignedLead({
        installerId,
        assignedAgentId: installerId,
        responsibleInstallerId: installerId,
      }),
    ).toBe(true);
    expect(
      canInstallerAccessAssignedLead({
        installerId,
        assignedAgentId: agentId,
        responsibleInstallerId: agentId,
      }),
    ).toBe(false);
  });
});

describe("team lead queue", () => {
  it("deduplicates realtime and push delivery of the same lead", () => {
    const once = mergeTeamLeadIntoQueue([], { leadId: "a" });
    const twice = mergeTeamLeadIntoQueue(once, { leadId: "a" });
    expect(twice).toHaveLength(1);
    const queued = mergeTeamLeadIntoQueue(twice, { leadId: "b" });
    expect(queued.map((i) => i.leadId)).toEqual(["a", "b"]);
    expect(
      filterTeamLeadQueue(queued, new Set(["a"])).map((i) => i.leadId),
    ).toEqual(["b"]);
  });
});

describe("team lead push parsing and sound policy", () => {
  it("extracts lead id without requiring customer PII", () => {
    expect(
      extractTeamLeadIdFromPushData({
        type: "LEAD_TEAM_ASSIGNED",
        relatedId: "lead-9",
        metadata: { kind: "team_direct_assign", leadId: "lead-9" },
      }),
    ).toBe("lead-9");
    expect(
      isTeamLeadAssignedNotificationData({ type: "LEAD_TEAM_ASSIGNED" }),
    ).toBe(true);
    expect(
      isTeamLeadAssignedNotificationData({
        type: "LEAD_OFFER",
        kind: "team_direct_assign",
      }),
    ).toBe(true);
    expect(isTeamLeadAssignedNotificationData({ type: "LEAD_OFFER" })).toBe(
      false,
    );
  });

  it("plays in-app sound on realtime/foreground only", () => {
    expect(
      shouldPlayTeamLeadInAppSound({
        appActive: true,
        source: "realtime",
      }),
    ).toBe(true);
    expect(
      shouldPlayTeamLeadInAppSound({
        appActive: true,
        source: "notification-tap",
      }),
    ).toBe(false);
    expect(
      shouldPlayTeamLeadInAppSound({
        appActive: false,
        source: "realtime",
      }),
    ).toBe(false);
    expect(
      shouldPlayTeamLeadInAppSound({
        appActive: true,
        source: "resume",
      }),
    ).toBe(false);
  });
});

describe("incoming popup priority", () => {
  beforeEach(() => {
    resetIncomingPopupCoordinatorForTests();
  });

  it("lets competitive offers outrank team leads", () => {
    setIncomingPopupActive("team_lead", true);
    expect(canPresentIncomingPopup("lead_offer")).toBe(true);
    setIncomingPopupActive("lead_offer", true);
    expect(getActiveIncomingPopup()).toBe("lead_offer");
    expect(canPresentIncomingPopup("team_lead")).toBe(false);
    expect(canPresentIncomingPopup("team_invite")).toBe(false);
    setIncomingPopupActive("lead_offer", false);
    expect(canPresentIncomingPopup("team_lead")).toBe(true);
  });

  it("does not let invites steal an active team lead", () => {
    setIncomingPopupActive("team_lead", true);
    setIncomingPopupActive("team_invite", true);
    expect(getActiveIncomingPopup()).toBe("team_lead");
  });
});

describe("team lead detail mapping", () => {
  it("maps authorized fields including submitter and pin", () => {
    const detail = mapInboundLeadToTeamPopup(lead(), "Martin Mwiti");
    expect(detail.customerName).toBe("Jane Customer");
    expect(detail.primaryPhone).toBe("0712345678");
    expect(detail.submitter.name).toBe("Martin Mwiti");
    expect(detail.packageLabel).toContain("Mbps");
    expect(detail.notes).toBe("Call after 10am");
    expect(detail.googlePlace?.name).toBe("Sarit Centre");
    expect(detail.status).toBe("assigned");
  });
});
