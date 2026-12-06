import { parseGooglePlace, haversineKm } from "../google-places/parseGooglePlace";

export type InviteOrigin = {
  lat: number;
  lng: number;
  source: "gps" | "saved";
};

export type InviteAgentLocationFields = {
  businessName: string | null;
  locationLabel: string;
  hasCoordinates: boolean;
  distanceKm: number | null;
};

export function isFiniteCoordinate(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 180;
}

export function originFromWorkingPlace(raw: unknown): InviteOrigin | null {
  const place = parseGooglePlace(raw);
  if (!place) return null;
  if (!isFiniteCoordinate(place.lat) || !isFiniteCoordinate(place.lng)) return null;
  if (Math.abs(place.lat) > 90) return null;
  return { lat: place.lat, lng: place.lng, source: "saved" };
}

export function formatApproximateDistance(km: number | null | undefined): string {
  if (typeof km !== "number" || !Number.isFinite(km) || km < 0) {
    return "Distance unavailable";
  }
  if (km < 1) {
    const meters = Math.round(km * 1000);
    const label = meters < 1 ? "< 1 m" : `${meters} m`;
    return `${label} away (approx.)`;
  }
  const rounded = Math.round(km * 10) / 10;
  return `${rounded} km away (approx.)`;
}

export function formatInviteBusinessName(input: {
  agentName?: string | null;
  businessName?: string | null;
}): string | null {
  const business = input.businessName?.trim() || "";
  if (!business) return null;
  const agent = input.agentName?.trim() || "";
  if (agent && business.toLowerCase() === agent.toLowerCase()) return null;
  return business;
}

export function formatInviteLocationLabel(input: {
  locationLabel?: string | null;
  coverageLabel?: string | null;
  town?: string | null;
  area?: string | null;
}): string {
  const precise = input.locationLabel?.trim();
  if (precise) return precise;
  const parts = [input.area, input.town].filter(
    (part): part is string => !!part && part.trim().length > 0,
  );
  if (parts.length) return parts.join(", ");
  const coverage = input.coverageLabel?.trim();
  if (coverage && coverage !== "Area not set") return coverage;
  return "Location not set";
}

export function mapInviteAgentLocation(row: Record<string, unknown>): InviteAgentLocationFields {
  const distanceRaw = row.distance_km ?? row.distanceKm;
  const distanceKm =
    distanceRaw == null || distanceRaw === ""
      ? null
      : Number(distanceRaw);
  return {
    businessName:
      String(row.business_name ?? row.businessName ?? "").trim() || null,
    locationLabel: formatInviteLocationLabel({
      locationLabel: String(row.location_label ?? row.locationLabel ?? ""),
      coverageLabel: String(row.coverage_label ?? row.coverageLabel ?? ""),
      town: String(row.town ?? ""),
      area: String(row.area ?? ""),
    }),
    hasCoordinates:
      row.has_coordinates === true ||
      row.hasCoordinates === true ||
      (Number.isFinite(distanceKm) && (distanceKm as number) >= 0),
    distanceKm:
      Number.isFinite(distanceKm) && (distanceKm as number) >= 0
        ? (distanceKm as number)
        : null,
  };
}

export function clientDistanceKm(
  origin: InviteOrigin | null,
  agentPlace: unknown,
): number | null {
  if (!origin) return null;
  const place = parseGooglePlace(agentPlace);
  if (!place) return null;
  return Math.round(haversineKm(origin, place) * 10) / 10;
}

function knownDistance(km: number | null | undefined): km is number {
  return typeof km === "number" && Number.isFinite(km) && km >= 0;
}

/** Nearest first; unknown distances always after known distances. */
export function sortAvailableAgentsByDistance<
  T extends { distanceKm: number | null; name?: string | null },
>(agents: T[]): T[] {
  return [...agents].sort((a, b) => {
    const aKnown = knownDistance(a.distanceKm);
    const bKnown = knownDistance(b.distanceKm);
    if (aKnown && bKnown && a.distanceKm !== b.distanceKm) {
      return a.distanceKm - b.distanceKm;
    }
    if (aKnown && !bKnown) return -1;
    if (!aKnown && bKnown) return 1;
    return (a.name ?? "").localeCompare(b.name ?? "", undefined, {
      sensitivity: "base",
    });
  });
}
