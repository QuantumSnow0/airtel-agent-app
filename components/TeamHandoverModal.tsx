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
import {
  acceptTeamLeadHandover,
  declineTeamLeadHandover,
} from "../lib/installer/teamLeadHandoverService";
import {
  mapHandoverRpcError,
  type TeamLeadHandover,
} from "../lib/installer/teamLeadHandover";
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
  handover: TeamLeadHandover | null;
  onNotNow: () => void;
  onDeclined: () => void;
  onAccepted: () => void;
  onTerminalUnavailable: () => void;
};

export function TeamHandoverModal({
  visible,
  handover,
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
      Animated.timing(fadeAnim, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: 0, duration: 180, useNativeDriver: true }),
    ]).start();
  }, [visible, handover?.id, fadeAnim, slideAnim]);

  const busy = acting != null;
  const fromName = handover?.preview.fromInstallerName?.trim() || "An installer";
  const place = [handover?.preview.area, handover?.preview.town]
    .filter(Boolean)
    .join(", ");

  const run = async (kind: "accept" | "decline") => {
    if (!handover || busy) return;
    setActing(kind);
    setError(null);
    const result =
      kind === "accept"
        ? await acceptTeamLeadHandover(handover.id)
        : await declineTeamLeadHandover(handover.id);
    setActing(null);
    if (result.error) {
      const mapped = mapHandoverRpcError(result.error);
      setError(mapped.body);
      if (mapped.terminal) onTerminalUnavailable();
      return;
    }
    if (kind === "accept") onAccepted();
    else onDeclined();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onNotNow}>
      <Pressable style={styles.backdrop} onPress={onNotNow}>
        <Animated.View
          style={[
            styles.sheet,
            { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
          ]}
          onStartShouldSetResponder={() => true}
        >
          <View style={styles.brandBar} />
          <View style={styles.iconWrap}>
            <MaterialIcons name="swap-horiz" size={scaleWidth(22)} color={RED} />
          </View>
          <Text style={styles.kicker}>Installation handover</Text>
          <Text style={styles.title}>Take over this team install?</Text>
          <Text style={styles.body}>
            {fromName} asked you to continue a team customer installation. This is
            not a competitive inbound offer.
          </Text>
          {place ? <Text style={styles.meta}>{place}</Text> : null}
          {handover?.preview.packageLabel ? (
            <Text style={styles.meta}>{handover.preview.packageLabel}</Text>
          ) : null}
          {handover?.reason ? (
            <Text style={styles.reason}>“{handover.reason}”</Text>
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable
            style={styles.accept}
            onPress={() => void run("accept")}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Accept handover"
          >
            {acting === "accept" ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.acceptText}>Accept</Text>
            )}
          </Pressable>
          <Pressable
            style={styles.decline}
            onPress={() => void run("decline")}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Decline handover"
          >
            {acting === "decline" ? (
              <ActivityIndicator color={RED} />
            ) : (
              <Text style={styles.declineText}>Decline</Text>
            )}
          </Pressable>
          <Pressable onPress={onNotNow} disabled={busy}>
            <Text style={styles.later}>Not now</Text>
          </Pressable>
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
    borderTopLeftRadius: scaleWidth(18),
    borderTopRightRadius: scaleWidth(18),
    paddingHorizontal: scaleWidth(20),
    paddingTop: scaleHeight(10),
    paddingBottom: scaleHeight(28),
  },
  brandBar: {
    alignSelf: "center",
    width: scaleWidth(40),
    height: scaleHeight(4),
    borderRadius: 2,
    backgroundColor: "#E2E8F0",
    marginBottom: scaleHeight(12),
  },
  iconWrap: {
    width: scaleWidth(40),
    height: scaleWidth(40),
    borderRadius: scaleWidth(12),
    backgroundColor: "#FFF5F5",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: scaleHeight(10),
  },
  kicker: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(12),
    color: RED,
  },
  title: {
    marginTop: scaleHeight(4),
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(18),
    color: INK,
  },
  body: {
    marginTop: scaleHeight(6),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: MUTED,
    lineHeight: scaleFont(18),
  },
  meta: {
    marginTop: scaleHeight(6),
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(13),
    color: INK,
  },
  reason: {
    marginTop: scaleHeight(8),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#334155",
    fontStyle: "italic",
  },
  error: {
    marginTop: scaleHeight(8),
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(12),
    color: RED,
  },
  accept: {
    marginTop: scaleHeight(16),
    backgroundColor: RED,
    borderRadius: scaleWidth(12),
    minHeight: scaleHeight(46),
    alignItems: "center",
    justifyContent: "center",
  },
  acceptText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(15),
    color: "#FFFFFF",
  },
  decline: {
    marginTop: scaleHeight(8),
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: scaleWidth(12),
    minHeight: scaleHeight(44),
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFF5F5",
  },
  declineText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(14),
    color: RED,
  },
  later: {
    marginTop: scaleHeight(12),
    textAlign: "center",
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(13),
    color: MUTED,
  },
});
