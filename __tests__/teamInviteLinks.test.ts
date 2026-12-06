import { describe, expect, it } from "vitest";
import {
  inviteShareMessageFromShortCode,
  normalizeTeamInviteShortCode,
  parseTeamInviteUrl,
  teamInviteHttpsUrl,
} from "../lib/installer/teamInviteLinks";

describe("team invite short codes and HTTPS links", () => {
  it("normalizes WAM-7K4P9Q and rejects confusing characters", () => {
    expect(normalizeTeamInviteShortCode("wam7k4p9q")).toBe("WAM-7K4P9Q");
    expect(normalizeTeamInviteShortCode("WAM-7K4P9O")).toBeNull();
    expect(normalizeTeamInviteShortCode("not-a-code")).toBeNull();
  });

  it("builds a WhatsApp-clickable HTTPS URL on the real WAM Apps host", () => {
    expect(teamInviteHttpsUrl("WAM-7K4P9Q")).toBe(
      "https://www.airtel5grouter.co.ke/wam-apps/invite/WAM-7K4P9Q",
    );
  });

  it("parses HTTPS, custom-scheme, and legacy invitation URLs", () => {
    expect(
      parseTeamInviteUrl(
        "https://www.airtel5grouter.co.ke/wam-apps/invite/WAM-7K4P9Q",
      ),
    ).toEqual({
      code: "WAM-7K4P9Q",
      token: null,
      invitationId: null,
    });
    expect(
      parseTeamInviteUrl("wamapps://team-invite?code=WAM-7K4P9Q")?.code,
    ).toBe("WAM-7K4P9Q");
    expect(
      parseTeamInviteUrl(
        "wamapps://team-invite/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      )?.invitationId,
    ).toBe("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
    expect(
      parseTeamInviteUrl("wamapps://team-invite?token=abc"),
    ).toEqual({
      code: null,
      token: "abc",
      invitationId: null,
    });
  });

  it("never puts the security token in the share message", () => {
    const share = inviteShareMessageFromShortCode("WAM-7K4P9Q");
    expect(share).toContain(
      "https://www.airtel5grouter.co.ke/wam-apps/invite/WAM-7K4P9Q",
    );
    expect(share).toContain("WAM-7K4P9Q");
    expect(share).not.toContain("token=");
  });
});
