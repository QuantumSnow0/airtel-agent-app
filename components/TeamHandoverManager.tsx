import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { usePathname } from "expo-router";
import { TeamHandoverModal } from "./TeamHandoverModal";
import {
  canPresentIncomingPopup,
  setIncomingPopupActive,
  subscribeIncomingPopupChange,
} from "../lib/dispatch/incomingPopupCoordinator";
import { subscribeToTeamHandoverPrompts } from "../lib/dispatch/teamHandoverBridge";
import { mergeHandoverIntoQueue, type TeamLeadHandover } from "../lib/installer/teamLeadHandover";
import { fetchIncomingTeamLeadHandovers } from "../lib/installer/teamLeadHandoverService";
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

export function TeamHandoverManager() {
  const pathname = usePathname();
  const [modal, setModal] = useState<TeamLeadHandover | null>(null);
  const [visible, setVisible] = useState(false);
  const queueRef = useRef<TeamLeadHandover[]>([]);
  const visibleRef = useRef(false);
  const presentingRef = useRef(false);
  const pendingPromptRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    visibleRef.current = visible;
    setIncomingPopupActive("team_handover", visible);
  }, [visible]);

  useEffect(() => {
    return () => setIncomingPopupActive("team_handover", false);
  }, []);

  const presentFirst = useCallback((queue: TeamLeadHandover[]) => {
    if (AppState.currentState !== "active") return;
    if (!canPresentIncomingPopup("team_handover")) return;
    const next = queue.find((row) => !sessionDismissedIds.has(row.id));
    if (!next) {
      setVisible(false);
      setModal(null);
      return;
    }
    presentingRef.current = true;
    setModal(next);
    setVisible(true);
  }, []);

  const reload = useCallback(async (preferId?: string | null) => {
    const rows = await fetchIncomingTeamLeadHandovers();
    queueRef.current = rows;
    if (preferId) {
      const match = rows.find((row) => row.id === preferId);
      if (match) {
        queueRef.current = mergeHandoverIntoQueue(rows, match);
      }
    }
    presentFirst(queueRef.current);
  }, [presentFirst]);

  useEffect(() => {
    if (shouldSuppressOnRoute(pathname)) return;
    void reload(pendingPromptRef.current);
  }, [pathname, reload]);

  useEffect(() => {
    const unsubPrompt = subscribeToTeamHandoverPrompts((handoverId) => {
      pendingPromptRef.current = handoverId;
      void reload(handoverId);
    });
    const unsubPopup = subscribeIncomingPopupChange(() => {
      if (!visibleRef.current) void reload(pendingPromptRef.current);
    });
    let channel: ReturnType<typeof supabase.channel> | null = null;
    void supabase.auth.getUser().then(({ data }) => {
      const userId = data.user?.id;
      if (!userId) return;
      channel = supabase
        .channel(`team-handover-inbox-${userId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "team_lead_handovers",
            filter: `to_installer_id=eq.${userId}`,
          },
          () => {
            void reload(pendingPromptRef.current);
          },
        )
        .subscribe();
    });
    return () => {
      unsubPrompt();
      unsubPopup();
      if (channel) void supabase.removeChannel(channel);
    };
  }, [reload]);

  const closeAndAdvance = (id: string | null, dismissSession: boolean) => {
    if (id && dismissSession) sessionDismissedIds.add(id);
    presentingRef.current = false;
    setVisible(false);
    setModal(null);
    queueRef.current = queueRef.current.filter((row) => row.id !== id);
    presentFirst(queueRef.current);
  };

  return (
    <TeamHandoverModal
      visible={visible && !shouldSuppressOnRoute(pathname)}
      handover={modal}
      onNotNow={() => closeAndAdvance(modal?.id ?? null, true)}
      onDeclined={() => closeAndAdvance(modal?.id ?? null, true)}
      onAccepted={() => closeAndAdvance(modal?.id ?? null, true)}
      onTerminalUnavailable={() => closeAndAdvance(modal?.id ?? null, true)}
    />
  );
}
