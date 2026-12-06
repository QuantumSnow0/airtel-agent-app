import { MaterialIcons } from "@expo/vector-icons";
import {
  Alert,
  Linking,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { leadStatusChipColors } from "../../constants/leadStatuses";
import {
  latestOperationalOutcome,
  operationalOutcomeUpdatedByLabel,
} from "../../lib/installer/leadOperationalStatus";
import { OperationalOutcomeCard } from "./OperationalOutcomeCard";
import {
  IssueReportsCard,
  ReassignmentRequestCard,
} from "./LeadOpsStatusSections";
import type {
  LeadIssueReport,
  LeadReassignmentRequest,
} from "../../lib/installer/leadOpsReports";
import type { InboundLead } from "../../lib/dispatch/types";
import { parseGooglePlace } from "../../lib/google-places/parseGooglePlace";
import { submitterAttributionLabel } from "../../lib/installer/teamLeadAttribution";
import {
  teamLeadActionAvailability,
  teamLeadNotes,
} from "../../lib/installer/teamLeadClassification";
import { formatDisplayPhone } from "../../lib/installer/teamHelpers";
import { humanizePackageLabel } from "../../lib/notifications/leadOfferCopy";
import {
  scaleFont,
  scaleHeight,
  scaleWidth,
} from "../../lib/utils/responsive";

const RED = "#E11900";
const INK = "#0F172A";
const MUTED = "#64748B";

type Props = {
  lead: InboundLead;
  submitterName: string | null;
  hasCalled: boolean;
  hasContacted: boolean;
  canSubmitInstall: boolean;
  isTerminal: boolean;
  actionLoading: string | null;
  onCallCustomer: () => void;
  onCallLater: () => void;
  onUpdateStatus: () => void;
  onReassign: () => void;
  onReportIssue: () => void;
  pendingHandoverLabel?: string | null;
  onCancelHandover?: () => void;
  reassign?: { enabled: boolean; reason: string };
  reportIssue?: { enabled: boolean; reason: string };
  pendingReassignment?: LeadReassignmentRequest | null;
  focusedReassignment?: LeadReassignmentRequest | null;
  issueReports?: LeadIssueReport[];
  focusedIssueReportId?: string | null;
  onWithdrawReassignment?: () => void;
};

function formatVisit(date: string | null, time: string | null): string | null {
  const rawDate = date?.trim();
  const rawTime = time?.trim();
  let datePart: string | null = null;
  if (rawDate) {
    const d = new Date(rawDate.includes("T") ? rawDate : `${rawDate}T00:00:00`);
    if (Number.isFinite(d.getTime())) {
      datePart = d.toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    } else {
      datePart = rawDate;
    }
  }
  if (datePart && rawTime) return `${datePart} · ${rawTime}`;
  return datePart || rawTime || null;
}

function packageLine(lead: InboundLead): string {
  const plan = lead.plan_label?.trim();
  if (plan) return humanizePackageLabel(plan);
  const pref = lead.preferred_package?.trim();
  if (!pref) return "Airtel";
  if (pref.toLowerCase() === "premium") return "Airtel 5G Premium";
  if (pref.toLowerCase() === "standard") return "Airtel 5G Standard";
  return humanizePackageLabel(pref);
}

export function TeamLeadDetailsView({
  lead,
  submitterName,
  hasCalled,
  hasContacted,
  canSubmitInstall,
  isTerminal,
  actionLoading,
  onCallCustomer,
  onCallLater,
  onUpdateStatus,
  onReassign,
  onReportIssue,
  pendingHandoverLabel,
  onCancelHandover,
  reassign,
  reportIssue,
  pendingReassignment,
  focusedReassignment,
  issueReports,
  focusedIssueReportId,
  onWithdrawReassignment,
}: Props) {
  const statusStyle = leadStatusChipColors(lead);
  const outcome = latestOperationalOutcome(lead);
  const updatedByLabel = operationalOutcomeUpdatedByLabel({
    viewer: "installer",
    updatedById: outcome.updatedById,
  });
  const place = parseGooglePlace(lead.metadata?.googlePlace);
  const landmark = place?.name?.trim() || lead.delivery_landmark?.trim() || null;
  const areaTown = [lead.installation_area, lead.installation_town]
    .map((p) => p?.trim())
    .filter(Boolean)
    .join(", ");
  const notes = teamLeadNotes(lead);
  const visit = formatVisit(lead.visit_date, lead.visit_time);
  const phoneLabel = formatDisplayPhone(lead.primary_phone);
  const busy = !!actionLoading;
  const actions = teamLeadActionAvailability({
    hasPhone: Boolean(lead.primary_phone?.trim()),
    hasMapPin: Boolean(place),
    isTerminal,
    hasCalled,
    hasContacted,
    canSubmitInstall,
    product: lead.product,
    reassign,
    reportIssue,
  });

  const openMaps = () => {
    if (!place) return;
    const url = `https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`;
    void Linking.openURL(url);
  };

  const openWhatsApp = () => {
    const digits = lead.primary_phone.replace(/\D/g, "");
    let n = digits;
    if (n.startsWith("0")) n = `254${n.slice(1)}`;
    else if (n.length === 9) n = `254${n}`;
    void Linking.openURL(`https://wa.me/${n}`);
  };

  const agentLabel = submitterAttributionLabel(submitterName);

  return (
    <View>
      <View style={styles.banner}>
        <View style={styles.bannerIcon}>
          <MaterialIcons name="groups" size={scaleWidth(22)} color={RED} />
        </View>
        <View style={styles.bannerCopy}>
          <Text style={styles.bannerTitle}>Team Lead</Text>
          <Text style={styles.bannerSub} numberOfLines={2}>
            Submitted by{" "}
            <Text style={styles.bannerName}>{agentLabel}</Text>
          </Text>
        </View>
        <View
          style={[styles.statusChip, { backgroundColor: statusStyle.bg }]}
        >
          <Text style={[styles.statusChipText, { color: statusStyle.text }]}>
            {statusStyle.label}
          </Text>
        </View>
      </View>
      {outcome.rows.length > 0 ? (
        <OperationalOutcomeCard
          outcome={outcome}
          updatedByLabel={updatedByLabel}
        />
      ) : null}
      {pendingReassignment ? (
        <ReassignmentRequestCard
          request={pendingReassignment}
          canWithdraw={Boolean(onWithdrawReassignment)}
          onWithdraw={onWithdrawReassignment}
          highlight={pendingReassignment.id === focusedReassignment?.id}
        />
      ) : null}
      {focusedReassignment &&
      focusedReassignment.id !== pendingReassignment?.id ? (
        <ReassignmentRequestCard request={focusedReassignment} highlight />
      ) : null}
      <IssueReportsCard
        reports={issueReports ?? []}
        focusedReportId={focusedIssueReportId}
      />

      <View style={styles.card}>
        <View style={styles.customerTop}>
          <View style={styles.customerIcon}>
            <MaterialIcons name="person" size={scaleWidth(18)} color={MUTED} />
          </View>
          <View style={styles.customerCopy}>
            <Text style={styles.cardEyebrow}>Customer</Text>
            <Text style={styles.customerName}>{lead.customer_name}</Text>
          </View>
          <View style={styles.iconBtns}>
            <TouchableOpacity
              style={styles.roundBtn}
              onPress={onCallCustomer}
              disabled={busy || !actions.callCustomer}
              accessibilityLabel="Call customer"
            >
              <MaterialIcons name="phone" size={scaleWidth(18)} color="#2563EB" />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.roundBtn, styles.roundBtnWa]}
              onPress={openWhatsApp}
              disabled={!actions.whatsapp}
              accessibilityLabel="WhatsApp customer"
            >
              <MaterialIcons name="chat" size={scaleWidth(18)} color="#16A34A" />
            </TouchableOpacity>
          </View>
        </View>
        <View style={styles.contactMeta}>
          {lead.primary_phone ? (
            <View style={styles.metaItem}>
              <MaterialIcons name="phone" size={scaleWidth(13)} color={MUTED} />
              <Text style={styles.metaText}>{phoneLabel}</Text>
            </View>
          ) : null}
          {lead.email ? (
            <View style={styles.metaItem}>
              <MaterialIcons name="mail-outline" size={scaleWidth(13)} color={MUTED} />
              <Text style={styles.metaText} numberOfLines={1}>
                {lead.email}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.sectionHead}>
          <MaterialIcons name="wifi" size={scaleWidth(16)} color={INK} />
          <Text style={styles.sectionTitle}>Installation Details</Text>
        </View>
        <View style={styles.row}>
          <View style={styles.rowLeft}>
            <MaterialIcons name="layers" size={scaleWidth(15)} color={MUTED} />
            <Text style={styles.rowLabel}>Package</Text>
          </View>
          <Text style={styles.rowValue}>{packageLine(lead)}</Text>
        </View>
        {visit ? (
          <View style={styles.row}>
            <View style={styles.rowLeft}>
              <MaterialIcons
                name="event"
                size={scaleWidth(15)}
                color={MUTED}
              />
              <Text style={styles.rowLabel}>Preferred Visit</Text>
            </View>
            <Text style={styles.rowValue}>{visit}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.card}>
        <View style={styles.locationHead}>
          <View style={styles.sectionHead}>
            <MaterialIcons name="place" size={scaleWidth(16)} color={RED} />
            <Text style={styles.sectionTitle}>Location</Text>
          </View>
          {actions.openMaps ? (
            <TouchableOpacity
              style={styles.mapsChip}
              onPress={openMaps}
              accessibilityLabel="Open in Maps"
            >
              <MaterialIcons name="place" size={scaleWidth(13)} color="#2563EB" />
              <Text style={styles.mapsChipText}>Open in Maps</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        {areaTown ? (
          <Text style={styles.locationPrimary}>{areaTown}</Text>
        ) : lead.county ? (
          <Text style={styles.locationPrimary}>{lead.county}</Text>
        ) : null}
        {landmark ? (
          <Text style={styles.locationLandmark}>{landmark}</Text>
        ) : null}
      </View>

      {notes ? (
        <View style={styles.notesCard}>
          <View style={styles.sectionHead}>
            <MaterialIcons name="chat-bubble-outline" size={scaleWidth(16)} color="#7C3AED" />
            <Text style={styles.sectionTitle}>Notes</Text>
          </View>
          <Text style={styles.notesText}>{notes}</Text>
        </View>
      ) : null}

      {pendingHandoverLabel ? (
        <View style={styles.pendingBanner}>
          <Text style={styles.pendingTitle}>Handover pending</Text>
          <Text style={styles.pendingBody}>{pendingHandoverLabel}</Text>
          {onCancelHandover ? (
            <TouchableOpacity onPress={onCancelHandover} accessibilityRole="button">
              <Text style={styles.pendingCancel}>Cancel request</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      <TouchableOpacity
        style={styles.callCustomerBtn}
        onPress={onCallCustomer}
        disabled={busy || !actions.callCustomer}
        accessibilityRole="button"
        accessibilityLabel="Call Customer"
      >
        <MaterialIcons name="phone" size={scaleWidth(18)} color="#FFFFFF" />
        <Text style={styles.callCustomerText}>Call Customer</Text>
      </TouchableOpacity>

      <View style={styles.actionGrid}>
        <TouchableOpacity
          style={styles.gridBtn}
          onPress={onCallLater}
          disabled={busy || !actions.callLaterLocal}
        >
          <MaterialIcons name="event" size={scaleWidth(16)} color="#1D4ED8" />
          <Text style={styles.gridBtnText}>Call Later / Reminder</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.gridBtn,
            !actions.reassignInstaller.enabled && styles.gridBtnDisabled,
          ]}
          onPress={() => {
            if (!actions.reassignInstaller.enabled) {
              Alert.alert("Request Reassignment", actions.reassignInstaller.reason);
              return;
            }
            onReassign();
          }}
          accessibilityState={{ disabled: !actions.reassignInstaller.enabled }}
        >
          <MaterialIcons
            name="person-add-alt"
            size={scaleWidth(16)}
            color={actions.reassignInstaller.enabled ? "#7C3AED" : "#94A3B8"}
          />
          <Text
            style={[
              styles.gridBtnText,
              !actions.reassignInstaller.enabled && styles.gridBtnTextDisabled,
            ]}
          >
            Request Reassignment
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.gridBtn,
            !actions.updateStatus.enabled && styles.gridBtnDisabled,
          ]}
          onPress={() => {
            if (!actions.updateStatus.enabled) {
              Alert.alert("Update Status", actions.updateStatus.reason);
              return;
            }
            onUpdateStatus();
          }}
          disabled={busy}
          accessibilityState={{ disabled: !actions.updateStatus.enabled }}
        >
          <MaterialIcons
            name="edit"
            size={scaleWidth(16)}
            color={actions.updateStatus.enabled ? "#334155" : "#94A3B8"}
          />
          <Text
            style={[
              styles.gridBtnText,
              !actions.updateStatus.enabled && styles.gridBtnTextDisabled,
            ]}
          >
            Update Status
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.gridBtn,
            !actions.reportIssue.enabled && styles.gridBtnDisabled,
          ]}
          onPress={() => {
            if (!actions.reportIssue.enabled) {
              Alert.alert("Report Issue", actions.reportIssue.reason);
              return;
            }
            onReportIssue();
          }}
          accessibilityState={{ disabled: !actions.reportIssue.enabled }}
        >
          <MaterialIcons
            name="outlined-flag"
            size={scaleWidth(16)}
            color={actions.reportIssue.enabled ? "#0F172A" : "#94A3B8"}
          />
          <Text
            style={[
              styles.gridBtnText,
              !actions.reportIssue.enabled && styles.gridBtnTextDisabled,
            ]}
          >
            Report Issue
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFF1F2",
    borderRadius: scaleWidth(16),
    padding: scaleWidth(12),
    marginBottom: scaleHeight(12),
    borderWidth: 1,
    borderColor: "#FECDD3",
    gap: scaleWidth(10),
  },
  bannerIcon: {
    width: scaleWidth(36),
    height: scaleWidth(36),
    borderRadius: scaleWidth(18),
    backgroundColor: "#FFE4E6",
    alignItems: "center",
    justifyContent: "center",
  },
  bannerCopy: { flex: 1, minWidth: 0 },
  bannerTitle: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(13),
    color: RED,
  },
  bannerSub: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: MUTED,
    marginTop: 1,
  },
  bannerName: {
    fontFamily: "Inter_700Bold",
    color: INK,
  },
  bannerHint: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(10),
    color: MUTED,
    marginTop: 2,
  },
  statusChip: {
    borderRadius: scaleWidth(12),
    paddingHorizontal: scaleWidth(10),
    paddingVertical: scaleHeight(4),
  },
  statusChipText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(11),
  },
  statusDetail: {
    marginTop: -scaleHeight(4),
    marginBottom: scaleHeight(10),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: MUTED,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(16),
    padding: scaleWidth(14),
    marginBottom: scaleHeight(12),
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  customerTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(10),
  },
  customerIcon: {
    width: scaleWidth(32),
    height: scaleWidth(32),
    borderRadius: scaleWidth(16),
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  customerCopy: { flex: 1, minWidth: 0 },
  cardEyebrow: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(11),
    color: MUTED,
  },
  customerName: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(18),
    color: INK,
  },
  iconBtns: { flexDirection: "row", gap: scaleWidth(8) },
  roundBtn: {
    width: scaleWidth(36),
    height: scaleWidth(36),
    borderRadius: scaleWidth(18),
    backgroundColor: "#EFF6FF",
    alignItems: "center",
    justifyContent: "center",
  },
  roundBtnWa: { backgroundColor: "#ECFDF5" },
  contactMeta: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: scaleWidth(12),
    marginTop: scaleHeight(10),
  },
  metaItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(4),
    flexShrink: 1,
  },
  metaText: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: MUTED,
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(6),
    marginBottom: scaleHeight(8),
  },
  sectionTitle: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: scaleFont(14),
    color: INK,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: scaleWidth(10),
    paddingVertical: scaleHeight(6),
  },
  rowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(6),
    flexShrink: 0,
  },
  rowLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: MUTED,
  },
  rowValue: {
    flex: 1,
    textAlign: "right",
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(13),
    color: INK,
  },
  locationHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: scaleHeight(4),
  },
  mapsChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(4),
    backgroundColor: "#EEF2FF",
    borderRadius: scaleWidth(16),
    paddingHorizontal: scaleWidth(10),
    paddingVertical: scaleHeight(6),
  },
  mapsChipText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(11),
    color: "#2563EB",
  },
  locationPrimary: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: scaleFont(16),
    color: INK,
  },
  locationLandmark: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: MUTED,
    marginTop: 2,
  },
  notesCard: {
    backgroundColor: "#F5F3FF",
    borderRadius: scaleWidth(16),
    padding: scaleWidth(14),
    marginBottom: scaleHeight(12),
    borderWidth: 1,
    borderColor: "#DDD6FE",
  },
  notesText: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#4C1D95",
    lineHeight: scaleFont(19),
  },
  pendingBanner: {
    backgroundColor: "#F5F3FF",
    borderWidth: 1,
    borderColor: "#DDD6FE",
    borderRadius: scaleWidth(12),
    padding: scaleWidth(12),
    marginBottom: scaleHeight(12),
  },
  pendingTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(13),
    color: "#5B21B6",
  },
  pendingBody: {
    marginTop: scaleHeight(4),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#6D28D9",
  },
  pendingCancel: {
    marginTop: scaleHeight(8),
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(13),
    color: RED,
  },
  callCustomerBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: scaleWidth(8),
    backgroundColor: RED,
    borderRadius: scaleWidth(14),
    paddingVertical: scaleHeight(14),
    marginBottom: scaleHeight(10),
  },
  callCustomerText: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: scaleFont(16),
    color: "#FFFFFF",
  },
  actionGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: scaleWidth(8),
  },
  gridBtn: {
    width: "48%",
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: scaleWidth(6),
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(12),
    paddingVertical: scaleHeight(12),
    paddingHorizontal: scaleWidth(6),
  },
  gridBtnDisabled: {
    backgroundColor: "#F8FAFC",
    borderColor: "#E2E8F0",
  },
  gridBtnText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(12),
    color: "#1E3A8A",
  },
  gridBtnTextDisabled: {
    color: "#94A3B8",
  },
});
