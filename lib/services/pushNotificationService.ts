/**
 * Lead-offer alert delivery (v1).
 *
 * Three layers — do not rely on push alone:
 *   1. Supabase Realtime (`lead_offers` INSERT) → modal + in-app sound (primary, app open)
 *   2. Expo push (`send-push-notification`) → OS banner + sound (background / killed)
 *
 * Do not also present a local OS notification on `notifications` INSERT for LEAD_OFFER —
 * that duplicates the Expo push when the Realtime socket is still alive in background.
 *
 * Foreground: modal + playLeadOfferAlert() — no duplicate OS banner.
 * Background: hybrid FCM (sound + plain banner) + delayed Realtime rich upgrade (buttons).
 */

import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Linking, AppState, Platform } from "react-native";
import "../notifications/leadOfferBackgroundTask";
import { registerLeadOfferBackgroundNotificationTask } from "../notifications/leadOfferBackgroundTask";
import { supabase } from "../supabase";
import {
  extractOfferIdFromPushData,
  isLeadOfferNotificationData,
  promptLeadOfferModal,
} from "../dispatch/leadOfferBridge";
import {
  extractInvitationIdFromPushData,
  isTeamInvitationNotificationData,
  promptTeamInviteModal,
} from "../dispatch/teamInviteBridge";
import { promptTeamHandoverModal } from "../dispatch/teamHandoverBridge";
import {
  extractTeamLeadIdFromPushData,
  isTeamLeadAssignedNotificationData,
  promptTeamLeadModal,
} from "../dispatch/teamLeadBridge";
import {
  ANDROID_LEAD_OFFER_CHANNEL_ID,
  PUSH_LEAD_OFFER_SOUND_FILENAME,
} from "../config/leadAlertConfig";
import { presentLeadOfferOsNotification } from "../notifications/presentLeadOfferOsNotification";
import { requestRichLeadOfferUpgrade } from "../notifications/leadOfferUpgradeService";
import { ensureAndroidLeadOfferChannel } from "../notifications/leadOfferChannel";
import { leadOfferNotificationTag } from "../notifications/leadOfferCopy";
import {
  formatNotificationDisplay,
  mapDbNotification,
} from "../notifications/presentation";
import { teamChatCopyFromStoredNotification } from "../team-chat/teamChat";
import { ensureLeadOfferNotificationCategory } from "../notifications/leadOfferCategories";
import {
  LEAD_OFFER_ACTION_ACCEPT,
  LEAD_OFFER_ACTION_DECLINE,
  LEAD_OFFER_ACTION_DISMISS,
  LEAD_OFFER_ACTION_VIEW,
} from "../notifications/leadOfferNotification";

export {
  LEAD_OFFER_ACTION_ACCEPT,
  LEAD_OFFER_ACTION_DECLINE,
  LEAD_OFFER_ACTION_DISMISS,
  LEAD_OFFER_ACTION_VIEW,
};

/** Bundled via expo-notifications plugin `sounds` in app.json — push/background only. */
export const PUSH_LEAD_OFFER_SOUND = PUSH_LEAD_OFFER_SOUND_FILENAME;

/** True when running inside Expo Go (push token fetch often hangs or is unsupported). */
export function isExpoGo(): boolean {
  return Constants.appOwnership === "expo";
}

export type NotificationPermissionState = "granted" | "denied" | "undetermined";

/** General alerts: payments, registrations, account updates. */
export const ANDROID_NOTIFICATION_CHANNEL_ID = "wam_alerts";

/** @deprecated import ANDROID_LEAD_OFFER_CHANNEL_ID from leadAlertConfig */
export { ANDROID_LEAD_OFFER_CHANNEL_ID } from "../config/leadAlertConfig";
export { ensureAndroidLeadOfferChannel } from "../notifications/leadOfferChannel";

/** Urgent lead offers — MAX importance channel with custom alert sound. */

const presentedNotificationIds = new Set<string>();
const PRESENTED_NOTIFICATION_TTL_MS = 120_000;

function rememberPresentedNotification(id: string): void {
  presentedNotificationIds.add(id);
  setTimeout(() => presentedNotificationIds.delete(id), PRESENTED_NOTIFICATION_TTL_MS);
}

export function markNotificationAsPresented(id: string): void {
  rememberPresentedNotification(id);
}

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const data = notification.request.content.data as
      | Record<string, unknown>
      | undefined;
    const isLeadOffer = isLeadOfferNotificationData(data);
    const isTeamLead = isTeamLeadAssignedNotificationData(data);
    const appActive = AppState.currentState === "active";

    // App open → full-screen modal + in-app alert loop (not the notification shade).
    if (isTeamLead && appActive) {
      promptTeamLeadModal(extractTeamLeadIdFromPushData(data), {
        playSound: true,
      });
    } else if (isLeadOffer && appActive) {
      promptLeadOfferModal(extractOfferIdFromPushData(data));
    } else if (isLeadOffer && data) {
      requestRichLeadOfferUpgrade(data);
    }

    const suppressOsChrome =
      (isLeadOffer || isTeamLead) && appActive;

    return {
      shouldShowAlert: !suppressOsChrome,
      shouldPlaySound: isTeamLead && appActive ? false : true,
      shouldSetBadge: true,
      shouldShowBanner: !suppressOsChrome,
      shouldShowList: !suppressOsChrome,
    };
  },
});

export async function ensureAndroidNotificationChannel(): Promise<void> {
  if (Platform.OS !== "android") return;

  await Notifications.setNotificationChannelAsync(ANDROID_NOTIFICATION_CHANNEL_ID, {
    name: "Alerts",
    description: "Payments, registrations, and account updates",
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: "#0066CC",
    sound: "default",
    enableVibrate: true,
    showBadge: true,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
}

export async function ensureAllNotificationChannels(): Promise<void> {
  await ensureAndroidNotificationChannel();
  await ensureAndroidLeadOfferChannel();
  await ensureLeadOfferNotificationCategory();
  await registerLeadOfferBackgroundNotificationTask();
}

if (Platform.OS === "android") {
  void ensureLeadOfferNotificationCategory();
  AppState.addEventListener("change", (state) => {
    if (state === "active") {
      void ensureAndroidLeadOfferChannel();
    }
  });
}

export async function getNotificationPermissionState(): Promise<NotificationPermissionState> {
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status === "granted") return "granted";
    if (status === "denied") return "denied";
    return "undetermined";
  } catch {
    return "undetermined";
  }
}

export function getNotificationSettingsInstructions(): string {
  if (Platform.OS === "ios") {
    return "Go to Settings → WAM Apps → Notifications, then turn on Allow Notifications.";
  }
  return "Go to Settings → Apps → WAM Apps → Notifications, then allow notifications.";
}

async function registerDeviceTokenInBackground(agentId: string): Promise<void> {
  try {
    const token = await getDeviceToken();
    if (token) await registerDeviceToken(agentId, token);
  } catch (error) {
    console.warn("Background device token registration failed:", error);
  }
}

export async function enableNotificationsForAgent(
  agentId?: string,
): Promise<"granted" | "denied" | "settings_opened"> {
  await ensureAllNotificationChannels();

  const state = await getNotificationPermissionState();
  if (state === "granted") {
    if (agentId && !isExpoGo()) {
      void registerDeviceTokenInBackground(agentId);
    }
    return "granted";
  }

  if (state === "undetermined") {
    const { status } = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: true,
        allowSound: true,
      },
    });
    if (status === "granted") {
      if (agentId && !isExpoGo()) {
        void registerDeviceTokenInBackground(agentId);
      }
      return "granted";
    }
    if (status === "denied") {
      await Linking.openSettings();
      return "settings_opened";
    }
    return "denied";
  }

  await Linking.openSettings();
  return "settings_opened";
}

export async function requestNotificationPermissions(): Promise<boolean> {
  try {
    await ensureAllNotificationChannels();

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync({
        ios: {
          allowAlert: true,
          allowBadge: true,
          allowSound: true,
        },
      });
      finalStatus = status;
    }

    return finalStatus === "granted";
  } catch (error) {
    console.error("Error requesting notification permissions:", error);
    return false;
  }
}

export async function getDeviceToken(timeoutMs = 12_000): Promise<string | null> {
  if (isExpoGo()) {
    return null;
  }

  try {
    await ensureAllNotificationChannels();

    const projectId = "79ca40ff-774f-4322-bf65-0adc31b78223";
    const tokenPromise = Notifications.getExpoPushTokenAsync({ projectId });
    const timeoutPromise = new Promise<null>((resolve) => {
      setTimeout(() => resolve(null), timeoutMs);
    });

    const tokenData = await Promise.race([tokenPromise, timeoutPromise]);
    if (!tokenData) return null;
    return tokenData.data;
  } catch (error) {
    console.error("Error getting device token:", error);
    return null;
  }
}

export async function registerDeviceToken(
  agentId: string,
  token: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const deviceType = Platform.OS === "ios" ? "ios" : "android";

    const { data: existingToken, error: fetchError } = await supabase
      .from("device_tokens")
      .select("id, agent_id")
      .eq("token", token)
      .single();

    if (fetchError && fetchError.code !== "PGRST116") {
      console.error("Error checking existing token:", fetchError);
    }

    if (existingToken) {
      if (existingToken.agent_id !== agentId) {
        const { error: updateError } = await supabase
          .from("device_tokens")
          .update({
            agent_id: agentId,
            device_type: deviceType,
            is_active: true,
            last_used_at: new Date().toISOString(),
          })
          .eq("id", existingToken.id);

        if (updateError) {
          return { success: false, error: updateError.message };
        }
      } else {
        const { error: updateError } = await supabase
          .from("device_tokens")
          .update({
            last_used_at: new Date().toISOString(),
            is_active: true,
          })
          .eq("id", existingToken.id);

        if (updateError) {
          return { success: false, error: updateError.message };
        }
      }
    } else {
      const { error: insertError } = await supabase
        .from("device_tokens")
        .insert({
          agent_id: agentId,
          token,
          device_type: deviceType,
          is_active: true,
        });

      if (insertError) {
        return { success: false, error: insertError.message };
      }
    }

    // One active device per agent — stale tokens never receive lead offers.
    await supabase
      .from("device_tokens")
      .update({ is_active: false })
      .eq("agent_id", agentId)
      .neq("token", token);

    return { success: true };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return { success: false, error: message };
  }
}

export async function unregisterDeviceToken(
  token: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase
      .from("device_tokens")
      .update({ is_active: false })
      .eq("token", token);

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return { success: false, error: message };
  }
}

export type AgentNotificationRecord = {
  id: string;
  title: string;
  message: string;
  type?: string;
  related_id?: string | null;
  metadata?: Record<string, unknown> | null;
};

function isLeadOfferRecord(record: AgentNotificationRecord): boolean {
  return record.type === "LEAD_OFFER";
}

function isTeamInvitationRecord(record: AgentNotificationRecord): boolean {
  return record.type === "TEAM_INVITATION";
}

function isTeamLeadAssignedRecord(record: AgentNotificationRecord): boolean {
  return record.type === "LEAD_TEAM_ASSIGNED";
}

function isTeamHandoverRequestedRecord(record: AgentNotificationRecord): boolean {
  return record.type === "TEAM_LEAD_HANDOVER_REQUESTED";
}

async function scheduleOsNotification(
  record: AgentNotificationRecord,
  options: { channelId: string; sound: string },
): Promise<void> {
  if (!record.id || presentedNotificationIds.has(record.id)) return;

  const permission = await getNotificationPermissionState();
  if (permission !== "granted") return;

  rememberPresentedNotification(record.id);
  await ensureAllNotificationChannels();

  await Notifications.scheduleNotificationAsync({
    content: {
      title: record.title,
      body: record.message,
      sound: options.sound,
      data: {
        type: record.type,
        notificationId: record.id,
        relatedId: record.related_id ?? undefined,
        metadata: record.metadata ?? {},
      },
      priority: Notifications.AndroidNotificationPriority.MAX,
      ...(Platform.OS === "android" ? { channelId: options.channelId } : {}),
    },
    trigger:
      Platform.OS === "android"
        ? { channelId: options.channelId }
        : null,
  });
}

export async function presentLeadOfferNotification(
  record: AgentNotificationRecord,
): Promise<void> {
  const mapped = mapDbNotification({
    id: record.id,
    type: record.type ?? "LEAD_OFFER",
    title: record.title,
    message: record.message,
    is_read: true,
    created_at: new Date().toISOString(),
    related_id: record.related_id,
    metadata: record.metadata,
  });
  const display = formatNotificationDisplay(mapped);

  await scheduleOsNotification(
    {
      ...record,
      title: display.title,
      message: display.message,
    },
    {
      channelId: ANDROID_LEAD_OFFER_CHANNEL_ID,
      sound: PUSH_LEAD_OFFER_SOUND,
    },
  );
}

/** Re-ping while offer is pending and app is in background (not deduped). */
export async function presentLeadOfferReminder(offerId: string): Promise<void> {
  const permission = await getNotificationPermissionState();
  if (permission !== "granted") return;

  await ensureAllNotificationChannels();

  await Notifications.scheduleNotificationAsync({
    identifier: leadOfferNotificationTag(offerId),
    content: {
      title: "Lead offer waiting",
      subtitle: "Respond soon",
      body: "Still waiting for your response — accept or decline before it expires.",
      sound: PUSH_LEAD_OFFER_SOUND,
      categoryIdentifier: "LEAD_OFFER",
      data: {
        type: "LEAD_OFFER",
        metadata: { offerId },
      },
      priority: Notifications.AndroidNotificationPriority.MAX,
      color: "#E53935",
      ...(Platform.OS === "android"
        ? { channelId: ANDROID_LEAD_OFFER_CHANNEL_ID }
        : {}),
    },
    trigger:
      Platform.OS === "android"
        ? { channelId: ANDROID_LEAD_OFFER_CHANNEL_ID }
        : null,
  });
}

export async function presentLocalNotification(
  record: AgentNotificationRecord,
): Promise<void> {
  const payload =
    record.type === "TEAM_CHAT_MESSAGE"
      ? {
          ...record,
          ...teamChatCopyFromStoredNotification({
            title: record.title,
            message: record.message,
            metadata: (record.metadata ?? {}) as Record<string, unknown>,
          }),
        }
      : record;
  await scheduleOsNotification(payload, {
    channelId: ANDROID_NOTIFICATION_CHANNEL_ID,
    sound: "default",
  });
}

let notificationAlertsChannel: ReturnType<typeof supabase.channel> | null = null;

export function subscribeToNotificationAlerts(agentId: string): void {
  if (notificationAlertsChannel) {
    supabase.removeChannel(notificationAlertsChannel);
    notificationAlertsChannel = null;
  }

  notificationAlertsChannel = supabase
    .channel(`agent-notification-alerts-${agentId}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "notifications",
        filter: `agent_id=eq.${agentId}`,
      },
      (payload) => {
        const record = payload.new as AgentNotificationRecord | null;
        if (!record?.id) return;

        if (isLeadOfferRecord(record)) {
          const meta = (record.metadata ?? {}) as Record<string, unknown>;
          const offerId = String(meta.offerId ?? "");
          const preview = meta.preview as Record<string, unknown> | undefined;

          if (AppState.currentState === "active") {
            promptLeadOfferModal(offerId || null);
          } else if (Platform.OS === "android") {
            requestRichLeadOfferUpgrade({
              type: "LEAD_OFFER",
              offerId,
              notificationId: record.id,
              relatedId: record.related_id,
              title: record.title,
              message: record.message,
              product: preview?.product,
              metadata: meta,
            });
          }
          return;
        }

        if (isTeamInvitationRecord(record)) {
          const meta = (record.metadata ?? {}) as Record<string, unknown>;
          const invitationId =
            (typeof meta.invitationId === "string" && meta.invitationId) ||
            (record.related_id ? String(record.related_id) : null);
          if (AppState.currentState === "active") {
            promptTeamInviteModal(invitationId);
          }
          // Background: keep the existing Expo/OS TEAM_INVITATION push.
          return;
        }

        if (isTeamLeadAssignedRecord(record)) {
          const meta = (record.metadata ?? {}) as Record<string, unknown>;
          const leadId =
            (typeof meta.leadId === "string" && meta.leadId) ||
            (record.related_id ? String(record.related_id) : null);
          if (AppState.currentState === "active") {
            promptTeamLeadModal(leadId, { playSound: true });
          }
          // Background: Expo/OS LEAD_TEAM_ASSIGNED push already plays the lead sound.
          return;
        }

        if (isTeamHandoverRequestedRecord(record)) {
          const meta = (record.metadata ?? {}) as Record<string, unknown>;
          const handoverId =
            (typeof meta.handoverId === "string" && meta.handoverId) ||
            (record.related_id ? String(record.related_id) : null);
          if (AppState.currentState === "active") {
            promptTeamHandoverModal(handoverId);
          }
          return;
        }

        void presentLocalNotification(record);
      },
    )
    .subscribe();
}

export function unsubscribeFromNotificationAlerts(): void {
  if (notificationAlertsChannel) {
    supabase.removeChannel(notificationAlertsChannel);
    notificationAlertsChannel = null;
  }
}

export async function activateAgentNotifications(agentId: string): Promise<void> {
  subscribeToNotificationAlerts(agentId);

  const permission = await getNotificationPermissionState();
  if (permission !== "granted" || isExpoGo()) return;

  const token = await getDeviceToken();
  if (token) {
    await registerDeviceToken(agentId, token);
  }
}

let notificationListenersCleanup: (() => void) | null = null;

export function ensureNotificationListeners(
  onNotificationTapped: (response: Notifications.NotificationResponse) => void,
): void {
  if (notificationListenersCleanup) return;

  notificationListenersCleanup = setupNotificationListeners(
    (notification) => {
      const data = notification.request.content.data as
        | Record<string, unknown>
        | undefined;

      if (isTeamLeadAssignedNotificationData(data)) {
        if (AppState.currentState === "active") {
          promptTeamLeadModal(extractTeamLeadIdFromPushData(data), {
            playSound: true,
          });
        }
      } else if (isLeadOfferNotificationData(data)) {
        if (AppState.currentState === "active") {
          promptLeadOfferModal(extractOfferIdFromPushData(data));
        } else if (data) {
          requestRichLeadOfferUpgrade(data);
        }
      } else if (
        isTeamInvitationNotificationData(data) &&
        AppState.currentState === "active"
      ) {
        promptTeamInviteModal(extractInvitationIdFromPushData(data));
      }

      const notificationId = data?.notificationId;
      if (typeof notificationId === "string") {
        markNotificationAsPresented(notificationId);
      }
    },
    onNotificationTapped,
  );
}

export function teardownNotificationListeners(): void {
  notificationListenersCleanup?.();
  notificationListenersCleanup = null;
}

export function setupNotificationListeners(
  onNotificationReceived: (notification: Notifications.Notification) => void,
  onNotificationTapped: (response: Notifications.NotificationResponse) => void,
) {
  const foregroundSubscription = Notifications.addNotificationReceivedListener(
    (notification) => {
      onNotificationReceived(notification);
    },
  );

  const responseSubscription =
    Notifications.addNotificationResponseReceivedListener((response) => {
      onNotificationTapped(response);
    });

  return () => {
    foregroundSubscription.remove();
    responseSubscription.remove();
  };
}

export async function getLastNotificationResponse(): Promise<Notifications.NotificationResponse | null> {
  try {
    return await Notifications.getLastNotificationResponseAsync();
  } catch (error) {
    console.error("Error getting last notification response:", error);
    return null;
  }
}
