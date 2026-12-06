import { supabase } from "../supabase";
import { coverageFromInviteMetadata } from "./teamInviteQueue";
import {
  mapInviteAgentLocation,
  sortAvailableAgentsByDistance,
} from "./inviteAgentLocationFormat";
import { normalizeTeamInviteShortCode } from "./teamInviteLinks";
import {
  formatAgentCoverage,
  isActionablePersonalPendingInvite,
  isInvitationExpired,
  isOpenShareLinkInvitation,
  membershipDirectoryStatus,
} from "./teamHelpers";
import type {
  AvailableAgent,
  IncomingTeamInvitation,
  TeamActivityItem,
  TeamAgentMetrics,
  TeamAgentProfile,
  TeamAttributedLead,
  TeamHomePreviewMember,
  TeamMemberRow,
  TeamPendingInviteRow,
  InstallerCreatedInvitation,
} from "./teamTypes";

type MembershipRow = {
  id: string;
  installer_id: string;
  agent_id: string;
  status: "active" | "ended";
  source: string;
  started_at: string;
  ended_at: string | null;
};

type InvitationRow = {
  id: string;
  installer_id: string;
  invitee_agent_id: string | null;
  status: string;
  expires_at: string;
  created_at: string;
  short_code?: string | null;
};

type AgentRow = {
  id: string;
  name: string | null;
  airtel_phone: string | null;
  safaricom_phone: string | null;
  status: string | null;
  town: string | null;
  area: string | null;
  working_place: unknown | null;
  created_at: string | null;
};

function emptyProfile(agentId: string): TeamAgentProfile {
  return {
    id: agentId,
    name: null,
    airtel_phone: null,
    safaricom_phone: null,
    status: null,
    town: null,
    area: null,
    working_place: null,
    created_at: null,
    profileAvailable: false,
  };
}

function mapAgentRow(row: AgentRow): TeamAgentProfile {
  return {
    id: row.id,
    name: row.name,
    airtel_phone: row.airtel_phone,
    safaricom_phone: row.safaricom_phone,
    status: row.status,
    town: row.town,
    area: row.area,
    working_place: row.working_place,
    created_at: row.created_at,
    profileAvailable: true,
  };
}

/**
 * Agents RLS only allows self/admin SELECT. Prefer roster RPC when present;
 * fall back to a direct select (usually empty for teammates).
 */
async function loadAgentProfiles(
  agentIds: string[],
): Promise<Map<string, TeamAgentProfile>> {
  const map = new Map<string, TeamAgentProfile>();
  const unique = [...new Set(agentIds.filter(Boolean))];
  if (!unique.length) return map;

  const { data: rpcData, error: rpcError } = await supabase.rpc(
    "list_installer_team_roster",
    { p_agent_ids: unique },
  );

  if (!rpcError && Array.isArray(rpcData)) {
    for (const raw of rpcData as AgentRow[]) {
      if (raw?.id) map.set(raw.id, mapAgentRow(raw));
    }
    return map;
  }

  const { data, error } = await supabase
    .from("agents")
    .select(
      "id, name, airtel_phone, safaricom_phone, status, town, area, working_place, created_at",
    )
    .in("id", unique);

  if (!error && Array.isArray(data)) {
    for (const raw of data as AgentRow[]) {
      if (raw?.id) map.set(raw.id, mapAgentRow(raw));
    }
  }

  return map;
}

async function loadMetrics(
  installerId: string,
  agentId: string,
): Promise<TeamAgentMetrics | null> {
  const { data, error } = await supabase.rpc("team_agent_metric_buckets", {
    p_installer_id: installerId,
    p_agent_id: agentId,
  });

  if (error) {
    console.warn("team_agent_metric_buckets:", error.message);
    return null;
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== "object") return null;

  return {
    inboundLeadsTotal: Number((row as any).inbound_leads_total ?? 0),
    inboundLeadsInstalled: Number((row as any).inbound_leads_installed ?? 0),
    registrationsInstalled: Number((row as any).registrations_installed ?? 0),
  };
}

export async function requireInstallerSession(): Promise<{
  userId: string;
  isInstaller: boolean;
} | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("agents")
    .select("is_installer")
    .eq("id", user.id)
    .maybeSingle();

  return {
    userId: user.id,
    isInstaller: !!(data as { is_installer?: boolean } | null)?.is_installer,
  };
}

export async function fetchInstallerTeamDirectory(installerId: string): Promise<{
  members: TeamMemberRow[];
  pending: TeamPendingInviteRow[];
  profilesAvailable: boolean;
  error: string | null;
}> {
  const [membershipRes, inviteQuery] = await Promise.all([
    supabase
      .from("installer_team_memberships")
      .select("id, installer_id, agent_id, status, source, started_at, ended_at")
      .eq("installer_id", installerId)
      .order("started_at", { ascending: false }),
    supabase
      .from("installer_team_invitations")
      .select(
        "id, installer_id, invitee_agent_id, status, expires_at, created_at, short_code",
      )
      .eq("installer_id", installerId)
      .eq("status", "pending")
      .order("created_at", { ascending: false }),
  ]);

  let inviteRes = inviteQuery;
  if (inviteRes.error && /short_code/i.test(inviteRes.error.message)) {
    inviteRes = await supabase
      .from("installer_team_invitations")
      .select(
        "id, installer_id, invitee_agent_id, status, expires_at, created_at",
      )
      .eq("installer_id", installerId)
      .eq("status", "pending")
      .order("created_at", { ascending: false });
  }

  if (membershipRes.error) {
    return {
      members: [],
      pending: [],
      profilesAvailable: false,
      error: membershipRes.error.message,
    };
  }
  if (inviteRes.error) {
    return {
      members: [],
      pending: [],
      profilesAvailable: false,
      error: inviteRes.error.message,
    };
  }

  const memberships = (membershipRes.data ?? []) as MembershipRow[];
  const activeAgentIds = new Set(
    memberships.filter((m) => m.status === "active").map((m) => m.agent_id),
  );
  const invitations = ((inviteRes.data ?? []) as InvitationRow[]).filter(
    (inv) => {
      if (isInvitationExpired(inv.expires_at)) return false;
      if (isOpenShareLinkInvitation(inv.invitee_agent_id)) return true;
      return isActionablePersonalPendingInvite(
        { inviteeAgentId: inv.invitee_agent_id, expiresAt: inv.expires_at },
        activeAgentIds,
      );
    },
  );

  const profileIds = [
    ...memberships.map((m) => m.agent_id),
    ...invitations
      .map((i) => i.invitee_agent_id)
      .filter((id): id is string => !!id),
  ];
  const profiles = await loadAgentProfiles(profileIds);
  const profilesAvailable = [...profiles.values()].some((p) => p.profileAvailable);

  const members: TeamMemberRow[] = [];
  const metricChunk = 4;
  for (let i = 0; i < memberships.length; i += metricChunk) {
    const chunk = memberships.slice(i, i + metricChunk);
    const rows = await Promise.all(
      chunk.map(async (m) => {
        const metrics = await loadMetrics(installerId, m.agent_id);
        const profile = profiles.get(m.agent_id) ?? emptyProfile(m.agent_id);
        return {
          kind: "member" as const,
          membershipId: m.id,
          agentId: m.agent_id,
          membershipStatus: m.status,
          source: m.source,
          startedAt: m.started_at,
          endedAt: m.ended_at,
          directoryStatus: membershipDirectoryStatus(m.status),
          profile,
          metrics,
        };
      }),
    );
    members.push(...rows);
  }

  const pending: TeamPendingInviteRow[] = invitations.map((inv) => ({
    kind: "invite" as const,
    invitationId: inv.id,
    inviteeAgentId: inv.invitee_agent_id,
    status: "pending",
    expiresAt: inv.expires_at,
    createdAt: inv.created_at,
    shortCode: normalizeTeamInviteShortCode(inv.short_code ?? null),
    profile: inv.invitee_agent_id
      ? profiles.get(inv.invitee_agent_id) ?? emptyProfile(inv.invitee_agent_id)
      : null,
  }));

  return { members, pending, profilesAvailable, error: null };
}

export async function fetchInstallerTeamCounts(installerId: string): Promise<{
  activeCount: number;
  pendingCount: number;
  previewMembers: TeamHomePreviewMember[];
}> {
  const [mem, inv] = await Promise.all([
    supabase
      .from("installer_team_memberships")
      .select("id, agent_id, started_at")
      .eq("installer_id", installerId)
      .eq("status", "active")
      .order("started_at", { ascending: true }),
    supabase
      .from("installer_team_invitations")
      .select("id, invitee_agent_id, expires_at")
      .eq("installer_id", installerId)
      .eq("status", "pending"),
  ]);

  if (mem.error) {
    return { activeCount: 0, pendingCount: 0, previewMembers: [] };
  }

  const memberships = (mem.data ?? []) as {
    id: string;
    agent_id: string;
    started_at: string;
  }[];
  const activeAgentIds = new Set(memberships.map((m) => m.agent_id));
  const pendingCount = ((inv.data ?? []) as InvitationRow[]).filter((row) =>
    isActionablePersonalPendingInvite(
      { inviteeAgentId: row.invitee_agent_id, expiresAt: row.expires_at },
      activeAgentIds,
    ),
  ).length;

  const previewIds = memberships.slice(0, 3).map((m) => m.agent_id);
  const profiles = previewIds.length
    ? await loadAgentProfiles(previewIds)
    : new Map<string, TeamAgentProfile>();
  const previewMembers: TeamHomePreviewMember[] = previewIds.map((id) => ({
    agentId: id,
    name: profiles.get(id)?.name ?? null,
    photoUrl: null,
  }));

  return {
    activeCount: memberships.length,
    pendingCount,
    previewMembers,
  };
}

export async function fetchTeamAgentDetail(
  installerId: string,
  agentId: string,
): Promise<{
  member: TeamMemberRow | null;
  error: string | null;
}> {
  const { data, error } = await supabase
    .from("installer_team_memberships")
    .select("id, installer_id, agent_id, status, source, started_at, ended_at")
    .eq("installer_id", installerId)
    .eq("agent_id", agentId)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) return { member: null, error: error.message };
  if (!data) return { member: null, error: "Agent is not on your team." };

  const m = data as MembershipRow;
  const profiles = await loadAgentProfiles([agentId]);
  const metrics = await loadMetrics(installerId, agentId);

  return {
    member: {
      kind: "member",
      membershipId: m.id,
      agentId: m.agent_id,
      membershipStatus: m.status,
      source: m.source,
      startedAt: m.started_at,
      endedAt: m.ended_at,
      directoryStatus: membershipDirectoryStatus(m.status),
      profile: profiles.get(agentId) ?? emptyProfile(agentId),
      metrics,
    },
    error: null,
  };
}

export async function fetchAttributedLeadsForAgent(
  installerId: string,
  agentId: string,
  opts?: { installedOnly?: boolean; limit?: number },
): Promise<{ leads: TeamAttributedLead[]; error: string | null }> {
  let query = supabase
    .from("inbound_leads")
    .select(
      "id, customer_name, status, created_at, installed_at, updated_at, attributed_agent_id",
    )
    .eq("responsible_installer_id", installerId)
    .eq("attributed_agent_id", agentId)
    .order("created_at", { ascending: false })
    .limit(opts?.limit ?? 50);

  if (opts?.installedOnly) {
    query = query.eq("status", "installed");
  }

  const { data, error } = await query;
  if (error) return { leads: [], error: error.message };

  const leads: TeamAttributedLead[] = (data ?? []).map((row: any) => ({
    id: String(row.id),
    customerName: row.customer_name ?? null,
    status: String(row.status ?? ""),
    createdAt: String(row.created_at ?? ""),
    installedAt: row.installed_at ?? null,
    updatedAt: String(row.updated_at ?? row.created_at ?? ""),
    attributedAgentId: row.attributed_agent_id ?? null,
  }));

  return { leads, error: null };
}

export function activitiesFromLeads(leads: TeamAttributedLead[]): TeamActivityItem[] {
  return leads.slice(0, 20).map((lead) => {
    const installed = lead.status === "installed";
    return {
      id: `act-${lead.id}`,
      kind: installed ? "install" : "lead",
      title: installed ? "Installation completed" : "Lead attributed",
      subtitle: lead.customerName?.trim() || "Customer",
      at: installed && lead.installedAt ? lead.installedAt : lead.createdAt,
      leadId: lead.id,
    };
  });
}

async function createTeamInvitation(opts: {
  inviteeAgentId: string | null;
  expiresInHours?: number;
}): Promise<{
  invitationId: string;
  token: string;
  shortCode: string;
  expiresAt: string;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc("create_installer_team_invitation", {
    p_invitee_agent_id: opts.inviteeAgentId,
    p_expires_in_hours: opts.expiresInHours ?? 72,
  });

  if (error) {
    return {
      invitationId: "",
      token: "",
      shortCode: "",
      expiresAt: "",
      error: error.message,
    };
  }

  const row = Array.isArray(data) ? data[0] : data;
  const shortCode = normalizeTeamInviteShortCode(
    row?.short_code ? String(row.short_code) : null,
  );
  if (!row?.invitation_id || !shortCode) {
    return {
      invitationId: "",
      token: "",
      shortCode: "",
      expiresAt: "",
      error: row?.token
        ? "Invitation created, but the short invite code needs a production update before it can be shared."
        : "Invitation created but the invite code was not returned.",
    };
  }

  return {
    invitationId: String(row.invitation_id),
    token: "",
    shortCode,
    expiresAt: String(row.expires_at ?? ""),
    error: null,
  };
}

export async function createOpenTeamInvitation(expiresInHours = 72) {
  return createTeamInvitation({ inviteeAgentId: null, expiresInHours });
}

/** Targeted invite — push notify is server-side (pending migration). Never log token. */
export async function createTargetedTeamInvitation(
  inviteeAgentId: string,
  expiresInHours = 72,
) {
  return createTeamInvitation({ inviteeAgentId, expiresInHours });
}

/**
 * Available approved unassigned non-installers.
 * Requires list_available_agents_for_installer (pending production SQL).
 */
export async function fetchAvailableAgentsForInstaller(
  search: string,
  pendingInvites: TeamPendingInviteRow[],
  origin?: { lat: number; lng: number } | null,
): Promise<{
  agents: AvailableAgent[];
  error: string | null;
  backendMissing: boolean;
}> {
  const params: Record<string, unknown> = {
    p_search: search.trim() || null,
  };
  if (
    origin &&
    Number.isFinite(origin.lat) &&
    Number.isFinite(origin.lng) &&
    Math.abs(origin.lat) <= 90 &&
    Math.abs(origin.lng) <= 180
  ) {
    params.p_origin_lat = origin.lat;
    params.p_origin_lng = origin.lng;
  }

  let { data, error } = await supabase.rpc(
    "list_available_agents_for_installer",
    params,
  );

  if (
    error &&
    params.p_origin_lat != null &&
    /p_origin_lat|could not find the function|schema cache/i.test(error.message)
  ) {
    ({ data, error } = await supabase.rpc(
      "list_available_agents_for_installer",
      { p_search: params.p_search },
    ));
  }

  if (error) {
    const missing =
      /could not find the function|schema cache|does not exist/i.test(
        error.message,
      );
    return {
      agents: [],
      error: missing
        ? "Available agents directory needs a short production update before it can load."
        : error.message,
      backendMissing: missing,
    };
  }

  const pendingByAgent = new Map<string, string>();
  for (const inv of pendingInvites) {
    if (inv.inviteeAgentId) {
      pendingByAgent.set(inv.inviteeAgentId, inv.invitationId);
    }
  }

  const agents: AvailableAgent[] = (Array.isArray(data) ? data : []).map(
    (row: any) => {
      const id = String(row.id);
      const location = mapInviteAgentLocation(row as Record<string, unknown>);
      return {
        id,
        name: row.name ?? null,
        town: row.town ?? null,
        area: row.area ?? null,
        coverageLabel: formatAgentCoverage({
          coverageLabel: row.coverage_label,
          town: row.town,
          area: row.area,
        }),
        createdAt: row.created_at ?? null,
        businessName: location.businessName,
        locationLabel: location.locationLabel,
        hasCoordinates: location.hasCoordinates,
        distanceKm: location.distanceKm,
        invitePending: pendingByAgent.has(id),
        pendingInvitationId: pendingByAgent.get(id) ?? null,
      };
    },
  );

  return {
    agents: sortAvailableAgentsByDistance(agents),
    error: null,
    backendMissing: false,
  };
}

export async function fetchIncomingTeamInvitations(): Promise<{
  invitations: IncomingTeamInvitation[];
  error: string | null;
}> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { invitations: [], error: "Not signed in." };

  const { data, error } = await supabase
    .from("installer_team_invitations")
    .select(
      "id, installer_id, status, expires_at, created_at",
    )
    .eq("invitee_agent_id", user.id)
    .in("status", ["pending", "accepted", "declined", "revoked", "expired"])
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) return { invitations: [], error: error.message };

  const rows = (data ?? []) as {
    id: string;
    installer_id: string;
    status: string;
    expires_at: string;
    created_at: string;
  }[];

  const installerIds = [...new Set(rows.map((r) => r.installer_id))];
  const nameById = new Map<string, string>();

  // Roster RPC may expose installer name when caller is on their team;
  // otherwise leave null (invite metadata / notification carries name).
  if (installerIds.length) {
    const { data: roster } = await supabase.rpc("list_installer_team_roster", {
      p_agent_ids: installerIds,
    });
    if (Array.isArray(roster)) {
      for (const r of roster as any[]) {
        if (r?.id && r?.name) nameById.set(String(r.id), String(r.name));
      }
    }
  }

  const relatedIds = rows.map((r) => r.id);
  const metaByInvite = new Map<string, Record<string, unknown>>();
  if (relatedIds.length) {
    const { data: notifs } = await supabase
      .from("notifications")
      .select("related_id, metadata")
      .eq("agent_id", user.id)
      .eq("type", "TEAM_INVITATION")
      .in("related_id", relatedIds);
    for (const row of notifs ?? []) {
      const id = row.related_id ? String(row.related_id) : "";
      if (!id) continue;
      const meta = (row.metadata ?? {}) as Record<string, unknown>;
      metaByInvite.set(id, meta);
    }
  }

  const invitations: IncomingTeamInvitation[] = rows.map((r) => {
    const meta = metaByInvite.get(r.id);
    const metaName =
      typeof meta?.installerName === "string" ? meta.installerName.trim() : "";
    const metaBusiness =
      typeof meta?.installerBusinessName === "string"
        ? meta.installerBusinessName.trim()
        : "";
    return {
      invitationId: r.id,
      installerId: r.installer_id,
      installerName: nameById.get(r.installer_id) ?? (metaName || null),
      installerBusinessName: metaBusiness || null,
      coverageLabel: coverageFromInviteMetadata(meta),
      status: r.status as IncomingTeamInvitation["status"],
      expiresAt: r.expires_at,
      createdAt: r.created_at,
      isExpired:
        r.status === "pending" ? isInvitationExpired(r.expires_at) : false,
    };
  });

  return { invitations, error: null };
}

export async function fetchIncomingInvitationById(
  invitationId: string,
): Promise<{ invitation: IncomingTeamInvitation | null; error: string | null }> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { invitation: null, error: "Not signed in." };

  const { data, error } = await supabase
    .from("installer_team_invitations")
    .select("id, installer_id, status, expires_at, created_at, invitee_agent_id")
    .eq("id", invitationId)
    .maybeSingle();

  if (error) return { invitation: null, error: error.message };
  if (!data) return { invitation: null, error: "Invitation not found." };
  if (data.invitee_agent_id && data.invitee_agent_id !== user.id) {
    return { invitation: null, error: "This invitation is for another agent." };
  }

  let installerName: string | null = null;
  const { data: notif } = await supabase
    .from("notifications")
    .select("metadata")
    .eq("type", "TEAM_INVITATION")
    .eq("related_id", invitationId)
    .eq("agent_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const meta = (notif?.metadata ?? {}) as Record<string, unknown>;
  if (typeof meta.installerName === "string") {
    installerName = meta.installerName;
  }

  const metaBusiness =
    typeof meta.installerBusinessName === "string"
      ? meta.installerBusinessName.trim()
      : "";

  return {
    invitation: {
      invitationId: String(data.id),
      installerId: String(data.installer_id),
      installerName,
      installerBusinessName: metaBusiness || null,
      coverageLabel: coverageFromInviteMetadata(meta),
      status: data.status as IncomingTeamInvitation["status"],
      expiresAt: String(data.expires_at),
      createdAt: String(data.created_at),
      isExpired:
        data.status === "pending"
          ? isInvitationExpired(String(data.expires_at))
          : false,
    },
    error: null,
  };
}

export async function revokeTeamInvitation(
  invitationId: string,
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc("revoke_installer_team_invitation", {
    p_invitation_id: invitationId,
  });
  return { error: error?.message ?? null };
}

export async function removeTeamMember(
  agentId: string,
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc("installer_remove_team_member", {
    p_agent_id: agentId,
  });
  return { error: error?.message ?? null };
}

export async function acceptTeamInvitation(
  token: string,
): Promise<{ membershipId: string | null; error: string | null }> {
  const { data, error } = await supabase.rpc("accept_installer_team_invitation", {
    p_token: token.trim(),
  });
  if (error) return { membershipId: null, error: error.message };
  return { membershipId: data ? String(data) : null, error: null };
}

export async function acceptTeamInvitationById(
  invitationId: string,
): Promise<{ membershipId: string | null; error: string | null }> {
  const { data, error } = await supabase.rpc(
    "accept_installer_team_invitation_by_id",
    { p_invitation_id: invitationId },
  );
  if (error) {
    const missing = /could not find the function|schema cache|does not exist/i.test(
      error.message,
    );
    return {
      membershipId: null,
      error: missing
        ? "Accept-by-id needs a short production update. Ask your installer to resend a share link, or paste the invite code."
        : error.message,
    };
  }
  return { membershipId: data ? String(data) : null, error: null };
}

export async function declineTeamInvitation(
  invitationId: string,
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc("decline_installer_team_invitation", {
    p_invitation_id: invitationId,
  });
  if (error) {
    const missing = /could not find the function|schema cache|does not exist/i.test(
      error.message,
    );
    return {
      error: missing
        ? "Decline needs a short production update. You can ignore the invite until it expires."
        : error.message,
    };
  }
  return { error: null };
}

function mapInviteRpcError(error: { message: string } | null, fallback: string): string | null {
  if (!error) return null;
  const missing = /could not find the function|schema cache|does not exist/i.test(
    error.message,
  );
  return missing ? fallback : error.message;
}

export async function previewTeamInvitationByCode(
  code: string,
): Promise<{ invitation: IncomingTeamInvitation | null; error: string | null }> {
  const normalized = normalizeTeamInviteShortCode(code);
  if (!normalized) {
    return { invitation: null, error: "Enter a valid code such as WAM-7K4P9Q." };
  }
  const { data, error } = await supabase.rpc(
    "preview_installer_team_invitation_by_code",
    { p_code: normalized },
  );
  if (error) {
    return {
      invitation: null,
      error: mapInviteRpcError(
        error,
        "Invitation codes need a short production update before they can be checked.",
      ),
    };
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return { invitation: null, error: "Invitation not found." };
  const status = String(row.status ?? "pending") as IncomingTeamInvitation["status"];
  return {
    invitation: {
      invitationId: String(row.invitation_id),
      installerId: "",
      installerName: row.installer_name ? String(row.installer_name) : null,
      installerBusinessName: row.business_name
        ? String(row.business_name)
        : null,
      coverageLabel: null,
      status,
      expiresAt: String(row.expires_at ?? ""),
      createdAt: String(row.created_at ?? ""),
      isExpired: status === "expired" || isInvitationExpired(String(row.expires_at ?? "")),
      canAccept: row.can_accept === true,
      statusMessage: row.message ? String(row.message) : null,
      shortCode: normalized,
    },
    error: null,
  };
}

export async function acceptTeamInvitationByCode(
  code: string,
): Promise<{ membershipId: string | null; error: string | null }> {
  const normalized = normalizeTeamInviteShortCode(code);
  if (!normalized) {
    return { membershipId: null, error: "Enter a valid code such as WAM-7K4P9Q." };
  }
  const { data, error } = await supabase.rpc(
    "accept_installer_team_invitation_by_code",
    { p_code: normalized },
  );
  if (error) {
    return {
      membershipId: null,
      error: mapInviteRpcError(
        error,
        "Accepting invite codes needs a short production update.",
      ),
    };
  }
  return { membershipId: data ? String(data) : null, error: null };
}

export async function declineTeamInvitationByCode(
  code: string,
): Promise<{ error: string | null }> {
  const normalized = normalizeTeamInviteShortCode(code);
  if (!normalized) {
    return { error: "Enter a valid code such as WAM-7K4P9Q." };
  }
  const { error } = await supabase.rpc(
    "decline_installer_team_invitation_by_code",
    { p_code: normalized },
  );
  return {
    error: mapInviteRpcError(
      error,
      "Declining invite codes needs a short production update.",
    ),
  };
}

export async function fetchInstallerCreatedInvitations(
  installerId: string,
): Promise<{ invitations: InstallerCreatedInvitation[]; error: string | null }> {
  let { data, error } = await supabase
    .from("installer_team_invitations")
    .select(
      "id, invitee_agent_id, status, expires_at, created_at, short_code",
    )
    .eq("installer_id", installerId)
    .order("created_at", { ascending: false })
    .limit(80);

  if (error && /short_code/i.test(error.message)) {
    ({ data, error } = await supabase
      .from("installer_team_invitations")
      .select("id, invitee_agent_id, status, expires_at, created_at")
      .eq("installer_id", installerId)
      .order("created_at", { ascending: false })
      .limit(80));
  }

  if (error) return { invitations: [], error: error.message };

  const rows = (data ?? []) as InvitationRow[];
  const profileIds = rows
    .map((r) => r.invitee_agent_id)
    .filter((id): id is string => !!id);
  const profiles = await loadAgentProfiles(profileIds);

  return {
    invitations: rows.map((r) => {
      const status = (
        r.status === "pending" && isInvitationExpired(r.expires_at)
          ? "expired"
          : r.status
      ) as InstallerCreatedInvitation["status"];
      return {
        invitationId: r.id,
        inviteeAgentId: r.invitee_agent_id,
        inviteeName: r.invitee_agent_id
          ? profiles.get(r.invitee_agent_id)?.name ?? null
          : null,
        shortCode: normalizeTeamInviteShortCode(r.short_code ?? null),
        status,
        expiresAt: r.expires_at,
        createdAt: r.created_at,
      };
    }),
    error: null,
  };
}
