import { MaterialIcons } from "@expo/vector-icons";
import { useIsFocused } from "@react-navigation/native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { supabase } from "../../lib/supabase";
import {
  fetchTeamChatInbox,
  fetchTeamChatMessages,
  fetchTeamChatMessagesAround,
  fetchTeamChatThreadState,
  markTeamChatRead,
  newTeamChatIdempotencyKey,
  searchTeamChatMessages,
  sendTeamChatMessage,
  setTeamChatMuted,
} from "../../lib/team-chat/teamChatService";
import { subscribeTeamChatPrivateChannel } from "../../lib/team-chat/teamChatRealtime";
import { subscribeTeamChatIncoming } from "../../lib/team-chat/teamChatEvents";
import { queueTeamChatDeliveryAck } from "../../lib/team-chat/teamChatDeliveryAck";
import { TeamChatStatusIcon } from "../../components/team-chat/TeamChatStatusIcon";
import {
  buildTeamChatThreadRows,
  enrichTeamChatReply,
  invertedThreadIndex,
  laterWatermark,
  TEAM_CHAT_READ_VIEWABILITY,
  teamChatReadAckFromViewableRows,
  mapTeamChatRpcError,
  teamChatShouldDeferReadReveal,
  mergeTeamChatMessages,
  previewTeamChatBody,
  shouldAutoRetryOutbox,
  teamChatComposerSafePad,
  teamChatDeliveryStatus,
  teamChatKeyboardLift,
  teamChatQuoteSenderLabel,
  validateTeamChatBody,
  type TeamChatInboxItem,
  type TeamChatMessage,
  type TeamChatThreadRow,
} from "../../lib/team-chat/teamChat";
import { syncTeamChatConversationDelivery } from "../../lib/team-chat/teamChatDeliverySync";
import {
  loadTeamChatDraft,
  loadTeamChatOutbox,
  outboxItemToMessage,
  removeTeamChatOutboxItem,
  saveTeamChatDraft,
  upsertTeamChatOutboxItem,
  type TeamChatOutboxItem,
} from "../../lib/team-chat/teamChatOutbox";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";

function formatStamp(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  return at.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function TeamChatThreadScreen() {
  const router = useRouter();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const conversationId = Array.isArray(id) ? id[0] : id;
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [peer, setPeer] = useState<TeamChatInboxItem | null>(null);
  const [messages, setMessages] = useState<TeamChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<TeamChatMessage | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchHits, setSearchHits] = useState<TeamChatMessage[]>([]);
  const [muted, setMuted] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [peerReadAt, setPeerReadAt] = useState<string | null>(null);
  const [peerDeliveredAt, setPeerDeliveredAt] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const sendLock = useRef(false);
  const listRef = useRef<FlatList<TeamChatThreadRow>>(null);
  const messagesRef = useRef<TeamChatMessage[]>([]);
  const windowHeightRef = useRef(windowHeight);
  windowHeightRef.current = windowHeight;
  const [keyboardLift, setKeyboardLift] = useState(0);
  const safeBottomRef = useRef(insets.bottom);
  safeBottomRef.current = insets.bottom;
  const typingHandleRef = useRef<{
    sendTyping: (typing: boolean) => void;
    unsubscribe: () => void;
  } | null>(null);
  const lastTypingSentRef = useRef(0);
  const typingExpireRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusedRef = useRef(focused);
  focusedRef.current = focused;
  const viewerIdRef = useRef(viewerId);
  viewerIdRef.current = viewerId;
  const conversationIdRef = useRef(conversationId);
  conversationIdRef.current = conversationId;
  const lastReadAckRef = useRef<string | null>(null);
  messagesRef.current = messages;

  const loadPeer = useCallback(async () => {
    const inbox = await fetchTeamChatInbox();
    const match = inbox.items.find((row) => row.conversationId === conversationId);
    setPeer(match ?? null);
  }, [conversationId]);

  const refreshThreadState = useCallback(async () => {
    if (!conversationId) return;
    const state = await fetchTeamChatThreadState(conversationId);
    if (!state.ok) return;
    setMuted(state.muted);
    setPeerDeliveredAt((prevDelivered) => {
      const nextDelivered = laterWatermark(prevDelivered, state.peerDeliveredAt);
      setPeerReadAt((prevRead) => {
        const nextRead = laterWatermark(prevRead, state.peerReadAt);
        if (
          teamChatShouldDeferReadReveal({
            previousDeliveredAt: prevDelivered,
            previousReadAt: prevRead,
            nextDeliveredAt: nextDelivered,
            nextReadAt: nextRead,
          })
        ) {
          setTimeout(() => {
            setPeerReadAt((current) => laterWatermark(current, nextRead));
          }, 450);
          return prevRead;
        }
        return nextRead;
      });
      return nextDelivered;
    });
  }, [conversationId]);

  const syncDelivered = useCallback(() => {
    if (!conversationId || !viewerId) return;
    void syncTeamChatConversationDelivery({
      viewerId,
      conversationId,
    });
  }, [conversationId, viewerId]);

  const loadLatest = useCallback(async () => {
    if (!conversationId) return;
    const result = await fetchTeamChatMessages({ conversationId, limit: 30 });
    if (result.error) {
      setError(mapTeamChatRpcError(result.error).body);
      return;
    }
    setError(null);
    let next = result.messages;
    if (viewerId) {
      const outbox = await loadTeamChatOutbox(viewerId);
      const pending = outbox
        .filter((item) => item.conversationId === conversationId)
        .map((item) => outboxItemToMessage(item, viewerId));
      next = mergeTeamChatMessages(next, pending);
    }
    next = next.map((row) => enrichTeamChatReply(row, next));
    setMessages(next);
    setHasMore(result.messages.length >= 30);
    syncDelivered();
    void refreshThreadState();
  }, [conversationId, refreshThreadState, syncDelivered, viewerId]);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      setViewerId(data.session?.user.id ?? null);
    });
  }, []);

  useEffect(() => {
    if (!viewerId || !conversationId) return;
    void loadTeamChatDraft(viewerId, conversationId).then(setDraft);
  }, [viewerId, conversationId]);

  useEffect(() => {
    void Promise.all([loadPeer(), loadLatest()]).finally(() => setLoading(false));
  }, [loadPeer, loadLatest]);

  const acceptIncoming = useCallback(
    (incoming: TeamChatMessage) => {
      if (!conversationId || incoming.conversationId !== conversationId) return;
      setMessages((prev) =>
        mergeTeamChatMessages(prev, [enrichTeamChatReply(incoming, prev)]),
      );
      syncDelivered();
      void refreshThreadState();
    },
    [conversationId, refreshThreadState, syncDelivered],
  );

  useEffect(() => {
    if (!conversationId) return;
    return subscribeTeamChatIncoming(acceptIncoming);
  }, [acceptIncoming, conversationId]);

  useEffect(() => {
    if (!conversationId || !viewerId) return;
    const handle = subscribeTeamChatPrivateChannel({
      conversationId,
      viewerId,
      onWatermark: () => {
        void refreshThreadState();
      },
      onMessage: acceptIncoming,
      onTyping: (typing) => {
        setPeerTyping(typing);
        if (typingExpireRef.current) clearTimeout(typingExpireRef.current);
        if (typing) {
          typingExpireRef.current = setTimeout(() => setPeerTyping(false), 3000);
        }
      },
    });
    typingHandleRef.current = handle;
    return () => {
      handle.unsubscribe();
      typingHandleRef.current = null;
      setPeerTyping(false);
      if (typingExpireRef.current) clearTimeout(typingExpireRef.current);
    };
  }, [conversationId, refreshThreadState, viewerId]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void loadLatest();
        if (viewerId) void flushOutbox(viewerId);
        return;
      }
      typingHandleRef.current?.sendTyping(false);
      setPeerTyping(false);
    });
    return () => sub.remove();
  }, [loadLatest, viewerId]);

  useEffect(() => {
    const showEvent =
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent =
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const showSub = Keyboard.addListener(showEvent, (event) => {
      setKeyboardLift(
        teamChatKeyboardLift({
          windowHeight: windowHeightRef.current,
          keyboardHeight: event.endCoordinates?.height,
          extra:
            Platform.OS === "android"
              ? Math.max(safeBottomRef.current, 32)
              : 0,
        }),
      );
    });
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardLift(0));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const persistDraft = (value: string) => {
    setDraft(value);
    if (!viewerId || !conversationId) return;
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = setTimeout(() => {
      void saveTeamChatDraft(viewerId, conversationId, value);
    }, 400);
    const now = Date.now();
    if (value.trim() && now - lastTypingSentRef.current > 2000) {
      lastTypingSentRef.current = now;
      typingHandleRef.current?.sendTyping(true);
    }
  };

  const submitMessage = async (item: TeamChatOutboxItem) => {
    if (!viewerId || !conversationId) return;
    await upsertTeamChatOutboxItem(viewerId, {
      ...item,
      status: "sending",
      lastAttemptAt: new Date().toISOString(),
      attempts: item.attempts + 1,
    });
    setMessages((prev) =>
      mergeTeamChatMessages(prev, [
        outboxItemToMessage({ ...item, status: "sending" }, viewerId),
      ]),
    );
    const result = await sendTeamChatMessage({
      conversationId,
      body: item.body,
      idempotencyKey: item.clientIdempotencyKey,
      replyToMessageId: item.replyToMessageId,
    });
    if (result.error || !result.message) {
      await upsertTeamChatOutboxItem(viewerId, {
        ...item,
        status: "failed",
        lastAttemptAt: new Date().toISOString(),
        attempts: item.attempts + 1,
      });
      setMessages((prev) =>
        mergeTeamChatMessages(prev, [
          outboxItemToMessage({ ...item, status: "failed" }, viewerId),
        ]),
      );
      setError(mapTeamChatRpcError(result.error).body);
      return;
    }
    await removeTeamChatOutboxItem(
      viewerId,
      conversationId,
      item.clientIdempotencyKey,
    );
    setMessages((prev) =>
      mergeTeamChatMessages(prev, [
        enrichTeamChatReply(result.message!, prev),
      ]),
    );
    setError(null);
    void refreshThreadState();
  };

  const flushOutbox = async (userId: string) => {
    const items = await loadTeamChatOutbox(userId);
    for (const item of items) {
      if (item.conversationId !== conversationId) continue;
      if (item.status === "failed" && !shouldAutoRetryOutbox(item)) continue;
      if (!shouldAutoRetryOutbox(item) && item.status !== "sending") continue;
      await submitMessage(item);
    }
  };

  const loadOlder = async () => {
    if (!conversationId || loadingMore || !hasMore || !messages.length) return;
    setLoadingMore(true);
    const oldest = messages[0]?.createdAt;
    const result = await fetchTeamChatMessages({
      conversationId,
      before: oldest,
      limit: 30,
    });
    if (!result.error && result.messages.length) {
      setMessages((prev) => {
        const merged = mergeTeamChatMessages(result.messages, prev);
        return merged.map((row) => enrichTeamChatReply(row, merged));
      });
      setHasMore(result.messages.length >= 30);
      syncDelivered();
    } else {
      setHasMore(false);
    }
    setLoadingMore(false);
  };

  const onSend = async () => {
    if (!conversationId || !viewerId || sendLock.current) return;
    const validated = validateTeamChatBody(draft);
    if (!validated.ok) return;
    sendLock.current = true;
    const key = newTeamChatIdempotencyKey();
    const item: TeamChatOutboxItem = {
      conversationId,
      body: validated.body,
      clientIdempotencyKey: key,
      createdAt: new Date().toISOString(),
      replyToMessageId: replyTo?.id.startsWith("local:")
        ? null
        : replyTo?.id ?? null,
      replyPreview: replyTo
        ? previewTeamChatBody(replyTo.body) || replyTo.body
        : null,
      replySenderId: replyTo?.senderId ?? null,
      attempts: 0,
      lastAttemptAt: null,
      status: "sending",
    };
    setDraft("");
    setReplyTo(null);
    void saveTeamChatDraft(viewerId, conversationId, "");
    typingHandleRef.current?.sendTyping(false);
    setPeerTyping(false);
    await upsertTeamChatOutboxItem(viewerId, item);
    await submitMessage(item);
    sendLock.current = false;
  };

  const onSearch = async (value: string) => {
    setSearchQuery(value);
    if (!conversationId || value.trim().length < 2) {
      setSearchHits([]);
      return;
    }
    const result = await searchTeamChatMessages({
      conversationId,
      query: value.trim(),
    });
    setSearchHits(result.messages);
  };

  const peerLabel =
    peer?.peerName || (peer?.peerRole === "installer" ? "Installer" : "Agent");
  const roleLabel = peerTyping
    ? `${peerLabel.split(" ")[0]} is typing...`
    : peer?.peerRole === "installer"
      ? "Installer"
      : "Agent";
  const canSend = validateTeamChatBody(draft).ok;
  const composerPad = teamChatComposerSafePad({
    keyboardLift,
    safeBottom: insets.bottom,
  });
  const threadRows = useMemo(
    () => [...buildTeamChatThreadRows(messages)].reverse(),
    [messages],
  );

  useEffect(() => {
    lastReadAckRef.current = null;
  }, [conversationId]);

  const onViewableItemsChanged = useRef(
    ({
      viewableItems,
    }: {
      viewableItems: Array<{ item: TeamChatThreadRow }>;
    }) => {
      const currentConversationId = conversationIdRef.current;
      const currentViewerId = viewerIdRef.current;
      if (!currentConversationId || !currentViewerId) return;
      const ack = teamChatReadAckFromViewableRows({
        viewerId: currentViewerId,
        conversationId: currentConversationId,
        appState: AppState.currentState,
        focused: focusedRef.current,
        rows: viewableItems.map((row) => row.item),
      });
      if (!ack) return;
      const next = laterWatermark(lastReadAckRef.current, ack.seenAt);
      if (!next || next === lastReadAckRef.current) return;
      lastReadAckRef.current = next;
      queueTeamChatDeliveryAck(currentConversationId, next);
      void markTeamChatRead(currentConversationId, next);
    },
  ).current;
  const viewabilityConfig = useRef(TEAM_CHAT_READ_VIEWABILITY).current;

  const pulseHighlight = (messageId: string) => {
    setHighlightId(messageId);
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => setHighlightId(null), 2500);
  };

  const jumpToMessage = async (messageId: string | null | undefined) => {
    if (!conversationId || !messageId || messageId.startsWith("local:")) return;
    let catalog = messagesRef.current;
    if (!catalog.some((row) => row.id === messageId)) {
      const around = await fetchTeamChatMessagesAround({
        conversationId,
        messageId,
      });
      if (around.messages.length) {
        catalog = mergeTeamChatMessages(catalog, around.messages).map((row) =>
          enrichTeamChatReply(row, around.messages.concat(catalog)),
        );
        setMessages(catalog);
      }
    }
    if (!catalog.some((row) => row.id === messageId)) return;
    pulseHighlight(messageId);
  };

  useEffect(() => {
    if (!highlightId) return;
    const index = invertedThreadIndex(threadRows, highlightId);
    if (index < 0) return;
    const timer = setTimeout(() => {
      listRef.current?.scrollToIndex({
        index,
        animated: true,
        viewPosition: 0.35,
      });
    }, 80);
    return () => clearTimeout(timer);
  }, [highlightId, threadRows]);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} accessibilityRole="button">
          <MaterialIcons name="arrow-back" size={22} color="#0F172A" />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.title} numberOfLines={1}>
            {peerLabel}
          </Text>
          <Text style={styles.role} numberOfLines={1}>
            {roleLabel}
          </Text>
        </View>
        <Pressable
          onPress={() => setSearchOpen((open) => !open)}
          accessibilityRole="button"
          accessibilityLabel="Search conversation"
          style={styles.headerBtn}
        >
          <MaterialIcons name="search" size={20} color="#0F172A" />
        </Pressable>
        <Pressable
          onPress={() => {
            if (!conversationId) return;
            const next = !muted;
            setMuted(next);
            void setTeamChatMuted(conversationId, next).then((result) => {
              if (!result.ok) setMuted(!next);
            });
          }}
          accessibilityRole="button"
          accessibilityLabel={muted ? "Unmute conversation" : "Mute conversation"}
          style={styles.headerBtn}
        >
          <MaterialIcons
            name={muted ? "notifications-off" : "notifications-none"}
            size={20}
            color={muted ? "#E11900" : "#0F172A"}
          />
        </Pressable>
      </View>

      {searchOpen ? (
        <View style={styles.searchBar}>
          <TextInput
            value={searchQuery}
            onChangeText={(value) => void onSearch(value)}
            placeholder="Search this chat"
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
            autoFocus
          />
          {searchHits.map((hit) => (
            <Pressable
              key={hit.id}
              style={styles.searchHit}
              onPress={() => {
                setSearchOpen(false);
                setSearchHits([]);
                setSearchQuery("");
                void jumpToMessage(hit.id);
              }}
            >
              <Text style={styles.searchHitBody} numberOfLines={1}>
                {previewTeamChatBody(hit.body) || hit.body}
              </Text>
              <Text style={styles.searchHitTime}>{formatStamp(hit.createdAt)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View
        collapsable={false}
        style={[styles.thread, { paddingBottom: keyboardLift }]}
      >
        {loading ? (
          <ActivityIndicator color="#E11900" style={{ marginTop: 40 }} />
        ) : (
          <FlatList
            ref={listRef}
            style={styles.listFlex}
            data={threadRows}
            inverted
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
            keyExtractor={(item) => item.key}
            onEndReached={() => void loadOlder()}
            onEndReachedThreshold={0.2}
            onViewableItemsChanged={onViewableItemsChanged}
            viewabilityConfig={viewabilityConfig}
            onScrollToIndexFailed={({ index }) => {
              setTimeout(() => {
                listRef.current?.scrollToIndex({
                  index,
                  animated: true,
                  viewPosition: 0.35,
                });
              }, 250);
            }}
            contentContainerStyle={styles.list}
            ListFooterComponent={
              loadingMore ? <ActivityIndicator color="#E11900" /> : null
            }
            renderItem={({ item }) => {
              if (item.kind === "sep") {
                return (
                  <View style={styles.sepWrap}>
                    <Text style={styles.sep}>{item.label}</Text>
                  </View>
                );
              }
              const mine = item.message.senderId === viewerId;
              const status = teamChatDeliveryStatus({
                message: item.message,
                viewerId,
                peerDeliveredAt,
                peerReadAt,
              });
              return (
                <Pressable
                  onLongPress={() => {
                    if (!item.message.id.startsWith("local:")) {
                      setReplyTo(item.message);
                    }
                  }}
                  style={[
                    styles.bubbleWrap,
                    mine ? styles.mineWrap : styles.theirsWrap,
                    item.grouped && styles.grouped,
                    item.message.id === highlightId && styles.highlighted,
                  ]}
                >
                  <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
                    {item.message.replyToMessageId ? (
                      <Pressable
                        style={[
                          styles.quote,
                          mine ? styles.quoteMine : styles.quoteTheirs,
                        ]}
                        onPress={() =>
                          void jumpToMessage(item.message.replyToMessageId)
                        }
                      >
                        <Text
                          style={[styles.quoteName, mine && styles.mineText]}
                          numberOfLines={1}
                        >
                          {teamChatQuoteSenderLabel({
                            replySenderId: item.message.replySenderId,
                            viewerId,
                            peerName: peer?.peerName ?? null,
                          })}
                        </Text>
                        <Text
                          style={[styles.quoteText, mine && styles.mineText]}
                          numberOfLines={2}
                        >
                          {item.message.replyPreview ||
                            "Original message unavailable"}
                        </Text>
                      </Pressable>
                    ) : null}
                    <Text
                      style={[styles.body, mine ? styles.mineText : styles.theirsText]}
                    >
                      {item.message.body}
                    </Text>
                    {item.showTime ? (
                      <View style={styles.stampRow}>
                        <Text
                          style={[
                            styles.stamp,
                            mine ? styles.mineStamp : styles.theirsStamp,
                          ]}
                        >
                          {formatStamp(item.message.createdAt)}
                        </Text>
                        {mine && status ? (
                          <TeamChatStatusIcon status={status} onDark size={14} />
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                  {mine && status === "failed" ? (
                    <Pressable
                      onPress={() => {
                        if (!viewerId) return;
                        void loadTeamChatOutbox(viewerId).then((items) => {
                          const match = items.find(
                            (row) =>
                              row.clientIdempotencyKey ===
                              item.message.clientIdempotencyKey,
                          );
                          if (match) void submitMessage(match);
                        });
                      }}
                    >
                      <Text style={styles.retry}>Retry</Text>
                    </Pressable>
                  ) : null}
                </Pressable>
              );
            }}
          />
        )}

        {error ? <Text style={styles.error}>{error.replace(/_/g, " ")}</Text> : null}

        {replyTo ? (
          <View style={styles.replyBar}>
            <View style={{ flex: 1 }}>
              <Text style={styles.replyLabel}>Replying</Text>
              <Text style={styles.replyPreview} numberOfLines={1}>
                {previewTeamChatBody(replyTo.body) || replyTo.body}
              </Text>
            </View>
            <Pressable onPress={() => setReplyTo(null)}>
              <MaterialIcons name="close" size={18} color="#64748B" />
            </Pressable>
          </View>
        ) : null}

        <View style={[styles.composer, { paddingBottom: composerPad }]}>
          <TextInput
            style={styles.input}
            value={draft}
            onChangeText={persistDraft}
            placeholder="Message"
            placeholderTextColor="#94A3B8"
            multiline
            maxLength={1000}
          />
          <Pressable
            style={[styles.send, !canSend && styles.sendOff]}
            onPress={() => void onSend()}
            disabled={!canSend}
            accessibilityRole="button"
            accessibilityLabel="Send"
          >
            <MaterialIcons name="send" size={18} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  thread: { flex: 1, minHeight: 0, justifyContent: "flex-end" },
  listFlex: { flex: 1, minHeight: 0 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: scaleWidth(16),
    paddingVertical: scaleHeight(10),
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#EEF2F7",
  },
  headerCopy: { flex: 1, marginHorizontal: 12 },
  headerBtn: { paddingHorizontal: 6, paddingVertical: 4 },
  title: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(16),
    color: "#0F172A",
  },
  role: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(12),
    color: "#64748B",
    minHeight: scaleFont(16),
  },
  searchBar: {
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF2F7",
  },
  searchInput: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: "#0F172A",
  },
  searchHit: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 8,
  },
  searchHitBody: {
    flex: 1,
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: "#0F172A",
    marginRight: 8,
  },
  searchHitTime: { fontFamily: "Inter_500Medium", fontSize: 11, color: "#94A3B8" },
  list: { padding: 12, paddingBottom: 20 },
  sepWrap: { alignItems: "center", marginVertical: 8 },
  sep: {
    fontFamily: "Inter_500Medium",
    fontSize: 11,
    color: "#64748B",
    backgroundColor: "#EEF2F7",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    overflow: "hidden",
  },
  bubbleWrap: { marginBottom: 8, maxWidth: "82%" },
  grouped: { marginBottom: 3 },
  mineWrap: { alignSelf: "flex-end" },
  theirsWrap: { alignSelf: "flex-start" },
  bubble: {
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  mine: { backgroundColor: "#E11900" },
  theirs: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#EEF2F7" },
  highlighted: {
    backgroundColor: "rgba(225, 25, 0, 0.12)",
    borderRadius: 16,
    padding: 4,
    marginHorizontal: -4,
  },
  quote: {
    borderLeftWidth: 3,
    paddingLeft: 8,
    paddingVertical: 4,
    paddingRight: 6,
    marginBottom: 6,
    borderRadius: 6,
  },
  quoteMine: {
    borderLeftColor: "rgba(255,255,255,0.85)",
    backgroundColor: "rgba(0,0,0,0.12)",
  },
  quoteTheirs: {
    borderLeftColor: "#E11900",
    backgroundColor: "#F8FAFC",
  },
  quoteName: {
    fontFamily: "Inter_700Bold",
    fontSize: 11,
    color: "#E11900",
    marginBottom: 2,
  },
  quoteText: { fontFamily: "Inter_400Regular", fontSize: 12, color: "#334155" },
  body: { fontFamily: "Inter_400Regular", fontSize: 14, lineHeight: 20 },
  mineText: { color: "#FFFFFF" },
  theirsText: { color: "#0F172A" },
  stampRow: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
  },
  stamp: { fontFamily: "Inter_400Regular", fontSize: 10 },
  mineStamp: { color: "rgba(255,255,255,0.8)", textAlign: "right" },
  theirsStamp: { color: "#94A3B8" },
  retry: {
    marginTop: 4,
    fontFamily: "Inter_700Bold",
    fontSize: 11,
    color: "#B91C1C",
    textAlign: "right",
  },
  error: {
    color: "#B91C1C",
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  replyBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#EEF2F7",
    gap: 8,
  },
  replyLabel: {
    fontFamily: "Inter_700Bold",
    fontSize: 11,
    color: "#E11900",
  },
  replyPreview: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    color: "#64748B",
  },
  composer: {
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 12,
    paddingTop: 8,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#EEF2F7",
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 120,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: "#0F172A",
  },
  send: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#E11900",
    alignItems: "center",
    justifyContent: "center",
  },
  sendOff: { opacity: 0.4 },
});
