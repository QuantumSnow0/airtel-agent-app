import { StyleSheet, Text, View } from "react-native";
import type { LatestOperationalOutcome } from "../../lib/installer/leadOperationalStatus";
import {
  scaleFont,
  scaleHeight,
  scaleWidth,
} from "../../lib/utils/responsive";

const INK = "#0F172A";
const MUTED = "#64748B";

type Props = {
  outcome: LatestOperationalOutcome;
  updatedByLabel?: string | null;
};

export function OperationalOutcomeCard({
  outcome,
  updatedByLabel,
}: Props) {
  const rows = [...outcome.rows];
  if (updatedByLabel) {
    rows.push({ label: "Updated by", value: updatedByLabel });
  }
  if (rows.length === 0) return null;

  return (
    <View style={styles.card} accessibilityLabel="Latest operational status">
      <Text style={styles.title}>Latest status</Text>
      {rows.map((row) => {
        const prominent =
          row.label === "Reason" &&
          (outcome.status === "follow_up" || outcome.status === "unsuccessful");
        return (
          <View key={row.label} style={styles.row}>
            <Text style={styles.label}>{row.label}</Text>
            <Text
              style={[styles.value, prominent && styles.explanation]}
            >
              {row.value}
            </Text>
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
  title: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(13),
    color: INK,
    marginBottom: scaleHeight(8),
  },
  row: {
    marginBottom: scaleHeight(8),
  },
  label: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(11),
    color: MUTED,
    marginBottom: 2,
  },
  value: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: INK,
    lineHeight: scaleFont(18),
  },
  explanation: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(14),
  },
});
