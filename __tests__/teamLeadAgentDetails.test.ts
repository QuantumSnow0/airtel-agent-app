import { describe, expect, it } from "vitest";
import {
  acknowledgeTeamLeadPopup,
  loadTeamLeadPopupAcks,
  resetTeamLeadPopupAckWritesForTests,
  setTeamLeadPopupAckStoreForTests,
} from "../lib/installer/teamLeadPopupAck";
import {
  handlingInstallerLabel,
  profileFromRosterRow,
  submitterAttributionLabel,
} from "../lib/installer/teamLeadAttribution";
import {
  canViewTeamLeadCustomer,
  currentHandlingInstallerId,
  isTeamDirectAssignedLead,
  originatingAgentId,
  resolveTeamLeadViewerRole,
  teamLeadActionAvailability,
  teamLeadNotes,
  teamLeadProgressEvents,
} from "../lib/installer/teamLeadClassification";
import { agentTeamLeadActions } from "../lib/installer/teamLeadDetailsPresentation";
import type { InboundLead } from "../lib/dispatch/types";

const installerId = "f700b74d-ac1e-4033-85d0-840df1087698";
const agentId = "965fa42e-bfaf-4f0b-824d-e0042e1348c4";
const otherInstallerId = "11111111-2222-3333-4444-555555555555";
const strangerId = "99999999-aaaa-bbbb-cccc-dddddddddddd";

function lead(partial: Partial<InboundLead> = {}): InboundLead {
  return {
    id: "lead-grace",
    created_at: "2026-11-19T18:00:00.000Z",
    updated_at: "2026-11-19T18:05:00.000Z",
    source: "agent_own",
    product: "airtel",
    status: "assigned",
    county: "Nairobi",
    installation_town: "Westlands",
    installation_area: "Parklands",
    delivery_landmark: "Sarit Centre",
    customer_name: "Grace Wanjiku",
    primary_phone: "0712345678",
    alternate_phone: null,
    email: "grace@example.com",
    preferred_package: "premium",
    plan_label: "Airtel 5G 30 Mbps",
    plan_group: null,
    visit_date: "2026-11-21",
    visit_time: "10:00",
    national_id: null,
    date_of_birth: null,
    assigned_agent_id: installerId,
    submitted_by_agent_id: agentId,
    responsible_installer_id: installerId,
    attributed_agent_id: agentId,
    accepted_at: "2026-11-19T18:00:30.000Z",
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
      teamRouting: { mode: "direct_assign", atomic: true },
      notes: "Gate code 12",
      googlePlace: { lat: -1.26, lng: 36.8, name: "Sarit Centre" },
    },
    ...partial,
  } as InboundLead;
}

const inboundPool = lead({
  source: "airtel5grouter",
  metadata: {},
  submitted_by_agent_id: null,
  attributed_agent_id: null,
  responsible_installer_id: null,
  assigned_agent_id: installerId,
});

describe("agent-specific team lead details", () => {
  it("lets the originating agent view their submitted team lead", () => {
    const row = lead();
    expect(originatingAgentId(row)).toBe(agentId);
    expect(
      resolveTeamLeadViewerRole({ viewerId: agentId, lead: row }),
    ).toBe("agent");
    expect(canViewTeamLeadCustomer({ viewerId: agentId, lead: row })).toBe(true);
  });

  it("lets the agent contact the customer without installer-only actions", () => {
    const actions = agentTeamLeadActions({
      hasCustomerPhone: true,
      hasMapPin: true,
      hasInstallerPhone: true,
    });
    expect(actions.callCustomer).toBe(true);
    expect(actions.whatsappCustomer).toBe(true);
    expect(actions.openMaps).toBe(true);
    expect(actions.reassignInstaller).toBe(false);
    expect(actions.submitInstall).toBe(false);
    expect(actions.updateStatus).toBe(false);
    expect(actions.releaseToPool).toBe(false);
  });

  it("shows the current handling installer, not a stale original when assignment moved", () => {
    const moved = lead({
      assigned_agent_id: otherInstallerId,
      responsible_installer_id: installerId,
    });
    expect(currentHandlingInstallerId(moved)).toBe(otherInstallerId);
    expect(handlingInstallerLabel("Bonface")).toBe("Bonface");
  });

  it("lets the agent contact the installer when authorized phone data exists", () => {
    const actions = agentTeamLeadActions({
      hasCustomerPhone: true,
      hasMapPin: false,
      hasInstallerPhone: true,
    });
    expect(actions.callInstaller).toBe(true);
    expect(actions.whatsappInstaller).toBe(true);
  });

  it("does not confuse customer, agent, and installer identities", () => {
    const row = lead();
    expect(row.customer_name).toBe("Grace Wanjiku");
    expect(originatingAgentId(row)).toBe(agentId);
    expect(currentHandlingInstallerId(row)).toBe(installerId);
    expect(originatingAgentId(row)).not.toBe(currentHandlingInstallerId(row));
  });
});

describe("installer team lead details remain distinct", () => {
  it("keeps the installer on the approved Team Lead Details role", () => {
    expect(
      resolveTeamLeadViewerRole({ viewerId: installerId, lead: lead() }),
    ).toBe("installer");
    const actions = teamLeadActionAvailability({
      hasPhone: true,
      hasMapPin: true,
      isTerminal: false,
      hasCalled: true,
      hasContacted: false,
      canSubmitInstall: false,
    });
    expect(actions.updateStatus.enabled).toBe(true);
    expect(actions.callLaterLocal).toBe(true);
    expect(actions.reassignInstaller.enabled).toBe(false);
  });

  it("uses a natural submitter fallback instead of a permission error", () => {
    expect(submitterAttributionLabel(null)).toBe("a team agent");
    expect(submitterAttributionLabel("Martin")).toBe("Martin");
  });
});

describe("ordinary inbound and authorization", () => {
  it("does not treat pool inbound leads as team-generated Lead Details", () => {
    expect(isTeamDirectAssignedLead(inboundPool)).toBe(false);
    expect(
      resolveTeamLeadViewerRole({ viewerId: installerId, lead: inboundPool }),
    ).toBe("none");
  });

  it("blocks unauthorized viewers from customer details", () => {
    expect(
      canViewTeamLeadCustomer({ viewerId: strangerId, lead: lead() }),
    ).toBe(false);
  });

  it("resolves historical attribution from lead IDs, not live team membership", () => {
    const afterTransfer = lead();
    expect(originatingAgentId(afterTransfer)).toBe(agentId);
    expect(profileFromRosterRow(agentId, undefined)).toBeNull();
    expect(
      resolveTeamLeadViewerRole({
        viewerId: agentId,
        lead: afterTransfer,
      }),
    ).toBe("agent");
  });

  it("hides missing optional notes and does not invent progress", () => {
    const sparse = lead({
      email: null,
      visit_date: null,
      visit_time: null,
      accepted_at: null,
      metadata: { teamRouting: { mode: "direct_assign" } },
    });
    expect(teamLeadNotes(sparse)).toBeNull();
    const events = teamLeadProgressEvents(sparse);
    expect(events.map((e) => e.id)).toEqual(["submitted"]);
    expect(events.some((e) => e.id === "install_submitted")).toBe(false);
  });

  it("records contacted and verified steps only when timestamps exist", () => {
    const events = teamLeadProgressEvents(
      lead({
        call_initiated_at: "2026-11-19T19:00:00.000Z",
        kyc_completed_at: "2026-11-19T19:10:00.000Z",
        installed_at: "2026-11-20T08:00:00.000Z",
      }),
    );
    expect(events.map((e) => e.id)).toEqual([
      "submitted",
      "assigned",
      "customer_contacted",
      "install_verified",
    ]);
    expect(events.find((e) => e.id === "customer_contacted")?.at).toBe(
      "2026-11-19T19:10:00.000Z",
    );
  });
});

describe("popup acknowledgement is unchanged", () => {
  it("still persists dismiss so acknowledged leads are not replayed", async () => {
    resetTeamLeadPopupAckWritesForTests();
    const map = new Map<string, string>();
    setTeamLeadPopupAckStoreForTests({
      getItem: async (key) => map.get(key) ?? null,
      setItem: async (key, value) => {
        map.set(key, value);
      },
    });
    await acknowledgeTeamLeadPopup(installerId, "lead-grace");
    const acks = await loadTeamLeadPopupAcks(installerId);
    expect(acks.has("lead-grace")).toBe(true);
  });
});
