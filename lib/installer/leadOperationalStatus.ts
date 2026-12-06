import type { InboundLead, LeadStatus } from "../dispatch/types";

export type OperationalLeadStatus =
  | "assigned"
  | "contacted"
  | "follow_up"
  | "unsuccessful"
  | "install_submitted"
  | "installed";

const INSTALLER_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parsePilotInstallerIds(raw: string | null | undefined): string[] {
  return String(raw ?? "")
    .split(/[\s,;]+/)
    .map((token) => token.trim().toLowerCase())
    .filter((token) => INSTALLER_UUID_RE.test(token));
}

/**
 * Follow Up / Unsuccessful sheet actions.
 * Enabled only when the public global flag is exactly "true", or when the
 * authenticated installer UUID is in the public pilot allowlist.
 * Presence of an env var, wildcards, or junk tokens never authorize.
 * Server authorization is separate and fail-closed.
 */
export function areOperationalOutcomesEnabled(
  installerId?: string | null,
): boolean {
  if (process.env.EXPO_PUBLIC_LEAD_OPERATIONAL_OUTCOMES === "true") return true;
  const actor = String(installerId ?? "").trim().toLowerCase();
  if (!INSTALLER_UUID_RE.test(actor)) return false;
  return parsePilotInstallerIds(
    process.env.EXPO_PUBLIC_LEAD_OPERATIONAL_OUTCOMES_PILOT_INSTALLER_IDS,
  ).includes(actor);
}

export const FOLLOW_UP_REASONS = [
  { id: "no_answer", label: "No Answer" },
  { id: "call_back_later", label: "Call Back Later" },
  { id: "customer_busy", label: "Customer Busy" },
  { id: "visit_needed", label: "Site Visit Needed" },
  { id: "other", label: "Other" },
] as const;

export const UNSUCCESSFUL_REASONS = [
  { id: "not_interested", label: "Customer Denied / Not Interested" },
  { id: "wrong_number", label: "Wrong Number" },
  { id: "outside_coverage", label: "Outside Coverage" },
  { id: "installation_failed", label: "Installation Failed" },
  { id: "other", label: "Other" },
] as const;

export type FollowUpReasonId = (typeof FOLLOW_UP_REASONS)[number]["id"];
export type UnsuccessfulReasonId = (typeof UNSUCCESSFUL_REASONS)[number]["id"];

function str(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

/**
 * Postgres timestamptz often arrives as `2026-11-23 15:07:25.614315+00`.
 * Hermes Date.parse rejects that form even when V8 accepts it.
 */
export function parseRecordedAt(value: unknown): string | null {
  const raw = str(typeof value === "string" ? value : value == null ? null : String(value));
  if (!raw) return null;
  if (Number.isFinite(Date.parse(raw))) return new Date(raw).toISOString();
  const compact = raw
    .replace(" ", "T")
    .replace(/\.(\d{3})\d+/, ".$1")
    .replace(/([+-]\d{2})$/, "$1:00");
  if (Number.isFinite(Date.parse(compact))) return new Date(compact).toISOString();
  return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

export type OperationalFollowUp = {
  reasonId: string;
  reasonLabel: string;
  callbackAt: string | null;
  notes: string | null;
  at: string;
  byAgentId: string | null;
};

export type OperationalUnsuccessful = {
  reasonId: string;
  reasonLabel: string;
  notes: string | null;
  at: string;
  byAgentId: string | null;
};

export function parseOperationalFollowUp(
  lead: Pick<InboundLead, "metadata" | "callback_at"> | null | undefined,
): OperationalFollowUp | null {
  const row = asRecord(lead?.metadata?.operationalFollowUp);
  if (!row) return null;
  if (str(row.clearedAt)) return null;
  const at = parseRecordedAt(row.at) ?? str(row.at);
  if (!at) return null;
  return {
    reasonId: str(row.reasonId) || "other",
    reasonLabel:
      str(row.reasonLabel) ||
      followUpReasonLabel(str(row.reasonId)) ||
      "Follow up",
    callbackAt:
      parseRecordedAt(row.callbackAt) ||
      str(row.callbackAt) ||
      parseRecordedAt(lead?.callback_at) ||
      str(lead?.callback_at),
    notes: str(row.notes),
    at,
    byAgentId: str(row.byAgentId),
  };
}

export function parseOperationalUnsuccessful(
  lead: Pick<InboundLead, "metadata" | "kyc_outcome"> | null | undefined,
): OperationalUnsuccessful | null {
  const row = asRecord(lead?.metadata?.operationalUnsuccessful);
  if (!row) return null;
  const at = parseRecordedAt(row.at) ?? str(row.at);
  if (!at) return null;
  return {
    reasonId: str(row.reasonId) || "other",
    reasonLabel:
      str(row.reasonLabel) ||
      unsuccessfulReasonLabel(str(row.reasonId)) ||
      "Unsuccessful",
    notes: str(row.notes),
    at,
    byAgentId: str(row.byAgentId),
  };
}

export function followUpReasonLabel(id: string | null | undefined): string {
  return FOLLOW_UP_REASONS.find((row) => row.id === id)?.label ?? "Follow up";
}

export function unsuccessfulReasonLabel(id: string | null | undefined): string {
  return (
    UNSUCCESSFUL_REASONS.find((row) => row.id === id)?.label ?? "Unsuccessful"
  );
}

/**
 * Installer/agent-facing statuses. Backend values are not renamed.
 * Unsuccessful / Follow Up metadata take precedence over dispatch `assigned`.
 * Safaricom `pending_install` is submitted-for-review, not verified Installed.
 */
export function operationalLeadStatus(
  lead: Pick<
    InboundLead,
    | "status"
    | "kyc_completed_at"
    | "installed_at"
    | "callback_at"
    | "metadata"
    | "kyc_outcome"
  > | null | undefined,
): OperationalLeadStatus {
  const status = str(lead?.status) as LeadStatus | null;
  if (
    status === "installed" ||
    status === "approved" ||
    (status === "denied" && !!str(lead?.installed_at))
  ) {
    return "installed";
  }
  if (status === "pending_install") {
    return "install_submitted";
  }
  if (parseOperationalUnsuccessful(lead) || status === "lost") {
    return "unsuccessful";
  }
  if (parseOperationalFollowUp(lead) || status === "deferred") {
    return "follow_up";
  }
  if (
    status === "kyc_completed" ||
    status === "kyc_in_progress" ||
    !!str(lead?.kyc_completed_at)
  ) {
    return "contacted";
  }
  return "assigned";
}

export const OPERATIONAL_STATUS_LABEL: Record<OperationalLeadStatus, string> = {
  assigned: "Assigned",
  contacted: "Contacted",
  follow_up: "Follow Up",
  unsuccessful: "Unsuccessful",
  install_submitted: "Install submitted",
  installed: "Installed",
};

export const OPERATIONAL_STATUS_COLORS: Record<
  OperationalLeadStatus,
  { bg: string; text: string }
> = {
  assigned: { bg: "#E8F5E9", text: "#2E7D32" },
  contacted: { bg: "#E0F7FA", text: "#00838F" },
  follow_up: { bg: "#E8EAF6", text: "#3949AB" },
  unsuccessful: { bg: "#FFEBEE", text: "#C62828" },
  install_submitted: { bg: "#FFF8E1", text: "#F57F17" },
  installed: { bg: "#E8F5E9", text: "#1B5E20" },
};

export function formatOperationalLeadStatus(
  leadOrStatus:
    | Pick<
        InboundLead,
        | "status"
        | "kyc_completed_at"
        | "installed_at"
        | "callback_at"
        | "metadata"
        | "kyc_outcome"
      >
    | string
    | null
    | undefined,
): string {
  if (leadOrStatus && typeof leadOrStatus === "object") {
    return OPERATIONAL_STATUS_LABEL[operationalLeadStatus(leadOrStatus)];
  }
  const status = String(leadOrStatus ?? "");
  if (status === "kyc_completed" || status === "kyc_in_progress") {
    return OPERATIONAL_STATUS_LABEL.contacted;
  }
  if (status === "deferred") return OPERATIONAL_STATUS_LABEL.follow_up;
  if (status === "lost") return OPERATIONAL_STATUS_LABEL.unsuccessful;
  if (status === "pending_install") {
    return OPERATIONAL_STATUS_LABEL.install_submitted;
  }
  if (status === "installed" || status === "approved") {
    return OPERATIONAL_STATUS_LABEL.installed;
  }
  if (status === "assigned") return OPERATIONAL_STATUS_LABEL.assigned;
  return status;
}

export function formatOperationalDateTime(
  raw: string | null | undefined,
): string | null {
  const iso = parseRecordedAt(raw);
  if (!iso) return null;
  const at = new Date(iso);
  if (!Number.isFinite(at.getTime())) return null;
  return at.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatOperationalDateTimeLong(
  raw: string | null | undefined,
): string | null {
  const iso = parseRecordedAt(raw);
  if (!iso) return null;
  const at = new Date(iso);
  if (!Number.isFinite(at.getTime())) return null;
  const datePart = at.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const timePart = at.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return `${datePart} · ${timePart}`;
}

export function followUpReasonDisplay(follow: OperationalFollowUp): string {
  if (follow.reasonId === "other" && follow.notes) return follow.notes;
  return follow.reasonLabel;
}

export function unsuccessfulReasonDisplay(
  row: OperationalUnsuccessful,
): string {
  if (row.reasonId === "other" && row.notes) return row.notes;
  return row.reasonLabel;
}

export type OperationalOutcomeRow = { label: string; value: string };

export type LatestOperationalOutcome = {
  status: OperationalLeadStatus;
  statusLabel: string;
  compactLine: string | null;
  explanation: string | null;
  notes: string | null;
  callbackAt: string | null;
  callbackLabel: string | null;
  updatedAt: string | null;
  updatedAtLabel: string | null;
  updatedById: string | null;
  rows: OperationalOutcomeRow[];
};

type OutcomeLead = Pick<
  InboundLead,
  | "status"
  | "kyc_completed_at"
  | "installed_at"
  | "callback_at"
  | "metadata"
  | "kyc_outcome"
  | "airtel_sr_number"
>;

function compactLine(parts: Array<string | null | undefined>, max = 96): string | null {
  const line = parts.filter(Boolean).join(" · ");
  if (!line) return null;
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

/**
 * Latest saved operational outcome only — inbound_leads metadata is not
 * an append-only history of every prior status change.
 */
export function latestOperationalOutcome(
  lead: OutcomeLead | null | undefined,
): LatestOperationalOutcome {
  const status = operationalLeadStatus(lead);
  const statusLabel = OPERATIONAL_STATUS_LABEL[status];
  if (!lead) {
    return {
      status,
      statusLabel,
      compactLine: null,
      explanation: null,
      notes: null,
      callbackAt: null,
      callbackLabel: null,
      updatedAt: null,
      updatedAtLabel: null,
      updatedById: null,
      rows: [],
    };
  }

  if (status === "follow_up") {
    const follow = parseOperationalFollowUp(lead);
    const explanation = follow ? followUpReasonDisplay(follow) : null;
    const notes =
      follow?.reasonId === "other" ? null : follow?.notes ?? null;
    const callbackLabel = formatOperationalDateTimeLong(follow?.callbackAt);
    const updatedAt = follow?.at ?? null;
    const updatedAtLabel = formatOperationalDateTimeLong(updatedAt);
    const rows: OperationalOutcomeRow[] = [{ label: "Status", value: statusLabel }];
    if (explanation) rows.push({ label: "Reason", value: explanation });
    if (notes) rows.push({ label: "Notes", value: notes });
    if (callbackLabel) rows.push({ label: "Callback", value: callbackLabel });
    if (updatedAtLabel) rows.push({ label: "Updated", value: updatedAtLabel });
    return {
      status,
      statusLabel,
      compactLine:
        compactLine([explanation, formatOperationalDateTime(follow?.callbackAt)]) ||
        "Callback scheduled",
      explanation,
      notes,
      callbackAt: follow?.callbackAt ?? null,
      callbackLabel,
      updatedAt,
      updatedAtLabel,
      updatedById: follow?.byAgentId ?? null,
      rows,
    };
  }

  if (status === "unsuccessful") {
    const row = parseOperationalUnsuccessful(lead);
    const explanation = row ? unsuccessfulReasonDisplay(row) : "Did not proceed";
    const notes = row?.reasonId === "other" ? null : row?.notes ?? null;
    const updatedAt = row?.at ?? null;
    const updatedAtLabel = formatOperationalDateTimeLong(updatedAt);
    const rows: OperationalOutcomeRow[] = [{ label: "Status", value: statusLabel }];
    if (explanation) rows.push({ label: "Reason", value: explanation });
    if (notes) rows.push({ label: "Notes", value: notes });
    if (updatedAtLabel) rows.push({ label: "Updated", value: updatedAtLabel });
    return {
      status,
      statusLabel,
      compactLine: compactLine([explanation]) || "Did not proceed",
      explanation,
      notes,
      callbackAt: null,
      callbackLabel: null,
      updatedAt,
      updatedAtLabel,
      updatedById: row?.byAgentId ?? null,
      rows,
    };
  }

  if (status === "contacted") {
    const updatedAt = parseRecordedAt(lead.kyc_completed_at);
    const updatedAtLabel = formatOperationalDateTimeLong(updatedAt);
    const rows: OperationalOutcomeRow[] = [{ label: "Status", value: statusLabel }];
    if (updatedAtLabel) rows.push({ label: "Updated", value: updatedAtLabel });
    return {
      status,
      statusLabel,
      compactLine: null,
      explanation: null,
      notes: null,
      callbackAt: null,
      callbackLabel: null,
      updatedAt,
      updatedAtLabel,
      updatedById: null,
      rows,
    };
  }

  if (status === "install_submitted") {
    return {
      status,
      statusLabel,
      compactLine: "Submitted for review · not independently verified",
      explanation: "Submitted for review · not independently verified",
      notes: null,
      callbackAt: null,
      callbackLabel: null,
      updatedAt: null,
      updatedAtLabel: null,
      updatedById: null,
      rows: [
        { label: "Status", value: statusLabel },
        {
          label: "Review",
          value: "Submitted for review · not independently verified",
        },
      ],
    };
  }

  if (status === "installed") {
    const updatedAt = parseRecordedAt(lead.installed_at);
    const updatedAtLabel = formatOperationalDateTimeLong(updatedAt);
    const rows: OperationalOutcomeRow[] = [
      { label: "Status", value: statusLabel },
      { label: "Record", value: "Installer reported complete" },
    ];
    if (updatedAtLabel) rows.push({ label: "Updated", value: updatedAtLabel });
    return {
      status,
      statusLabel,
      compactLine: compactLine([
        "Installer reported complete",
        formatOperationalDateTime(lead.installed_at),
      ]),
      explanation: "Installer reported complete",
      notes: null,
      callbackAt: null,
      callbackLabel: null,
      updatedAt,
      updatedAtLabel,
      updatedById: null,
      rows,
    };
  }

  return {
    status,
    statusLabel,
    compactLine: null,
    explanation: null,
    notes: null,
    callbackAt: null,
    callbackLabel: null,
    updatedAt: null,
    updatedAtLabel: null,
    updatedById: null,
    rows: [],
  };
}

export function operationalOutcomeUpdatedByLabel(input: {
  viewer: "installer" | "agent";
  updatedById: string | null;
  installerId?: string | null;
  installerName?: string | null;
}): string | null {
  const by = str(input.updatedById);
  if (!by) return null;
  if (input.viewer === "installer") return "You recorded this update";
  if (str(input.installerId) === by) {
    return str(input.installerName) || "Your installer";
  }
  return null;
}

export function operationalStatusDetail(
  lead: Pick<
    InboundLead,
    | "status"
    | "kyc_completed_at"
    | "installed_at"
    | "callback_at"
    | "metadata"
    | "kyc_outcome"
    | "airtel_sr_number"
  >,
): string | null {
  return latestOperationalOutcome(lead).compactLine;
}

export function isOperationalTerminal(
  lead: Pick<InboundLead, "status" | "metadata" | "kyc_outcome" | "installed_at">,
): boolean {
  const op = operationalLeadStatus(lead);
  return op === "installed" || op === "unsuccessful";
}

export type StatusSheetAction = "contacted" | "follow_up" | "unsuccessful" | "installed";

export function availableInstallerStatusActions(input: {
  operational: OperationalLeadStatus;
  hasContacted: boolean;
  isCurrentHandler: boolean;
  product?: string | null;
}): StatusSheetAction[] {
  if (String(input.product ?? "").trim().toLowerCase() === "safaricom") {
    return [];
  }
  if (!input.isCurrentHandler) return [];
  if (input.operational === "installed") return [];
  if (input.operational === "install_submitted") return [];
  if (input.operational === "unsuccessful") return [];
  const actions: StatusSheetAction[] = [];
  if (input.operational === "assigned" || input.operational === "follow_up") {
    actions.push("contacted");
  }
  if (input.operational !== "follow_up") actions.push("follow_up");
  actions.push("unsuccessful");
  actions.push("installed");
  return actions;
}

export function installerStatusActionEnabled(input: {
  action: StatusSheetAction;
  hasContacted: boolean;
  operational: OperationalLeadStatus;
  installerId?: string | null;
}): { enabled: boolean; hint: string | null } {
  if (input.action === "installed") {
    const ready =
      input.hasContacted || input.operational === "contacted";
    return ready
      ? { enabled: true, hint: null }
      : {
          enabled: false,
          hint: "Mark as Contacted first, then record the installation.",
        };
  }
  if (!statusActionUsesExistingOutcome(input.action, input.installerId)) {
    return { enabled: false, hint: "Not available yet" };
  }
  return { enabled: true, hint: null };
}

export function statusActionUsesExistingOutcome(
  action: StatusSheetAction,
  installerId?: string | null,
): boolean {
  if (action === "contacted" || action === "installed") return true;
  return (
    (action === "follow_up" || action === "unsuccessful") &&
    areOperationalOutcomesEnabled(installerId)
  );
}

export function liveInstallerStatusActions(input: {
  operational: OperationalLeadStatus;
  hasContacted: boolean;
  isCurrentHandler: boolean;
  installerId?: string | null;
  product?: string | null;
}): StatusSheetAction[] {
  return availableInstallerStatusActions(input).filter((action) => {
    const state = installerStatusActionEnabled({
      action,
      hasContacted: input.hasContacted,
      operational: input.operational,
      installerId: input.installerId,
    });
    return state.enabled;
  });
}

export function operationalOutcomeAlert(input: {
  error?: string | null;
  statusCode?: number;
}): { title: string; message: string } {
  const message = String(input.error ?? "").trim() || "Try again.";
  if (
    input.statusCode === 403 ||
    /not your lead|not enabled for this installer/i.test(message)
  ) {
    return { title: "Not allowed", message };
  }
  if (
    input.statusCode === 503 ||
    /not enabled yet/i.test(message)
  ) {
    return { title: "Not available", message };
  }
  return { title: "Could not update", message };
}
