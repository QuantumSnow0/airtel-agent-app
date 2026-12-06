import { MaterialIcons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  acceptTeamInvitation,
  acceptTeamInvitationByCode,
  declineTeamInvitationByCode,
  previewTeamInvitationByCode,
} from "../lib/installer/teamService";
import type { IncomingTeamInvitation } from "../lib/installer/teamTypes";
import {
  displayInvitationStatus,
  formatTeamInviteShortCodeInput,
  normalizeTeamInviteShortCode,
} from "../lib/installer/teamInviteLinks";
import { stashPendingTeamInvite } from "../lib/installer/pendingTeamInvite";
import { supabase } from "../lib/supabase";
import { scaleFont, scaleHeight, scaleWidth } from "../lib/utils/responsive";

const RED = "#E11900";

export default function TeamInviteAcceptScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string; code?: string }>();
  const paramToken =
    typeof params.token === "string"
      ? params.token
      : Array.isArray(params.token)
        ? params.token[0]
        : "";
  const paramCode =
    typeof params.code === "string"
      ? params.code
      : Array.isArray(params.code)
        ? params.code[0]
        : "";

  const [code, setCode] = useState(
    formatTeamInviteShortCodeInput(paramCode || ""),
  );
  const [preview, setPreview] = useState<IncomingTeamInvitation | null>(null);
  const [loading, setLoading] = useState(false);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (paramCode) setCode(formatTeamInviteShortCodeInput(paramCode));
  }, [paramCode]);

  useEffect(() => {
    const normalized = normalizeTeamInviteShortCode(paramCode);
    if (!normalized && !paramToken) return;
    void (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        await stashPendingTeamInvite({
          code: normalized ?? undefined,
          token: paramToken || undefined,
        });
        Alert.alert(
          "Sign in required",
          "Log in or register as an agent, then you’ll return to this invitation.",
        );
        router.replace("/login" as any);
        return;
      }
      if (!normalized) return;
      setLoading(true);
      setError(null);
      const result = await previewTeamInvitationByCode(normalized);
      setPreview(result.invitation);
      setError(result.error);
      setLoading(false);
    })();
  }, [paramCode, paramToken, router]);

  const onContinue = async () => {
    const normalized = normalizeTeamInviteShortCode(code);
    if (!normalized) {
      setError("Enter a valid code such as WAM-7K4P9Q.");
      return;
    }
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      await stashPendingTeamInvite({ code: normalized });
      router.replace("/login" as any);
      return;
    }
    setLoading(true);
    setError(null);
    const result = await previewTeamInvitationByCode(normalized);
    setPreview(result.invitation);
    setError(result.error);
    setLoading(false);
  };

  const onAccept = async () => {
    const normalized = normalizeTeamInviteShortCode(preview?.shortCode || code);
    setActing(true);
    try {
      const result = normalized
        ? await acceptTeamInvitationByCode(normalized)
        : await acceptTeamInvitation(paramToken);
      if (result.error) {
        Alert.alert("Could not accept", result.error);
        return;
      }
      Alert.alert("Joined team", "You’re now on the installer’s team.", [
        { text: "OK", onPress: () => router.replace("/dashboard" as any) },
      ]);
    } finally {
      setActing(false);
    }
  };

  const onDecline = async () => {
    const normalized = normalizeTeamInviteShortCode(preview?.shortCode || code);
    if (!normalized) return;
    setActing(true);
    try {
      const { error: declineError } = await declineTeamInvitationByCode(normalized);
      if (declineError) {
        Alert.alert("Could not decline", declineError);
        return;
      }
      Alert.alert("Declined", "Invitation declined.", [
        { text: "OK", onPress: () => router.replace("/team-invites" as any) },
      ]);
    } finally {
      setActing(false);
    }
  };

  const canAct = preview?.canAccept === true && !acting;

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
      <Text style={styles.sub}>
        Review the installer details, then accept or decline. Opening a link never
        joins a team automatically.
      </Text>

      {!preview ? (
        <>
          <Text style={styles.label}>Invitation code</Text>
          <TextInput
            style={styles.input}
            value={code}
            onChangeText={(v) => setCode(formatTeamInviteShortCodeInput(v))}
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder="WAM-7K4P9Q"
            placeholderTextColor="#94A3B8"
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable
            style={[styles.cta, loading && { opacity: 0.7 }]}
            onPress={() => void onContinue()}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.ctaText}>Continue</Text>
            )}
          </Pressable>
        </>
      ) : (
        <>
          <View style={styles.card}>
            <Text style={styles.label}>Installer</Text>
            <Text style={styles.value}>
              {preview.installerName?.trim() || "Installer"}
            </Text>
            {preview.installerBusinessName ? (
              <>
                <Text style={[styles.label, { marginTop: scaleHeight(12) }]}>
                  Business
                </Text>
                <Text style={styles.value}>{preview.installerBusinessName}</Text>
              </>
            ) : null}
            <Text style={[styles.label, { marginTop: scaleHeight(12) }]}>Status</Text>
            <Text style={styles.value}>
              {displayInvitationStatus(preview.status, preview.expiresAt)}
            </Text>
            <Text style={[styles.label, { marginTop: scaleHeight(12) }]}>Expires</Text>
            <Text style={styles.value}>
              {preview.expiresAt
                ? new Date(preview.expiresAt).toLocaleString()
                : "—"}
            </Text>
            {preview.statusMessage ? (
              <Text style={[styles.sub, { marginTop: scaleHeight(10), marginBottom: 0 }]}>
                {preview.statusMessage}
              </Text>
            ) : null}
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {canAct ? (
            <View style={styles.actions}>
              <Pressable style={styles.declineBtn} onPress={() => void onDecline()}>
                <Text style={styles.declineText}>Decline</Text>
              </Pressable>
              <Pressable style={styles.acceptBtn} onPress={() => void onAccept()}>
                {acting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.acceptText}>Accept</Text>
                )}
              </Pressable>
            </View>
          ) : (
            <Text style={styles.sub}>No further action is available for this invitation.</Text>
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
  },
  sub: {
    marginTop: scaleHeight(6),
    marginBottom: scaleHeight(20),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(14),
    color: "#64748B",
    lineHeight: scaleFont(20),
  },
  label: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(12),
    color: "#475569",
    marginBottom: scaleHeight(6),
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
    marginBottom: scaleHeight(16),
  },
  cta: {
    backgroundColor: RED,
    borderRadius: scaleWidth(12),
    paddingVertical: scaleHeight(14),
    alignItems: "center",
  },
  ctaText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(14),
    color: "#FFFFFF",
  },
  card: {
    borderWidth: 1,
    borderColor: "#EEF2F7",
    borderRadius: scaleWidth(14),
    padding: scaleWidth(16),
    marginBottom: scaleHeight(16),
  },
  value: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(16),
    color: "#0F172A",
  },
  error: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#991B1B",
    marginBottom: scaleHeight(12),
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
