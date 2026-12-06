import { isTeamDirectAssignedLead } from "../installer/teamLeadClassification";

export type HomeActivityKind =
  | "payment"
  | "registration"
  | "installation"
  | "lead_accepted"
  | "lead_kyc"
  | "lead_install";

export type HomeActivity = {
  id: string;
  kind: HomeActivityKind;
  title: string;
  subtitle: string;
  at: string;
  href?: string;
};

export type InboundActivityRow = {
  id: string;
  customer_name?: string | null;
  status?: string | null;
  product?: string | null;
  source?: string | null;
  created_at?: string | null;
  accepted_at?: string | null;
  kyc_completed_at?: string | null;
  installed_at?: string | null;
  updated_at?: string | null;
  submitted_by_agent_id?: string | null;
  attributed_agent_id?: string | null;
  responsible_installer_id?: string | null;
  assigned_agent_id?: string | null;
  metadata?: Record<string, unknown> | null;
};

export function activityIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** Maps inbound timestamps to Home activity rows. Team-direct is not “Lead accepted”. */
export function inboundLeadToHomeActivities(
  row: InboundActivityRow,
): HomeActivity[] {
  const activities: HomeActivity[] = [];
  const product =
    row.product === "safaricom" ? "Safaricom lead" : "Airtel lead";
  const teamDirect = isTeamDirectAssignedLead({
    source: row.source ?? "",
    metadata: row.metadata ?? undefined,
    submitted_by_agent_id: row.submitted_by_agent_id ?? null,
    attributed_agent_id: row.attributed_agent_id ?? null,
    responsible_installer_id: row.responsible_installer_id ?? null,
    assigned_agent_id: row.assigned_agent_id ?? null,
  });

  if (teamDirect) {
    const at = activityIso(row.created_at) ?? activityIso(row.accepted_at);
    if (at) {
      activities.push({
        id: `lead-team-${row.id}`,
        kind: "lead_accepted",
        title: "New team lead",
        subtitle: `${row.customer_name || "Customer"} · ${product}`,
        at,
        href: `/lead/${row.id}`,
      });
    }
  } else {
    const accepted = activityIso(row.accepted_at);
    if (accepted) {
      activities.push({
        id: `lead-acc-${row.id}`,
        kind: "lead_accepted",
        title: "Lead accepted",
        subtitle: `${row.customer_name || "Customer"} · ${product}`,
        at: accepted,
        href: `/lead/${row.id}`,
      });
    }
  }

  const kyc = activityIso(row.kyc_completed_at);
  if (kyc || row.status === "kyc_completed") {
    activities.push({
      id: `lead-kyc-${row.id}`,
      kind: "lead_kyc",
      title: "KYC completed",
      subtitle: `${row.customer_name || "Customer"} · ${product}`,
      at: kyc ?? activityIso(row.updated_at) ?? new Date().toISOString(),
      href: `/lead/${row.id}`,
    });
  }
  if (
    row.status === "pending_install" ||
    row.status === "installed" ||
    row.installed_at
  ) {
    const installed =
      activityIso(row.installed_at) ?? activityIso(row.updated_at);
    if (installed) {
      activities.push({
        id: `lead-inst-${row.id}-${row.status}`,
        kind: "lead_install",
        title:
          row.status === "installed" ? "Lead installed" : "Install submitted",
        subtitle: `${row.customer_name || "Customer"} · ${product}`,
        at: installed,
        href: `/lead/${row.id}`,
      });
    }
  }
  return activities;
}
