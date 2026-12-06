import { originatingAgentId } from "./teamLeadClassification";
import { isOperationalTerminal } from "./leadOperationalStatus";
import type { InboundLead } from "../dispatch/types";

export const REASSIGNMENT_REASONS = [
  { id: "outside_coverage", label: "Outside my coverage area" },
  { id: "installer_unavailable", label: "Installer unavailable" },
  { id: "technical_difficulty", label: "Technical installation difficulty" },
  { id: "other", label: "Other" },
] as const;

export const ISSUE_CATEGORIES = [
  { id: "incorrect_info", label: "Incorrect customer information" },
  { id: "customer_complaint", label: "Customer complaint" },
  { id: "technical_problem", label: "Technical problem" },
  { id: "installation_difficulty", label: "Installation difficulty" },
  { id: "other", label: "Other" },
] as const;

export type ReassignmentReasonId = (typeof REASSIGNMENT_REASONS)[number]["id"];
export type IssueCategoryId = (typeof ISSUE_CATEGORIES)[number]["id"];

export type LeadReassignmentRequest = {
  id: string;
  leadId: string;
  reasonId: string;
  reasonLabel: string;
  notes: string | null;
  status: "pending" | "withdrawn" | "approved" | "declined" | string;
  createdAt: string;
  withdrawnAt: string | null;
  requestedByInstallerId: string | null;
  requestedByName: string | null;
};

export type LeadIssueReport = {
  id: string;
  leadId: string;
  categoryId: string;
  categoryLabel: string;
  description: string;
  reporterRole: "agent" | "installer" | string;
  reporterName: string | null;
  status: "open" | "under_review" | "resolved" | string;
  createdAt: string;
  resolvedAt?: string | null;
};

function str(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

export function isSafaricomLead(product?: string | null): boolean {
  return String(product ?? "").trim().toLowerCase() === "safaricom";
}

export function canRequestLeadReassignment(input: {
  isCurrentHandler: boolean;
  isOriginatingAgent: boolean;
  product?: string | null;
  isTerminal: boolean;
  pendingRequest: boolean;
}): { enabled: boolean; reason: string } {
  if (input.isOriginatingAgent && !input.isCurrentHandler) {
    return {
      enabled: false,
      reason: "Only the current installer can request reassignment.",
    };
  }
  if (!input.isCurrentHandler) {
    return {
      enabled: false,
      reason: "Only the current installer can request reassignment.",
    };
  }
  if (isSafaricomLead(input.product)) {
    return {
      enabled: false,
      reason: "Safaricom orders are handled by WAM Admin.",
    };
  }
  if (input.isTerminal) {
    return {
      enabled: false,
      reason: "This lead is already in a final status.",
    };
  }
  if (input.pendingRequest) {
    return {
      enabled: false,
      reason: "A reassignment request is already waiting for WAM Admin.",
    };
  }
  return {
    enabled: true,
    reason: "Ask WAM Admin to assign another installer.",
  };
}

export function canReportLeadIssue(input: {
  isParticipant: boolean;
  product?: string | null;
}): { enabled: boolean; reason: string } {
  if (isSafaricomLead(input.product)) {
    return {
      enabled: false,
      reason: "Safaricom orders are handled by WAM Admin.",
    };
  }
  if (!input.isParticipant) {
    return {
      enabled: false,
      reason: "Only the assigned installer or originating agent can report an issue.",
    };
  }
  return {
    enabled: true,
    reason: "Send a problem report to WAM Admin.",
  };
}

export function leadOpsParticipant(input: {
  viewerId: string | null | undefined;
  lead: Pick<
    InboundLead,
    | "assigned_agent_id"
    | "attributed_agent_id"
    | "submitted_by_agent_id"
  >;
}): { isInstaller: boolean; isAgent: boolean; isParticipant: boolean } {
  const viewer = String(input.viewerId ?? "").trim();
  const originator = originatingAgentId(input.lead);
  const isInstaller = Boolean(viewer && input.lead.assigned_agent_id === viewer);
  const isAgent = Boolean(viewer && originator === viewer);
  return {
    isInstaller,
    isAgent,
    isParticipant: isInstaller || isAgent,
  };
}

export function mapReassignmentRow(row: Record<string, unknown>): LeadReassignmentRequest {
  return {
    id: String(row.id ?? ""),
    leadId: String(row.lead_id ?? row.leadId ?? ""),
    reasonId: String(row.reason_id ?? row.reasonId ?? ""),
    reasonLabel: str(row.reason_label) || str(row.reasonLabel) || "Reassignment requested",
    notes: str(row.notes),
    status: String(row.status ?? "pending"),
    createdAt: String(row.created_at ?? row.createdAt ?? ""),
    withdrawnAt: str(row.withdrawn_at) || str(row.withdrawnAt),
    requestedByInstallerId:
      str(row.requested_by_installer_id) || str(row.requestedByInstallerId),
    requestedByName:
      str(row.requested_by_name) || str(row.requestedByName),
  };
}

export function mapIssueReportRow(row: Record<string, unknown>): LeadIssueReport {
  return {
    id: String(row.id ?? ""),
    leadId: String(row.lead_id ?? row.leadId ?? ""),
    categoryId: String(row.category_id ?? row.categoryId ?? ""),
    categoryLabel: str(row.category_label) || str(row.categoryLabel) || "Issue",
    description: str(row.description) || "",
    reporterRole: String(row.reporter_role ?? row.reporterRole ?? ""),
    reporterName: str(row.reporter_name) || str(row.reporterName),
    status: String(row.status ?? "open"),
    createdAt: String(row.created_at ?? row.createdAt ?? ""),
    resolvedAt: str(row.resolved_at) || str(row.resolvedAt),
  };
}

export function latestPendingReassignment(
  rows: LeadReassignmentRequest[],
): LeadReassignmentRequest | null {
  return rows.find((row) => row.status === "pending") ?? null;
}

export function reassignmentCardsToShow(
  rows: LeadReassignmentRequest[],
  focusedRequestId?: string | null,
): LeadReassignmentRequest[] {
  const cards: LeadReassignmentRequest[] = [];
  const pending = latestPendingReassignment(rows);
  if (pending) cards.push(pending);
  const focusedId = String(focusedRequestId ?? "").trim();
  if (focusedId && focusedId !== pending?.id) {
    const focused = rows.find((row) => row.id === focusedId);
    if (focused) cards.push(focused);
  }
  return cards;
}

export function reassignmentStatusLabel(status: string): string {
  if (status === "pending") return "Pending Review";
  if (status === "withdrawn") return "Withdrawn";
  if (status === "approved") return "Approved";
  if (status === "declined") return "Declined";
  return status;
}

export function issueStatusLabel(status: string): string {
  if (status === "under_review") return "Under Review";
  if (status === "resolved") return "Resolved";
  if (status === "open") return "Open";
  return status;
}

export function reporterRoleLabel(role: string): string {
  if (role === "installer") return "Installer";
  if (role === "agent") return "Agent";
  return "Team member";
}

export function mapLeadOpsRpcError(raw: string | null | undefined): {
  title: string;
  body: string;
} {
  const text = String(raw ?? "");
  if (/NOT_AUTHENTICATED/i.test(text)) {
    return { title: "Sign in required", body: "Sign in again to continue." };
  }
  if (/NOT_CURRENT_INSTALLER|AGENT_CANNOT_REQUEST/i.test(text)) {
    return {
      title: "Not allowed",
      body: "Only the current installer can request reassignment.",
    };
  }
  if (/NOT_PARTICIPANT/i.test(text)) {
    return {
      title: "Not allowed",
      body: "Only the assigned installer or originating agent can do this.",
    };
  }
  if (/TERMINAL_LEAD/i.test(text)) {
    return {
      title: "Not available",
      body: "This lead is already in a final status.",
    };
  }
  if (/SAFARICOM_BLOCKED/i.test(text)) {
    return {
      title: "Not available",
      body: "Safaricom orders are handled by WAM Admin.",
    };
  }
  if (/NOTES_REQUIRED/i.test(text)) {
    return { title: "Add a note", body: "Explain the request when you choose Other." };
  }
  if (/DESCRIPTION_REQUIRED/i.test(text)) {
    return {
      title: "Add a description",
      body: "Describe the problem so WAM Admin can review it.",
    };
  }
  if (/INVALID_REASON|INVALID_CATEGORY/i.test(text)) {
    return { title: "Choose an option", body: "Select a valid reason or category." };
  }
  if (/NOT_PENDING|REQUEST_NOT_FOUND/i.test(text)) {
    return {
      title: "Already updated",
      body: "This request is no longer waiting for review.",
    };
  }
  if (/could not find the function|schema cache|PGRST202/i.test(text)) {
    return {
      title: "Not available yet",
      body: "This action is not available on the server yet.",
    };
  }
  return {
    title: "Could not save",
    body: "Try again. The customer assignment was not changed.",
  };
}

export function reassignmentConfirmCopy(): { title: string; body: string } {
  return {
    title: "Submit request?",
    body: "Your request will be reviewed by WAM Admin. This customer remains assigned to you until reassignment is approved.",
  };
}

export function issueReportedCopy(): { title: string; body: string } {
  return {
    title: "Issue reported successfully",
    body: "Your report has been sent for review.",
  };
}

export function isTerminalForReassignment(lead: Pick<
  InboundLead,
  "status" | "metadata" | "kyc_outcome" | "installed_at"
>): boolean {
  return isOperationalTerminal(lead);
}
