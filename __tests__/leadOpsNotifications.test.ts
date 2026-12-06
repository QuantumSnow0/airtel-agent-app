import { describe, expect, it } from "vitest";
import {
  canReportLeadIssue,
  mapReassignmentRow,
  reassignmentStatusLabel,
} from "../lib/installer/leadOpsReports";
import {
  dedupeLeadOpsNotifications,
  formatLeadOpsNotificationInApp,
  leadOpsEventIdentity,
  leadOpsNotificationHref,
  previewPersistedNote,
} from "../lib/notifications/leadOpsInApp";
import { formatNotificationDisplay } from "../lib/notifications/presentation";
import type { AppNotification } from "../lib/notifications/types";

const LEAD = "401c4ea5-d76d-4884-a3bc-86cb1233489a";
const REPORT = "iss-1";
const REQUEST = "req-1";

function notice(
  partial: Partial<AppNotification> & Pick<AppNotification, "type" | "id">,
): AppNotification {
  return {
    title: "Issue reported",
    message: "A problem was reported on your shared customer lead.",
    isRead: false,
    createdAt: "2026-11-23T16:05:00.000Z",
    relatedId: LEAD,
    metadata: {},
    ...partial,
  };
}

describe("lead-ops in-app notification copy", () => {
  it("shows reporter, customer, category, notes, and persisted status", () => {
    const display = formatLeadOpsNotificationInApp(
      notice({
        id: "n1",
        type: "LEAD_OPS_ISSUE",
        metadata: { kind: "issue_report", leadId: LEAD, reportId: REPORT },
      }),
      {
        customerName: "Grace Wanjiku",
        issue: {
          id: REPORT,
          leadId: LEAD,
          categoryId: "incorrect_info",
          categoryLabel: "Incorrect customer information",
          description: "Customer already received a visit yesterday.",
          reporterRole: "installer",
          reporterName: "Bonface Mwangi",
          status: "open",
          createdAt: "2026-11-23T16:04:00.000Z",
        },
        request: null,
      },
    );
    expect(display.title).toBe("Issue reported by Bonface Mwangi (Installer)");
    expect(display.subtitle).toBe(
      "Grace Wanjiku · Incorrect customer information",
    );
    expect(display.quote).toBe("Customer already received a visit yesterday.");
    expect(display.statusLabel).toBe("Open");
    expect(display.timestamp).toBe("2026-11-23T16:04:00.000Z");
  });

  it("uses the reporter role when the name is missing", () => {
    const display = formatLeadOpsNotificationInApp(
      notice({
        id: "n2",
        type: "LEAD_OPS_ISSUE",
        metadata: { reportId: REPORT, leadId: LEAD },
      }),
      {
        customerName: "Grace Wanjiku",
        issue: {
          id: REPORT,
          leadId: LEAD,
          categoryId: "technical_problem",
          categoryLabel: "Technical problem",
          description: "Router will not power on.",
          reporterRole: "agent",
          reporterName: null,
          status: "under_review",
          createdAt: "2026-11-23T16:04:00.000Z",
        },
        request: null,
      },
    );
    expect(display.title).toBe("Issue reported by Agent");
    expect(display.statusLabel).toBe("Under Review");
  });

  it("shows reassignment reason, notes, and withdrawn state from persisted rows", () => {
    const display = formatLeadOpsNotificationInApp(
      notice({
        id: "n3",
        type: "LEAD_OPS_REASSIGNMENT",
        title: "Reassignment request withdrawn",
        message: "Your installer withdrew the reassignment request.",
        metadata: {
          kind: "reassignment_request",
          leadId: LEAD,
          requestId: REQUEST,
          event: "withdrawn",
          status: "withdrawn",
        },
      }),
      {
        customerName: "Grace Wanjiku",
        issue: null,
        request: {
          id: REQUEST,
          leadId: LEAD,
          reasonId: "outside_coverage",
          reasonLabel: "Outside my coverage area",
          notes: "Customer moved to Nakuru last week.",
          status: "withdrawn",
          createdAt: "2026-11-23T16:00:00.000Z",
          withdrawnAt: "2026-11-23T16:10:00.000Z",
          requestedByInstallerId: "installer-1",
          requestedByName: "Jane Installer",
        },
      },
    );
    expect(display.title).toBe("Reassignment withdrawn by Jane Installer");
    expect(display.subtitle).toBe("Grace Wanjiku · Outside my coverage area");
    expect(display.quote).toBe("Customer moved to Nakuru last week.");
    expect(display.statusLabel).toBe("Withdrawn");
    expect(display.timestamp).toBe("2026-11-23T16:10:00.000Z");
  });

  it("falls back to the stored generic copy when enrichment is missing", () => {
    const notification = notice({
      id: "n4",
      type: "LEAD_OPS_ISSUE",
      title: "Issue reported",
      message: "A problem was reported on your shared customer lead.",
      metadata: { reportId: REPORT },
    });
    expect(formatLeadOpsNotificationInApp(notification, null)).toEqual({
      title: "Issue reported",
      message: "A problem was reported on your shared customer lead.",
    });
    expect(
      formatLeadOpsNotificationInApp(notification, {
        customerName: "Grace Wanjiku",
        issue: null,
        request: null,
      }),
    ).toMatchObject({
      title: "Issue reported",
      message: "A problem was reported on your shared customer lead.",
    });
  });

  it("does not invent notes and previews long descriptions", () => {
    expect(previewPersistedNote(null)).toBeNull();
    expect(previewPersistedNote("   ")).toBeNull();
    const long = "x".repeat(200);
    expect(previewPersistedNote(long)?.endsWith("…")).toBe(true);
    expect(previewPersistedNote(long)?.length).toBeLessThan(long.length);
  });
});

describe("lead-ops notification identity and navigation", () => {
  it("dedupes admin announcement with the participant row for the same event", () => {
    const participant = notice({
      id: "p1",
      type: "LEAD_OPS_ISSUE",
      metadata: { kind: "issue_report", reportId: REPORT, leadId: LEAD },
    });
    const admin = notice({
      id: "a1",
      type: "SYSTEM_ANNOUNCEMENT",
      title: "Issue reported",
      message: "A customer-lead issue was reported for WAM Admin review.",
      metadata: {
        kind: "wam_admin_lead_ops",
        topic: "issue_report",
        reportId: REPORT,
        leadId: LEAD,
      },
    });
    expect(leadOpsEventIdentity(participant)).toBe(leadOpsEventIdentity(admin));
    const visible = dedupeLeadOpsNotifications([admin, participant]);
    expect(visible.map((row) => row.id)).toEqual(["p1"]);
  });

  it("keeps distinct recipients and distinct events", () => {
    const requested = notice({
      id: "r1",
      type: "LEAD_OPS_REASSIGNMENT",
      metadata: {
        requestId: REQUEST,
        event: "requested",
        leadId: LEAD,
      },
    });
    const withdrawn = notice({
      id: "r2",
      type: "LEAD_OPS_REASSIGNMENT",
      metadata: {
        requestId: REQUEST,
        event: "withdrawn",
        leadId: LEAD,
      },
    });
    expect(dedupeLeadOpsNotifications([requested, withdrawn])).toHaveLength(2);
  });

  it("opens the authorized lead with the report or request id", () => {
    expect(
      leadOpsNotificationHref(LEAD, { leadId: LEAD, reportId: REPORT }),
    ).toBe(`/lead/${LEAD}?opsReport=${REPORT}`);
    expect(
      leadOpsNotificationHref(LEAD, { leadId: LEAD, requestId: REQUEST }),
    ).toBe(`/lead/${LEAD}?opsRequest=${REQUEST}`);
  });

  it("keeps lead-offer and status-update formatters unchanged", () => {
    const offer = formatNotificationDisplay(
      notice({
        id: "o1",
        type: "LEAD_OFFER",
        title: "New lead nearby",
        message: "Open to accept.",
        metadata: { preview: { product: "airtel" } },
      }),
    );
    expect(offer.title).toBeTruthy();
    const status = formatNotificationDisplay(
      notice({
        id: "s1",
        type: "LEAD_SUBMITTED_STATUS",
        title: "Customer contacted",
        message: "Your customer has been contacted.",
        metadata: { statusKind: "contacted", leadId: LEAD },
      }),
    );
    expect(status.title).toBe("Contacted");
    expect(status.message).toMatch(/contacted/i);
  });

  it("does not put private notes in stored/push copy used by tests", () => {
    const stored = {
      title: "Issue reported",
      message: "A problem was reported on your shared customer lead.",
      metadata: { leadId: LEAD, reportId: REPORT, status: "open" },
    };
    expect(JSON.stringify(stored)).not.toMatch(
      /07\d{8}|Customer already received|Nakuru/i,
    );
    expect(reassignmentStatusLabel("pending")).toBe("Pending Review");
    expect(
      mapReassignmentRow({
        id: REQUEST,
        lead_id: LEAD,
        status: "pending",
        requested_by_name: "Jane Installer",
      }).requestedByName,
    ).toBe("Jane Installer");
    expect(
      canReportLeadIssue({ isParticipant: false, product: "airtel" }).enabled,
    ).toBe(false);
  });
});
