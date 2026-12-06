import { MaterialIcons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";

type StatValue = number | null;

type Props = {
  myLeads: StatValue;
  successfulInstalls: StatValue;
  pendingInstalls: StatValue;
  newLeads?: number;
};

function formatCount(value: StatValue): string {
  if (value == null) return "—";
  return String(value);
}

export function AgentStatCards({
  myLeads,
  successfulInstalls,
  pendingInstalls,
  newLeads = 0,
}: Props) {
  return (
    <View style={styles.row}>
      <View style={[styles.card, styles.red]}>
        <MaterialIcons name="layers" size={scaleWidth(16)} color="#E11900" />
        <Text style={styles.value}>{formatCount(myLeads)}</Text>
        <Text style={styles.label} numberOfLines={1}>
          My Leads
        </Text>
        {newLeads > 0 ? (
          <View style={styles.newBadge}>
            <Text style={styles.newBadgeText}>+{newLeads} new</Text>
          </View>
        ) : null}
      </View>

      <View style={[styles.card, styles.green]}>
        <MaterialIcons
          name="check-circle"
          size={scaleWidth(16)}
          color="#16A34A"
        />
        <Text style={styles.value}>{formatCount(successfulInstalls)}</Text>
        <Text style={styles.label} numberOfLines={1}>
          Successful Installs
        </Text>
        <Text style={styles.hint}>This month</Text>
      </View>

      <View style={[styles.card, styles.orange]}>
        <MaterialIcons
          name="calendar-today"
          size={scaleWidth(15)}
          color="#EA580C"
        />
        <Text style={styles.value}>{formatCount(pendingInstalls)}</Text>
        <Text style={styles.label} numberOfLines={1}>
          Pending Installs
        </Text>
        <Text style={styles.hint}>Awaiting installation</Text>
      </View>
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
    paddingHorizontal: scaleWidth(8),
    borderWidth: 1,
    minHeight: scaleHeight(96),
  },
  red: {
    backgroundColor: "#FFF5F5",
    borderColor: "#FECACA",
  },
  green: {
    backgroundColor: "#F0FDF4",
    borderColor: "#BBF7D0",
  },
  orange: {
    backgroundColor: "#FFF7ED",
    borderColor: "#FED7AA",
  },
  value: {
    marginTop: scaleHeight(6),
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(22),
    lineHeight: scaleFont(26),
    color: "#0F172A",
  },
  label: {
    marginTop: scaleHeight(2),
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(10),
    color: "#334155",
  },
  hint: {
    marginTop: scaleHeight(2),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(9),
    color: "#94A3B8",
  },
  newBadge: {
    marginTop: scaleHeight(6),
    alignSelf: "flex-start",
    backgroundColor: "#DCFCE7",
    borderRadius: scaleWidth(8),
    paddingHorizontal: scaleWidth(6),
    paddingVertical: scaleHeight(2),
  },
  newBadgeText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(9),
    color: "#15803D",
  },
});
