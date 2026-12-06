import type { InboundLead } from "../dispatch/types";
import {
  latestOperationalOutcome,
  OPERATIONAL_STATUS_LABEL,
} from "../installer/leadOperationalStatus";
import type { AppNotification } from "./types";

export type OperationalNotificationLead = Pick<
  InboundLead,
  | "id"
  | "customer_name"
  | "status"
  | "callback_at"
  | "kyc_completed_at"
  | "installed_at"
  | "kyc_outcome"
  | "airtel_sr_number"
  | "metadata"
>;

const STATUS_KIND_LABEL: Record<string, string> = {
  contacted: OPERATIONAL_STATUS_LABEL.contacted,
  follow_up: OPERATIONAL_STATUS_LABEL.follow_up,
  unsuccessful: OPERATIONAL_STATUS_LABEL.unsuccessful,
  installed: OPERATIONAL_STATUS_LABEL.installed,
};

export function operationalStatusNotificationLeadIds(
  notifications: Array<Pick<AppNotification, "type" | "relatedId" | "metadata">>,
): string[] {
  const ids: string[] = [];
  for (const notification of notifications) {
    if (
      notification.type !== "LEAD_SUBMITTED_STATUS" &&
      notification.type !== "LEAD_OPS_ISSUE" &&
      notification.type !== "LEAD_OPS_REASSIGNMENT" &&
      !(
        notification.type === "SYSTEM_ANNOUNCEMENT" &&
        String(notification.metadata?.kind ?? "") === "wam_admin_lead_ops"
      )
    ) {
      continue;
    }
    const fromRelated = String(notification.relatedId ?? "").trim();
    const fromMeta = String(notification.metadata?.leadId ?? "").trim();
    const id = fromRelated || fromMeta;
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

export function operationalStatusKindLabel(
  notification: Pick<AppNotification, "title" | "metadata">,
): string {
  const kind = String(notification.metadata?.statusKind ?? "").trim();
  return STATUS_KIND_LABEL[kind] || notification.title || "Lead update";
}

/**
 * In-app copy. Prefers a lead fetch so custom notes stay out of push payloads.
 */
export function formatOperationalStatusInApp(
  notification: AppNotification,
  lead?: OperationalNotificationLead | null,
): { title: string; message: string; subtitle?: string } {
  const title = operationalStatusKindLabel(notification);
  const customer = lead?.customer_name?.trim() || null;
  if (lead) {
    const outcome = latestOperationalOutcome(lead);
    const summaryParts: string[] = [];
    if (outcome.status === "follow_up" || outcome.status === "unsuccessful") {
      if (outcome.explanation) summaryParts.push(outcome.explanation);
      if (outcome.callbackLabel) summaryParts.push(outcome.callbackLabel);
    } else if (outcome.status === "contacted") {
      summaryParts.push("The installer recorded customer contact.");
    } else if (outcome.status === "installed") {
      summaryParts.push(
        "Installation marked complete. Payment is confirmed separately.",
      );
    }
    return {
      title,
      subtitle: customer ?? undefined,
      message:
        summaryParts.join(" · ") ||
        notification.message ||
        "Open the lead for the latest status.",
    };
  }

  const catalog =
    String(notification.metadata?.reasonId ?? "") !== "other"
      ? String(notification.metadata?.reasonLabel ?? "").trim() || null
      : null;
  const hasCustomNote = notification.metadata?.hasCustomNote === true;
  const parts = [notification.message];
  if (catalog) parts.push(catalog);
  else if (hasCustomNote) {
    parts.push("Open the lead to read the installer’s note.");
  }
  return {
    title,
    subtitle: customer ?? undefined,
    message: parts.filter(Boolean).join(" · "),
  };
}

export function isSensitiveOperationalPushPayload(
  payload: Record<string, unknown> | null | undefined,
): boolean {
  const blob = JSON.stringify(payload ?? {});
  if (/07\d{8}|@|national.?id|id.?number/i.test(blob)) return true;
  const notes = String(
    (payload?.metadata as { notes?: unknown } | undefined)?.notes ?? "",
  );
  return notes.trim().length > 0;
}

export const OPERATIONAL_NOTIFICATION_LEAD_SELECT =
  "id, customer_name, status, callback_at, kyc_completed_at, installed_at, kyc_outcome, airtel_sr_number, metadata";
