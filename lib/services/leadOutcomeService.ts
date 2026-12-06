/**
 * Report KYC / install outcomes via edge function (v1).
 */

import { getFunctionsAuthHeaders, supabase } from "../supabase";
import type { LeadOutcomeAction } from "../dispatch/types";

export type LeadOutcomeParams = {
  leadId: string;
  action: LeadOutcomeAction | "follow_up" | "unsuccessful";
  airtelSrNumber?: string;
  safaricomImei?: string;
  notes?: string;
  /** ISO date (YYYY-MM-DD) or datetime for action=defer / follow_up */
  callbackAt?: string;
  followUpReason?: string;
  unsuccessfulReason?: string;
  confirmInstalled?: boolean;
};

export type LeadOutcomeResult = {
  success: boolean;
  status?: string;
  statusCode?: number;
  releaseReason?: string;
  reassigned?: boolean;
  callbackAt?: string;
  commissionKes?: number;
  dispatch?: {
    outcome?: string;
    reason?: string;
    agentId?: string;
  };
  error?: string;
};

export async function submitLeadOutcome(
  params: LeadOutcomeParams,
): Promise<LeadOutcomeResult> {
  const auth = await getFunctionsAuthHeaders();
  if ("error" in auth) {
    return { success: false, error: auth.error };
  }

  const { data, error } = await supabase.functions.invoke("lead-outcome", {
    headers: auth,
    body: {
      leadId: params.leadId,
      action: params.action,
      airtelSrNumber: params.airtelSrNumber,
      safaricomImei: params.safaricomImei,
      notes: params.notes,
      callbackAt: params.callbackAt,
      followUpReason: params.followUpReason,
      unsuccessfulReason: params.unsuccessfulReason,
      confirmInstalled: params.confirmInstalled,
    },
  });

  if (error) {
    let message = error.message;
    const context = (error as { context?: Response }).context;
    const statusCode =
      context && typeof context.status === "number" ? context.status : undefined;
    if (data && typeof data === "object" && data !== null && "error" in data) {
      const nested = (data as { error?: unknown }).error;
      if (nested != null && String(nested).trim()) {
        message = String(nested);
      }
    } else if (context && typeof context.json === "function") {
      try {
        const body = (await context.clone().json()) as {
          error?: unknown;
          msg?: unknown;
        };
        if (body?.error != null) message = String(body.error);
        else if (body?.msg != null) message = String(body.msg);
      } catch {
        // ignore
      }
    }
    return { success: false, error: message, statusCode };
  }

  if (data?.error) {
    return { success: false, error: String(data.error) };
  }

  return {
    success: true,
    status: data?.status as string | undefined,
    releaseReason: data?.releaseReason as string | undefined,
    reassigned: data?.reassigned === true,
    callbackAt: data?.callbackAt as string | undefined,
    commissionKes:
      data?.commissionKes != null ? Number(data.commissionKes) : undefined,
    dispatch: data?.dispatch as LeadOutcomeResult["dispatch"],
  };
}

export function releaseReasonLabel(reason: string | null | undefined): string {
  switch (reason) {
    case "unreachable":
      return "Customer unreachable";
    case "declined":
      return "Customer declined";
    case "kyc_failed":
      return "KYC / registration failed";
    default:
      return reason ? reason.replace(/_/g, " ") : "Released";
  }
}
