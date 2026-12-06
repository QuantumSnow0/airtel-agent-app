/**
 * Per-agent persistent read state for Activity events that have no
 * notifications.is_read row (lead timestamps). Does not mark a whole
 * feed read on screen open.
 */

export type ActivityReadKv = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
};

type ReadFile = {
  v: 1;
  reads: Record<string, string>;
};

const PREFIX = "wam.agentActivityRead.v1.";
const MAX_ENTRIES = 400;
const TTL_MS = 90 * 24 * 60 * 60 * 1000;

let kvOverride: ActivityReadKv | null = null;
let writeChain: Promise<void> = Promise.resolve();

export function agentActivityReadStorageKey(agentId: string): string {
  return `${PREFIX}${agentId.trim()}`;
}

export function setAgentActivityReadStoreForTests(store: ActivityReadKv | null): void {
  kvOverride = store;
}

export function resetAgentActivityReadWritesForTests(): void {
  writeChain = Promise.resolve();
}

export function pruneAgentActivityReads(
  reads: Record<string, string>,
  nowMs = Date.now(),
): Record<string, string> {
  const cutoff = nowMs - TTL_MS;
  const kept = Object.entries(reads).filter(([, iso]) => {
    const t = Date.parse(iso);
    return Number.isFinite(t) && t >= cutoff;
  });
  kept.sort((a, b) => Date.parse(a[1]) - Date.parse(b[1]));
  const trimmed =
    kept.length > MAX_ENTRIES ? kept.slice(kept.length - MAX_ENTRIES) : kept;
  return Object.fromEntries(trimmed);
}

async function getKv(): Promise<ActivityReadKv> {
  if (kvOverride) return kvOverride;
  const { default: AsyncStorage } = await import(
    "@react-native-async-storage/async-storage"
  );
  return AsyncStorage;
}

function parseFile(raw: string | null): ReadFile {
  if (!raw) return { v: 1, reads: {} };
  try {
    const parsed = JSON.parse(raw) as ReadFile;
    if (parsed?.v === 1 && parsed.reads && typeof parsed.reads === "object") {
      return { v: 1, reads: parsed.reads };
    }
  } catch {
    // ignore
  }
  return { v: 1, reads: {} };
}

export async function loadAgentActivityReads(
  agentId: string,
): Promise<Set<string>> {
  const id = agentId.trim();
  if (!id) return new Set();
  try {
    const kv = await getKv();
    const file = parseFile(await kv.getItem(agentActivityReadStorageKey(id)));
    return new Set(Object.keys(pruneAgentActivityReads(file.reads)));
  } catch {
    return new Set();
  }
}

export async function markAgentActivityRead(
  agentId: string,
  eventId: string,
  nowIso = new Date().toISOString(),
): Promise<void> {
  const agent = agentId.trim();
  const event = eventId.trim();
  if (!agent || !event) return;

  const run = async () => {
    const kv = await getKv();
    const key = agentActivityReadStorageKey(agent);
    const file = parseFile(await kv.getItem(key));
    file.reads[event] = nowIso;
    file.reads = pruneAgentActivityReads(file.reads, Date.parse(nowIso) || Date.now());
    await kv.setItem(key, JSON.stringify(file));
  };

  writeChain = writeChain.then(run, run);
  await writeChain;
}
