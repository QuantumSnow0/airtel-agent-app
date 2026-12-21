import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../supabase";
import {
  isPrivilegedWorkRoleAccount,
  needsWorkRoleOnboarding,
  workRoleGatePath,
  type WorkRoleAgentRow,
  type WorkRoleGatePath,
} from "./workRoleCopy";

export const WORK_ROLE_SELECT =
  "is_installer, is_admin, is_super_admin, status, requested_is_installer, work_role_onboarding_at, pending_role_change_is_installer, pending_role_change_at, work_role_confirmed_at, work_role_confirmation_source, work_role_confirmed_by";

export * from "./workRoleCopy";

export function localWorkRoleKey(userId: string): string {
  return `work-role-onboarding:${userId}`;
}

export async function readLocalWorkRoleOnboarding(
  userId: string,
): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(localWorkRoleKey(userId));
  } catch {
    return null;
  }
}

export async function writeLocalWorkRoleOnboarding(userId: string): Promise<void> {
  try {
    await AsyncStorage.setItem(
      localWorkRoleKey(userId),
      new Date().toISOString(),
    );
  } catch {
    /* non-critical */
  }
}

export async function clearLocalWorkRoleOnboarding(userId: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(localWorkRoleKey(userId));
  } catch {
    /* non-critical */
  }
}

function rpcUnavailable(message: string | undefined): boolean {
  return /could not find the function|PGRST202|column .* does not exist/i.test(
    String(message ?? ""),
  );
}

export async function fetchWorkRoleState(userId: string): Promise<{
  row: WorkRoleAgentRow | null;
  needsOnboarding: boolean;
  gate: WorkRoleGatePath | null;
}> {
  const { data: base } = await supabase
    .from("agents")
    .select("is_installer, is_admin, is_super_admin, status")
    .eq("id", userId)
    .maybeSingle();
  const baseRow = (base ?? null) as WorkRoleAgentRow | null;
  // Admins only. is_installer = true is not an exemption.
  if (isPrivilegedWorkRoleAccount(baseRow)) {
    return { row: baseRow, needsOnboarding: false, gate: null };
  }

  const { data, error } = await supabase
    .from("agents")
    .select(WORK_ROLE_SELECT)
    .eq("id", userId)
    .maybeSingle();

  if (!error && data) {
    const row = data as WorkRoleAgentRow;
    return {
      row,
      needsOnboarding: needsWorkRoleOnboarding(row),
      gate: workRoleGatePath(row),
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
  const local = await readLocalWorkRoleOnboarding(userId);
  const onboarded =
    local ||
    (typeof meta.work_role_onboarding_at === "string"
      ? meta.work_role_onboarding_at
      : null);
  const requestedMeta =
    meta.requested_is_installer === true
      ? true
      : meta.requested_is_installer === false
        ? false
        : null;
  const row: WorkRoleAgentRow = {
    ...(baseRow ?? {}),
    work_role_onboarding_at: onboarded,
    requested_is_installer: requestedMeta,
    work_role_confirmed_at: null,
  };
  return {
    row,
    needsOnboarding: needsWorkRoleOnboarding(row),
    gate: workRoleGatePath(row),
  };
}

export async function submitWorkRoleSelection(input: {
  userId: string;
  isInstaller: boolean;
}): Promise<{
  ok: boolean;
  matched: boolean | null;
  pendingChange: boolean | null;
  error: string | null;
  backendReady: boolean;
}> {
  const { data, error } = await supabase.rpc("submit_agent_work_role", {
    p_is_installer: input.isInstaller,
  });
  if (!error) {
    const row = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
    if (row.ok === false) {
      return {
        ok: false,
        matched: null,
        pendingChange: null,
        error: String(row.error ?? "Could not save"),
        backendReady: true,
      };
    }
    await writeLocalWorkRoleOnboarding(input.userId);
    return {
      ok: true,
      matched: row.matched === true,
      pendingChange:
        typeof row.pendingChange === "boolean" ? row.pendingChange : null,
      error: null,
      backendReady: true,
    };
  }

  if (!rpcUnavailable(error.message)) {
    return {
      ok: false,
      matched: null,
      pendingChange: null,
      error: error.message,
      backendReady: true,
    };
  }

  await supabase.auth.updateUser({
    data: {
      requested_is_installer: input.isInstaller,
      work_role_onboarding_at: new Date().toISOString(),
    },
  });
  await writeLocalWorkRoleOnboarding(input.userId);
  return {
    ok: true,
    matched: null,
    pendingChange: null,
    error: null,
    backendReady: false,
  };
}

export async function switchWorkRole(input: {
  userId: string;
  isInstaller: boolean;
}): Promise<{
  ok: boolean;
  isInstaller: boolean | null;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc("switch_agent_work_role", {
    p_is_installer: input.isInstaller,
  });
  if (error) {
    return {
      ok: false,
      isInstaller: null,
      error: error.message,
    };
  }
  const row =
    data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  if (row.ok === false) {
    return {
      ok: false,
      isInstaller: null,
      error: String(row.error ?? "Could not switch role"),
    };
  }
  await writeLocalWorkRoleOnboarding(input.userId);
  return {
    ok: true,
    isInstaller:
      typeof row.isInstaller === "boolean"
        ? row.isInstaller
        : input.isInstaller,
    error: null,
  };
}
