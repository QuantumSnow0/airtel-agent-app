import { MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { resolveAgentInstallerChatTarget } from "../../lib/installer/agentHomeHelpers";
import type { AgentAssignedInstaller } from "../../lib/installer/agentHomeService";
import { telUrlForPhone } from "../../lib/installer/teamHelpers";
import { openTeamChatConversation } from "../../lib/team-chat/teamChatService";
import {
  getAgentAvatarSeed,
  getDiceBearStyleForName,
} from "../../lib/utils/dicebear";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";
import { AgentAvatar } from "../AgentAvatar";

type Props = {
  installer: AgentAssignedInstaller | null;
  pendingInviteCount: number;
  installerRpcMissing: boolean;
  loading?: boolean;
  error?: string | null;
  conversationId?: string | null;
};

export function MyInstallerCard({
  installer,
  pendingInviteCount,
  installerRpcMissing,
  loading = false,
  error = null,
  conversationId = null,
}: Props) {
  const router = useRouter();
  const [openingChat, setOpeningChat] = useState(false);

  if (loading && !installer) {
    return (
      <View style={[styles.wrap, styles.wrapEmpty]}>
        <View style={styles.gradBase} />
        <View style={styles.gradFade} />
        <View style={styles.pad}>
          <View style={styles.headerRow}>
            <Text style={styles.eyebrow}>MY INSTALLER</Text>
            <View style={[styles.badge, styles.badgeMuted]}>
              <Text style={styles.badgeMutedText}>Loading</Text>
            </View>
          </View>
          <View style={styles.identityRow}>
            <View style={styles.skeletonAvatar} />
            <View style={styles.copy}>
              <View style={[styles.skeletonLine, { width: "62%" }]} />
              <View
                style={[
                  styles.skeletonLine,
                  { width: "44%", marginTop: scaleHeight(8) },
                ]}
              />
            </View>
          </View>
        </View>
      </View>
    );
  }

  if (!installer) {
    return (
      <View style={[styles.wrap, styles.wrapEmpty]}>
        <View style={styles.gradBase} />
        <View style={styles.gradFade} />
        <View style={styles.pad}>
          <View style={styles.headerRow}>
            <Text style={styles.eyebrow}>MY INSTALLER</Text>
          </View>
          <View style={styles.identityRow}>
            <View style={styles.emptyIcon}>
              <MaterialIcons
                name="person-add-alt"
                size={scaleWidth(22)}
                color="#FECACA"
              />
            </View>
            <View style={styles.copy}>
              <Text style={styles.title}>No installer assigned</Text>
              <Text style={styles.emptySub}>
                {error
                  ? error
                  : pendingInviteCount > 0
                    ? `You have ${pendingInviteCount} pending team invitation${
                        pendingInviteCount === 1 ? "" : "s"
                      }.`
                    : "Accept a team invitation to get an assigned installer."}
              </Text>
            </View>
          </View>
          <Pressable
            style={styles.inviteCta}
            onPress={() => router.push("/team-invites" as any)}
            accessibilityRole="button"
            accessibilityLabel="Open team invitations"
          >
            <Text style={styles.inviteCtaText}>
              {pendingInviteCount > 0 ? "View invitations" : "Invitations"}
            </Text>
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

  const displayName = installer.name?.trim() || "Your installer";
  const location =
    installer.locationLabel?.trim() ||
    (installerRpcMissing ? "Contact details pending" : "Assigned");
  const seed = getAgentAvatarSeed(displayName, null, installer.installerId);
  const avatarStyle = getDiceBearStyleForName(displayName);
  const initial = displayName.charAt(0).toUpperCase();

  const openCall = () => {
    const url = telUrlForPhone(installer.phone);
    if (!url) {
      Alert.alert(
        "Contact unavailable",
        installerRpcMissing
          ? "Couldn’t load your installer’s phone number. Try again later."
          : "No phone number is available for your installer.",
      );
      return;
    }
    void Linking.openURL(url);
  };

  const openMessage = async () => {
    if (openingChat) return;
    const target = resolveAgentInstallerChatTarget({
      installerId: installer.installerId,
      conversationId,
    });
    if (!target) {
      Alert.alert(
        "Chat unavailable",
        "No installer is assigned to your account yet.",
      );
      return;
    }
    setOpeningChat(true);
    try {
      let chatId = target.conversationId;
      if (!chatId) {
        const opened = await openTeamChatConversation(target.peerId);
        chatId = opened.conversationId;
        if (!chatId) {
          Alert.alert(
            "Chat unavailable",
            opened.error || "Could not open Team Chat with your installer.",
          );
          return;
        }
      }
      router.push(`/team-chat/${chatId}` as any);
    } finally {
      setOpeningChat(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.gradBase} />
      <View style={styles.gradFade} />

      <View style={styles.pad}>
        <View style={styles.headerRow}>
          <Text style={styles.eyebrow}>MY INSTALLER</Text>
          <View style={styles.badge}>
            <MaterialIcons name="check" size={scaleWidth(11)} color="#166534" />
            <Text style={styles.badgeText}>Assigned</Text>
          </View>
        </View>

        <View style={styles.identityRow}>
          <View style={styles.avatarWrap}>
            <AgentAvatar
              seed={seed}
              style={avatarStyle}
              size={scaleWidth(52)}
              fallbackInitial={initial}
            />
            <View style={styles.onlineDot} />
          </View>
          <View style={styles.copy}>
            <Text style={styles.title} numberOfLines={2}>
              {displayName}
            </Text>
            <View style={styles.locRow}>
              <MaterialIcons
                name="location-on"
                size={scaleWidth(13)}
                color="#FECACA"
              />
              <Text style={styles.locText} numberOfLines={2}>
                {location}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.actionRow}>
          <Pressable
            style={styles.callBtn}
            onPress={openCall}
            accessibilityRole="button"
            accessibilityLabel="Call installer"
          >
            <MaterialIcons name="phone" size={scaleWidth(15)} color="#0F172A" />
            <Text style={styles.callText}>Call</Text>
          </Pressable>
          <Pressable
            style={styles.waBtn}
            onPress={() => void openMessage()}
            accessibilityRole="button"
            accessibilityLabel="Message installer"
            disabled={openingChat}
          >
            <MaterialIcons name="chat" size={scaleWidth(15)} color="#FFFFFF" />
            <Text style={styles.waText}>Message</Text>
          </Pressable>
        </View>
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
  wrapEmpty: {
    backgroundColor: "#7F1D1D",
  },
  gradBase: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#B91C1C",
  },
  gradFade: {
    ...StyleSheet.absoluteFillObject,
    left: "38%",
    backgroundColor: "rgba(69, 10, 10, 0.5)",
  },
  pad: {
    paddingHorizontal: scaleWidth(14),
    paddingTop: scaleHeight(12),
    paddingBottom: scaleHeight(14),
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: scaleHeight(12),
    gap: scaleWidth(8),
  },
  eyebrow: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(11),
    color: "#FECACA",
    letterSpacing: 0.6,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(3),
    backgroundColor: "#DCFCE7",
    borderRadius: scaleWidth(10),
    paddingHorizontal: scaleWidth(8),
    paddingVertical: scaleHeight(3),
    flexShrink: 0,
  },
  badgeText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(10),
    color: "#166534",
  },
  badgeMuted: {
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  badgeMutedText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(10),
    color: "#FECACA",
  },
  identityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(12),
  },
  avatarWrap: {
    position: "relative",
    flexShrink: 0,
  },
  onlineDot: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: scaleWidth(12),
    height: scaleWidth(12),
    borderRadius: scaleWidth(6),
    backgroundColor: "#22C55E",
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  emptyIcon: {
    width: scaleWidth(52),
    height: scaleWidth(52),
    borderRadius: scaleWidth(26),
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(17),
    color: "#FFFFFF",
    lineHeight: scaleFont(22),
  },
  emptySub: {
    marginTop: scaleHeight(4),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    lineHeight: scaleFont(17),
    color: "#FECACA",
  },
  locRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: scaleWidth(3),
    marginTop: scaleHeight(4),
  },
  locText: {
    flex: 1,
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    lineHeight: scaleFont(16),
    color: "#FECACA",
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: scaleWidth(10),
    marginTop: scaleHeight(14),
  },
  callBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: scaleWidth(6),
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(12),
    paddingVertical: scaleHeight(11),
    minHeight: scaleHeight(42),
  },
  callText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(13),
    color: "#0F172A",
  },
  waBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: scaleWidth(6),
    backgroundColor: "#16A34A",
    borderRadius: scaleWidth(12),
    paddingVertical: scaleHeight(11),
    minHeight: scaleHeight(42),
  },
  waText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(13),
    color: "#FFFFFF",
  },
  inviteCta: {
    marginTop: scaleHeight(14),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: scaleWidth(6),
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(12),
    paddingVertical: scaleHeight(11),
    minHeight: scaleHeight(42),
  },
  inviteCtaText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(13),
    color: "#E11900",
  },
  skeletonAvatar: {
    width: scaleWidth(52),
    height: scaleWidth(52),
    borderRadius: scaleWidth(26),
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  skeletonLine: {
    height: scaleHeight(10),
    borderRadius: 4,
    backgroundColor: "rgba(255,255,255,0.16)",
  },
});
