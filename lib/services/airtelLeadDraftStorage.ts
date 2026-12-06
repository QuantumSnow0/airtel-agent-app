import AsyncStorage from "@react-native-async-storage/async-storage";
import type { AirtelLeadSubmitFormData } from "../validation/airtelConnectRegistrationSchemas";

const KEY = "wam.airtel_lead_submit_draft.v1";

/**
 * Persist a lead form when submit is blocked (no installer) or network fails,
 * so the agent can retry without re-entering customer details.
 */
export async function saveAirtelLeadDraft(
  form: AirtelLeadSubmitFormData,
): Promise<void> {
  try {
    await AsyncStorage.setItem(
      KEY,
      JSON.stringify({ savedAt: new Date().toISOString(), form }),
    );
  } catch {
    // Non-fatal — draft is best-effort.
  }
}

export async function loadAirtelLeadDraft(): Promise<AirtelLeadSubmitFormData | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { form?: AirtelLeadSubmitFormData };
    return parsed.form ?? null;
  } catch {
    return null;
  }
}

export async function clearAirtelLeadDraft(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
