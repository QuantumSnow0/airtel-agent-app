/**
 * Global TEAM_INVITATION popup (agents only).
 * Sequential queue — never overlapping modals.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { usePathname } from "expo-router";
import { TeamInviteModal } from "./TeamInviteModal";
import {
  canPresentIncomingPopup,
  setIncomingPopupActive,
  subscribeIncomingPopupChange,
} from "../lib/dispatch/incomingPopupCoordinator";
import {
  notifyTeamInviteUiRefresh,
  subscribeToTeamInvitePrompts,
} from "../lib/dispatch/teamInviteBridge";
import {
  filterPopupInviteQueue,
  isEligibleForTeamInvitePopup,
  mergeInviteIntoQueue,
} from "../lib/installer/teamInviteQueue";
import {
  fetchIncomingInvitationById,
  fetchIncomingTeamInvitations,
} from "../lib/installer/teamService";
import type { IncomingTeamInvitation } from "../lib/installer/teamTypes";
import { supabase } from "../lib/supabase";

const sessionDismissedIds = new Set<string>();

function shouldSuppressOnRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return (
    pathname.includes("set-working-location") ||
    pathname.includes("complete-profile") ||
    pathname.includes("google-auth") ||
    pathname.includes("auth/callback")
  );
}

export function TeamInviteManager() {
  const pathname = usePathname();
  const [modalInvite, setModalInvite] = useState<IncomingTeamInvitation | null>(
    null,
  );
  const [modalVisible, setModalVisible] = useState(false);
  const [queueTotal, setQueueTotal] = useState(0);
  const [queueIndex, setQueueIndex] = useState(0);
  const [eligible, setEligible] = useState(false);

  const agentIdRef = useRef<string | null>(null);
  const eligibleRef = useRef(false);
  const channelsRef = useRef<ReturnType<typeof supabase.channel>[]>([]);
  const queueRef = useRef<IncomingTeamInvitation[]>([]);
  const modalVisibleRef = useRef(false);
  const currentIdRef = useRef<string | null>(null);
  const pendingPromptRef = useRef<string | null | undefined>(undefined);
  const presentingRef = useRef(false);

  useEffect(() => {
    modalVisibleRef.current = modalVisible;
    setIncomingPopupActive("team_invite", modalVisible);
  }, [modalVisible]);

  useEffect(() => {
    return () => setIncomingPopupActive("team_invite", false);
  }, []);

  const clearModal = useCallback(() => {
    setModalVisible(false);
    setModalInvite(null);
    currentIdRef.current = null;
  }, []);

  const presentAt = useCallback(
    (queue: IncomingTeamInvitation[], index: number) => {
      if (AppState.currentState !== "active") return;
      if (!canPresentIncomingPopup("team_invite")) return;
      const invite = queue[index];
      if (!invite) {
        queueRef.current = [];
        setQueueTotal(0);
        setQueueIndex(0);
        clearModal();
        return;
      }
      queueRef.current = queue;
      setQueueTotal(queue.length);
      setQueueIndex(index + 1);
      currentIdRef.current = invite.invitationId;
      setModalInvite(invite);
      setModalVisible(true);
    },
    [clearModal],
  );

  const refreshAndPresent = useCallback(
    async (preferredId?: string | null) => {
      const agentId = agentIdRef.current;
      if (!agentId || !eligibleRef.current) return;
      if (presentingRef.current) return;
      presentingRef.current = true;
      try {
        const { invitations } = await fetchIncomingTeamInvitations();
        let live = filterPopupInviteQueue(invitations, sessionDismissedIds);

        if (preferredId && !live.some((i) => i.invitationId === preferredId)) {
          const { invitation } = await fetchIncomingInvitationById(preferredId);
          if (
            invitation &&
            filterPopupInviteQueue([invitation], sessionDismissedIds).length
          ) {
            live = mergeInviteIntoQueue(live, invitation);
          }
        }

        if (live.length === 0) {
          queueRef.current = [];
          setQueueTotal(0);
          setQueueIndex(0);
          clearModal();
          return;
        }

        let start = 0;
        if (preferredId) {
          const idx = live.findIndex((i) => i.invitationId === preferredId);
          if (idx >= 0) start = idx;
        } else if (currentIdRef.current && modalVisibleRef.current) {
          const idx = live.findIndex(
            (i) => i.invitationId === currentIdRef.current,
          );
          if (idx >= 0) {
            queueRef.current = live;
            setQueueTotal(live.length);
            setQueueIndex(idx + 1);
            return;
          }
        }

        const rotated = [...live.slice(start), ...live.slice(0, start)];
        presentAt(rotated, 0);
      } finally {
        presentingRef.current = false;
      }
    },
    [clearModal, presentAt],
  );

  const advanceAfter = useCallback(
    (removeId: string, dismissForSession: boolean) => {
      if (dismissForSession) sessionDismissedIds.add(removeId);
      const next = queueRef.current.filter((i) => i.invitationId !== removeId);
      queueRef.current = next;
      if (next.length === 0) {
        setQueueTotal(0);
        setQueueIndex(0);
        clearModal();
        return;
      }
      presentAt(next, 0);
    },
    [clearModal, presentAt],
  );

  const handlePrompt = useCallback(
    async (invitationId: string | null) => {
      if (!eligibleRef.current) {
        pendingPromptRef.current = invitationId;
        return;
      }
      if (!agentIdRef.current) {
        pendingPromptRef.current = invitationId;
        return;
      }
      pendingPromptRef.current = undefined;

      if (invitationId && modalVisibleRef.current) {
        if (
          currentIdRef.current === invitationId ||
          queueRef.current.some((i) => i.invitationId === invitationId)
        ) {
          return;
        }
        const { invitation } = await fetchIncomingInvitationById(invitationId);
        if (
          invitation &&
          filterPopupInviteQueue([invitation], sessionDismissedIds).length
        ) {
          const next = mergeInviteIntoQueue(queueRef.current, invitation);
          queueRef.current = next;
          setQueueTotal(next.length);
        }
        return;
      }

      await refreshAndPresent(invitationId);
    },
    [refreshAndPresent],
  );

  const teardownChannels = useCallback(() => {
    for (const ch of channelsRef.current) {
      supabase.removeChannel(ch);
    }
    channelsRef.current = [];
  }, []);

  const setupForAgent = useCallback(
    async (userId: string) => {
      const { data: agent } = await supabase
        .from("agents")
        .select("status, is_installer")
        .eq("id", userId)
        .maybeSingle();

      const eligible = isEligibleForTeamInvitePopup({
        isInstaller: !!agent?.is_installer,
        status: agent?.status ?? null,
      });
      eligibleRef.current = eligible;
      setEligible(eligible);
      agentIdRef.current = userId;
      teardownChannels();

      if (!eligible) {
        queueRef.current = [];
        clearModal();
        return;
      }

      await refreshAndPresent(undefined);

      if (pendingPromptRef.current !== undefined) {
        const queued = pendingPromptRef.current;
        pendingPromptRef.current = undefined;
        await handlePrompt(queued);
      }

      const channel = supabase
        .channel(`team-invites-${userId}`)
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
            if (row.type !== "TEAM_INVITATION") return;
            if (AppState.currentState !== "active") return;
            const invitationId =
              (typeof row.metadata?.invitationId === "string" &&
                row.metadata.invitationId) ||
              (row.related_id ? String(row.related_id) : null);
            void handlePrompt(invitationId);
          },
        )
        .subscribe();

      channelsRef.current = [channel];
    },
    [clearModal, handlePrompt, refreshAndPresent, teardownChannels],
  );

  useEffect(() => {
    return subscribeToTeamInvitePrompts((invitationId) => {
      void handlePrompt(invitationId);
    });
  }, [handlePrompt]);

  useEffect(() => {
    return subscribeIncomingPopupChange(() => {
      if (!eligibleRef.current) return;
      if (!canPresentIncomingPopup("team_invite")) {
        if (modalVisibleRef.current) setModalVisible(false);
        return;
      }
      if (
        queueRef.current.length > 0 &&
        !modalVisibleRef.current &&
        AppState.currentState === "active"
      ) {
        presentAt(queueRef.current, 0);
      }
    });
  }, [presentAt]);

  useEffect(() => {
    let mounted = true;
    const trySetup = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!mounted || !session?.user) return;
      await setupForAgent(session.user.id);
    };
    void trySetup();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      teardownChannels();
      agentIdRef.current = null;
      eligibleRef.current = false;
      setEligible(false);
      if (session?.user) {
        void setupForAgent(session.user.id);
      } else {
        sessionDismissedIds.clear();
        clearModal();
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
      teardownChannels();
    };
  }, [clearModal, setupForAgent, teardownChannels]);

  useEffect(() => {
    const onAppState = (next: AppStateStatus) => {
      if (next === "active" && agentIdRef.current && eligibleRef.current) {
        void refreshAndPresent(
          modalVisibleRef.current ? currentIdRef.current : undefined,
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
    <TeamInviteModal
      visible={modalVisible}
      invitation={modalInvite}
      queueIndex={queueIndex}
      queueTotal={queueTotal}
      onNotNow={() => {
        const id = currentIdRef.current;
        if (id) advanceAfter(id, true);
        else clearModal();
      }}
      onDeclined={() => {
        notifyTeamInviteUiRefresh();
        const id = currentIdRef.current;
        if (id) advanceAfter(id, true);
        else clearModal();
      }}
      onAccepted={() => {
        sessionDismissedIds.clear();
        queueRef.current = [];
        setQueueTotal(0);
        setQueueIndex(0);
        clearModal();
        notifyTeamInviteUiRefresh();
      }}
      onTerminalUnavailable={() => {
        notifyTeamInviteUiRefresh();
        const id = currentIdRef.current;
        if (id) advanceAfter(id, true);
        else clearModal();
      }}
    />
  );
}
