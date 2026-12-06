import { MaterialIcons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { IncomingTeamInvitation } from "../lib/installer/teamTypes";
import { mapTeamInviteRpcError } from "../lib/installer/teamInviteQueue";
import {
  acceptTeamInvitationById,
  declineTeamInvitation,
} from "../lib/installer/teamService";
import {
  scaleFont,
  scaleHeight,
  scaleWidth,
} from "../lib/utils/responsive";

const RED = "#E11900";
const INK = "#0F172A";
const MUTED = "#64748B";

type Props = {
  visible: boolean;
  invitation: IncomingTeamInvitation | null;
  queueIndex?: number;
  queueTotal?: number;
  onNotNow: () => void;
  onDeclined: () => void;
  onAccepted: () => void;
  onTerminalUnavailable: () => void;
};

export function TeamInviteModal({
  visible,
  invitation,
  queueIndex = 1,
  queueTotal = 1,
  onNotNow,
  onDeclined,
  onAccepted,
  onTerminalUnavailable,
}: Props) {
  const [acting, setActing] = useState<"accept" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(24)).current;

  useEffect(() => {
    if (!visible) {
      fadeAnim.setValue(0);
      slideAnim.setValue(24);
      setActing(null);
      setError(null);
      return;
    }
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start();
  }, [visible, invitation?.invitationId, fadeAnim, slideAnim]);

  const busy = acting != null;
  const installerName = invitation?.installerName?.trim() || "An installer";
  const coverage = invitation?.coverageLabel?.trim() || null;

  const runRpc = async (kind: "accept" | "decline") => {
    if (!invitation || busy) return;
    setActing(kind);
    setError(null);
    const result =
      kind === "accept"
        ? await acceptTeamInvitationById(invitation.invitationId)
        : await declineTeamInvitation(invitation.invitationId);
    const err = "error" in result ? result.error : null;
    setActing(null);
    if (err) {
      const mapped = mapTeamInviteRpcError(err);
      setError(mapped.body);
      if (mapped.terminal) {
        onTerminalUnavailable();
      }
      return;
    }
    if (kind === "accept") onAccepted();
    else onDeclined();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onNotNow}
    >
      <Pressable style={styles.backdrop} onPress={onNotNow}>
        <Animated.View
          style={[
            styles.sheet,
            {
              opacity: fadeAnim,
              transform: [{ translateY: slideAnim }],
            },
          ]}
          onStartShouldSetResponder={() => true}
        >
          <View style={styles.brandBar} />
          <View style={styles.handle} />

          <Text style={styles.eyebrow}>
            {queueTotal > 1
              ? `Team invitation · ${queueIndex}/${queueTotal}`
              : "Team invitation"}
          </Text>
          <Text style={styles.headline}>{installerName}</Text>
          {coverage ? (
            <View style={styles.locRow}>
              <MaterialIcons
                name="location-on"
                size={scaleWidth(14)}
                color={RED}
              />
              <Text style={styles.locText}>{coverage}</Text>
            </View>
          ) : null}
          <Text style={styles.body}>
            {installerName} invited you to join their WAM Apps team. If you
            accept, they become your assigned installer for customer leads.
          </Text>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable
            style={[styles.acceptBtn, busy && styles.disabled]}
            onPress={() => void runRpc("accept")}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Accept invite"
          >
            {acting === "accept" ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.acceptText}>Accept Invite</Text>
            )}
          </Pressable>

          <View style={styles.row}>
            <Pressable
              style={[styles.secondaryBtn, busy && styles.disabled]}
              onPress={() => void runRpc("decline")}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Decline invitation"
            >
              {acting === "decline" ? (
                <ActivityIndicator color={INK} />
              ) : (
                <Text style={styles.secondaryText}>Decline</Text>
              )}
            </Pressable>
            <Pressable
              style={[styles.ghostBtn, busy && styles.disabled]}
              onPress={onNotNow}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Not now"
            >
              <Text style={styles.ghostText}>Not Now</Text>
            </Pressable>
          </View>

          <Text style={styles.hint}>
            Not Now keeps the invitation in Profile → Team invitations.
          </Text>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: scaleWidth(20),
    borderTopRightRadius: scaleWidth(20),
    paddingHorizontal: scaleWidth(20),
    paddingBottom: scaleHeight(28),
    paddingTop: scaleHeight(8),
  },
  brandBar: {
    height: scaleHeight(4),
    backgroundColor: RED,
    marginHorizontal: -scaleWidth(20),
    marginTop: -scaleHeight(8),
    borderTopLeftRadius: scaleWidth(20),
    borderTopRightRadius: scaleWidth(20),
  },
  handle: {
    alignSelf: "center",
    width: scaleWidth(40),
    height: scaleHeight(4),
    borderRadius: 2,
    backgroundColor: "#E2E8F0",
    marginTop: scaleHeight(10),
    marginBottom: scaleHeight(12),
  },
  eyebrow: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(12),
    color: RED,
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  headline: {
    marginTop: scaleHeight(4),
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(22),
    color: INK,
  },
  locRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(4),
    marginTop: scaleHeight(6),
  },
  locText: {
    flex: 1,
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(13),
    color: MUTED,
  },
  body: {
    marginTop: scaleHeight(12),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(14),
    lineHeight: scaleFont(21),
    color: MUTED,
  },
  error: {
    marginTop: scaleHeight(10),
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(13),
    color: "#991B1B",
  },
  acceptBtn: {
    marginTop: scaleHeight(18),
    backgroundColor: RED,
    borderRadius: scaleWidth(12),
    paddingVertical: scaleHeight(14),
    alignItems: "center",
  },
  acceptText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(15),
    color: "#FFFFFF",
  },
  row: {
    flexDirection: "row",
    gap: scaleWidth(10),
    marginTop: scaleHeight(10),
  },
  secondaryBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: scaleWidth(12),
    paddingVertical: scaleHeight(13),
    alignItems: "center",
  },
  secondaryText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(14),
    color: INK,
  },
  ghostBtn: {
    flex: 1,
    borderRadius: scaleWidth(12),
    paddingVertical: scaleHeight(13),
    alignItems: "center",
    backgroundColor: "#F8FAFC",
  },
  ghostText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(14),
    color: MUTED,
  },
  disabled: { opacity: 0.6 },
  hint: {
    marginTop: scaleHeight(12),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#94A3B8",
    textAlign: "center",
  },
});
