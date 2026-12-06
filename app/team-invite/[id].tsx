import { MaterialIcons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  acceptTeamInvitationById,
  declineTeamInvitation,
  fetchIncomingInvitationById,
} from "../../lib/installer/teamService";
import type { IncomingTeamInvitation } from "../../lib/installer/teamTypes";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";

const RED = "#E11900";

export default function TeamInviteDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const invitationId = typeof id === "string" ? id : Array.isArray(id) ? id[0] : "";
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invitation, setInvitation] = useState<IncomingTeamInvitation | null>(
    null,
  );

  const load = useCallback(async () => {
    if (!invitationId) {
      setError("Missing invitation.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await fetchIncomingInvitationById(invitationId);
      if (result.error || !result.invitation) {
        setError(result.error || "Invitation not found.");
        setInvitation(null);
        return;
      }
      setInvitation(result.invitation);
    } finally {
      setLoading(false);
    }
  }, [invitationId]);

  useEffect(() => {
    void load();
  }, [load]);

  const onAccept = () => {
    if (!invitation) return;
    Alert.alert(
      "Join this team?",
      "You’ll be assigned to this installer. Existing team memberships cannot be transferred by invite.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Accept",
          onPress: () => {
            void (async () => {
              setActing(true);
              try {
                const { error: acceptError } = await acceptTeamInvitationById(
                  invitation.invitationId,
                );
                if (acceptError) {
                  Alert.alert("Could not accept", acceptError);
                  return;
                }
                Alert.alert("Joined team", "You’re now on the installer’s team.", [
                  { text: "OK", onPress: () => router.replace("/dashboard" as any) },
                ]);
              } finally {
                setActing(false);
              }
            })();
          },
        },
      ],
    );
  };

  const onDecline = () => {
    if (!invitation) return;
    Alert.alert("Decline invitation?", "The installer will need to invite you again.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Decline",
        style: "destructive",
        onPress: () => {
          void (async () => {
            setActing(true);
            try {
              const { error: declineError } = await declineTeamInvitation(
                invitation.invitationId,
              );
              if (declineError) {
                Alert.alert("Could not decline", declineError);
                return;
              }
              Alert.alert("Declined", "Invitation declined.", [
                { text: "OK", onPress: () => router.back() },
              ]);
            } finally {
              setActing(false);
            }
          })();
        },
      },
    ]);
  };

  const statusLabel = (() => {
    if (!invitation) return "";
    if (invitation.isExpired || invitation.status === "expired") return "Expired";
    if (invitation.status === "accepted") return "Accepted";
    if (invitation.status === "revoked") return "Revoked";
    if (invitation.status === "declined") return "Declined";
    return "Pending";
  })();

  const canAct =
    invitation?.status === "pending" && !invitation.isExpired && !acting;

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: insets.top + scaleHeight(16),
          paddingBottom: insets.bottom + scaleHeight(16),
        },
      ]}
    >
      <Pressable onPress={() => router.back()} style={styles.back}>
        <MaterialIcons name="arrow-back" size={scaleWidth(22)} color={RED} />
        <Text style={styles.backText}>Back</Text>
      </Pressable>

      <Text style={styles.title}>Team invitation</Text>

      {loading ? (
        <ActivityIndicator color={RED} style={{ marginTop: scaleHeight(24) }} />
      ) : error || !invitation ? (
        <View style={styles.card}>
          <Text style={styles.errorTitle}>{error || "Unavailable"}</Text>
          <Text style={styles.sub}>
            This invitation may be expired, revoked, already handled, or not meant
            for your account.
          </Text>
        </View>
      ) : (
        <>
          <View style={styles.card}>
            <Text style={styles.label}>From</Text>
            <Text style={styles.value}>
              {invitation.installerName?.trim() || "Installer"}
            </Text>
            {invitation.installerBusinessName ? (
              <>
                <Text style={[styles.label, { marginTop: scaleHeight(12) }]}>
                  Business
                </Text>
                <Text style={styles.value}>{invitation.installerBusinessName}</Text>
              </>
            ) : null}
            <Text style={[styles.label, { marginTop: scaleHeight(12) }]}>Status</Text>
            <Text style={styles.value}>{statusLabel}</Text>
            <Text style={[styles.label, { marginTop: scaleHeight(12) }]}>Expires</Text>
            <Text style={styles.value}>
              {new Date(invitation.expiresAt).toLocaleString()}
            </Text>
          </View>

          {canAct ? (
            <View style={styles.actions}>
              <Pressable style={styles.declineBtn} onPress={onDecline} disabled={acting}>
                <Text style={styles.declineText}>Decline</Text>
              </Pressable>
              <Pressable style={styles.acceptBtn} onPress={onAccept} disabled={acting}>
                {acting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.acceptText}>Accept</Text>
                )}
              </Pressable>
            </View>
          ) : (
            <Text style={styles.sub}>
              No further action is available for this invitation.
            </Text>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: scaleWidth(20),
  },
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(4),
    marginBottom: scaleHeight(16),
  },
  backText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(14),
    color: RED,
  },
  title: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(24),
    color: "#0F172A",
    marginBottom: scaleHeight(16),
  },
  card: {
    borderWidth: 1,
    borderColor: "#EEF2F7",
    borderRadius: scaleWidth(14),
    padding: scaleWidth(16),
    marginBottom: scaleHeight(16),
  },
  label: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(12),
    color: "#94A3B8",
  },
  value: {
    marginTop: scaleHeight(2),
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(16),
    color: "#0F172A",
  },
  sub: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#64748B",
    lineHeight: scaleFont(19),
  },
  errorTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(15),
    color: "#991B1B",
    marginBottom: scaleHeight(6),
  },
  actions: {
    flexDirection: "row",
    gap: scaleWidth(10),
  },
  declineBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: scaleWidth(12),
    paddingVertical: scaleHeight(14),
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
    paddingVertical: scaleHeight(14),
    alignItems: "center",
  },
  acceptText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(14),
    color: "#FFFFFF",
  },
});
