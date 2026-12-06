import { describe, expect, it } from "vitest";
import {
  cleanInstallerGreeting,
  formatInstallerActivityTime,
} from "../lib/installer/installerHomeHelpers";

describe("installerHomeHelpers", () => {
  it("strips emoji from greeting", () => {
    expect(cleanInstallerGreeting("Good evening 👋,")).toBe("Good evening,");
    expect(cleanInstallerGreeting("Good morning 👋,")).toBe("Good morning,");
  });

  it("formats relative activity times", () => {
    const now = Date.parse("2026-11-18T16:00:00.000Z");
    expect(
      formatInstallerActivityTime("2026-11-18T14:00:00.000Z", now),
    ).toBe("2h ago");
    expect(
      formatInstallerActivityTime("2026-11-18T15:40:00.000Z", now),
    ).toBe("20m ago");
  });
});
