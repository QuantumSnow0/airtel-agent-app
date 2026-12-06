import { useEffect } from "react";
import { AppState } from "react-native";
import { supabase } from "../supabase";
import {
  TEAM_CHAT_INBOX_LIST_PRIVATE_CHANNELS,
  applyInboxIncomingMessage,
  mapRealtimeMessageInsert,
  type TeamChatInboxItem,
  type TeamChatMessage,
} from "./teamChat";
import { subscribeTeamChatIncoming } from "./teamChatEvents";

export { TEAM_CHAT_INBOX_LIST_PRIVATE_CHANNELS };

export function teamChatPrivateTopic(conversationId: string): string {
  return `team-chat:${conversationId}`;
}

type StatusPayload = {
  kind?: string;
  conversationId?: string;
};

export type TeamChatPrivateHandle = {
  sendTyping: (typing: boolean) => void;
  unsubscribe: () => void;
};

function unwrapBroadcastPayload(
  payload: unknown,
): Record<string, unknown> {
  const raw =
    typeof payload === "string"
      ? (() => {
          try {
            return JSON.parse(payload) as unknown;
          } catch {
            return {};
          }
        })()
      : payload;
  if (!raw || typeof raw !== "object") return {};
  const body = raw as Record<string, unknown>;
  if (body.payload && typeof body.payload === "object") {
    return body.payload as Record<string, unknown>;
  }
  return body;
}

export function subscribeTeamChatPrivateChannel(input: {
  conversationId: string;
  viewerId: string;
  onWatermark: () => void;
  onMessage?: (message: TeamChatMessage) => void;
  onTyping?: (typing: boolean, senderId: string) => void;
}): TeamChatPrivateHandle {
  const topic = teamChatPrivateTopic(input.conversationId);
  let ready = false;
  let cancelled = false;
  let channel: ReturnType<typeof supabase.channel> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  const attach = (next: ReturnType<typeof supabase.channel>) => {
    next.on("broadcast", { event: "status" }, ({ payload }) => {
      const body = unwrapBroadcastPayload(payload) as StatusPayload;
      if (body?.kind && body.kind !== "watermark") return;
      if (
        body?.conversationId &&
        body.conversationId !== input.conversationId
      ) {
        return;
      }
      input.onWatermark();
    });

    next.on("broadcast", { event: "message" }, ({ payload }) => {
      const body = unwrapBroadcastPayload(payload);
      const incoming = mapRealtimeMessageInsert(body, input.conversationId);
      if (!incoming.id || incoming.conversationId !== input.conversationId) {
        return;
      }
      input.onMessage?.(incoming);
    });

    next.on("broadcast", { event: "typing" }, ({ payload }) => {
      const body = unwrapBroadcastPayload(payload);
      const senderId = String(body.senderId ?? "");
      if (!senderId || senderId === input.viewerId) return;
      input.onTyping?.(body.typing === true, senderId);
    });
  };

  const start = () => {
    if (cancelled) return;
    if (channel) {
      void supabase.removeChannel(channel);
      channel = null;
    }
    ready = false;
    const next = supabase.channel(topic, {
      config: {
        private: true,
        broadcast: { self: false },
      },
    });
    attach(next);
    try {
      void next.subscribe((status) => {
        if (cancelled) return;
        ready = status === "SUBSCRIBED";
        if (status === "SUBSCRIBED") {
          input.onWatermark();
          return;
        }
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          ready = false;
          if (reconnectTimer) clearTimeout(reconnectTimer);
          reconnectTimer = setTimeout(() => start(), 1500);
        }
      });
    } catch (error) {
      console.warn("team chat private channel subscribe failed", error);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => start(), 1500);
    }
    channel = next;
  };

  start();

  const sendTyping = (typing: boolean) => {
    if (!ready || !channel) return;
    void channel.send({
      type: "broadcast",
      event: "typing",
      payload: { senderId: input.viewerId, typing },
    });
  };

  return {
    sendTyping,
    unsubscribe: () => {
      cancelled = true;
      if (input.onTyping) sendTyping(false);
      ready = false;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (channel) {
        try {
          void supabase.removeChannel(channel);
        } catch (error) {
          console.warn("team chat private channel remove failed", error);
        }
        channel = null;
      }
    },
  };
}

/**
 * List screens must not open a private Realtime channel per conversation.
 * Live ticks stay on the open conversation channel; lists refresh from the
 * app-wide incoming-message bus and on resume.
 */
export function useTeamChatInboxWatermarks(input: {
  items: TeamChatInboxItem[];
  setItems: (
    updater: (prev: TeamChatInboxItem[]) => TeamChatInboxItem[],
  ) => void;
  viewerId?: string | null;
  onReconnect?: () => void;
}) {
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") input.onReconnect?.();
    });
    return () => sub.remove();
  }, [input.onReconnect]);

  useEffect(() => {
    return subscribeTeamChatIncoming((message) => {
      input.setItems((prev) =>
        applyInboxIncomingMessage(prev, message, input.viewerId ?? null),
      );
    });
  }, [input.setItems, input.viewerId]);
}
