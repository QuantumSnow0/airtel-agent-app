import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("expo-clipboard");
});

describe("copyTextToClipboard", () => {
  it("returns ok when expo-clipboard is available", async () => {
    vi.doMock("expo-clipboard", () => ({
      setStringAsync: vi.fn(async () => true),
    }));
    const { copyTextToClipboard } = await import("../lib/clipboard");
    await expect(copyTextToClipboard("token")).resolves.toEqual({
      ok: true,
      error: null,
    });
  });

  it("does not throw when ExpoClipboard is missing at call time", async () => {
    vi.doMock("expo-clipboard", () => ({
      setStringAsync: async () => {
        throw new Error("Cannot find native module 'ExpoClipboard'");
      },
    }));
    const { copyTextToClipboard } = await import("../lib/clipboard");
    const result = await copyTextToClipboard("token");
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/ExpoClipboard/);
  });
});
