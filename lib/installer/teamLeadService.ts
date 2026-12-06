import { fetchInboundLeadById } from "../dispatch/leadDetailService";
import { supabase } from "../supabase";
import { fetchTeamLeadPartyProfile } from "./teamLeadAttribution";
import { canInstallerAccessAssignedLead } from "./teamLeadQueue";
import type { IncomingTeamLeadDetail } from "./teamLeadQueue";
import { mapInboundLeadToTeamPopup } from "./teamLeadMapping";

export type { IncomingTeamLeadDetail } from "./teamLeadQueue";

export async function fetchTeamLeadSubmitterName(
  agentId: string | null | undefined,
): Promise<string | null> {
  const profile = await fetchTeamLeadPartyProfile(agentId);
  return profile?.name?.trim() || null;
}

export async function fetchAuthorizedIncomingTeamLead(
  installerId: string,
  leadId: string,
): Promise<{
  detail: IncomingTeamLeadDetail | null;
  unauthorized: boolean;
  error: string | null;
}> {
  const { lead, error } = await fetchInboundLeadById(leadId);
  if (error || !lead) {
    const missing = /not found|0 rows|PGRST116/i.test(error ?? "");
    return {
      detail: null,
      unauthorized: missing,
      error: error ?? "Lead not found",
    };
  }

  const allowed = canInstallerAccessAssignedLead({
    installerId,
    assignedAgentId: lead.assigned_agent_id,
    responsibleInstallerId: lead.responsible_installer_id,
  });
  if (!allowed) {
    return { detail: null, unauthorized: true, error: "Not authorized" };
  }

  const submitterName = await fetchTeamLeadSubmitterName(
    lead.submitted_by_agent_id,
  );
  return {
    detail: mapInboundLeadToTeamPopup(lead, submitterName),
    unauthorized: false,
    error: null,
  };
}

export async function fetchRecentTeamAssignedLeadIds(
  installerId: string,
  sinceIso: string,
): Promise<string[]> {
  const { data, error } = await supabase
    .from("notifications")
    .select("related_id, metadata, created_at")
    .eq("agent_id", installerId)
    .eq("type", "LEAD_TEAM_ASSIGNED")
    .gte("created_at", sinceIso)
    .order("created_at", { ascending: true });

  if (error || !Array.isArray(data)) return [];

  const ids: string[] = [];
  const seen = new Set<string>();
  for (const row of data as {
    related_id?: string | null;
    metadata?: Record<string, unknown> | null;
  }[]) {
    const fromMeta =
      typeof row.metadata?.leadId === "string" ? row.metadata.leadId : null;
    const id = (fromMeta || row.related_id || "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}
