import { MaterialIcons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { Stack, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  fetchWorkRoleState,
  waitingExperienceCopy,
} from "../lib/auth/workRole";
import { waitForSession } from "../lib/auth/googleAuth";
import { getPostAuthHref } from "../lib/google-places/workingPlaceGate";
import { supabase } from "../lib/supabase";
import { clearAgentDataCache } from "../lib/cache/agentCache";
import { scaleFont, scaleHeight, scaleWidth } from "../lib/utils/responsive";

export default function AwaitingRoleApprovalScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [ready, setReady] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [heading, setHeading] = useState("Your role is awaiting approval");
  const [message, setMessage] = useState("");
  const [roleLabel, setRoleLabel] = useState("—");
  const [accountPending, setAccountPending] = useState(false);

  const refresh = useCallback(async () => {
    const session = await waitForSession(2500);
    if (!session?.user) {
      router.replace("/login" as any);
      return;
    }
    const state = await fetchWorkRoleState(session.user.id);
    const href = await getPostAuthHref(session.user.id);
    if (href !== "/awaiting-role-approval") {
      await clearAgentDataCache();
      router.replace(href as any);
      return;
    }
    const copy = waitingExperienceCopy(state.row);
    setHeading(copy.heading);
    setMessage(copy.message);
    setRoleLabel(copy.roleLabel);
    setAccountPending(state.row?.status === "pending");
    setReady(true);
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => true);
      return () => sub.remove();
    }, []),
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const appSub = AppState.addEventListener("change", (next) => {
      if (next === "active") void refresh();
    });
    return () => appSub.remove();
  }, [refresh]);

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;
    void (async () => {
      const session = await waitForSession(2500);
      if (cancelled || !session?.user) return;
      channel = supabase
        .channel(`work-role-wait:${session.user.id}`)
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "agents",
            filter: `id=eq.${session.user.id}`,
          },
          () => {
            void refresh();
          },
        )
        .subscribe();
    })();
    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [refresh]);

  const onLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await clearAgentDataCache();
      await supabase.auth.signOut();
      router.replace("/login" as any);
    } finally {
      setLoggingOut(false);
    }
  };

  if (!ready) {
    return <View style={styles.root} />;
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top + scaleHeight(24) }]}>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <View style={styles.body}>
        <View style={styles.iconWrap}>
          <MaterialIcons name="hourglass-top" size={36} color="#B45309" />
        </View>
        <Text style={styles.heading}>{heading}</Text>
        <Text style={styles.message}>{message}</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Submitted role</Text>
            <Text style={styles.rowValue}>{roleLabel}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Status</Text>
            <View style={styles.chip}>
              <Text style={styles.chipText}>Awaiting Admin approval</Text>
            </View>
          </View>
          {accountPending ? (
            <>
              <View style={styles.divider} />
              <View style={styles.row}>
                <Text style={styles.rowLabel}>Account</Text>
                <Text style={styles.rowValue}>Pending registration</Text>
              </View>
            </>
          ) : null}
        </View>
        <Text style={styles.footnote}>
          You can close the app. After WAM Admin approves, open WAM Apps again
          to continue.
        </Text>
      </View>
      <Pressable
        style={[styles.logout, { marginBottom: Math.max(insets.bottom, 16) + 8 }]}
        onPress={() => void onLogout()}
        disabled={loggingOut}
      >
        {loggingOut ? (
          <ActivityIndicator color="#E11900" />
        ) : (
          <Text style={styles.logoutText}>Log out</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: scaleWidth(24),
  },
  body: {
    flex: 1,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#FFFBEB",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: scaleHeight(20),
  },
  heading: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: scaleFont(22),
    color: "#0F172A",
    marginBottom: scaleHeight(10),
  },
  message: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(15),
    lineHeight: scaleFont(22),
    color: "#475569",
    marginBottom: scaleHeight(24),
  },
  card: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: scaleWidth(16),
    paddingVertical: scaleHeight(12),
    backgroundColor: "#F8FAFC",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: scaleHeight(8),
  },
  rowLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#64748B",
  },
  rowValue: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(14),
    color: "#0F172A",
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#E2E8F0",
  },
  chip: {
    backgroundColor: "#FEF3C7",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(12),
    color: "#B45309",
  },
  footnote: {
    marginTop: scaleHeight(20),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    lineHeight: scaleFont(18),
    color: "#94A3B8",
  },
  logout: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E11900",
    alignItems: "center",
    justifyContent: "center",
  },
  logoutText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(16),
    color: "#E11900",
  },
});
