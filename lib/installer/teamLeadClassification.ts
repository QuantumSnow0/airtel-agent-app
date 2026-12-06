import type { InboundLead } from "../dispatch/types";
import {
  followUpReasonDisplay,
  parseOperationalFollowUp,
  parseOperationalUnsuccessful,
  parseRecordedAt,
  unsuccessfulReasonDisplay,
} from "./leadOperationalStatus";

function str(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

function teamRoutingMode(lead: Pick<InboundLead, "metadata">): string | null {
  const routing = lead.metadata?.teamRouting;
  if (!routing || typeof routing !== "object") return null;
  return str((routing as { mode?: unknown }).mode);
}

/**
 * Direct team-agent → installer assignment (not a pool inbound lead).
 * Prefers explicit routing metadata; falls back to attribution stamps
 * that pool/website leads do not set.
 */
export function isTeamDirectAssignedLead(
  lead: Pick<
    InboundLead,
    | "source"
    | "metadata"
    | "submitted_by_agent_id"
    | "attributed_agent_id"
    | "responsible_installer_id"
    | "assigned_agent_id"
  > | null | undefined,
): boolean {
  if (!lead) return false;
  if (teamRoutingMode(lead) === "direct_assign") return true;

  const attributed =
    str(lead.attributed_agent_id) || str(lead.submitted_by_agent_id);
  const responsible = str(lead.responsible_installer_id);
  if (!attributed || !responsible) return false;
  if (attributed === responsible) return false;
  return lead.source === "agent_own";
}

export function originatingAgentId(
  lead: Pick<InboundLead, "attributed_agent_id" | "submitted_by_agent_id"> | null | undefined,
): string | null {
  if (!lead) return null;
  return str(lead.attributed_agent_id) || str(lead.submitted_by_agent_id);
}

/**
 * Current handling installer: prefer assigned_agent_id when that person is
 * not the originating agent, otherwise responsible_installer_id.
 */
export function currentHandlingInstallerId(
  lead: Pick<
    InboundLead,
    | "assigned_agent_id"
    | "responsible_installer_id"
    | "attributed_agent_id"
    | "submitted_by_agent_id"
  > | null | undefined,
): string | null {
  if (!lead) return null;
  const originator = originatingAgentId(lead);
  const assigned = str(lead.assigned_agent_id);
  const responsible = str(lead.responsible_installer_id);
  if (assigned && assigned !== originator) return assigned;
  if (responsible && responsible !== originator) return responsible;
  return null;
}

export type TeamLeadViewerRole = "installer" | "agent" | "none";

export function resolveTeamLeadViewerRole(input: {
  viewerId: string | null | undefined;
  lead: Parameters<typeof isTeamDirectAssignedLead>[0];
}): TeamLeadViewerRole {
  const viewerId = str(input.viewerId);
  if (!viewerId || !isTeamDirectAssignedLead(input.lead) || !input.lead) {
    return "none";
  }
  const originator = originatingAgentId(input.lead);
  const handler = currentHandlingInstallerId(input.lead);
  const responsible = str(input.lead.responsible_installer_id);
  const assigned = str(input.lead.assigned_agent_id);
  const isHandler =
    handler === viewerId || responsible === viewerId || assigned === viewerId;
  if (isHandler && originator === viewerId) return "installer";
  if (isHandler) return "installer";
  if (originator === viewerId) return "agent";
  return "none";
}

export function canViewTeamLeadCustomer(input: {
  viewerId: string | null | undefined;
  lead: Parameters<typeof isTeamDirectAssignedLead>[0];
}): boolean {
  return resolveTeamLeadViewerRole(input) !== "none";
}

export type TeamLeadProgressEvent = {
  id:
    | "submitted"
    | "assigned"
    | "reassigned"
    | "customer_contacted"
    | "follow_up"
    | "unsuccessful"
    | "install_submitted"
    | "install_verified";
  label: string;
  at: string;
  detail?: string | null;
};

function firstIso(
  ...values: Array<string | null | undefined>
): string | null {
  for (const value of values) {
    const iso = parseRecordedAt(value);
    if (iso) return iso;
  }
  return null;
}

/**
 * Timeline from recorded timestamps only. Installation-submitted is omitted
 * because inbound_leads has no dedicated submitted-for-review timestamp.
 */
export function teamLeadProgressEvents(
  lead: Pick<
    InboundLead,
    | "created_at"
    | "accepted_at"
    | "call_initiated_at"
    | "contact_verified_at"
    | "kyc_completed_at"
    | "installed_at"
    | "metadata"
  > | null | undefined,
): TeamLeadProgressEvent[] {
  if (!lead) return [];
  const events: TeamLeadProgressEvent[] = [];
  const submitted = firstIso(lead.created_at);
  if (submitted) {
    events.push({ id: "submitted", label: "Lead submitted", at: submitted });
  }
  const assigned = firstIso(lead.accepted_at);
  if (assigned) {
    events.push({
      id: "assigned",
      label: "Assigned to installer",
      at: assigned,
    });
  }
  const handoverMeta = lead.metadata?.teamHandover;
  const handoverAt =
    handoverMeta && typeof handoverMeta === "object"
      ? firstIso((handoverMeta as { acceptedAt?: string }).acceptedAt)
      : null;
  if (handoverAt) {
    events.push({
      id: "reassigned",
      label: "Installer reassigned",
      at: handoverAt,
    });
  }
  const follow = parseOperationalFollowUp(lead);
  if (follow) {
    events.push({
      id: "follow_up",
      label: "Follow up scheduled",
      at: follow.at,
      detail: followUpReasonDisplay(follow),
    });
  }
  const unsuccessful = parseOperationalUnsuccessful(lead);
  if (unsuccessful) {
    events.push({
      id: "unsuccessful",
      label: "Marked unsuccessful",
      at: unsuccessful.at,
      detail: unsuccessfulReasonDisplay(unsuccessful),
    });
  }
  const contacted = firstIso(
    lead.contact_verified_at,
    lead.kyc_completed_at,
    lead.call_initiated_at,
  );
  if (contacted) {
    events.push({
      id: "customer_contacted",
      label: "Customer contacted",
      at: contacted,
    });
  }
  const verified = firstIso(lead.installed_at);
  if (verified) {
    events.push({
      id: "install_verified",
      label: "Installation completed",
      at: verified,
    });
  }
  return events.sort(
    (a, b) => Date.parse(a.at) - Date.parse(b.at),
  );
}

export function teamLeadNotes(
  lead: Pick<InboundLead, "metadata"> | null | undefined,
): string | null {
  if (!lead) return null;
  const meta = lead.metadata ?? {};
  return (
    str(meta.notes) ||
    str(meta.customerNotes) ||
    str(meta.customer_notes) ||
    str(meta.comment) ||
    null
  );
}

export type TeamLeadActionAvailability = {
  callCustomer: boolean;
  whatsapp: boolean;
  openMaps: boolean;
  callLaterLocal: boolean;
  reassignInstaller: { enabled: boolean; reason: string };
  updateStatus: { enabled: boolean; reason: string };
  reportIssue: { enabled: boolean; reason: string };
};

export function teamLeadActionAvailability(input: {
  hasPhone: boolean;
  hasMapPin: boolean;
  isTerminal: boolean;
  hasCalled: boolean;
  hasContacted: boolean;
  canSubmitInstall: boolean;
  product?: string | null;
  reassign?: { enabled: boolean; reason: string };
  reportIssue?: { enabled: boolean; reason: string };
}): TeamLeadActionAvailability {
  const reassign = input.reassign ?? {
    enabled: false,
    reason: "Only the current installer can request reassignment.",
  };

  const isSafaricom =
    String(input.product ?? "").trim().toLowerCase() === "safaricom";
  let updateEnabled = !input.isTerminal && !isSafaricom;
  let updateReason = "Update Contacted, Follow Up, Unsuccessful, or Installed.";
  if (isSafaricom) {
    updateReason = "Safaricom orders are handled by WAM Admin.";
  } else if (input.isTerminal) {
    updateReason = "This lead is already in a final status.";
  }

  return {
    callCustomer: input.hasPhone && !input.isTerminal,
    whatsapp: input.hasPhone,
    openMaps: input.hasMapPin,
    callLaterLocal: !input.isTerminal,
    reassignInstaller: reassign,
    updateStatus: { enabled: updateEnabled, reason: updateReason },
    reportIssue: input.reportIssue ?? {
      enabled: !isSafaricom,
      reason: isSafaricom
        ? "Safaricom orders are handled by WAM Admin."
        : "Send a problem report to WAM Admin.",
    },
  };
}
