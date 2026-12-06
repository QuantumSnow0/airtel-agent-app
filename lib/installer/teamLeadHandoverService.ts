import { supabase } from "../supabase";
import {
  parseHandoverRow,
  type EligibleHandoverInstaller,
  type TeamLeadHandover,
} from "./teamLeadHandover";

function rpcMessage(error: { message?: string; code?: string } | null): string {
  if (!error) return "";
  return `${error.code ?? ""} ${error.message ?? ""}`.trim();
}

export async function fetchEligibleHandoverInstallers(
  leadId: string,
  search?: string,
): Promise<{ installers: EligibleHandoverInstaller[]; error: string | null }> {
  const { data, error } = await supabase.rpc("list_eligible_handover_installers", {
    p_lead_id: leadId,
    p_search: search?.trim() || null,
  });
  if (error) return { installers: [], error: rpcMessage(error) };
  const installers: EligibleHandoverInstaller[] = [];
  for (const raw of Array.isArray(data) ? data : []) {
    const row = raw as Record<string, unknown>;
    if (typeof row.id !== "string") continue;
    installers.push({
      id: row.id,
      name: typeof row.name === "string" && row.name.trim() ? row.name : "Installer",
      town: typeof row.town === "string" ? row.town : null,
      area: typeof row.area === "string" ? row.area : null,
      coverageLabel:
        typeof row.coverage_label === "string" ? row.coverage_label : null,
    });
  }
  return { installers, error: null };
}

export async function fetchPendingTeamLeadHandover(
  leadId: string,
): Promise<TeamLeadHandover | null> {
  const { data, error } = await supabase.rpc("get_pending_team_lead_handover", {
    p_lead_id: leadId,
  });
  if (error || !data) return null;
  return parseHandoverRow(data as Record<string, unknown>);
}

export async function fetchIncomingTeamLeadHandovers(): Promise<TeamLeadHandover[]> {
  const { data, error } = await supabase.rpc("list_my_incoming_team_lead_handovers");
  if (error || !Array.isArray(data)) return [];
  return data
    .map((row) => parseHandoverRow(row as Record<string, unknown>))
    .filter((row): row is TeamLeadHandover => !!row);
}

export async function requestTeamLeadHandover(input: {
  leadId: string;
  toInstallerId: string;
  reason: string;
}): Promise<{ handover: TeamLeadHandover | null; error: string | null }> {
  const { data, error } = await supabase.rpc("request_team_lead_handover", {
    p_lead_id: input.leadId,
    p_to_installer_id: input.toInstallerId,
    p_reason: input.reason,
  });
  if (error) return { handover: null, error: rpcMessage(error) };
  return {
    handover: parseHandoverRow(data as Record<string, unknown>),
    error: null,
  };
}

export async function cancelTeamLeadHandover(
  handoverId: string,
): Promise<{ handover: TeamLeadHandover | null; error: string | null }> {
  const { data, error } = await supabase.rpc("cancel_team_lead_handover", {
    p_handover_id: handoverId,
  });
  if (error) return { handover: null, error: rpcMessage(error) };
  return {
    handover: parseHandoverRow(data as Record<string, unknown>),
    error: null,
  };
}

export async function acceptTeamLeadHandover(
  handoverId: string,
): Promise<{ handover: TeamLeadHandover | null; error: string | null }> {
  const { data, error } = await supabase.rpc("accept_team_lead_handover", {
    p_handover_id: handoverId,
  });
  if (error) return { handover: null, error: rpcMessage(error) };
  return {
    handover: parseHandoverRow(data as Record<string, unknown>),
    error: null,
  };
}

export async function declineTeamLeadHandover(
  handoverId: string,
): Promise<{ handover: TeamLeadHandover | null; error: string | null }> {
  const { data, error } = await supabase.rpc("decline_team_lead_handover", {
    p_handover_id: handoverId,
  });
  if (error) return { handover: null, error: rpcMessage(error) };
  return {
    handover: parseHandoverRow(data as Record<string, unknown>),
    error: null,
  };
}
