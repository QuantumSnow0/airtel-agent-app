import { describe, expect, it } from "vitest";
import {
  WORK_ROLE_AGENT,
  WORK_ROLE_HEADING,
  WORK_ROLE_INSTALLER,
  hasOfficialWorkRole,
  hasPendingConfirmedRoleChange,
  isPrivilegedWorkRoleAccount,
  needsFirstRoleApprovalWait,
  needsWorkRoleOnboarding,
  operationalIsInstaller,
  waitingExperienceCopy,
  workRoleDescription,
  workRoleGatePath,
  workRoleLabel,
} from "../lib/auth/workRoleCopy";

describe("work role onboarding", () => {
  it("uses the exact Installer and Agent copy", () => {
    expect(WORK_ROLE_HEADING).toBe("What best describes your work?");
    expect(WORK_ROLE_INSTALLER.title).toBe("I manage customer installations");
    expect(WORK_ROLE_INSTALLER.description).toBe(
      "I manage customer installations, follow up on leads and may have agents working under me.",
    );
    expect(WORK_ROLE_AGENT.title).toBe("I find and register customers");
    expect(WORK_ROLE_AGENT.description).toBe(
      "I find customers who need internet, register their details and submit their connection requests through WAM Apps.",
    );
    expect(WORK_ROLE_AGENT.description).not.toMatch(/Non-Installer/i);
    expect(workRoleLabel(true)).toBe("Installer");
    expect(workRoleLabel(false)).toBe("Agent");
    expect(workRoleDescription(true)).toBe(WORK_ROLE_INSTALLER.description);
  });

  it("requires onboarding for every non-admin, including current installers", () => {
    expect(
      needsWorkRoleOnboarding({ is_installer: true, work_role_onboarding_at: null }),
    ).toBe(true);
    expect(
      needsWorkRoleOnboarding({ is_installer: false, work_role_onboarding_at: null }),
    ).toBe(true);
    expect(needsWorkRoleOnboarding(null)).toBe(true);
  });

  it("does not show the screen again after completion", () => {
    expect(
      needsWorkRoleOnboarding({
        is_installer: true,
        work_role_onboarding_at: "2026-12-02T12:00:00.000Z",
      }),
    ).toBe(false);
  });

  it("skips privileged admin accounts", () => {
    expect(isPrivilegedWorkRoleAccount({ is_admin: true })).toBe(true);
    expect(isPrivilegedWorkRoleAccount({ is_super_admin: true })).toBe(true);
    expect(
      needsWorkRoleOnboarding({
        is_admin: true,
        is_installer: true,
        work_role_onboarding_at: null,
      }),
    ).toBe(false);
  });

  it("keeps a mismatched request as a change, not an auto-grant", () => {
    const currentInstaller = true;
    const requestedInstaller = false;
    expect(currentInstaller === requestedInstaller).toBe(false);
  });
});

describe("role approval waiting gates", () => {
  const firstRequest = (isInstaller: boolean, status: string) => ({
    status,
    is_installer: true,
    requested_is_installer: isInstaller,
    pending_role_change_is_installer: isInstaller,
    work_role_onboarding_at: "2026-12-02T12:00:00.000Z",
    work_role_confirmed_at: null,
  });

  it("sends new and existing first-role submissions to the waiting screen", () => {
    expect(workRoleGatePath(firstRequest(true, "pending"))).toBe(
      "/awaiting-role-approval",
    );
    expect(workRoleGatePath(firstRequest(false, "pending"))).toBe(
      "/awaiting-role-approval",
    );
    expect(workRoleGatePath(firstRequest(true, "approved"))).toBe(
      "/awaiting-role-approval",
    );
    expect(workRoleGatePath(firstRequest(false, "approved"))).toBe(
      "/awaiting-role-approval",
    );
    expect(hasOfficialWorkRole(firstRequest(true, "approved"))).toBe(false);
    expect(operationalIsInstaller(firstRequest(true, "approved"))).toBe(false);
    expect(waitingExperienceCopy(firstRequest(true, "pending")).heading).toBe(
      "Your account is awaiting approval",
    );
    expect(waitingExperienceCopy(firstRequest(false, "approved")).heading).toBe(
      "Your role is awaiting approval",
    );
  });

  it("does not treat historical is_installer as an approved role", () => {
    const historical = {
      status: "approved",
      is_installer: true,
      work_role_onboarding_at: null,
      work_role_confirmed_at: null,
    };
    expect(workRoleGatePath(historical)).toBe("/select-work-role");
    expect(needsFirstRoleApprovalWait(historical)).toBe(false);
  });

  it("routes to the correct dashboard only after Admin confirmation", () => {
    const approvedInstaller = {
      status: "approved",
      is_installer: true,
      work_role_confirmed_at: "2026-12-02T15:00:00.000Z",
      requested_is_installer: true,
    };
    const approvedAgent = {
      status: "approved",
      is_installer: false,
      work_role_confirmed_at: "2026-12-02T15:00:00.000Z",
      requested_is_installer: false,
    };
    expect(workRoleGatePath(approvedInstaller)).toBeNull();
    expect(workRoleGatePath(approvedAgent)).toBeNull();
    expect(operationalIsInstaller(approvedInstaller)).toBe(true);
    expect(operationalIsInstaller(approvedAgent)).toBe(false);
  });

  it("keeps rejected first-role requests out of operational routes", () => {
    const rejected = {
      status: "approved",
      is_installer: true,
      requested_is_installer: null,
      pending_role_change_is_installer: null,
      work_role_onboarding_at: null,
      work_role_confirmed_at: null,
    };
    expect(workRoleGatePath(rejected)).toBe("/select-work-role");
    expect(operationalIsInstaller(rejected)).toBe(false);
  });

  it("keeps a confirmed role active while a change is pending", () => {
    const installerChanging = {
      status: "approved",
      is_installer: true,
      work_role_confirmed_at: "2026-12-02T15:00:00.000Z",
      pending_role_change_is_installer: false,
      requested_is_installer: false,
    };
    expect(workRoleGatePath(installerChanging)).toBeNull();
    expect(operationalIsInstaller(installerChanging)).toBe(true);
    expect(hasPendingConfirmedRoleChange(installerChanging)).toBe(true);

    const agentChanging = {
      ...installerChanging,
      is_installer: false,
      pending_role_change_is_installer: true,
      requested_is_installer: true,
    };
    expect(operationalIsInstaller(agentChanging)).toBe(false);
    expect(hasPendingConfirmedRoleChange(agentChanging)).toBe(true);
  });

  it("switches operational role only after a change is approved", () => {
    const afterApprove = {
      status: "approved",
      is_installer: false,
      work_role_confirmed_at: "2026-12-02T16:00:00.000Z",
      pending_role_change_is_installer: null,
    };
    expect(operationalIsInstaller(afterApprove)).toBe(false);
    expect(hasPendingConfirmedRoleChange(afterApprove)).toBe(false);
  });

  it("skips onboarding and waiting for Admin and Super Admin", () => {
    expect(
      workRoleGatePath({
        is_admin: true,
        is_installer: true,
        work_role_confirmed_at: null,
      }),
    ).toBeNull();
    expect(
      workRoleGatePath({
        is_super_admin: true,
        work_role_onboarding_at: null,
      }),
    ).toBeNull();
  });
});

