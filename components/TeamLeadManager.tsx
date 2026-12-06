/**
 * Global LEAD_TEAM_ASSIGNED popup for installers.
 * Sequential queue. Does not create offers or change lead status.
 */

import { usePathname, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";
import {
  canPresentIncomingPopup,
  setIncomingPopupActive,
  subscribeIncomingPopupChange,
} from "../lib/dispatch/incomingPopupCoordinator";
import {
  subscribeToTeamLeadPrompts,
  type TeamLeadPromptOptions,
} from "../lib/dispatch/teamLeadBridge";
import {
  acknowledgeTeamLeadPopup,
  loadTeamLeadPopupAcks,
} from "../lib/installer/teamLeadPopupAck";
import {
  filterTeamLeadQueue,
  isEligibleForTeamLeadPopup,
  mergeTeamLeadIntoQueue,
  type IncomingTeamLeadQueueItem,
} from "../lib/installer/teamLeadQueue";
import {
  fetchAuthorizedIncomingTeamLead,
  fetchRecentTeamAssignedLeadIds,
  type IncomingTeamLeadDetail,
} from "../lib/installer/teamLeadService";
import { playLeadOfferPing } from "../lib/services/leadAlertService";
import { supabase } from "../lib/supabase";
import { TeamLeadModal } from "./TeamLeadModal";

const sessionSoundPlayedIds = new Set<string>();
const LOOKBACK_MS = 6 * 60 * 60 * 1000;

function shouldSuppressOnRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return (
    pathname.includes("set-working-location") ||
    pathname.includes("complete-profile") ||
    pathname.includes("google-auth") ||
    pathname.includes("auth/callback")
  );
}

export function TeamLeadManager() {
  const router = useRouter();
  const pathname = usePathname();
  const [detail, setDetail] = useState<IncomingTeamLeadDetail | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [queueTotal, setQueueTotal] = useState(0);
  const [queueIndex, setQueueIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [eligible, setEligible] = useState(false);

  const installerIdRef = useRef<string | null>(null);
  const eligibleRef = useRef(false);
  const channelsRef = useRef<ReturnType<typeof supabase.channel>[]>([]);
  const queueRef = useRef<IncomingTeamLeadQueueItem[]>([]);
  const modalVisibleRef = useRef(false);
  const currentIdRef = useRef<string | null>(null);
  const pendingPromptRef = useRef<
    { leadId: string | null; options?: TeamLeadPromptOptions } | undefined
  >(undefined);
  const presentingRef = useRef(false);
  const pausedForOfferRef = useRef(false);
  const acksRef = useRef<Set<string>>(new Set());
  const acksReadyRef = useRef(false);

  useEffect(() => {
    modalVisibleRef.current = modalVisible;
    setIncomingPopupActive("team_lead", modalVisible);
  }, [modalVisible]);

  useEffect(() => {
    return () => setIncomingPopupActive("team_lead", false);
  }, []);

  const hideSheet = useCallback(() => {
    setModalVisible(false);
    setDetail(null);
    currentIdRef.current = null;
    setError(null);
  }, []);

  const persistAck = useCallback(async (leadId: string) => {
    acksRef.current.add(leadId);
    const installerId = installerIdRef.current;
    if (!installerId) return;
    await acknowledgeTeamLeadPopup(installerId, leadId);
  }, []);

  const presentLead = useCallback(
    async (
      leadId: string,
      queue: IncomingTeamLeadQueueItem[],
      index: number,
      playSound: boolean,
    ) => {
      const installerId = installerIdRef.current;
      if (!installerId) return;
      if (AppState.currentState !== "active") return;
      if (!canPresentIncomingPopup("team_lead")) {
        pausedForOfferRef.current = true;
        queueRef.current = queue;
        setQueueTotal(queue.length);
        return;
      }

      if (acksRef.current.has(leadId)) {
        const next = queue.filter((item) => item.leadId !== leadId);
        queueRef.current = next;
        setQueueTotal(next.length);
        if (next[0]) {
          await presentLead(next[0].leadId, next, 0, false);
        } else {
          hideSheet();
        }
        return;
      }

      setLoading(true);
      setError(null);
      const result = await fetchAuthorizedIncomingTeamLead(installerId, leadId);
      setLoading(false);

      if (acksRef.current.has(leadId)) {
        const next = queue.filter((item) => item.leadId !== leadId);
        queueRef.current = next;
        setQueueTotal(next.length);
        if (next[0]) {
          await presentLead(next[0].leadId, next, 0, false);
        } else {
          hideSheet();
        }
        return;
      }

      if (result.unauthorized) {
        await persistAck(leadId);
        const next = queue.filter((item) => item.leadId !== leadId);
        queueRef.current = next;
        setQueueTotal(next.length);
        if (next[0]) {
          await presentLead(next[0].leadId, next, 0, false);
        } else {
          hideSheet();
        }
        return;
      }

      if (!result.detail) {
        hideSheet();
        return;
      }

      queueRef.current = queue;
      setQueueTotal(queue.length);
      setQueueIndex(index + 1);
      currentIdRef.current = leadId;
      setDetail(result.detail);
      setModalVisible(true);
      pausedForOfferRef.current = false;
      if (playSound && !sessionSoundPlayedIds.has(leadId)) {
        sessionSoundPlayedIds.add(leadId);
        void playLeadOfferPing();
      }
    },
    [hideSheet, persistAck],
  );

  const refreshAndPresent = useCallback(
    async (preferredId?: string | null, playSound = false) => {
      const installerId = installerIdRef.current;
      if (!installerId || !eligibleRef.current || !acksReadyRef.current) return;
      if (presentingRef.current) return;
      presentingRef.current = true;
      try {
        const since = new Date(Date.now() - LOOKBACK_MS).toISOString();
        let ids = await fetchRecentTeamAssignedLeadIds(installerId, since);
        if (preferredId) ids = [preferredId, ...ids.filter((id) => id !== preferredId)];
        const acks = acksRef.current;
        let live = filterTeamLeadQueue(
          ids.map((leadId) => ({ leadId })),
          acks,
        );

        if (
          preferredId &&
          !acks.has(preferredId) &&
          !live.some((i) => i.leadId === preferredId)
        ) {
          live = mergeTeamLeadIntoQueue(live, { leadId: preferredId });
          live = filterTeamLeadQueue(live, acks);
        }

        if (live.length === 0) {
          queueRef.current = [];
          setQueueTotal(0);
          setQueueIndex(0);
          hideSheet();
          return;
        }

        if (!canPresentIncomingPopup("team_lead")) {
          pausedForOfferRef.current = true;
          queueRef.current = live;
          setQueueTotal(live.length);
          return;
        }

        let start = 0;
        if (preferredId) {
          const idx = live.findIndex((i) => i.leadId === preferredId);
          if (idx >= 0) start = idx;
        } else if (currentIdRef.current && modalVisibleRef.current) {
          const idx = live.findIndex((i) => i.leadId === currentIdRef.current);
          if (idx >= 0) {
            queueRef.current = live;
            setQueueTotal(live.length);
            setQueueIndex(idx + 1);
            return;
          }
        }

        const rotated = [...live.slice(start), ...live.slice(0, start)];
        await presentLead(rotated[0].leadId, rotated, 0, playSound);
      } finally {
        presentingRef.current = false;
      }
    },
    [hideSheet, presentLead],
  );

  const advanceAfter = useCallback(
    async (removeId: string) => {
      await persistAck(removeId);
      const next = queueRef.current.filter((i) => i.leadId !== removeId);
      queueRef.current = next;
      if (next.length === 0) {
        setQueueTotal(0);
        setQueueIndex(0);
        hideSheet();
        return;
      }
      await presentLead(next[0].leadId, next, 0, false);
    },
    [hideSheet, persistAck, presentLead],
  );

  const handlePrompt = useCallback(
    async (leadId: string | null, options?: TeamLeadPromptOptions) => {
      if (!eligibleRef.current || !installerIdRef.current || !acksReadyRef.current) {
        pendingPromptRef.current = { leadId, options };
        return;
      }
      pendingPromptRef.current = undefined;
      const playSound = options?.playSound === true;

      if (leadId && acksRef.current.has(leadId)) return;

      if (leadId && modalVisibleRef.current) {
        if (
          currentIdRef.current === leadId ||
          queueRef.current.some((i) => i.leadId === leadId)
        ) {
          return;
        }
        const next = mergeTeamLeadIntoQueue(queueRef.current, { leadId });
        queueRef.current = next;
        setQueueTotal(next.length);
        return;
      }

      await refreshAndPresent(leadId, playSound);
    },
    [refreshAndPresent],
  );

  const teardownChannels = useCallback(() => {
    for (const ch of channelsRef.current) {
      supabase.removeChannel(ch);
    }
    channelsRef.current = [];
  }, []);

  const setupForInstaller = useCallback(
    async (userId: string) => {
      const { data: agent } = await supabase
        .from("agents")
        .select("status, is_installer")
        .eq("id", userId)
        .maybeSingle();

      const eligible = isEligibleForTeamLeadPopup({
        isInstaller: !!agent?.is_installer,
        status: agent?.status ?? null,
      });
      eligibleRef.current = eligible;
      setEligible(eligible);
      installerIdRef.current = userId;
      acksReadyRef.current = false;
      teardownChannels();

      if (!eligible) {
        acksRef.current = new Set();
        queueRef.current = [];
        hideSheet();
        return;
      }

      acksRef.current = await loadTeamLeadPopupAcks(userId);
      acksReadyRef.current = true;

      await refreshAndPresent(undefined, false);

      if (pendingPromptRef.current !== undefined) {
        const queued = pendingPromptRef.current;
        pendingPromptRef.current = undefined;
        await handlePrompt(queued.leadId, queued.options);
      }

      const channel = supabase
        .channel(`team-leads-${userId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "notifications",
            filter: `agent_id=eq.${userId}`,
          },
          (payload) => {
            const row = payload.new as {
              type?: string;
              related_id?: string | null;
              metadata?: Record<string, unknown> | null;
            };
            if (row.type !== "LEAD_TEAM_ASSIGNED") return;
            if (AppState.currentState !== "active") return;
            const leadId =
              (typeof row.metadata?.leadId === "string" && row.metadata.leadId) ||
              (row.related_id ? String(row.related_id) : null);
            void handlePrompt(leadId, { playSound: true });
          },
        )
        .subscribe();

      channelsRef.current = [channel];
    },
    [handlePrompt, hideSheet, refreshAndPresent, teardownChannels],
  );

  useEffect(() => {
    return subscribeToTeamLeadPrompts((leadId, options) => {
      void handlePrompt(leadId, options);
    });
  }, [handlePrompt]);

  useEffect(() => {
    return subscribeIncomingPopupChange(() => {
      if (!eligibleRef.current) return;
      if (canPresentIncomingPopup("team_lead")) {
        if (
          pausedForOfferRef.current &&
          queueRef.current.length > 0 &&
          !modalVisibleRef.current
        ) {
          pausedForOfferRef.current = false;
          const first = queueRef.current[0];
          void presentLead(first.leadId, queueRef.current, 0, false);
        }
        return;
      }
      if (modalVisibleRef.current) {
        pausedForOfferRef.current = true;
        setModalVisible(false);
      }
    });
  }, [presentLead]);

  useEffect(() => {
    let mounted = true;
    const trySetup = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!mounted || !session?.user) return;
      await setupForInstaller(session.user.id);
    };
    void trySetup();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      teardownChannels();
      installerIdRef.current = null;
      eligibleRef.current = false;
      acksReadyRef.current = false;
      acksRef.current = new Set();
      setEligible(false);
      if (session?.user) {
        void setupForInstaller(session.user.id);
      } else {
        sessionSoundPlayedIds.clear();
        hideSheet();
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
      teardownChannels();
    };
  }, [hideSheet, setupForInstaller, teardownChannels]);

  useEffect(() => {
    if (shouldSuppressOnRoute(pathname) || pathname?.includes("/lead/")) return;
    if (
      eligibleRef.current &&
      queueRef.current.length > 0 &&
      !modalVisibleRef.current &&
      canPresentIncomingPopup("team_lead")
    ) {
      const first = queueRef.current[0];
      void presentLead(first.leadId, queueRef.current, 0, false);
    }
  }, [pathname, presentLead]);

  useEffect(() => {
    const onAppState = (next: AppStateStatus) => {
      if (next === "active" && installerIdRef.current && eligibleRef.current) {
        void refreshAndPresent(
          modalVisibleRef.current ? currentIdRef.current : undefined,
          false,
        );
      }
    };
    const sub = AppState.addEventListener("change", onAppState);
    return () => sub.remove();
  }, [refreshAndPresent]);

  if (shouldSuppressOnRoute(pathname) || !eligible) {
    return null;
  }

  return (
    <TeamLeadModal
      visible={modalVisible}
      detail={detail}
      queueIndex={queueIndex}
      queueTotal={queueTotal}
      loading={loading}
      error={error}
      onViewLead={() => {
        const id = currentIdRef.current ?? detail?.leadId;
        if (!id) return;
        void (async () => {
          await persistAck(id);
          queueRef.current = queueRef.current.filter((i) => i.leadId !== id);
          setQueueTotal(queueRef.current.length);
          hideSheet();
          router.push(`/lead/${id}` as any);
        })();
      }}
      onDismiss={() => {
        const id = currentIdRef.current;
        if (id) void advanceAfter(id);
        else hideSheet();
      }}
    />
  );
}
