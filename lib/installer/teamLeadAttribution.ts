/**
 * Resolve display names / installer contact for team leads.
 *
 * Agents RLS only allows self/admin SELECT. Existing authorized paths:
 * - list_installer_team_roster (current team; membership-dependent)
 * - get_my_assigned_installer (originating agent's current installer)
 *
 * Historical attribution after a team transfer is not membership-safe
 * without a dedicated lead-scoped RPC. This module never queries arbitrary
 * agents rows and never surfaces RPC/permission errors in the UI.
 */

import { pickAgentPhone } from "./teamHelpers";

export const ATTRIBUTED_AGENT_FALLBACK = "a team agent";
export const HANDLING_INSTALLER_FALLBACK = "your installer";

export type TeamLeadPartyProfile = {
  agentId: string;
  name: string | null;
  phone: string | null;
};

type RosterRow = {
  id?: string;
  name?: string | null;
  airtel_phone?: string | null;
  safaricom_phone?: string | null;
};

export function submitterAttributionLabel(resolvedName: string | null | undefined): string {
  const name = resolvedName?.trim();
  return name || ATTRIBUTED_AGENT_FALLBACK;
}

export function handlingInstallerLabel(resolvedName: string | null | undefined): string {
  const name = resolvedName?.trim();
  return name || HANDLING_INSTALLER_FALLBACK;
}

export function profileFromRosterRow(
  agentId: string,
  row: RosterRow | null | undefined,
): TeamLeadPartyProfile | null {
  if (!row?.id || row.id !== agentId) return null;
  const name = typeof row.name === "string" ? row.name.trim() : "";
  const phone = pickAgentPhone({
    airtel_phone: row.airtel_phone ?? null,
    safaricom_phone: row.safaricom_phone ?? null,
  });
  if (!name && !phone) return { agentId, name: null, phone: null };
  return { agentId, name: name || null, phone };
}

export async function fetchTeamLeadPartyProfile(
  agentId: string | null | undefined,
): Promise<TeamLeadPartyProfile | null> {
  const id = agentId?.trim();
  if (!id) return null;
  try {
    const { supabase } = await import("../supabase");
    const { data, error } = await supabase.rpc("list_installer_team_roster", {
      p_agent_ids: [id],
    });
    if (error || !Array.isArray(data)) return null;
    const row = (data as RosterRow[]).find((r) => r?.id === id);
    return profileFromRosterRow(id, row);
  } catch {
    return null;
  }
}

export async function fetchHandlingInstallerContact(
  viewerId: string,
  installerId: string | null | undefined,
): Promise<TeamLeadPartyProfile | null> {
  const handlerId = installerId?.trim();
  if (!viewerId.trim() || !handlerId) return null;

  try {
    const { supabase } = await import("../supabase");
    const { data, error } = await supabase.rpc("get_my_assigned_installer");
    if (!error) {
      const row = (Array.isArray(data) ? data[0] : data) as
        | {
            installer_id?: string;
            name?: string | null;
            airtel_phone?: string | null;
            safaricom_phone?: string | null;
          }
        | null;
      const rpcId = row?.installer_id ? String(row.installer_id) : "";
      if (rpcId === handlerId) {
        const name = typeof row?.name === "string" ? row.name.trim() : "";
        const phone = pickAgentPhone({
          airtel_phone: row?.airtel_phone ?? null,
          safaricom_phone: row?.safaricom_phone ?? null,
        });
        return { agentId: handlerId, name: name || null, phone };
      }
    }
  } catch {
    // fall through to roster
  }

  return fetchTeamLeadPartyProfile(handlerId);
}
