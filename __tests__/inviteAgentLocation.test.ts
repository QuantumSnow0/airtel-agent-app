import { describe, expect, it } from "vitest";
import { haversineKm } from "../lib/google-places/parseGooglePlace";
import { resolveInviteOrigin } from "../lib/installer/inviteAgentLocationResolve";
import {
  formatApproximateDistance,
  formatInviteBusinessName,
  formatInviteLocationLabel,
  mapInviteAgentLocation,
  originFromWorkingPlace,
  sortAvailableAgentsByDistance,
} from "../lib/installer/inviteAgentLocationFormat";

describe("invite agent location", () => {
  it("reads registered work-location coordinates and never invents them from names", () => {
    expect(
      originFromWorkingPlace({
        name: "Nakuru CBD",
        formattedAddress: "Nakuru, Kenya",
      }),
    ).toBeNull();
    const origin = originFromWorkingPlace({
      placeId: "abc",
      name: "Nakuru CBD",
      formattedAddress: "Kenyatta Avenue, Nakuru",
      lat: -0.3031,
      lng: 36.08,
    });
    expect(origin).toEqual({
      lat: -0.3031,
      lng: 36.08,
      source: "saved",
    });
  });

  it("computes straight-line kilometres from coordinates", () => {
    const km = haversineKm(
      { lat: -1.286389, lng: 36.817223 },
      { lat: -1.292066, lng: 36.821945 },
    );
    expect(km).toBeGreaterThan(0.5);
    expect(km).toBeLessThan(1.2);
  });

  it("labels approximate distance and unavailable when a coordinate is missing", () => {
    expect(formatApproximateDistance(2.41)).toBe("2.4 km away (approx.)");
    expect(formatApproximateDistance(0.24)).toBe("240 m away (approx.)");
    expect(formatApproximateDistance(null)).toBe("Distance unavailable");
    expect(formatApproximateDistance(Number.NaN)).toBe("Distance unavailable");
  });

  it("shows business name and precise address without duplicating the agent name", () => {
    expect(
      formatInviteBusinessName({
        agentName: "Angela Mutheu Kioko",
        businessName: "Mwamalai Hardware And Gas Supplies",
      }),
    ).toBe("Mwamalai Hardware And Gas Supplies");
    expect(
      formatInviteBusinessName({
        agentName: "Angela Mutheu Kioko",
        businessName: "Angela Mutheu Kioko",
      }),
    ).toBeNull();
    expect(
      formatInviteLocationLabel({
        locationLabel: "Kenyatta Avenue, Nakuru",
        town: "Nakuru",
        area: "CBD",
      }),
    ).toBe("Kenyatta Avenue, Nakuru");
  });

  it("maps installer-only RPC rows without requiring raw coordinates", () => {
    const mapped = mapInviteAgentLocation({
      business_name: "Mwamalai Hardware And Gas Supplies",
      location_label: "Kenyatta Avenue, Nakuru",
      has_coordinates: true,
      distance_km: 2.4,
      town: "Nakuru",
      area: "CBD",
    });
    expect(mapped.businessName).toBe("Mwamalai Hardware And Gas Supplies");
    expect(mapped.locationLabel).toBe("Kenyatta Avenue, Nakuru");
    expect(mapped.distanceKm).toBe(2.4);
    expect(
      mapInviteAgentLocation({
        coverage_label: "Nakuru CBD",
        town: "Nakuru",
        area: "CBD",
      }).distanceKm,
    ).toBeNull();
  });

  it("sorts available agents nearest first with unknown distances last", () => {
    const sorted = sortAvailableAgentsByDistance([
      { name: "Far", distanceKm: 12 },
      { name: "Unknown", distanceKm: null },
      { name: "Near", distanceKm: 0.4 },
      { name: "Also unknown", distanceKm: null },
    ]);
    expect(sorted.map((a) => a.name)).toEqual([
      "Near",
      "Far",
      "Also unknown",
      "Unknown",
    ]);
  });
});

const savedPlace = {
  placeId: "abc",
  name: "Nakuru CBD",
  lat: -0.3031,
  lng: 36.08,
};

describe("invite agent origin resolution", () => {
  it("skips GPS when the native location module is missing and uses the saved work pin", async () => {
    const origin = await resolveInviteOrigin({
      loadLocationModule: async () => null,
      getSavedWorkingPlace: async () => savedPlace,
    });
    expect(origin).toEqual({
      lat: -0.3031,
      lng: 36.08,
      source: "saved",
    });
  });

  it("falls back to the saved work pin when location permission is denied", async () => {
    const origin = await resolveInviteOrigin({
      loadLocationModule: async () => ({
        requestForegroundPermissionsAsync: async () => ({ status: "denied" }),
        getCurrentPositionAsync: async () => {
          throw new Error("should not request coordinates");
        },
      }),
      getSavedWorkingPlace: async () => savedPlace,
    });
    expect(origin?.source).toBe("saved");
  });

  it("opens without coordinates when GPS and saved location are both unavailable", async () => {
    const origin = await resolveInviteOrigin({
      loadLocationModule: async () => null,
      getSavedWorkingPlace: async () => ({ name: "Nakuru CBD" }),
    });
    expect(origin).toBeNull();
  });

  it("uses GPS when the native module grants permission", async () => {
    const origin = await resolveInviteOrigin({
      loadLocationModule: async () => ({
        requestForegroundPermissionsAsync: async () => ({ status: "granted" }),
        getCurrentPositionAsync: async () => ({
          coords: { latitude: -1.286389, longitude: 36.817223 },
        }),
        Accuracy: { Balanced: 3 },
      }),
      getSavedWorkingPlace: async () => savedPlace,
    });
    expect(origin).toEqual({
      lat: -1.286389,
      lng: 36.817223,
      source: "gps",
    });
  });

  it("does not crash when the location module loader throws", async () => {
    const origin = await resolveInviteOrigin({
      loadLocationModule: async () => {
        throw new Error("Cannot find native module 'ExpoLocation'");
      },
      getSavedWorkingPlace: async () => savedPlace,
    });
    expect(origin?.source).toBe("saved");
  });
});
