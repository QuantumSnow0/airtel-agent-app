import type { InboundLead } from "../dispatch/types";
import { operationalLeadStatus } from "./leadOperationalStatus";
import { teamLeadPackageLine } from "./teamLeadDetailsPresentation";

export type AgentWorkflowFilter =
  | "all"
  | "assigned"
  | "in_progress"
  | "installed";

export type AgentWorkflowMetrics = {
  total: number;
  assigned: number;
  inProgress: number;
  installed: number;
};

const IN_PROGRESS = new Set([
  "kyc_in_progress",
  "kyc_completed",
  "pending_install",
  "deferred",
]);

export function agentWorkflowBucket(
  status: string | null | undefined,
  lead?: Pick<
    InboundLead,
    "status" | "kyc_completed_at" | "installed_at" | "callback_at" | "metadata" | "kyc_outcome"
  >,
): AgentWorkflowFilter | "other" {
  if (lead) {
    const op = operationalLeadStatus(lead);
    if (op === "installed") return "installed";
    if (op === "assigned") return "assigned";
    if (
      op === "contacted" ||
      op === "follow_up" ||
      op === "install_submitted"
    ) {
      return "in_progress";
    }
    return "other";
  }
  if (status === "installed") return "installed";
  if (status === "pending_install") return "in_progress";
  if (status === "assigned") return "assigned";
  if (status && IN_PROGRESS.has(status)) return "in_progress";
  return "other";
}

export function countAgentWorkflowMetrics(
  leads: Array<{ status?: string | null } & Partial<InboundLead>>,
): AgentWorkflowMetrics {
  const metrics: AgentWorkflowMetrics = {
    total: leads.length,
    assigned: 0,
    inProgress: 0,
    installed: 0,
  };
  for (const lead of leads) {
    const bucket = agentWorkflowBucket(lead.status, lead as InboundLead);
    if (bucket === "assigned") metrics.assigned += 1;
    if (bucket === "in_progress") metrics.inProgress += 1;
    if (bucket === "installed") metrics.installed += 1;
  }
  return metrics;
}

export function agentWorkflowLocationLabel(lead: {
  installation_area?: string | null;
  installation_town?: string | null;
  county?: string | null;
}): string | null {
  const area = lead.installation_area?.trim();
  const town = lead.installation_town?.trim();
  const county = lead.county?.trim();
  const locality = area || town;
  if (locality && county && locality.toLowerCase() !== county.toLowerCase()) {
    return `${locality}, ${county}`;
  }
  return locality || county || null;
}

export function matchesAgentLeadSearch(
  lead: InboundLead,
  query: string,
  installerName?: string | null,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = [
    lead.customer_name,
    agentWorkflowLocationLabel(lead),
    teamLeadPackageLine(lead),
    lead.preferred_package,
    lead.plan_label,
    installerName,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

export function filterAgentWorkflowLeads(
  leads: InboundLead[],
  filter: AgentWorkflowFilter,
  query: string,
  installerNameById: ReadonlyMap<string, string>,
  installerIdForLead: (lead: InboundLead) => string | null,
): InboundLead[] {
  return leads.filter((lead) => {
    const bucket = agentWorkflowBucket(lead.status, lead);
    if (filter !== "all" && bucket !== filter) return false;
    const installerId = installerIdForLead(lead);
    const installerName = installerId
      ? installerNameById.get(installerId) ?? null
      : null;
    return matchesAgentLeadSearch(lead, query, installerName);
  });
}

export const AGENT_LEAD_AVATAR_TONES = [
  { bg: "#FFE4E6", fg: "#E11D48" },
  { bg: "#EDE9FE", fg: "#6D28D9" },
  { bg: "#DBEAFE", fg: "#2563EB" },
  { bg: "#DCFCE7", fg: "#15803D" },
] as const;

export function agentLeadAvatarTone(seed: string): { bg: string; fg: string } {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash + seed.charCodeAt(i) * (i + 1)) % AGENT_LEAD_AVATAR_TONES.length;
  }
  return AGENT_LEAD_AVATAR_TONES[hash] ?? AGENT_LEAD_AVATAR_TONES[0];
}
