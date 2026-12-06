import { MaterialIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  agentDisplayName,
  conversionPercent,
  formatJoinedDate,
} from "../../lib/installer/teamHelpers";
import type { TeamDirectoryItem } from "../../lib/installer/teamTypes";
import {
  getAgentAvatarSeed,
  getDiceBearStyleForName,
} from "../../lib/utils/dicebear";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";
import { AgentAvatar } from "../AgentAvatar";

type Props = {
  item: TeamDirectoryItem;
  onPress: () => void;
};

function StatusBadge({
  label,
  tone,
}: {
  label: string;
  tone: "active" | "inactive" | "pending";
}) {
  return (
    <View style={[styles.badge, styles[`badge_${tone}`]]}>
      <Text style={[styles.badgeText, styles[`badgeText_${tone}`]]}>{label}</Text>
    </View>
  );
}

export function TeamAgentRow({ item, onPress }: Props) {
  if (item.kind === "invite") {
    const openLink = !item.inviteeAgentId;
    const name = item.profile?.name?.trim() || (openLink ? "Share link" : "Pending invitation");
    const seed = item.inviteeAgentId || item.invitationId;
    return (
      <Pressable
        style={styles.row}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={
          openLink ? `Open share link invitation` : `Pending invite ${name}`
        }
      >
        <View style={styles.avatarWrap}>
          <AgentAvatar
            seed={getAgentAvatarSeed(name, null, seed)}
            size={scaleWidth(44)}
            style={getDiceBearStyleForName(name)}
            fallbackInitial={name.charAt(0).toUpperCase()}
          />
          <View style={[styles.dot, styles.dotPending]} />
        </View>
        <View style={styles.main}>
          <View style={styles.titleRow}>
            <Text style={styles.name} numberOfLines={1}>
              {name}
            </Text>
            <StatusBadge
              label={openLink ? "Share link" : "Pending"}
              tone="pending"
            />
          </View>
          <Text style={styles.meta} numberOfLines={1}>
            Expires {new Date(item.expiresAt).toLocaleDateString()}
          </Text>
          <Text style={styles.inviteHint} numberOfLines={1}>
            {openLink
              ? "Reusable link — not a waiting agent"
              : "Waiting for agent to accept"}
          </Text>
        </View>
        <MaterialIcons name="chevron-right" size={scaleWidth(22)} color="#94A3B8" />
      </Pressable>
    );
  }

  const name = agentDisplayName(item.profile, item.agentId);
  const leads = item.metrics?.inboundLeadsTotal ?? null;
  const installs = item.metrics?.inboundLeadsInstalled ?? null;
  const conversion = conversionPercent(item.metrics);
  const active = item.directoryStatus === "active";

  return (
    <Pressable
      style={styles.row}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${active ? "Active" : "Inactive"}`}
    >
      <View style={styles.avatarWrap}>
        <AgentAvatar
          seed={getAgentAvatarSeed(name, null, item.agentId)}
          size={scaleWidth(44)}
          style={getDiceBearStyleForName(name)}
          fallbackInitial={name.charAt(0).toUpperCase()}
        />
        <View style={[styles.dot, active ? styles.dotActive : styles.dotInactive]} />
      </View>

      <View style={styles.main}>
        <View style={styles.titleRow}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          <StatusBadge
            label={active ? "Active" : "Inactive"}
            tone={active ? "active" : "inactive"}
          />
        </View>
        <Text style={styles.meta} numberOfLines={1}>
          {formatJoinedDate(item.startedAt)}
        </Text>
        <View style={styles.stats}>
          <View style={styles.stat}>
            <MaterialIcons name="campaign" size={scaleWidth(13)} color="#7C3AED" />
            <Text style={styles.statText}>
              {leads == null ? "—" : `${leads}`} Leads
            </Text>
          </View>
          <View style={styles.stat}>
            <MaterialIcons name="check-circle" size={scaleWidth(13)} color="#16A34A" />
            <Text style={styles.statText}>
              {installs == null ? "—" : `${installs}`} Installs
            </Text>
          </View>
          <View style={styles.stat}>
            <MaterialIcons name="signal-cellular-alt" size={scaleWidth(13)} color="#16A34A" />
            <Text style={styles.statText}>
              {conversion == null ? "—" : `${conversion}%`} Conversion
            </Text>
          </View>
        </View>
      </View>
      <MaterialIcons name="chevron-right" size={scaleWidth(22)} color="#94A3B8" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: scaleHeight(12),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
    gap: scaleWidth(10),
  },
  avatarWrap: {
    position: "relative",
  },
  dot: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: scaleWidth(11),
    height: scaleWidth(11),
    borderRadius: scaleWidth(6),
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  dotActive: { backgroundColor: "#22C55E" },
  dotInactive: { backgroundColor: "#94A3B8" },
  dotPending: { backgroundColor: "#F59E0B" },
  main: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(8),
  },
  name: {
    flexShrink: 1,
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(15),
    color: "#0F172A",
  },
  meta: {
    marginTop: scaleHeight(2),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#64748B",
  },
  inviteHint: {
    marginTop: scaleHeight(6),
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(12),
    color: "#94A3B8",
  },
  stats: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: scaleWidth(10),
    marginTop: scaleHeight(6),
  },
  stat: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(3),
  },
  statText: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(11),
    color: "#475569",
  },
  badge: {
    borderRadius: scaleWidth(10),
    paddingHorizontal: scaleWidth(8),
    paddingVertical: scaleHeight(2),
  },
  badge_active: { backgroundColor: "#DCFCE7" },
  badge_inactive: { backgroundColor: "#F1F5F9" },
  badge_pending: { backgroundColor: "#FEF3C7" },
  badgeText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(10),
  },
  badgeText_active: { color: "#15803D" },
  badgeText_inactive: { color: "#64748B" },
  badgeText_pending: { color: "#B45309" },
});
