/**
 * Clipboard must never be a static import on a tab screen.
 * `expo-clipboard` calls requireNativeModule('ExpoClipboard') at module
 * evaluate time. If that native module is absent from the installed binary,
 * a static import blanks the whole route in production (no error boundary).
 */
export async function copyTextToClipboard(text: string): Promise<{
  ok: boolean;
  error: string | null;
}> {
  try {
    const Clipboard = await import("expo-clipboard");
    await Clipboard.setStringAsync(text);
    return { ok: true, error: null };
  } catch (e: unknown) {
    const message =
      e && typeof e === "object" && "message" in e
        ? String((e as { message: unknown }).message)
        : "Clipboard is unavailable.";
    console.warn("copyTextToClipboard:", message);
    return { ok: false, error: message };
  }
}
