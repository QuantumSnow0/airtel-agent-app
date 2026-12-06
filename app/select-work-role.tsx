import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Stack, useRouter } from "expo-router";
import { WorkRoleOptions } from "../components/auth/WorkRoleOptions";
import {
  fetchWorkRoleState,
  submitWorkRoleSelection,
} from "../lib/auth/workRole";
import type { WorkRoleId } from "../lib/auth/workRoleCopy";
import { getPostAuthHref } from "../lib/google-places/workingPlaceGate";
import { waitForSession } from "../lib/auth/googleAuth";
import { scaleFont, scaleHeight, scaleWidth } from "../lib/utils/responsive";

export default function SelectWorkRoleScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [role, setRole] = useState<WorkRoleId | null>(null);
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [mismatchHint, setMismatchHint] = useState(false);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => true);
      return () => sub.remove();
    }, []),
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const session = await waitForSession(2500);
      if (cancelled) return;
      if (!session?.user) {
        router.replace("/login" as any);
        return;
      }
      setUserId(session.user.id);
      const state = await fetchWorkRoleState(session.user.id);
      if (cancelled) return;
      if (!state.needsOnboarding || state.gate === "/awaiting-role-approval") {
        const href = await getPostAuthHref(session.user.id);
        router.replace(href as any);
        return;
      }
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const onContinue = async () => {
    if (!role || !userId || saving) return;
    setSaving(true);
    try {
      const result = await submitWorkRoleSelection({
        userId,
        isInstaller: role === "installer",
      });
      if (!result.ok) {
        Alert.alert("Could not save", result.error || "Please try again.");
        return;
      }
      if (result.matched === false) {
        setMismatchHint(true);
      }
      const href = await getPostAuthHref(userId);
      router.replace(href as any);
    } finally {
      setSaving(false);
    }
  };

  if (!ready) {
    return <View style={styles.root} />;
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 16) + 24 },
        ]}
      >
        <WorkRoleOptions value={role} onChange={setRole} />
        {mismatchHint ? (
          <Text style={styles.hint}>
            Your current approved role is unchanged. WAM Admin will review the
            requested change.
          </Text>
        ) : (
          <Text style={styles.hint}>
            Choose the option that matches your work. WAM Admin confirms
            account approval and the assigned role.
          </Text>
        )}
        <Pressable
          style={[styles.cta, (!role || saving) && styles.ctaOff]}
          onPress={() => void onContinue()}
          disabled={!role || saving}
        >
          {saving ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.ctaText}>Continue</Text>
          )}
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  content: {
    paddingHorizontal: scaleWidth(20),
    paddingTop: scaleHeight(24),
  },
  hint: {
    fontSize: scaleFont(13),
    fontFamily: "Inter_400Regular",
    color: "#64748B",
    lineHeight: scaleFont(18),
    marginTop: scaleHeight(4),
    marginBottom: scaleHeight(20),
  },
  cta: {
    backgroundColor: "#E11900",
    borderRadius: 12,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaOff: {
    opacity: 0.5,
  },
  ctaText: {
    color: "#FFFFFF",
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(16),
  },
});
