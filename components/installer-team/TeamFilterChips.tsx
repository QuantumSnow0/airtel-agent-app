import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { TeamDirectoryFilter, TeamDirectorySummary } from "../../lib/installer/teamTypes";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";

const RED = "#E11900";

type Props = {
  filter: TeamDirectoryFilter;
  summary: TeamDirectorySummary;
  onChange: (next: TeamDirectoryFilter) => void;
};

const CHIPS: { key: TeamDirectoryFilter; label: string; countKey: keyof TeamDirectorySummary }[] = [
  { key: "all", label: "All", countKey: "agentCount" },
  { key: "active", label: "Active", countKey: "activeCount" },
  { key: "inactive", label: "Inactive", countKey: "inactiveCount" },
  { key: "pending", label: "Pending", countKey: "pendingCount" },
];

export function TeamFilterChips({ filter, summary, onChange }: Props) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    >
      {CHIPS.map((chip) => {
        const selected = filter === chip.key;
        const count = summary[chip.countKey];
        return (
          <Pressable
            key={chip.key}
            onPress={() => onChange(chip.key)}
            style={[styles.chip, selected && styles.chipOn]}
            accessibilityRole="button"
            accessibilityState={{ selected }}
          >
            <Text style={[styles.chipText, selected && styles.chipTextOn]}>
              {chip.label} ({count})
            </Text>
          </Pressable>
        );
      })}
      <View style={{ width: scaleWidth(4) }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: scaleWidth(8),
    paddingBottom: scaleHeight(12),
  },
  chip: {
    borderRadius: scaleWidth(18),
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: scaleWidth(14),
    paddingVertical: scaleHeight(8),
  },
  chipOn: {
    backgroundColor: RED,
    borderColor: RED,
  },
  chipText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(12),
    color: "#334155",
  },
  chipTextOn: {
    color: "#FFFFFF",
  },
});
