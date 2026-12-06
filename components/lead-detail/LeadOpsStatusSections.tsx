import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import {
  issueStatusLabel,
  reassignmentStatusLabel,
  reporterRoleLabel,
  type LeadIssueReport,
  type LeadReassignmentRequest,
} from "../../lib/installer/leadOpsReports";
import { formatOperationalDateTimeLong } from "../../lib/installer/leadOperationalStatus";
import {
  scaleFont,
  scaleHeight,
  scaleWidth,
} from "../../lib/utils/responsive";

const INK = "#0F172A";
const MUTED = "#64748B";

export function ReassignmentRequestCard({
  request,
  canWithdraw,
  onWithdraw,
  highlight,
}: {
  request: LeadReassignmentRequest;
  canWithdraw?: boolean;
  onWithdraw?: () => void;
  highlight?: boolean;
}) {
  const when = formatOperationalDateTimeLong(request.createdAt);
  return (
    <View
      style={[styles.card, highlight && styles.cardHighlight]}
      accessibilityLabel="Reassignment requested"
    >
      <Text style={styles.title}>
        {request.requestedByName
          ? `Reassignment requested by ${request.requestedByName}`
          : "Reassignment requested"}
      </Text>
      <Text style={styles.badge}>{reassignmentStatusLabel(request.status)}</Text>
      <Text style={styles.rowLabel}>Reason</Text>
      <Text style={styles.rowValue}>{request.reasonLabel}</Text>
      {request.notes ? (
        <>
          <Text style={styles.rowLabel}>Notes</Text>
          <Text style={styles.rowValue}>{request.notes}</Text>
        </>
      ) : null}
      {when ? (
        <>
          <Text style={styles.rowLabel}>Submitted</Text>
          <Text style={styles.rowValue}>{when}</Text>
        </>
      ) : null}
      {canWithdraw && onWithdraw ? (
        <TouchableOpacity onPress={onWithdraw} accessibilityRole="button">
          <Text style={styles.withdraw}>Withdraw request</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

export function IssueReportsCard({
  reports,
  focusedReportId,
}: {
  reports: LeadIssueReport[];
  focusedReportId?: string | null;
}) {
  if (!reports.length) return null;
  return (
    <View style={styles.card} accessibilityLabel="Reported issues">
      <Text style={styles.title}>Reported issues</Text>
      {reports.map((report) => {
        const when = formatOperationalDateTimeLong(report.createdAt);
        const who = report.reporterName
          ? `${reporterRoleLabel(report.reporterRole)} · ${report.reporterName}`
          : reporterRoleLabel(report.reporterRole);
        const focused = Boolean(focusedReportId && report.id === focusedReportId);
        return (
          <View
            key={report.id}
            style={[styles.issue, focused && styles.issueFocused]}
          >
            <View style={styles.issueHead}>
              <Text style={styles.rowValue}>{report.categoryLabel}</Text>
              <Text style={styles.status}>{issueStatusLabel(report.status)}</Text>
            </View>
            {report.description ? (
              <Text style={styles.body}>{report.description}</Text>
            ) : null}
            <Text style={styles.meta}>Reported by {who}</Text>
            {when ? <Text style={styles.meta}>{when}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(16),
    padding: scaleWidth(14),
    marginBottom: scaleHeight(12),
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  cardHighlight: {
    borderColor: "#C4B5FD",
    backgroundColor: "#FAF8FF",
  },
  issueFocused: {
    backgroundColor: "#F0F9FF",
    marginHorizontal: scaleWidth(-8),
    paddingHorizontal: scaleWidth(8),
    borderRadius: scaleWidth(10),
  },
  title: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(13),
    color: INK,
    marginBottom: scaleHeight(6),
  },
  badge: {
    alignSelf: "flex-start",
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(11),
    color: "#7C3AED",
    backgroundColor: "#F5F3FF",
    borderRadius: scaleWidth(8),
    paddingHorizontal: scaleWidth(8),
    paddingVertical: scaleHeight(3),
    marginBottom: scaleHeight(8),
    overflow: "hidden",
  },
  rowLabel: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(11),
    color: MUTED,
    marginTop: scaleHeight(4),
  },
  rowValue: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(13),
    color: INK,
  },
  body: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: INK,
    marginTop: scaleHeight(4),
    lineHeight: scaleFont(18),
  },
  meta: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(11),
    color: MUTED,
    marginTop: 2,
  },
  withdraw: {
    marginTop: scaleHeight(10),
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(13),
    color: "#7C3AED",
  },
  issue: {
    paddingTop: scaleHeight(8),
    marginTop: scaleHeight(8),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
  },
  issueHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: scaleWidth(8),
  },
  status: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(11),
    color: "#0369A1",
  },
});
