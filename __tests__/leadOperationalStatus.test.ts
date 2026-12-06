import { afterEach, describe, expect, it, vi } from "vitest";
import type { InboundLead } from "../lib/dispatch/types";
import { agentTeamLeadActions } from "../lib/installer/teamLeadDetailsPresentation";
import {
  areOperationalOutcomesEnabled,
  availableInstallerStatusActions,
  installerStatusActionEnabled,
  formatOperationalLeadStatus,
  latestOperationalOutcome,
  liveInstallerStatusActions,
  operationalLeadStatus,
  operationalOutcomeAlert,
  operationalOutcomeUpdatedByLabel,
  operationalStatusDetail,
  parseOperationalFollowUp,
  parseRecordedAt,
  statusActionUsesExistingOutcome,
} from "../lib/installer/leadOperationalStatus";
import { teamLeadProgressEvents } from "../lib/installer/teamLeadClassification";
import { formatNotificationDisplay } from "../lib/notifications/presentation";
import { statusUpdateLeadHref } from "../lib/notifications/statusUpdateLeadHref";
import { eventFromAgentNotification } from "../lib/installer/agentActivity";
import { isSensitiveOperationalPushPayload } from "../lib/notifications/operationalStatusInApp";

const BONFACE = "f700b74d-ac1e-4033-85d0-840df1087698";
const MARTIN = "965fa42e-bfaf-4f0b-824d-e0042e1348c4";
const OTHER = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

function lead(partial: Partial<InboundLead> = {}): InboundLead {
  return {
    id: "lead-1",
    created_at: "2026-11-20T08:00:00.000Z",
    updated_at: "2026-11-20T08:00:00.000Z",
    source: "agent_own",
    product: "airtel",
    status: "assigned",
    county: "Meru",
    installation_town: "Meru",
    installation_area: null,
    delivery_landmark: null,
    customer_name: "Grace Wanjiku",
    primary_phone: "0712000000",
    alternate_phone: null,
    email: null,
    preferred_package: "premium",
    plan_label: null,
    plan_group: null,
    visit_date: null,
    visit_time: null,
    national_id: null,
    date_of_birth: null,
    assigned_agent_id: BONFACE,
    submitted_by_agent_id: MARTIN,
    attributed_agent_id: MARTIN,
    responsible_installer_id: BONFACE,
    accepted_at: "2026-11-20T08:00:00.000Z",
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
  };
}

describe("operational status mapping", () => {
  it("maps Assigned → Contacted from kyc_completed without a DB rename", () => {
    expect(operationalLeadStatus(lead())).toBe("assigned");
    expect(
      operationalLeadStatus(
        lead({
          status: "kyc_completed",
          kyc_completed_at: "2026-11-20T09:00:00.000Z",
        }),
      ),
    ).toBe("contacted");
    expect(formatOperationalLeadStatus("kyc_completed")).toBe("Contacted");
  });

  it("maps metadata follow-up while remaining assigned", () => {
    const row = lead({
      status: "kyc_completed",
      kyc_completed_at: "2026-11-20T09:00:00.000Z",
      metadata: {
        teamRouting: { mode: "direct_assign" },
        operationalFollowUp: {
          reasonId: "no_answer",
          reasonLabel: "No Answer",
          callbackAt: "2026-11-21T08:00:00.000Z",
          at: "2026-11-20T10:00:00.000Z",
        },
      },
    });
    expect(operationalLeadStatus(row)).toBe("follow_up");
    expect(operationalStatusDetail(row)).toContain("No Answer");
  });

  it("maps unsuccessful from metadata or lost, not needs_reassignment", () => {
    expect(
      operationalLeadStatus(
        lead({
          metadata: {
            operationalUnsuccessful: {
              reasonId: "not_interested",
              reasonLabel: "Customer Denied / Not Interested",
              at: "2026-11-20T11:00:00.000Z",
            },
          },
        }),
      ),
    ).toBe("unsuccessful");
    expect(operationalLeadStatus(lead({ status: "lost" }))).toBe("unsuccessful");
    expect(operationalLeadStatus(lead({ status: "needs_reassignment" }))).toBe(
      "assigned",
    );
  });

  it("treats Airtel installer-reported installed as Installed, not pending_install", () => {
    expect(
      operationalLeadStatus(
        lead({
          status: "installed",
          installed_at: "2026-11-20T12:00:00.000Z",
          airtel_sr_number: "OID-1",
        }),
      ),
    ).toBe("installed");
    expect(operationalLeadStatus(lead({ status: "pending_install" }))).toBe(
      "install_submitted",
    );
    expect(formatOperationalLeadStatus("pending_install")).toBe(
      "Install submitted",
    );
    expect(
      operationalStatusDetail(lead({ status: "pending_install" })),
    ).toContain("not independently verified");
  });

  it("shows Unsuccessful even when dispatch status remains assigned", () => {
    const row = lead({
      status: "assigned",
      metadata: {
        operationalUnsuccessful: {
          reasonId: "not_interested",
          reasonLabel: "Customer Denied / Not Interested",
          at: "2026-11-20T11:00:00.000Z",
        },
      },
    });
    expect(operationalLeadStatus(row)).toBe("unsuccessful");
    expect(formatOperationalLeadStatus(row)).toBe("Unsuccessful");
  });

  it("parses Postgres follow-up timestamps that Hermes Date.parse rejects", () => {
    const pg = "2026-11-23 15:07:25.614315+00";
    expect(Number.isFinite(Date.parse(pg.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00")))).toBe(
      true,
    );
    expect(parseRecordedAt(pg)).toBe("2026-11-23T15:07:25.614Z");
  });

  it("shows Other custom notes in both installer and agent outcome mapping", () => {
    const row = lead({
      status: "assigned",
      callback_at: "2026-11-24 05:00:00+00",
      metadata: {
        teamRouting: { mode: "direct_assign" },
        operationalFollowUp: {
          reasonId: "other",
          reasonLabel: "Other",
          notes: "Customer already received",
          callbackAt: "2026-11-24T05:00:00+00:00",
          at: "2026-11-23 15:07:25.614315+00",
          byAgentId: BONFACE,
        },
      },
    });
    const outcome = latestOperationalOutcome(row);
    expect(outcome.status).toBe("follow_up");
    expect(outcome.explanation).toBe("Customer already received");
    expect(outcome.compactLine).toContain("Customer already received");
    expect(outcome.compactLine).not.toMatch(/^Other ·/);
    expect(outcome.callbackLabel).toMatch(/24/);
    expect(outcome.updatedAt).toBe("2026-11-23T15:07:25.614Z");
    expect(outcome.updatedById).toBe(BONFACE);
    expect(operationalStatusDetail(row)).toBe(outcome.compactLine);
    expect(
      operationalOutcomeUpdatedByLabel({
        viewer: "installer",
        updatedById: BONFACE,
      }),
    ).toBe("You recorded this update");
    expect(
      operationalOutcomeUpdatedByLabel({
        viewer: "agent",
        updatedById: BONFACE,
        installerId: BONFACE,
        installerName: "Bonface Muthuri",
      }),
    ).toBe("Bonface Muthuri");
    const progress = teamLeadProgressEvents(row);
    expect(progress.filter((e) => e.id === "follow_up")).toHaveLength(1);
    expect(progress.find((e) => e.id === "follow_up")?.detail).toBe(
      "Customer already received",
    );
    expect(progress.find((e) => e.id === "follow_up")?.at).toBe(
      "2026-11-23T15:07:25.614Z",
    );
  });

  it("does not invent a custom note when Other was saved without notes", () => {
    const row = lead({
      metadata: {
        operationalFollowUp: {
          reasonId: "other",
          reasonLabel: "Other",
          at: "2026-11-20T10:00:00.000Z",
        },
      },
    });
    const outcome = latestOperationalOutcome(row);
    expect(outcome.explanation).toBe("Other");
    expect(outcome.notes).toBeNull();
    expect(outcome.updatedAtLabel).toBeTruthy();
  });

  it("shows Unsuccessful reason and notes in the shared mapping", () => {
    const row = lead({
      metadata: {
        operationalUnsuccessful: {
          reasonId: "not_interested",
          reasonLabel: "Customer Denied / Not Interested",
          notes: "Asked not to be called again",
          at: "2026-11-20T11:00:00.000Z",
          byAgentId: BONFACE,
        },
      },
    });
    const outcome = latestOperationalOutcome(row);
    expect(outcome.explanation).toBe("Customer Denied / Not Interested");
    expect(outcome.notes).toBe("Asked not to be called again");
    expect(outcome.rows.some((r) => r.value === "Asked not to be called again")).toBe(
      true,
    );
  });

  it("enriches in-app status notifications from the lead without putting notes in push", () => {
    const row = lead({
      metadata: {
        operationalFollowUp: {
          reasonId: "other",
          reasonLabel: "Other",
          notes: "Customer already received",
          callbackAt: "2026-11-24T05:00:00.000Z",
          at: "2026-11-23T15:07:25.000Z",
          byAgentId: BONFACE,
        },
      },
    });
    const notification = {
      id: "n1",
      type: "LEAD_SUBMITTED_STATUS" as const,
      title: "Follow-up needed",
      message: "Your customer needs follow-up.",
      isRead: false,
      createdAt: "2026-11-23T15:07:25.000Z",
      relatedId: row.id,
      metadata: {
        kind: "operational_status",
        leadId: row.id,
        statusKind: "follow_up",
        outcomeKey: "follow_up:1",
      },
    };
    const display = formatNotificationDisplay(notification, { relatedLead: row });
    expect(display.title).toBe("Follow Up");
    expect(display.subtitle).toBe("Grace Wanjiku");
    expect(display.message).toContain("Customer already received");
    expect(statusUpdateLeadHref(notification.relatedId, notification.metadata)).toBe(
      `/lead/${row.id}`,
    );
    expect(
      eventFromAgentNotification({
        id: notification.id,
        type: notification.type,
        title: notification.title,
        message: notification.message,
        isRead: false,
        createdAt: notification.createdAt,
        relatedId: row.id,
        metadata: notification.metadata,
      }),
    ).toBeNull();
    expect(
      isSensitiveOperationalPushPayload({
        title: notification.title,
        message: notification.message,
        metadata: notification.metadata,
      }),
    ).toBe(false);
  });

  it("clears Follow Up after Contacted writes clearedAt", () => {
    const row = lead({
      status: "kyc_completed",
      kyc_completed_at: "2026-11-20T12:00:00.000Z",
      metadata: {
        operationalFollowUp: {
          reasonId: "no_answer",
          at: "2026-11-20T10:00:00.000Z",
          clearedAt: "2026-11-20T12:00:00.000Z",
          clearedReason: "contacted",
        },
      },
    });
    expect(parseOperationalFollowUp(row)).toBeNull();
    expect(operationalLeadStatus(row)).toBe("contacted");
    expect(latestOperationalOutcome(row).status).toBe("contacted");
    expect(latestOperationalOutcome(row).compactLine).toBeNull();
    expect(latestOperationalOutcome(row).explanation).toBeNull();
  });
});

describe("installer status actions", () => {
  it("lists Installed on Assigned but requires Contacted before it is enabled", () => {
    expect(
      availableInstallerStatusActions({
        operational: "assigned",
        hasContacted: false,
        isCurrentHandler: true,
      }),
    ).toEqual(["contacted", "follow_up", "unsuccessful", "installed"]);
    expect(
      installerStatusActionEnabled({
        action: "installed",
        hasContacted: false,
        operational: "assigned",
      }),
    ).toMatchObject({
      enabled: false,
      hint: "Mark as Contacted first, then record the installation.",
    });
  });

  it("allows Contacted → Follow Up and Installed", () => {
    expect(
      availableInstallerStatusActions({
        operational: "contacted",
        hasContacted: true,
        isCurrentHandler: true,
      }),
    ).toEqual(["follow_up", "unsuccessful", "installed"]);
    expect(
      installerStatusActionEnabled({
        action: "installed",
        hasContacted: true,
        operational: "contacted",
      }).enabled,
    ).toBe(true);
  });

  it("allows Follow Up → Contacted", () => {
    expect(
      availableInstallerStatusActions({
        operational: "follow_up",
        hasContacted: true,
        isCurrentHandler: true,
      }),
    ).toContain("contacted");
  });

  it("rejects unauthorized installer and originating agent", () => {
    expect(
      availableInstallerStatusActions({
        operational: "assigned",
        hasContacted: false,
        isCurrentHandler: false,
      }),
    ).toEqual([]);
    expect(
      agentTeamLeadActions({
        hasCustomerPhone: true,
        hasMapPin: true,
        hasInstallerPhone: true,
      }).updateStatus,
    ).toBe(false);
    expect(lead({ assigned_agent_id: OTHER }).assigned_agent_id).not.toBe(
      BONFACE,
    );
  });

  it("uses live lead-outcome only for Contacted and Installed until outcomes deploy", () => {
    expect(statusActionUsesExistingOutcome("contacted")).toBe(true);
    expect(statusActionUsesExistingOutcome("installed")).toBe(true);
    expect(statusActionUsesExistingOutcome("follow_up")).toBe(false);
    expect(statusActionUsesExistingOutcome("unsuccessful")).toBe(false);
  });

  it("does not offer installer reopen of Unsuccessful", () => {
    expect(
      availableInstallerStatusActions({
        operational: "unsuccessful",
        hasContacted: true,
        isCurrentHandler: true,
      }),
    ).toEqual([]);
  });
});

describe("Bonface pilot UI visibility", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("enables Follow Up and Unsuccessful for Bonface only when his UUID is allowlisted", () => {
    vi.stubEnv("EXPO_PUBLIC_LEAD_OPERATIONAL_OUTCOMES", "");
    vi.stubEnv(
      "EXPO_PUBLIC_LEAD_OPERATIONAL_OUTCOMES_PILOT_INSTALLER_IDS",
      BONFACE,
    );
    expect(areOperationalOutcomesEnabled(BONFACE)).toBe(true);
    expect(areOperationalOutcomesEnabled(MARTIN)).toBe(false);
    expect(areOperationalOutcomesEnabled(OTHER)).toBe(false);
    expect(
      liveInstallerStatusActions({
        operational: "assigned",
        hasContacted: false,
        isCurrentHandler: true,
        installerId: BONFACE,
      }),
    ).toEqual(["contacted", "follow_up", "unsuccessful"]);
    expect(
      liveInstallerStatusActions({
        operational: "assigned",
        hasContacted: false,
        isCurrentHandler: true,
        installerId: OTHER,
      }),
    ).toEqual(["contacted"]);
    expect(statusActionUsesExistingOutcome("installed", OTHER)).toBe(true);
  });

  it("does not treat env-var existence, false, or wildcards as authorization", () => {
    vi.stubEnv("EXPO_PUBLIC_LEAD_OPERATIONAL_OUTCOMES", "false");
    vi.stubEnv(
      "EXPO_PUBLIC_LEAD_OPERATIONAL_OUTCOMES_PILOT_INSTALLER_IDS",
      "*,all,true",
    );
    expect(areOperationalOutcomesEnabled(BONFACE)).toBe(false);
    vi.stubEnv("EXPO_PUBLIC_LEAD_OPERATIONAL_OUTCOMES", "1");
    expect(areOperationalOutcomesEnabled(BONFACE)).toBe(false);
    vi.stubEnv("EXPO_PUBLIC_LEAD_OPERATIONAL_OUTCOMES", "yes");
    expect(areOperationalOutcomesEnabled()).toBe(false);
  });

  it("keeps Martin agent updateStatus off even with the pilot app build", () => {
    vi.stubEnv(
      "EXPO_PUBLIC_LEAD_OPERATIONAL_OUTCOMES_PILOT_INSTALLER_IDS",
      BONFACE,
    );
    expect(
      agentTeamLeadActions({
        hasCustomerPhone: true,
        hasMapPin: true,
        hasInstallerPhone: true,
      }).updateStatus,
    ).toBe(false);
    expect(
      liveInstallerStatusActions({
        operational: "assigned",
        hasContacted: false,
        isCurrentHandler: false,
        installerId: MARTIN,
      }),
    ).toEqual([]);
  });

  it("maps unauthorized, unavailable, and conflict errors for the installer", () => {
    expect(
      operationalOutcomeAlert({
        statusCode: 403,
        error: "Follow Up and Unsuccessful are not enabled for this installer",
      }).title,
    ).toBe("Not allowed");
    expect(
      operationalOutcomeAlert({
        statusCode: 503,
        error: "Follow Up and Unsuccessful are not enabled yet",
      }).title,
    ).toBe("Not available");
    expect(
      operationalOutcomeAlert({
        statusCode: 409,
        error: "Lead changed, retry",
      }).title,
    ).toBe("Could not update");
  });
});
