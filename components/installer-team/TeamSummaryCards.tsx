import { MaterialIcons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";
import type { TeamDirectorySummary } from "../../lib/installer/teamTypes";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";

type Props = {
  summary: TeamDirectorySummary;
  loading?: boolean;
};

type CardTone = "purple" | "blue" | "green";

function Card({
  icon,
  iconColor,
  tone,
  value,
  label,
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  iconColor: string;
  tone: CardTone;
  value: string;
  label: string;
}) {
  return (
    <View style={[styles.card, styles[tone]]}>
      <MaterialIcons name={icon} size={scaleWidth(16)} color={iconColor} />
      <Text style={styles.value} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function TeamSummaryCards({ summary, loading }: Props) {
  const dash = loading ? "—" : null;
  return (
    <View style={styles.row}>
      <Card
        icon="groups"
        iconColor="#7C3AED"
        tone="purple"
        value={dash ?? String(summary.agentCount)}
        label="Agents"
      />
      <Card
        icon="layers"
        iconColor="#2563EB"
        tone="blue"
        value={dash ?? String(summary.agentLeads)}
        label="Agent Leads"
      />
      <Card
        icon="check-circle"
        iconColor="#16A34A"
        tone="green"
        value={dash ?? String(summary.installs)}
        label="Installs"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: scaleWidth(8),
    marginBottom: scaleHeight(14),
  },
  card: {
    flex: 1,
    borderRadius: scaleWidth(12),
    paddingTop: scaleHeight(10),
    paddingBottom: scaleHeight(10),
    paddingHorizontal: scaleWidth(10),
    borderWidth: 1,
    minHeight: scaleHeight(78),
  },
  purple: {
    backgroundColor: "#F5F3FF",
    borderColor: "#DDD6FE",
  },
  blue: {
    backgroundColor: "#EFF6FF",
    borderColor: "#BFDBFE",
  },
  green: {
    backgroundColor: "#F0FDF4",
    borderColor: "#BBF7D0",
  },
  value: {
    marginTop: scaleHeight(6),
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(20),
    lineHeight: scaleFont(24),
    color: "#0F172A",
  },
  label: {
    marginTop: scaleHeight(2),
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(11),
    color: "#64748B",
  },
});
