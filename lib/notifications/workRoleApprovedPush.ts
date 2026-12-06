export const WORK_ROLE_APPROVED_KIND = "work_role_approved";
export const WORK_ROLE_APPROVED_EVENT = "WORK_ROLE_APPROVED";
/** Cold-start lastResponse window — Expo Go/killed apps often exceed 1s. */
export const WORK_ROLE_APPROVED_LAST_RESPONSE_MAX_AGE_MS = 90_000;

export function readPushMetadata(
  data: Record<string, unknown>,
): Record<string, unknown> {
  const raw = data.metadata;
  if (raw && typeof raw === "object") {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object") {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

export function isWorkRoleApprovedPush(
  data?: Record<string, unknown> | null,
): boolean {
  if (!data) return false;
  const metadata = readPushMetadata(data);
  const kind = String(metadata.kind ?? data.kind ?? "").toLowerCase();
  const event = String(metadata.event ?? data.event ?? "").toUpperCase();
  return (
    kind === WORK_ROLE_APPROVED_KIND || event === WORK_ROLE_APPROVED_EVENT
  );
}
