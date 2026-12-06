import type { Router } from "expo-router";
import { waitForSession } from "../auth/googleAuth";
import { clearLocalWorkRoleOnboarding } from "../auth/workRole";
import { clearAgentDataCache } from "../cache/agentCache";
import { clearDashboardDataCache } from "../cache/dashboardCache";
import { getPostAuthHref } from "../google-places/workingPlaceGate";

export async function applyWorkRoleApprovedOpen(router: Router): Promise<void> {
  await clearAgentDataCache();
  await clearDashboardDataCache();

  const session = await waitForSession(2500);
  if (!session?.user) {
    router.replace("/login" as any);
    return;
  }

  await clearLocalWorkRoleOnboarding(session.user.id);

  let href = await getPostAuthHref(session.user.id);
  if (href === "/awaiting-role-approval") {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await clearAgentDataCache();
    href = await getPostAuthHref(session.user.id);
  }

  router.replace(href as any);
}
