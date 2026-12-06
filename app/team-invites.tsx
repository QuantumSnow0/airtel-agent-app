import { MaterialIcons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { subscribeToTeamInviteUiRefresh } from "../lib/dispatch/teamInviteBridge";
import {
  acceptTeamInvitationById,
  declineTeamInvitation,
  fetchIncomingTeamInvitations,
} from "../lib/installer/teamService";
import type { IncomingTeamInvitation } from "../lib/installer/teamTypes";
import {
  displayInvitationStatus,
  formatTeamInviteShortCodeInput,
  normalizeTeamInviteShortCode,
} from "../lib/installer/teamInviteLinks";
import { scaleFont, scaleHeight, scaleWidth } from "../lib/utils/responsive";

const RED = "#E11900";

export default function TeamInvitesInboxScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<IncomingTeamInvitation[]>([]);
  const [code, setCode] = useState("");
  const [actingId, setActingId] = useState<string | null>(null);

  const load = useCallback(async (soft?: boolean) => {
    if (!soft) setLoading(true);
    setError(null);
    try {
      const result = await fetchIncomingTeamInvitations();
      if (result.error) {
        setError(result.error);
        setItems([]);
        return;
      }
      setItems(result.invitations);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useEffect(() => {
    return subscribeToTeamInviteUiRefresh(() => {
      void load(true);
    });
  }, [load]);

  const pending = items.filter((i) => i.status === "pending" && !i.isExpired);
  const history = items.filter((i) => i.status !== "pending" || i.isExpired);

  const openDetails = (inv: IncomingTeamInvitation) => {
    router.push(`/team-invite/${inv.invitationId}` as any);
  };

  const onContinueCode = () => {
    const normalized = normalizeTeamInviteShortCode(code);
    if (!normalized) {
      setError("Enter a valid code such as WAM-7K4P9Q.");
      return;
    }
    router.push(`/team-invite?code=${encodeURIComponent(normalized)}` as any);
  };

  const act = async (
    inv: IncomingTeamInvitation,
    action: "accept" | "decline",
  ) => {
    setActingId(inv.invitationId);
    try {
      const result =
        action === "accept"
          ? await acceptTeamInvitationById(inv.invitationId)
          : await declineTeamInvitation(inv.invitationId);
      if (result.error) {
        setError(result.error);
        return;
      }
      if (action === "accept") {
        router.replace("/dashboard" as any);
        return;
      }
      await load(true);
    } finally {
      setActingId(null);
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + scaleHeight(12) }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <MaterialIcons name="arrow-back" size={scaleWidth(22)} color={RED} />
        </Pressable>
        <Text style={styles.title}>Invitations</Text>
        <View style={{ width: scaleWidth(22) }} />
      </View>

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: scaleWidth(20),
          paddingBottom: insets.bottom + scaleHeight(24),
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load(true);
            }}
            tintColor={RED}
          />
        }
        keyboardShouldPersistTaps="handled"
      >
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Text style={styles.section}>Pending invitations</Text>
        {loading ? (
          <ActivityIndicator color={RED} style={{ marginTop: scaleHeight(12) }} />
        ) : pending.length === 0 ? (
          <Text style={styles.emptyLine}>No invitations waiting for your response.</Text>
        ) : (
          pending.map((inv) => {
            const busy = actingId === inv.invitationId;
            return (
              <View key={inv.invitationId} style={styles.card}>
                <Pressable onPress={() => openDetails(inv)}>
                  <Text style={styles.rowTitle}>
                    {inv.installerName?.trim() || "Installer"}
                  </Text>
                  {inv.installerBusinessName ? (
                    <Text style={styles.rowMeta}>{inv.installerBusinessName}</Text>
                  ) : null}
                  <Text style={styles.rowMeta}>
                    {displayInvitationStatus(inv.status, inv.expiresAt)}
                    {" · "}
                    Invited {new Date(inv.createdAt).toLocaleDateString()}
                  </Text>
                </Pressable>
                <View style={styles.actions}>
                  <Pressable
                    style={styles.declineBtn}
                    disabled={busy}
                    onPress={() => void act(inv, "decline")}
                  >
                    <Text style={styles.declineText}>Decline</Text>
                  </Pressable>
                  <Pressable
                    style={styles.acceptBtn}
                    disabled={busy}
                    onPress={() => void act(inv, "accept")}
                  >
                    {busy ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.acceptText}>Accept</Text>
                    )}
                  </Pressable>
                </View>
              </View>
            );
          })
        )}

        <Text style={[styles.section, { marginTop: scaleHeight(22) }]}>
          Join with invitation code
        </Text>
        <Text style={styles.hint}>Example: WAM-7K4P9Q</Text>
        <TextInput
          style={styles.input}
          value={code}
          onChangeText={(v) => setCode(formatTeamInviteShortCodeInput(v))}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder="WAM-7K4P9Q"
          placeholderTextColor="#94A3B8"
        />
        <Pressable style={styles.continueBtn} onPress={onContinueCode}>
          <Text style={styles.continueText}>Continue</Text>
        </Pressable>

        <Text style={[styles.section, { marginTop: scaleHeight(22) }]}>
          Invitation history
        </Text>
        {history.length === 0 ? (
          <Text style={styles.emptyLine}>No previous invitations yet.</Text>
        ) : (
          history.map((inv) => (
            <View key={inv.invitationId} style={styles.historyRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>
                  {inv.installerName?.trim() || "Installer"}
                </Text>
                {inv.installerBusinessName ? (
                  <Text style={styles.rowMeta}>{inv.installerBusinessName}</Text>
                ) : null}
                <Text style={styles.rowMeta}>
                  {displayInvitationStatus(inv.status, inv.expiresAt)}
                  {" · "}
                  {new Date(inv.createdAt).toLocaleDateString()}
                </Text>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FFFFFF" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: scaleWidth(16),
    marginBottom: scaleHeight(8),
  },
  title: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(18),
    color: "#0F172A",
  },
  section: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(14),
    color: "#0F172A",
    marginBottom: scaleHeight(8),
  },
  hint: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#64748B",
    marginBottom: scaleHeight(8),
  },
  error: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#991B1B",
    marginBottom: scaleHeight(10),
  },
  emptyLine: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#64748B",
    marginBottom: scaleHeight(8),
  },
  card: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: scaleWidth(14),
    padding: scaleWidth(14),
    marginBottom: scaleHeight(10),
  },
  rowTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(14),
    color: "#0F172A",
  },
  rowMeta: {
    marginTop: scaleHeight(2),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#64748B",
  },
  actions: {
    flexDirection: "row",
    gap: scaleWidth(8),
    marginTop: scaleHeight(12),
  },
  declineBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: scaleWidth(12),
    paddingVertical: scaleHeight(12),
    alignItems: "center",
  },
  declineText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(14),
    color: "#0F172A",
  },
  acceptBtn: {
    flex: 1,
    backgroundColor: RED,
    borderRadius: scaleWidth(12),
    paddingVertical: scaleHeight(12),
    alignItems: "center",
  },
  acceptText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(14),
    color: "#FFFFFF",
  },
  input: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: scaleWidth(12),
    paddingHorizontal: scaleWidth(14),
    paddingVertical: scaleHeight(12),
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(16),
    letterSpacing: 1,
    color: "#0F172A",
    marginBottom: scaleHeight(10),
  },
  continueBtn: {
    backgroundColor: "#0F172A",
    borderRadius: scaleWidth(12),
    paddingVertical: scaleHeight(13),
    alignItems: "center",
  },
  continueText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(14),
    color: "#FFFFFF",
  },
  historyRow: {
    paddingVertical: scaleHeight(12),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
});
