import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MaterialIcons } from "@expo/vector-icons";
import { supabase } from "../../lib/supabase";
import {
  fetchActiveOffers,
  fetchAssignedLeads,
  fetchDeferredReminders,
  fetchDispatchConfig,
} from "../../lib/services/leadDispatchService";
import { fetchSubmittedLeads } from "../../lib/services/submitAirtelLeadService";
import type { InboundLead, LeadOffer, LeadOfferPreview } from "../../lib/dispatch/types";
import { LeadOfferModal } from "../../components/LeadOfferModal";
import {
  isLeadOfferAlertLoopActive,
  startLeadOfferAlertLoop,
  stopLeadOfferAlertLoop,
} from "../../lib/services/leadAlertService";
import {
  LEAD_STATUS_COLORS,
  formatLeadStatusLabel,
  leadStatusChipColors,
} from "../../constants/leadStatuses";
import {
  resolveLeadInstallDisplayKes,
} from "../../lib/commissions/leadInstallCommission";
import {
  scaleFont,
  scaleHeight,
  scaleWidth,
} from "../../lib/utils/responsive";
import { getWamTabBarOffset } from "../../components/WamTabBar";
import { AgentLeadsDashboard } from "../../components/agent-leads/AgentLeadsDashboard";
import { getCachedAgentData } from "../../lib/cache/agentCache";

function OfferCard({
  offer,
  onPress,
}: {
  offer: LeadOffer;
  onPress: () => void;
}) {
  const p = offer.preview_payload as LeadOfferPreview;
  const isSaf = p.product === "safaricom";
  const brand = isSaf ? "#00A651" : "#E60012";
  const isReminder = Boolean(p.isCallbackReminder);

  return (
    <TouchableOpacity style={styles.offerCard} onPress={onPress} activeOpacity={0.88}>
      <View style={[styles.offerBrandStrip, { backgroundColor: isReminder ? "#3949AB" : brand }]} />
      <View style={styles.offerBody}>
        <View style={styles.offerTop}>
          <View style={[styles.offerBadge, { backgroundColor: isReminder ? "#3949AB" : brand }]}>
            <Text style={styles.offerBadgeText}>{isReminder ? "R" : isSaf ? "S" : "A"}</Text>
          </View>
          <View style={styles.offerInfo}>
            <Text style={styles.offerTitle}>
              {isReminder
                ? "Callback reminder"
                : isSaf
                  ? "Safaricom lead"
                  : "Airtel lead"}
            </Text>
            <Text style={styles.offerLocation} numberOfLines={2}>
              {[p.installationTown, p.roughArea].filter(Boolean).join(" · ") ||
                "Area hidden"}
            </Text>
          </View>
          <MaterialIcons name="chevron-right" size={scaleWidth(24)} color="#0066CC" />
        </View>
        <Text style={styles.offerPackage} numberOfLines={1}>
          {isReminder
            ? `Call back · ${p.packageLabel ?? "Package TBC"}`
            : (p.packageLabel ?? "Package TBC")}
        </Text>
        <View style={styles.offerFooter}>
          <MaterialIcons name="timer" size={scaleWidth(14)} color="#E65100" />
          <Text style={styles.offerTimer}>Tap to respond before expiry</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

export default function LeadsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { openOffer } = useLocalSearchParams<{ openOffer?: string }>();
  const [offers, setOffers] = useState<LeadOffer[]>([]);
  const [leads, setLeads] = useState<InboundLead[]>([]);
  const [reminders, setReminders] = useState<InboundLead[]>([]);
  const [submittedLeads, setSubmittedLeads] = useState<InboundLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [modalOffer, setModalOffer] = useState<LeadOffer | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [receiverFees, setReceiverFees] = useState({
    standard: 0,
    premium: 0,
  });
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [isInstaller, setIsInstaller] = useState<boolean | null>(null);

  const openOfferModal = useCallback((offer: LeadOffer) => {
    setModalOffer(offer);
    setModalVisible(true);
    if (!isLeadOfferAlertLoopActive(offer.id)) {
      startLeadOfferAlertLoop(offer.id, offer.expires_at, () => {
        setModalOffer((current) => current ?? offer);
        setModalVisible(true);
      });
    }
  }, []);

  const clearOfferModal = useCallback(() => {
    stopLeadOfferAlertLoop();
    setModalVisible(false);
    setModalOffer(null);
  }, []);

  const loadData = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      router.replace("/login" as any);
      return;
    }
    setViewerId(user.id);
    const cached = await getCachedAgentData();
    if (cached?.is_installer != null) setIsInstaller(!!cached.is_installer);
    const [offersRes, leadsRes, remindersRes, submittedRes, cfg, agentRes] =
      await Promise.all([
        fetchActiveOffers(user.id),
        fetchAssignedLeads(user.id),
        fetchDeferredReminders(user.id),
        fetchSubmittedLeads(user.id),
        fetchDispatchConfig(),
        supabase
          .from("agents")
          .select("is_installer")
          .eq("id", user.id)
          .maybeSingle(),
      ]);
    if (typeof agentRes.data?.is_installer === "boolean") {
      setIsInstaller(agentRes.data.is_installer);
    }
    setOffers(offersRes.offers);
    setLeads(leadsRes.leads);
    setReminders(remindersRes.leads);
    setSubmittedLeads(submittedRes.leads);
    setReceiverFees(cfg.receiverFees);

    if (openOffer) {
      const match = offersRes.offers.find((o) => o.id === openOffer);
      if (match) {
        openOfferModal(match);
      }
    }
  }, [openOffer, openOfferModal, router]);

  useEffect(() => {
    loadData().finally(() => setLoading(false));
  }, [loadData]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  // Keep offers + assigned list in sync without pull-to-refresh.
  useEffect(() => {
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    void (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || cancelled) return;

      channel = supabase
        .channel(`inbound-leads-list-${user.id}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "inbound_leads",
            filter: `assigned_agent_id=eq.${user.id}`,
          },
          () => {
            void loadData();
          },
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "inbound_leads",
            filter: `submitted_by_agent_id=eq.${user.id}`,
          },
          () => {
            void loadData();
          },
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "lead_offers",
            filter: `agent_id=eq.${user.id}`,
          },
          () => {
            void loadData();
          },
        )
        .subscribe();
    })();

    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  if (isInstaller !== true) {
    if (loading && isInstaller === null) {
      return (
        <View
          style={{
            flex: 1,
            backgroundColor: "#F8FAFC",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <ActivityIndicator size="large" color="#E11900" />
        </View>
      );
    }
  }

  if (isInstaller === false && viewerId) {
    return (
      <View style={{ flex: 1 }}>
        <AgentLeadsDashboard
          viewerId={viewerId}
          leads={submittedLeads}
          loading={loading}
          refreshing={refreshing}
          onRefresh={() => void onRefresh()}
        />
        <LeadOfferModal
          visible={modalVisible}
          offer={modalOffer}
          onDismiss={() => setModalVisible(false)}
          onExpired={clearOfferModal}
          onDeclined={() => {
            clearOfferModal();
            void loadData();
          }}
          onAccepted={(leadId) => {
            stopLeadOfferAlertLoop();
            setModalVisible(false);
            setModalOffer(null);
            router.push(`/lead/${leadId}` as any);
          }}
        />
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Leads</Text>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: getWamTabBarOffset(insets.bottom) + scaleHeight(16) },
        ]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {loading ? (
          <ActivityIndicator size="large" color="#0066CC" style={{ marginTop: 40 }} />
        ) : (
          <>
            <View style={styles.sectionHead}>
              <MaterialIcons name="flash-on" size={scaleWidth(20)} color="#E65100" />
              <Text style={styles.sectionTitle}>Incoming offers</Text>
            </View>
            {offers.length === 0 ? (
              <View style={styles.emptyCard}>
                <MaterialIcons name="inbox" size={scaleWidth(36)} color="#CCCCCC" />
                <Text style={styles.emptyTitle}>No offers right now</Text>
                <Text style={styles.emptyText}>
                  Turn on &quot;Available for leads&quot; in Profile to receive website customers.
                </Text>
              </View>
            ) : (
              offers.map((offer) => (
                <OfferCard
                  key={offer.id}
                  offer={offer}
                  onPress={() => openOfferModal(offer)}
                />
              ))
            )}

            <View style={[styles.sectionHead, { marginTop: scaleHeight(24) }]}>
              <MaterialIcons name="event" size={scaleWidth(20)} color="#3949AB" />
              <Text style={styles.sectionTitle}>Scheduled reminders</Text>
            </View>
            {reminders.length === 0 ? (
              <View style={styles.emptyCard}>
                <MaterialIcons name="event-available" size={scaleWidth(36)} color="#CCCCCC" />
                <Text style={styles.emptyTitle}>No reminders yet</Text>
                <Text style={styles.emptyText}>
                  When a customer wants install later, use Call later on a lead.
                </Text>
              </View>
            ) : (
              reminders.map((lead) => {
                const st = leadStatusChipColors(lead);
                const when = lead.callback_at
                  ? new Date(lead.callback_at).toLocaleDateString("en-KE", {
                      day: "numeric",
                      month: "short",
                    })
                  : "Soon";
                return (
                  <TouchableOpacity
                    key={lead.id}
                    style={styles.leadCard}
                    onPress={() => router.push(`/lead/${lead.id}` as any)}
                    activeOpacity={0.88}
                  >
                    <View
                      style={[styles.leadBrandDot, { backgroundColor: "#3949AB" }]}
                    />
                    <View style={styles.leadCardBody}>
                      <View style={styles.leadCardTop}>
                        <Text style={styles.leadName}>{lead.customer_name}</Text>
                        <View style={[styles.chip, { backgroundColor: st.bg }]}>
                          <Text style={[styles.chipText, { color: st.text }]}>
                            {when}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.leadMeta} numberOfLines={1}>
                        Callback reminder ·{" "}
                        {[lead.installation_town, lead.plan_label]
                          .filter(Boolean)
                          .join(" · ") || "Lead"}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}

            <View style={[styles.sectionHead, { marginTop: scaleHeight(24) }]}>
              <MaterialIcons name="campaign" size={scaleWidth(20)} color="#2563EB" />
              <Text style={styles.sectionTitle}>Submitted by me</Text>
            </View>
            {submittedLeads.length === 0 ? (
              <View style={styles.emptyCard}>
                <MaterialIcons name="campaign" size={scaleWidth(36)} color="#CCCCCC" />
                <Text style={styles.emptyTitle}>No submitted leads</Text>
                <Text style={styles.emptyText}>
                  Submit Airtel interest from the Airtel registration screen.
                  Status updates appear here.
                </Text>
              </View>
            ) : (
              submittedLeads.map((lead) => {
                const st = leadStatusChipColors(lead);
                return (
                  <View key={lead.id} style={styles.leadCard}>
                    <View
                      style={[styles.leadBrandDot, { backgroundColor: "#2563EB" }]}
                    />
                    <View style={styles.leadCardBody}>
                      <View style={styles.leadCardTop}>
                        <Text style={styles.leadName}>{lead.customer_name}</Text>
                        <View style={[styles.chip, { backgroundColor: st.bg }]}>
                          <Text style={[styles.chipText, { color: st.text }]}>
                            {formatLeadStatusLabel(lead)}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.leadMeta} numberOfLines={1}>
                        {[lead.installation_town, lead.preferred_package]
                          .filter(Boolean)
                          .join(" · ") || "Airtel lead"}
                      </Text>
                    </View>
                  </View>
                );
              })
            )}

            <View style={[styles.sectionHead, { marginTop: scaleHeight(24) }]}>
              <MaterialIcons name="assignment" size={scaleWidth(20)} color="#0066CC" />
              <Text style={styles.sectionTitle}>My assigned leads</Text>
            </View>
            {leads.length === 0 ? (
              <View style={styles.emptyCard}>
                <MaterialIcons name="person-search" size={scaleWidth(36)} color="#CCCCCC" />
                <Text style={styles.emptyTitle}>Nothing in progress</Text>
                <Text style={styles.emptyText}>
                  Accepted leads appear here until installed or released.
                </Text>
              </View>
            ) : (
              leads.map((lead) => {
                const st = leadStatusChipColors(lead);
                const isSaf = lead.product === "safaricom";
                return (
                  <TouchableOpacity
                    key={lead.id}
                    style={styles.leadCard}
                    onPress={() => router.push(`/lead/${lead.id}` as any)}
                    activeOpacity={0.88}
                  >
                    <View
                      style={[
                        styles.leadBrandDot,
                        {
                          backgroundColor:
                            lead.status === "installed"
                              ? "#4CAF50"
                              : isSaf
                                ? "#00A651"
                                : "#E60012",
                        },
                      ]}
                    />
                    <View style={styles.leadCardBody}>
                      <View style={styles.leadCardTop}>
                        <Text style={styles.leadName}>{lead.customer_name}</Text>
                        <View style={[styles.chip, { backgroundColor: st.bg }]}>
                          <Text style={[styles.chipText, { color: st.text }]}>
                            {formatLeadStatusLabel(lead)}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.leadMeta}>
                        {isSaf ? "Safaricom" : "Airtel"} · {lead.installation_town}
                        {(() => {
                          if (lead.status === "pending_install") {
                            return " · Pending review";
                          }
                          if (lead.status !== "installed") return "";
                          const earn = resolveLeadInstallDisplayKes({
                            source: lead.source,
                            submitted_by_agent_id: lead.submitted_by_agent_id,
                            preferredPackage:
                              lead.plan_label ?? lead.preferred_package,
                            receiverFees,
                          });
                          return earn != null ? ` · KSh ${earn}` : "";
                        })()}
                      </Text>
                    </View>
                    <MaterialIcons name="chevron-right" size={scaleWidth(22)} color="#999" />
                  </TouchableOpacity>
                );
              })
            )}
          </>
        )}
      </ScrollView>

      <LeadOfferModal
        visible={modalVisible}
        offer={modalOffer}
        onDismiss={() => setModalVisible(false)}
        onExpired={clearOfferModal}
        onDeclined={() => {
          clearOfferModal();
          void loadData();
        }}
        onAccepted={(leadId) => {
          stopLeadOfferAlertLoop();
          setModalVisible(false);
          setModalOffer(null);
          router.push(`/lead/${leadId}` as any);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F7FA" },
  header: {
    paddingHorizontal: scaleWidth(20),
    paddingVertical: scaleHeight(14),
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#EEEEEE",
  },
  headerTitle: {
    fontSize: scaleFont(22),
    fontFamily: "Poppins_700Bold",
    color: "#1A1A1A",
  },
  content: { padding: scaleWidth(16) },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(8),
    marginBottom: scaleHeight(12),
  },
  sectionTitle: {
    fontSize: scaleFont(16),
    fontFamily: "Poppins_600SemiBold",
    color: "#1A1A1A",
  },
  emptyCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(14),
    padding: scaleWidth(24),
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#EEEEEE",
  },
  emptyTitle: {
    fontSize: scaleFont(15),
    fontFamily: "Poppins_600SemiBold",
    color: "#444444",
    marginTop: scaleHeight(10),
  },
  emptyText: {
    fontSize: scaleFont(13),
    fontFamily: "Inter_400Regular",
    color: "#888888",
    textAlign: "center",
    marginTop: scaleHeight(6),
    lineHeight: scaleFont(19),
  },
  offerCard: {
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(14),
    marginBottom: scaleHeight(10),
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#EEEEEE",
  },
  offerBrandStrip: {
    width: scaleWidth(5),
  },
  offerBody: {
    flex: 1,
    padding: scaleWidth(14),
  },
  offerTop: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: scaleHeight(6),
  },
  offerBadge: {
    width: scaleWidth(36),
    height: scaleWidth(36),
    borderRadius: scaleWidth(10),
    alignItems: "center",
    justifyContent: "center",
    marginRight: scaleWidth(10),
  },
  offerBadgeText: {
    color: "#FFFFFF",
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(16),
  },
  offerInfo: { flex: 1 },
  offerTitle: {
    fontSize: scaleFont(15),
    fontFamily: "Poppins_600SemiBold",
    color: "#1A1A1A",
  },
  offerLocation: {
    fontSize: scaleFont(12),
    fontFamily: "Inter_400Regular",
    color: "#666666",
    marginTop: scaleHeight(2),
  },
  offerPackage: {
    fontSize: scaleFont(13),
    fontFamily: "Inter_600SemiBold",
    color: "#0066CC",
    marginBottom: scaleHeight(8),
  },
  offerFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(4),
  },
  offerTimer: {
    fontSize: scaleFont(11),
    fontFamily: "Inter_500Medium",
    color: "#E65100",
  },
  leadCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(14),
    padding: scaleWidth(14),
    marginBottom: scaleHeight(10),
    borderWidth: 1,
    borderColor: "#EEEEEE",
  },
  leadBrandDot: {
    width: scaleWidth(10),
    height: scaleWidth(10),
    borderRadius: scaleWidth(5),
    marginRight: scaleWidth(12),
  },
  leadCardBody: { flex: 1 },
  leadCardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: scaleHeight(4),
  },
  leadName: {
    fontSize: scaleFont(15),
    fontFamily: "Inter_600SemiBold",
    color: "#1A1A1A",
    flex: 1,
    marginRight: scaleWidth(8),
  },
  leadMeta: {
    fontSize: scaleFont(12),
    fontFamily: "Inter_400Regular",
    color: "#666666",
  },
  chip: {
    paddingHorizontal: scaleWidth(8),
    paddingVertical: scaleHeight(3),
    borderRadius: scaleWidth(10),
  },
  chipText: {
    fontSize: scaleFont(10),
    fontFamily: "Inter_600SemiBold",
  },
});
