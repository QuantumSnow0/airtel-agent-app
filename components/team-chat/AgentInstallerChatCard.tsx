import { MaterialIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { formatTimeAgo } from "../../lib/notifications/presentation";
import { type TeamChatInboxItem } from "../../lib/team-chat/teamChat";
import { TeamChatLastMessagePreview } from "./TeamChatStatusIcon";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";

type Props = {
  item: TeamChatInboxItem | null;
  viewerId?: string | null;
  unavailable?: boolean;
  loading?: boolean;
  noMembership?: boolean;
  onPress: () => void;
};

export function AgentInstallerChatCard({
  item,
  viewerId,
  unavailable,
  loading,
  noMembership,
  onPress,
}: Props) {
  if (unavailable) {
    return (
      <View style={styles.card}>
        <Text style={styles.eyebrow}>INSTALLER CHAT</Text>
        <Text style={styles.title}>Chat is not available yet</Text>
        <Text style={styles.sub}>Team Chat will appear here once enabled.</Text>
      </View>
    );
  }
  if (loading && !item) {
    return (
      <View style={styles.card}>
        <Text style={styles.eyebrow}>INSTALLER CHAT</Text>
        <Text style={styles.title}>Loading chat</Text>
        <Text style={styles.sub}>Checking your installer assignment.</Text>
      </View>
    );
  }
  if (noMembership || !item) {
    return (
      <View style={styles.card}>
        <Text style={styles.eyebrow}>INSTALLER CHAT</Text>
        <Text style={styles.title}>No installer assigned</Text>
        <Text style={styles.sub}>
          Chat is available after you join an installer team.
        </Text>
      </View>
    );
  }

  return (
    <Pressable
      style={styles.card}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Open installer chat"
    >
      <View style={styles.row}>
        <View style={styles.iconWrap}>
          <MaterialIcons name="chat" size={scaleWidth(18)} color="#E11900" />
        </View>
        <View style={styles.copy}>
          <Text style={styles.eyebrow}>INSTALLER CHAT</Text>
          <Text style={styles.title} numberOfLines={1}>
            {item.peerName || "Your installer"}
          </Text>
          <TeamChatLastMessagePreview
            item={item}
            viewerId={viewerId ?? null}
            placeholder="Start a conversation"
            textStyle={styles.sub}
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
          ) : (
            <MaterialIcons name="chevron-right" size={scaleWidth(20)} color="#94A3B8" />
          )}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(14),
    borderWidth: 1,
    borderColor: "#EEF2F7",
    padding: scaleWidth(14),
    marginBottom: scaleHeight(12),
  },
  row: { flexDirection: "row", alignItems: "center" },
  iconWrap: {
    width: scaleWidth(36),
    height: scaleWidth(36),
    borderRadius: scaleWidth(18),
    backgroundColor: "#FEE2E2",
    alignItems: "center",
    justifyContent: "center",
    marginRight: scaleWidth(10),
  },
  copy: { flex: 1, minWidth: 0 },
  eyebrow: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(10),
    color: "#E11900",
    letterSpacing: 0.6,
  },
  title: {
    marginTop: scaleHeight(2),
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(14),
    color: "#0F172A",
  },
  sub: {
    marginTop: scaleHeight(2),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#64748B",
  },
  meta: { alignItems: "flex-end", marginLeft: scaleWidth(8), gap: scaleHeight(4) },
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
