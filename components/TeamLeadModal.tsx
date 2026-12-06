import { MaterialIcons } from "@expo/vector-icons";
import { useEffect, useRef } from "react";
import {
  Animated,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { formatLeadStatusLabel } from "../constants/leadStatuses";
import { agentInitials } from "../lib/installer/teamHelpers";
import type { IncomingTeamLeadDetail } from "../lib/installer/teamLeadService";
import {
  scaleFont,
  scaleHeight,
  scaleWidth,
} from "../lib/utils/responsive";
import { PlaceMapPreview } from "./PlaceMapPreview";

const AIRTEL = "#E60012";
const INK = "#0F172A";
const MUTED = "#64748B";

type Props = {
  visible: boolean;
  detail: IncomingTeamLeadDetail | null;
  queueIndex?: number;
  queueTotal?: number;
  loading?: boolean;
  error?: string | null;
  onViewLead: () => void;
  onDismiss: () => void;
};

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

function formatVisit(date: string | null, time: string | null): string | null {
  const d = date?.trim();
  const t = time?.trim();
  if (!d && !t) return null;
  if (d && t) return `${d} · ${t}`;
  return d || t || null;
}

export function TeamLeadModal({
  visible,
  detail,
  queueIndex = 1,
  queueTotal = 1,
  loading = false,
  error = null,
  onViewLead,
  onDismiss,
}: Props) {
  const insets = useSafeAreaInsets();
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(36)).current;

  useEffect(() => {
    if (!visible) {
      fadeAnim.setValue(0);
      slideAnim.setValue(36);
      return;
    }
    Animated.parallel([
      Animated.spring(slideAnim, {
        toValue: 0,
        friction: 9,
        tension: 70,
        useNativeDriver: true,
      }),
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
    ]).start();
  }, [visible, detail?.leadId, fadeAnim, slideAnim]);

  const submitterName = detail?.submitter.name?.trim() || "Team agent";
  const initials = agentInitials(detail?.submitter.name) ?? "TA";
  const visit = detail
    ? formatVisit(detail.visitDate, detail.visitTime)
    : null;
  const areaLine = detail
    ? [detail.landmark || detail.area, detail.town].filter(Boolean).join(", ")
    : "";

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onDismiss}
    >
      <Pressable style={styles.backdrop} onPress={onDismiss}>
        <Animated.View
          style={[
            styles.sheet,
            {
              opacity: fadeAnim,
              transform: [{ translateY: slideAnim }],
              paddingBottom: Math.max(insets.bottom, scaleHeight(16)),
              maxHeight: "88%",
            },
          ]}
          onStartShouldSetResponder={() => true}
        >
          <View style={styles.brandBar} />
          <View style={styles.handle} />

          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scroll}
          >
            <Text style={styles.brandTag}>
              {queueTotal > 1
                ? `Team lead · ${queueIndex}/${queueTotal}`
                : "Team lead"}
            </Text>
            <Text style={styles.headline}>New customer assigned</Text>

            <View style={styles.assignedChip}>
              <MaterialIcons name="verified" size={scaleWidth(14)} color="#15803D" />
              <Text style={styles.assignedChipText}>Already assigned to you</Text>
            </View>

            <View style={styles.agentRow}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{initials}</Text>
              </View>
              <View style={styles.agentCopy}>
                <Text style={styles.agentLabel}>Submitted by</Text>
                <Text style={styles.agentName} numberOfLines={1}>
                  {submitterName}
                </Text>
              </View>
            </View>

            {loading && !detail ? (
              <Text style={styles.muted}>Loading lead details…</Text>
            ) : null}
            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            {detail ? (
              <>
                <Text style={styles.customerName}>{detail.customerName}</Text>
                {areaLine ? <Text style={styles.location}>{areaLine}</Text> : null}

                <TouchableOpacity
                  style={styles.phoneRow}
                  onPress={() =>
                    void Linking.openURL(`tel:${detail.primaryPhone}`)
                  }
                  accessibilityRole="button"
                  accessibilityLabel="Call customer"
                >
                  <MaterialIcons name="phone" size={scaleWidth(18)} color={AIRTEL} />
                  <Text style={styles.phoneText}>{detail.primaryPhone}</Text>
                </TouchableOpacity>

                {detail.googlePlace ? (
                  <View style={styles.mapWrap}>
                    <PlaceMapPreview
                      lat={detail.googlePlace.lat}
                      lng={detail.googlePlace.lng}
                      label={detail.googlePlace.name}
                    />
                  </View>
                ) : null}

                <View style={styles.details}>
                  {detail.addressLine ? (
                    <Row label="Address" value={detail.addressLine} />
                  ) : null}
                  {detail.area ? <Row label="Area" value={detail.area} /> : null}
                  {detail.packageLabel ? (
                    <Row label="Package" value={detail.packageLabel} />
                  ) : null}
                  {visit ? <Row label="Preferred time" value={visit} /> : null}
                  {detail.notes ? <Row label="Notes" value={detail.notes} /> : null}
                  <Row
                    label="Status"
                    value={formatLeadStatusLabel(detail.status)}
                  />
                </View>
              </>
            ) : null}
          </ScrollView>

          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={onViewLead}
            disabled={!detail}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="View Lead"
          >
            <Text style={styles.primaryBtnText}>View Lead</Text>
            <MaterialIcons
              name="arrow-forward"
              size={scaleWidth(18)}
              color="#FFFFFF"
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.dismissBtn}
            onPress={onDismiss}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Dismiss"
          >
            <Text style={styles.dismissBtnText}>Dismiss</Text>
          </TouchableOpacity>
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
    borderTopLeftRadius: scaleWidth(28),
    borderTopRightRadius: scaleWidth(28),
    paddingHorizontal: scaleWidth(22),
    overflow: "hidden",
  },
  brandBar: {
    height: scaleHeight(5),
    marginHorizontal: -scaleWidth(22),
    backgroundColor: AIRTEL,
  },
  handle: {
    alignSelf: "center",
    width: scaleWidth(36),
    height: scaleHeight(4),
    borderRadius: 2,
    backgroundColor: "#E2E8F0",
    marginTop: scaleHeight(10),
    marginBottom: scaleHeight(12),
  },
  scroll: {
    paddingBottom: scaleHeight(8),
  },
  brandTag: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(12),
    letterSpacing: 0.4,
    textTransform: "uppercase",
    color: AIRTEL,
    marginBottom: scaleHeight(4),
  },
  headline: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(24),
    color: INK,
    lineHeight: scaleFont(30),
  },
  assignedChip: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(4),
    marginTop: scaleHeight(8),
    backgroundColor: "#DCFCE7",
    borderRadius: scaleWidth(14),
    paddingHorizontal: scaleWidth(10),
    paddingVertical: scaleHeight(4),
  },
  assignedChipText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(11),
    color: "#15803D",
  },
  agentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(10),
    marginTop: scaleHeight(14),
    marginBottom: scaleHeight(12),
  },
  avatar: {
    width: scaleWidth(40),
    height: scaleWidth(40),
    borderRadius: scaleWidth(20),
    backgroundColor: "#FEE2E2",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(13),
    color: AIRTEL,
  },
  agentCopy: { flex: 1, minWidth: 0 },
  agentLabel: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(11),
    color: MUTED,
  },
  agentName: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: scaleFont(15),
    color: INK,
  },
  customerName: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(20),
    color: INK,
    marginBottom: scaleHeight(2),
  },
  location: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(14),
    color: MUTED,
    marginBottom: scaleHeight(8),
  },
  phoneRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(8),
    alignSelf: "flex-start",
    backgroundColor: "#FEF2F2",
    borderRadius: scaleWidth(18),
    paddingHorizontal: scaleWidth(12),
    paddingVertical: scaleHeight(8),
    marginBottom: scaleHeight(12),
  },
  phoneText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(15),
    color: AIRTEL,
  },
  mapWrap: { marginBottom: scaleHeight(12) },
  details: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
    paddingTop: scaleHeight(4),
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: scaleWidth(16),
    paddingVertical: scaleHeight(10),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#F1F5F9",
  },
  detailLabel: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(13),
    color: MUTED,
    width: scaleWidth(96),
  },
  detailValue: {
    flex: 1,
    textAlign: "right",
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(14),
    color: INK,
    lineHeight: scaleFont(20),
  },
  muted: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: MUTED,
    marginTop: scaleHeight(8),
  },
  errorText: {
    color: "#C62828",
    fontSize: scaleFont(13),
    fontFamily: "Inter_400Regular",
    marginTop: scaleHeight(8),
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: scaleWidth(6),
    backgroundColor: AIRTEL,
    borderRadius: scaleWidth(26),
    paddingVertical: scaleHeight(14),
    marginTop: scaleHeight(8),
  },
  primaryBtnText: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: scaleFont(16),
    color: "#FFFFFF",
  },
  dismissBtn: {
    alignItems: "center",
    paddingVertical: scaleHeight(12),
  },
  dismissBtnText: {
    color: MUTED,
    fontSize: scaleFont(15),
    fontFamily: "Inter_500Medium",
  },
});
