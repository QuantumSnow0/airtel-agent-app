/**
 * Persistent acknowledgement that an installer has already seen the
 * incoming Team Lead popup for a given lead. Does not change lead status.
 */

export type TeamLeadAckKv = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
};

type AckFile = {
  v: 1;
  acks: Record<string, string>;
};

const PREFIX = "wam.teamLeadPopupAck.v1.";
const MAX_ENTRIES = 200;
const TTL_MS = 45 * 24 * 60 * 60 * 1000;

let kvOverride: TeamLeadAckKv | null = null;
let writeChain: Promise<void> = Promise.resolve();

export function teamLeadPopupAckStorageKey(installerId: string): string {
  return `${PREFIX}${installerId.trim()}`;
}

export function setTeamLeadPopupAckStoreForTests(store: TeamLeadAckKv | null): void {
  kvOverride = store;
}

export function resetTeamLeadPopupAckWritesForTests(): void {
  writeChain = Promise.resolve();
}

export function pruneTeamLeadPopupAcks(
  acks: Record<string, string>,
  nowMs = Date.now(),
): Record<string, string> {
  const cutoff = nowMs - TTL_MS;
  const kept = Object.entries(acks).filter(([, iso]) => {
    const t = Date.parse(iso);
    return Number.isFinite(t) && t >= cutoff;
  });
  kept.sort((a, b) => Date.parse(a[1]) - Date.parse(b[1]));
  const trimmed = kept.length > MAX_ENTRIES ? kept.slice(kept.length - MAX_ENTRIES) : kept;
  return Object.fromEntries(trimmed);
}

export function filterTeamLeadQueueAgainstAcks<T extends { leadId: string }>(
  items: T[],
  acknowledgedLeadIds: ReadonlySet<string>,
): T[] {
  return items.filter((item) => {
    const id = item.leadId.trim();
    return !!id && !acknowledgedLeadIds.has(id);
  });
}

async function getKv(): Promise<TeamLeadAckKv> {
  if (kvOverride) return kvOverride;
  const { default: AsyncStorage } = await import(
    "@react-native-async-storage/async-storage"
  );
  return AsyncStorage;
}

function parseFile(raw: string | null): AckFile {
  if (!raw) return { v: 1, acks: {} };
  try {
    const parsed = JSON.parse(raw) as AckFile;
    if (parsed?.v === 1 && parsed.acks && typeof parsed.acks === "object") {
      return { v: 1, acks: parsed.acks };
    }
  } catch {
    // ignore
  }
  return { v: 1, acks: {} };
}

export async function loadTeamLeadPopupAcks(
  installerId: string,
): Promise<Set<string>> {
  const id = installerId.trim();
  if (!id) return new Set();
  try {
    const kv = await getKv();
    const file = parseFile(await kv.getItem(teamLeadPopupAckStorageKey(id)));
    const pruned = pruneTeamLeadPopupAcks(file.acks);
    return new Set(Object.keys(pruned));
  } catch {
    return new Set();
  }
}

export async function acknowledgeTeamLeadPopup(
  installerId: string,
  leadId: string,
  nowIso = new Date().toISOString(),
): Promise<void> {
  const installer = installerId.trim();
  const lead = leadId.trim();
  if (!installer || !lead) return;

  const run = async () => {
    const kv = await getKv();
    const key = teamLeadPopupAckStorageKey(installer);
    const file = parseFile(await kv.getItem(key));
    file.acks[lead] = nowIso;
    file.acks = pruneTeamLeadPopupAcks(file.acks, Date.parse(nowIso) || Date.now());
    await kv.setItem(key, JSON.stringify(file));
  };

  writeChain = writeChain.then(run, run);
  await writeChain;
}
