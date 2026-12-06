/**
 * App-wide Team Chat delivery receipts.
 * One postgres_changes channel (RLS-limited), never a private channel per chat.
 * Does not mark messages read.
 */
import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { supabase } from "../lib/supabase";
import {
  isCompleteIncomingTeamChatPayload,
  mapRealtimeMessageInsert,
} from "../lib/team-chat/teamChat";
import { clearTeamChatDeliveryAckQueue } from "../lib/team-chat/teamChatDeliveryAck";
import { emitTeamChatIncoming } from "../lib/team-chat/teamChatEvents";
import {
  syncTeamChatConversationDelivery,
  syncTeamChatDeliveryBacklog,
} from "../lib/team-chat/teamChatDeliverySync";

export function TeamChatDeliveryManager() {
  const viewerIdRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let starting = false;

    const syncBacklog = () => {
      const viewerId = viewerIdRef.current;
      if (!viewerId || cancelled) return;
      void syncTeamChatDeliveryBacklog(viewerId);
    };

    const stop = () => {
      viewerIdRef.current = null;
      starting = false;
      clearTeamChatDeliveryAckQueue();
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (channel) {
        void supabase.removeChannel(channel);
        channel = null;
      }
    };

    const start = (userId: string) => {
      if (!userId || cancelled || starting) return;
      if (viewerIdRef.current === userId && channel) {
        syncBacklog();
        return;
      }
      starting = true;
      if (channel) {
        void supabase.removeChannel(channel);
        channel = null;
      }
      viewerIdRef.current = userId;
      const next = supabase
        .channel(`team-chat-delivery-${userId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "team_chat_messages",
          },
          (payload) => {
            const viewerId = viewerIdRef.current;
            if (!viewerId) return;
            const incoming = mapRealtimeMessageInsert(
              (payload.new ?? {}) as Record<string, unknown>,
              String(
                (payload.new as { conversation_id?: string } | null)
                  ?.conversation_id ?? "",
              ),
            );
            emitTeamChatIncoming(incoming);
            if (!isCompleteIncomingTeamChatPayload(incoming, viewerId)) return;
            void syncTeamChatConversationDelivery({
              viewerId,
              conversationId: incoming.conversationId,
            });
          },
        )
        .subscribe((status) => {
          if (cancelled) return;
          if (status === "SUBSCRIBED") {
            starting = false;
            syncBacklog();
            return;
          }
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            starting = false;
            if (reconnectTimer) clearTimeout(reconnectTimer);
            reconnectTimer = setTimeout(() => {
              const current = viewerIdRef.current;
              if (!current || cancelled) return;
              if (channel) {
                void supabase.removeChannel(channel);
                channel = null;
              }
              start(current);
            }, 1500);
          }
        });
      channel = next;
    };

    void supabase.auth.getSession().then(({ data }) => {
      const userId = data.session?.user.id;
      if (userId) start(userId);
    });

    const appSub = AppState.addEventListener("change", (state) => {
      if (state === "active") syncBacklog();
    });

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (event === "SIGNED_OUT" || !session?.user.id) {
          stop();
          return;
        }
        if (event === "SIGNED_IN" || event === "INITIAL_SESSION") {
          start(session.user.id);
        }
      },
    );

    return () => {
      cancelled = true;
      appSub.remove();
      authListener.subscription.unsubscribe();
      stop();
    };
  }, []);

  return null;
}
