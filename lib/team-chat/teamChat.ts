export const TEAM_CHAT_MAX_BODY = 1000;
export const TEAM_CHAT_NOTIFICATION_PREVIEW_MAX = 120;
export const TEAM_CHAT_INBOX_LIST_PRIVATE_CHANNELS = false;

export type TeamChatPeerRole = "agent" | "installer";

export type TeamChatInboxItem = {
  peerId: string;
  peerName: string | null;
  peerRole: TeamChatPeerRole;
  conversationId: string | null;
  lastMessagePreview: string | null;
  lastMessageAt: string | null;
  lastSenderId: string | null;
  lastMessageId?: string | null;
  peerDeliveredAt?: string | null;
  peerReadAt?: string | null;
  ownDeliveredAt?: string | null;
  unreadCount: number;
};

export type TeamChatLocalStatus = "sending" | "sent" | "failed";

export type TeamChatDeliveryStatus =
  | "sending"
  | "sent"
  | "delivered"
  | "read"
  | "failed";

export type TeamChatMessage = {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: string;
  clientIdempotencyKey: string;
  replyToMessageId?: string | null;
  replyPreview?: string | null;
  replySenderId?: string | null;
  localStatus?: TeamChatLocalStatus;
};

export function previewTeamChatBody(
  value: string | null | undefined,
  maxLength = 80,
): string | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const max = Number(maxLength) > 0 ? Number(maxLength) : 80;
  if (text.length <= max) return text;
  return `${text.slice(0, max).trimEnd()}…`;
}

export function previewTeamChatNotificationBody(
  value: string | null | undefined,
): string | null {
  return previewTeamChatBody(value, TEAM_CHAT_NOTIFICATION_PREVIEW_MAX);
}

function isGenericTeamChatTitle(value: string): boolean {
  return /^new message from your team\.?$/i.test(value.trim());
}

function isGenericTeamChatMessage(value: string): boolean {
  return /^open team chat to read it\.?$/i.test(value.trim());
}

export function validateTeamChatBody(raw: string): {
  ok: boolean;
  body: string;
  error: string | null;
} {
  const body = String(raw ?? "").trim();
  if (!body) return { ok: false, body: "", error: "EMPTY_MESSAGE" };
  if (body.length > TEAM_CHAT_MAX_BODY) {
    return { ok: false, body, error: "MESSAGE_TOO_LONG" };
  }
  return { ok: true, body, error: null };
}

export function unreadFromOtherMessages(input: {
  viewerId: string;
  lastReadAt: string | null;
  messages: Array<{ senderId: string; createdAt: string }>;
}): number {
  const lastRead = input.lastReadAt ? Date.parse(input.lastReadAt) : 0;
  let count = 0;
  for (const message of input.messages) {
    if (message.senderId === input.viewerId) continue;
    const at = Date.parse(message.createdAt);
    if (!Number.isFinite(at) || at <= lastRead) continue;
    count += 1;
  }
  return count;
}

export function sortInboxByRecent(items: TeamChatInboxItem[]): TeamChatInboxItem[] {
  return [...items].sort((a, b) => {
    const aAt = a.lastMessageAt ? Date.parse(a.lastMessageAt) : 0;
    const bAt = b.lastMessageAt ? Date.parse(b.lastMessageAt) : 0;
    return bAt - aAt;
  });
}

export type TeamChatMembershipPeer = {
  agentId: string;
  name: string | null;
};

function richerInboxItem(
  left: TeamChatInboxItem,
  right: TeamChatInboxItem,
): TeamChatInboxItem {
  const leftAt = left.lastMessageAt ? Date.parse(left.lastMessageAt) : 0;
  const rightAt = right.lastMessageAt ? Date.parse(right.lastMessageAt) : 0;
  const newer = rightAt > leftAt ? right : left;
  const older = newer === right ? left : right;
  return {
    ...newer,
    peerName: newer.peerName || older.peerName,
    conversationId: newer.conversationId || older.conversationId,
    unreadCount: Math.max(newer.unreadCount || 0, older.unreadCount || 0),
  };
}

/** Active memberships are the source of truth; inbox fills history/unread. */
export function mergeInstallerTeamChatContacts(
  memberships: TeamChatMembershipPeer[],
  inbox: TeamChatInboxItem[],
): TeamChatInboxItem[] {
  const byPeer = new Map<string, TeamChatInboxItem>();
  for (const row of inbox) {
    if (!row.peerId) continue;
    const prev = byPeer.get(row.peerId);
    byPeer.set(row.peerId, prev ? richerInboxItem(prev, row) : row);
  }

  const seen = new Set<string>();
  const out: TeamChatInboxItem[] = [];
  for (const member of memberships) {
    const agentId = String(member.agentId ?? "").trim();
    if (!agentId || seen.has(agentId)) continue;
    seen.add(agentId);
    const existing = byPeer.get(agentId);
    if (existing) {
      out.push({
        ...existing,
        peerId: agentId,
        peerName: existing.peerName || member.name,
        peerRole: "agent",
      });
      continue;
    }
    out.push({
      peerId: agentId,
      peerName: member.name,
      peerRole: "agent",
      conversationId: null,
      lastMessagePreview: null,
      lastMessageAt: null,
      lastSenderId: null,
      unreadCount: 0,
    });
  }
  return out;
}

export function sortInstallerTeamChatContacts(
  items: TeamChatInboxItem[],
): TeamChatInboxItem[] {
  return [...items].sort((a, b) => {
    const aUnread = (a.unreadCount || 0) > 0 ? 1 : 0;
    const bUnread = (b.unreadCount || 0) > 0 ? 1 : 0;
    if (aUnread !== bUnread) return bUnread - aUnread;

    const aAt = a.lastMessageAt ? Date.parse(a.lastMessageAt) : 0;
    const bAt = b.lastMessageAt ? Date.parse(b.lastMessageAt) : 0;
    const aHas = aAt > 0 ? 1 : 0;
    const bHas = bAt > 0 ? 1 : 0;
    if (aHas !== bHas) return bHas - aHas;
    if (aHas && aAt !== bAt) return bAt - aAt;

    const aName = (a.peerName || "").trim();
    const bName = (b.peerName || "").trim();
    if (aName && bName) {
      return aName.localeCompare(bName, undefined, { sensitivity: "base" });
    }
    if (aName) return -1;
    if (bName) return 1;
    return a.peerId.localeCompare(b.peerId);
  });
}

export function homeTeamChatPreviews(
  items: TeamChatInboxItem[],
  limit = 5,
): TeamChatInboxItem[] {
  return sortInboxByRecent(items.filter((row) => Boolean(row.lastMessageAt))).slice(
    0,
    limit,
  );
}

export function teamChatKeyboardLift(input: {
  windowHeight: number;
  keyboardHeight?: number | null;
  extra?: number | null;
}): number {
  const windowHeight = Number(input.windowHeight) || 0;
  const height = Number(input.keyboardHeight) || 0;
  const extra = Math.max(0, Number(input.extra) || 0);
  if (height < 80) return 0;
  if (windowHeight > 0 && height > windowHeight * 0.7) return 0;
  const maxLift = windowHeight > 0 ? Math.max(0, windowHeight - 180) : height;
  return Math.min(Math.round(height) + extra, maxLift);
}

export function teamChatComposerSafePad(input: {
  keyboardLift: number;
  safeBottom: number;
}): number {
  if (input.keyboardLift > 0) return 10;
  return Math.max(input.safeBottom, 10);
}

export function isIncomingTeamChatMessage(
  message: Pick<TeamChatMessage, "id" | "senderId">,
  viewerId: string | null,
): boolean {
  if (!viewerId) return false;
  if (!message.senderId || message.senderId === viewerId) return false;
  if (!message.id || message.id.startsWith("local:")) return false;
  return true;
}

export function isCompleteIncomingTeamChatPayload(
  message: Pick<TeamChatMessage, "id" | "senderId" | "createdAt" | "conversationId" | "body">,
  viewerId: string | null,
): boolean {
  if (!isIncomingTeamChatMessage(message, viewerId)) return false;
  if (!message.conversationId || !message.createdAt) return false;
  if (typeof message.body !== "string") return false;
  if (!Number.isFinite(Date.parse(message.createdAt))) return false;
  return true;
}

export function isAfterTeamChatWatermark(
  at: string | null | undefined,
  after: string | null | undefined,
): boolean {
  if (!at) return false;
  if (!after) return true;
  const a = Date.parse(after);
  const b = Date.parse(at);
  if (!Number.isFinite(b)) return false;
  if (!Number.isFinite(a)) return true;
  return b > a;
}

export function teamChatDeliveryAckFromIncomingMessage(input: {
  viewerId: string | null;
  conversationId?: string | null;
  message: Pick<
    TeamChatMessage,
    "id" | "senderId" | "createdAt" | "conversationId" | "body"
  >;
}): { conversationId: string; seenAt: string } | null {
  const conversationId =
    input.conversationId || input.message.conversationId || "";
  if (
    !isCompleteIncomingTeamChatPayload(
      { ...input.message, conversationId },
      input.viewerId,
    )
  ) {
    return null;
  }
  return { conversationId, seenAt: input.message.createdAt };
}

/** Inbox metadata must never become a delivery watermark. */
export function teamChatDeliveryAcksFromInbox(
  _input?: unknown,
): { conversationId: string; seenAt: string }[] {
  return [];
}

export function teamChatPendingDeliveryConversations(input: {
  viewerId: string | null;
  items: TeamChatInboxItem[];
}): { conversationId: string; after: string | null }[] {
  if (!input.viewerId) return [];
  const out: { conversationId: string; after: string | null }[] = [];
  for (const item of input.items) {
    if (!item.conversationId || !item.lastMessageAt) continue;
    const after = item.ownDeliveredAt ?? null;
    if (!isAfterTeamChatWatermark(item.lastMessageAt, after)) continue;
    out.push({ conversationId: item.conversationId, after });
  }
  return out;
}

/**
 * Acknowledge only incoming rows actually returned, and only when the
 * backlog walk reached the previous watermark or the start of the thread.
 * A timestamp watermark is cumulative: advancing it marks every earlier
 * incoming server row delivered, so a gap must not be acknowledged.
 */
export function teamChatDeliveryAckFromSyncedBacklog(input: {
  viewerId: string | null;
  conversationId: string;
  after?: string | null;
  rows: Array<
    Pick<
      TeamChatMessage,
      "id" | "senderId" | "createdAt" | "conversationId" | "body"
    >
  >;
  reachedFloor: boolean;
}): { conversationId: string; seenAt: string } | null {
  if (!input.reachedFloor || !input.conversationId || !input.viewerId) {
    return null;
  }
  let seenAt: string | null = null;
  for (const row of input.rows) {
    const ack = teamChatDeliveryAckFromIncomingMessage({
      viewerId: input.viewerId,
      conversationId: input.conversationId,
      message: row,
    });
    if (!ack) continue;
    if (!isAfterTeamChatWatermark(ack.seenAt, input.after ?? null)) continue;
    seenAt = laterWatermark(seenAt, ack.seenAt);
  }
  if (!seenAt) return null;
  return { conversationId: input.conversationId, seenAt };
}

export const TEAM_CHAT_READ_VIEWABILITY = {
  itemVisiblePercentThreshold: 60,
  minimumViewTime: 250,
} as const;

export function canAckTeamChatRead(input: {
  appState?: string | null;
  focused: boolean;
}): boolean {
  return input.focused === true && input.appState === "active";
}

/**
 * Read receipts use the latest qualifying *visible* incoming message.
 * The server watermark is cumulative: acknowledging that timestamp also
 * marks every earlier incoming message in the conversation as read.
 */
export function teamChatReadAckFromViewableRows(input: {
  viewerId: string | null;
  conversationId?: string | null;
  appState?: string | null;
  focused: boolean;
  rows: Array<{ kind?: string; message?: TeamChatMessage } | TeamChatMessage>;
}): { conversationId: string; seenAt: string } | null {
  if (!canAckTeamChatRead(input)) return null;
  const conversationId = input.conversationId ?? "";
  if (!conversationId) return null;
  let seenAt: string | null = null;
  for (const row of input.rows) {
    const message =
      row && typeof row === "object" && "kind" in row
        ? row.kind === "msg"
          ? row.message
          : undefined
        : (row as TeamChatMessage);
    if (!message) continue;
    const ack = teamChatDeliveryAckFromIncomingMessage({
      viewerId: input.viewerId,
      conversationId,
      message,
    });
    if (!ack) continue;
    seenAt = laterWatermark(seenAt, ack.seenAt);
  }
  if (!seenAt) return null;
  return { conversationId, seenAt };
}

export function mergeTeamChatDeliveryAcks(
  targets: Array<{ conversationId: string; seenAt: string }>,
): { conversationId: string; seenAt: string }[] {
  const byConversation = new Map<string, string>();
  for (const target of targets) {
    if (!target.conversationId || !target.seenAt) continue;
    const previous = byConversation.get(target.conversationId) ?? null;
    byConversation.set(
      target.conversationId,
      laterWatermark(previous, target.seenAt) ?? target.seenAt,
    );
  }
  return [...byConversation.entries()].map(([conversationId, seenAt]) => ({
    conversationId,
    seenAt,
  }));
}

export function lastDisplayedMessageAt(
  messages: TeamChatMessage[],
): string | null {
  let latest: string | null = null;
  let latestMs = Number.NEGATIVE_INFINITY;
  for (const row of messages) {
    if (!row.id || row.id.startsWith("local:")) continue;
    const at = Date.parse(row.createdAt);
    if (!Number.isFinite(at)) continue;
    if (at > latestMs) {
      latestMs = at;
      latest = row.createdAt;
    }
  }
  return latest;
}

export function mergeTeamChatMessages(
  existing: TeamChatMessage[],
  incoming: TeamChatMessage[],
): TeamChatMessage[] {
  const map = new Map<string, TeamChatMessage>();
  for (const row of [...existing, ...incoming]) {
    const key = row.clientIdempotencyKey
      ? `${row.senderId}:${row.clientIdempotencyKey}`
      : row.id;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, row);
    } else if (!row.id.startsWith("local:")) {
      map.set(key, {
        ...row,
        replyToMessageId: row.replyToMessageId || prev.replyToMessageId,
        replyPreview: row.replyPreview || prev.replyPreview,
        replySenderId: row.replySenderId || prev.replySenderId,
      });
    } else if (prev.id.startsWith("local:")) {
      map.set(key, row);
    }
  }
  return [...map.values()].sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
  );
}

export function teamChatHref(conversationId: string): string {
  return `/team-chat/${conversationId}`;
}

export function mapTeamChatRpcError(raw: string | null | undefined): {
  title: string;
  body: string;
} {
  const text = String(raw ?? "");
  if (/NOT_AUTHENTICATED/i.test(text)) {
    return { title: "Sign in required", body: "Sign in again to send a message." };
  }
  if (/NOT_TEAMMATES|MEMBERSHIP_ENDED|NOT_PARTICIPANT/i.test(text)) {
    return {
      title: "Chat unavailable",
      body: "You can only message your current team.",
    };
  }
  if (/EMPTY_MESSAGE/i.test(text)) {
    return { title: "Add a message", body: "Type a message before sending." };
  }
  if (/MESSAGE_TOO_LONG/i.test(text)) {
    return { title: "Message too long", body: "Keep the message under 1000 characters." };
  }
  if (/could not find the function|PGRST202/i.test(text)) {
    return {
      title: "Not available yet",
      body: "Team Chat is not available on the server yet.",
    };
  }
  return { title: "Could not send", body: "Your message was kept. Try again." };
}

export function formatTeamChatNotificationInApp(input: {
  senderName: string | null;
  preview: string | null;
  fallbackTitle: string;
  fallbackMessage: string;
}): { title: string; message: string } {
  const name = input.senderName?.trim() || null;
  const preview = previewTeamChatNotificationBody(input.preview);
  const storedTitle = String(input.fallbackTitle ?? "").trim();
  const storedMessage = String(input.fallbackMessage ?? "").trim();
  const titleFromStored =
    storedTitle && !isGenericTeamChatTitle(storedTitle) ? storedTitle : null;
  const messageFromStored =
    storedMessage && !isGenericTeamChatMessage(storedMessage)
      ? previewTeamChatNotificationBody(storedMessage)
      : null;
  return {
    title: name || titleFromStored || "Team Chat",
    message: preview || messageFromStored || "New message",
  };
}

export function teamChatPushCopy(input?: {
  senderName?: string | null;
  body?: string | null;
  fallbackTitle?: string;
  fallbackMessage?: string;
}): { title: string; message: string } {
  return formatTeamChatNotificationInApp({
    senderName: input?.senderName ?? null,
    preview: input?.body ?? null,
    fallbackTitle: input?.fallbackTitle ?? "",
    fallbackMessage: input?.fallbackMessage ?? "",
  });
}

export function teamChatCopyFromStoredNotification(input: {
  title?: string | null;
  message?: string | null;
  metadata?: Record<string, unknown> | null;
}): { title: string; message: string } {
  const metadata = input.metadata ?? {};
  return formatTeamChatNotificationInApp({
    senderName: str(metadata.senderName) || str(metadata.sender_name),
    preview: str(metadata.preview),
    fallbackTitle: input.title ?? "",
    fallbackMessage: input.message ?? "",
  });
}

function str(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

export function inboxItemForAssignedInstaller(input: {
  installerId: string;
  name: string | null;
}): TeamChatInboxItem {
  return {
    peerId: input.installerId,
    peerName: input.name,
    peerRole: "installer",
    conversationId: null,
    lastMessagePreview: null,
    lastMessageAt: null,
    lastSenderId: null,
    unreadCount: 0,
  };
}

export function isTeamChatNotification(type: string | null | undefined): boolean {
  return String(type ?? "") === "TEAM_CHAT_MESSAGE";
}

export function teamChatConversationIdFromNotification(input: {
  relatedId?: string | null;
  metadata?: Record<string, unknown> | null;
}): string | null {
  const metadata = input.metadata ?? {};
  return (
    str(metadata.conversationId) ||
    str(metadata.conversation_id) ||
    str(input.relatedId)
  );
}

export function teamChatMessageIdentity(input: {
  id: string;
  metadata?: Record<string, unknown> | null;
}): string {
  const messageId =
    str(input.metadata?.messageId) || str(input.metadata?.message_id);
  return messageId ? `TEAM_CHAT_MESSAGE:${messageId}` : `TEAM_CHAT_MESSAGE:${input.id}`;
}

export function dedupeTeamChatNotifications<T extends { id: string; type: string; metadata?: Record<string, unknown> | null }>(
  items: T[],
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (!isTeamChatNotification(item.type)) {
      out.push(item);
      continue;
    }
    const key = teamChatMessageIdentity(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export function teamChatInAppContextFromInbox(
  notification: {
    relatedId?: string | null;
    metadata?: Record<string, unknown> | null;
  },
  inbox: TeamChatInboxItem[],
): { teamChatSenderName: string | null; teamChatPreview: string | null } | null {
  const conversationId = teamChatConversationIdFromNotification(notification);
  const senderId = str(notification.metadata?.senderId) || str(notification.metadata?.sender_id);
  const match = inbox.find((row) => {
    if (conversationId && row.conversationId === conversationId) return true;
    if (senderId && row.peerId === senderId) return true;
    return false;
  });
  if (!match) return null;
  return {
    teamChatSenderName: match.peerName,
    teamChatPreview: match.lastMessagePreview,
  };
}

export function mapInboxRow(row: Record<string, unknown>): TeamChatInboxItem {
  const role = String(row.peer_role ?? row.peerRole ?? "");
  return {
    peerId: String(row.peer_id ?? row.peerId ?? ""),
    peerName: str(row.peer_name) || str(row.peerName),
    peerRole: role === "installer" ? "installer" : "agent",
    conversationId: str(row.conversation_id) || str(row.conversationId),
    lastMessagePreview: str(row.last_message_preview) || str(row.lastMessagePreview),
    lastMessageAt: str(row.last_message_at) || str(row.lastMessageAt),
    lastSenderId: str(row.last_sender_id) || str(row.lastSenderId),
    lastMessageId: str(row.last_message_id) || str(row.lastMessageId),
    peerDeliveredAt: str(row.peer_delivered_at) || str(row.peerDeliveredAt),
    peerReadAt: str(row.peer_read_at) || str(row.peerReadAt),
    ownDeliveredAt: str(row.own_delivered_at) || str(row.ownDeliveredAt),
    unreadCount: Number(row.unread_count ?? row.unreadCount ?? 0) || 0,
  };
}

export function mapMessageRow(row: Record<string, unknown>): TeamChatMessage {
  return {
    id: String(row.id ?? ""),
    conversationId: String(row.conversation_id ?? row.conversationId ?? ""),
    senderId: String(row.sender_id ?? row.senderId ?? ""),
    body: String(row.body ?? ""),
    createdAt: String(row.created_at ?? row.createdAt ?? ""),
    clientIdempotencyKey: String(
      row.client_idempotency_key ?? row.clientIdempotencyKey ?? "",
    ),
    replyToMessageId:
      str(row.reply_to_message_id) || str(row.replyToMessageId),
    replyPreview: str(row.reply_preview) || str(row.replyPreview),
    replySenderId: str(row.reply_sender_id) || str(row.replySenderId),
    localStatus: "sent",
  };
}

export function mapRealtimeMessageInsert(
  row: Record<string, unknown>,
  conversationId: string,
): TeamChatMessage {
  const mapped = mapMessageRow(row);
  return {
    ...mapped,
    conversationId: mapped.conversationId || conversationId,
  };
}

export function teamChatShouldDeferReadReveal(input: {
  previousDeliveredAt: string | null;
  previousReadAt: string | null;
  nextDeliveredAt: string | null;
  nextReadAt: string | null;
}): boolean {
  const nextDelivered = laterWatermark(
    input.previousDeliveredAt,
    input.nextDeliveredAt,
  );
  const nextRead = laterWatermark(input.previousReadAt, input.nextReadAt);
  const deliveredAdvanced =
    nextDelivered != null && nextDelivered !== input.previousDeliveredAt;
  const readAdvanced = nextRead != null && nextRead !== input.previousReadAt;
  return deliveredAdvanced && readAdvanced;
}

export function applyInboxIncomingMessage(
  items: TeamChatInboxItem[],
  message: TeamChatMessage,
  viewerId: string | null,
): TeamChatInboxItem[] {
  return items.map((item) => {
    if (!item.conversationId || item.conversationId !== message.conversationId) {
      return item;
    }
    const incoming = isIncomingTeamChatMessage(message, viewerId);
    return {
      ...item,
      lastMessagePreview: previewTeamChatBody(message.body) || message.body,
      lastMessageAt: laterWatermark(item.lastMessageAt, message.createdAt),
      lastSenderId: message.senderId,
      lastMessageId: message.id,
      unreadCount: incoming ? item.unreadCount + 1 : item.unreadCount,
    };
  });
}

export function laterWatermark(
  current: string | null | undefined,
  incoming: string | null | undefined,
): string | null {
  const a = current ? Date.parse(current) : Number.NaN;
  const b = incoming ? Date.parse(incoming) : Number.NaN;
  if (!Number.isFinite(a) && !Number.isFinite(b)) return null;
  if (!Number.isFinite(a)) return incoming ?? null;
  if (!Number.isFinite(b)) return current ?? null;
  return b > a ? (incoming ?? null) : (current ?? null);
}

export function enrichTeamChatReply(
  message: TeamChatMessage,
  catalog: TeamChatMessage[],
): TeamChatMessage {
  if (!message.replyToMessageId || message.replyPreview) return message;
  const original = catalog.find((row) => row.id === message.replyToMessageId);
  if (!original) return message;
  return {
    ...message,
    replyPreview: previewTeamChatBody(original.body) || original.body,
    replySenderId: original.senderId,
  };
}

export function inboxLastOutgoingStatus(input: {
  item: TeamChatInboxItem;
  viewerId: string | null;
}): TeamChatDeliveryStatus | null {
  const { item, viewerId } = input;
  if (!viewerId || !item.lastSenderId || item.lastSenderId !== viewerId) {
    return null;
  }
  if (!item.lastMessageAt) return null;
  return teamChatDeliveryStatus({
    message: {
      id: item.lastMessageId || "latest",
      conversationId: item.conversationId || "",
      senderId: viewerId,
      body: item.lastMessagePreview || "",
      createdAt: item.lastMessageAt,
      clientIdempotencyKey: item.lastMessageId || "latest",
      localStatus: "sent",
    },
    viewerId,
    peerDeliveredAt: item.peerDeliveredAt ?? null,
    peerReadAt: item.peerReadAt ?? null,
  });
}

export function applyAuthoritativeWatermarks(
  current: { peerDeliveredAt: string | null; peerReadAt: string | null },
  incoming: {
    ok: boolean;
    peerDeliveredAt: string | null;
    peerReadAt: string | null;
  },
): { peerDeliveredAt: string | null; peerReadAt: string | null } {
  if (!incoming.ok) return current;
  return {
    peerDeliveredAt: laterWatermark(
      current.peerDeliveredAt,
      incoming.peerDeliveredAt,
    ),
    peerReadAt: laterWatermark(current.peerReadAt, incoming.peerReadAt),
  };
}

export function teamChatQuoteSenderLabel(input: {
  replySenderId?: string | null;
  viewerId: string | null;
  peerName: string | null;
}): string {
  if (!input.replySenderId) return "Message";
  if (input.viewerId && input.replySenderId === input.viewerId) return "You";
  return input.peerName?.trim() || "Chat";
}

export function canSubscribeTeamChatTopic(input: {
  topic: string;
  conversationId: string;
}): boolean {
  return input.topic === `team-chat:${input.conversationId}`;
}

export function applyInboxWatermark(
  items: TeamChatInboxItem[],
  conversationId: string,
  patch: { peerDeliveredAt?: string | null; peerReadAt?: string | null },
): TeamChatInboxItem[] {
  return items.map((item) => {
    if (item.conversationId !== conversationId) return item;
    return {
      ...item,
      peerDeliveredAt: laterWatermark(item.peerDeliveredAt, patch.peerDeliveredAt),
      peerReadAt: laterWatermark(item.peerReadAt, patch.peerReadAt),
    };
  });
}

export function teamChatDeliveryStatus(input: {
  message: TeamChatMessage;
  viewerId: string | null;
  peerDeliveredAt: string | null;
  peerReadAt: string | null;
}): TeamChatDeliveryStatus | null {
  const { message, viewerId } = input;
  if (!viewerId || message.senderId !== viewerId) return null;
  if (message.localStatus === "failed") return "failed";
  if (message.localStatus === "sending" || message.id.startsWith("local:")) {
    return "sending";
  }
  const created = Date.parse(message.createdAt);
  const delivered = input.peerDeliveredAt ? Date.parse(input.peerDeliveredAt) : 0;
  const read = input.peerReadAt ? Date.parse(input.peerReadAt) : 0;
  if (Number.isFinite(created) && read >= created) return "read";
  if (Number.isFinite(created) && delivered >= created) return "delivered";
  return "sent";
}

export function shouldAutoRetryOutbox(input: {
  attempts: number;
  lastAttemptAt: string | null;
  nowMs?: number;
}): boolean {
  if (input.attempts >= 3) return false;
  if (!input.lastAttemptAt) return true;
  const last = Date.parse(input.lastAttemptAt);
  if (!Number.isFinite(last)) return true;
  const delay = [2000, 8000, 20000][Math.min(input.attempts, 2)];
  return (input.nowMs ?? Date.now()) - last >= delay;
}

export function teamChatDateLabel(
  iso: string,
  now = new Date(),
): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const start = (d: Date) =>
    Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round((start(now) - start(at)) / 86400000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return at.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: at.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

export type TeamChatThreadRow =
  | { kind: "sep"; key: string; label: string }
  | {
      kind: "msg";
      key: string;
      message: TeamChatMessage;
      grouped: boolean;
      showTime: boolean;
    };

export function invertedThreadIndex(
  rows: TeamChatThreadRow[],
  messageId: string,
): number {
  return rows.findIndex(
    (row) => row.kind === "msg" && row.message.id === messageId,
  );
}

export function buildTeamChatThreadRows(
  chronological: TeamChatMessage[],
  now = new Date(),
): TeamChatThreadRow[] {
  const rows: TeamChatThreadRow[] = [];
  let prev: TeamChatMessage | null = null;
  for (const message of chronological) {
    const day = teamChatDateLabel(message.createdAt, now);
    const prevDay = prev ? teamChatDateLabel(prev.createdAt, now) : null;
    if (day && day !== prevDay) {
      rows.push({ kind: "sep", key: `sep:${day}:${message.createdAt}`, label: day });
    }
    const grouped =
      Boolean(prev) &&
      prev!.senderId === message.senderId &&
      prevDay === day &&
      Math.abs(Date.parse(message.createdAt) - Date.parse(prev!.createdAt)) <
        5 * 60 * 1000;
    rows.push({
      kind: "msg",
      key: message.id,
      message,
      grouped,
      showTime: true,
    });
    prev = message;
  }
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (row.kind !== "msg") continue;
    const next = rows.slice(i + 1).find((item) => item.kind === "msg");
    if (
      next &&
      next.kind === "msg" &&
      next.grouped &&
      next.message.senderId === row.message.senderId
    ) {
      row.showTime = false;
    }
  }
  return rows;
}
