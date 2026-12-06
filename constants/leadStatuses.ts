/**
 * Inbound lead status labels and colors (v1).
 * Separate from registration statuses — agent "installed" requires SR/IMEI proof.
 */

import type { InboundLead, LeadStatus } from "../lib/dispatch/types";
import {
  formatOperationalLeadStatus,
  OPERATIONAL_STATUS_COLORS,
  operationalLeadStatus,
} from "../lib/installer/leadOperationalStatus";

export const LEAD_STATUS_COLORS: Record<
  string,
  { bg: string; text: string; label: string }
> = {
  pending_dispatch: { bg: "#E3F2FD", text: "#1565C0", label: "Pending" },
  offered: { bg: "#FFF3E0", text: "#E65100", label: "Offered" },
  assigned: { bg: "#E8F5E9", text: "#2E7D32", label: "Assigned" },
  kyc_in_progress: { bg: "#E0F7FA", text: "#00838F", label: "Contacted" },
  kyc_completed: { bg: "#E0F7FA", text: "#00838F", label: "Contacted" },
  pending_install: { bg: "#FFF8E1", text: "#F57F17", label: "Install submitted" },
  installed: { bg: "#E8F5E9", text: "#1B5E20", label: "Installed" },
  approved: { bg: "#E8F5E9", text: "#1B5E20", label: "Installed" },
  denied: { bg: "#FFEBEE", text: "#C62828", label: "Installed" },
  rejected: { bg: "#FFEBEE", text: "#C62828", label: "Rejected" },
  duplicate: { bg: "#F3E5F5", text: "#6A1B9A", label: "Duplicate" },
  cancelled: { bg: "#F5F5F5", text: "#616161", label: "Cancelled" },
  needs_reassignment: { bg: "#FFEBEE", text: "#C62828", label: "Reassigning" },
  admin_queue: { bg: "#ECEFF1", text: "#455A64", label: "Admin queue" },
  deferred: { bg: "#E8EAF6", text: "#3949AB", label: "Follow Up" },
  lost: { bg: "#FFEBEE", text: "#C62828", label: "Unsuccessful" },
  expired: { bg: "#F5F5F5", text: "#757575", label: "Expired" },
};

export function formatLeadStatusLabel(
  statusOrLead:
    | LeadStatus
    | string
    | Pick<
        InboundLead,
        | "status"
        | "kyc_completed_at"
        | "installed_at"
        | "callback_at"
        | "metadata"
        | "kyc_outcome"
      >
    | null
    | undefined,
): string {
  if (statusOrLead && typeof statusOrLead === "object") {
    return formatOperationalLeadStatus(statusOrLead);
  }
  return LEAD_STATUS_COLORS[String(statusOrLead ?? "")]?.label ?? String(statusOrLead ?? "");
}

export function leadStatusChipColors(
  lead: Pick<
    InboundLead,
    | "status"
    | "kyc_completed_at"
    | "installed_at"
    | "callback_at"
    | "metadata"
    | "kyc_outcome"
  >,
): { bg: string; text: string; label: string } {
  const op = operationalLeadStatus(lead);
  const colors = OPERATIONAL_STATUS_COLORS[op];
  return {
    bg: colors.bg,
    text: colors.text,
    label: formatOperationalLeadStatus(lead),
  };
}
