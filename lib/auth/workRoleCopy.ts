export const WORK_ROLE_HEADING = "What best describes your work?";

export const WORK_ROLE_INSTALLER = {
  id: "installer" as const,
  title: "I manage customer installations",
  description:
    "I manage customer installations, follow up on leads and may have agents working under me.",
  isInstaller: true,
};

export const WORK_ROLE_AGENT = {
  id: "agent" as const,
  title: "I find and register customers",
  description:
    "I find customers who need internet, register their details and submit their connection requests through WAM Apps.",
  isInstaller: false,
};

export const WORK_ROLE_OPTIONS = [WORK_ROLE_INSTALLER, WORK_ROLE_AGENT] as const;

export type WorkRoleId = "installer" | "agent";

export type WorkRoleAgentRow = {
  is_installer?: boolean | null;
  is_admin?: boolean | null;
  is_super_admin?: boolean | null;
  requested_is_installer?: boolean | null;
  work_role_onboarding_at?: string | null;
  pending_role_change_is_installer?: boolean | null;
  pending_role_change_at?: string | null;
  work_role_confirmed_at?: string | null;
  work_role_confirmation_source?: string | null;
  work_role_confirmed_by?: string | null;
  status?: string | null;
};

export type WorkRoleGatePath = "/select-work-role" | "/awaiting-role-approval";

export function workRoleLabel(isInstaller: boolean | null | undefined): string {
  return isInstaller ? "Installer" : "Agent";
}

export function workRoleDescription(isInstaller: boolean | null | undefined): string {
  return isInstaller
    ? WORK_ROLE_INSTALLER.description
    : WORK_ROLE_AGENT.description;
}

export function isPrivilegedWorkRoleAccount(row: WorkRoleAgentRow | null): boolean {
  return Boolean(row?.is_admin || row?.is_super_admin);
}

export function needsWorkRoleOnboarding(row: WorkRoleAgentRow | null): boolean {
  if (isPrivilegedWorkRoleAccount(row)) return false;
  // Historical is_installer must not skip this screen. The original product
  // was installer-only, so that flag is not a confirmed work role.
  if (!row) return true;
  return !row.work_role_onboarding_at;
}

export function hasOfficialWorkRole(row: WorkRoleAgentRow | null): boolean {
  if (!row || isPrivilegedWorkRoleAccount(row)) return false;
  return Boolean(row.work_role_confirmed_at);
}

export function submittedWorkRoleIsInstaller(
  row: WorkRoleAgentRow | null,
): boolean | null {
  if (!row) return null;
  if (typeof row.pending_role_change_is_installer === "boolean") {
    return row.pending_role_change_is_installer;
  }
  if (typeof row.requested_is_installer === "boolean") {
    return row.requested_is_installer;
  }
  return null;
}

export function needsFirstRoleApprovalWait(row: WorkRoleAgentRow | null): boolean {
  if (!row || isPrivilegedWorkRoleAccount(row)) return false;
  if (hasOfficialWorkRole(row)) return false;
  return (
    Boolean(row.work_role_onboarding_at) ||
    typeof row.requested_is_installer === "boolean" ||
    typeof row.pending_role_change_is_installer === "boolean"
  );
}

export function hasPendingConfirmedRoleChange(
  row: WorkRoleAgentRow | null,
): boolean {
  if (!row || isPrivilegedWorkRoleAccount(row) || !hasOfficialWorkRole(row)) {
    return false;
  }
  return typeof row.pending_role_change_is_installer === "boolean";
}

export function operationalIsInstaller(row: WorkRoleAgentRow | null): boolean {
  if (!row) return false;
  if (isPrivilegedWorkRoleAccount(row)) return row.is_installer !== false;
  return hasOfficialWorkRole(row) && row.is_installer === true;
}

export function workRoleGatePath(
  row: WorkRoleAgentRow | null,
): WorkRoleGatePath | null {
  if (isPrivilegedWorkRoleAccount(row)) return null;
  if (hasOfficialWorkRole(row)) return null;
  if (needsFirstRoleApprovalWait(row)) return "/awaiting-role-approval";
  if (needsWorkRoleOnboarding(row)) return "/select-work-role";
  return null;
}

export function waitingExperienceCopy(row: WorkRoleAgentRow | null): {
  heading: string;
  message: string;
  roleLabel: string;
} {
  const requested = submittedWorkRoleIsInstaller(row);
  const roleLabel =
    requested == null ? "Not submitted" : workRoleLabel(requested);
  if (row?.status === "pending") {
    return {
      heading: "Your account is awaiting approval",
      message:
        "Your registration and selected work role are being reviewed by WAM Admin. You will get access to WAM Apps once both are approved.",
      roleLabel,
    };
  }
  return {
    heading: "Your role is awaiting approval",
    message:
      "Your selected work role has been submitted successfully. WAM Admin will review your request. You'll be able to access the relevant features once your role is approved.",
    roleLabel,
  };
}
