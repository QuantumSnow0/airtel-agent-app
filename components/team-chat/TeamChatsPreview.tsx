import { MaterialIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { formatTimeAgo } from "../../lib/notifications/presentation";
import { type TeamChatInboxItem } from "../../lib/team-chat/teamChat";
import { TeamChatLastMessagePreview } from "./TeamChatStatusIcon";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";

type Props = {
  items: TeamChatInboxItem[];
  viewerId?: string | null;
  unavailable?: boolean;
  onViewAll: () => void;
  onItemPress: (item: TeamChatInboxItem) => void;
};

export function TeamChatsPreview({
  items,
  viewerId,
  unavailable,
  onViewAll,
  onItemPress,
}: Props) {
  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text style={styles.title}>Team Chats</Text>
        <Pressable
          onPress={onViewAll}
          style={styles.viewAll}
          accessibilityRole="button"
          accessibilityLabel="View all team chats"
        >
          <Text style={styles.viewAllText}>View All</Text>
          <MaterialIcons
            name="arrow-forward"
            size={scaleWidth(14)}
            color="#E11900"
          />
        </Pressable>
      </View>

      {unavailable ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Team Chat coming soon</Text>
          <Text style={styles.emptySub}>
            Messaging is not available on the server yet.
          </Text>
        </View>
      ) : items.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No conversations yet</Text>
          <Text style={styles.emptySub}>
            Message your agents from View All. New chats appear here.
          </Text>
        </View>
      ) : (
        items.map((item) => (
          <Pressable
            key={item.conversationId ?? item.peerId}
            style={styles.row}
            onPress={() => onItemPress(item)}
            accessibilityRole="button"
          >
            <View style={styles.iconWrap}>
              <MaterialIcons name="chat" size={scaleWidth(18)} color="#E11900" />
            </View>
            <View style={styles.copy}>
              <Text style={styles.itemTitle} numberOfLines={1}>
                {item.peerName || "Agent"}
              </Text>
              <TeamChatLastMessagePreview
                item={item}
                viewerId={viewerId ?? null}
                placeholder="No messages yet"
                textStyle={styles.itemSub}
              />
            </View>
            <View style={styles.meta}>
              {item.lastMessageAt ? (
                <Text style={styles.time}>{formatTimeAgo(item.lastMessageAt)}</Text>
              ) : null}
              {item.unreadCount > 0 ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>
                    {item.unreadCount > 99 ? "99+" : item.unreadCount}
                  </Text>
                </View>
              ) : null}
            </View>
          </Pressable>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: scaleHeight(4) },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: scaleHeight(8),
  },
  title: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(15),
    color: "#0F172A",
  },
  viewAll: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(2),
  },
  viewAllText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(12),
    color: "#E11900",
  },
  empty: {
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(12),
    paddingVertical: scaleHeight(12),
    paddingHorizontal: scaleWidth(14),
    borderWidth: 1,
    borderColor: "#EEF2F7",
  },
  emptyTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(12),
    color: "#475569",
  },
  emptySub: {
    marginTop: scaleHeight(3),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(11),
    color: "#94A3B8",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(12),
    paddingVertical: scaleHeight(10),
    paddingHorizontal: scaleWidth(10),
    marginBottom: scaleHeight(6),
    borderWidth: 1,
    borderColor: "#EEF2F7",
  },
  iconWrap: {
    width: scaleWidth(32),
    height: scaleWidth(32),
    borderRadius: scaleWidth(16),
    alignItems: "center",
    justifyContent: "center",
    marginRight: scaleWidth(9),
    backgroundColor: "#FEE2E2",
  },
  copy: { flex: 1, minWidth: 0 },
  itemTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(13),
    color: "#0F172A",
  },
  itemSub: {
    marginTop: scaleHeight(1),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(11),
    color: "#64748B",
  },
  meta: { alignItems: "flex-end", gap: scaleHeight(4), marginLeft: scaleWidth(8) },
  time: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(11),
    color: "#94A3B8",
  },
  badge: {
    minWidth: scaleWidth(18),
    height: scaleWidth(18),
    borderRadius: scaleWidth(9),
    backgroundColor: "#E11900",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: scaleWidth(4),
  },
  badgeText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(10),
    color: "#FFFFFF",
  },
});
