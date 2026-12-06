import { supabase } from "../supabase";
import {
  INSTALLER_HOME_LEAD_SELECT,
  countInstallerHomeInstalled,
  countInstallerHomeLeads,
  pointsFromInstallerHomeRows,
  type InstallerHomeLeadCounts,
  type InstallerHomeLeadPoint,
  type InstallerHomeLeadRow,
} from "./installerHomeStats";

function asRows(data: unknown): InstallerHomeLeadRow[] {
  return Array.isArray(data) ? (data as InstallerHomeLeadRow[]) : [];
}

/**
 * Installer-scoped inbound rows only (RLS: assigned + own submissions).
 * Classification is applied client-side with isTeamDirectAssignedLead.
 */
export async function fetchInstallerHomeLeadRows(
  installerId: string,
): Promise<InstallerHomeLeadRow[]> {
  const [assignedRes, submittedRes] = await Promise.all([
    supabase
      .from("inbound_leads")
      .select(INSTALLER_HOME_LEAD_SELECT)
      .eq("assigned_agent_id", installerId)
      .limit(2000),
    supabase
      .from("inbound_leads")
      .select(INSTALLER_HOME_LEAD_SELECT)
      .eq("submitted_by_agent_id", installerId)
      .limit(500),
  ]);

  if (assignedRes.error) {
    console.warn("installerHomeStats assigned:", assignedRes.error.message);
  }
  if (submittedRes.error) {
    console.warn("installerHomeStats submitted:", submittedRes.error.message);
  }

  return [...asRows(assignedRes.data), ...asRows(submittedRes.data)];
}

async function fetchInstallerRegistrationInstallIds(
  installerId: string,
): Promise<string[]> {
  const { data, error } = await supabase
    .from("customer_registrations")
    .select("id")
    .eq("agent_id", installerId)
    .eq("commission_exempt", false)
    .eq("status", "installed")
    .limit(2000);
  if (error) {
    console.warn("installerHomeStats registrations:", error.message);
    return [];
  }
  return (data ?? [])
    .map((row) => String((row as { id?: string }).id ?? "").trim())
    .filter(Boolean);
}

export async function fetchInstallerHomeLeadStats(installerId: string): Promise<{
  counts: InstallerHomeLeadCounts;
  points: InstallerHomeLeadPoint[];
  error: string | null;
}> {
  const [rows, registrationIds] = await Promise.all([
    fetchInstallerHomeLeadRows(installerId),
    fetchInstallerRegistrationInstallIds(installerId),
  ]);
  const points = pointsFromInstallerHomeRows(rows, installerId);
  const leadCounts = countInstallerHomeLeads(rows, installerId);
  return {
    counts: {
      myLeads: leadCounts.myLeads,
      agentLeads: leadCounts.agentLeads,
      installed: countInstallerHomeInstalled(points, registrationIds),
    },
    points,
    error: null,
  };
}
