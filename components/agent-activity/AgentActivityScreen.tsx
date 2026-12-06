import { MaterialIcons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  activityEventHref,
  activityTimeLabel,
  filterAgentActivity,
  groupAgentActivity,
  isAgentActivityUnread,
  type AgentActivityCategory,
  type AgentActivityEvent,
  type AgentActivityKind,
} from "../../lib/installer/agentActivity";
import {
  loadAgentActivityReads,
  markAgentActivityRead,
} from "../../lib/installer/agentActivityRead";
import {
  fetchAgentActivityFeed,
  markActivityNotificationRead,
} from "../../lib/installer/agentActivityService";
import { supabase } from "../../lib/supabase";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";
import { getWamTabBarOffset } from "../WamTabBar";

const FILTERS: {
  id: AgentActivityCategory;
  label: string;
  icon?: keyof typeof MaterialIcons.glyphMap;
}[] = [
  { id: "all", label: "All" },
  { id: "leads", label: "Leads", icon: "person-outline" },
  { id: "installations", label: "Installations", icon: "build" },
  { id: "team", label: "Team", icon: "groups" },
  { id: "other", label: "Other", icon: "event" },
];

const KIND_VISUAL: Record<
  AgentActivityKind,
  { icon: keyof typeof MaterialIcons.glyphMap; color: string; bg: string }
> = {
  lead_submitted: { icon: "person-add", color: "#2563EB", bg: "#DBEAFE" },
  installer_assigned: { icon: "person-outline", color: "#D97706", bg: "#FEF3C7" },
  installer_reassigned: { icon: "swap-horiz", color: "#7C3AED", bg: "#EDE9FE" },
  customer_contacted: { icon: "phone", color: "#16A34A", bg: "#DCFCE7" },
  install_verified: { icon: "check-circle", color: "#16A34A", bg: "#DCFCE7" },
  team_invitation: { icon: "group-add", color: "#E11900", bg: "#FEE2E2" },
  team_joined: { icon: "groups", color: "#7C3AED", bg: "#EDE9FE" },
  team_left: { icon: "groups", color: "#64748B", bg: "#F1F5F9" },
  payout: { icon: "payments", color: "#0F766E", bg: "#CCFBF1" },
  announcement: { icon: "campaign", color: "#7C3AED", bg: "#EDE9FE" },
  registration: { icon: "assignment-turned-in", color: "#2563EB", bg: "#DBEAFE" },
  account: { icon: "verified-user", color: "#2563EB", bg: "#DBEAFE" },
};

type Props = {
  agentId: string;
};

export function AgentActivityScreen({ agentId }: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [events, setEvents] = useState<AgentActivityEvent[]>([]);
  const [reads, setReads] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<AgentActivityCategory>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (soft?: boolean) => {
      if (!soft) setLoading(true);
      try {
        const [feed, stored] = await Promise.all([
          fetchAgentActivityFeed(agentId),
          loadAgentActivityReads(agentId),
        ]);
        setReads(stored);
        setEvents(feed.events);
        setError(feed.error);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [agentId],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      void load(true);
    }, [load]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") void load(true);
    });
    return () => sub.remove();
  }, [load]);

  useEffect(() => {
    const channel = supabase
      .channel(`agent-activity-${agentId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "inbound_leads",
          filter: `submitted_by_agent_id=eq.${agentId}`,
        },
        () => {
          void load(true);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `agent_id=eq.${agentId}`,
        },
        () => {
          void load(true);
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [agentId, load]);

  const filtered = useMemo(
    () => filterAgentActivity(events, filter),
    [events, filter],
  );
  const groups = useMemo(
    () => groupAgentActivity(filtered, reads),
    [filtered, reads],
  );

  const openEvent = async (event: AgentActivityEvent) => {
    setReads((prev) => {
      const next = new Set(prev);
      next.add(event.id);
      return next;
    });
    await markAgentActivityRead(agentId, event.id);
    if (event.notificationId) {
      void markActivityNotificationRead(event.notificationId);
    }
    const href = activityEventHref(event);
    if (href) router.push(href as any);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Activity</Text>
        <Text style={styles.subtitle}>Updates about your customers</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterScroll}
          contentContainerStyle={styles.filters}
          keyboardShouldPersistTaps="handled"
        >
          {FILTERS.map((item) => {
            const active = filter === item.id;
            return (
              <Pressable
                key={item.id}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setFilter(item.id)}
              >
                {item.icon ? (
                  <MaterialIcons
                    name={item.icon}
                    size={scaleWidth(14)}
                    color={active ? "#FFFFFF" : "#64748B"}
                  />
                ) : null}
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        style={styles.list}
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: scaleWidth(16),
          paddingBottom: getWamTabBarOffset(insets.bottom) + scaleHeight(16),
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
          <View style={styles.loadingWrap}>
            <ActivityIndicator color="#E11900" />
          </View>
        ) : error ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>Couldn’t load activity</Text>
            <Text style={styles.emptySub}>{error}</Text>
          </View>
        ) : groups.length === 0 ? (
          <View style={styles.empty}>
            <MaterialIcons name="history" size={scaleWidth(32)} color="#CBD5E1" />
            <Text style={styles.emptyTitle}>No activity yet</Text>
            <Text style={styles.emptySub}>
              {filter === "all"
                ? "Updates about your submitted customers will appear here."
                : "Nothing in this category yet."}
            </Text>
          </View>
        ) : (
          groups.map((group) => (
            <View key={group.key} style={styles.group}>
              <View style={styles.dayBar}>
                <Text style={styles.dayLabel}>{group.label}</Text>
                {group.unreadCount > 0 ? (
                  <View style={styles.newBadge}>
                    <Text style={styles.newBadgeText}>
                      {group.unreadCount} new
                    </Text>
                  </View>
                ) : null}
              </View>
              {group.events.map((event) => {
                const visual = KIND_VISUAL[event.kind];
                const unread = isAgentActivityUnread(event, reads);
                const href = activityEventHref(event);
                return (
                  <Pressable
                    key={event.id}
                    style={styles.card}
                    onPress={() => void openEvent(event)}
                    accessibilityRole="button"
                    accessibilityLabel={event.title}
                  >
                    <View style={[styles.iconWrap, { backgroundColor: visual.bg }]}>
                      <MaterialIcons
                        name={visual.icon}
                        size={scaleWidth(18)}
                        color={visual.color}
                      />
                    </View>
                    <View style={styles.copy}>
                      <View style={styles.titleRow}>
                        {unread ? <View style={styles.unreadDot} /> : null}
                        <Text style={styles.eventTitle} numberOfLines={1}>
                          {event.title}
                        </Text>
                        <Text style={styles.time}>{activityTimeLabel(event.at)}</Text>
                      </View>
                      {event.customerName ? (
                        <Text style={styles.customer} numberOfLines={1}>
                          {event.customerName}
                        </Text>
                      ) : null}
                      <Text style={styles.description} numberOfLines={2}>
                        {event.description}
                      </Text>
                    </View>
                    {href ? (
                      <MaterialIcons
                        name="chevron-right"
                        size={scaleWidth(20)}
                        color="#CBD5E1"
                      />
                    ) : null}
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
  screen: { flex: 1, backgroundColor: "#FFFFFF" },
  header: {
    flexGrow: 0,
    flexShrink: 0,
    paddingTop: scaleHeight(8),
  },
  title: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(28),
    color: "#0F172A",
    paddingHorizontal: scaleWidth(18),
  },
  subtitle: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#64748B",
    paddingHorizontal: scaleWidth(18),
    marginBottom: scaleHeight(12),
  },
  filterScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  filters: {
    paddingLeft: scaleWidth(16),
    paddingRight: scaleWidth(24),
    paddingBottom: scaleHeight(10),
    gap: scaleWidth(8),
    alignItems: "center",
    flexDirection: "row",
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
    gap: scaleWidth(5),
    paddingHorizontal: scaleWidth(12),
    paddingVertical: scaleHeight(8),
    borderRadius: scaleWidth(18),
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  chipActive: {
    backgroundColor: "#E11900",
    borderColor: "#E11900",
  },
  chipText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(12),
    color: "#475569",
  },
  chipTextActive: { color: "#FFFFFF" },
  list: { flex: 1 },
  loadingWrap: {
    paddingTop: scaleHeight(28),
    alignItems: "center",
  },
  empty: {
    alignItems: "center",
    paddingTop: scaleHeight(48),
    paddingHorizontal: scaleWidth(24),
  },
  emptyTitle: {
    marginTop: scaleHeight(10),
    fontFamily: "Poppins_600SemiBold",
    fontSize: scaleFont(15),
    color: "#334155",
  },
  emptySub: {
    marginTop: 4,
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#94A3B8",
    textAlign: "center",
    lineHeight: scaleFont(19),
  },
  group: { marginBottom: scaleHeight(14) },
  dayBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#F8FAFC",
    borderRadius: scaleWidth(12),
    paddingHorizontal: scaleWidth(12),
    paddingVertical: scaleHeight(8),
    marginBottom: scaleHeight(8),
  },
  dayLabel: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: scaleFont(13),
    color: "#334155",
  },
  newBadge: {
    backgroundColor: "#E11900",
    borderRadius: scaleWidth(10),
    paddingHorizontal: scaleWidth(8),
    paddingVertical: 2,
  },
  newBadgeText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(10),
    color: "#FFFFFF",
  },
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: scaleWidth(10),
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: scaleWidth(16),
    padding: scaleWidth(12),
    marginBottom: scaleHeight(8),
  },
  iconWrap: {
    width: scaleWidth(36),
    height: scaleWidth(36),
    borderRadius: scaleWidth(18),
    alignItems: "center",
    justifyContent: "center",
  },
  copy: { flex: 1, minWidth: 0 },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(6),
  },
  unreadDot: {
    width: scaleWidth(7),
    height: scaleWidth(7),
    borderRadius: scaleWidth(4),
    backgroundColor: "#E11900",
  },
  eventTitle: {
    flex: 1,
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(14),
    color: "#0F172A",
  },
  time: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(11),
    color: "#94A3B8",
  },
  customer: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(13),
    color: "#334155",
    marginTop: 1,
  },
  description: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#64748B",
    marginTop: 1,
    lineHeight: scaleFont(17),
  },
});
