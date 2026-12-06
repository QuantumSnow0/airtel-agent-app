import { MaterialIcons } from "@expo/vector-icons";
import { StyleSheet, Text, View, type TextStyle } from "react-native";
import {
  inboxLastOutgoingStatus,
  previewTeamChatBody,
  type TeamChatDeliveryStatus,
  type TeamChatInboxItem,
} from "../../lib/team-chat/teamChat";

const READ_COLOR = "#53BDEB";

export function teamChatStatusIconName(
  status: TeamChatDeliveryStatus,
): "schedule" | "done" | "done-all" | "error-outline" {
  if (status === "failed") return "error-outline";
  if (status === "sending") return "schedule";
  if (status === "sent") return "done";
  return "done-all";
}

export function teamChatStatusIconColor(
  status: TeamChatDeliveryStatus,
  onDark?: boolean,
): string {
  if (status === "failed") return onDark ? "#FECACA" : "#DC2626";
  if (status === "read") return onDark ? "#BFDBFE" : READ_COLOR;
  return onDark ? "rgba(255,255,255,0.85)" : "#94A3B8";
}

export function TeamChatStatusIcon({
  status,
  onDark,
  size = 14,
}: {
  status: TeamChatDeliveryStatus;
  onDark?: boolean;
  size?: number;
}) {
  return (
    <MaterialIcons
      name={teamChatStatusIconName(status)}
      size={size}
      color={teamChatStatusIconColor(status, onDark)}
    />
  );
}

export function TeamChatLastMessagePreview({
  item,
  viewerId,
  placeholder,
  textStyle,
}: {
  item: TeamChatInboxItem;
  viewerId: string | null;
  placeholder: string;
  textStyle: TextStyle;
}) {
  const status = inboxLastOutgoingStatus({ item, viewerId });
  return (
    <View style={styles.row}>
      {status ? <TeamChatStatusIcon status={status} size={14} /> : null}
      <Text style={[textStyle, styles.text]} numberOfLines={1}>
        {previewTeamChatBody(item.lastMessagePreview) || placeholder}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minWidth: 0,
  },
  text: { flex: 1, minWidth: 0 },
});
