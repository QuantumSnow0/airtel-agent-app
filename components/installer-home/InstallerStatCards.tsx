import { MaterialIcons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";

type StatValue = number | null;

type Props = {
  myLeads: StatValue;
  agentLeads: StatValue;
  installed: StatValue;
};

function formatCount(value: StatValue): string {
  if (value == null) return "—";
  return String(value);
}

type CardProps = {
  icon: keyof typeof MaterialIcons.glyphMap;
  iconColor: string;
  value: StatValue;
  label: string;
  unavailable?: boolean;
  tone: "red" | "purple" | "green";
};

function StatCard({
  icon,
  iconColor,
  value,
  label,
  unavailable,
  tone,
}: CardProps) {
  return (
    <View style={[styles.card, styles[tone]]}>
      <View style={styles.topRow}>
        <MaterialIcons name={icon} size={scaleWidth(15)} color={iconColor} />
        {unavailable ? <Text style={styles.soon}>Soon</Text> : null}
      </View>
      <Text style={styles.value}>{formatCount(value)}</Text>
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function InstallerStatCards({
  myLeads,
  agentLeads,
  installed,
}: Props) {
  return (
    <View style={styles.row}>
      <StatCard
        icon="person"
        iconColor="#E11900"
        value={myLeads}
        label="My Leads"
        unavailable={myLeads == null}
        tone="red"
      />
      <StatCard
        icon="groups"
        iconColor="#7C3AED"
        value={agentLeads}
        label="Agent Leads"
        unavailable={agentLeads == null}
        tone="purple"
      />
      <StatCard
        icon="check-circle"
        iconColor="#16A34A"
        value={installed}
        label="Installed"
        tone="green"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: scaleWidth(8),
    marginBottom: scaleHeight(12),
  },
  card: {
    flex: 1,
    borderRadius: scaleWidth(12),
    paddingTop: scaleHeight(8),
    paddingBottom: scaleHeight(9),
    paddingHorizontal: scaleWidth(8),
    borderWidth: 1,
    minHeight: scaleHeight(72),
  },
  red: {
    backgroundColor: "#FFF5F5",
    borderColor: "#FECACA",
  },
  purple: {
    backgroundColor: "#F5F3FF",
    borderColor: "#DDD6FE",
  },
  green: {
    backgroundColor: "#F0FDF4",
    borderColor: "#BBF7D0",
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: scaleHeight(16),
  },
  value: {
    marginTop: scaleHeight(4),
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(20),
    lineHeight: scaleFont(24),
    color: "#0F172A",
  },
  label: {
    marginTop: scaleHeight(1),
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(10),
    color: "#64748B",
  },
  soon: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(9),
    color: "#94A3B8",
  },
});
