import { MaterialIcons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AgentActivityScreen } from "../../components/agent-activity/AgentActivityScreen";
import { getWamTabBarOffset } from "../../components/WamTabBar";
import { getCachedAgentData } from "../../lib/cache/agentCache";
import {
  fetchAgentActivities,
  type HomeActivity,
  type HomeActivityKind,
} from "../../lib/services/homeActivitiesService";
import { supabase } from "../../lib/supabase";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";

const KIND_META: Record<
  HomeActivityKind,
  { icon: keyof typeof MaterialIcons.glyphMap; color: string; bg: string }
> = {
  payment: { icon: "payments", color: "#0F766E", bg: "#CCFBF1" },
  registration: { icon: "person-add", color: "#1D4ED8", bg: "#DBEAFE" },
  installation: { icon: "home-repair-service", color: "#B45309", bg: "#FEF3C7" },
  lead_accepted: { icon: "campaign", color: "#C2410C", bg: "#FFEDD5" },
  lead_kyc: { icon: "verified-user", color: "#0369A1", bg: "#E0F2FE" },
  lead_install: { icon: "check-circle", color: "#15803D", bg: "#DCFCE7" },
};

type ActivityFilter = "all" | "leads" | "onboards" | "installs";

const FILTERS: { id: ActivityFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "leads", label: "Leads" },
  { id: "onboards", label: "Onboards" },
  { id: "installs", label: "Installs" },
];

function matchesFilter(kind: HomeActivityKind, filter: ActivityFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "leads":
      return (
        kind === "lead_accepted" ||
        kind === "lead_kyc" ||
        kind === "lead_install"
      );
    case "onboards":
      return kind === "registration";
    case "installs":
      return kind === "installation" || kind === "lead_install";
    default:
      return true;
  }
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(d, today)) return "Today";
  if (sameDay(d, yesterday)) return "Yesterday";
  return d.toLocaleDateString("en-KE", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-KE", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function InstallerActivityScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [agentId, setAgentId] = useState<string | null>(null);
  const [items, setItems] = useState<HomeActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<ActivityFilter>("all");

  const resolveAgent = useCallback(async () => {
    const cached = await getCachedAgentData();
    if (cached?.id) {
      setAgentId(cached.id);
      return cached.id;
    }
    const {
      data: { user },
    } = await supabase.auth.getUser();
    setAgentId(user?.id ?? null);
    return user?.id ?? null;
  }, []);

  const load = useCallback(async (soft?: boolean) => {
    if (!soft) setLoading(true);
    try {
      const id = agentId ?? (await resolveAgent());
      if (!id) {
        setItems([]);
        return;
      }
      const next = await fetchAgentActivities(id);
      setItems(next);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [agentId, resolveAgent]);

  useEffect(() => {
    void load();
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      void load(true);
    }, [load]),
  );

  const filtered = useMemo(
    () => items.filter((item) => matchesFilter(item.kind, filter)),
    [items, filter],
  );

  const groups = useMemo(() => {
    const map = new Map<string, HomeActivity[]>();
    for (const item of filtered) {
      const key = dayLabel(item.at);
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [filtered]);

  const tabClearance = getWamTabBarOffset(insets.bottom);

  return (
    <View style={[styles.container, { paddingTop: insets.top + scaleHeight(8) }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Activity</Text>
        <Pressable onPress={() => router.navigate("/registrations" as any)}>
          <Text style={styles.link}>Records</Text>
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filters}
      >
        {FILTERS.map((f) => {
          const active = filter === f.id;
          return (
            <Pressable
              key={f.id}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setFilter(f.id)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {f.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: scaleWidth(16),
          paddingBottom: tabClearance + scaleHeight(16),
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load(true);
            }}
            tintColor="#E11900"
            colors={["#E11900"]}
          />
        }
      >
        {loading ? (
          <ActivityIndicator color="#E11900" style={{ marginTop: scaleHeight(32) }} />
        ) : groups.length === 0 ? (
          <View style={styles.empty}>
            <MaterialIcons name="history" size={scaleWidth(32)} color="#CBD5E1" />
            <Text style={styles.emptyTitle}>No activity yet</Text>
            <Text style={styles.emptySub}>
              Submitted leads and customer onboards will appear here.
            </Text>
          </View>
        ) : (
          groups.map(([day, rows]) => (
            <View key={day} style={styles.group}>
              <Text style={styles.day}>{day}</Text>
              {rows.map((row) => {
                const meta = KIND_META[row.kind];
                return (
                  <Pressable
                    key={row.id}
                    style={styles.row}
                    onPress={() => {
                      if (row.href) router.push(row.href as any);
                    }}
                  >
                    <View style={[styles.iconWrap, { backgroundColor: meta.bg }]}>
                      <MaterialIcons
                        name={meta.icon}
                        size={scaleWidth(18)}
                        color={meta.color}
                      />
                    </View>
                    <View style={styles.copy}>
                      <Text style={styles.rowTitle}>{row.title}</Text>
                      <Text style={styles.rowSub} numberOfLines={1}>
                        {row.subtitle}
                      </Text>
                    </View>
                    <Text style={styles.time}>{timeLabel(row.at)}</Text>
                  </Pressable>
                );
              })}
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: scaleWidth(16),
    marginBottom: scaleHeight(8),
  },
  title: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(22),
    color: "#0F172A",
  },
  link: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(13),
    color: "#E11900",
  },
  filters: {
    paddingHorizontal: scaleWidth(16),
    gap: scaleWidth(8),
    paddingBottom: scaleHeight(8),
  },
  chip: {
    paddingHorizontal: scaleWidth(12),
    paddingVertical: scaleHeight(6),
    borderRadius: scaleWidth(16),
    backgroundColor: "#F1F5F9",
  },
  chipActive: {
    backgroundColor: "#FEE2E2",
  },
  chipText: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(12),
    color: "#64748B",
  },
  chipTextActive: {
    color: "#E11900",
    fontFamily: "Inter_600SemiBold",
  },
  empty: {
    alignItems: "center",
    paddingTop: scaleHeight(48),
    paddingHorizontal: scaleWidth(24),
  },
  emptyTitle: {
    marginTop: scaleHeight(10),
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(15),
    color: "#334155",
  },
  emptySub: {
    marginTop: scaleHeight(4),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#94A3B8",
    textAlign: "center",
  },
  group: {
    marginBottom: scaleHeight(16),
  },
  day: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(12),
    color: "#94A3B8",
    marginBottom: scaleHeight(8),
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(10),
    paddingVertical: scaleHeight(10),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  iconWrap: {
    width: scaleWidth(36),
    height: scaleWidth(36),
    borderRadius: scaleWidth(18),
    alignItems: "center",
    justifyContent: "center",
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(14),
    color: "#0F172A",
  },
  rowSub: {
    marginTop: scaleHeight(1),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#64748B",
  },
  time: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(11),
    color: "#94A3B8",
  },
});

export default function ActivityScreen() {
  const [agentId, setAgentId] = useState<string | null>(null);
  const [isInstaller, setIsInstaller] = useState<boolean | null>(null);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      const cached = await getCachedAgentData();
      if (cached?.id && mounted) setAgentId(cached.id);
      if (cached?.is_installer != null && mounted) {
        setIsInstaller(!!cached.is_installer);
      }
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!mounted || !user) return;
      setAgentId(user.id);
      const { data } = await supabase
        .from("agents")
        .select("is_installer")
        .eq("id", user.id)
        .maybeSingle();
      if (mounted && typeof data?.is_installer === "boolean") {
        setIsInstaller(data.is_installer);
      } else if (mounted && cached?.is_installer == null) {
        setIsInstaller(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  if (isInstaller === null || !agentId) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: "#FFFFFF",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <ActivityIndicator color="#E11900" />
      </View>
    );
  }

  if (isInstaller) {
    return <InstallerActivityScreen />;
  }

  return <AgentActivityScreen agentId={agentId} />;
}
