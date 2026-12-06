/** Installer team directory / agent details shared types. */

export type TeamMembershipStatus = "active" | "ended";

export type TeamInvitationStatus =
  | "pending"
  | "accepted"
  | "declined"
  | "revoked"
  | "expired";

/** Directory filter chips — maps to real membership/invitation states. */
export type TeamDirectoryFilter = "all" | "active" | "inactive" | "pending";

export type TeamAgentProfile = {
  id: string;
  name: string | null;
  airtel_phone: string | null;
  safaricom_phone: string | null;
  status: string | null;
  town: string | null;
  area: string | null;
  working_place: unknown | null;
  created_at: string | null;
  /** True when profile fields came from agents (or roster RPC). */
  profileAvailable: boolean;
};

export type TeamAgentMetrics = {
  inboundLeadsTotal: number;
  inboundLeadsInstalled: number;
  registrationsInstalled: number;
};

export type TeamMemberRow = {
  kind: "member";
  membershipId: string;
  agentId: string;
  membershipStatus: TeamMembershipStatus;
  source: string;
  startedAt: string;
  endedAt: string | null;
  /** Directory badge: Active | Inactive */
  directoryStatus: "active" | "inactive";
  profile: TeamAgentProfile;
  metrics: TeamAgentMetrics | null;
};

export type TeamPendingInviteRow = {
  kind: "invite";
  invitationId: string;
  inviteeAgentId: string | null;
  status: TeamInvitationStatus;
  expiresAt: string;
  createdAt: string;
  shortCode: string | null;
  profile: TeamAgentProfile | null;
};

/** Compact roster row for the installer Home My Team avatars. */
export type TeamHomePreviewMember = {
  agentId: string;
  name: string | null;
  photoUrl: string | null;
};

export type TeamHomeAvatarSlot =
  | {
      kind: "member";
      agentId: string;
      name: string | null;
      photoUrl: string | null;
    }
  | { kind: "placeholder"; key: string }
  | { kind: "overflow"; extra: number };

export type TeamDirectoryItem = TeamMemberRow | TeamPendingInviteRow;

export type TeamDirectorySummary = {
  agentCount: number;
  activeCount: number;
  inactiveCount: number;
  pendingCount: number;
  agentLeads: number;
  installs: number;
};

export type TeamAttributedLead = {
  id: string;
  customerName: string | null;
  status: string;
  createdAt: string;
  installedAt: string | null;
  updatedAt: string;
  attributedAgentId: string | null;
};

export type TeamActivityItem = {
  id: string;
  kind: "lead" | "install" | "other";
  title: string;
  subtitle: string;
  at: string;
  leadId: string;
};

/** Safe fields from list_available_agents_for_installer (no phones/email/coords). */
export type AvailableAgent = {
  id: string;
  name: string | null;
  town: string | null;
  area: string | null;
  coverageLabel: string;
  createdAt: string | null;
  businessName: string | null;
  locationLabel: string;
  hasCoordinates: boolean;
  distanceKm: number | null;
  /** Local UX: installer already has a pending invite to this agent. */
  invitePending: boolean;
  pendingInvitationId: string | null;
};

export type IncomingTeamInvitation = {
  invitationId: string;
  installerId: string;
  installerName: string | null;
  installerBusinessName: string | null;
  /** Installer working area when notification metadata (or roster) provides it. */
  coverageLabel: string | null;
  status: TeamInvitationStatus;
  expiresAt: string;
  createdAt: string;
  isExpired: boolean;
  canAccept?: boolean;
  statusMessage?: string | null;
  shortCode?: string | null;
};

export type InstallerCreatedInvitation = {
  invitationId: string;
  inviteeAgentId: string | null;
  inviteeName: string | null;
  shortCode: string | null;
  status: TeamInvitationStatus;
  expiresAt: string;
  createdAt: string;
};
