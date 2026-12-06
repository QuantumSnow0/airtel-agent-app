import { MaterialIcons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { formatTimeAgo } from "../lib/notifications/presentation";
import { type TeamChatInboxItem } from "../lib/team-chat/teamChat";
import { useTeamChatInboxWatermarks } from "../lib/team-chat/teamChatRealtime";
import {
  fetchInstallerTeamChatContacts,
  openTeamChatConversation,
} from "../lib/team-chat/teamChatService";
import { TeamChatLastMessagePreview } from "../components/team-chat/TeamChatStatusIcon";
import { scaleFont, scaleHeight, scaleWidth } from "../lib/utils/responsive";

export default function TeamChatsInboxScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<TeamChatInboxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  const [viewerId, setViewerId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await fetchInstallerTeamChatContacts();
    setUnavailable(result.unavailable);
    setItems(result.items);
  }, []);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      setViewerId(data.session?.user.id ?? null);
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  useTeamChatInboxWatermarks({
    items,
    setItems: setItems,
    viewerId,
    onReconnect: load,
  });

  const openItem = async (item: TeamChatInboxItem) => {
    if (opening) return;
    setOpening(item.peerId);
    try {
      let conversationId = item.conversationId;
      if (!conversationId) {
        const opened = await openTeamChatConversation(item.peerId);
        conversationId = opened.conversationId;
      }
      if (conversationId) {
        router.push(`/team-chat/${conversationId}` as any);
      }
    } finally {
      setOpening(null);
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} accessibilityRole="button">
          <MaterialIcons name="arrow-back" size={22} color="#0F172A" />
        </Pressable>
        <Text style={styles.title}>Team Chats</Text>
        <View style={{ width: 22 }} />
      </View>
      {loading ? (
        <ActivityIndicator color="#E11900" style={{ marginTop: 40 }} />
      ) : (
        <ScrollView
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load().finally(() => setRefreshing(false));
              }}
              tintColor="#E11900"
            />
          }
          contentContainerStyle={{ padding: scaleWidth(16), paddingBottom: 40 }}
        >
          {unavailable ? (
            <Text style={styles.empty}>Team Chat is not available on the server yet.</Text>
          ) : items.length === 0 ? (
            <Text style={styles.empty}>
              No teammates to message. Agents appear here after they join your team.
            </Text>
          ) : (
            items.map((item) => (
              <Pressable
                key={item.peerId}
                style={styles.row}
                onPress={() => void openItem(item)}
              >
                <View style={styles.icon}>
                  <MaterialIcons name="person" size={18} color="#E11900" />
                </View>
                <View style={styles.copy}>
                  <Text style={styles.name}>
                    {item.peerName || (item.peerRole === "installer" ? "Installer" : "Agent")}
                  </Text>
                  <TeamChatLastMessagePreview
                    item={item}
                    viewerId={viewerId}
                    placeholder="Start a conversation"
                    textStyle={styles.preview}
                  />
                </View>
                <View style={styles.meta}>
                  {item.lastMessageAt ? (
                    <Text style={styles.time}>{formatTimeAgo(item.lastMessageAt)}</Text>
                  ) : null}
                  {item.unreadCount > 0 ? (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{item.unreadCount}</Text>
                    </View>
                  ) : null}
                </View>
              </Pressable>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: scaleWidth(16),
    paddingVertical: scaleHeight(12),
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#EEF2F7",
  },
  title: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(17),
    color: "#0F172A",
  },
  empty: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#64748B",
    lineHeight: scaleFont(20),
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#EEF2F7",
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#FEE2E2",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  copy: { flex: 1, minWidth: 0 },
  name: { fontFamily: "Inter_700Bold", fontSize: 14, color: "#0F172A" },
  preview: { marginTop: 2, fontFamily: "Inter_400Regular", fontSize: 12, color: "#64748B" },
  meta: { alignItems: "flex-end", marginLeft: 8 },
  time: { fontFamily: "Inter_500Medium", fontSize: 11, color: "#94A3B8" },
  badge: {
    marginTop: 4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#E11900",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  badgeText: { fontFamily: "Inter_700Bold", fontSize: 10, color: "#FFFFFF" },
});
