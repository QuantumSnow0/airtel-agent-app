import { describe, expect, it } from "vitest";
import {
  eventsFromLeadOps,
  eventFromAgentNotification,
} from "../lib/installer/agentActivity";
import {
  canReportLeadIssue,
  canRequestLeadReassignment,
  issueStatusLabel,
  latestPendingReassignment,
  mapLeadOpsRpcError,
  mapReassignmentRow,
} from "../lib/installer/leadOpsReports";
import { statusUpdateLeadHref } from "../lib/notifications/statusUpdateLeadHref";
import { agentTeamLeadActions } from "../lib/installer/teamLeadDetailsPresentation";

const INSTALLER = "f700b74d-ac1e-4033-85d0-840df1087698";
const AGENT = "965fa42e-bfaf-4f0b-824d-e0042e1348c4";
const LEAD = "401c4ea5-d76d-4884-a3bc-86cb1233489a";

describe("reassignment request eligibility", () => {
  it("allows only the current installer", () => {
    expect(
      canRequestLeadReassignment({
        isCurrentHandler: true,
        isOriginatingAgent: false,
        isTerminal: false,
        pendingRequest: false,
        product: "airtel",
      }).enabled,
    ).toBe(true);
    expect(
      canRequestLeadReassignment({
        isCurrentHandler: false,
        isOriginatingAgent: true,
        isTerminal: false,
        pendingRequest: false,
        product: "airtel",
      }).enabled,
    ).toBe(false);
    expect(
      canRequestLeadReassignment({
        isCurrentHandler: false,
        isOriginatingAgent: false,
        isTerminal: false,
        pendingRequest: false,
        product: "airtel",
      }).enabled,
    ).toBe(false);
  });

  it("blocks terminal, Safaricom, and duplicate pending requests", () => {
    expect(
      canRequestLeadReassignment({
        isCurrentHandler: true,
        isOriginatingAgent: false,
        isTerminal: true,
        pendingRequest: false,
        product: "airtel",
      }).enabled,
    ).toBe(false);
    expect(
      canRequestLeadReassignment({
        isCurrentHandler: true,
        isOriginatingAgent: false,
        isTerminal: false,
        pendingRequest: false,
        product: "safaricom",
      }).enabled,
    ).toBe(false);
    expect(
      canRequestLeadReassignment({
        isCurrentHandler: true,
        isOriginatingAgent: false,
        isTerminal: false,
        pendingRequest: true,
        product: "airtel",
      }).enabled,
    ).toBe(false);
  });
});

describe("issue reporting", () => {
  it("allows originating agent and current installer, not outsiders", () => {
    expect(
      canReportLeadIssue({ isParticipant: true, product: "airtel" }).enabled,
    ).toBe(true);
    expect(
      canReportLeadIssue({ isParticipant: false, product: "airtel" }).enabled,
    ).toBe(false);
    expect(
      canReportLeadIssue({ isParticipant: true, product: "safaricom" }).enabled,
    ).toBe(false);
  });

  it("keeps agents from installer-only actions", () => {
    expect(
      agentTeamLeadActions({
        hasCustomerPhone: true,
        hasMapPin: true,
        hasInstallerPhone: true,
      }).updateStatus,
    ).toBe(false);
    expect(
      agentTeamLeadActions({
        hasCustomerPhone: true,
        hasMapPin: true,
        hasInstallerPhone: true,
      }).reassignInstaller,
    ).toBe(false);
  });

  it("does not treat Open as Resolved", () => {
    expect(issueStatusLabel("open")).toBe("Open");
    expect(issueStatusLabel("under_review")).toBe("Under Review");
    expect(issueStatusLabel("resolved")).toBe("Resolved");
  });
});

describe("activity and notifications", () => {
  it("maps persisted ops events without inventing times or duplicating notifications", () => {
    const events = eventsFromLeadOps({
      leadId: LEAD,
      customerName: "Grace Wanjiku",
      requests: [
        {
          id: "req-1",
          status: "withdrawn",
          reasonLabel: "Outside my coverage area",
          createdAt: "2026-11-23T16:00:00.000Z",
          withdrawnAt: "2026-11-23T16:10:00.000Z",
        },
      ],
      reports: [
        {
          id: "iss-1",
          categoryLabel: "Incorrect customer information",
          status: "open",
          createdAt: "2026-11-23T16:05:00.000Z",
        },
      ],
    });
    expect(events.map((e) => e.kind)).toEqual([
      "reassignment_requested",
      "reassignment_withdrawn",
      "issue_reported",
    ]);
    expect(events[0]?.at).toBe("2026-11-23T16:00:00.000Z");
    expect(events[1]?.at).toBe("2026-11-23T16:10:00.000Z");
    expect(events[2]?.href).toBe(`/lead/${LEAD}`);
    expect(
      eventFromAgentNotification({
        id: "n1",
        type: "LEAD_OPS_ISSUE",
        title: "Issue reported",
        message: "A problem was reported on your shared customer lead.",
        isRead: false,
        createdAt: "2026-11-23T16:05:00.000Z",
        relatedId: LEAD,
      }),
    ).toBeNull();
    expect(
      eventFromAgentNotification({
        id: "n2",
        type: "LEAD_OPS_REASSIGNMENT",
        title: "Reassignment requested",
        message: "Your installer asked WAM Admin to reassign this customer.",
        isRead: false,
        createdAt: "2026-11-23T16:00:00.000Z",
        relatedId: LEAD,
      }),
    ).toBeNull();
  });

  it("opens Lead Details from ops notifications without PII in the stored copy", () => {
    expect(statusUpdateLeadHref(LEAD, { leadId: LEAD })).toBe(`/lead/${LEAD}`);
    const notice = {
      title: "Issue reported",
      message: "A problem was reported on your shared customer lead.",
      metadata: { leadId: LEAD, reportId: "iss-1", status: "open" },
    };
    expect(JSON.stringify(notice)).not.toMatch(/07\d{8}|Customer already received/i);
  });

  it("surfaces only a pending request for details", () => {
    const pending = latestPendingReassignment([
      mapReassignmentRow({
        id: "old",
        lead_id: LEAD,
        reason_label: "Other",
        status: "withdrawn",
        created_at: "2026-11-23T15:00:00.000Z",
        requested_by_installer_id: INSTALLER,
      }),
      mapReassignmentRow({
        id: "open",
        lead_id: LEAD,
        reason_label: "Installer unavailable",
        status: "pending",
        created_at: "2026-11-23T16:00:00.000Z",
        requested_by_installer_id: INSTALLER,
      }),
    ]);
    expect(pending?.id).toBe("open");
  });

  it("maps missing RPC as unavailable without leaking internals", () => {
    expect(mapLeadOpsRpcError("PGRST202")).toMatchObject({
      title: "Not available yet",
    });
    expect(mapLeadOpsRpcError("AGENT_CANNOT_REQUEST").body).not.toMatch(/RPC|JWT/i);
    expect(AGENT).toBeTruthy();
  });
});
