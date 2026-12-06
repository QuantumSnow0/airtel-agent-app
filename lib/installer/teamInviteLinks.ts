/** Existing WAM Apps information site. Invitation links stay on this domain. */
export const WAM_APPS_HTTPS_ORIGIN = "https://www.airtel5grouter.co.ke";
export const WAM_APPS_INVITE_PATH = "/wam-apps/invite";

export const TEAM_INVITE_SHORT_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const TEAM_INVITE_SHORT_CODE_BODY_LENGTH = 6;
export const TEAM_INVITE_SHORT_CODE_PREFIX = "WAM-";

const CONFUSING = /[0OIL1]/i;

export function normalizeTeamInviteShortCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const compact = raw.trim().toUpperCase().replace(/[\s._]/g, "");
  if (!compact) return null;
  const body = compact.startsWith("WAM")
    ? compact.replace(/^WAM-?/, "")
    : compact;
  if (!/^[A-Z0-9]{6}$/.test(body)) return null;
  if (CONFUSING.test(body)) return null;
  for (const ch of body) {
    if (!TEAM_INVITE_SHORT_CODE_ALPHABET.includes(ch)) return null;
  }
  return `${TEAM_INVITE_SHORT_CODE_PREFIX}${body}`;
}

export function formatTeamInviteShortCodeInput(raw: string): string {
  const compact = raw.toUpperCase().replace(/[^A-Z0-9-]/g, "");
  if (!compact) return "";
  if (compact.startsWith("WAM")) {
    const rest = compact.slice(3).replace(/^-/, "").slice(0, TEAM_INVITE_SHORT_CODE_BODY_LENGTH);
    return rest.length ? `WAM-${rest}` : "WAM-";
  }
  return compact.slice(0, TEAM_INVITE_SHORT_CODE_BODY_LENGTH);
}

export function teamInviteHttpsUrl(shortCode: string): string {
  const normalized = normalizeTeamInviteShortCode(shortCode) ?? shortCode.trim().toUpperCase();
  return `${WAM_APPS_HTTPS_ORIGIN}${WAM_APPS_INVITE_PATH}/${encodeURIComponent(normalized)}`;
}

/** Existing 1.0.9 custom scheme. No App Links / Universal Links. */
export function teamInviteAppUrl(shortCode: string): string {
  const normalized = normalizeTeamInviteShortCode(shortCode) ?? shortCode.trim();
  return `wamapps://team-invite?code=${encodeURIComponent(normalized)}`;
}

export type ParsedTeamInviteLink = {
  code: string | null;
  token: string | null;
  invitationId: string | null;
};

export function parseTeamInviteUrl(url: string): ParsedTeamInviteLink | null {
  if (!url || !/invite/i.test(url)) return null;
  try {
    const httpsInvite = url.match(/\/invite\/([^/?#]+)/i);
    const pathId = url.match(/team-invite\/([0-9a-fA-F-]{36})/);
    const pathCode = url.match(/(?:team-invite|invite)\/(WAM-?[A-Z0-9]{6})/i);
    let parsed: URL | null = null;
    try {
      parsed = new URL(url.replace(/^wamapps:\/\//i, "https://wamapps.local/"));
    } catch {
      parsed = null;
    }
    const qp = parsed?.searchParams;
    const codeParam = qp?.get("code") ?? qp?.get("short_code") ?? "";
    const tokenParam = qp?.get("token") ?? "";
    const code = normalizeTeamInviteShortCode(
      decodeURIComponent(httpsInvite?.[1] ?? pathCode?.[1] ?? codeParam ?? ""),
    );
    const invitationId = pathId?.[1] ?? qp?.get("id") ?? null;
    const token = tokenParam.trim() || null;
    if (!code && !token && !invitationId) return null;
    return { code, token, invitationId };
  } catch {
    return null;
  }
}

export function inviteShareMessageFromShortCode(
  shortCode: string,
  installerName?: string | null,
): string {
  const code = normalizeTeamInviteShortCode(shortCode) ?? shortCode.trim().toUpperCase();
  const https = teamInviteHttpsUrl(code);
  const who = installerName?.trim();
  const greeting = who ? `Hi! I'd like to invite you to join my team on WAM Apps.` : `Hi! I'd like to invite you to join an Installer team on WAM Apps.`;
  return (
    `${greeting} Use this link to view and respond to my invitation: ${https} You can also enter this invitation code in WAM Apps: ${code}`
  );
}

export function displayInvitationStatus(
  status: string,
  expiresAt?: string | null,
  nowMs = Date.now(),
): string {
  if (status === "pending" && expiresAt) {
    const t = new Date(expiresAt).getTime();
    if (Number.isFinite(t) && t <= nowMs) return "Expired";
  }
  if (status === "pending") return "Pending";
  if (status === "accepted") return "Accepted";
  if (status === "declined") return "Declined";
  if (status === "revoked") return "Revoked";
  if (status === "expired") return "Expired";
  return status;
}
