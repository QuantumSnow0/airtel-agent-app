import {
  teamChatDeliveryAckFromSyncedBacklog,
  teamChatPendingDeliveryConversations,
  type TeamChatInboxItem,
  type TeamChatMessage,
} from "./teamChat";
import { queueTeamChatDeliveryAck } from "./teamChatDeliveryAck";
import {
  fetchTeamChatInbox,
  fetchTeamChatMessages,
  fetchTeamChatThreadState,
  fetchTeamChatUndeliveredMessages,
} from "./teamChatService";

const PAGE = 30;
const MAX_PAGES = 15;
const CHUNK = 4;

const inflight = new Set<string>();
const dirty = new Set<string>();

export async function syncTeamChatDeliveryBacklog(viewerId: string | null) {
  if (!viewerId) return;
  const inbox = await fetchTeamChatInbox();
  if (inbox.unavailable || inbox.error) return;
  const targets = teamChatPendingDeliveryConversations({
    viewerId,
    items: inbox.items,
  });
  for (let i = 0; i < targets.length; i += CHUNK) {
    const chunk = targets.slice(i, i + CHUNK);
    await Promise.all(
      chunk.map((target) =>
        syncTeamChatConversationDelivery({
          viewerId,
          conversationId: target.conversationId,
          after: target.after,
        }),
      ),
    );
  }
}

export async function syncTeamChatConversationDelivery(input: {
  viewerId: string | null;
  conversationId: string;
  after?: string | null;
}): Promise<void> {
  const { viewerId, conversationId } = input;
  if (!viewerId || !conversationId) return;
  const key = `${viewerId}:${conversationId}`;
  if (inflight.has(key)) {
    dirty.add(key);
    return;
  }
  inflight.add(key);
  try {
    let after = input.after ?? null;
    if (!after) {
      const state = await fetchTeamChatThreadState(conversationId);
      if (state.ok) after = state.ownDeliveredAt;
    }
    const synced = await loadUndeliveredRows({
      conversationId,
      after,
    });
    if (!synced) return;
    const ack = teamChatDeliveryAckFromSyncedBacklog({
      viewerId,
      conversationId,
      after,
      rows: synced.rows,
      reachedFloor: synced.reachedFloor,
    });
    if (ack) queueTeamChatDeliveryAck(ack.conversationId, ack.seenAt);
  } finally {
    inflight.delete(key);
    if (dirty.has(key)) {
      dirty.delete(key);
      void syncTeamChatConversationDelivery({
        viewerId,
        conversationId,
        after: input.after,
      });
    }
  }
}

async function loadUndeliveredRows(input: {
  conversationId: string;
  after: string | null;
}): Promise<{ rows: TeamChatMessage[]; reachedFloor: boolean } | null> {
  const first = await fetchTeamChatUndeliveredMessages({
    conversationId: input.conversationId,
    after: input.after,
    limit: PAGE,
  });
  if (first.error) return null;
  if (!first.fallback) {
    const rows = [...first.messages];
    let page = first.messages;
    while (page.length >= PAGE) {
      if (rows.length / PAGE >= MAX_PAGES) {
        return { rows, reachedFloor: false };
      }
      const next = await fetchTeamChatUndeliveredMessages({
        conversationId: input.conversationId,
        after: page[page.length - 1]?.createdAt ?? input.after,
        limit: PAGE,
      });
      if (next.error || next.fallback) return null;
      page = next.messages;
      if (!page.length) break;
      rows.push(...page);
    }
    return { rows, reachedFloor: true };
  }

  const rows: TeamChatMessage[] = [];
  let before: string | null = null;
  let reachedFloor = false;
  for (let i = 0; i < MAX_PAGES; i += 1) {
    const page = await fetchTeamChatMessages({
      conversationId: input.conversationId,
      before,
      limit: PAGE,
    });
    if (page.error) return null;
    if (!page.messages.length) {
      reachedFloor = true;
      break;
    }
    rows.push(...page.messages);
    const oldest = page.messages[0];
    const oldestMs = oldest ? Date.parse(oldest.createdAt) : Number.NaN;
    const afterMs = input.after ? Date.parse(input.after) : Number.NaN;
    if (page.messages.length < PAGE) {
      reachedFloor = true;
      break;
    }
    if (Number.isFinite(afterMs) && Number.isFinite(oldestMs) && oldestMs <= afterMs) {
      reachedFloor = true;
      break;
    }
    before = oldest?.createdAt ?? null;
    if (!before) {
      reachedFloor = true;
      break;
    }
  }
  return { rows, reachedFloor };
}

export function inboxHasPendingDelivery(
  items: TeamChatInboxItem[],
  viewerId: string | null,
): boolean {
  return teamChatPendingDeliveryConversations({ viewerId, items }).length > 0;
}
