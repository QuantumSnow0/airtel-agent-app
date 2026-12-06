import { MaterialIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  WORK_ROLE_AGENT,
  WORK_ROLE_HEADING,
  WORK_ROLE_INSTALLER,
  type WorkRoleId,
} from "../../lib/auth/workRoleCopy";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";

export function WorkRoleOptions(input: {
  value: WorkRoleId | null;
  onChange: (id: WorkRoleId) => void;
  heading?: string;
}) {
  return (
    <View>
      {input.heading === "" ? null : (
        <Text style={styles.heading}>
          {input.heading ?? WORK_ROLE_HEADING}
        </Text>
      )}
      <RoleCard
        selected={input.value === "installer"}
        title={WORK_ROLE_INSTALLER.title}
        description={WORK_ROLE_INSTALLER.description}
        icon="home-repair-service"
        onPress={() => input.onChange("installer")}
      />
      <RoleCard
        selected={input.value === "agent"}
        title={WORK_ROLE_AGENT.title}
        description={WORK_ROLE_AGENT.description}
        icon="person-search"
        onPress={() => input.onChange("agent")}
      />
    </View>
  );
}

function RoleCard(input: {
  selected: boolean;
  title: string;
  description: string;
  icon: "home-repair-service" | "person-search";
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={input.onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: input.selected }}
      style={[styles.card, input.selected && styles.cardSelected]}
    >
      <View style={[styles.iconWrap, input.selected && styles.iconWrapSelected]}>
        <MaterialIcons
          name={input.icon}
          size={22}
          color={input.selected ? "#FFFFFF" : "#E11900"}
        />
      </View>
      <View style={styles.copy}>
        <Text style={styles.title}>{input.title}</Text>
        <Text style={styles.description}>{input.description}</Text>
      </View>
      <MaterialIcons
        name={input.selected ? "radio-button-checked" : "radio-button-unchecked"}
        size={22}
        color={input.selected ? "#E11900" : "#94A3B8"}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  heading: {
    fontSize: scaleFont(22),
    fontFamily: "Poppins_600SemiBold",
    color: "#0F172A",
    marginBottom: scaleHeight(16),
  },
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: scaleWidth(12),
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: scaleWidth(14),
    marginBottom: scaleHeight(12),
  },
  cardSelected: {
    borderColor: "#E11900",
    backgroundColor: "#FFF8F7",
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#FEE2E2",
    alignItems: "center",
    justifyContent: "center",
  },
  iconWrapSelected: {
    backgroundColor: "#E11900",
  },
  copy: {
    flex: 1,
  },
  title: {
    fontSize: scaleFont(16),
    fontFamily: "Inter_600SemiBold",
    color: "#0F172A",
    marginBottom: 4,
  },
  description: {
    fontSize: scaleFont(13),
    fontFamily: "Inter_400Regular",
    color: "#475569",
    lineHeight: scaleFont(18),
  },
});
