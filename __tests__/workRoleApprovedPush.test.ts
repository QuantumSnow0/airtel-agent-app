import { describe, expect, it } from "vitest";
import {
  isWorkRoleApprovedPush,
  WORK_ROLE_APPROVED_LAST_RESPONSE_MAX_AGE_MS,
} from "../lib/notifications/workRoleApprovedPush";

describe("work role approval push payload", () => {
  it("recognizes Expo SYSTEM_ANNOUNCEMENT metadata", () => {
    expect(
      isWorkRoleApprovedPush({
        type: "SYSTEM_ANNOUNCEMENT",
        metadata: {
          kind: "work_role_approved",
          event: "WORK_ROLE_APPROVED",
          approvedRole: "agent",
        },
      }),
    ).toBe(true);
    expect(
      isWorkRoleApprovedPush({
        type: "SYSTEM_ANNOUNCEMENT",
        event: "WORK_ROLE_APPROVED",
        approvedRole: "installer",
      }),
    ).toBe(true);
    expect(
      isWorkRoleApprovedPush({
        type: "SYSTEM_ANNOUNCEMENT",
        metadata: JSON.stringify({
          kind: "work_role_approved",
          approvedRole: "agent",
        }),
      }),
    ).toBe(true);
  });

  it("ignores other announcements and Team Chat", () => {
    expect(
      isWorkRoleApprovedPush({
        type: "SYSTEM_ANNOUNCEMENT",
        metadata: { kind: "leads_enabled", deepLink: "dashboard" },
      }),
    ).toBe(false);
    expect(
      isWorkRoleApprovedPush({
        type: "TEAM_CHAT_MESSAGE",
        metadata: { conversationId: "x" },
      }),
    ).toBe(false);
  });

  it("uses a cold-start window long enough for Expo Go", () => {
    expect(WORK_ROLE_APPROVED_LAST_RESPONSE_MAX_AGE_MS).toBeGreaterThanOrEqual(
      60_000,
    );
  });
});
