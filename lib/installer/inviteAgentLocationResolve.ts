import {
  isFiniteCoordinate,
  originFromWorkingPlace,
  type InviteOrigin,
} from "./inviteAgentLocationFormat";

type LocationPermissionResult = { status?: string | null };

export type LocationBridge = {
  requestForegroundPermissionsAsync: () => Promise<LocationPermissionResult>;
  getCurrentPositionAsync: (options?: { accuracy?: number }) => Promise<{
    coords?: { latitude?: number; longitude?: number };
  }>;
  Accuracy?: { Balanced?: number };
};

export type InviteOriginResolveOptions = {
  loadLocationModule?: () => Promise<LocationBridge | null>;
  getSavedWorkingPlace?: () => Promise<unknown>;
};

function coordsOrigin(
  lat: unknown,
  lng: unknown,
  source: InviteOrigin["source"],
): InviteOrigin | null {
  if (!isFiniteCoordinate(lat) || !isFiniteCoordinate(lng) || Math.abs(lat) > 90) {
    return null;
  }
  return { lat, lng, source };
}

async function gpsOrigin(
  loadLocationModule: () => Promise<LocationBridge | null>,
): Promise<InviteOrigin | null> {
  try {
    const Location = await loadLocationModule();
    if (!Location?.requestForegroundPermissionsAsync) return null;
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission?.status !== "granted") return null;
    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy?.Balanced ?? 3,
    });
    return coordsOrigin(
      position?.coords?.latitude,
      position?.coords?.longitude,
      "gps",
    );
  } catch {
    return null;
  }
}

/** GPS when a location module is present and allowed; otherwise saved work pin. Never throws. */
export async function resolveInviteOrigin(
  options: InviteOriginResolveOptions = {},
): Promise<InviteOrigin | null> {
  try {
    if (options.loadLocationModule) {
      const gps = await gpsOrigin(options.loadLocationModule);
      if (gps) return gps;
    }
    if (options.getSavedWorkingPlace) {
      return originFromWorkingPlace(await options.getSavedWorkingPlace());
    }
    return null;
  } catch {
    return null;
  }
}
