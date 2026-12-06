import { MaterialIcons } from "@expo/vector-icons";
import { Linking, StyleSheet, Text, TouchableOpacity, View } from "react-native";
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
import {
  agentLeadAvatarTone,
  agentWorkflowLocationLabel,
} from "../../lib/installer/agentLeadsPresentation";
import {
  handlingInstallerLabel,
  type TeamLeadPartyProfile,
} from "../../lib/installer/teamLeadAttribution";
import {
  teamLeadNotes,
  teamLeadProgressEvents,
} from "../../lib/installer/teamLeadClassification";
import {
  agentTeamLeadActions,
  formatTeamLeadProgressAt,
  formatTeamLeadVisit,
  teamLeadPackageLine,
  teamLeadPlanLine,
  teamLeadProgressCaption,
} from "../../lib/installer/teamLeadDetailsPresentation";
import {
  agentInitials,
  formatDisplayPhone,
  telUrlForPhone,
  whatsappUrlForPhone,
} from "../../lib/installer/teamHelpers";
import {
  scaleFont,
  scaleHeight,
  scaleWidth,
} from "../../lib/utils/responsive";

const RED = "#E11900";
const INK = "#0F172A";
const MUTED = "#64748B";
const GREEN = "#16A34A";

type Props = {
  lead: InboundLead;
  installer: TeamLeadPartyProfile | null;
  onCallCustomer: () => void;
  pendingReassignment?: LeadReassignmentRequest | null;
  focusedReassignment?: LeadReassignmentRequest | null;
  issueReports?: LeadIssueReport[];
  focusedIssueReportId?: string | null;
};

export function AgentTeamLeadDetailsView({
  lead,
  installer,
  onCallCustomer,
  pendingReassignment,
  focusedReassignment,
  issueReports,
  focusedIssueReportId,
}: Props) {
  const statusStyle = leadStatusChipColors(lead);
  const outcome = latestOperationalOutcome(lead);
  const updatedByLabel = operationalOutcomeUpdatedByLabel({
    viewer: "agent",
    updatedById: outcome.updatedById,
    installerId: installer?.agentId,
    installerName: installer?.name,
  });
  const place = parseGooglePlace(lead.metadata?.googlePlace);
  const landmark = place?.name?.trim() || lead.delivery_landmark?.trim() || null;
  const location = agentWorkflowLocationLabel(lead);
  const notes = teamLeadNotes(lead);
  const visit = formatTeamLeadVisit(lead.visit_date, lead.visit_time);
  const pkg = teamLeadPackageLine(lead);
  const plan = teamLeadPlanLine(lead);
  const phoneLabel = formatDisplayPhone(lead.primary_phone);
  const installerName = handlingInstallerLabel(installer?.name);
  const customerName = lead.customer_name?.trim() || "Customer";
  const customerTone = agentLeadAvatarTone(customerName);
  const installerTone = agentLeadAvatarTone(installerName);
  const actions = agentTeamLeadActions({
    hasCustomerPhone: Boolean(lead.primary_phone?.trim()),
    hasMapPin: Boolean(place),
    hasInstallerPhone: Boolean(installer?.phone?.trim()),
  });
  const progress = teamLeadProgressEvents(lead);

  const openMaps = () => {
    if (!place) return;
    void Linking.openURL(
      `https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`,
    );
  };

  const openWhatsApp = (raw: string | null | undefined) => {
    const url = whatsappUrlForPhone(raw);
    if (url) void Linking.openURL(url);
  };

  const callNumber = (raw: string | null | undefined) => {
    const url = telUrlForPhone(raw);
    if (url) void Linking.openURL(url);
  };

  return (
    <View>
      <View style={styles.banner}>
        <View style={styles.bannerTop}>
          <View style={styles.bannerIcon}>
            <MaterialIcons name="campaign" size={scaleWidth(16)} color={RED} />
          </View>
          <View style={styles.bannerCopy}>
            <Text style={styles.bannerTitle}>Submitted by you</Text>
            <Text style={styles.bannerSub}>You registered this customer.</Text>
          </View>
          <View style={[styles.statusChip, { backgroundColor: statusStyle.bg }]}>
            <Text style={[styles.statusChipText, { color: statusStyle.text }]}>
              {statusStyle.label}
            </Text>
          </View>
        </View>
        <View style={styles.bannerRule} />
        <View style={styles.assignedRow}>
          <MaterialIcons name="person-outline" size={scaleWidth(16)} color={MUTED} />
          <Text style={styles.assignedText}>
            Assigned to:{" "}
            <Text style={styles.assignedName}>{installerName}</Text>
          </Text>
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.customerRow}>
          <View style={[styles.avatar, { backgroundColor: customerTone.bg }]}>
            <Text style={[styles.avatarText, { color: customerTone.fg }]}>
              {agentInitials(customerName) ?? "C"}
            </Text>
          </View>
          <View style={styles.customerCopy}>
            <Text style={styles.customerName}>{customerName}</Text>
            <View style={styles.contactLine}>
              {lead.primary_phone ? (
                <View style={styles.contactItem}>
                  <MaterialIcons name="phone" size={scaleWidth(12)} color={MUTED} />
                  <Text style={styles.contactText}>{phoneLabel}</Text>
                </View>
              ) : null}
              {lead.email ? (
                <View style={styles.contactItem}>
                  <Text style={styles.contactSep}>|</Text>
                  <MaterialIcons name="mail-outline" size={scaleWidth(12)} color={MUTED} />
                  <Text style={styles.contactText} numberOfLines={1}>
                    {lead.email}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
          <View style={styles.iconBtns}>
            <TouchableOpacity
              style={styles.roundBtn}
              onPress={onCallCustomer}
              disabled={!actions.callCustomer}
              accessibilityLabel="Call Customer"
            >
              <MaterialIcons name="phone" size={scaleWidth(18)} color={GREEN} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.roundBtn}
              onPress={() => openWhatsApp(lead.primary_phone)}
              disabled={!actions.whatsappCustomer}
              accessibilityLabel="WhatsApp Customer"
            >
              <MaterialIcons name="chat" size={scaleWidth(18)} color={GREEN} />
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.sectionHead}>
          <MaterialIcons name="layers" size={scaleWidth(16)} color={INK} />
          <Text style={styles.sectionTitle}>Installation Details</Text>
        </View>
        {pkg ? (
          <DetailRow icon="wifi" label="Package" value={pkg} />
        ) : null}
        {plan ? (
          <DetailRow icon="speed" label="Speed/Plan" value={plan} />
        ) : null}
        {visit ? (
          <DetailRow icon="event" label="Preferred Visit" value={visit} />
        ) : null}
        <View style={styles.row}>
          <View style={styles.rowLeft}>
            <MaterialIcons name="graphic-eq" size={scaleWidth(15)} color={MUTED} />
            <Text style={styles.rowLabel}>Status</Text>
          </View>
          <View style={[styles.statusChip, { backgroundColor: statusStyle.bg }]}>
            <Text style={[styles.statusChipText, { color: statusStyle.text }]}>
              {statusStyle.label}
            </Text>
          </View>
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
          highlight={pendingReassignment.id === focusedReassignment?.id}
        />
      ) : null}
      {focusedReassignment &&
      focusedReassignment.id !== pendingReassignment?.id ? (
        <ReassignmentRequestCard
          request={focusedReassignment}
          highlight
        />
      ) : null}
      <IssueReportsCard
        reports={issueReports ?? []}
        focusedReportId={focusedIssueReportId}
      />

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
              <MaterialIcons name="place" size={scaleWidth(13)} color={RED} />
              <Text style={styles.mapsChipText}>Open in Maps</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        {location ? <Text style={styles.locationPrimary}>{location}</Text> : null}
        {landmark ? <Text style={styles.locationLandmark}>{landmark}</Text> : null}
      </View>

      {notes ? (
        <View style={styles.notesCard}>
          <View style={styles.sectionHead}>
            <MaterialIcons
              name="chat-bubble-outline"
              size={scaleWidth(16)}
              color="#7C3AED"
            />
            <Text style={styles.sectionTitle}>Notes</Text>
          </View>
          <Text style={styles.notesText}>{notes}</Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <View style={styles.sectionHead}>
          <MaterialIcons name="person-outline" size={scaleWidth(16)} color={INK} />
          <Text style={styles.sectionTitle}>Installer</Text>
        </View>
        <View style={styles.installerRow}>
          <View style={[styles.avatarSm, { backgroundColor: installerTone.bg }]}>
            <Text style={[styles.avatarTextSm, { color: installerTone.fg }]}>
              {agentInitials(installer?.name) ?? "IN"}
            </Text>
          </View>
          <View style={styles.installerCopy}>
            <Text style={styles.installerName}>{installerName}</Text>
            {installer?.phone ? (
              <View style={styles.contactItem}>
                <MaterialIcons name="phone" size={scaleWidth(12)} color={MUTED} />
                <Text style={styles.contactText}>
                  {formatDisplayPhone(installer.phone)}
                </Text>
              </View>
            ) : null}
          </View>
          <View style={styles.iconBtns}>
            {actions.callInstaller ? (
              <TouchableOpacity
                style={styles.roundBtn}
                onPress={() => callNumber(installer?.phone)}
                accessibilityLabel="Call Installer"
              >
                <MaterialIcons name="phone" size={scaleWidth(18)} color={GREEN} />
              </TouchableOpacity>
            ) : null}
            {actions.whatsappInstaller ? (
              <TouchableOpacity
                style={styles.roundBtn}
                onPress={() => openWhatsApp(installer?.phone)}
                accessibilityLabel="WhatsApp Installer"
              >
                <MaterialIcons name="chat" size={scaleWidth(18)} color={GREEN} />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </View>

      {progress.length > 0 ? (
        <View style={styles.card}>
          <View style={styles.sectionHead}>
            <MaterialIcons name="account-tree" size={scaleWidth(16)} color={INK} />
            <Text style={styles.sectionTitle}>Lead Progress</Text>
          </View>
          {progress.map((event, index) => {
            const caption = teamLeadProgressCaption(
              event.id,
              installer?.name ?? null,
              event.detail,
            );
            const last = index === progress.length - 1;
            return (
              <View key={event.id} style={styles.progressRow}>
                <View style={styles.progressRail}>
                  <View style={styles.checkWrap}>
                    <MaterialIcons
                      name="check-circle"
                      size={scaleWidth(18)}
                      color={GREEN}
                    />
                  </View>
                  {!last ? <View style={styles.progressLine} /> : null}
                </View>
                <View style={[styles.progressCopy, last && styles.progressCopyLast]}>
                  <View style={styles.progressTitleRow}>
                    <Text style={styles.progressLabel}>{event.label}</Text>
                    <Text style={styles.progressAt}>
                      {formatTeamLeadProgressAt(event.at)}
                    </Text>
                  </View>
                  {caption ? (
                    <Text style={styles.progressCaption}>{caption}</Text>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

function DetailRow({
  icon,
  label,
  value,
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowLeft}>
        <MaterialIcons name={icon} size={scaleWidth(15)} color={MUTED} />
        <Text style={styles.rowLabel}>{label}</Text>
      </View>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: "#FFF1F2",
    borderRadius: scaleWidth(16),
    padding: scaleWidth(12),
    marginBottom: scaleHeight(10),
    borderWidth: 1,
    borderColor: "#FECDD3",
  },
  bannerTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(10),
  },
  bannerIcon: {
    width: scaleWidth(32),
    height: scaleWidth(32),
    borderRadius: scaleWidth(16),
    backgroundColor: "#FFE4E6",
    alignItems: "center",
    justifyContent: "center",
  },
  bannerCopy: { flex: 1, minWidth: 0 },
  bannerTitle: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(13),
    color: INK,
  },
  bannerSub: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(11),
    color: MUTED,
    marginTop: 1,
  },
  bannerRule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#FECDD3",
    marginVertical: scaleHeight(10),
  },
  assignedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(8),
  },
  assignedText: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: MUTED,
  },
  assignedName: {
    fontFamily: "Inter_700Bold",
    color: INK,
  },
  statusChip: {
    borderRadius: scaleWidth(12),
    paddingHorizontal: scaleWidth(8),
    paddingVertical: scaleHeight(3),
  },
  statusChipText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(10),
  },
  statusDetail: {
    marginTop: scaleHeight(6),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: MUTED,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(16),
    padding: scaleWidth(14),
    marginBottom: scaleHeight(10),
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  customerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(10),
  },
  avatar: {
    width: scaleWidth(40),
    height: scaleWidth(40),
    borderRadius: scaleWidth(20),
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(13),
  },
  avatarSm: {
    width: scaleWidth(36),
    height: scaleWidth(36),
    borderRadius: scaleWidth(18),
    alignItems: "center",
    justifyContent: "center",
  },
  avatarTextSm: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(11),
  },
  customerCopy: { flex: 1, minWidth: 0 },
  customerName: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(16),
    color: INK,
  },
  contactLine: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    marginTop: 3,
    gap: 4,
  },
  contactItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 1,
  },
  contactSep: {
    color: "#CBD5E1",
    marginRight: 2,
  },
  contactText: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(11),
    color: MUTED,
  },
  iconBtns: { flexDirection: "row", gap: scaleWidth(6) },
  roundBtn: {
    width: scaleWidth(36),
    height: scaleWidth(36),
    borderRadius: scaleWidth(18),
    backgroundColor: "#ECFDF5",
    alignItems: "center",
    justifyContent: "center",
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(6),
    marginBottom: scaleHeight(6),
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
    paddingVertical: scaleHeight(8),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#F1F5F9",
  },
  rowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(8),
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
    marginBottom: 2,
  },
  mapsChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(4),
    backgroundColor: "#FFF1F2",
    borderRadius: scaleWidth(16),
    paddingHorizontal: scaleWidth(10),
    paddingVertical: scaleHeight(6),
  },
  mapsChipText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(11),
    color: RED,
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
    marginBottom: scaleHeight(10),
    borderWidth: 1,
    borderColor: "#DDD6FE",
  },
  notesText: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#4C1D95",
    lineHeight: scaleFont(19),
  },
  installerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(10),
  },
  installerCopy: { flex: 1, minWidth: 0 },
  installerName: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: scaleFont(15),
    color: INK,
  },
  progressRow: {
    flexDirection: "row",
    alignItems: "stretch",
  },
  progressRail: {
    width: scaleWidth(22),
    alignItems: "center",
  },
  checkWrap: {
    height: scaleWidth(18),
    alignItems: "center",
    justifyContent: "center",
  },
  progressLine: {
    flex: 1,
    width: 2,
    backgroundColor: "#BBF7D0",
    marginVertical: 2,
  },
  progressCopy: {
    flex: 1,
    minWidth: 0,
    paddingBottom: scaleHeight(14),
    paddingLeft: scaleWidth(8),
  },
  progressCopyLast: { paddingBottom: 0 },
  progressTitleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: scaleWidth(8),
  },
  progressLabel: {
    flex: 1,
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(13),
    color: INK,
  },
  progressAt: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(11),
    color: MUTED,
  },
  progressCaption: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: MUTED,
    marginTop: 2,
  },
});
