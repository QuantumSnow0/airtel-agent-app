import { supabase } from "../supabase";
import {
  pendingInviteHref,
  takePendingTeamInvite,
} from "../installer/pendingTeamInvite";
import { hasWorkingPlace } from "./parseGooglePlace";
import { isAgentProfileIncomplete } from "../auth/agentProfileCompleteness";
import { fetchWorkRoleState } from "../auth/workRole";

const workingPlaceReady = { current: false };

export function markWorkingPlaceReady(ready: boolean): void {
  workingPlaceReady.current = ready;
}

export function isWorkingPlaceReady(): boolean {
  return workingPlaceReady.current;
}

const AUTH_OPEN_ROUTES = new Set([
  "index",
  "login",
  "register",
  "verify-email",
  "forgot-password",
  "reset-password",
  "privacy-policy",
  "update-required",
  "set-working-location",
  "complete-profile",
  "select-work-role",
  "awaiting-role-approval",
  "callback",
  "google-auth",
  "team-invite",
  "team-invites",
]);

export function isAuthOpenRoute(
  pathname: string,
  segments: readonly string[],
): boolean {
  const leaf = segments[segments.length - 1];
  if (leaf && AUTH_OPEN_ROUTES.has(leaf)) return true;
  if (pathname.includes("auth/callback")) return true;
  if (pathname.includes("complete-profile")) return true;
  if (pathname.includes("select-work-role")) return true;
  if (pathname.includes("awaiting-role-approval")) return true;
  if (pathname.includes("team-invite")) return true;
  return AUTH_OPEN_ROUTES.has(pathname.replace(/^\//, ""));
}

export function isSetWorkingLocationRoute(
  pathname: string,
  segments: readonly string[],
): boolean {
  return (
    pathname.includes("set-working-location") ||
    segments.includes("set-working-location")
  );
}

export function isCompleteProfileRoute(
  pathname: string,
  segments: readonly string[],
): boolean {
  return (
    pathname.includes("complete-profile") ||
    segments.includes("complete-profile")
  );
}

export function isSelectWorkRoleRoute(
  pathname: string,
  segments: readonly string[],
): boolean {
  return (
    pathname.includes("select-work-role") ||
    segments.includes("select-work-role")
  );
}

export function isAwaitingRoleApprovalRoute(
  pathname: string,
  segments: readonly string[],
): boolean {
  return (
    pathname.includes("awaiting-role-approval") ||
    segments.includes("awaiting-role-approval")
  );
}

export async function getPostAuthHref(userId: string): Promise<string> {
  // Always verify against DB — stale cache after Google signup (no agents row yet)
  // or a deleted agent row must not send users to /dashboard.
  const { data } = await supabase
    .from("agents")
    .select("airtel_phone, safaricom_phone, working_place")
    .eq("id", userId)
    .maybeSingle();

  if (!data || isAgentProfileIncomplete(data)) {
    markWorkingPlaceReady(false);
    return "/complete-profile";
  }

  const workRole = await fetchWorkRoleState(userId);
  if (workRole.gate === "/select-work-role") {
    markWorkingPlaceReady(hasWorkingPlace(data.working_place));
    return "/select-work-role";
  }
  if (workRole.gate === "/awaiting-role-approval") {
    markWorkingPlaceReady(hasWorkingPlace(data.working_place));
    return "/awaiting-role-approval";
  }

  if (hasWorkingPlace(data.working_place)) {
    markWorkingPlaceReady(true);
    const pending = await takePendingTeamInvite();
    if (pending) return pendingInviteHref(pending);
    return "/dashboard";
  }

  markWorkingPlaceReady(false);
  return "/set-working-location";
}
