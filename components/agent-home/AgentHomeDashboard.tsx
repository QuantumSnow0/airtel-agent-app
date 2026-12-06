import { MaterialIcons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter, useSegments } from "expo-router";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  Animated,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { CachedAgentData } from "../../lib/cache/agentCache";
import { cleanAgentGreeting } from "../../lib/installer/agentHomeHelpers";
import {
  agentWorkingLocationLabel,
  fetchAgentHomeSnapshot,
  type AgentHomeSnapshot,
} from "../../lib/installer/agentHomeService";
import {
  getAgentAvatarSeed,
  getDiceBearStyleForName,
} from "../../lib/utils/dicebear";
import {
  scaleFont,
  scaleHeight,
  scaleWidth,
} from "../../lib/utils/responsive";
import { AgentAvatar } from "../AgentAvatar";
import { HomeActionSpotlight } from "../HomeActionSpotlight";
import { getWamTabBarOffset } from "../WamTabBar";
import { AgentInstallerChatCard } from "../team-chat/AgentInstallerChatCard";
import { useTeamChatInboxWatermarks } from "../../lib/team-chat/teamChatRealtime";
import {
  fetchTeamChatInbox,
  openTeamChatConversation,
} from "../../lib/team-chat/teamChatService";
import {
  inboxItemForAssignedInstaller,
  isTeamChatNotification,
  type TeamChatInboxItem,
} from "../../lib/team-chat/teamChat";
import { supabase } from "../../lib/supabase";
import { AgentStatCards } from "./AgentStatCards";
import { MyInstallerCard } from "./MyInstallerCard";

type Props = {
  userId: string | null | undefined;
  agentData: CachedAgentData | null;
  greeting: string;
  unreadNotifications: number;
  isApproved: boolean;
  homeRefreshKey: number;
  refreshing: boolean;
  onRefresh: () => void;
  onProfilePress: () => void;
  statusSpin: Animated.AnimatedInterpolation<string | number>;
  showStatusBanner: boolean;
  statusBanner: ReactNode;
};

const emptySnapshot = (): AgentHomeSnapshot => ({
  membership: null,
  installer: null,
  pendingInviteCount: 0,
  leads: [],
  stats: {
    myLeads: 0,
    successfulInstalls: 0,
    pendingInstalls: 0,
    newLeads: 0,
  },
  installerRpcMissing: true,
  error: null,
  loading: true,
});

export function AgentHomeDashboard({
  userId,
  agentData,
  greeting,
  unreadNotifications,
  isApproved,
  homeRefreshKey,
  refreshing,
  onRefresh,
  onProfilePress,
  statusSpin,
  showStatusBanner,
  statusBanner,
}: Props) {
  const router = useRouter();
  const segments = useSegments();
  const insets = useSafeAreaInsets();
  const [snapshot, setSnapshot] = useState<AgentHomeSnapshot>(emptySnapshot);
  const [installerChat, setInstallerChat] = useState<TeamChatInboxItem | null>(
    null,
  );
  const [chatUnavailable, setChatUnavailable] = useState(false);

  const name = agentData?.name || "";
  const locationName = agentWorkingLocationLabel(
    agentData?.working_place,
    agentData?.town,
  );
  const avatarSeed = getAgentAvatarSeed(
    agentData?.name,
    agentData?.email,
    userId ?? undefined,
  );
  const avatarStyle = getDiceBearStyleForName(agentData?.name);
  const initial = (name || agentData?.email || "?")
    .trim()
    .charAt(0)
    .toUpperCase();

  const greetingClean = useMemo(
    () => cleanAgentGreeting(greeting),
    [greeting],
  );

  const loadHome = useCallback(async () => {
    if (!userId) return;
    const [next, inbox] = await Promise.all([
      fetchAgentHomeSnapshot(userId),
      fetchTeamChatInbox(),
    ]);
    setSnapshot(next);
    setChatUnavailable(inbox.unavailable);
    const assigned = next.installer;
    const fromInbox = assigned
      ? inbox.items.find((row) => row.peerId === assigned.installerId) ??
        inbox.items[0] ??
        null
      : null;
    setInstallerChat(
      fromInbox ??
        (assigned
          ? inboxItemForAssignedInstaller({
              installerId: assigned.installerId,
              name: assigned.name,
            })
          : null),
    );
  }, [userId]);

  useEffect(() => {
    void loadHome();
  }, [loadHome, homeRefreshKey]);

  useTeamChatInboxWatermarks({
    items: installerChat ? [installerChat] : [],
    setItems: (updater) => {
      setInstallerChat((prev) => {
        const next = updater(prev ? [prev] : []);
        return next[0] ?? prev;
      });
    },
    viewerId: userId,
    onReconnect: loadHome,
  });

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`agent-home-team-chat-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `agent_id=eq.${userId}`,
        },
        (payload) => {
          const type = String(
            (payload.new as { type?: string } | null)?.type ?? "",
          );
          if (isTeamChatNotification(type)) void loadHome();
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, loadHome]);

  const tabBarClearance = getWamTabBarOffset(insets.bottom);

  return (
    <View style={styles.container}>
      {showStatusBanner ? statusBanner : null}

      <View
        style={[
          styles.header,
          !showStatusBanner && { paddingTop: insets.top + scaleHeight(6) },
        ]}
      >
        <View style={styles.headerTop}>
          <View style={styles.brandBlock}>
            <View style={styles.brandRow}>
              <Text style={styles.brandWam}>WAM</Text>
              <Text style={styles.brandApps}> Apps</Text>
            </View>
            <TouchableOpacity
              style={styles.roleRow}
              onPress={() =>
                router.push("/set-working-location?skipIntro=1" as any)
              }
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Change working location"
            >
              <Text style={styles.roleText}>Agent</Text>
              <MaterialIcons
                name="keyboard-arrow-down"
                size={scaleWidth(16)}
                color="#E11900"
              />
            </TouchableOpacity>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => {
                const currentRoute = segments[segments.length - 1];
                if (currentRoute === "notifications") return;
                router.push("/notifications" as any);
              }}
              accessibilityRole="button"
              accessibilityLabel="Notifications"
            >
              <MaterialIcons
                name="notifications-none"
                size={scaleWidth(22)}
                color="#0F172A"
              />
              {unreadNotifications > 0 ? (
                <View style={styles.badgeDot} />
              ) : null}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={onProfilePress}
              accessibilityRole="button"
              accessibilityLabel="Profile"
            >
              <AgentAvatar
                seed={avatarSeed}
                style={avatarStyle}
                size={scaleWidth(34)}
                fallbackInitial={initial}
                showAccountStatusBadge
                isApproved={isApproved}
                statusSpin={statusSpin}
              />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.greetingRow}>
          <View style={styles.greetingCopy}>
            <Text style={styles.greetingLabel}>
              {greetingClean},{" "}
              <Text style={styles.greetingName}>{name || "Agent"}</Text>
            </Text>
            <TouchableOpacity
              style={styles.locChip}
              onPress={() =>
                router.push("/set-working-location?skipIntro=1" as any)
              }
              activeOpacity={0.75}
            >
              <MaterialIcons
                name="location-on"
                size={scaleWidth(14)}
                color="#E11900"
              />
              <Text style={styles.locText} numberOfLines={1}>
                {locationName}
              </Text>
            </TouchableOpacity>
          </View>
          <Image
            source={require("../../assets/images/routers/airtel-5g-router.png")}
            style={styles.heroImage}
            contentFit="contain"
          />
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{
          paddingHorizontal: scaleWidth(16),
          paddingTop: scaleHeight(4),
          paddingBottom: tabBarClearance + scaleHeight(12),
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void loadHome();
              onRefresh();
            }}
            tintColor="#E11900"
            colors={["#E11900"]}
          />
        }
      >
        <HomeActionSpotlight
          agentId={userId ?? agentData?.id}
          refreshKey={homeRefreshKey}
          onResolved={() => {
            void loadHome();
          }}
        />

        <MyInstallerCard
          installer={snapshot.installer}
          pendingInviteCount={snapshot.pendingInviteCount}
          installerRpcMissing={snapshot.installerRpcMissing}
          loading={snapshot.loading}
          error={snapshot.error}
          conversationId={installerChat?.conversationId ?? null}
        />

        <AgentStatCards
          myLeads={snapshot.stats.myLeads}
          successfulInstalls={snapshot.stats.successfulInstalls}
          pendingInstalls={snapshot.stats.pendingInstalls}
          newLeads={snapshot.stats.newLeads}
        />

        <AgentInstallerChatCard
          item={installerChat}
          viewerId={userId}
          unavailable={chatUnavailable}
          loading={snapshot.loading}
          noMembership={!snapshot.installer && !snapshot.loading}
          onPress={() => {
            void (async () => {
              const peerId =
                installerChat?.peerId || snapshot.installer?.installerId;
              if (!peerId) return;
              let conversationId = installerChat?.conversationId ?? null;
              if (!conversationId) {
                const opened = await openTeamChatConversation(peerId);
                conversationId = opened.conversationId;
              }
              if (conversationId) {
                router.push(`/team-chat/${conversationId}` as any);
              }
            })();
          }}
        />

        {snapshot.error ? (
          <Text style={styles.errorText}>{snapshot.error}</Text>
        ) : null}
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
    paddingHorizontal: scaleWidth(16),
    paddingBottom: scaleHeight(4),
    backgroundColor: "#FFFFFF",
  },
  headerTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brandBlock: {
    flex: 1,
    minWidth: 0,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "baseline",
  },
  brandWam: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(20),
    color: "#0F172A",
  },
  brandApps: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(20),
    color: "#E11900",
  },
  roleRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: scaleHeight(2),
    gap: scaleWidth(2),
  },
  roleText: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(12),
    color: "#64748B",
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(6),
  },
  iconBtn: {
    width: scaleWidth(36),
    height: scaleWidth(36),
    alignItems: "center",
    justifyContent: "center",
  },
  badgeDot: {
    position: "absolute",
    top: scaleHeight(6),
    right: scaleWidth(6),
    width: scaleWidth(8),
    height: scaleWidth(8),
    borderRadius: scaleWidth(4),
    backgroundColor: "#E11900",
  },
  greetingRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    marginTop: scaleHeight(10),
    gap: scaleWidth(8),
  },
  greetingCopy: {
    flex: 1,
    minWidth: 0,
    paddingBottom: scaleHeight(6),
  },
  greetingLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(18),
    color: "#0F172A",
    lineHeight: scaleFont(24),
  },
  greetingName: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(18),
    color: "#0F172A",
  },
  locChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(2),
    marginTop: scaleHeight(6),
    alignSelf: "flex-start",
  },
  locText: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(13),
    color: "#475569",
    maxWidth: scaleWidth(180),
  },
  heroImage: {
    width: scaleWidth(110),
    height: scaleHeight(88),
  },
  scroll: {
    flex: 1,
  },
  errorText: {
    marginTop: scaleHeight(8),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#B91C1C",
  },
});
