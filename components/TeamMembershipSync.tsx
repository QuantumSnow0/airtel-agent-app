/**
 * Keeps installer Team / My Team and agent My Installer in sync.
 *
 * Tries Supabase Realtime on memberships + invitations.
 * Those tables are not in `supabase_realtime` publication today, so
 * AppState resume + a slow active-interval fallback remain required
 * until publication is added (do not apply from this client).
 */

import { useEffect, useRef } from "react";
import { AppState, type AppStateStatus } from "react-native";
import {
  notifyTeamInviteUiRefresh,
  notifyTeamInviteUiRefreshDebounced,
} from "../lib/dispatch/teamInviteBridge";
import { supabase } from "../lib/supabase";

const FALLBACK_POLL_MS = 25_000;

export function TeamMembershipSync() {
  const userIdRef = useRef<string | null>(null);
  const channelsRef = useRef<ReturnType<typeof supabase.channel>[]>([]);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    let mounted = true;

    const stopPoll = () => {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };

    const startPoll = () => {
      if (pollRef.current || AppState.currentState !== "active") return;
      pollRef.current = setInterval(() => {
        if (AppState.currentState === "active") {
          notifyTeamInviteUiRefreshDebounced(200);
        }
      }, FALLBACK_POLL_MS);
    };

    const teardown = () => {
      stopPoll();
      for (const ch of channelsRef.current) {
        supabase.removeChannel(ch);
      }
      channelsRef.current = [];
    };

    const setup = async (userId: string) => {
      teardown();
      userIdRef.current = userId;

      const channel = supabase
        .channel(`team-roster-${userId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "installer_team_memberships",
          },
          () => notifyTeamInviteUiRefreshDebounced(),
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "installer_team_invitations",
          },
          () => notifyTeamInviteUiRefreshDebounced(),
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            // Publication may still omit these tables; fallback poll stays on.
            startPoll();
          }
        });

      channelsRef.current = [channel];
      startPoll();
    };

    const boot = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!mounted || !session?.user) return;
      await setup(session.user.id);
    };

    void boot();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      teardown();
      userIdRef.current = null;
      if (session?.user) void setup(session.user.id);
    });

    const onAppState = (next: AppStateStatus) => {
      if (next === "active" && userIdRef.current) {
        notifyTeamInviteUiRefresh();
        startPoll();
      } else if (next !== "active") {
        stopPoll();
      }
    };
    const appSub = AppState.addEventListener("change", onAppState);

    return () => {
      mounted = false;
      subscription.unsubscribe();
      appSub.remove();
      teardown();
    };
  }, []);

  return null;
}
