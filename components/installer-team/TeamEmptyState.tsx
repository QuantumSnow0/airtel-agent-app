import { MaterialIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { TeamDirectoryFilter } from "../../lib/installer/teamTypes";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";

const RED = "#E11900";

type Props = {
  filter: TeamDirectoryFilter;
  hasAnyMembers: boolean;
  search: string;
  onInvite: () => void;
};

export function TeamEmptyState({
  filter,
  hasAnyMembers,
  search,
  onInvite,
}: Props) {
  if (search.trim()) {
    return (
      <View style={styles.card}>
        <MaterialIcons name="search-off" size={scaleWidth(32)} color="#94A3B8" />
        <Text style={styles.title}>No matches</Text>
        <Text style={styles.sub}>
          No agents match “{search.trim()}”. Try another name or phone.
        </Text>
      </View>
    );
  }

  if (filter === "pending") {
    return (
      <View style={styles.card}>
        <MaterialIcons name="mail-outline" size={scaleWidth(32)} color="#F59E0B" />
        <Text style={styles.title}>No pending invites</Text>
        <Text style={styles.sub}>
          Create an invite to share with an eligible agent. They’ll appear here
          until they accept.
        </Text>
        <Pressable style={styles.cta} onPress={onInvite} accessibilityRole="button">
          <MaterialIcons name="person-add" size={scaleWidth(16)} color="#FFFFFF" />
          <Text style={styles.ctaText}>Invite Agent</Text>
        </Pressable>
      </View>
    );
  }

  if (filter === "inactive") {
    return (
      <View style={styles.card}>
        <MaterialIcons name="person-off" size={scaleWidth(32)} color="#94A3B8" />
        <Text style={styles.title}>No inactive agents</Text>
        <Text style={styles.sub}>
          Ended memberships show here. Active agents stay under Active.
        </Text>
      </View>
    );
  }

  if (filter === "active" && hasAnyMembers) {
    return (
      <View style={styles.card}>
        <MaterialIcons name="groups" size={scaleWidth(32)} color="#94A3B8" />
        <Text style={styles.title}>No active agents</Text>
        <Text style={styles.sub}>
          Your roster has ended memberships only. Invite a new agent to rebuild
          the team.
        </Text>
        <Pressable style={styles.cta} onPress={onInvite} accessibilityRole="button">
          <Text style={styles.ctaText}>Invite Agent</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <MaterialIcons name="groups" size={scaleWidth(36)} color={RED} />
      <Text style={styles.title}>Build your team</Text>
      <Text style={styles.sub}>
        You don’t have any agents yet. Invite an eligible agent with a secure
        link — leads they generate will be attributed to your team.
      </Text>
      <Pressable style={styles.cta} onPress={onInvite} accessibilityRole="button">
        <MaterialIcons name="person-add" size={scaleWidth(16)} color="#FFFFFF" />
        <Text style={styles.ctaText}>Invite Agent</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: scaleHeight(8),
    backgroundColor: "#FFF5F5",
    borderRadius: scaleWidth(16),
    borderWidth: 1,
    borderColor: "#FECACA",
    padding: scaleWidth(20),
    alignItems: "flex-start",
  },
  title: {
    marginTop: scaleHeight(10),
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(17),
    color: "#0F172A",
  },
  sub: {
    marginTop: scaleHeight(6),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#64748B",
    lineHeight: scaleFont(19),
  },
  cta: {
    marginTop: scaleHeight(14),
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(6),
    backgroundColor: RED,
    borderRadius: scaleWidth(12),
    paddingHorizontal: scaleWidth(14),
    paddingVertical: scaleHeight(10),
  },
  ctaText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(13),
    color: "#FFFFFF",
  },
});
