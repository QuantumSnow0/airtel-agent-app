import { MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { leadStatusChipColors } from "../../constants/leadStatuses";
import { operationalStatusDetail } from "../../lib/installer/leadOperationalStatus";
import type { InboundLead } from "../../lib/dispatch/types";
import {
  agentLeadAvatarTone,
  agentWorkflowLocationLabel,
  countAgentWorkflowMetrics,
  filterAgentWorkflowLeads,
  type AgentWorkflowFilter,
} from "../../lib/installer/agentLeadsPresentation";
import { fetchHandlingInstallerContact } from "../../lib/installer/teamLeadAttribution";
import {
  currentHandlingInstallerId,
  isTeamDirectAssignedLead,
} from "../../lib/installer/teamLeadClassification";
import { teamLeadPackageLine } from "../../lib/installer/teamLeadDetailsPresentation";
import { agentInitials } from "../../lib/installer/teamHelpers";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";
import { getWamTabBarOffset } from "../WamTabBar";

type Props = {
  viewerId: string;
  leads: InboundLead[];
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
};

const FILTER_OPTIONS: { id: AgentWorkflowFilter; label: string }[] = [
  { id: "all", label: "All Statuses" },
  { id: "assigned", label: "Assigned" },
  { id: "in_progress", label: "In Progress" },
  { id: "installed", label: "Installed" },
];

export function AgentLeadsDashboard({
  viewerId,
  leads,
  loading,
  refreshing,
  onRefresh,
}: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<AgentWorkflowFilter>("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [installerNames, setInstallerNames] = useState<Map<string, string>>(
    () => new Map(),
  );

  useEffect(() => {
    let cancelled = false;
    const ids = [
      ...new Set(
        leads
          .map((lead) => currentHandlingInstallerId(lead))
          .filter((id): id is string => !!id),
      ),
    ];
    if (!ids.length) {
      setInstallerNames(new Map());
      return;
    }
    void (async () => {
      const next = new Map<string, string>();
      await Promise.all(
        ids.map(async (id) => {
          const profile = await fetchHandlingInstallerContact(viewerId, id);
          if (profile?.name?.trim()) next.set(id, profile.name.trim());
        }),
      );
      if (!cancelled) setInstallerNames(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [leads, viewerId]);

  const metrics = useMemo(() => countAgentWorkflowMetrics(leads), [leads]);
  const visible = useMemo(
    () =>
      filterAgentWorkflowLeads(
        leads,
        filter,
        query,
        installerNames,
        currentHandlingInstallerId,
      ),
    [filter, installerNames, leads, query],
  );
  const filterLabel =
    FILTER_OPTIONS.find((o) => o.id === filter)?.label ?? "All Statuses";

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          { paddingBottom: getWamTabBarOffset(insets.bottom) + scaleHeight(16) },
        ]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <Text style={styles.title}>Leads</Text>
        <Text style={styles.subtitle}>
          My customers in the installation workflow
        </Text>

        <View style={styles.metricsRow}>
          <MetricCard
            icon="groups"
            value={metrics.total}
            label="Total"
            bg="#DBEAFE"
            iconColor="#2563EB"
          />
          <MetricCard
            icon="event"
            value={metrics.assigned}
            label="Assigned"
            bg="#FEF3C7"
            iconColor="#D97706"
          />
          <MetricCard
            icon="build"
            value={metrics.inProgress}
            label="In Progress"
            bg="#DCFCE7"
            iconColor="#16A34A"
          />
          <MetricCard
            icon="check-circle"
            value={metrics.installed}
            label="Installed"
            bg="#EDE9FE"
            iconColor="#7C3AED"
          />
        </View>

        <View style={styles.searchRow}>
          <View style={styles.searchField}>
            <MaterialIcons name="search" size={scaleWidth(18)} color="#94A3B8" />
            <TextInput
              style={styles.searchInput}
              value={query}
              onChangeText={setQuery}
              placeholder="Search leads..."
              placeholderTextColor="#94A3B8"
              autoCorrect={false}
            />
          </View>
          <TouchableOpacity
            style={styles.filterChip}
            onPress={() => setFilterOpen(true)}
            accessibilityLabel="Filter statuses"
          >
            <MaterialIcons name="filter-list" size={scaleWidth(16)} color="#64748B" />
            <Text style={styles.filterText} numberOfLines={1}>
              {filterLabel}
            </Text>
            <MaterialIcons name="expand-more" size={scaleWidth(16)} color="#64748B" />
          </TouchableOpacity>
        </View>

        {loading ? (
          <ActivityIndicator color="#E11900" style={{ marginTop: 28 }} />
        ) : visible.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No leads to show</Text>
            <Text style={styles.emptyText}>
              Customers you submit will appear here with live installation
              status.
            </Text>
          </View>
        ) : (
          visible.map((lead) => {
            const installerId = currentHandlingInstallerId(lead);
            const installerName = installerId
              ? installerNames.get(installerId) ?? null
              : null;
            return (
              <LeadWorkflowCard
                key={lead.id}
                lead={lead}
                installerName={installerName}
                onPress={() => router.push(`/lead/${lead.id}` as any)}
              />
            );
          })
        )}
      </ScrollView>

      <Modal
        visible={filterOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setFilterOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setFilterOpen(false)}>
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            {FILTER_OPTIONS.map((option) => (
              <TouchableOpacity
                key={option.id}
                style={styles.modalRow}
                onPress={() => {
                  setFilter(option.id);
                  setFilterOpen(false);
                }}
              >
                <Text
                  style={[
                    styles.modalRowText,
                    filter === option.id && styles.modalRowTextActive,
                  ]}
                >
                  {option.label}
                </Text>
              </TouchableOpacity>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function MetricCard({
  icon,
  value,
  label,
  bg,
  iconColor,
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  value: number;
  label: string;
  bg: string;
  iconColor: string;
}) {
  return (
    <View style={[styles.metricCard, { backgroundColor: bg }]}>
      <MaterialIcons name={icon} size={scaleWidth(18)} color={iconColor} />
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function LeadWorkflowCard({
  lead,
  installerName,
  onPress,
}: {
  lead: InboundLead;
  installerName: string | null;
  onPress: () => void;
}) {
  const name = lead.customer_name?.trim() || "Customer";
  const initials = agentInitials(name) ?? "C";
  const tone = agentLeadAvatarTone(name);
  const location = agentWorkflowLocationLabel(lead);
  const pkg = teamLeadPackageLine(lead);
  const statusStyle = leadStatusChipColors(lead);
  const statusDetail = operationalStatusDetail(lead);
  const showInstaller = Boolean(
    isTeamDirectAssignedLead(lead) && (installerName || currentHandlingInstallerId(lead)),
  );

  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.88}>
      <View style={[styles.avatar, { backgroundColor: tone.bg }]}>
        <Text style={[styles.avatarText, { color: tone.fg }]}>{initials}</Text>
      </View>
      <View style={styles.cardBody}>
        <View style={styles.topRow}>
          <View style={styles.nameRow}>
            <View style={styles.statusDot} />
            <Text style={styles.customerName} numberOfLines={1}>
              {name}
            </Text>
          </View>
          <View style={[styles.statusChip, { backgroundColor: statusStyle.bg }]}>
            <Text style={[styles.statusChipText, { color: statusStyle.text }]}>
              {statusStyle.label}
            </Text>
          </View>
        </View>
        <View style={styles.bottomRow}>
          <View style={styles.cardCopy}>
            {location ? (
              <View style={styles.metaRow}>
                <MaterialIcons name="place" size={scaleWidth(12)} color="#94A3B8" />
                <Text style={styles.metaText} numberOfLines={1}>
                  {location}
                </Text>
              </View>
            ) : null}
            {pkg ? (
              <View style={styles.metaRow}>
                <MaterialIcons name="wifi" size={scaleWidth(12)} color="#94A3B8" />
                <Text style={styles.metaText} numberOfLines={1}>
                  {pkg}
                </Text>
              </View>
            ) : null}
            {statusDetail ? (
              <Text style={styles.metaText} numberOfLines={1}>
                {statusDetail}
              </Text>
            ) : null}
          </View>
          {showInstaller ? (
            <View style={styles.installerCol}>
              <View style={styles.vDivider} />
              <View style={styles.installerRow}>
                <MaterialIcons
                  name="person-outline"
                  size={scaleWidth(14)}
                  color="#94A3B8"
                />
                <Text style={styles.installerText} numberOfLines={2}>
                  Installer:{" "}
                  <Text style={styles.installerName}>
                    {installerName ?? "your installer"}
                  </Text>
                </Text>
                <MaterialIcons
                  name="chevron-right"
                  size={scaleWidth(16)}
                  color="#CBD5E1"
                />
              </View>
            </View>
          ) : null}
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F8FAFC" },
  content: {
    paddingHorizontal: scaleWidth(18),
    paddingTop: scaleHeight(8),
  },
  title: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(28),
    color: "#0F172A",
  },
  subtitle: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#64748B",
    marginTop: 2,
    marginBottom: scaleHeight(16),
  },
  metricsRow: {
    flexDirection: "row",
    gap: scaleWidth(8),
    marginBottom: scaleHeight(14),
  },
  metricCard: {
    flex: 1,
    minWidth: 0,
    borderRadius: scaleWidth(14),
    paddingVertical: scaleHeight(12),
    paddingHorizontal: scaleWidth(4),
    alignItems: "center",
  },
  metricValue: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(18),
    color: "#0F172A",
    marginTop: scaleHeight(4),
  },
  metricLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(10),
    color: "#64748B",
    marginTop: 1,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(8),
    marginBottom: scaleHeight(14),
  },
  searchField: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(8),
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(22),
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: scaleWidth(12),
    height: scaleHeight(42),
  },
  searchInput: {
    flex: 1,
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#0F172A",
    paddingVertical: 0,
  },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(4),
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(22),
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: scaleWidth(10),
    height: scaleHeight(42),
    maxWidth: scaleWidth(132),
  },
  filterText: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(11),
    color: "#475569",
    maxWidth: scaleWidth(72),
  },
  empty: {
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(16),
    padding: scaleWidth(24),
    borderWidth: 1,
    borderColor: "#E2E8F0",
    alignItems: "center",
  },
  emptyTitle: {
    fontFamily: "Poppins_600SemiBold",
    fontSize: scaleFont(15),
    color: "#334155",
  },
  emptyText: {
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(13),
    color: "#94A3B8",
    textAlign: "center",
    marginTop: 6,
    lineHeight: scaleFont(19),
  },
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(16),
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: scaleWidth(12),
    marginBottom: scaleHeight(10),
    gap: scaleWidth(10),
  },
  avatar: {
    width: scaleWidth(40),
    height: scaleWidth(40),
    borderRadius: scaleWidth(20),
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(13),
  },
  cardBody: { flex: 1, minWidth: 0 },
  topRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: scaleWidth(8),
  },
  nameRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(6),
    minWidth: 0,
  },
  statusDot: {
    width: scaleWidth(7),
    height: scaleWidth(7),
    borderRadius: scaleWidth(4),
    backgroundColor: "#2563EB",
  },
  customerName: {
    flex: 1,
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(14),
    color: "#0F172A",
  },
  bottomRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
    minWidth: 0,
  },
  cardCopy: { flex: 1.1, minWidth: 0 },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(4),
    marginTop: 2,
  },
  metaText: {
    flex: 1,
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(12),
    color: "#64748B",
  },
  statusChip: {
    borderRadius: scaleWidth(12),
    paddingHorizontal: scaleWidth(8),
    paddingVertical: scaleHeight(3),
  },
  statusChipText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(10),
  },
  installerCol: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
  },
  vDivider: {
    width: StyleSheet.hairlineWidth,
    alignSelf: "stretch",
    backgroundColor: "#E2E8F0",
    marginHorizontal: scaleWidth(8),
  },
  installerRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(4),
    minWidth: 0,
  },
  installerText: {
    flex: 1,
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(11),
    color: "#64748B",
  },
  installerName: {
    fontFamily: "Inter_600SemiBold",
    color: "#334155",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.35)",
    justifyContent: "center",
    padding: scaleWidth(32),
  },
  modalCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(16),
    paddingVertical: scaleHeight(8),
  },
  modalRow: {
    paddingVertical: scaleHeight(12),
    paddingHorizontal: scaleWidth(16),
  },
  modalRowText: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(15),
    color: "#334155",
  },
  modalRowTextActive: {
    color: "#E11900",
    fontFamily: "Inter_700Bold",
  },
});
