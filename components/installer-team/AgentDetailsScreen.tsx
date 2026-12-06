import { MaterialIcons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { copyTextToClipboard } from "../../lib/clipboard";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { formatLeadStatusLabel } from "../../constants/leadStatuses";
import { formatInstallerActivityTime } from "../../lib/installer/installerHomeHelpers";
import {
  agentDisplayName,
  conversionPercent,
  coverageLabel,
  formatDisplayPhone,
  formatJoinedDate,
  pickAgentPhone,
  telUrlForPhone,
  whatsappUrlForPhone,
} from "../../lib/installer/teamHelpers";
import {
  activitiesFromLeads,
  fetchAttributedLeadsForAgent,
  fetchTeamAgentDetail,
  removeTeamMember,
  requireInstallerSession,
} from "../../lib/installer/teamService";
import type {
  TeamActivityItem,
  TeamAttributedLead,
  TeamMemberRow,
} from "../../lib/installer/teamTypes";
import {
  getAgentAvatarSeed,
  getDiceBearStyleForName,
} from "../../lib/utils/dicebear";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";
import { AgentAvatar } from "../AgentAvatar";

const RED = "#E11900";

type TabKey = "overview" | "leads" | "installs" | "activity";

export function AgentDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const agentId = typeof id === "string" ? id : Array.isArray(id) ? id[0] : "";
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [member, setMember] = useState<TeamMemberRow | null>(null);
  const [leads, setLeads] = useState<TeamAttributedLead[]>([]);
  const [tab, setTab] = useState<TabKey>("overview");
  const [removing, setRemoving] = useState(false);

  const load = useCallback(
    async (opts?: { soft?: boolean }) => {
      if (!agentId) {
        setError("Missing agent id.");
        setLoading(false);
        return;
      }
      if (!opts?.soft) setLoading(true);
      setError(null);
      try {
        const session = await requireInstallerSession();
        if (!session?.isInstaller) {
          setError("Installer access required.");
          setMember(null);
          return;
        }
        const detail = await fetchTeamAgentDetail(session.userId, agentId);
        if (detail.error || !detail.member) {
          setError(detail.error || "Agent not found on your team.");
          setMember(null);
          return;
        }
        setMember(detail.member);
        const leadRes = await fetchAttributedLeadsForAgent(
          session.userId,
          agentId,
          { limit: 50 },
        );
        setLeads(leadRes.leads);
        if (leadRes.error) {
          console.warn("attributed leads:", leadRes.error);
        }
      } catch (e: any) {
        setError(e?.message || "Could not load agent.");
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

  const activities: TeamActivityItem[] = useMemo(
    () => activitiesFromLeads(leads),
    [leads],
  );

  const installedLeads = useMemo(
    () => leads.filter((l) => l.status === "installed"),
    [leads],
  );

  const name = agentDisplayName(member?.profile ?? null, agentId);
  const phone = pickAgentPhone(member?.profile ?? null);
  const active = member?.directoryStatus === "active";
  const leadsCount = member?.metrics?.inboundLeadsTotal ?? leads.length;
  const installsCount =
    member?.metrics?.inboundLeadsInstalled ?? installedLeads.length;
  const conversion = conversionPercent(member?.metrics ?? null);

  const openCall = () => {
    const url = telUrlForPhone(phone);
    if (!url) {
      Alert.alert("No phone", "This agent has no phone number on file.");
      return;
    }
    void Linking.openURL(url);
  };

  const openWhatsApp = () => {
    const url = whatsappUrlForPhone(phone);
    if (!url) {
      Alert.alert("No phone", "This agent has no phone number on file.");
      return;
    }
    void Linking.openURL(url);
  };

  const copyPhone = async () => {
    if (!phone) return;
    const result = await copyTextToClipboard(phone);
    if (!result.ok) {
      Alert.alert("Copy failed", result.error || "Clipboard is unavailable.");
      return;
    }
    Alert.alert("Copied", "Phone number copied.");
  };

  const manageAgent = () => {
    if (!member || member.membershipStatus !== "active") {
      Alert.alert("Unavailable", "This membership is already ended.");
      return;
    }
    Alert.alert("Manage Agent", name, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove from team",
        style: "destructive",
        onPress: () => {
          void (async () => {
            setRemoving(true);
            try {
              const { error: removeError } = await removeTeamMember(agentId);
              if (removeError) {
                Alert.alert("Could not remove", removeError);
                return;
              }
              Alert.alert("Removed", `${name} is no longer on your team.`);
              router.back();
            } finally {
              setRemoving(false);
            }
          })();
        },
      },
    ]);
  };

  const viewLeads = () => {
    setTab("leads");
  };

  if (loading) {
    return (
      <View style={[styles.centered, { paddingTop: insets.top }]}>
        <ActivityIndicator color={RED} />
      </View>
    );
  }

  if (error || !member) {
    return (
      <View
        style={[
          styles.container,
          { paddingTop: insets.top + scaleHeight(12), paddingHorizontal: scaleWidth(20) },
        ]}
      >
        <Pressable onPress={() => router.back()} style={styles.backRow}>
          <MaterialIcons name="arrow-back" size={scaleWidth(22)} color={RED} />
          <Text style={styles.crumbBrand}>WAM Apps</Text>
          <Text style={styles.crumb}> Team › Agent Details</Text>
        </Pressable>
        <Text style={styles.errorTitle}>{error || "Agent not found"}</Text>
        <Pressable style={styles.primaryBtn} onPress={() => router.back()}>
          <Text style={styles.primaryBtnText}>Back to Team</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + scaleHeight(8),
          paddingBottom: scaleHeight(110) + insets.bottom,
          paddingHorizontal: scaleWidth(16),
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
      >
        <View style={styles.navRow}>
          <Pressable
            onPress={() => router.back()}
            style={styles.backHit}
            accessibilityRole="button"
          >
            <MaterialIcons name="arrow-back" size={scaleWidth(22)} color={RED} />
          </Pressable>
          <Text style={styles.crumbBrand}>WAM Apps</Text>
          <Text style={styles.crumb}> Team › Agent Details</Text>
          <View style={{ flex: 1 }} />
          <Pressable onPress={manageAgent} hitSlop={10} accessibilityLabel="More">
            <MaterialIcons name="more-vert" size={scaleWidth(22)} color="#64748B" />
          </Pressable>
        </View>

        <View style={styles.profileRow}>
          <View style={styles.avatarWrap}>
            <AgentAvatar
              seed={getAgentAvatarSeed(name, null, agentId)}
              size={scaleWidth(64)}
              style={getDiceBearStyleForName(name)}
              fallbackInitial={name.charAt(0).toUpperCase()}
            />
            <View
              style={[
                styles.statusDot,
                { backgroundColor: active ? "#22C55E" : "#94A3B8" },
              ]}
            />
          </View>

          <View style={styles.profileMain}>
            <Text style={styles.name}>{name}</Text>
            <Pressable style={styles.phoneRow} onPress={() => void copyPhone()}>
              <Text style={styles.phone}>{formatDisplayPhone(phone)}</Text>
              {phone ? (
                <MaterialIcons name="content-copy" size={scaleWidth(14)} color="#94A3B8" />
              ) : null}
            </Pressable>
            <View style={styles.joinRow}>
              <Text style={styles.joinText}>{formatJoinedDate(member.startedAt)}</Text>
              <View
                style={[
                  styles.badge,
                  active ? styles.badgeActive : styles.badgeInactive,
                ]}
              >
                <Text
                  style={[
                    styles.badgeText,
                    active ? styles.badgeTextActive : styles.badgeTextInactive,
                  ]}
                >
                  {active ? "Active" : "Inactive"}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.actionsCol}>
            <Pressable style={styles.outlineBtn} onPress={openCall}>
              <MaterialIcons name="phone" size={scaleWidth(14)} color="#0F172A" />
              <Text style={styles.outlineText}>Call</Text>
            </Pressable>
            <Pressable style={styles.outlineBtn} onPress={openWhatsApp}>
              <MaterialIcons name="chat" size={scaleWidth(14)} color="#16A34A" />
              <Text style={styles.outlineText}>WhatsApp</Text>
            </Pressable>
            <Pressable
              style={styles.manageBtn}
              onPress={manageAgent}
              disabled={removing}
            >
              <MaterialIcons name="settings" size={scaleWidth(14)} color={RED} />
              <Text style={styles.manageText}>Manage Agent</Text>
              <MaterialIcons name="arrow-drop-down" size={scaleWidth(16)} color={RED} />
            </Pressable>
          </View>
        </View>

        {!member.profile.profileAvailable ? (
          <View style={styles.gapBanner}>
            <Text style={styles.gapText}>
              Profile fields are limited until the team roster API is enabled.
              Lead metrics below use immutable attribution.
            </Text>
          </View>
        ) : null}

        <View style={styles.metricsRow}>
          <MetricCard
            icon="campaign"
            iconColor="#7C3AED"
            tone="purple"
            value={String(leadsCount)}
            label="Leads"
          />
          <MetricCard
            icon="check-circle"
            iconColor="#16A34A"
            tone="green"
            value={String(installsCount)}
            label="Installs"
          />
          <MetricCard
            icon="signal-cellular-alt"
            iconColor="#2563EB"
            tone="blue"
            value={conversion == null ? "—" : `${conversion}%`}
            label="Conversion"
          />
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabs}
        >
          {(
            [
              { key: "overview", label: "Overview" },
              { key: "leads", label: `Leads (${leadsCount})` },
              { key: "installs", label: `Installs (${installsCount})` },
              { key: "activity", label: "Activity" },
            ] as const
          ).map((t) => {
            const on = tab === t.key;
            return (
              <Pressable
                key={t.key}
                onPress={() => setTab(t.key)}
                style={[styles.tab, on && styles.tabOn]}
              >
                <Text style={[styles.tabText, on && styles.tabTextOn]}>{t.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {tab === "overview" ? (
          <OverviewTab
            name={name}
            activities={activities}
            coverage={coverageLabel(member.profile)}
            onViewAllActivity={() => setTab("activity")}
            onOpenLead={(leadId) => router.push(`/lead/${leadId}` as any)}
          />
        ) : null}

        {tab === "leads" ? (
          <LeadsTab
            leads={leads}
            emptyLabel="No attributed leads yet for this agent."
            onOpenLead={(leadId) => router.push(`/lead/${leadId}` as any)}
          />
        ) : null}

        {tab === "installs" ? (
          <LeadsTab
            leads={installedLeads}
            emptyLabel="No installed leads attributed to this agent yet."
            onOpenLead={(leadId) => router.push(`/lead/${leadId}` as any)}
          />
        ) : null}

        {tab === "activity" ? (
          <ActivityTab
            activities={activities}
            onOpenLead={(leadId) => router.push(`/lead/${leadId}` as any)}
          />
        ) : null}
      </ScrollView>

      <View
        style={[
          styles.bottomBar,
          { paddingBottom: Math.max(insets.bottom, scaleHeight(12)) },
        ]}
      >
        <Pressable style={styles.bottomOutline} onPress={openWhatsApp}>
          <MaterialIcons name="chat-bubble-outline" size={scaleWidth(16)} color="#0F172A" />
          <Text style={styles.bottomOutlineText}>Message</Text>
        </Pressable>
        <Pressable
          style={styles.bottomOutline}
          onPress={() => router.push("/submit-airtel-lead" as any)}
        >
          <MaterialIcons name="person-add-alt" size={scaleWidth(16)} color="#0F172A" />
          <Text style={styles.bottomOutlineText}>Add Lead</Text>
        </Pressable>
        <Pressable style={styles.bottomPrimary} onPress={viewLeads}>
          <MaterialIcons name="layers" size={scaleWidth(16)} color="#FFFFFF" />
          <Text style={styles.bottomPrimaryText}>View Leads</Text>
        </Pressable>
      </View>
    </View>
  );
}

function MetricCard({
  icon,
  iconColor,
  tone,
  value,
  label,
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  iconColor: string;
  tone: "purple" | "green" | "blue";
  value: string;
  label: string;
}) {
  return (
    <View style={[styles.metricCard, styles[`metric_${tone}`]]}>
      <MaterialIcons name={icon} size={scaleWidth(15)} color={iconColor} />
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

function OverviewTab({
  name,
  activities,
  coverage,
  onViewAllActivity,
  onOpenLead,
}: {
  name: string;
  activities: TeamActivityItem[];
  coverage: string;
  onViewAllActivity: () => void;
  onOpenLead: (id: string) => void;
}) {
  return (
    <View>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Performance Trend</Text>
        <Text style={styles.cardSub}>
          {name.split(" ")[0]}’s leads and installs over time.
        </Text>
        <View style={styles.trendEmpty}>
          <View style={styles.trendRule} />
          <Text style={styles.trendEmptyTitle}>Trends unavailable</Text>
          <Text style={styles.trendEmptySub}>
            Time-series buckets are not exposed yet. Totals above are live.
          </Text>
        </View>
      </View>

      <View style={styles.split}>
        <View style={[styles.card, styles.splitCard]}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>Recent Activity</Text>
            {activities.length > 0 ? (
              <Pressable onPress={onViewAllActivity} style={styles.viewAll}>
                <Text style={styles.viewAllText}>View All</Text>
                <MaterialIcons name="arrow-forward" size={scaleWidth(12)} color={RED} />
              </Pressable>
            ) : null}
          </View>
          {activities.length === 0 ? (
            <Text style={styles.emptyInline}>No recent attributed activity.</Text>
          ) : (
            activities.slice(0, 3).map((a) => (
              <Pressable
                key={a.id}
                style={styles.activityRow}
                onPress={() => onOpenLead(a.leadId)}
              >
                <View
                  style={[
                    styles.activityIcon,
                    a.kind === "install"
                      ? { backgroundColor: "#DCFCE7" }
                      : { backgroundColor: "#EDE9FE" },
                  ]}
                >
                  <MaterialIcons
                    name={a.kind === "install" ? "check" : "person-add"}
                    size={scaleWidth(14)}
                    color={a.kind === "install" ? "#16A34A" : "#7C3AED"}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.activityTitle}>{a.title}</Text>
                  <Text style={styles.activitySub} numberOfLines={1}>
                    {a.subtitle}
                  </Text>
                </View>
                <Text style={styles.activityTime}>
                  {formatInstallerActivityTime(a.at)}
                </Text>
              </Pressable>
            ))
          )}
        </View>

        <View style={[styles.card, styles.splitCard]}>
          <Text style={styles.cardTitle}>Agent Info</Text>
          <InfoRow label="Coverage" value={coverage} />
          <InfoRow label="Role" value="Agent" />
          <InfoRow label="Membership" value="Team member" />
        </View>
      </View>
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function LeadsTab({
  leads,
  emptyLabel,
  onOpenLead,
}: {
  leads: TeamAttributedLead[];
  emptyLabel: string;
  onOpenLead: (id: string) => void;
}) {
  if (!leads.length) {
    return (
      <View style={styles.card}>
        <Text style={styles.emptyInline}>{emptyLabel}</Text>
      </View>
    );
  }
  return (
    <View style={styles.card}>
      {leads.map((lead) => (
        <Pressable
          key={lead.id}
          style={styles.leadRow}
          onPress={() => onOpenLead(lead.id)}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.leadName}>
              {lead.customerName?.trim() || "Customer"}
            </Text>
            <Text style={styles.leadMeta}>
              {formatLeadStatusLabel(lead.status)} ·{" "}
              {formatInstallerActivityTime(lead.createdAt)}
            </Text>
          </View>
          <MaterialIcons name="chevron-right" size={scaleWidth(20)} color="#94A3B8" />
        </Pressable>
      ))}
    </View>
  );
}

function ActivityTab({
  activities,
  onOpenLead,
}: {
  activities: TeamActivityItem[];
  onOpenLead: (id: string) => void;
}) {
  if (!activities.length) {
    return (
      <View style={styles.card}>
        <Text style={styles.emptyInline}>No activity from attributed leads yet.</Text>
      </View>
    );
  }
  return (
    <View style={styles.card}>
      {activities.map((a) => (
        <Pressable
          key={a.id}
          style={styles.activityRow}
          onPress={() => onOpenLead(a.leadId)}
        >
          <View
            style={[
              styles.activityIcon,
              a.kind === "install"
                ? { backgroundColor: "#DCFCE7" }
                : { backgroundColor: "#EDE9FE" },
            ]}
          >
            <MaterialIcons
              name={a.kind === "install" ? "check" : "person-add"}
              size={scaleWidth(14)}
              color={a.kind === "install" ? "#16A34A" : "#7C3AED"}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.activityTitle}>{a.title}</Text>
            <Text style={styles.activitySub}>{a.subtitle}</Text>
          </View>
          <Text style={styles.activityTime}>{formatInstallerActivityTime(a.at)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FFFFFF" },
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  navRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: scaleHeight(14),
    gap: scaleWidth(4),
  },
  backHit: { paddingRight: scaleWidth(4) },
  backRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: scaleHeight(16),
    gap: scaleWidth(4),
  },
  crumbBrand: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(14),
    color: RED,
  },
  crumb: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#94A3B8",
  },
  profileRow: {
    flexDirection: "row",
    gap: scaleWidth(10),
    marginBottom: scaleHeight(14),
  },
  avatarWrap: { position: "relative" },
  statusDot: {
    position: "absolute",
    right: 2,
    bottom: 2,
    width: scaleWidth(12),
    height: scaleWidth(12),
    borderRadius: 6,
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  profileMain: { flex: 1, minWidth: 0 },
  name: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(18),
    color: "#0F172A",
  },
  phoneRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(6),
    marginTop: scaleHeight(2),
  },
  phone: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(13),
    color: "#64748B",
  },
  joinRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(8),
    marginTop: scaleHeight(6),
    flexWrap: "wrap",
  },
  joinText: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#64748B",
  },
  badge: {
    borderRadius: scaleWidth(10),
    paddingHorizontal: scaleWidth(8),
    paddingVertical: scaleHeight(2),
  },
  badgeActive: { backgroundColor: "#DCFCE7" },
  badgeInactive: { backgroundColor: "#F1F5F9" },
  badgeText: { fontFamily: "Inter_600SemiBold", fontSize: scaleFont(10) },
  badgeTextActive: { color: "#15803D" },
  badgeTextInactive: { color: "#64748B" },
  actionsCol: { gap: scaleHeight(6), alignItems: "stretch" },
  outlineBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: scaleWidth(4),
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: scaleWidth(10),
    paddingHorizontal: scaleWidth(10),
    paddingVertical: scaleHeight(7),
    backgroundColor: "#FFFFFF",
  },
  outlineText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(11),
    color: "#0F172A",
  },
  manageBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: scaleWidth(2),
    borderWidth: 1.5,
    borderColor: RED,
    borderRadius: scaleWidth(10),
    paddingHorizontal: scaleWidth(8),
    paddingVertical: scaleHeight(7),
  },
  manageText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(11),
    color: RED,
  },
  gapBanner: {
    backgroundColor: "#FFFBEB",
    borderRadius: scaleWidth(10),
    borderWidth: 1,
    borderColor: "#FDE68A",
    padding: scaleWidth(10),
    marginBottom: scaleHeight(10),
  },
  gapText: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#92400E",
    lineHeight: scaleFont(17),
  },
  metricsRow: {
    flexDirection: "row",
    gap: scaleWidth(8),
    marginBottom: scaleHeight(12),
  },
  metricCard: {
    flex: 1,
    borderRadius: scaleWidth(12),
    borderWidth: 1,
    padding: scaleWidth(10),
  },
  metric_purple: { backgroundColor: "#F5F3FF", borderColor: "#DDD6FE" },
  metric_green: { backgroundColor: "#F0FDF4", borderColor: "#BBF7D0" },
  metric_blue: { backgroundColor: "#EFF6FF", borderColor: "#BFDBFE" },
  metricValue: {
    marginTop: scaleHeight(6),
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(18),
    color: "#0F172A",
  },
  metricLabel: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(11),
    color: "#64748B",
  },
  tabs: {
    flexDirection: "row",
    gap: scaleWidth(8),
    paddingBottom: scaleHeight(12),
  },
  tab: {
    borderRadius: scaleWidth(18),
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: scaleWidth(14),
    paddingVertical: scaleHeight(8),
    backgroundColor: "#FFFFFF",
  },
  tabOn: { backgroundColor: RED, borderColor: RED },
  tabText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(12),
    color: "#334155",
  },
  tabTextOn: { color: "#FFFFFF" },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(14),
    borderWidth: 1,
    borderColor: "#EEF2F7",
    padding: scaleWidth(14),
    marginBottom: scaleHeight(12),
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: scaleHeight(8),
  },
  cardTitle: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(15),
    color: "#0F172A",
  },
  cardSub: {
    marginTop: scaleHeight(2),
    marginBottom: scaleHeight(10),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#94A3B8",
  },
  trendEmpty: {
    alignItems: "center",
    paddingVertical: scaleHeight(10),
  },
  trendRule: {
    width: "70%",
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#E2E8F0",
    marginBottom: scaleHeight(10),
  },
  trendEmptyTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(12),
    color: "#475569",
  },
  trendEmptySub: {
    marginTop: scaleHeight(4),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(11),
    color: "#94A3B8",
    textAlign: "center",
  },
  split: { gap: scaleHeight(0) },
  splitCard: {},
  viewAll: { flexDirection: "row", alignItems: "center", gap: scaleWidth(2) },
  viewAllText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(12),
    color: RED,
  },
  emptyInline: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#94A3B8",
    lineHeight: scaleFont(18),
  },
  activityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(10),
    paddingVertical: scaleHeight(8),
  },
  activityIcon: {
    width: scaleWidth(28),
    height: scaleWidth(28),
    borderRadius: scaleWidth(14),
    alignItems: "center",
    justifyContent: "center",
  },
  activityTitle: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(13),
    color: "#0F172A",
  },
  activitySub: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(11),
    color: "#64748B",
  },
  activityTime: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(11),
    color: "#94A3B8",
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: scaleWidth(10),
    paddingVertical: scaleHeight(8),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#F1F5F9",
  },
  infoLabel: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(12),
    color: "#94A3B8",
  },
  infoValue: {
    flex: 1,
    textAlign: "right",
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(12),
    color: "#0F172A",
  },
  leadRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: scaleHeight(10),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#F1F5F9",
  },
  leadName: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(14),
    color: "#0F172A",
  },
  leadMeta: {
    marginTop: scaleHeight(2),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#64748B",
  },
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    gap: scaleWidth(8),
    paddingHorizontal: scaleWidth(16),
    paddingTop: scaleHeight(10),
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#EEF2F7",
  },
  bottomOutline: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: scaleWidth(4),
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: scaleWidth(12),
    paddingVertical: scaleHeight(12),
    backgroundColor: "#FFFFFF",
  },
  bottomOutlineText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(12),
    color: "#0F172A",
  },
  bottomPrimary: {
    flex: 1.3,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: scaleWidth(6),
    backgroundColor: RED,
    borderRadius: scaleWidth(12),
    paddingVertical: scaleHeight(12),
  },
  bottomPrimaryText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(12),
    color: "#FFFFFF",
  },
  errorTitle: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(18),
    color: "#0F172A",
    marginBottom: scaleHeight(12),
  },
  primaryBtn: {
    alignSelf: "flex-start",
    backgroundColor: RED,
    borderRadius: scaleWidth(12),
    paddingHorizontal: scaleWidth(16),
    paddingVertical: scaleHeight(12),
  },
  primaryBtnText: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(14),
    color: "#FFFFFF",
  },
});
