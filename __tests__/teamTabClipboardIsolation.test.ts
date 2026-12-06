import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.join(__dirname, "..");

function source(rel: string): string {
  return readFileSync(path.join(root, rel), "utf8");
}

describe("Team tab production clipboard isolation", () => {
  it("does not statically import expo-clipboard from Team tab modules", () => {
    const files = [
      "app/(tabs)/team.tsx",
      "components/installer-team/TeamDirectoryScreen.tsx",
      "components/installer-team/InviteAgentModal.tsx",
      "components/installer-team/AgentDetailsScreen.tsx",
      "components/TeamTabErrorBoundary.tsx",
    ];
    for (const file of files) {
      expect(source(file), file).not.toMatch(/from ["']expo-clipboard["']/);
    }
  });

  it("does not statically import expo-location from Invite Agent / Team tab modules", () => {
    const files = [
      "app/(tabs)/team.tsx",
      "components/installer-team/TeamDirectoryScreen.tsx",
      "components/installer-team/InviteAgentModal.tsx",
      "lib/installer/inviteAgentLocation.ts",
      "lib/installer/inviteAgentLocationFormat.ts",
      "lib/installer/inviteAgentLocationResolve.ts",
    ];
    for (const file of files) {
      const src = source(file);
      expect(src, file).not.toMatch(/from ["']expo-location["']/);
      expect(src, file).not.toMatch(/require\(["']expo-location["']\)/);
    }
  });
});
