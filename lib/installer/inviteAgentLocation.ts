import { getCachedAgentData } from "../cache/agentCache";
import { supabase } from "../supabase";
import {
  resolveInviteOrigin,
  type LocationBridge,
} from "./inviteAgentLocationResolve";

export * from "./inviteAgentLocationFormat";
export { resolveInviteOrigin } from "./inviteAgentLocationResolve";
export type {
  InviteOriginResolveOptions,
  LocationBridge,
} from "./inviteAgentLocationResolve";

async function loadExpoLocationModule(): Promise<LocationBridge | null> {
  try {
    const { requireOptionalNativeModule } = await import("expo-modules-core");
    if (!requireOptionalNativeModule("ExpoLocation")) {
      return null;
    }
    // Dynamic import: expo-location JS calls requireNativeModule at evaluate time.
    const Location = await import("expo-location");
    if (!Location?.requestForegroundPermissionsAsync) return null;
    return Location;
  } catch {
    return null;
  }
}

async function defaultSavedWorkingPlace(): Promise<unknown> {
  try {
    const cached = await getCachedAgentData();
    if (cached?.working_place != null) return cached.working_place;

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user?.id) return null;
    const { data } = await supabase
      .from("agents")
      .select("working_place")
      .eq("id", user.id)
      .maybeSingle();
    return data?.working_place ?? null;
  } catch {
    return null;
  }
}

/** Foreground GPS when the native module exists and is allowed; otherwise saved work pin. */
export async function resolveInstallerInviteOrigin() {
  return resolveInviteOrigin({
    loadLocationModule: loadExpoLocationModule,
    getSavedWorkingPlace: defaultSavedWorkingPlace,
  });
}
