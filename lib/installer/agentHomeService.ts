import { supabase } from "../supabase";
import { parseGooglePlace } from "../google-places/parseGooglePlace";
import { coverageLabel } from "./teamHelpers";
import { countAgentLeadStats } from "./agentHomeHelpers";
import { fetchIncomingTeamInvitations } from "./teamService";

export type AgentAssignedInstaller = {
  installerId: string;
  name: string | null;
  phone: string | null;
  locationLabel: string | null;
  membershipStartedAt: string | null;
  contactAvailable: boolean;
  /** True when name/phone came from get_my_assigned_installer RPC */
  profileFromRpc: boolean;
};

export type AgentHomeLeadRow = {
  id: string;
  customer_name: string;
  primary_phone: string | null;
  product: string | null;
  status: string;
  installation_town: string | null;
  installation_area: string | null;
  county: string | null;
  created_at: string;
  updated_at: string | null;
  installed_at: string | null;
};

export type AgentHomeSnapshot = {
  membership: {
    installerId: string;
    startedAt: string | null;
  } | null;
  installer: AgentAssignedInstaller | null;
  pendingInviteCount: number;
  leads: AgentHomeLeadRow[];
  stats: {
    myLeads: number;
    successfulInstalls: number;
    pendingInstalls: number;
    newLeads: number;
  };
  installerRpcMissing: boolean;
  error: string | null;
  loading: boolean;
};

type RpcInstallerRow = {
  installer_id?: string;
  name?: string | null;
  airtel_phone?: string | null;
  safaricom_phone?: string | null;
  town?: string | null;
  area?: string | null;
  working_place?: unknown;
  started_at?: string | null;
};

function isMissingRpcError(message: string | undefined): boolean {
  if (!message) return false;
  const m = message.toLowerCase();
  return (
    m.includes("could not find the function") ||
    m.includes("does not exist") ||
    m.includes("get_my_assigned_installer")
  );
}

async function resolveInstallerNameFromNotifications(
  agentId: string,
  installerId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from("notifications")
    .select("metadata, related_id")
    .eq("agent_id", agentId)
    .eq("type", "TEAM_INVITATION")
    .order("created_at", { ascending: false })
    .limit(20);

  for (const row of data ?? []) {
    const meta = (row.metadata ?? {}) as Record<string, unknown>;
    const metaInstallerId =
      typeof meta.installerId === "string"
        ? meta.installerId
        : typeof meta.installer_id === "string"
          ? meta.installer_id
          : null;
    if (metaInstallerId && metaInstallerId !== installerId) continue;
    if (typeof meta.installerName === "string" && meta.installerName.trim()) {
      return meta.installerName.trim();
    }
  }
  return null;
}

async function fetchAssignedInstallerViaRpc(): Promise<{
  installer: AgentAssignedInstaller | null;
  missing: boolean;
}> {
  const { data, error } = await supabase.rpc("get_my_assigned_installer");
  if (error) {
    return { installer: null, missing: isMissingRpcError(error.message) };
  }
  const row = (Array.isArray(data) ? data[0] : data) as RpcInstallerRow | null;
  if (!row?.installer_id) {
    return { installer: null, missing: false };
  }
  const phone =
    (typeof row.airtel_phone === "string" && row.airtel_phone) ||
    (typeof row.safaricom_phone === "string" && row.safaricom_phone) ||
    null;
  const locationLabel = coverageLabel({
    town: row.town ?? null,
    area: row.area ?? null,
    working_place: row.working_place ?? null,
  });
  return {
    missing: false,
    installer: {
      installerId: String(row.installer_id),
      name: typeof row.name === "string" && row.name.trim() ? row.name.trim() : null,
      phone,
      locationLabel: locationLabel === "—" ? null : locationLabel,
      membershipStartedAt: row.started_at ?? null,
      contactAvailable: !!phone,
      profileFromRpc: true,
    },
  };
}

export async function fetchAgentHomeSnapshot(
  agentId: string,
): Promise<AgentHomeSnapshot> {
  const emptyStats = {
    myLeads: 0,
    successfulInstalls: 0,
    pendingInstalls: 0,
    newLeads: 0,
  };

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const [membershipRes, leadsRes, statsRowsRes, invitesRes, rpcRes] =
    await Promise.all([
      supabase
        .from("installer_team_memberships")
        .select("installer_id, started_at, status")
        .eq("agent_id", agentId)
        .eq("status", "active")
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("inbound_leads")
        .select(
          "id, customer_name, primary_phone, product, status, installation_town, installation_area, county, created_at, updated_at, installed_at",
        )
        .eq("submitted_by_agent_id", agentId)
        .order("created_at", { ascending: false })
        .limit(8),
      supabase
        .from("inbound_leads")
        .select("status, created_at, installed_at, updated_at")
        .eq("submitted_by_agent_id", agentId)
        .limit(500),
      fetchIncomingTeamInvitations(),
      fetchAssignedInstallerViaRpc(),
    ]);

  if (membershipRes.error) {
    return {
      membership: null,
      installer: null,
      pendingInviteCount: 0,
      leads: [],
      stats: emptyStats,
      installerRpcMissing: rpcRes.missing,
      error: membershipRes.error.message,
      loading: false,
    };
  }

  if (leadsRes.error || statsRowsRes.error) {
    return {
      membership: membershipRes.data
        ? {
            installerId: String(membershipRes.data.installer_id),
            startedAt: membershipRes.data.started_at ?? null,
          }
        : null,
      installer: null,
      pendingInviteCount: 0,
      leads: [],
      stats: emptyStats,
      installerRpcMissing: rpcRes.missing,
      error: leadsRes.error?.message ?? statsRowsRes.error?.message ?? null,
      loading: false,
    };
  }

  const leads = (leadsRes.data ?? []) as AgentHomeLeadRow[];
  const stats = countAgentLeadStats(statsRowsRes.data ?? [], monthStart);
  const pendingInviteCount = (invitesRes.invitations ?? []).filter(
    (i) => i.status === "pending" && !i.isExpired,
  ).length;

  const membership = membershipRes.data
    ? {
        installerId: String(membershipRes.data.installer_id),
        startedAt: membershipRes.data.started_at ?? null,
      }
    : null;

  let installer: AgentAssignedInstaller | null = null;
  let installerRpcMissing = rpcRes.missing;

  if (rpcRes.installer) {
    installer = rpcRes.installer;
  } else if (membership) {
    const name = await resolveInstallerNameFromNotifications(
      agentId,
      membership.installerId,
    );
    installer = {
      installerId: membership.installerId,
      name,
      phone: null,
      locationLabel: null,
      membershipStartedAt: membership.startedAt,
      contactAvailable: false,
      profileFromRpc: false,
    };
  }

  return {
    membership,
    installer,
    pendingInviteCount,
    leads,
    stats,
    installerRpcMissing,
    error: null,
    loading: false,
  };
}

/** Agent working location label for homepage header. */
export function agentWorkingLocationLabel(
  workingPlace: unknown,
  town?: string | null,
): string {
  const place = parseGooglePlace(workingPlace);
  if (place?.name) return place.name;
  if (town?.trim()) return town.trim();
  return "Set location";
}
