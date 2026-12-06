import { supabase } from "../supabase";
import {
  mapInboxRow,
  mapMessageRow,
  mergeInstallerTeamChatContacts,
  sortInboxByRecent,
  sortInstallerTeamChatContacts,
  validateTeamChatBody,
  type TeamChatInboxItem,
  type TeamChatMembershipPeer,
  type TeamChatMessage,
} from "./teamChat";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

function rpcUnavailable(message: string | undefined): boolean {
  return /could not find the function|PGRST202/i.test(String(message ?? ""));
}

export async function fetchTeamChatInbox(): Promise<{
  items: TeamChatInboxItem[];
  unavailable: boolean;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc("list_team_chat_inbox");
  if (error) {
    if (rpcUnavailable(error.message)) {
      return { items: [], unavailable: true, error: null };
    }
    return { items: [], unavailable: false, error: error.message };
  }
  const rows = Array.isArray(data) ? data : [];
  return {
    items: rows.map((row) => mapInboxRow(row as Record<string, unknown>)),
    unavailable: false,
    error: null,
  };
}

async function fetchActiveMembershipPeers(
  installerId: string,
  inbox: TeamChatInboxItem[],
): Promise<TeamChatMembershipPeer[]> {
  const { data, error } = await supabase
    .from("installer_team_memberships")
    .select("agent_id")
    .eq("installer_id", installerId)
    .eq("status", "active");
  if (error || !Array.isArray(data)) return [];

  const names = new Map(
    inbox.map((row) => [row.peerId, row.peerName] as const),
  );
  const missing: string[] = [];
  const peers: TeamChatMembershipPeer[] = [];
  for (const row of data as Array<{ agent_id?: string }>) {
    const agentId = String(row.agent_id ?? "").trim();
    if (!agentId) continue;
    const name = names.get(agentId) ?? null;
    peers.push({ agentId, name });
    if (!name) missing.push(agentId);
  }
  if (!missing.length) return peers;

  const { data: roster, error: rosterError } = await supabase.rpc(
    "list_installer_team_roster",
    { p_agent_ids: missing },
  );
  if (rosterError || !Array.isArray(roster)) return peers;
  const rosterNames = new Map<string, string | null>();
  for (const raw of roster as Array<{ id?: string; name?: string | null }>) {
    const id = String(raw?.id ?? "").trim();
    if (!id) continue;
    rosterNames.set(id, raw.name ?? null);
  }
  return peers.map((peer) =>
    peer.name
      ? peer
      : { ...peer, name: rosterNames.get(peer.agentId) ?? null },
  );
}

/** Installer contact list: every active teammate. Agents keep the inbox as-is. */
export async function fetchInstallerTeamChatContacts(): Promise<{
  items: TeamChatInboxItem[];
  unavailable: boolean;
  error: string | null;
}> {
  const inbox = await fetchTeamChatInbox();
  if (inbox.unavailable) return inbox;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ...inbox, items: sortInboxByRecent(inbox.items) };
  }

  const { data: agentRow } = await supabase
    .from("agents")
    .select("is_installer")
    .eq("id", user.id)
    .maybeSingle();
  if (!(agentRow as { is_installer?: boolean } | null)?.is_installer) {
    return { ...inbox, items: sortInboxByRecent(inbox.items) };
  }

  const memberships = await fetchActiveMembershipPeers(user.id, inbox.items);
  if (!memberships.length) {
    return {
      ...inbox,
      items: sortInstallerTeamChatContacts(inbox.items),
    };
  }

  return {
    ...inbox,
    items: sortInstallerTeamChatContacts(
      mergeInstallerTeamChatContacts(memberships, inbox.items),
    ),
  };
}

export async function openTeamChatConversation(
  peerId: string,
): Promise<{ conversationId: string | null; error: string | null }> {
  const { data, error } = await supabase.rpc("open_team_chat_conversation", {
    p_peer_id: peerId,
  });
  if (error) return { conversationId: null, error: error.message };
  const row = asRecord(data);
  if (row?.ok === false) {
    return { conversationId: null, error: String(row.error ?? "Could not open chat") };
  }
  const id = String(row?.conversationId ?? "");
  return { conversationId: id || null, error: id ? null : "Could not open chat" };
}

export async function fetchTeamChatMessages(input: {
  conversationId: string;
  before?: string | null;
  limit?: number;
}): Promise<{ messages: TeamChatMessage[]; error: string | null }> {
  const { data, error } = await supabase.rpc("list_team_chat_messages", {
    p_conversation_id: input.conversationId,
    p_before: input.before ?? null,
    p_limit: input.limit ?? 30,
  });
  if (error) {
    if (rpcUnavailable(error.message)) return { messages: [], error: null };
    return { messages: [], error: error.message };
  }
  const rows = Array.isArray(data) ? data : [];
  return {
    messages: rows
      .map((row) => mapMessageRow(row as Record<string, unknown>))
      .reverse(),
    error: null,
  };
}

export async function sendTeamChatMessage(input: {
  conversationId: string;
  body: string;
  idempotencyKey: string;
  replyToMessageId?: string | null;
}): Promise<{
  message: TeamChatMessage | null;
  idempotent: boolean;
  error: string | null;
}> {
  const validated = validateTeamChatBody(input.body);
  if (!validated.ok) {
    return { message: null, idempotent: false, error: validated.error };
  }
  const payload: Record<string, unknown> = {
    p_conversation_id: input.conversationId,
    p_body: validated.body,
    p_idempotency_key: input.idempotencyKey,
  };
  if (input.replyToMessageId) {
    payload.p_reply_to_message_id = input.replyToMessageId;
  }
  const { data, error } = await supabase.rpc("send_team_chat_message", payload);
  if (error) return { message: null, idempotent: false, error: error.message };
  const row = asRecord(data);
  if (row?.ok === false) {
    return {
      message: null,
      idempotent: false,
      error: String(row.error ?? "Could not send"),
    };
  }
  const message = asRecord(row?.message);
  return {
    message: message ? mapMessageRow(message) : null,
    idempotent: row?.idempotent === true,
    error: null,
  };
}

export async function markTeamChatRead(
  conversationId: string,
  lastSeenAt: string | null | undefined,
): Promise<{ ok: boolean; error: string | null }> {
  if (!conversationId || !lastSeenAt) return { ok: true, error: null };
  const { data, error } = await supabase.rpc("mark_team_chat_read", {
    p_conversation_id: conversationId,
    p_last_seen_at: lastSeenAt,
  });
  if (error) return { ok: false, error: error.message };
  const row = asRecord(data);
  if (row?.ok === false) {
    return { ok: false, error: String(row.error ?? "Could not update") };
  }
  return { ok: true, error: null };
}

export async function ackTeamChatDelivered(
  conversationId: string,
  lastSeenAt: string | null | undefined,
): Promise<{ ok: boolean; error: string | null }> {
  if (!conversationId || !lastSeenAt) {
    return { ok: false, error: "INVALID_WATERMARK" };
  }
  const { data, error } = await supabase.rpc("ack_team_chat_delivered", {
    p_conversation_id: conversationId,
    p_last_seen_at: lastSeenAt,
  });
  if (error) {
    return { ok: false, error: error.message };
  }
  const row = asRecord(data);
  if (row?.ok === false) {
    return { ok: false, error: String(row.error ?? "Could not update") };
  }
  return { ok: true, error: null };
}

export async function fetchTeamChatUndeliveredMessages(input: {
  conversationId: string;
  after?: string | null;
  limit?: number;
}): Promise<{
  messages: TeamChatMessage[];
  fallback: boolean;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc("list_team_chat_undelivered", {
    p_conversation_id: input.conversationId,
    p_after: input.after ?? null,
    p_limit: input.limit ?? 30,
  });
  if (error) {
    if (rpcUnavailable(error.message)) {
      return { messages: [], fallback: true, error: null };
    }
    return { messages: [], fallback: false, error: error.message };
  }
  const rows = Array.isArray(data) ? data : [];
  return {
    messages: rows.map((row) => mapMessageRow(row as Record<string, unknown>)),
    fallback: false,
    error: null,
  };
}

export async function fetchTeamChatThreadState(conversationId: string): Promise<{
  ok: boolean;
  peerReadAt: string | null;
  peerDeliveredAt: string | null;
  ownDeliveredAt: string | null;
  muted: boolean;
}> {
  const { data, error } = await supabase.rpc("get_team_chat_thread_state", {
    p_conversation_id: conversationId,
  });
  if (error || !data) {
    return {
      ok: false,
      peerReadAt: null,
      peerDeliveredAt: null,
      ownDeliveredAt: null,
      muted: false,
    };
  }
  const row = asRecord(data);
  if (!row || row.ok === false) {
    return {
      ok: false,
      peerReadAt: null,
      peerDeliveredAt: null,
      ownDeliveredAt: null,
      muted: false,
    };
  }
  return {
    ok: true,
    peerReadAt: String(row.peerReadAt ?? row.peer_read_at ?? "") || null,
    peerDeliveredAt:
      String(row.peerDeliveredAt ?? row.peer_delivered_at ?? "") || null,
    ownDeliveredAt:
      String(row.ownDeliveredAt ?? row.own_delivered_at ?? "") || null,
    muted: row.muted === true,
  };
}

export async function fetchTeamChatMessagesAround(input: {
  conversationId: string;
  messageId: string;
}): Promise<{ messages: TeamChatMessage[]; error: string | null }> {
  const { data, error } = await supabase.rpc("list_team_chat_messages_around", {
    p_conversation_id: input.conversationId,
    p_message_id: input.messageId,
  });
  if (error) {
    if (rpcUnavailable(error.message)) return { messages: [], error: null };
    return { messages: [], error: error.message };
  }
  const rows = Array.isArray(data) ? data : [];
  return {
    messages: rows
      .map((row) => mapMessageRow(row as Record<string, unknown>))
      .reverse(),
    error: null,
  };
}

export async function setTeamChatMuted(
  conversationId: string,
  muted: boolean,
): Promise<{ ok: boolean; error: string | null }> {
  const { data, error } = await supabase.rpc("set_team_chat_muted", {
    p_conversation_id: conversationId,
    p_muted: muted,
  });
  if (error) return { ok: false, error: error.message };
  const row = asRecord(data);
  if (row?.ok === false) {
    return { ok: false, error: String(row.error ?? "Could not update") };
  }
  return { ok: true, error: null };
}

export async function searchTeamChatMessages(input: {
  conversationId: string;
  query: string;
}): Promise<{ messages: TeamChatMessage[]; error: string | null }> {
  const { data, error } = await supabase.rpc("search_team_chat_messages", {
    p_conversation_id: input.conversationId,
    p_query: input.query,
    p_limit: 20,
  });
  if (error) {
    if (rpcUnavailable(error.message)) return { messages: [], error: null };
    return { messages: [], error: error.message };
  }
  const rows = Array.isArray(data) ? data : [];
  return {
    messages: rows.map((row) => mapMessageRow(row as Record<string, unknown>)),
    error: null,
  };
}

export function newTeamChatIdempotencyKey(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
