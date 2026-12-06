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
  ActivityIndicator,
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
import { parseGooglePlace } from "../../lib/google-places/parseGooglePlace";
import { cleanInstallerGreeting } from "../../lib/installer/installerHomeHelpers";
import { fetchInstallerHomeLeadStats } from "../../lib/installer/installerHomeStatsService";
import type { InstallerHomeLeadPoint } from "../../lib/installer/installerHomeStats";
import { fetchInstallerTeamCounts } from "../../lib/installer/teamService";
import type { TeamHomePreviewMember } from "../../lib/installer/teamTypes";
import { supabase } from "../../lib/supabase";
import {
  homeTeamChatPreviews,
  isTeamChatNotification,
  type TeamChatInboxItem,
} from "../../lib/team-chat/teamChat";
import { useTeamChatInboxWatermarks } from "../../lib/team-chat/teamChatRealtime";
import {
  fetchTeamChatInbox,
  openTeamChatConversation,
} from "../../lib/team-chat/teamChatService";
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
import { HomeLeadOfferBanner } from "../HomeLeadOfferBanner";
import { getWamTabBarOffset } from "../WamTabBar";
import { InstallerStatCards } from "./InstallerStatCards";
import { MyTeamCard } from "./MyTeamCard";
import { TeamChatsPreview } from "../team-chat/TeamChatsPreview";
import { TeamPerformanceChart } from "./TeamPerformanceChart";

type Props = {
  userId: string | null | undefined;
  agentData: CachedAgentData | null;
  greeting: string;
  unreadNotifications: number;
  isApproved: boolean;
  isOffline: boolean;
  canReceiveLeads: boolean;
  leadsAvailable: boolean;
  togglingLeads: boolean;
  activeOfferCount: number;
  totalInstalled: number;
  homeRefreshKey: number;
  refreshing: boolean;
  onRefresh: () => void;
  onToggleLeads: () => void;
  onProfilePress: () => void;
  statusSpin: Animated.AnimatedInterpolation<string | number>;
  showStatusBanner: boolean;
  statusBanner: ReactNode;
};

export function InstallerHomeDashboard({
  userId,
  agentData,
  greeting,
  unreadNotifications,
  isApproved,
  isOffline,
  canReceiveLeads,
  leadsAvailable,
  togglingLeads,
  activeOfferCount,
  totalInstalled,
  homeRefreshKey,
  refreshing,
  onRefresh,
  onToggleLeads,
  onProfilePress,
  statusSpin,
  showStatusBanner,
  statusBanner,
}: Props) {
  const router = useRouter();
  const segments = useSegments();
  const insets = useSafeAreaInsets();
  const [myLeads, setMyLeads] = useState<number | null>(null);
  const [agentLeads, setAgentLeads] = useState<number | null>(null);
  const [installedCount, setInstalledCount] = useState<number | null>(null);
  const [performancePoints, setPerformancePoints] = useState<
    InstallerHomeLeadPoint[]
  >([]);
  const [chats, setChats] = useState<TeamChatInboxItem[]>([]);
  const [chatsUnavailable, setChatsUnavailable] = useState(false);
  const [teamActiveCount, setTeamActiveCount] = useState(0);
  const [teamPendingCount, setTeamPendingCount] = useState(0);
  const [teamPreviewMembers, setTeamPreviewMembers] = useState<
    TeamHomePreviewMember[]
  >([]);

  const name = agentData?.name || "";
  const place = parseGooglePlace(agentData?.working_place);
  const locationName = place?.name ?? agentData?.town ?? "Set location";
  const teamLocationLabel = place?.name
    ? `${place.name} • Airtel 5G`
    : "Airtel 5G";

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

  const loadInstallerExtras = useCallback(async () => {
    if (!userId) return;
    const [stats, inbox, teamCounts] = await Promise.all([
      fetchInstallerHomeLeadStats(userId),
      fetchTeamChatInbox(),
      fetchInstallerTeamCounts(userId),
    ]);
    setMyLeads(stats.counts.myLeads);
    setAgentLeads(stats.counts.agentLeads);
    setInstalledCount(stats.counts.installed);
    setPerformancePoints(stats.points);
    setChatsUnavailable(inbox.unavailable);
    setChats(homeTeamChatPreviews(inbox.items, 5));
    setTeamActiveCount(teamCounts.activeCount);
    setTeamPendingCount(teamCounts.pendingCount);
    setTeamPreviewMembers(teamCounts.previewMembers);
  }, [userId]);

  useEffect(() => {
    void loadInstallerExtras();
  }, [loadInstallerExtras, homeRefreshKey]);

  useTeamChatInboxWatermarks({
    items: chats,
    setItems: setChats,
    viewerId: userId,
    onReconnect: loadInstallerExtras,
  });

  useEffect(() => {
    if (!userId) return;
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase
      .channel(`installer-home-leads-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "inbound_leads",
          filter: `assigned_agent_id=eq.${userId}`,
        },
        () => {
          if (debounce) clearTimeout(debounce);
          debounce = setTimeout(() => {
            void loadInstallerExtras();
          }, 400);
        },
      )
      .subscribe();

    return () => {
      if (debounce) clearTimeout(debounce);
      void supabase.removeChannel(channel);
    };
  }, [userId, loadInstallerExtras]);

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`installer-home-team-chat-${userId}`)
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
          if (isTeamChatNotification(type)) void loadInstallerExtras();
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, loadInstallerExtras]);

  const greetingClean = useMemo(
    () => cleanInstallerGreeting(greeting).replace(/,$/, ""),
    [greeting],
  );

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
              <Text style={styles.roleText}>Installer</Text>
              <Text style={styles.roleDot}> • </Text>
              <Text style={styles.locText} numberOfLines={1}>
                {locationName}
              </Text>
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
            <Text style={styles.greetingLabel}>{greetingClean},</Text>
            <Text style={styles.greetingName} numberOfLines={2}>
              {name || "Installer"}
            </Text>
            {isApproved && canReceiveLeads ? (
              <TouchableOpacity
                style={styles.leadsChip}
                onPress={onToggleLeads}
                disabled={togglingLeads || isOffline}
                accessibilityRole="switch"
                accessibilityState={{ checked: leadsAvailable }}
              >
                {togglingLeads ? (
                  <ActivityIndicator size="small" color="#E11900" />
                ) : (
                  <View style={styles.leadsChipInner}>
                    <View
                      style={[
                        styles.leadsDot,
                        leadsAvailable && !isOffline
                          ? styles.leadsDotOn
                          : styles.leadsDotOff,
                      ]}
                    />
                    <Text style={styles.leadsChipText} numberOfLines={1}>
                      {isOffline
                        ? "Offline"
                        : leadsAvailable
                          ? "Receiving leads"
                          : "Tap to receive"}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            ) : null}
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
              void loadInstallerExtras();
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
            void loadInstallerExtras();
          }}
        />

        {isApproved ? (
          <HomeLeadOfferBanner offerCount={activeOfferCount} />
        ) : null}

        <MyTeamCard
          locationLabel={teamLocationLabel}
          activeCount={teamActiveCount}
          pendingCount={teamPendingCount}
          previewMembers={teamPreviewMembers}
          onViewTeam={() => router.navigate("/(tabs)/team" as any)}
        />

        <InstallerStatCards
          myLeads={myLeads}
          agentLeads={agentLeads}
          installed={installedCount ?? totalInstalled}
        />

        <TeamPerformanceChart points={performancePoints} />

        <TeamChatsPreview
          items={chats}
          viewerId={userId}
          unavailable={chatsUnavailable}
          onViewAll={() => router.push("/team-chats" as any)}
          onItemPress={(item) => {
            void (async () => {
              let conversationId = item.conversationId;
              if (!conversationId) {
                const opened = await openTeamChatConversation(item.peerId);
                conversationId = opened.conversationId;
              }
              if (conversationId) {
                router.push(`/team-chat/${conversationId}` as any);
              }
            })();
          }}
        />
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
    paddingRight: scaleWidth(8),
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "baseline",
  },
  brandWam: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(20),
    color: "#0F172A",
    lineHeight: scaleFont(26),
  },
  brandApps: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(20),
    color: "#E11900",
    lineHeight: scaleFont(26),
  },
  roleRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: scaleHeight(1),
    maxWidth: "100%",
    paddingRight: scaleWidth(4),
  },
  roleText: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(12),
    color: "#64748B",
    flexShrink: 0,
  },
  roleDot: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(12),
    color: "#94A3B8",
    flexShrink: 0,
  },
  locText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(12),
    color: "#0F172A",
    flexShrink: 1,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(8),
    flexShrink: 0,
  },
  iconBtn: {
    width: scaleWidth(34),
    height: scaleWidth(34),
    borderRadius: scaleWidth(17),
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F8FAFC",
  },
  badgeDot: {
    position: "absolute",
    top: scaleHeight(5),
    right: scaleWidth(6),
    width: scaleWidth(8),
    height: scaleWidth(8),
    borderRadius: scaleWidth(4),
    backgroundColor: "#E11900",
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
  },
  greetingRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: scaleHeight(8),
    minHeight: scaleHeight(64),
  },
  greetingCopy: {
    flex: 1,
    minWidth: 0,
    paddingRight: scaleWidth(6),
    justifyContent: "center",
  },
  greetingLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(14),
    color: "#64748B",
    lineHeight: scaleFont(18),
  },
  greetingName: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(18),
    color: "#0F172A",
    lineHeight: scaleFont(24),
    marginTop: scaleHeight(1),
  },
  leadsChip: {
    alignSelf: "flex-start",
    marginTop: scaleHeight(6),
    paddingHorizontal: scaleWidth(8),
    paddingVertical: scaleHeight(4),
    borderRadius: scaleWidth(10),
    backgroundColor: "#FFF5F5",
    borderWidth: 1,
    borderColor: "#FECACA",
    maxWidth: "100%",
  },
  leadsChipInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(5),
  },
  leadsDot: {
    width: scaleWidth(6),
    height: scaleWidth(6),
    borderRadius: scaleWidth(3),
  },
  leadsDotOn: {
    backgroundColor: "#16A34A",
  },
  leadsDotOff: {
    backgroundColor: "#F87171",
  },
  leadsChipText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(11),
    color: "#E11900",
  },
  heroImage: {
    width: scaleWidth(78),
    height: scaleHeight(68),
    flexShrink: 0,
  },
  scroll: {
    flex: 1,
  },
});
