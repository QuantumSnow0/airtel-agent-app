import { MaterialIcons } from "@expo/vector-icons";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useState } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getCachedAgentData } from "../lib/cache/agentCache";
import { operationalIsInstaller } from "../lib/auth/workRoleCopy";
import { fetchActiveOffers } from "../lib/services/leadDispatchService";
import { supabase } from "../lib/supabase";
import { scaleFont, scaleHeight, scaleWidth } from "../lib/utils/responsive";
import { RegisterChooserModal } from "./installer-home/RegisterChooserModal";

const AIRTEL_RED = "#E11900";
const BAR_BG = "#FFFFFF";
const LABEL_INACTIVE = "#64748B";
const ICON_INACTIVE = "#475569";
const BORDER = "#E8ECF0";

type TabKey =
  | "dashboard"
  | "leads"
  | "registrations"
  | "activity"
  | "team"
  | "profile";

const TAB_CONFIG: Record<
  TabKey,
  { title: string; icon: keyof typeof MaterialIcons.glyphMap }
> = {
  dashboard: { title: "Home", icon: "home" },
  leads: { title: "Leads", icon: "layers" },
  registrations: { title: "Records", icon: "receipt-long" },
  activity: { title: "Activity", icon: "history" },
  team: { title: "Team", icon: "groups" },
  profile: { title: "Profile", icon: "person-outline" },
};

/** Approximate total height above safe area — for FAB / scroll padding */
export function getWamTabBarOffset(insetsBottom: number): number {
  return scaleHeight(78) + Math.max(insetsBottom, scaleHeight(10));
}

export function WamTabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const [offerCount, setOfferCount] = useState(0);
  const [isInstaller, setIsInstaller] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);

  const bottomInset = Math.max(
    insets.bottom,
    Platform.OS === "android" ? scaleHeight(12) : scaleHeight(8),
  );

  const refreshRole = useCallback(async () => {
    const cached = await getCachedAgentData();
    if (cached) {
      setIsInstaller(operationalIsInstaller(cached));
    }
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase
      .from("agents")
      .select("is_installer, is_admin, is_super_admin, work_role_confirmed_at")
      .eq("id", user.id)
      .maybeSingle();
    if (data) {
      setIsInstaller(operationalIsInstaller(data));
    }
  }, []);

  const refreshOfferCount = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setOfferCount(0);
      return;
    }
    const { offers } = await fetchActiveOffers(user.id);
    setOfferCount(offers.length);
  }, []);

  useEffect(() => {
    void refreshRole();
    void refreshOfferCount();

    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    void (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || cancelled) return;

      channel = supabase
        .channel(`tab-bar-lead-offers-${user.id}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "lead_offers",
            filter: `agent_id=eq.${user.id}`,
          },
          () => {
            void refreshOfferCount();
          },
        )
        .subscribe();
    })();

    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [refreshOfferCount, refreshRole]);

  useEffect(() => {
    void refreshOfferCount();
    void refreshRole();
  }, [state.index, refreshOfferCount, refreshRole]);

  const activeColor = AIRTEL_RED;

  const renderTab = (routeName: TabKey) => {
    const route = state.routes.find((r) => r.name === routeName);
    if (!route) return null;
    const index = state.routes.findIndex((r) => r.key === route.key);
    const focused = state.index === index;
    const config = TAB_CONFIG[routeName];
    const showBadge = routeName === "leads" && offerCount > 0;

    const onPress = () => {
      const event = navigation.emit({
        type: "tabPress",
        target: route.key,
        canPreventDefault: true,
      });
      if (!focused && !event.defaultPrevented) {
        if (Platform.OS !== "web") {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
        try {
          if ("jumpTo" in navigation && typeof navigation.jumpTo === "function") {
            navigation.jumpTo(route.name, route.params);
          } else {
            navigation.navigate(route.name, route.params);
          }
        } catch (error) {
          console.warn("tab navigation failed", route.name, error);
        }
      }
    };

    return (
      <Pressable
        key={route.key}
        accessibilityRole="button"
        accessibilityState={focused ? { selected: true } : {}}
        accessibilityLabel={
          showBadge ? `${config.title}, ${offerCount} offers` : config.title
        }
        onPress={onPress}
        style={styles.tab}
      >
        <View style={styles.tabInner}>
          <View
            style={[
              styles.iconWrap,
              focused && {
                backgroundColor: "rgba(225, 25, 0, 0.12)",
              },
            ]}
          >
            <MaterialIcons
              name={config.icon}
              size={scaleWidth(focused ? 24 : 22)}
              color={focused ? activeColor : ICON_INACTIVE}
            />
            {showBadge ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {offerCount > 9 ? "9+" : offerCount}
                </Text>
              </View>
            ) : null}
          </View>
          <Text
            style={[
              styles.label,
              styles.labelFont,
              focused && { color: activeColor },
            ]}
            numberOfLines={1}
          >
            {config.title}
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <>
      <View style={[styles.bar, { paddingBottom: bottomInset }]}>
        {isInstaller ? (
          <>
            {renderTab("dashboard")}
            {renderTab("leads")}
            <View style={styles.fabSlot}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Register"
                onPress={() => {
                  if (Platform.OS !== "web") {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  }
                  setRegisterOpen(true);
                }}
                style={styles.fab}
              >
                <MaterialIcons name="add" size={scaleWidth(28)} color="#FFFFFF" />
              </Pressable>
              <Text style={[styles.label, styles.labelFont, styles.fabLabel]}>
                Register
              </Text>
            </View>
            {renderTab("team")}
            {renderTab("profile")}
          </>
        ) : (
          <>
            {renderTab("dashboard")}
            {renderTab("leads")}
            <View style={styles.fabSlot}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Register"
                onPress={() => {
                  if (Platform.OS !== "web") {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  }
                  setRegisterOpen(true);
                }}
                style={styles.fab}
              >
                <MaterialIcons name="add" size={scaleWidth(28)} color="#FFFFFF" />
              </Pressable>
              <Text style={[styles.label, styles.labelFont, styles.fabLabel]}>
                Register
              </Text>
            </View>
            {renderTab("activity")}
            {renderTab("profile")}
          </>
        )}
      </View>

      <RegisterChooserModal
        visible={registerOpen}
        onClose={() => setRegisterOpen(false)}
        isInstaller={isInstaller}
      />
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "flex-end",
    backgroundColor: BAR_BG,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: BORDER,
    paddingTop: scaleHeight(8),
    paddingHorizontal: scaleWidth(4),
    ...Platform.select({
      ios: {
        shadowColor: "#0F172A",
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.06,
        shadowRadius: 12,
      },
      android: {
        elevation: 12,
      },
      default: {},
    }),
  },
  tab: {
    flex: 1,
  },
  tabInner: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: scaleHeight(6),
    paddingHorizontal: scaleWidth(4),
    minHeight: scaleHeight(58),
  },
  iconWrap: {
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
    width: scaleWidth(42),
    height: scaleWidth(42),
    borderRadius: scaleWidth(21),
    marginBottom: scaleHeight(2),
  },
  fabSlot: {
    flex: 1,
    alignItems: "center",
    justifyContent: "flex-end",
    paddingBottom: scaleHeight(6),
  },
  fab: {
    width: scaleWidth(56),
    height: scaleWidth(56),
    borderRadius: scaleWidth(28),
    backgroundColor: AIRTEL_RED,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -scaleHeight(22),
    marginBottom: scaleHeight(2),
    ...Platform.select({
      ios: {
        shadowColor: "#E11900",
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.35,
        shadowRadius: 10,
      },
      android: {
        elevation: 8,
      },
      default: {},
    }),
  },
  fabLabel: {
    color: LABEL_INACTIVE,
  },
  badge: {
    position: "absolute",
    top: scaleHeight(2),
    right: scaleWidth(0),
    minWidth: scaleWidth(16),
    height: scaleWidth(16),
    borderRadius: scaleWidth(8),
    backgroundColor: "#E60012",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: scaleWidth(3),
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
  },
  badgeText: {
    color: "#FFFFFF",
    fontSize: scaleFont(9),
    fontFamily: "Inter_600SemiBold",
    lineHeight: scaleFont(11),
  },
  label: {
    fontSize: scaleFont(10),
    color: LABEL_INACTIVE,
    letterSpacing: 0.15,
  },
  labelFont: {
    fontFamily: "Inter_700Bold",
  },
});
