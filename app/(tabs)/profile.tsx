import { useState, useEffect, useCallback, useRef } from "react";
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  RefreshControl,
  Switch,
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { supabase } from "../../lib/supabase";
import {
  CachedAgentData,
  getCachedAgentData,
  clearAgentDataCache,
} from "../../lib/cache/agentCache";
import {
  clearDashboardDataCache,
  getCachedDashboardData,
} from "../../lib/cache/dashboardCache";
import { clearNotificationsCache } from "../../lib/cache/notificationsCache";
import { clearRegistrationsCache } from "../../lib/cache/registrationsCache";
import {
  scaleWidth,
  scaleHeight,
  scaleFont,
  getResponsivePadding,
  getCardPadding,
} from "../../lib/utils/responsive";
import { isOnline } from "../../lib/services/syncService";
import { fetchWalletCommissionKsh } from "../../lib/commissions/walletCommission";
import { switchWorkRole } from "../../lib/auth/workRole";
import { AgentAvatar } from "../../components/AgentAvatar";
import { WorkingLocationRow } from "../../components/WorkingLocationRow";
import { AppRatingPrompt } from "../../components/AppRatingPrompt";
import { NotificationEnablePrompt } from "../../components/NotificationEnablePrompt";
import { markAppRatingSubmitted } from "../../lib/appRatingPromptStorage";
import {
  markAppRatingPlayStoreOpened,
  submitAppRating,
} from "../../lib/services/appRatingService";
import { getWamTabBarOffset } from "../../components/WamTabBar";
import { getNotificationPermissionState } from "../../lib/services/pushNotificationService";
import {
  getAgentAvatarSeed,
  getDiceBearStyleForName,
} from "../../lib/utils/dicebear";
import {
  fetchDispatchAvailability,
  setDispatchAvailability,
} from "../../lib/services/leadDispatchService";
import { stopAgentHeartbeat } from "../../lib/services/agentHeartbeatService";
import {
  getDeviceToken,
  unregisterDeviceToken,
} from "../../lib/services/pushNotificationService";
import {
  hasGoogleIdentity,
  linkGoogleIdentity,
} from "../../lib/auth/googleAuth";

// Helper function to get first letter of name
const getInitial = (name?: string, email?: string): string => {
  if (name && name.trim().length > 0) {
    return name.trim().charAt(0).toUpperCase();
  }
  if (email && email.trim().length > 0) {
    return email.trim().charAt(0).toUpperCase();
  }
  return "?";
};

// Helper function to format date
const formatDate = (dateString: string | null | undefined): string => {
  if (!dateString) return "N/A";
  try {
    const date = new Date(dateString);
    return date.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  } catch (error) {
    return "N/A";
  }
};

// Helper function to get status display info
const getStatusInfo = (status: string) => {
  switch (status) {
    case "approved":
      return {
        label: "Account Active",
        color: "#2E7D32",
        bgColor: "#E8F5E9",
        icon: "✓",
      };
    case "pending":
      return {
        label: "Awaiting Approval",
        color: "#E65100",
        bgColor: "#FFF4E6",
        icon: "⏳",
      };
    case "banned":
      return {
        label: "Account Suspended",
        color: "#C62828",
        bgColor: "#FFEBEE",
        icon: "⚠",
      };
    case "rejected":
      return {
        label: "Application Rejected",
        color: "#616161",
        bgColor: "#F5F5F5",
        icon: "✗",
      };
    default:
      return {
        label: "Unknown",
        color: "#999999",
        bgColor: "#F5F5F5",
        icon: "?",
      };
  }
};

export default function ProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [user, setUser] = useState<any>(null);
  const [agentData, setAgentData] = useState<CachedAgentData | null>(null);
  const [switchingRole, setSwitchingRole] = useState(false);

  const handleSwitchWorkRole = useCallback(() => {
    if (!agentData?.id || switchingRole) return;
    const currentlyInstaller = agentData.is_installer === true;
    const nextIsInstaller = !currentlyInstaller;
    const targetLabel = nextIsInstaller ? "Installer" : "Agent";

    Alert.alert(
      `Switch to ${targetLabel}?`,
      nextIsInstaller
        ? "Your account will switch to Installer mode immediately so you can manage installations and your team."
        : "Your account will switch to Agent mode immediately so you can submit leads and work as a field agent.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: `Switch to ${targetLabel}`,
          onPress: () => {
            void (async () => {
              setSwitchingRole(true);
              try {
                const result = await switchWorkRole({
                  userId: agentData.id,
                  isInstaller: nextIsInstaller,
                });
                if (!result.ok) {
                  Alert.alert(
                    "Could not switch role",
                    result.error || "Please try again.",
                  );
                  return;
                }
                await Promise.all([
                  clearAgentDataCache(),
                  clearDashboardDataCache(),
                ]);
                setAgentData((prev) =>
                  prev
                    ? {
                        ...prev,
                        is_installer: nextIsInstaller,
                        requested_is_installer: nextIsInstaller,
                      }
                    : prev,
                );
                Alert.alert(
                  "Role updated",
                  `You are now in ${targetLabel} mode.`,
                  [
                    {
                      text: "OK",
                      onPress: () =>
                        router.replace("/(tabs)/dashboard" as any),
                    },
                  ],
                );
              } finally {
                setSwitchingRole(false);
              }
            })();
          },
        },
      ],
    );
  }, [agentData, router, switchingRole]);
  const [totalRegistered, setTotalRegistered] = useState(0);
  const [totalInstalled, setTotalInstalled] = useState(0);
  const [balance, setBalance] = useState(0);
  const [notificationsGranted, setNotificationsGranted] = useState(true);
  const [notificationPromptVisible, setNotificationPromptVisible] = useState(false);
  const [notificationPromptVariant, setNotificationPromptVariant] = useState<
    "optional" | "required_for_leads"
  >("optional");
  const [ratingPromptVisible, setRatingPromptVisible] = useState(false);
  /** Combined Airtel + Safaricom installed commission (matches dashboard wallet). */
  const [totalEarningsKsh, setTotalEarningsKsh] = useState(0);
  const [paidFromLedgerKsh, setPaidFromLedgerKsh] = useState(0);
  const [isOffline, setIsOffline] = useState(false);
  const [leadsAvailable, setLeadsAvailable] = useState(false);
  const [canReceiveLeads, setCanReceiveLeads] = useState(false);
  const [togglingLeads, setTogglingLeads] = useState(false);
  const [googleLinked, setGoogleLinked] = useState(false);
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const pendingEnableLeadsRef = useRef(false);

  useEffect(() => {
    // Listen for auth state changes to handle logout immediately
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === "SIGNED_OUT" || !session) {
        // User signed out - navigate immediately
        router.replace("/login" as any);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadProfileData();
    }, []),
  );

  const loadProfileData = async () => {
    setIsLoading(true);
    try {
      // Check if online
      const online = await isOnline();
      setIsOffline(!online);

      // Get current user
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const currentUser = session?.user;

      if (!currentUser) {
        router.replace("/login" as any);
        return;
      }

      setUser(currentUser);
      setGoogleLinked(hasGoogleIdentity(currentUser.identities));

      // If offline, load from cache
      if (!online) {
        const cachedAgentData = await getCachedAgentData();
        const cachedDashboardData = await getCachedDashboardData();
        if (cachedAgentData) {
          setAgentData(cachedAgentData);
        }
        if (cachedDashboardData) {
          setTotalRegistered(cachedDashboardData.totalRegistered || 0);
          setTotalInstalled(cachedDashboardData.totalInstalled || 0);
          const w = cachedDashboardData.balance ?? 0;
          setPaidFromLedgerKsh(0);
          setBalance(w);
          setTotalEarningsKsh(w);
        } else if (cachedAgentData) {
          const w = cachedAgentData.available_balance || 0;
          setPaidFromLedgerKsh(0);
          setBalance(w);
          setTotalEarningsKsh(w);
        }
        setIsLoading(false);
        return;
      }

      // Online - load from cache first for fast display
      const cachedAgentData = await getCachedAgentData();
      const cachedDashboardData = await getCachedDashboardData();
      if (cachedAgentData) {
        setAgentData(cachedAgentData);
      }
      if (cachedDashboardData) {
        setTotalRegistered(cachedDashboardData.totalRegistered || 0);
        setTotalInstalled(cachedDashboardData.totalInstalled || 0);
        const w0 = cachedDashboardData.balance ?? 0;
        setPaidFromLedgerKsh(0);
        setBalance(w0);
        setTotalEarningsKsh(w0);
      }

      // Fetch fresh data from database
      const { data: agent, error: agentError } = await supabase
        .from("agents")
        .select("*")
        .eq("id", currentUser.id)
        .single();

      if (agentError) {
        console.error("Error loading agent data:", agentError);
      } else {
        setAgentData(agent);
      }

      const dispatchAvail = await fetchDispatchAvailability(currentUser.id);
      const permission = await getNotificationPermissionState();
      setCanReceiveLeads(dispatchAvail.canReceiveLeads);
      setNotificationsGranted(permission === "granted");

      if (dispatchAvail.isAvailable && permission !== "granted") {
        setLeadsAvailable(false);
        await setDispatchAvailability(currentUser.id, false);
      } else {
        setLeadsAvailable(dispatchAvail.isAvailable);
      }

      // Load registration statistics (Airtel + Safaricom)
      const [
        { count: airtelRegisteredCount },
        { count: safaricomRegisteredCount },
        { count: airtelInstalledCount },
        { count: safaricomInstalledCount },
      ] = await Promise.all([
        supabase
          .from("customer_registrations")
          .select("*", { count: "exact", head: true })
          .eq("agent_id", currentUser.id)
          .eq("commission_exempt", false),
        supabase
          .from("safaricom_registrations")
          .select("*", { count: "exact", head: true })
          .eq("agent_id", currentUser.id),
        supabase
          .from("customer_registrations")
          .select("*", { count: "exact", head: true })
          .eq("agent_id", currentUser.id)
          .eq("commission_exempt", false)
          .eq("status", "installed"),
        supabase
          .from("safaricom_registrations")
          .select("*", { count: "exact", head: true })
          .eq("agent_id", currentUser.id)
          .eq("status", "installed"),
      ]);

      setTotalRegistered(
        (airtelRegisteredCount ?? 0) + (safaricomRegisteredCount ?? 0)
      );
      setTotalInstalled((airtelInstalledCount ?? 0) + (safaricomInstalledCount ?? 0));

      try {
        const walletKsh = await fetchWalletCommissionKsh(currentUser.id);
        const { data: paymentRows, error: paymentsErr } = await supabase
          .from("agent_payments")
          .select("amount_ksh")
          .eq("agent_id", currentUser.id);
        const paidKsh =
          !paymentsErr && paymentRows?.length
            ? paymentRows.reduce(
                (sum, row) =>
                  sum +
                  Number((row as { amount_ksh?: number | string | null }).amount_ksh ?? 0),
                0
              )
            : 0;
        setPaidFromLedgerKsh(Math.max(0, Math.round(paidKsh)));
        setBalance(Math.max(0, walletKsh - Math.max(0, Math.round(paidKsh))));
        setTotalEarningsKsh(walletKsh);
      } catch (e) {
        console.warn("Profile wallet commission fetch:", e);
        const fallback = agent?.available_balance ?? cachedAgentData?.available_balance ?? 0;
        setPaidFromLedgerKsh(0);
        setBalance(fallback);
        setTotalEarningsKsh(fallback);
      }
    } catch (error) {
      console.error("Error loading profile data:", error);
    } finally {
      const permission = await getNotificationPermissionState();
      setNotificationsGranted(permission === "granted");
      setIsLoading(false);
    }
  };

  const onRefresh = async () => {
    // Don't refresh if offline
    const online = await isOnline();
    if (!online) {
      Alert.alert(
        "Offline",
        "You're currently offline. Please connect to the internet to refresh your profile data.",
        [{ text: "OK" }]
      );
      return;
    }
    
    setRefreshing(true);
    await loadProfileData();
    setRefreshing(false);
  };

  const handleLogout = () => {
    Alert.alert(
      "Logout",
      "Are you sure you want to logout?",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Logout",
          style: "destructive",
          onPress: async () => {
            try {
              const {
                data: { user },
              } = await supabase.auth.getUser();

              if (user?.id) {
                await setDispatchAvailability(user.id, false);
              }

              const token = await getDeviceToken(5_000);
              if (token) await unregisterDeviceToken(token);

              stopAgentHeartbeat();

              // Clear all caches
              await clearAgentDataCache();
              await clearDashboardDataCache();
              await clearNotificationsCache();
              await clearRegistrationsCache();

              // Sign out from Supabase
              const { error } = await supabase.auth.signOut();
              
              if (error) {
                console.error("Error logging out:", error);
                Alert.alert("Error", "Failed to logout. Please try again.");
                return;
              }

              // Navigate immediately after successful sign out
              // The auth state change listener will also handle this, but this ensures immediate navigation
              router.replace("/login" as any);
            } catch (error) {
              console.error("Error logging out:", error);
              Alert.alert("Error", "Failed to logout. Please try again.");
            }
          },
        },
      ]
    );
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      "Delete Account",
      "Are you sure you want to permanently delete your account?\n\nThis will delete:\n• Your profile and all data\n• All customer registrations\n• All notifications\n• Your earnings history\n\n⚠️ This action cannot be undone!",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Delete Account",
          style: "destructive",
          onPress: async () => {
            try {
              // Check if online
              const online = await isOnline();
              if (!online) {
                Alert.alert(
                  "Offline",
                  "You must be online to delete your account. Please connect to the internet and try again."
                );
                return;
              }

              // Clear all caches first
              await clearAgentDataCache();
              await clearDashboardDataCache();
              await clearNotificationsCache();
              await clearRegistrationsCache();

              // Get session for auth token (Edge Function requires it)
              const {
                data: { session },
              } = await supabase.auth.getSession();
              if (!session) {
                Alert.alert("Error", "Session expired. Please log in again and try again.");
                return;
              }

              // Call Edge Function to delete the user account
              const { data, error: deleteError } = await supabase.functions.invoke(
                "delete-user-account",
                {
                  headers: {
                    Authorization: `Bearer ${session.access_token}`,
                  },
                }
              );

              if (deleteError) {
                console.error("Error deleting account:", deleteError);

                // Extract actual error from Edge Function response body (error.context = Response)
                let errorMessage = deleteError.message;
                const response = (deleteError as { context?: Response }).context;
                if (response && typeof response.json === "function") {
                  try {
                    const body = await response.json();
                    const d = body.details ? `${body.error}: ${body.details}` : null;
                    errorMessage = d || body.error || body.details || body.message || errorMessage;
                  } catch (_) {
                    /* ignore parse error */
                  }
                }

                Alert.alert(
                  "Error",
                  errorMessage || "Failed to delete account. Please try again or contact support."
                );
                return;
              }

              // Sign out to clear local session
              await supabase.auth.signOut();

              // Navigate to login
              router.replace("/login" as any);
            } catch (error: any) {
              console.error("Error deleting account:", error);
              Alert.alert(
                "Error",
                error?.message || "An unexpected error occurred. Please try again or contact support."
              );
            }
          },
        },
      ]
    );
  };

  if (isLoading) {
    return (
      <View style={[styles.container, styles.loadingContainer]}>
        <ActivityIndicator size="large" color="#0066CC" />
        <Text style={styles.loadingText}>Loading profile...</Text>
      </View>
    );
  }

  const name = agentData?.name || user?.email || "Agent";
  const email = agentData?.email || user?.email || "";
  const initial = getInitial(agentData?.name, user?.email);
  const avatarSeed = getAgentAvatarSeed(
    agentData?.name,
    agentData?.email ?? user?.email,
    user?.id
  );
  const avatarStyle = getDiceBearStyleForName(agentData?.name);
  const statusInfo = getStatusInfo(agentData?.status || "pending");

  return (
    <View style={styles.container}>
      <NotificationEnablePrompt
        visible={notificationPromptVisible}
        agentId={user?.id}
        variant={notificationPromptVariant}
        onDismiss={() => {
          pendingEnableLeadsRef.current = false;
          setNotificationPromptVisible(false);
          setNotificationPromptVariant("optional");
        }}
        onEnabled={async () => {
          setNotificationPromptVisible(false);
          setNotificationsGranted(true);
          const wasPending = pendingEnableLeadsRef.current;
          pendingEnableLeadsRef.current = false;
          setNotificationPromptVariant("optional");
          if (wasPending && user?.id) {
            setTogglingLeads(true);
            const result = await setDispatchAvailability(user.id, true);
            setTogglingLeads(false);
            if (!result.success) {
              Alert.alert(
                "Could not update",
                result.error ?? "Please try again.",
              );
              return;
            }
            setLeadsAvailable(true);
          }
        }}
      />
      <AppRatingPrompt
        visible={ratingPromptVisible}
        onDismiss={() => setRatingPromptVisible(false)}
        onRated={async (score) => {
          await markAppRatingSubmitted(score);
          if (user?.id) {
            await submitAppRating(user.id, score);
          }
        }}
        onPlayStoreOpened={async () => {
          if (user?.id) {
            await markAppRatingPlayStoreOpened(user.id);
          }
        }}
        onComplete={() => setRatingPromptVisible(false)}
      />
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.headerSide} />
        <Text style={styles.headerTitle}>Profile</Text>
        <View style={styles.headerRight}>
          <View style={[styles.statusIndicator, isOffline ? styles.statusIndicatorOffline : styles.statusIndicatorOnline]}>
            <View style={[styles.statusDot, isOffline ? styles.statusDotOffline : styles.statusDotOnline]} />
            <Text style={[styles.statusText, isOffline ? styles.statusTextOffline : styles.statusTextOnline]}>
              {isOffline ? "Offline" : "Online"}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: getWamTabBarOffset(insets.bottom) },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#0066CC"
            colors={["#0066CC"]}
            enabled={!isOffline} // Disable pull-to-refresh when offline
          />
        }
      >
        {/* Profile Section */}
        <View style={styles.profileSection}>
          <View style={styles.avatarContainer}>
            <AgentAvatar
              seed={avatarSeed}
              style={avatarStyle}
              size={scaleWidth(100)}
              fallbackInitial={initial}
              containerStyle={styles.avatar}
            />
            <View
              style={[
                styles.statusBadge,
                { backgroundColor: statusInfo.bgColor },
              ]}
            >
              <Text style={[styles.statusBadgeIcon, { color: statusInfo.color }]}>
                {statusInfo.icon}
              </Text>
            </View>
          </View>

          <Text style={styles.name}>{name}</Text>
          <Text style={styles.email}>{email}</Text>

          {/* Status Badge */}
          <View
            style={[
              styles.statusChip,
              { backgroundColor: statusInfo.bgColor },
            ]}
          >
            <Text style={[styles.statusChipText, { color: statusInfo.color }]}>
              {statusInfo.label}
            </Text>
          </View>
        </View>

        {/* Statistics Section */}
        <View style={styles.statsSection}>
          <Text style={styles.sectionTitle}>Account Statistics</Text>
          <View style={styles.statsGrid}>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>
                KSh {balance.toLocaleString()}
              </Text>
              <Text style={styles.statLabel}>Available Balance</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>
                KSh {totalEarningsKsh.toLocaleString()}
              </Text>
              <Text style={styles.statLabel}>Total Earnings</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>
                KSh {paidFromLedgerKsh.toLocaleString()}
              </Text>
              <Text style={styles.statLabel}>Paid to You</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>{totalRegistered}</Text>
              <Text style={styles.statLabel}>Total Registered</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>{totalInstalled}</Text>
              <Text style={styles.statLabel}>Total Installed</Text>
            </View>
          </View>
        </View>

        {/* Contact Information */}
        <View style={styles.infoSection}>
          <View style={styles.sectionTitleRow}>
            <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>
              Contact Information
            </Text>
            <TouchableOpacity
              onPress={() => router.push("/edit-profile" as any)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.editLink}>Edit</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.infoCard}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Primary Phone</Text>
              <Text style={styles.infoValue}>
                {agentData?.airtel_phone || "Not provided"}
              </Text>
            </View>
            <View style={styles.infoDivider} />
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Safaricom Phone</Text>
              <Text style={styles.infoValue}>
                {agentData?.safaricom_phone || "Not provided"}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.infoSection}>
          <Text style={styles.sectionTitle}>Sign-in</Text>
          <View style={styles.infoCard}>
            <View style={styles.infoRow}>
              <View style={{ flex: 1, paddingRight: scaleWidth(12) }}>
                <Text style={styles.infoLabel}>Google</Text>
                <Text style={styles.leadsToggleHint}>
                  {googleLinked
                    ? "Connected — you can sign in with Google"
                    : "Connect Google to this account (use the same email)"}
                </Text>
              </View>
              {googleLinked ? (
                <Text style={[styles.infoValue, { color: "#2E7D32" }]}>
                  Connected
                </Text>
              ) : (
                <TouchableOpacity
                  disabled={linkingGoogle || isOffline}
                  onPress={async () => {
                    setLinkingGoogle(true);
                    try {
                      const { error } = await linkGoogleIdentity();
                      if (error) {
                        Alert.alert("Could not connect Google", error);
                        return;
                      }
                      const {
                        data: { user: refreshed },
                      } = await supabase.auth.getUser();
                      setGoogleLinked(
                        hasGoogleIdentity(refreshed?.identities),
                      );
                      if (hasGoogleIdentity(refreshed?.identities)) {
                        Alert.alert(
                          "Google connected",
                          "You can sign in with Google next time.",
                        );
                      }
                    } finally {
                      setLinkingGoogle(false);
                    }
                  }}
                >
                  {linkingGoogle ? (
                    <ActivityIndicator size="small" color="#0066CC" />
                  ) : (
                    <Text style={styles.editLink}>Connect</Text>
                  )}
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>

        <View style={styles.infoSection}>
          <View style={styles.sectionTitleRow}>
            <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>
              Location
            </Text>
          </View>
          <WorkingLocationRow
            workingPlace={agentData?.working_place}
            updatedAt={agentData?.working_place_updated_at}
            onUpdate={() =>
              router.push("/set-working-location?skipIntro=1" as any)
            }
          />
        </View>

        {/* Account Details */}
        <View style={styles.infoSection}>
          <Text style={styles.sectionTitle}>Account Details</Text>
          <View style={styles.infoCard}>
            {agentData?.status === "approved" && canReceiveLeads ? (
              <>
                <View style={styles.infoRow}>
                  <View style={{ flex: 1, paddingRight: scaleWidth(12) }}>
                    <Text style={styles.infoLabel}>
                      {leadsAvailable ? "Receiving leads" : "Leads paused"}
                    </Text>
                    <Text style={styles.leadsToggleHint}>
                      {isOffline
                        ? "Connect to the internet to change this"
                        : leadsAvailable
                          ? "New website offers can reach you now"
                          : "Tap to start receiving inbound offers"}
                    </Text>
                  </View>
                  <Switch
                    value={leadsAvailable}
                    onValueChange={async (value) => {
                      if (!user?.id) return;
                      if (isOffline) {
                        Alert.alert(
                          "You're offline",
                          "Connect to the internet to change lead availability.",
                        );
                        return;
                      }
                      if (value) {
                        const permission =
                          await getNotificationPermissionState();
                        if (permission !== "granted") {
                          pendingEnableLeadsRef.current = true;
                          setNotificationPromptVariant("required_for_leads");
                          setNotificationPromptVisible(true);
                          return;
                        }
                      }
                      setTogglingLeads(true);
                      const result = await setDispatchAvailability(
                        user.id,
                        value,
                      );
                      setTogglingLeads(false);
                      if (!result.success) {
                        Alert.alert(
                          "Could not update",
                          result.error ?? "Please try again.",
                        );
                        return;
                      }
                      setLeadsAvailable(value);
                    }}
                    disabled={togglingLeads || isOffline}
                    trackColor={{ false: "#CCCCCC", true: "#0066CC" }}
                    thumbColor="#FFFFFF"
                  />
                </View>
                <View style={styles.infoDivider} />
              </>
            ) : null}
            {agentData?.status === "approved" && !canReceiveLeads ? (
              <>
                <View style={styles.infoRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.infoLabel}>Inbound leads</Text>
                    <Text style={styles.leadsToggleHint}>
                      Admin has not enabled website leads for you yet. You can
                      use the app, but offers stay off until they turn on lead
                      dispatch.
                    </Text>
                  </View>
                </View>
                <View style={styles.infoDivider} />
              </>
            ) : null}
            {agentData?.status === "pending" ? (
              <>
                <View style={styles.infoRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.infoLabel}>Inbound leads</Text>
                    <Text style={styles.leadsToggleHint}>
                      Your account is pending admin approval. You cannot receive
                      website leads until you are approved and enabled for
                      dispatch.
                    </Text>
                  </View>
                </View>
                <View style={styles.infoDivider} />
              </>
            ) : null}
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Member Since</Text>
              <Text style={styles.infoValue}>
                {formatDate(agentData?.created_at)}
              </Text>
            </View>
            {agentData?.status === "approved" && !notificationsGranted ? (
              <>
                <View style={styles.infoDivider} />
                <TouchableOpacity
                  style={styles.infoRow}
                  onPress={() => setNotificationPromptVisible(true)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.infoLabel}>Notifications</Text>
                  <Text style={styles.notificationEnableLink}>
                    Off — tap to enable
                  </Text>
                </TouchableOpacity>
              </>
            ) : null}
            {agentData?.status === "approved" ? (
              <>
                <View style={styles.infoDivider} />
                <TouchableOpacity
                  style={styles.infoRow}
                  onPress={() => setRatingPromptVisible(true)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.infoLabel}>Rate the app</Text>
                  <Text style={styles.notificationEnableLink}>
                    Tap to leave feedback
                  </Text>
                </TouchableOpacity>
              </>
            ) : null}
            <View style={styles.infoDivider} />
            <TouchableOpacity
              style={styles.infoRow}
              onPress={() => router.push("/earnings-history" as any)}
              activeOpacity={0.7}
            >
              <Text style={styles.infoLabel}>Payment history</Text>
              <Text style={styles.notificationEnableLink}>View payouts</Text>
            </TouchableOpacity>
            <View style={styles.infoDivider} />
            <TouchableOpacity
              style={styles.infoRow}
              onPress={() => router.push("/privacy-policy" as any)}
              activeOpacity={0.7}
            >
              <Text style={styles.infoLabel}>Privacy policy</Text>
              <Text style={styles.notificationEnableLink}>How we use data</Text>
            </TouchableOpacity>
            <View style={styles.infoDivider} />
            <TouchableOpacity
              style={styles.infoRow}
              onPress={handleSwitchWorkRole}
              disabled={switchingRole || !agentData?.id}
              activeOpacity={0.7}
            >
              <Text style={styles.infoLabel}>
                Work role ({agentData?.is_installer ? "Installer" : "Agent"})
              </Text>
              <Text style={styles.notificationEnableLink}>
                {switchingRole
                  ? "Switching..."
                  : agentData?.is_installer
                    ? "Switch to Agent"
                    : "Switch to Installer"}
              </Text>
            </TouchableOpacity>
            <View style={styles.infoDivider} />
            <TouchableOpacity
              style={styles.infoRow}
              onPress={() => router.push("/team-invites" as any)}
              activeOpacity={0.7}
            >
              <Text style={styles.infoLabel}>Team invitations</Text>
              <Text style={styles.notificationEnableLink}>Inbox</Text>
            </TouchableOpacity>
            <View style={styles.infoDivider} />
            <TouchableOpacity
              style={styles.infoRow}
              onPress={() => router.push("/help" as any)}
              activeOpacity={0.7}
            >
              <Text style={styles.infoLabel}>Help & support</Text>
              <Text style={styles.notificationEnableLink}>FAQs & contact</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Logout Button */}
        <TouchableOpacity
          style={styles.logoutButton}
          onPress={handleLogout}
          activeOpacity={0.8}
        >
          <Text style={styles.logoutButtonText}>Logout</Text>
        </TouchableOpacity>

        {/* Danger Zone separator */}
        <View style={styles.dangerZoneSeparator}>
          <View style={styles.dangerZoneLine} />
          <Text style={styles.dangerZoneLabel}>Danger Zone</Text>
          <View style={styles.dangerZoneLine} />
        </View>
        <TouchableOpacity
          style={styles.deleteAccountButton}
          onPress={handleDeleteAccount}
          activeOpacity={0.8}
        >
          <Text style={styles.deleteAccountButtonText}>Delete Account</Text>
        </TouchableOpacity>

        {/* Bottom Spacing */}
        <View style={styles.bottomSpacing} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F7FA",
  },
  loadingContainer: {
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    fontFamily: "Inter_400Regular",
    color: "#666666",
  },
  header: {
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E0E0E0",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  headerSide: {
    width: 80,
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontFamily: "Poppins_600SemiBold",
    color: "#333333",
    textAlign: "center",
  },
  headerRight: {
    width: 80,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  statusIndicator: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 12,
    backgroundColor: "#F0F0F0",
  },
  statusIndicatorOnline: {
    backgroundColor: "#E8F5E9",
  },
  statusIndicatorOffline: {
    backgroundColor: "#FFF3E0",
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 4,
  },
  statusDotOnline: {
    backgroundColor: "#4CAF50",
  },
  statusDotOffline: {
    backgroundColor: "#FF9800",
  },
  statusText: {
    fontSize: 9,
    fontFamily: "Inter_500Medium",
  },
  statusTextOnline: {
    color: "#2E7D32",
  },
  statusTextOffline: {
    color: "#E65100",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 24,
    paddingBottom: scaleHeight(24),
  },
  profileSection: {
    alignItems: "center",
    marginBottom: 32,
  },
  avatarContainer: {
    position: "relative",
    marginBottom: 16,
  },
  avatar: {
    borderWidth: 4,
    shadowColor: "#000000",
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  statusBadge: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 3,
    borderColor: "#FFFFFF",
  },
  statusBadgeIcon: {
    fontSize: 16,
    fontWeight: "bold",
  },
  name: {
    fontSize: 24,
    fontFamily: "Poppins_700Bold",
    color: "#333333",
    marginBottom: 4,
    letterSpacing: 0.3,
  },
  email: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: "#666666",
    marginBottom: 12,
    letterSpacing: 0.2,
  },
  statusChip: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 20,
  },
  statusChipText: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.2,
  },
  statsSection: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 16,
    fontFamily: "Poppins_600SemiBold",
    color: "#333333",
    marginBottom: 12,
    letterSpacing: 0.3,
  },
  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  editLink: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
    color: "#0066CC",
  },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  statCard: {
    flex: 1,
    minWidth: "47%",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 16,
    alignItems: "center",
    shadowColor: "#000000",
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
    borderWidth: 1,
    borderColor: "#F0F0F0",
  },
  statValue: {
    fontSize: 20,
    fontFamily: "Poppins_700Bold",
    color: "#0066CC",
    marginBottom: 4,
    letterSpacing: 0.3,
  },
  statLabel: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    color: "#999999",
    textAlign: "center",
    letterSpacing: 0.2,
  },
  infoSection: {
    marginBottom: 24,
  },
  infoCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 16,
    shadowColor: "#000000",
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
    borderWidth: 1,
    borderColor: "#F0F0F0",
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 8,
  },
  infoLabel: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    color: "#666666",
    letterSpacing: 0.2,
  },
  infoValue: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: "#333333",
    textAlign: "right",
    flex: 1,
    marginLeft: 16,
    letterSpacing: 0.2,
  },
  notificationEnableLink: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
    color: "#0066CC",
    textAlign: "right",
    flex: 1,
    marginLeft: 16,
  },
  leadsToggleHint: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "#888888",
    marginTop: 2,
  },
  infoDivider: {
    height: 1,
    backgroundColor: "#F0F0F0",
    marginVertical: 4,
  },
  logoutButton: {
    backgroundColor: "#FF3B30",
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 32,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
    marginBottom: 12,
    shadowColor: "#FF3B30",
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  logoutButtonText: {
    fontSize: 16,
    fontFamily: "Poppins_600SemiBold",
    color: "#FFFFFF",
    letterSpacing: 0.3,
  },
  dangerZoneSeparator: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 24,
    marginTop: 24,
    marginBottom: 12,
  },
  dangerZoneLine: {
    flex: 1,
    height: 1,
    backgroundColor: "#E0E0E0",
  },
  dangerZoneLabel: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
    color: "#C62828",
    paddingHorizontal: 12,
    letterSpacing: 0.3,
  },
  deleteAccountButton: {
    backgroundColor: "transparent",
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 32,
    alignItems: "center",
    justifyContent: "center",
    marginHorizontal: 16,
    marginBottom: 24,
    borderWidth: 1.5,
    borderColor: "#DC3545",
  },
  deleteAccountButtonText: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
    color: "#DC3545",
    letterSpacing: 0.3,
  },
  bottomSpacing: {
    height: 20,
  },
});
