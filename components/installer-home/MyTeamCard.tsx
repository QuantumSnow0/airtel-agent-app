import { MaterialIcons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  agentInitials,
  installerTeamCardTitle,
  teamHomeAvatarSlots,
} from "../../lib/installer/teamHelpers";
import type { TeamHomePreviewMember } from "../../lib/installer/teamTypes";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";

type Props = {
  locationLabel: string;
  onViewTeam: () => void;
  activeCount?: number;
  pendingCount?: number;
  previewMembers?: TeamHomePreviewMember[];
};

function TeamAvatarFace({
  member,
}: {
  member: { name: string | null; photoUrl: string | null };
}) {
  const initials = agentInitials(member.name);
  if (member.photoUrl) {
    return (
      <Image
        source={{ uri: member.photoUrl }}
        style={styles.avatarImage}
        contentFit="cover"
        cachePolicy="memory-disk"
        accessibilityLabel={member.name ? `${member.name} photo` : "Team agent photo"}
      />
    );
  }
  if (initials) {
    return (
      <Text style={styles.avatarInitials} numberOfLines={1}>
        {initials}
      </Text>
    );
  }
  return (
    <MaterialIcons
      name="person-outline"
      size={scaleWidth(14)}
      color="#FECACA"
    />
  );
}

export function MyTeamCard({
  locationLabel,
  onViewTeam,
  activeCount = 0,
  pendingCount = 0,
  previewMembers = [],
}: Props) {
  const slots = teamHomeAvatarSlots(previewMembers, activeCount);

  return (
    <View style={styles.wrap}>
      <View style={styles.gradBase} />
      <View style={styles.gradFade} />

      <View style={styles.content}>
        <View style={styles.avatars}>
          {slots.map((slot, i) => (
            <View
              key={
                slot.kind === "member"
                  ? slot.agentId
                  : slot.kind === "overflow"
                    ? "overflow"
                    : slot.key
              }
              style={[
                styles.avatar,
                slot.kind === "placeholder" && styles.avatarPlaceholder,
                slot.kind === "overflow" && styles.avatarOverflow,
                {
                  marginLeft: i === 0 ? 0 : -scaleWidth(8),
                  zIndex: slots.length - i,
                },
              ]}
            >
              {slot.kind === "member" ? (
                <TeamAvatarFace member={slot} />
              ) : slot.kind === "overflow" ? (
                <Text style={styles.overflowText} numberOfLines={1}>
                  +{slot.extra}
                </Text>
              ) : (
                <MaterialIcons
                  name="person-outline"
                  size={scaleWidth(13)}
                  color="rgba(254,202,202,0.55)"
                />
              )}
            </View>
          ))}
        </View>

        <View style={styles.copy}>
          <Text style={styles.eyebrow}>My Team</Text>
          <Text style={styles.title} numberOfLines={1}>
            {installerTeamCardTitle(activeCount)}
          </Text>
          <View style={styles.locRow}>
            <MaterialIcons
              name="location-on"
              size={scaleWidth(12)}
              color="#FECACA"
            />
            <Text style={styles.locText} numberOfLines={1}>
              {pendingCount > 0
                ? `${pendingCount} pending invite${pendingCount === 1 ? "" : "s"}`
                : locationLabel}
            </Text>
          </View>
        </View>

        <Pressable
          style={styles.cta}
          onPress={onViewTeam}
          accessibilityRole="button"
          accessibilityLabel="View Team"
        >
          <Text style={styles.ctaText}>View Team</Text>
          <MaterialIcons
            name="arrow-forward"
            size={scaleWidth(14)}
            color="#E11900"
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: scaleWidth(14),
    overflow: "hidden",
    marginBottom: scaleHeight(12),
    backgroundColor: "#9B1C1C",
  },
  gradBase: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#B91C1C",
  },
  gradFade: {
    ...StyleSheet.absoluteFillObject,
    left: "35%",
    backgroundColor: "rgba(69, 10, 10, 0.55)",
  },
  content: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: scaleWidth(12),
    paddingVertical: scaleHeight(12),
    gap: scaleWidth(8),
  },
  avatars: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
  },
  avatar: {
    width: scaleWidth(26),
    height: scaleWidth(26),
    borderRadius: scaleWidth(13),
    backgroundColor: "rgba(255,255,255,0.22)",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.65)",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarPlaceholder: {
    backgroundColor: "rgba(255,255,255,0.08)",
    borderColor: "rgba(255,255,255,0.28)",
  },
  avatarOverflow: {
    backgroundColor: "rgba(69, 10, 10, 0.85)",
    borderColor: "rgba(255,255,255,0.75)",
    minWidth: scaleWidth(26),
  },
  avatarImage: {
    width: "100%",
    height: "100%",
  },
  avatarInitials: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(9),
    color: "#FFFFFF",
    letterSpacing: 0.2,
  },
  overflowText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(9),
    color: "#FFFFFF",
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  eyebrow: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(10),
    color: "#FECACA",
    letterSpacing: 0.2,
  },
  title: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(15),
    color: "#FFFFFF",
    lineHeight: scaleFont(20),
    marginTop: scaleHeight(1),
  },
  locRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(2),
    marginTop: scaleHeight(2),
  },
  locText: {
    flex: 1,
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(11),
    color: "#FECACA",
  },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(3),
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(18),
    paddingHorizontal: scaleWidth(10),
    paddingVertical: scaleHeight(8),
    flexShrink: 0,
  },
  ctaText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(11),
    color: "#E11900",
  },
});
