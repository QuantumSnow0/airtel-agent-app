import { MaterialIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";
import type { InstallerActivityItem } from "./types";

type Props = {
  items: InstallerActivityItem[];
  onViewAll: () => void;
  onItemPress: (item: InstallerActivityItem) => void;
};

function iconFor(
  kind: InstallerActivityItem["kind"],
): {
  name: keyof typeof MaterialIcons.glyphMap;
  color: string;
  bg: string;
} {
  switch (kind) {
    case "installation":
      return { name: "check-circle", color: "#16A34A", bg: "#DCFCE7" };
    case "lead":
      return { name: "person-add", color: "#7C3AED", bg: "#EDE9FE" };
    case "scheduled":
      return { name: "event", color: "#EA580C", bg: "#FFEDD5" };
    case "registration":
      return { name: "how-to-reg", color: "#E11900", bg: "#FEE2E2" };
    default:
      return { name: "notifications", color: "#64748B", bg: "#F1F5F9" };
  }
}

export function RecentActivityList({
  items,
  onViewAll,
  onItemPress,
}: Props) {
  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text style={styles.title}>Recent Activity</Text>
        <Pressable
          onPress={onViewAll}
          style={styles.viewAll}
          accessibilityRole="button"
          accessibilityLabel="View all activity"
        >
          <Text style={styles.viewAllText}>View All</Text>
          <MaterialIcons
            name="arrow-forward"
            size={scaleWidth(14)}
            color="#E11900"
          />
        </Pressable>
      </View>

      {items.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No recent activity</Text>
          <Text style={styles.emptySub}>
            Your latest leads and installations will show up here.
          </Text>
        </View>
      ) : (
        items.slice(0, 3).map((item) => {
          const icon = iconFor(item.kind);
          return (
            <Pressable
              key={item.id}
              style={styles.row}
              onPress={() => onItemPress(item)}
              accessibilityRole="button"
            >
              <View style={[styles.iconWrap, { backgroundColor: icon.bg }]}>
                <MaterialIcons
                  name={icon.name}
                  size={scaleWidth(18)}
                  color={icon.color}
                />
              </View>
              <View style={styles.copy}>
                <Text style={styles.itemTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.itemSub} numberOfLines={1}>
                  {item.subtitle}
                </Text>
              </View>
              <Text style={styles.time}>{item.atLabel}</Text>
            </Pressable>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginBottom: scaleHeight(4),
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: scaleHeight(8),
  },
  title: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(15),
    color: "#0F172A",
  },
  viewAll: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(2),
  },
  viewAllText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(12),
    color: "#E11900",
  },
  empty: {
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(12),
    paddingVertical: scaleHeight(12),
    paddingHorizontal: scaleWidth(14),
    borderWidth: 1,
    borderColor: "#EEF2F7",
  },
  emptyTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(12),
    color: "#475569",
  },
  emptySub: {
    marginTop: scaleHeight(3),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(11),
    color: "#94A3B8",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(12),
    paddingVertical: scaleHeight(10),
    paddingHorizontal: scaleWidth(10),
    marginBottom: scaleHeight(6),
    borderWidth: 1,
    borderColor: "#EEF2F7",
  },
  iconWrap: {
    width: scaleWidth(32),
    height: scaleWidth(32),
    borderRadius: scaleWidth(16),
    alignItems: "center",
    justifyContent: "center",
    marginRight: scaleWidth(9),
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  itemTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(13),
    color: "#0F172A",
  },
  itemSub: {
    marginTop: scaleHeight(1),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(11),
    color: "#64748B",
  },
  time: {
    marginLeft: scaleWidth(8),
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(11),
    color: "#94A3B8",
    flexShrink: 0,
  },
});
