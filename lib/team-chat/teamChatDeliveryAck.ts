import { laterWatermark, mergeTeamChatDeliveryAcks } from "./teamChat";

const pending = new Map<string, string>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushing = false;
let backoffMs = 150;

const CHUNK = 4;

export type TeamChatDeliveryAckFn = (
  conversationId: string,
  lastSeenAt: string,
) => Promise<{ ok: boolean; error: string | null }>;

export function queueTeamChatDeliveryAck(
  conversationId: string,
  seenAt: string,
): void {
  if (!conversationId || !seenAt) return;
  const previous = pending.get(conversationId) ?? null;
  pending.set(conversationId, laterWatermark(previous, seenAt) ?? seenAt);
  scheduleFlush(150);
}

export function queueTeamChatDeliveryAcks(
  targets: Array<{ conversationId: string; seenAt: string }>,
): void {
  for (const target of mergeTeamChatDeliveryAcks(targets)) {
    queueTeamChatDeliveryAck(target.conversationId, target.seenAt);
  }
}

export function clearTeamChatDeliveryAckQueue(): void {
  pending.clear();
  backoffMs = 150;
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
}

export function peekTeamChatDeliveryAckQueue(): {
  conversationId: string;
  seenAt: string;
}[] {
  return [...pending.entries()].map(([conversationId, seenAt]) => ({
    conversationId,
    seenAt,
  }));
}

function scheduleFlush(delay = backoffMs): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushTeamChatDeliveryAcks();
  }, delay);
}

export async function flushTeamChatDeliveryAcks(
  ackFn?: TeamChatDeliveryAckFn,
): Promise<void> {
  if (flushing) {
    scheduleFlush();
    return;
  }
  const batch = mergeTeamChatDeliveryAcks(
    [...pending.entries()].map(([conversationId, seenAt]) => ({
      conversationId,
      seenAt,
    })),
  );
  if (!batch.length) return;
  const ack =
    ackFn ??
    (await import("./teamChatService")).ackTeamChatDelivered;
  flushing = true;
  let failed = false;
  try {
    for (let i = 0; i < batch.length; i += CHUNK) {
      const chunk = batch.slice(i, i + CHUNK);
      const results = await Promise.all(
        chunk.map(async (target) => ({
          target,
          result: await ack(target.conversationId, target.seenAt),
        })),
      );
      for (const row of results) {
        if (row.result.ok) {
          const remaining = pending.get(row.target.conversationId) ?? null;
          if (
            !remaining ||
            laterWatermark(row.target.seenAt, remaining) === row.target.seenAt
          ) {
            pending.delete(row.target.conversationId);
          }
          continue;
        }
        failed = true;
      }
    }
  } finally {
    flushing = false;
    if (pending.size) {
      backoffMs = failed ? Math.min(backoffMs * 2, 5000) : 150;
      scheduleFlush(backoffMs);
    } else {
      backoffMs = 150;
    }
  }
}
