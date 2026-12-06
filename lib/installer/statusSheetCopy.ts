import type { StatusSheetAction } from "./leadOperationalStatus";

export function statusSheetTitle(step: StatusSheetAction | null): string {
  if (step === "contacted") return "Mark as Contacted";
  if (step === "follow_up") return "Schedule Follow Up";
  if (step === "unsuccessful") return "Mark Unsuccessful";
  if (step === "installed") return "Record Installation";
  return "Update Status";
}

export function statusSheetSubtitle(step: StatusSheetAction | null): string {
  if (step === "contacted") return "Record that you spoke with this customer.";
  if (step === "follow_up") {
    return "Keep this customer assigned and choose when to call or visit again.";
  }
  if (step === "unsuccessful") {
    return "This customer will not proceed. You cannot reopen it yourself.";
  }
  if (step === "installed") {
    return "Record the completed installation with the Order ID.";
  }
  return "Select an update for this customer.";
}

export function statusActionLabel(action: StatusSheetAction): string {
  if (action === "contacted") return "Contacted";
  if (action === "follow_up") return "Follow Up";
  if (action === "unsuccessful") return "Unsuccessful";
  return "Installed";
}

export function unsuccessfulConfirmCopy(reasonLabel: string): {
  title: string;
  message: string;
  cancel: string;
  confirm: string;
} {
  return {
    title: "Mark lead as unsuccessful?",
    message: `Reason: ${reasonLabel}\n\nThis will close active follow-up for this customer. Contact WAM Admin if the outcome needs to be changed.`,
    cancel: "Cancel",
    confirm: "Confirm Unsuccessful",
  };
}

export function unsuccessfulSuccessCopy(): { title: string; message: string } {
  return {
    title: "Lead marked unsuccessful",
    message: "This customer is closed. Contact WAM Admin if the outcome needs to be changed.",
  };
}

export function copyLooksInternal(text: string): boolean {
  return /inbound[- ]pool|RPC|RLS|metadata|feature flag|lead-outcome/i.test(
    text,
  );
}
