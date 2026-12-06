import type { InboundLead } from "../dispatch/types";
import { humanizePackageLabel } from "../notifications/leadOfferCopy";

function str(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

export function formatTeamLeadVisit(
  date: string | null | undefined,
  time: string | null | undefined,
): string | null {
  const rawDate = date?.trim();
  const rawTime = time?.trim();
  let datePart: string | null = null;
  if (rawDate) {
    const d = new Date(rawDate.includes("T") ? rawDate : `${rawDate}T00:00:00`);
    if (Number.isFinite(d.getTime())) {
      datePart = d.toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    } else {
      datePart = rawDate;
    }
  }
  const timePart = rawTime ? formatClockTime(rawTime) : null;
  if (datePart && timePart) return `${datePart} · ${timePart}`;
  return datePart || timePart || null;
}

export function formatClockTime(raw: string): string {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return raw.trim();
  let hour = Number(m[1]);
  const minute = m[2];
  if (!Number.isFinite(hour)) return raw.trim();
  const suffix = hour >= 12 ? "PM" : "AM";
  hour = hour % 12 || 12;
  return `${hour}:${minute} ${suffix}`;
}

export function teamLeadPackageLine(lead: Pick<InboundLead, "plan_label" | "preferred_package">): string | null {
  const plan = str(lead.plan_label);
  if (plan) return humanizePackageLabel(plan);
  const pref = str(lead.preferred_package);
  if (!pref) return null;
  if (pref.toLowerCase() === "premium") return "Airtel 5G Premium";
  if (pref.toLowerCase() === "standard") return "Airtel 5G Standard";
  return humanizePackageLabel(pref);
}

export function teamLeadPlanLine(
  lead: Pick<InboundLead, "plan_label" | "plan_group" | "preferred_package">,
): string | null {
  const pkg = teamLeadPackageLine(lead);
  const pref = str(lead.preferred_package);
  if (pref) {
    const pretty =
      pref.toLowerCase() === "premium" || pref.toLowerCase() === "standard"
        ? `${pref.charAt(0).toUpperCase()}${pref.slice(1).toLowerCase()}`
        : humanizePackageLabel(pref);
    if (pretty && pretty !== pkg) return pretty;
  }
  const group = str(lead.plan_group);
  if (group && group !== pkg) return group;
  return null;
}

export function formatTeamLeadProgressAt(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  const datePart = d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const timePart = d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return `${datePart} · ${timePart}`;
}

export function teamLeadProgressCaption(
  eventId: string,
  installerName: string | null,
  detail?: string | null,
): string | null {
  const extra = detail?.trim() || null;
  if (eventId === "submitted") return "You registered this customer.";
  if (eventId === "assigned") {
    const who = installerName?.trim();
    return who
      ? `${who} is handling the installation.`
      : "Assigned to your installer.";
  }
  if (eventId === "reassigned") {
    return "A new installer is handling the installation.";
  }
  if (eventId === "customer_contacted") return "Customer contact was recorded.";
  if (eventId === "follow_up") {
    return extra || "Another call or visit was scheduled.";
  }
  if (eventId === "unsuccessful") {
    return extra || "This customer did not proceed.";
  }
  if (eventId === "install_verified") return "The installer reported the install complete.";
  return null;
}

export function agentTeamLeadActions(input: {
  hasCustomerPhone: boolean;
  hasMapPin: boolean;
  hasInstallerPhone: boolean;
}): {
  callCustomer: boolean;
  whatsappCustomer: boolean;
  openMaps: boolean;
  callInstaller: boolean;
  whatsappInstaller: boolean;
  reassignInstaller: false;
  submitInstall: false;
  updateStatus: false;
  releaseToPool: false;
} {
  return {
    callCustomer: input.hasCustomerPhone,
    whatsappCustomer: input.hasCustomerPhone,
    openMaps: input.hasMapPin,
    callInstaller: input.hasInstallerPhone,
    whatsappInstaller: input.hasInstallerPhone,
    reassignInstaller: false,
    submitInstall: false,
    updateStatus: false,
    releaseToPool: false,
  };
}
