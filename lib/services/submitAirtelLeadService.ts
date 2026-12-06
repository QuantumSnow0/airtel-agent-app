import { supabase } from "../supabase";
import type { AirtelLeadSubmitFormData } from "../validation/airtelConnectRegistrationSchemas";
import { parseGooglePlace } from "../google-places/parseGooglePlace";
import {
  clearAirtelLeadDraft,
  saveAirtelLeadDraft,
} from "./airtelLeadDraftStorage";
import { parseEdgeFunctionInvokeError } from "./parseEdgeFunctionError";

function toIsoDate(mdY: string): string | null {
  const [month, day, year] = mdY.split("/").map(Number);
  if (!month || !day || !year) return null;
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

function deriveInstallArea(place: {
  neighborhood: string | null;
  sublocalityLevel1: string | null;
  sublocality: string | null;
  locality: string | null;
}): string | null {
  return (
    place.neighborhood?.trim() ||
    place.sublocalityLevel1?.trim() ||
    place.sublocality?.trim() ||
    null
  );
}

export type SubmitAirtelLeadResult =
  | {
      success: true;
      leadId: string;
      dispatch?: { outcome?: string; reason?: string };
    }
  | {
      success: false;
      error: string;
      code?: string;
      duplicate?: boolean;
      existingLeadId?: string;
      /** Form was saved locally for retry (block / network). */
      draftSaved?: boolean;
    };

export async function submitAirtelInboundLead(
  form: AirtelLeadSubmitFormData,
): Promise<SubmitAirtelLeadResult> {
  try {
    const place = parseGooglePlace(form.googlePlace);
    if (!place) {
      return {
        success: false,
        error: "Select an installation landmark from the search results",
      };
    }

    const visitDateIso = toIsoDate(form.visitDate.trim());
    const { data, error } = await supabase.functions.invoke(
      "submit-agent-inbound-lead",
      {
        body: {
          customerName: form.customerName.trim(),
          primaryPhone: form.phoneNumber.trim(),
          email: form.email.trim(),
          installationTown: form.installationTown.trim(),
          installationArea: deriveInstallArea(place),
          deliveryLandmark: place.name,
          county: place.county,
          preferredPackage: form.preferredPackage,
          unitsRequired: form.unitsRequired,
          visitDate: visitDateIso ?? form.visitDate.trim(),
          visitTime: form.visitTime.trim(),
          googlePlace: place,
        },
      },
    );

    if (error) {
      const parsed = await parseEdgeFunctionInvokeError(error);
      const keepDraft =
        parsed.code === "TEAM_INSTALLER_REQUIRED" ||
        parsed.code === "TEAM_INSTALLER_INELIGIBLE" ||
        parsed.code === "TEAM_INSTALLER_MISSING" ||
        parsed.code === "TEAM_DIRECT_ASSIGN_UNAVAILABLE" ||
        /network|fetch|failed to send/i.test(parsed.message);
      if (keepDraft) {
        await saveAirtelLeadDraft(form);
      }
      return {
        success: false,
        error: parsed.message,
        code: parsed.code,
        duplicate: parsed.duplicate || undefined,
        existingLeadId: parsed.existingLeadId,
        draftSaved: keepDraft,
      };
    }

    if (data?.duplicate) {
      return {
        success: false,
        error: String(
          data.message ?? "An active lead already exists for this phone",
        ),
        duplicate: true,
        existingLeadId: data.existingLeadId
          ? String(data.existingLeadId)
          : undefined,
      };
    }

    if (data?.success === false && data?.error) {
      const code = typeof data.code === "string" ? data.code : undefined;
      const keepDraft =
        code === "TEAM_INSTALLER_REQUIRED" ||
        code === "TEAM_INSTALLER_INELIGIBLE" ||
        code === "TEAM_INSTALLER_MISSING" ||
        code === "TEAM_DIRECT_ASSIGN_UNAVAILABLE";
      if (keepDraft) await saveAirtelLeadDraft(form);
      return {
        success: false,
        error: String(data.error),
        code,
        draftSaved: keepDraft,
      };
    }

    if (!data?.success || !data?.leadId) {
      await saveAirtelLeadDraft(form);
      return {
        success: false,
        error: String(data?.error ?? "Lead submit failed"),
        draftSaved: true,
      };
    }

    await clearAirtelLeadDraft();
    return {
      success: true,
      leadId: String(data.leadId),
      dispatch: data.dispatch,
    };
  } catch (err) {
    await saveAirtelLeadDraft(form);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Could not submit lead",
      draftSaved: true,
    };
  }
}

export async function fetchSubmittedLeads(agentId: string) {
  const { data, error } = await supabase
    .from("inbound_leads")
    .select("*")
    .eq("submitted_by_agent_id", agentId)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) return { leads: [], error: error.message };
  return { leads: data ?? [] };
}
