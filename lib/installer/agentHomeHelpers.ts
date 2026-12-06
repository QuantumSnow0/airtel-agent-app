import type { LeadStatus } from "../dispatch/types";
import { formatLeadStatusLabel } from "../../constants/leadStatuses";

export type AgentLeadBadgeTone = "new" | "follow_up" | "scheduled" | "installed" | "muted";

export type AgentLeadBadge = {
  label: string;
  tone: AgentLeadBadgeTone;
};

const PENDING_INSTALL_STATUSES = new Set<string>([
  "assigned",
  "kyc_in_progress",
  "kyc_completed",
  "pending_install",
]);

const NEW_LEAD_STATUSES = new Set<string>(["pending_dispatch", "offered"]);

export function isPendingInstallStatus(status: string | null | undefined): boolean {
  return !!status && PENDING_INSTALL_STATUSES.has(status);
}

export function isSuccessfulInstallStatus(status: string | null | undefined): boolean {
  return status === "installed";
}

export function isNewLeadStatus(status: string | null | undefined): boolean {
  return !!status && NEW_LEAD_STATUSES.has(status);
}

/** Map inbound lead status to homepage badge (design: New / Follow-up / Scheduled). */
export function agentLeadStatusBadge(
  status: LeadStatus | string | null | undefined,
): AgentLeadBadge {
  if (!status) return { label: "Unknown", tone: "muted" };
  if (NEW_LEAD_STATUSES.has(status)) {
    return { label: "New", tone: "new" };
  }
  if (status === "pending_install") {
    return { label: "Scheduled", tone: "scheduled" };
  }
  if (status === "installed") {
    return { label: "Installed", tone: "installed" };
  }
  if (
    status === "assigned" ||
    status === "kyc_in_progress" ||
    status === "kyc_completed" ||
    status === "deferred" ||
    status === "needs_reassignment" ||
    status === "admin_queue"
  ) {
    return { label: "Follow-up", tone: "follow_up" };
  }
  return {
    label: formatLeadStatusLabel(status),
    tone: "muted",
  };
}

export function agentLeadProductLabel(
  product: string | null | undefined,
): string {
  if (product === "safaricom") return "Safaricom 5G";
  if (product === "airtel") return "Airtel 5G";
  return product?.trim() || "Lead";
}

export function agentLeadLocationLabel(input: {
  installation_town?: string | null;
  installation_area?: string | null;
  county?: string | null;
}): string {
  const parts = [
    input.installation_area,
    input.installation_town,
    input.county,
  ].filter((p): p is string => !!p && p.trim().length > 0);
  if (!parts.length) return "—";
  return parts[0]!;
}

function isSameMonth(iso: string | null | undefined, now: Date): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return false;
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
}

export function countAgentLeadStats(
  leads: {
    status?: string | null;
    created_at?: string | null;
    installed_at?: string | null;
    updated_at?: string | null;
  }[],
  now = new Date(),
): {
  myLeads: number;
  successfulInstalls: number;
  pendingInstalls: number;
  newLeads: number;
} {
  let successfulInstalls = 0;
  let pendingInstalls = 0;
  let newLeads = 0;

  for (const lead of leads) {
    if (isSuccessfulInstallStatus(lead.status)) {
      const when = lead.installed_at ?? lead.updated_at ?? lead.created_at;
      if (isSameMonth(when, now)) successfulInstalls += 1;
    }
    if (isPendingInstallStatus(lead.status)) pendingInstalls += 1;
    if (isNewLeadStatus(lead.status)) newLeads += 1;
  }

  return {
    myLeads: leads.length,
    successfulInstalls,
    pendingInstalls,
    newLeads,
  };
}

export function cleanAgentGreeting(greeting: string): string {
  const cleaned = greeting
    .replace(/\s*👋\s*,?/g, "")
    .replace(/,$/, "")
    .trim();
  return cleaned || "Hello";
}

export function resolveAgentInstallerChatTarget(input: {
  installerId?: string | null;
  conversationId?: string | null;
}): { peerId: string; conversationId: string | null } | null {
  const peerId = String(input.installerId ?? "").trim();
  if (!peerId) return null;
  const conversationId = String(input.conversationId ?? "").trim() || null;
  return { peerId, conversationId };
}
