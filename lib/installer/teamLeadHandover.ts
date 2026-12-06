export const HANDOVER_BLOCKED_STATUSES = new Set([
  "installed",
  "cancelled",
  "lost",
  "expired",
  "duplicate",
  "rejected",
]);

export type TeamLeadHandoverStatus =
  | "pending"
  | "accepted"
  | "declined"
  | "cancelled"
  | "expired";

export type HandoverPreviewPayload = {
  product?: string | null;
  town?: string | null;
  area?: string | null;
  packageLabel?: string | null;
  fromInstallerName?: string | null;
  reason?: string | null;
};

export type TeamLeadHandover = {
  id: string;
  leadId: string;
  fromInstallerId: string;
  toInstallerId: string;
  originatingAgentId: string | null;
  originalResponsibleInstallerId: string | null;
  reason: string;
  status: TeamLeadHandoverStatus;
  preview: HandoverPreviewPayload;
  expiresAt: string;
  requestedAt: string;
  respondedAt: string | null;
};

export type EligibleHandoverInstaller = {
  id: string;
  name: string;
  town: string | null;
  area: string | null;
  coverageLabel: string | null;
};

export function handoverPreviewHasCustomerPii(
  preview: HandoverPreviewPayload | null | undefined,
): boolean {
  if (!preview) return false;
  const blob = JSON.stringify(preview).toLowerCase();
  return (
    blob.includes("customer_name") ||
    blob.includes("customername") ||
    blob.includes("primary_phone") ||
    blob.includes("primaryphone")
  );
}

export function canRequestTeamLeadHandover(input: {
  isCurrentHandler: boolean;
  isOriginatingAgent: boolean;
  isTeamDirect: boolean;
  leadStatus: string | null | undefined;
  pendingHandover: boolean;
}): { enabled: boolean; reason: string } {
  if (input.isOriginatingAgent && !input.isCurrentHandler) {
    return {
      enabled: false,
      reason: "Only the current handling installer can reassign this lead.",
    };
  }
  if (!input.isCurrentHandler) {
    return {
      enabled: false,
      reason: "Only the current handling installer can reassign this lead.",
    };
  }
  if (!input.isTeamDirect) {
    return {
      enabled: false,
      reason: "Reassignment is only available for team leads.",
    };
  }
  if (HANDOVER_BLOCKED_STATUSES.has(String(input.leadStatus ?? ""))) {
    return {
      enabled: false,
      reason:
        input.leadStatus === "installed"
          ? "This lead is already verified installed."
          : "This lead can no longer be reassigned.",
    };
  }
  if (input.pendingHandover) {
    return {
      enabled: false,
      reason: "A handover is already waiting for the other installer.",
    };
  }
  return { enabled: true, reason: "Hand over to another installer." };
}

export function mapHandoverRpcError(raw: string | null | undefined): {
  title: string;
  body: string;
  terminal: boolean;
} {
  const text = String(raw ?? "");
  if (text.includes("NOT_AUTHENTICATED")) {
    return { title: "Sign in required", body: "Sign in again to continue.", terminal: true };
  }
  if (text.includes("NOT_CURRENT_HANDLER") || text.includes("NOT_SENDER")) {
    return {
      title: "Not allowed",
      body: "Only the current handling installer can manage this handover.",
      terminal: true,
    };
  }
  if (text.includes("NOT_RECIPIENT")) {
    return {
      title: "Not allowed",
      body: "Only the selected installer can accept or decline.",
      terminal: true,
    };
  }
  if (text.includes("NOT_TEAM_LEAD")) {
    return {
      title: "Not a team lead",
      body: "Ordinary inbound leads cannot use this handover.",
      terminal: true,
    };
  }
  if (text.includes("LEAD_NOT_REASSIGNABLE") || text.includes("LEAD_STATE_CHANGED")) {
    return {
      title: "Lead changed",
      body: "This lead can no longer be handed over in its current state.",
      terminal: true,
    };
  }
  if (text.includes("INSTALLER_NOT_ELIGIBLE")) {
    return {
      title: "Installer not eligible",
      body: "Choose an approved installer who can take installations.",
      terminal: false,
    };
  }
  if (text.includes("HANDOVER_PENDING")) {
    return {
      title: "Handover pending",
      body: "Cancel the current request before sending another.",
      terminal: false,
    };
  }
  if (text.includes("HANDOVER_EXPIRED")) {
    return {
      title: "Request expired",
      body: "This handover request expired. Send a new one if needed.",
      terminal: true,
    };
  }
  if (text.includes("ALREADY_ACCEPTED") || text.includes("HANDOVER_NOT_PENDING")) {
    return {
      title: "Already resolved",
      body: "This handover is no longer waiting for a response.",
      terminal: true,
    };
  }
  if (text.includes("REASON_REQUIRED")) {
    return {
      title: "Reason required",
      body: "Add a short reason before sending the handover.",
      terminal: false,
    };
  }
  if (/could not find the function|schema cache|PGRST202/i.test(text)) {
    return {
      title: "Not available yet",
      body: "Reassigning to another installer isn’t available yet.",
      terminal: true,
    };
  }
  return {
    title: "Handover failed",
    body: "Something went wrong. Try again.",
    terminal: false,
  };
}

export function parseHandoverRow(raw: Record<string, unknown> | null | undefined): TeamLeadHandover | null {
  if (!raw?.id || !raw.lead_id) return null;
  const previewRaw =
    raw.preview_payload && typeof raw.preview_payload === "object"
      ? (raw.preview_payload as Record<string, unknown>)
      : {};
  return {
    id: String(raw.id),
    leadId: String(raw.lead_id),
    fromInstallerId: String(raw.from_installer_id ?? ""),
    toInstallerId: String(raw.to_installer_id ?? ""),
    originatingAgentId:
      typeof raw.originating_agent_id === "string" ? raw.originating_agent_id : null,
    originalResponsibleInstallerId:
      typeof raw.original_responsible_installer_id === "string"
        ? raw.original_responsible_installer_id
        : null,
    reason: String(raw.reason ?? ""),
    status: String(raw.status ?? "pending") as TeamLeadHandoverStatus,
    preview: {
      product: typeof previewRaw.product === "string" ? previewRaw.product : null,
      town: typeof previewRaw.town === "string" ? previewRaw.town : null,
      area: typeof previewRaw.area === "string" ? previewRaw.area : null,
      packageLabel:
        typeof previewRaw.packageLabel === "string" ? previewRaw.packageLabel : null,
      fromInstallerName:
        typeof previewRaw.fromInstallerName === "string"
          ? previewRaw.fromInstallerName
          : null,
      reason: typeof previewRaw.reason === "string" ? previewRaw.reason : null,
    },
    expiresAt: String(raw.expires_at ?? ""),
    requestedAt: String(raw.requested_at ?? ""),
    respondedAt: typeof raw.responded_at === "string" ? raw.responded_at : null,
  };
}

export function mergeHandoverIntoQueue(
  queue: TeamLeadHandover[],
  next: TeamLeadHandover,
): TeamLeadHandover[] {
  const without = queue.filter((row) => row.id !== next.id);
  if (next.status !== "pending") return without;
  return [next, ...without];
}
