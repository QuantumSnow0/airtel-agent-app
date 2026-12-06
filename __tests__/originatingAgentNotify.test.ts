import { describe, expect, it } from "vitest";
import {
  applySerializedOutcome,
  buildOperationalStatusNotification,
  operationalNotificationKey,
  operationalOriginatorNotificationCopy,
  originatingAgentRecipient,
} from "../../admin-dashboard/supabase/functions/_shared/dispatch/lead-operational-outcome";
import { eventFromAgentNotification } from "../lib/installer/agentActivity";
import {
  availableInstallerStatusActions,
} from "../lib/installer/leadOperationalStatus";
import { teamLeadActionAvailability } from "../lib/installer/teamLeadClassification";
import { statusUpdateLeadHref } from "../lib/notifications/statusUpdateLeadHref";

const BONFACE = "f700b74d-ac1e-4033-85d0-840df1087698";
const MARTIN = "965fa42e-bfaf-4f0b-824d-e0042e1348c4";
const OTHER_AGENT = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const LEAD = "lead-grace";

function row(kind: "contacted" | "follow_up" | "unsuccessful" | "installed") {
  return buildOperationalStatusNotification({
    actorId: BONFACE,
    attributedAgentId: MARTIN,
    submittedByAgentId: MARTIN,
    leadId: LEAD,
    product: "airtel",
    kind,
    outcomeKey: operationalNotificationKey(
      kind === "contacted" ? "kyc_completed" : kind,
      "2026-11-23T12:00:00.000Z",
    ),
    shouldNotify: true,
  });
}

describe("originating agent recipient", () => {
  it("prefers attributed_agent_id and ignores current team membership", () => {
    expect(
      originatingAgentRecipient({
        attributedAgentId: MARTIN,
        submittedByAgentId: OTHER_AGENT,
        actorId: BONFACE,
      }),
    ).toBe(MARTIN);
    expect(
      originatingAgentRecipient({
        attributedAgentId: MARTIN,
        submittedByAgentId: MARTIN,
        actorId: BONFACE,
      }),
    ).toBe(MARTIN);
  });

  it("does not notify the installer for their own lead", () => {
    expect(
      originatingAgentRecipient({
        attributedAgentId: BONFACE,
        submittedByAgentId: BONFACE,
        actorId: BONFACE,
      }),
    ).toBeNull();
  });
});

describe("operational status notifications", () => {
  it("creates one Contacted notification for the originating agent", () => {
    const notice = row("contacted");
    expect(notice?.agent_id).toBe(MARTIN);
    expect(notice?.type).toBe("LEAD_SUBMITTED_STATUS");
    expect(notice?.title).toBe("Customer contacted");
    expect(notice?.message).toBe("Your customer has been contacted.");
    expect(JSON.stringify(notice)).not.toMatch(/07\d{8}|@|Meru|RPC|inbound/i);
  });

  it("creates one Follow Up notification", () => {
    expect(row("follow_up")?.message).toBe("Your customer needs follow-up.");
  });

  it("keeps custom notes out of the Android push payload", () => {
    const notice = buildOperationalStatusNotification({
      actorId: BONFACE,
      attributedAgentId: MARTIN,
      submittedByAgentId: MARTIN,
      leadId: LEAD,
      product: "airtel",
      kind: "follow_up",
      outcomeKey: "follow_up:1",
      shouldNotify: true,
      reasonId: "other",
      reasonLabel: "Other",
      hasCustomNote: true,
    });
    const blob = JSON.stringify(notice);
    expect(blob).not.toMatch(/Customer already received/i);
    expect(blob).not.toMatch(/07\d{8}/);
    expect(notice?.message).toBe("Your customer needs follow-up.");
    expect(notice?.metadata.hasCustomNote).toBe(true);
    expect(notice?.metadata.reasonId).toBe("other");
    expect(notice?.metadata.reasonLabel).toBeUndefined();
  });

  it("includes catalog follow-up reasons in stored copy without customer PII", () => {
    const notice = buildOperationalStatusNotification({
      actorId: BONFACE,
      attributedAgentId: MARTIN,
      submittedByAgentId: MARTIN,
      leadId: LEAD,
      product: "airtel",
      kind: "follow_up",
      outcomeKey: "follow_up:2",
      shouldNotify: true,
      reasonId: "no_answer",
      reasonLabel: "No Answer",
    });
    expect(notice?.message).toBe("Your customer needs follow-up (No Answer).");
    expect(JSON.stringify(notice)).not.toMatch(/0712|@|national.?id/i);
    expect(JSON.stringify(notice)).not.toContain("notes");
  });

  it("creates one Unsuccessful notification", () => {
    expect(row("unsuccessful")?.message).toBe("Installation could not proceed.");
  });

  it("creates one Installed notification that is not payment approval", () => {
    const notice = row("installed");
    expect(notice?.title).toBe("Installation complete");
    expect(notice?.message).toMatch(/marked complete/i);
    expect(notice?.message).toMatch(/payment is confirmed separately/i);
  });

  it("does not notify for Safaricom leads", () => {
    expect(
      buildOperationalStatusNotification({
        actorId: BONFACE,
        attributedAgentId: MARTIN,
        submittedByAgentId: MARTIN,
        leadId: LEAD,
        product: "safaricom",
        kind: "installed",
        outcomeKey: operationalNotificationKey("installed", "2026-11-23T12:00:00.000Z"),
        shouldNotify: true,
      }),
    ).toBeNull();
    expect(
      buildOperationalStatusNotification({
        actorId: BONFACE,
        attributedAgentId: MARTIN,
        submittedByAgentId: MARTIN,
        leadId: LEAD,
        kind: "contacted",
        outcomeKey: operationalNotificationKey("kyc_completed", "2026-11-23T12:00:00.000Z"),
        shouldNotify: true,
      }),
    ).toBeNull();
  });

  it("skips unauthorized or uncommitted actions", () => {
    expect(
      buildOperationalStatusNotification({
        actorId: BONFACE,
        attributedAgentId: MARTIN,
        submittedByAgentId: MARTIN,
        leadId: LEAD,
        product: "airtel",
        kind: "follow_up",
        outcomeKey: "follow_up:1",
        shouldNotify: false,
      }),
    ).toBeNull();
    const denied = applySerializedOutcome(
      {
        assignedAgentId: BONFACE,
        attributedAgentId: MARTIN,
        submittedByAgentId: MARTIN,
        responsibleInstallerId: BONFACE,
        status: "assigned",
        callbackAt: null,
        source: "agent_own",
        metadata: { teamRouting: { mode: "direct_assign" } },
      },
      {
        kind: "unsuccessful",
        actorId: MARTIN,
        reasonId: "not_interested",
        notes: "",
        now: "2026-11-23T12:00:00.000Z",
        enabled: true,
      },
    );
    expect(denied.committed).toBe(false);
    expect(denied.notify).toBe(false);
    expect(
      buildOperationalStatusNotification({
        actorId: MARTIN,
        attributedAgentId: MARTIN,
        submittedByAgentId: MARTIN,
        leadId: LEAD,
        product: "airtel",
        kind: "unsuccessful",
        outcomeKey: denied.outcomeKey,
        shouldNotify: denied.notify,
      }),
    ).toBeNull();
  });

  it("reuses the same outcomeKey for identical retries", () => {
    const first = row("follow_up");
    const retry = row("follow_up");
    expect(first?.metadata.outcomeKey).toBe(retry?.metadata.outcomeKey);
    expect(first?.metadata.outcomeKey).toBe(
      operationalNotificationKey("follow_up", "2026-11-23T12:00:00.000Z"),
    );
  });

  it("uses a distinct outcomeKey per status", () => {
    const keys = ["contacted", "follow_up", "unsuccessful", "installed"].map(
      (kind) => row(kind as "contacted" | "follow_up" | "unsuccessful" | "installed")
        ?.metadata.outcomeKey,
    );
    expect(new Set(keys).size).toBe(4);
  });
});

describe("tap routing and activity", () => {
  it("keeps Safaricom out of the installer status sheet", () => {
    expect(
      availableInstallerStatusActions({
        operational: "assigned",
        hasContacted: true,
        isCurrentHandler: true,
        product: "safaricom",
      }),
    ).toEqual([]);
    expect(
      teamLeadActionAvailability({
        hasPhone: true,
        hasMapPin: true,
        isTerminal: false,
        hasCalled: true,
        hasContacted: true,
        canSubmitInstall: true,
        product: "safaricom",
      }).updateStatus.enabled,
    ).toBe(false);
    expect(
      availableInstallerStatusActions({
        operational: "contacted",
        hasContacted: true,
        isCurrentHandler: true,
        product: "airtel",
      }),
    ).toContain("installed");
  });

  it("opens Lead Details for operational status notifications", () => {
    expect(statusUpdateLeadHref(LEAD, { leadId: LEAD })).toBe(`/lead/${LEAD}`);
    expect(statusUpdateLeadHref(undefined, { leadId: LEAD })).toBe(`/lead/${LEAD}`);
  });

  it("does not turn the status notification into a second Activity event", () => {
    expect(
      eventFromAgentNotification({
        id: "n-status",
        type: "LEAD_SUBMITTED_STATUS",
        title: operationalOriginatorNotificationCopy("contacted").title,
        message: operationalOriginatorNotificationCopy("contacted").message,
        isRead: false,
        createdAt: "2026-11-23T12:00:00.000Z",
        relatedId: LEAD,
        metadata: { kind: "operational_status", leadId: LEAD },
      }),
    ).toBeNull();
  });
});
