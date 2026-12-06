import {
  agentOwnsOriginatedLead,
  dedupeAgentActivity,
  eventFromAgentNotification,
  eventsFromMembership,
  eventsFromLeadOps,
  eventsFromOriginatedLead,
  type AgentActivityEvent,
} from "./agentActivity";
import {
  mapIssueReportRow,
  mapReassignmentRow,
} from "./leadOpsReports";
import { fetchHandlingInstallerContact } from "./teamLeadAttribution";
import { currentHandlingInstallerId } from "./teamLeadClassification";
import {
  followUpReasonDisplay,
  parseOperationalFollowUp,
  parseOperationalUnsuccessful,
  unsuccessfulReasonDisplay,
} from "./leadOperationalStatus";

export async function fetchAgentActivityFeed(
  agentId: string,
): Promise<{ events: AgentActivityEvent[]; error: string | null }> {
  const id = agentId.trim();
  if (!id) return { events: [], error: "Not signed in." };

  try {
    const { supabase } = await import("../supabase");
    const [leadsRes, notifRes, memberRes] = await Promise.all([
      supabase
        .from("inbound_leads")
        .select(
          "id, customer_name, created_at, accepted_at, call_initiated_at, contact_verified_at, kyc_completed_at, installed_at, status, callback_at, submitted_by_agent_id, attributed_agent_id, assigned_agent_id, responsible_installer_id, metadata",
        )
        .or(
          `submitted_by_agent_id.eq.${id},attributed_agent_id.eq.${id}`,
        )
        .order("created_at", { ascending: false })
        .limit(80),
      supabase
        .from("notifications")
        .select("id, type, title, message, is_read, created_at, related_id, metadata")
        .eq("agent_id", id)
        .order("created_at", { ascending: false })
        .limit(60),
      supabase
        .from("installer_team_memberships")
        .select("id, installer_id, status, started_at, ended_at")
        .eq("agent_id", id)
        .order("started_at", { ascending: false })
        .limit(20),
    ]);

    const leadError = leadsRes.error?.message ?? null;
    const notifError = notifRes.error?.message ?? null;
    if (leadError && notifError) {
      return { events: [], error: leadError };
    }

    const leads = (leadsRes.data ?? []).filter((row) =>
      agentOwnsOriginatedLead({
        viewerId: id,
        attributedAgentId: row.attributed_agent_id,
        submittedByAgentId: row.submitted_by_agent_id,
      }),
    );

    const installerIds = [
      ...new Set(
        leads
          .map((row) =>
            currentHandlingInstallerId({
              assigned_agent_id: row.assigned_agent_id,
              responsible_installer_id: row.responsible_installer_id,
              attributed_agent_id: row.attributed_agent_id,
              submitted_by_agent_id: row.submitted_by_agent_id,
            }),
          )
          .filter((value): value is string => !!value),
      ),
    ];

    const installerNames = new Map<string, string>();
    await Promise.all(
      installerIds.map(async (installerId) => {
        const profile = await fetchHandlingInstallerContact(id, installerId);
        if (profile?.name?.trim()) {
          installerNames.set(installerId, profile.name.trim());
        }
      }),
    );

    const events: AgentActivityEvent[] = [];
    for (const row of leads) {
      const handlerId = currentHandlingInstallerId({
        assigned_agent_id: row.assigned_agent_id,
        responsible_installer_id: row.responsible_installer_id,
        attributed_agent_id: row.attributed_agent_id,
        submitted_by_agent_id: row.submitted_by_agent_id,
      });
      const follow = parseOperationalFollowUp({
        metadata: (row.metadata ?? {}) as Record<string, unknown>,
        callback_at: row.callback_at,
      });
      const unsuccessful = parseOperationalUnsuccessful({
        metadata: (row.metadata ?? {}) as Record<string, unknown>,
        kyc_outcome: null,
      });
      events.push(
        ...eventsFromOriginatedLead({
          leadId: row.id,
          customerName: row.customer_name,
          createdAt: row.created_at,
          acceptedAt: row.accepted_at,
          callInitiatedAt: row.call_initiated_at,
          contactVerifiedAt: row.contact_verified_at,
          kycCompletedAt: row.kyc_completed_at,
          installedAt: row.installed_at,
          followUpAt: follow?.at ?? null,
          followUpReason: follow ? followUpReasonDisplay(follow) : null,
          followUpCallbackAt: follow?.callbackAt ?? row.callback_at,
          unsuccessfulAt: unsuccessful?.at ?? null,
          unsuccessfulReason: unsuccessful
            ? unsuccessfulReasonDisplay(unsuccessful)
            : null,
          installStatus: row.status,
          installerName: handlerId ? installerNames.get(handlerId) ?? null : null,
        }),
      );
    }

    const originatedIds = leads.map((row) => row.id).filter(Boolean);
    if (originatedIds.length) {
      const { supabase: client } = await import("../supabase");
      const [reqRes, issueRes] = await Promise.all([
        client
          .from("lead_reassignment_requests")
          .select(
            "id, lead_id, reason_id, reason_label, notes, status, created_at, withdrawn_at, requested_by_installer_id",
          )
          .in("lead_id", originatedIds),
        client
          .from("lead_issue_reports")
          .select(
            "id, lead_id, category_id, category_label, description, reporter_role, status, created_at, resolved_at",
          )
          .in("lead_id", originatedIds),
      ]);
      const requestsByLead = new Map<string, ReturnType<typeof mapReassignmentRow>[]>();
      for (const row of reqRes.data ?? []) {
        const mapped = mapReassignmentRow(row as Record<string, unknown>);
        const list = requestsByLead.get(mapped.leadId) ?? [];
        list.push(mapped);
        requestsByLead.set(mapped.leadId, list);
      }
      const reportsByLead = new Map<string, ReturnType<typeof mapIssueReportRow>[]>();
      for (const row of issueRes.data ?? []) {
        const mapped = mapIssueReportRow({
          ...(row as Record<string, unknown>),
          reporter_name: null,
        });
        const list = reportsByLead.get(mapped.leadId) ?? [];
        list.push(mapped);
        reportsByLead.set(mapped.leadId, list);
      }
      for (const row of leads) {
        events.push(
          ...eventsFromLeadOps({
            leadId: row.id,
            customerName: row.customer_name,
            requests: requestsByLead.get(row.id),
            reports: (reportsByLead.get(row.id) ?? []).map((report) => ({
              id: report.id,
              categoryLabel: report.categoryLabel,
              status: report.status,
              createdAt: report.createdAt,
              resolvedAt: report.resolvedAt,
            })),
          }),
        );
      }
    }

    for (const row of notifRes.data ?? []) {
      const mapped = eventFromAgentNotification({
        id: String(row.id),
        type: String(row.type ?? ""),
        title: String(row.title ?? ""),
        message: String(row.message ?? ""),
        isRead: !!row.is_read,
        createdAt: String(row.created_at ?? ""),
        relatedId: row.related_id ? String(row.related_id) : null,
        metadata: (row.metadata ?? {}) as Record<string, unknown>,
      });
      if (mapped) events.push(mapped);
    }

    const memberships = memberRes.data ?? [];
    const memberInstallerIds = [
      ...new Set(
        memberships
          .map((row) => String(row.installer_id ?? ""))
          .filter(Boolean),
      ),
    ];
    for (const installerId of memberInstallerIds) {
      if (installerNames.has(installerId)) continue;
      const profile = await fetchHandlingInstallerContact(id, installerId);
      if (profile?.name?.trim()) installerNames.set(installerId, profile.name.trim());
    }
    for (const row of memberships) {
      events.push(
        ...eventsFromMembership({
          membershipId: String(row.id),
          installerName: installerNames.get(String(row.installer_id ?? "")) ?? null,
          startedAt: row.started_at,
          endedAt: row.ended_at,
          status: row.status,
        }),
      );
    }

    return { events: dedupeAgentActivity(events), error: null };
  } catch (err) {
    return {
      events: [],
      error: err instanceof Error ? err.message : "Could not load activity",
    };
  }
}

export async function markActivityNotificationRead(
  notificationId: string,
): Promise<void> {
  try {
    const { supabase } = await import("../supabase");
    await supabase
      .from("notifications")
      .update({
        is_read: true,
        read_at: new Date().toISOString(),
      })
      .eq("id", notificationId);
  } catch {
    // Local read state still applies.
  }
}
