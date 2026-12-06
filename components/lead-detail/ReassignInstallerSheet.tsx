import { MaterialIcons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  mapHandoverRpcError,
  type EligibleHandoverInstaller,
} from "../../lib/installer/teamLeadHandover";
import {
  fetchEligibleHandoverInstallers,
  requestTeamLeadHandover,
} from "../../lib/installer/teamLeadHandoverService";
import {
  scaleFont,
  scaleHeight,
  scaleWidth,
} from "../../lib/utils/responsive";

const RED = "#E11900";
const INK = "#0F172A";
const MUTED = "#64748B";

type Props = {
  visible: boolean;
  leadId: string;
  onClose: () => void;
  onRequested: () => void;
};

export function ReassignInstallerSheet({
  visible,
  leadId,
  onClose,
  onRequested,
}: Props) {
  const [query, setQuery] = useState("");
  const [reason, setReason] = useState("");
  const [selected, setSelected] = useState<EligibleHandoverInstaller | null>(null);
  const [installers, setInstallers] = useState<EligibleHandoverInstaller[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      setQuery("");
      setReason("");
      setSelected(null);
      setError(null);
      return;
    }
    let cancelled = false;
    const handle = setTimeout(() => {
      setLoading(true);
      void fetchEligibleHandoverInstallers(leadId, query).then((res) => {
        if (cancelled) return;
        setLoading(false);
        if (res.error) {
          setError(mapHandoverRpcError(res.error).body);
          setInstallers([]);
          return;
        }
        setError(null);
        setInstallers(res.installers);
      });
    }, query ? 250 : 0);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [visible, leadId, query]);

  const confirmSend = () => {
    if (!selected) {
      Alert.alert("Choose an installer", "Select who should take over this lead.");
      return;
    }
    if (reason.trim().length < 3) {
      Alert.alert("Add a reason", "Explain why you are handing this lead over.");
      return;
    }
    Alert.alert(
      "Send handover?",
      `${selected.name} will be asked to accept before they become the handler.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Send request",
          onPress: () => {
            void (async () => {
              setSending(true);
              const result = await requestTeamLeadHandover({
                leadId,
                toInstallerId: selected.id,
                reason: reason.trim(),
              });
              setSending(false);
              if (result.error) {
                const mapped = mapHandoverRpcError(result.error);
                Alert.alert(mapped.title, mapped.body);
                return;
              }
              onRequested();
            })();
          },
        },
      ],
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <Text style={styles.title}>Reassign Installer</Text>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
            <MaterialIcons name="close" size={scaleWidth(22)} color={INK} />
          </Pressable>
        </View>
        <Text style={styles.sub}>
          The other installer must accept before ownership changes. Martin stays
          the originating agent.
        </Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search approved installers"
          placeholderTextColor="#94A3B8"
          style={styles.search}
          autoCorrect={false}
        />
        {loading ? (
          <ActivityIndicator color={RED} style={styles.spinner} />
        ) : (
          <FlatList
            data={installers}
            keyExtractor={(item) => item.id}
            style={styles.list}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <Text style={styles.empty}>No eligible installers found.</Text>
            }
            renderItem={({ item }) => {
              const on = selected?.id === item.id;
              return (
                <Pressable
                  style={[styles.row, on && styles.rowOn]}
                  onPress={() => setSelected(item)}
                >
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>
                      {(item.name.trim().charAt(0) || "I").toUpperCase()}
                    </Text>
                  </View>
                  <View style={styles.rowCopy}>
                    <Text style={styles.name}>{item.name}</Text>
                    <Text style={styles.coverage}>
                      {item.coverageLabel || item.town || "Approved installer"}
                    </Text>
                  </View>
                  {on ? (
                    <MaterialIcons name="check-circle" size={scaleWidth(18)} color={RED} />
                  ) : null}
                </Pressable>
              );
            }}
          />
        )}
        <TextInput
          value={reason}
          onChangeText={setReason}
          placeholder="Reason for reassignment"
          placeholderTextColor="#94A3B8"
          style={styles.reason}
          multiline
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable
          style={[styles.send, sending && styles.sendBusy]}
          onPress={confirmSend}
          disabled={sending}
          accessibilityRole="button"
          accessibilityLabel="Send handover request"
        >
          {sending ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.sendText}>Send handover request</Text>
          )}
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    paddingTop: scaleHeight(54),
    paddingHorizontal: scaleWidth(16),
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: scaleHeight(8),
  },
  title: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(18),
    color: INK,
  },
  sub: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: MUTED,
    marginBottom: scaleHeight(12),
  },
  search: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: scaleWidth(12),
    paddingHorizontal: scaleWidth(12),
    paddingVertical: scaleHeight(10),
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(14),
    color: INK,
    marginBottom: scaleHeight(8),
  },
  spinner: { marginVertical: scaleHeight(16) },
  list: { flexGrow: 0, maxHeight: scaleHeight(280) },
  empty: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: MUTED,
    paddingVertical: scaleHeight(16),
    textAlign: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(10),
    paddingVertical: scaleHeight(10),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  rowOn: { backgroundColor: "#FFF5F5" },
  avatar: {
    width: scaleWidth(32),
    height: scaleWidth(32),
    borderRadius: scaleWidth(16),
    backgroundColor: "#FEE2E2",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(13),
    color: RED,
  },
  rowCopy: { flex: 1 },
  name: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(14),
    color: INK,
  },
  coverage: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: MUTED,
  },
  reason: {
    marginTop: scaleHeight(12),
    minHeight: scaleHeight(80),
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: scaleWidth(12),
    paddingHorizontal: scaleWidth(12),
    paddingVertical: scaleHeight(10),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(14),
    color: INK,
    textAlignVertical: "top",
  },
  error: {
    marginTop: scaleHeight(8),
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(12),
    color: RED,
  },
  send: {
    marginTop: scaleHeight(16),
    marginBottom: scaleHeight(24),
    backgroundColor: RED,
    borderRadius: scaleWidth(12),
    minHeight: scaleHeight(48),
    alignItems: "center",
    justifyContent: "center",
  },
  sendBusy: { opacity: 0.7 },
  sendText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(15),
    color: "#FFFFFF",
  },
});
