import AsyncStorage from "@react-native-async-storage/async-storage";
import type { TeamChatLocalStatus, TeamChatMessage } from "./teamChat";

export type TeamChatOutboxItem = {
  conversationId: string;
  body: string;
  clientIdempotencyKey: string;
  createdAt: string;
  replyToMessageId?: string | null;
  replyPreview?: string | null;
  replySenderId?: string | null;
  attempts: number;
  lastAttemptAt: string | null;
  status: TeamChatLocalStatus;
};

function keyFor(userId: string): string {
  return `team-chat:outbox:${userId}`;
}

function draftKey(userId: string, conversationId: string): string {
  return `team-chat:draft:${userId}:${conversationId}`;
}

export async function loadTeamChatOutbox(
  userId: string,
): Promise<TeamChatOutboxItem[]> {
  try {
    const raw = await AsyncStorage.getItem(keyFor(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TeamChatOutboxItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveTeamChatOutbox(
  userId: string,
  items: TeamChatOutboxItem[],
): Promise<void> {
  await AsyncStorage.setItem(keyFor(userId), JSON.stringify(items));
}

export async function upsertTeamChatOutboxItem(
  userId: string,
  item: TeamChatOutboxItem,
): Promise<TeamChatOutboxItem[]> {
  const items = await loadTeamChatOutbox(userId);
  const next = [
    ...items.filter(
      (row) =>
        !(
          row.conversationId === item.conversationId &&
          row.clientIdempotencyKey === item.clientIdempotencyKey
        ),
    ),
    item,
  ];
  await saveTeamChatOutbox(userId, next);
  return next;
}

export async function removeTeamChatOutboxItem(
  userId: string,
  conversationId: string,
  clientIdempotencyKey: string,
): Promise<TeamChatOutboxItem[]> {
  const items = (await loadTeamChatOutbox(userId)).filter(
    (row) =>
      !(
        row.conversationId === conversationId &&
        row.clientIdempotencyKey === clientIdempotencyKey
      ),
  );
  await saveTeamChatOutbox(userId, items);
  return items;
}

export function outboxItemToMessage(
  item: TeamChatOutboxItem,
  senderId: string,
): TeamChatMessage {
  return {
    id: `local:${item.clientIdempotencyKey}`,
    conversationId: item.conversationId,
    senderId,
    body: item.body,
    createdAt: item.createdAt,
    clientIdempotencyKey: item.clientIdempotencyKey,
    replyToMessageId: item.replyToMessageId ?? null,
    replyPreview: item.replyPreview ?? null,
    replySenderId: item.replySenderId ?? null,
    localStatus: item.status,
  };
}

export async function loadTeamChatDraft(
  userId: string,
  conversationId: string,
): Promise<string> {
  try {
    return (await AsyncStorage.getItem(draftKey(userId, conversationId))) ?? "";
  } catch {
    return "";
  }
}

export async function saveTeamChatDraft(
  userId: string,
  conversationId: string,
  draft: string,
): Promise<void> {
  const key = draftKey(userId, conversationId);
  if (!draft.trim()) {
    await AsyncStorage.removeItem(key);
    return;
  }
  await AsyncStorage.setItem(key, draft);
}
