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
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getCachedAgentData } from "../../lib/cache/agentCache";
import { parseGooglePlace } from "../../lib/google-places/parseGooglePlace";
import {
  buildDirectorySummary,
  filterDirectoryItems,
} from "../../lib/installer/teamHelpers";
import { subscribeToTeamInviteUiRefresh } from "../../lib/dispatch/teamInviteBridge";
import {
  fetchInstallerTeamDirectory,
  requireInstallerSession,
} from "../../lib/installer/teamService";
import type {
  TeamDirectoryFilter,
  TeamMemberRow,
  TeamPendingInviteRow,
} from "../../lib/installer/teamTypes";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";
import { getWamTabBarOffset } from "../WamTabBar";
import { InviteAgentModal } from "./InviteAgentModal";
import { TeamAgentRow } from "./TeamAgentRow";
import { TeamEmptyState } from "./TeamEmptyState";
import { TeamFilterChips } from "./TeamFilterChips";
import { TeamSummaryCards } from "./TeamSummaryCards";

const RED = "#E11900";

export function TeamDirectoryScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const bottom = getWamTabBarOffset(insets.bottom);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [members, setMembers] = useState<TeamMemberRow[]>([]);
  const [pending, setPending] = useState<TeamPendingInviteRow[]>([]);
  const [profilesAvailable, setProfilesAvailable] = useState(true);
  const [filter, setFilter] = useState<TeamDirectoryFilter>("all");
  const [search, setSearch] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [locationLabel, setLocationLabel] = useState("Installer");
  const [installerName, setInstallerName] = useState<string | null>(null);

  const load = useCallback(async (opts?: { soft?: boolean }) => {
    if (!opts?.soft) setLoading(true);
    setError(null);
    try {
      const cached = await getCachedAgentData();
      if (cached?.name) setInstallerName(cached.name);
      const place = parseGooglePlace(cached?.working_place);
      const loc =
        place?.name ||
        [cached?.area, cached?.town].filter(Boolean).join(", ") ||
        "Installer";
      setLocationLabel(loc);

      const session = await requireInstallerSession();
      if (!session) {
        setForbidden(true);
        setMembers([]);
        setPending([]);
        return;
      }
      if (!session.isInstaller) {
        setForbidden(true);
        setMembers([]);
        setPending([]);
        return;
      }
      setForbidden(false);

      const result = await fetchInstallerTeamDirectory(session.userId);
      if (result.error) {
        setError(result.error);
        setMembers([]);
        setPending([]);
        return;
      }
      setMembers(result.members);
      setPending(result.pending);
      setProfilesAvailable(result.profilesAvailable || result.members.length === 0);
    } catch (e: any) {
      setError(e?.message || "Could not load team.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load({ soft: true });
    }, [load]),
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    return subscribeToTeamInviteUiRefresh(() => {
      void load({ soft: true });
    });
  }, [load]);

  const summary = useMemo(
    () => buildDirectorySummary(members, pending),
    [members, pending],
  );

  const items = useMemo(
    () => filterDirectoryItems(members, pending, filter, search),
    [members, pending, filter, search],
  );

  if (forbidden) {
    return (
      <View style={[styles.container, { paddingTop: insets.top + scaleHeight(16) }]}>
        <Text style={styles.brand}>
          <Text style={styles.brandWam}>WAM</Text>
          <Text style={styles.brandApps}> Apps</Text>
        </Text>
        <Text style={styles.title}>My Team</Text>
        <Text style={styles.sub}>
          Team directory is available to installer accounts only.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + scaleHeight(10),
          paddingBottom: bottom + scaleHeight(16),
          paddingHorizontal: scaleWidth(20),
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load({ soft: true });
            }}
            tintColor={RED}
          />
        }
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.brand}>
              <Text style={styles.brandWam}>WAM</Text>
              <Text style={styles.brandApps}> Apps</Text>
            </Text>
            <Pressable
              style={styles.locRow}
              onPress={() => router.push("/set-working-location" as any)}
              accessibilityRole="button"
            >
              <Text style={styles.locText} numberOfLines={1}>
                Installer • {locationLabel}
              </Text>
              <MaterialIcons name="keyboard-arrow-down" size={scaleWidth(18)} color={RED} />
            </Pressable>
          </View>
          <Pressable
            style={styles.iconBtn}
            onPress={() => router.push("/notifications" as any)}
            accessibilityRole="button"
            accessibilityLabel="Notifications"
          >
            <MaterialIcons name="notifications-none" size={scaleWidth(22)} color="#0F172A" />
          </Pressable>
          <Pressable
            style={styles.avatarBtn}
            onPress={() => router.push("/profile" as any)}
            accessibilityRole="button"
            accessibilityLabel="Profile"
          >
            <MaterialIcons name="person-outline" size={scaleWidth(18)} color="#64748B" />
          </Pressable>
        </View>

        <View style={styles.titleRow}>
          <View style={{ flex: 1, paddingRight: scaleWidth(10) }}>
            <Text style={styles.title}>My Team</Text>
            <Text style={styles.sub}>
              Manage your agents and track their performance.
            </Text>
          </View>
          <Pressable
            style={styles.inviteBtn}
            onPress={() => setInviteOpen(true)}
            accessibilityRole="button"
          >
            <MaterialIcons name="add" size={scaleWidth(16)} color="#FFFFFF" />
            <Text style={styles.inviteText}>Invite Agent</Text>
          </Pressable>
        </View>

        <TeamSummaryCards summary={summary} loading={loading} />

        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <MaterialIcons name="search" size={scaleWidth(18)} color="#94A3B8" />
            <TextInput
              style={styles.searchInput}
              placeholder="Search agent by name or phone..."
              placeholderTextColor="#94A3B8"
              value={search}
              onChangeText={setSearch}
              autoCorrect={false}
              autoCapitalize="none"
            />
            {search ? (
              <Pressable onPress={() => setSearch("")} hitSlop={8}>
                <MaterialIcons name="close" size={scaleWidth(16)} color="#94A3B8" />
              </Pressable>
            ) : null}
          </View>
        </View>

        <TeamFilterChips filter={filter} summary={summary} onChange={setFilter} />

        {loading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator color={RED} />
            <Text style={styles.loadingText}>Loading team…</Text>
          </View>
        ) : error ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Couldn’t load team</Text>
            <Text style={styles.errorSub}>{error}</Text>
            <Pressable style={styles.retryBtn} onPress={() => void load()}>
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {!profilesAvailable && members.length > 0 ? (
              <View style={styles.gapBanner}>
                <MaterialIcons name="info-outline" size={scaleWidth(16)} color="#B45309" />
                <Text style={styles.gapText}>
                  Agent names and phones need a small roster API update. Metrics and
                  membership still work.
                </Text>
              </View>
            ) : null}

            {items.length === 0 ? (
              <TeamEmptyState
                filter={filter}
                hasAnyMembers={members.length > 0}
                search={search}
                onInvite={() => setInviteOpen(true)}
              />
            ) : (
              <View style={styles.listCard}>
                {items.map((item) => (
                  <TeamAgentRow
                    key={
                      item.kind === "member"
                        ? item.membershipId
                        : item.invitationId
                    }
                    item={item}
                    onPress={() => {
                      if (item.kind === "invite") {
                        setInviteOpen(true);
                        return;
                      }
                      router.push(`/team-member/${item.agentId}` as any);
                    }}
                  />
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {inviteOpen ? (
        <InviteAgentModal
          visible={inviteOpen}
          installerName={installerName}
          pending={pending}
          onClose={() => setInviteOpen(false)}
          onChanged={() => void load({ soft: true })}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: scaleHeight(12),
    gap: scaleWidth(8),
  },
  brand: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(18),
  },
  brandWam: { color: "#0F172A" },
  brandApps: { color: RED },
  locRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: scaleHeight(2),
  },
  locText: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(12),
    color: "#64748B",
    maxWidth: scaleWidth(200),
  },
  iconBtn: {
    width: scaleWidth(36),
    height: scaleWidth(36),
    borderRadius: scaleWidth(18),
    alignItems: "center",
    justifyContent: "center",
  },
  avatarBtn: {
    width: scaleWidth(36),
    height: scaleWidth(36),
    borderRadius: scaleWidth(18),
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: scaleHeight(14),
  },
  title: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(24),
    color: "#0F172A",
  },
  sub: {
    marginTop: scaleHeight(4),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#64748B",
    lineHeight: scaleFont(18),
  },
  inviteBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(4),
    backgroundColor: RED,
    borderRadius: scaleWidth(12),
    paddingHorizontal: scaleWidth(12),
    paddingVertical: scaleHeight(10),
  },
  inviteText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(12),
    color: "#FFFFFF",
  },
  searchRow: {
    marginBottom: scaleHeight(10),
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(8),
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: scaleWidth(12),
    paddingHorizontal: scaleWidth(12),
    minHeight: scaleHeight(44),
  },
  searchInput: {
    flex: 1,
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(14),
    color: "#0F172A",
    paddingVertical: scaleHeight(8),
  },
  loadingWrap: {
    paddingVertical: scaleHeight(40),
    alignItems: "center",
    gap: scaleHeight(10),
  },
  loadingText: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(13),
    color: "#64748B",
  },
  errorCard: {
    backgroundColor: "#FEF2F2",
    borderRadius: scaleWidth(14),
    borderWidth: 1,
    borderColor: "#FECACA",
    padding: scaleWidth(16),
  },
  errorTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(15),
    color: "#991B1B",
  },
  errorSub: {
    marginTop: scaleHeight(4),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#7F1D1D",
  },
  retryBtn: {
    marginTop: scaleHeight(12),
    alignSelf: "flex-start",
    backgroundColor: RED,
    borderRadius: scaleWidth(10),
    paddingHorizontal: scaleWidth(14),
    paddingVertical: scaleHeight(8),
  },
  retryText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(13),
    color: "#FFFFFF",
  },
  gapBanner: {
    flexDirection: "row",
    gap: scaleWidth(8),
    backgroundColor: "#FFFBEB",
    borderRadius: scaleWidth(10),
    borderWidth: 1,
    borderColor: "#FDE68A",
    padding: scaleWidth(10),
    marginBottom: scaleHeight(10),
  },
  gapText: {
    flex: 1,
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#92400E",
    lineHeight: scaleFont(17),
  },
  listCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(14),
    borderWidth: 1,
    borderColor: "#EEF2F7",
    paddingHorizontal: scaleWidth(12),
  },
});
