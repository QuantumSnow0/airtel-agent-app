/** Normalize dashboard greeting for installer header (no emoji). */
export function cleanInstallerGreeting(greeting: string): string {
  const cleaned = greeting
    .replace(/\s*👋\s*,?/g, "")
    .replace(/,$/, "")
    .trim();
  return cleaned ? `${cleaned},` : "Hello,";
}

export function formatInstallerActivityTime(iso: string, nowMs = Date.now()): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const diffMs = nowMs - t;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}
