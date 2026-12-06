import { parseRecordedAt } from "./leadOperationalStatus";
import { originatingAgentId } from "./teamLeadClassification";

export type AgentActivityCategory =
  | "all"
  | "leads"
  | "installations"
  | "team"
  | "other";

export type AgentActivityKind =
  | "lead_submitted"
  | "installer_assigned"
  | "installer_reassigned"
  | "customer_contacted"
  | "install_verified"
  | "team_invitation"
  | "team_joined"
  | "team_left"
  | "payout"
  | "announcement"
  | "registration"
  | "account"
  | "issue_reported"
  | "reassignment_requested"
  | "reassignment_withdrawn"
  | "issue_resolved";

export type AgentActivityEvent = {
  id: string;
  kind: AgentActivityKind;
  category: Exclude<AgentActivityCategory, "all">;
  title: string;
  customerName: string | null;
  description: string;
  at: string;
  href: string | null;
  notificationId: string | null;
  unreadFromNotification: boolean;
  leadId: string | null;
};

export type AgentActivityGroup = {
  key: string;
  label: string;
  unreadCount: number;
  events: AgentActivityEvent[];
};

function iso(value: string | null | undefined): string | null {
  if (!value || typeof value !== "string") return null;
  return parseRecordedAt(value);
}

function str(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

export function agentOwnsOriginatedLead(input: {
  viewerId: string;
  attributedAgentId?: string | null;
  submittedByAgentId?: string | null;
}): boolean {
  const viewer = input.viewerId.trim();
  if (!viewer) return false;
  return originatingAgentId({
    attributed_agent_id: input.attributedAgentId,
    submitted_by_agent_id: input.submittedByAgentId,
  }) === viewer;
}

export function categoryForKind(
  kind: AgentActivityKind,
): Exclude<AgentActivityCategory, "all"> {
  switch (kind) {
    case "lead_submitted":
    case "installer_assigned":
    case "installer_reassigned":
    case "customer_contacted":
    case "issue_reported":
    case "reassignment_requested":
    case "reassignment_withdrawn":
    case "issue_resolved":
      return "leads";
    case "install_verified":
      return "installations";
    case "team_invitation":
    case "team_joined":
    case "team_left":
      return "team";
    default:
      return "other";
  }
}

export function eventsFromOriginatedLead(input: {
  leadId: string;
  customerName: string | null;
  createdAt?: string | null;
  acceptedAt?: string | null;
  callInitiatedAt?: string | null;
  contactVerifiedAt?: string | null;
  kycCompletedAt?: string | null;
  installedAt?: string | null;
  followUpAt?: string | null;
  followUpReason?: string | null;
  followUpCallbackAt?: string | null;
  unsuccessfulAt?: string | null;
  unsuccessfulReason?: string | null;
  installStatus?: string | null;
  installerName?: string | null;
}): AgentActivityEvent[] {
  const leadId = input.leadId.trim();
  if (!leadId) return [];
  const customer = str(input.customerName) || "Customer";
  const installer = str(input.installerName);
  const events: AgentActivityEvent[] = [];

  const created = iso(input.createdAt);
  if (created) {
    events.push({
      id: `lead_submitted:${leadId}`,
      kind: "lead_submitted",
      category: "leads",
      title: "Lead submitted",
      customerName: customer,
      description: "You submitted this customer successfully.",
      at: created,
      href: `/lead/${leadId}`,
      notificationId: null,
      unreadFromNotification: false,
      leadId,
    });
  }

  const accepted = iso(input.acceptedAt);
  if (accepted) {
    events.push({
      id: `installer_assigned:${leadId}`,
      kind: "installer_assigned",
      category: "leads",
      title: "Installer assigned",
      customerName: customer,
      description: installer
        ? `${installer} is now handling this installation.`
        : "An installer is now handling this installation.",
      at: accepted,
      href: `/lead/${leadId}`,
      notificationId: null,
      unreadFromNotification: false,
      leadId,
    });
  }

  const contacted = iso(
    input.contactVerifiedAt || input.kycCompletedAt || input.callInitiatedAt,
  );
  if (contacted) {
    events.push({
      id: `customer_contacted:${leadId}`,
      kind: "customer_contacted",
      category: "leads",
      title: "Customer contacted",
      customerName: customer,
      description: installer
        ? `${installer} contacted the customer.`
        : "Customer contact was recorded.",
      at: contacted,
      href: `/lead/${leadId}`,
      notificationId: null,
      unreadFromNotification: false,
      leadId,
    });
  }

  const followUp = iso(input.followUpAt);
  if (followUp) {
    const callback = iso(input.followUpCallbackAt);
    const when = callback
      ? new Date(callback).toLocaleString("en-GB", {
          weekday: "short",
          day: "numeric",
          month: "short",
          hour: "numeric",
          minute: "2-digit",
        })
      : null;
    const details = [str(input.followUpReason), when].filter(Boolean).join(" · ");
    events.push({
      id: `follow_up:${leadId}`,
      kind: "customer_contacted",
      category: "leads",
      title: "Follow-up needed",
      customerName: customer,
      description: details || "Your customer needs follow-up.",
      at: followUp,
      href: `/lead/${leadId}`,
      notificationId: null,
      unreadFromNotification: false,
      leadId,
    });
  }

  const unsuccessful = iso(input.unsuccessfulAt);
  if (unsuccessful) {
    events.push({
      id: `unsuccessful:${leadId}`,
      kind: "customer_contacted",
      category: "leads",
      title: "Installation could not proceed",
      customerName: customer,
      description: str(input.unsuccessfulReason) ||
        "This customer did not proceed.",
      at: unsuccessful,
      href: `/lead/${leadId}`,
      notificationId: null,
      unreadFromNotification: false,
      leadId,
    });
  }

  const installed = iso(input.installedAt);
  if (installed) {
    const submittedOnly = input.installStatus === "pending_install";
    events.push({
      id: `install_verified:${leadId}`,
      kind: "install_verified",
      category: "installations",
      title: submittedOnly
        ? "Install submitted for review"
        : "Installation marked complete",
      customerName: customer,
      description: submittedOnly
        ? "The installer submitted proof. This is not independent verification."
        : "The installer recorded the installation. Payment is confirmed separately.",
      at: installed,
      href: `/lead/${leadId}`,
      notificationId: null,
      unreadFromNotification: false,
      leadId,
    });
  }

  return events;
}

export function eventsFromLeadOps(input: {
  leadId: string;
  customerName: string | null;
  requests?: Array<{
    id: string;
    status: string;
    reasonLabel?: string | null;
    createdAt: string;
    withdrawnAt?: string | null;
  }>;
  reports?: Array<{
    id: string;
    categoryLabel?: string | null;
    status: string;
    createdAt: string;
    resolvedAt?: string | null;
  }>;
}): AgentActivityEvent[] {
  const leadId = input.leadId.trim();
  if (!leadId) return [];
  const customer = str(input.customerName) || "Customer";
  const events: AgentActivityEvent[] = [];
  for (const request of input.requests ?? []) {
    const requestedAt = iso(request.createdAt);
    if (requestedAt) {
      events.push({
        id: `reassignment_requested:${request.id}`,
        kind: "reassignment_requested",
        category: "leads",
        title: "Reassignment requested",
        customerName: customer,
        description:
          str(request.reasonLabel) ||
          "Your installer asked WAM Admin to reassign this customer.",
        at: requestedAt,
        href: `/lead/${leadId}`,
        notificationId: null,
        unreadFromNotification: false,
        leadId,
      });
    }
    const withdrawnAt = iso(request.withdrawnAt);
    if (withdrawnAt) {
      events.push({
        id: `reassignment_withdrawn:${request.id}`,
        kind: "reassignment_withdrawn",
        category: "leads",
        title: "Reassignment request withdrawn",
        customerName: customer,
        description: "The installer withdrew the reassignment request.",
        at: withdrawnAt,
        href: `/lead/${leadId}`,
        notificationId: null,
        unreadFromNotification: false,
        leadId,
      });
    }
  }
  for (const report of input.reports ?? []) {
    const at = iso(report.createdAt);
    if (at) {
      events.push({
        id: `issue_reported:${report.id}`,
        kind: "issue_reported",
        category: "leads",
        title: "Issue reported",
        customerName: customer,
        description: str(report.categoryLabel) || "A problem was reported.",
        at,
        href: `/lead/${leadId}`,
        notificationId: null,
        unreadFromNotification: false,
        leadId,
      });
    }
    const resolvedAt = iso(report.resolvedAt);
    if (resolvedAt && report.status === "resolved") {
      events.push({
        id: `issue_resolved:${report.id}`,
        kind: "issue_resolved",
        category: "leads",
        title: "Issue resolved",
        customerName: customer,
        description: "WAM Admin marked this issue resolved.",
        at: resolvedAt,
        href: `/lead/${leadId}`,
        notificationId: null,
        unreadFromNotification: false,
        leadId,
      });
    }
  }
  return events;
}

const EXCLUDED_NOTIFICATION_TYPES = new Set([
  "LEAD_OFFER",
  "LEAD_TEAM_ASSIGNED",
  "LEAD_OVERDUE",
  "LEAD_SUBMITTED_STATUS",
  "LEAD_OPS_REASSIGNMENT",
  "LEAD_OPS_ISSUE",
  "TEAM_CHAT_MESSAGE",
]);

export function eventFromAgentNotification(input: {
  id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  relatedId?: string | null;
  metadata?: Record<string, unknown> | null;
}): AgentActivityEvent | null {
  const type = input.type.trim();
  if (EXCLUDED_NOTIFICATION_TYPES.has(type)) return null;
  const at = iso(input.createdAt);
  if (!at) return null;

  if (
    type === "TEAM_LEAD_HANDOVER_ACCEPTED" ||
    type === "TEAM_LEAD_HANDOVER_DECLINED" ||
    type === "TEAM_LEAD_HANDOVER_REQUESTED"
  ) {
    const leadId =
      str(input.metadata?.leadId) ||
      (type === "TEAM_LEAD_HANDOVER_ACCEPTED" ? str(input.relatedId) : null);
    if (type === "TEAM_LEAD_HANDOVER_REQUESTED") {
      return null;
    }
    return {
      id: `${type}:${input.id}`,
      kind: "installer_reassigned",
      category: "leads",
      title:
        type === "TEAM_LEAD_HANDOVER_ACCEPTED"
          ? "Installer reassigned"
          : "Handover declined",
      customerName: null,
      description:
        str(input.message) ||
        (type === "TEAM_LEAD_HANDOVER_ACCEPTED"
          ? "Another installer is now handling this customer."
          : "The handover was declined. Your installer is still handling this customer."),
      at,
      href: leadId ? `/lead/${leadId}` : null,
      notificationId: input.id,
      unreadFromNotification: !input.isRead,
      leadId,
    };
  }

  if (type === "TEAM_INVITATION") {
    const invitationId =
      str(input.metadata?.invitationId) ||
      str(input.metadata?.invitation_id) ||
      str(input.relatedId);
    const installerName =
      str(input.metadata?.installerName) || str(input.metadata?.installer_name);
    return {
      id: `team_invitation:${input.id}`,
      kind: "team_invitation",
      category: "team",
      title: str(input.title) || "Team invitation",
      customerName: installerName,
      description:
        str(input.message) || "You were invited to join an installer team.",
      at,
      href: invitationId ? `/team-invite/${invitationId}` : "/team-invites",
      notificationId: input.id,
      unreadFromNotification: !input.isRead,
      leadId: null,
    };
  }

  if (type === "LEAD_INSTALLED") {
    const leadId = str(input.relatedId) || str(input.metadata?.leadId);
    return {
      id: leadId ? `install_verified:${leadId}` : `notif_install:${input.id}`,
      kind: "install_verified",
      category: "installations",
      title: "Installation completed",
      customerName: str(input.metadata?.customerName) || str(input.title),
      description:
        str(input.message) ||
        "The installation has been verified and completed.",
      at,
      href: leadId ? `/lead/${leadId}` : null,
      notificationId: input.id,
      unreadFromNotification: !input.isRead,
      leadId,
    };
  }

  if (type === "PAYOUT_RECEIVED" || type === "EARNINGS_UPDATE") {
    return {
      id: `payout:${input.id}`,
      kind: "payout",
      category: "other",
      title: str(input.title) || "Payout update",
      customerName: null,
      description: str(input.message) || "A payout update was recorded.",
      at,
      href: "/earnings-history",
      notificationId: input.id,
      unreadFromNotification: !input.isRead,
      leadId: null,
    };
  }

  if (type === "REGISTRATION_STATUS_CHANGE") {
    const relatedId = str(input.relatedId);
    return {
      id: `registration:${input.id}`,
      kind: "registration",
      category: "other",
      title: str(input.title) || "Registration update",
      customerName: str(input.metadata?.customerName),
      description: str(input.message) || "A registration status was recorded.",
      at,
      href: relatedId ? `/registration/${relatedId}?source=airtel` : null,
      notificationId: input.id,
      unreadFromNotification: !input.isRead,
      leadId: null,
    };
  }

  if (type === "ACCOUNT_STATUS_CHANGE") {
    return {
      id: `account:${input.id}`,
      kind: "account",
      category: "other",
      title: str(input.title) || "Account update",
      customerName: null,
      description: str(input.message) || "Your account was updated.",
      at,
      href: null,
      notificationId: input.id,
      unreadFromNotification: !input.isRead,
      leadId: null,
    };
  }

  if (type === "SYSTEM_ANNOUNCEMENT") {
    return {
      id: `announcement:${input.id}`,
      kind: "announcement",
      category: "other",
      title: str(input.title) || "Announcement",
      customerName: null,
      description: str(input.message) || "A system update was posted.",
      at,
      href: null,
      notificationId: input.id,
      unreadFromNotification: !input.isRead,
      leadId: null,
    };
  }

  return null;
}

export function eventsFromMembership(input: {
  membershipId: string;
  installerName?: string | null;
  startedAt?: string | null;
  endedAt?: string | null;
  status?: string | null;
}): AgentActivityEvent[] {
  const events: AgentActivityEvent[] = [];
  const installer = str(input.installerName);
  const started = iso(input.startedAt);
  if (started) {
    events.push({
      id: `team_joined:${input.membershipId}`,
      kind: "team_joined",
      category: "team",
      title: "Joined team",
      customerName: installer,
      description: installer
        ? `You joined ${installer}'s team.`
        : "You joined an installer team.",
      at: started,
      href: null,
      notificationId: null,
      unreadFromNotification: false,
      leadId: null,
    });
  }
  const ended = iso(input.endedAt);
  if (ended && input.status === "ended") {
    events.push({
      id: `team_left:${input.membershipId}`,
      kind: "team_left",
      category: "team",
      title: "Left team",
      customerName: installer,
      description: installer
        ? `Your membership with ${installer} ended.`
        : "Your installer team membership ended.",
      at: ended,
      href: null,
      notificationId: null,
      unreadFromNotification: false,
      leadId: null,
    });
  }
  return events;
}

export function dedupeAgentActivity(
  events: AgentActivityEvent[],
): AgentActivityEvent[] {
  const byId = new Map<string, AgentActivityEvent>();
  for (const event of events) {
    const existing = byId.get(event.id);
    if (!existing) {
      byId.set(event.id, event);
      continue;
    }
    byId.set(event.id, {
      ...existing,
      ...event,
      at: Date.parse(event.at) >= Date.parse(existing.at) ? existing.at : event.at,
      href: existing.href || event.href,
      notificationId: existing.notificationId || event.notificationId,
      unreadFromNotification:
        existing.unreadFromNotification || event.unreadFromNotification,
      customerName: existing.customerName || event.customerName,
    });
  }
  return [...byId.values()].sort(
    (a, b) => Date.parse(b.at) - Date.parse(a.at),
  );
}

export function filterAgentActivity(
  events: AgentActivityEvent[],
  category: AgentActivityCategory,
): AgentActivityEvent[] {
  if (category === "all") return events;
  return events.filter((event) => event.category === category);
}

function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function activityDayLabel(isoAt: string, now = new Date()): string {
  const d = new Date(isoAt);
  if (!Number.isFinite(d.getTime())) return "Earlier";
  const today = startOfLocalDay(now);
  const that = startOfLocalDay(d);
  const diffDays = Math.round((today.getTime() - that.getTime()) / 86400000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function activityTimeLabel(isoAt: string): string {
  const d = new Date(isoAt);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

const RECENT_UNREAD_MS = 36 * 60 * 60 * 1000;

export function isAgentActivityUnread(
  event: AgentActivityEvent,
  localReadIds: ReadonlySet<string>,
  nowMs = Date.now(),
): boolean {
  if (localReadIds.has(event.id)) return false;
  if (event.notificationId) return event.unreadFromNotification;
  const at = Date.parse(event.at);
  if (!Number.isFinite(at)) return false;
  const age = nowMs - at;
  return age >= 0 && age < RECENT_UNREAD_MS;
}

export function groupAgentActivity(
  events: AgentActivityEvent[],
  localReadIds: ReadonlySet<string>,
  now = new Date(),
): AgentActivityGroup[] {
  const sorted = [...events].sort(
    (a, b) => Date.parse(b.at) - Date.parse(a.at),
  );
  const map = new Map<string, AgentActivityEvent[]>();
  for (const event of sorted) {
    const label = activityDayLabel(event.at, now);
    const list = map.get(label) ?? [];
    list.push(event);
    map.set(label, list);
  }
  return [...map.entries()].map(([label, rows]) => ({
    key: label,
    label,
    unreadCount: rows.filter((event) =>
      isAgentActivityUnread(event, localReadIds, now.getTime()),
    ).length,
    events: rows,
  }));
}

export function activityEventHref(event: AgentActivityEvent): string | null {
  return event.href;
}
