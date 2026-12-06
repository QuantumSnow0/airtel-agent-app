import {
  issueStatusLabel,
  reassignmentStatusLabel,
  reporterRoleLabel,
  type LeadIssueReport,
  type LeadReassignmentRequest,
} from "../installer/leadOpsReports";
import { statusUpdateLeadHref } from "./statusUpdateLeadHref";
import type { AppNotification } from "./types";

export type LeadOpsNotificationEnrichment = {
  customerName: string | null;
  issue: LeadIssueReport | null;
  request: LeadReassignmentRequest | null;
};

export type NotificationDisplay = {
  title: string;
  message: string;
  subtitle?: string;
  quote?: string;
  statusLabel?: string;
  timestamp?: string;
};

const NOTE_PREVIEW_CHARS = 140;

export function previewPersistedNote(value: string | null | undefined): string | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  if (text.length <= NOTE_PREVIEW_CHARS) return text;
  return `${text.slice(0, NOTE_PREVIEW_CHARS).trimEnd()}…`;
}

export function isLeadOpsAdminAnnouncement(
  notification: { type?: string; metadata?: Record<string, unknown> | null },
): boolean {
  if (notification.type !== "SYSTEM_ANNOUNCEMENT") return false;
  return String(notification.metadata?.kind ?? "") === "wam_admin_lead_ops";
}

export function isLeadOpsUserNotification(
  notification: { type?: string; metadata?: Record<string, unknown> | null },
): boolean {
  return (
    notification.type === "LEAD_OPS_ISSUE" ||
    notification.type === "LEAD_OPS_REASSIGNMENT" ||
    isLeadOpsAdminAnnouncement(notification)
  );
}

export function leadOpsLeadId(
  notification: Pick<AppNotification, "relatedId" | "metadata">,
): string | null {
  const fromRelated = String(notification.relatedId ?? "").trim();
  const fromMeta = String(notification.metadata?.leadId ?? "").trim();
  return fromRelated || fromMeta || null;
}

export function leadOpsReportId(
  notification: Pick<AppNotification, "metadata">,
): string | null {
  const id = String(notification.metadata?.reportId ?? "").trim();
  return id || null;
}

export function leadOpsRequestId(
  notification: Pick<AppNotification, "metadata">,
): string | null {
  const id = String(notification.metadata?.requestId ?? "").trim();
  return id || null;
}

/**
 * Same report/request + event + recipient. Admin announcements omit `event`
 * and are treated as the original reported/requested event.
 */
export function leadOpsEventIdentity(
  notification: Pick<AppNotification, "type" | "metadata">,
): string | null {
  const reportId = leadOpsReportId(notification);
  if (reportId) return `issue:${reportId}`;
  const requestId = leadOpsRequestId(notification);
  if (!requestId) return null;
  const event = String(notification.metadata?.event ?? "").trim();
  const topic = String(notification.metadata?.topic ?? "").trim();
  const normalized =
    event ||
    (topic === "reassignment_request" || !topic ? "requested" : topic);
  return `reassign:${requestId}:${normalized}`;
}

export function leadOpsNotificationLeadIds(
  notifications: Array<Pick<AppNotification, "type" | "relatedId" | "metadata">>,
): string[] {
  const ids: string[] = [];
  for (const notification of notifications) {
    if (!isLeadOpsUserNotification(notification)) continue;
    const id = leadOpsLeadId(notification);
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** Keep the typed participant row; hide the duplicate admin announcement. */
export function dedupeLeadOpsNotifications<T extends AppNotification>(
  notifications: T[],
): T[] {
  const preferred = new Set<string>();
  for (const notification of notifications) {
    if (
      notification.type !== "LEAD_OPS_ISSUE" &&
      notification.type !== "LEAD_OPS_REASSIGNMENT"
    ) {
      continue;
    }
    const key = leadOpsEventIdentity(notification);
    if (key) preferred.add(`${notificationRecipientKey(notification)}:${key}`);
  }

  const seen = new Set<string>();
  const out: T[] = [];
  for (const notification of notifications) {
    if (!isLeadOpsUserNotification(notification)) {
      out.push(notification);
      continue;
    }
    const identity = leadOpsEventIdentity(notification);
    if (!identity) {
      out.push(notification);
      continue;
    }
    const recipientKey = `${notificationRecipientKey(notification)}:${identity}`;
    if (seen.has(recipientKey)) continue;
    if (
      isLeadOpsAdminAnnouncement(notification) &&
      preferred.has(recipientKey)
    ) {
      continue;
    }
    seen.add(recipientKey);
    out.push(notification);
  }
  return out;
}

function notificationRecipientKey(
  notification: Pick<AppNotification, "id" | "metadata">,
): string {
  const agentId = String(notification.metadata?.recipientAgentId ?? "").trim();
  return agentId || "self";
}

export function leadOpsNotificationHref(
  relatedId?: unknown,
  metadata?: Record<string, unknown> | null,
): string | null {
  const base = statusUpdateLeadHref(relatedId, metadata);
  if (!base) return null;
  const reportId =
    typeof metadata?.reportId === "string" && metadata.reportId.trim()
      ? metadata.reportId.trim()
      : "";
  const requestId =
    typeof metadata?.requestId === "string" && metadata.requestId.trim()
      ? metadata.requestId.trim()
      : "";
  if (reportId) return `${base}?opsReport=${encodeURIComponent(reportId)}`;
  if (requestId) return `${base}?opsRequest=${encodeURIComponent(requestId)}`;
  return base;
}

export function formatLeadOpsNotificationInApp(
  notification: AppNotification,
  enrichment?: LeadOpsNotificationEnrichment | null,
): NotificationDisplay {
  const generic = {
    title: notification.title,
    message: notification.message,
  };
  if (!enrichment) return generic;

  if (notification.type === "LEAD_OPS_ISSUE" || leadOpsReportId(notification)) {
    const issue = enrichment.issue;
    if (!issue) return generic;
    const role = reporterRoleLabel(issue.reporterRole);
    const name = issue.reporterName?.trim() || null;
    const reporter = name ? `${name} (${role})` : role;
    const customer = enrichment.customerName?.trim() || null;
    const category = issue.categoryLabel?.trim() || null;
    return {
      title: `Issue reported by ${reporter}`,
      subtitle: [customer, category].filter(Boolean).join(" · ") || undefined,
      message: generic.message,
      quote: previewPersistedNote(issue.description) ?? undefined,
      statusLabel: issueStatusLabel(issue.status),
      timestamp: issue.createdAt || notification.createdAt,
    };
  }

  if (
    notification.type === "LEAD_OPS_REASSIGNMENT" ||
    leadOpsRequestId(notification)
  ) {
    const request = enrichment.request;
    if (!request) return generic;
    const installer =
      request.requestedByName?.trim() || "installer";
    const customer = enrichment.customerName?.trim() || null;
    const reason = request.reasonLabel?.trim() || null;
    const withdrawn =
      String(notification.metadata?.event ?? "") === "withdrawn" ||
      request.status === "withdrawn";
    return {
      title: withdrawn
        ? `Reassignment withdrawn by ${installer}`
        : `Reassignment requested by ${installer}`,
      subtitle: [customer, reason].filter(Boolean).join(" · ") || undefined,
      message: generic.message,
      quote: previewPersistedNote(request.notes) ?? undefined,
      statusLabel: reassignmentStatusLabel(request.status),
      timestamp: withdrawn
        ? request.withdrawnAt || request.createdAt || notification.createdAt
        : request.createdAt || notification.createdAt,
    };
  }

  return generic;
}

export function matchIssueForNotification(
  notification: Pick<AppNotification, "metadata">,
  reports: LeadIssueReport[],
): LeadIssueReport | null {
  const reportId = leadOpsReportId(notification);
  if (reportId) {
    return reports.find((row) => row.id === reportId) ?? null;
  }
  return null;
}

export function matchRequestForNotification(
  notification: Pick<AppNotification, "metadata">,
  requests: LeadReassignmentRequest[],
): LeadReassignmentRequest | null {
  const requestId = leadOpsRequestId(notification);
  if (requestId) {
    return requests.find((row) => row.id === requestId) ?? null;
  }
  return null;
}

export function leadOpsEnrichmentForNotification(
  notification: Pick<AppNotification, "type" | "relatedId" | "metadata">,
  input: {
    customerName?: string | null;
    reports: LeadIssueReport[];
    requests: LeadReassignmentRequest[];
  },
): LeadOpsNotificationEnrichment | null {
  if (!isLeadOpsUserNotification(notification)) return null;
  return {
    customerName: input.customerName?.trim() || null,
    issue: matchIssueForNotification(notification, input.reports),
    request: matchRequestForNotification(notification, input.requests),
  };
}
