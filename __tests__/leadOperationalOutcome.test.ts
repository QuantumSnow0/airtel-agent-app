import { describe, expect, it } from "vitest";
import {
  applyContactedClearsFollowUp,
  applyFollowUpOutcome,
  applySerializedOutcome,
  applyUnsuccessfulOutcome,
  guardInstallerLeadAction,
  isLeadOperationalOutcomesEnabled,
  mutationCommitted,
  operationalOutcomesAccess,
  operationalOutcomesAllowedForActor,
  parseOperationalOutcomePilotInstallerIds,
  patchWritesAttribution,
  TEAM_UNSUCCESSFUL_BLOCKED_ACTIONS,
} from "../../admin-dashboard/supabase/functions/_shared/dispatch/lead-operational-outcome";

const BONFACE = "f700b74d-ac1e-4033-85d0-840df1087698";
const MARTIN = "965fa42e-bfaf-4f0b-824d-e0042e1348c4";
const PILOT = BONFACE;

const ACTOR = "installer-1";
const OTHER = "installer-2";
const AGENT = "agent-1";

function snapshot(
  partial: Partial<Parameters<typeof applyFollowUpOutcome>[0]["lead"]> = {},
): Parameters<typeof applyFollowUpOutcome>[0]["lead"] {
  return {
    assignedAgentId: ACTOR,
    attributedAgentId: AGENT,
    submittedByAgentId: AGENT,
    responsibleInstallerId: ACTOR,
    status: "assigned",
    callbackAt: null,
    source: "agent_own",
    metadata: { teamRouting: { mode: "direct_assign" } },
    ...partial,
  };
}

describe("server flag", () => {
  it("defaults Follow Up / Unsuccessful to disabled", () => {
    expect(isLeadOperationalOutcomesEnabled(undefined)).toBe(false);
    expect(isLeadOperationalOutcomesEnabled("")).toBe(false);
    expect(isLeadOperationalOutcomesEnabled("true")).toBe(true);
    expect(
      guardInstallerLeadAction({
        action: "follow_up",
        actorId: ACTOR,
        lead: snapshot(),
        operationalOutcomesEnabled: false,
      }),
    ).toMatchObject({ ok: false, status: 503, dispatch: false });
    expect(
      guardInstallerLeadAction({
        action: "kyc_completed",
        actorId: ACTOR,
        lead: snapshot(),
        operationalOutcomesEnabled: false,
      }).ok,
    ).toBe(true);
    expect(
      guardInstallerLeadAction({
        action: "installed",
        actorId: ACTOR,
        lead: snapshot(),
        operationalOutcomesEnabled: false,
      }).ok,
    ).toBe(true);
  });
});

describe("unsuccessful team-lead lock", () => {
  const locked = snapshot({
    metadata: {
      teamRouting: { mode: "direct_assign" },
      operationalUnsuccessful: {
        reasonId: "not_interested",
        at: "2026-11-23T11:00:00.000Z",
      },
    },
  });

  it("blocks release/defer and related installer actions with 409 and no dispatch", () => {
    for (const action of TEAM_UNSUCCESSFUL_BLOCKED_ACTIONS) {
      expect(
        guardInstallerLeadAction({
          action,
          actorId: ACTOR,
          lead: locked,
          operationalOutcomesEnabled: true,
        }),
      ).toMatchObject({ ok: false, status: 409, dispatch: false });
    }
  });

  it("allows an idempotent unsuccessful retry", () => {
    const applied = applyUnsuccessfulOutcome({
      lead: locked,
      actorId: ACTOR,
      reasonId: "not_interested",
      notes: "",
      now: "2026-11-23T12:00:00.000Z",
      operationalOutcomesEnabled: true,
    });
    expect(applied.ok && applied.patch.idempotent).toBe(true);
    expect(applied.ok && applied.patch.notify).toBe(false);
  });

  it("does not lock ordinary inbound defer/release after unsuccessful", () => {
    const inbound = snapshot({
      source: "website",
      attributedAgentId: null,
      submittedByAgentId: null,
      responsibleInstallerId: null,
      metadata: {
        operationalUnsuccessful: {
          reasonId: "not_interested",
          at: "2026-11-23T11:00:00.000Z",
        },
      },
    });
    expect(
      guardInstallerLeadAction({
        action: "defer",
        actorId: ACTOR,
        lead: inbound,
      }).ok,
    ).toBe(true);
    expect(
      guardInstallerLeadAction({
        action: "release",
        actorId: ACTOR,
        lead: inbound,
      }).ok,
    ).toBe(true);
    expect(
      guardInstallerLeadAction({
        action: "kyc_completed",
        actorId: ACTOR,
        lead: inbound,
      }),
    ).toMatchObject({ ok: false, status: 409 });
    expect(
      guardInstallerLeadAction({
        action: "installed",
        actorId: ACTOR,
        lead: inbound,
      }),
    ).toMatchObject({ ok: false, status: 409 });
    expect(
      guardInstallerLeadAction({
        action: "follow_up",
        actorId: ACTOR,
        lead: inbound,
        operationalOutcomesEnabled: true,
      }),
    ).toMatchObject({ ok: false, status: 409 });
  });

  it("rejects the originating agent as a writer while still allowing read-only snapshots", () => {
    expect(
      guardInstallerLeadAction({
        action: "unsuccessful",
        actorId: AGENT,
        lead: snapshot(),
        operationalOutcomesEnabled: true,
      }),
    ).toMatchObject({ ok: false, status: 403, dispatch: false });
  });
});

describe("patches and metadata", () => {
  it("does not write attribution fields and keeps teamRouting", () => {
    const applied = applyFollowUpOutcome({
      lead: snapshot({
        metadata: {
          teamRouting: { mode: "direct_assign", installerId: ACTOR },
          googlePlace: { name: "Meru" },
        },
      }),
      actorId: ACTOR,
      reasonId: "no_answer",
      notes: "",
      callbackAt: "2026-11-24T05:00:00.000Z",
      now: "2026-11-23T12:00:00.000Z",
      operationalOutcomesEnabled: true,
    });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(patchWritesAttribution(applied.patch as unknown as Record<string, unknown>)).toBe(
      false,
    );
    expect(applied.patch.metadata.teamRouting).toEqual({
      mode: "direct_assign",
      installerId: ACTOR,
    });
    expect(applied.patch.metadata.googlePlace).toEqual({ name: "Meru" });
    expect(
      Object.keys(applied.patch as unknown as Record<string, unknown>),
    ).not.toEqual(expect.arrayContaining(["commission_earned_ksh"]));
  });

  it("treats zero updated rows as uncommitted", () => {
    expect(mutationCommitted([])).toBe(false);
    expect(mutationCommitted(null)).toBe(false);
    expect(mutationCommitted([{ id: "lead-1" }])).toBe(true);
  });
});

describe("serialized concurrency", () => {
  it("lets a committed Unsuccessful win over a competing Follow Up", () => {
    let row = snapshot();
    const first = applySerializedOutcome(row, {
      kind: "unsuccessful",
      actorId: ACTOR,
      reasonId: "not_interested",
      notes: "",
      now: "2026-11-23T12:00:00.000Z",
      enabled: true,
    });
    row = first.row;
    const second = applySerializedOutcome(row, {
      kind: "follow_up",
      actorId: ACTOR,
      reasonId: "no_answer",
      notes: "",
      callbackAt: null,
      now: "2026-11-23T12:00:01.000Z",
      enabled: true,
    });
    expect(first.committed).toBe(true);
    expect(first.notify).toBe(true);
    expect(second.committed).toBe(false);
    expect(second.notify).toBe(false);
    expect(second.dispatch).toBe(false);
    expect(second.status).toBe(409);
  });

  it("makes identical concurrent follow-ups idempotent after the first commit", () => {
    let row = snapshot();
    const keys: string[] = [];
    const notifies: boolean[] = [];
    for (let i = 0; i < 2; i += 1) {
      const result = applySerializedOutcome(row, {
        kind: "follow_up",
        actorId: ACTOR,
        reasonId: "no_answer",
        notes: "",
        callbackAt: "2026-11-24T05:00:00.000Z",
        now: "2026-11-23T12:00:00.000Z",
        enabled: true,
      });
      row = result.row;
      notifies.push(result.notify);
      if (result.outcomeKey) keys.push(result.outcomeKey);
    }
    expect(notifies).toEqual([true, false]);
    expect(new Set(keys).size).toBe(1);
  });

  it("rejects an outcome after reassignment without notifying", () => {
    let row = snapshot();
    const moved = applySerializedOutcome(row, {
      kind: "reassign",
      assignedAgentId: OTHER,
    });
    row = moved.row;
    const outcome = applySerializedOutcome(row, {
      kind: "unsuccessful",
      actorId: ACTOR,
      reasonId: "not_interested",
      notes: "",
      now: "2026-11-23T12:00:00.000Z",
      enabled: true,
    });
    expect(outcome.committed).toBe(false);
    expect(outcome.notify).toBe(false);
    expect(outcome.status).toBe(403);
  });
});

describe("contacted and follow-up lifecycle", () => {
  it("clears Follow Up on Contacted without dropping the reason history", () => {
    const contacted = applyContactedClearsFollowUp({
      lead: snapshot({
        metadata: {
          teamRouting: { mode: "direct_assign" },
          operationalFollowUp: {
            reasonId: "no_answer",
            reasonLabel: "No Answer",
            at: "2026-11-23T10:00:00.000Z",
          },
        },
      }),
      actorId: ACTOR,
      now: "2026-11-23T12:00:00.000Z",
    });
    expect(contacted.ok).toBe(true);
    if (!contacted.ok) return;
    expect(
      (contacted.metadata.operationalFollowUp as { reasonId?: string }).reasonId,
    ).toBe("no_answer");
    expect(
      (contacted.metadata.operationalFollowUp as { clearedAt?: string }).clearedAt,
    ).toBe("2026-11-23T12:00:00.000Z");
  });

  it("does not notify a Contacted retry when already contacted and follow-up is cleared", () => {
    const contacted = applyContactedClearsFollowUp({
      lead: snapshot({
        status: "kyc_completed",
        metadata: { teamRouting: { mode: "direct_assign" } },
      }),
      actorId: ACTOR,
      now: "2026-11-23T12:00:00.000Z",
    });
    expect(contacted.ok && contacted.notify).toBe(false);
  });
});

describe("Bonface-only operational outcomes pilot", () => {
  const bonfaceLead = (
    partial: Partial<Parameters<typeof applyFollowUpOutcome>[0]["lead"]> = {},
  ) =>
    snapshot({
      assignedAgentId: BONFACE,
      attributedAgentId: MARTIN,
      submittedByAgentId: MARTIN,
      responsibleInstallerId: BONFACE,
      ...partial,
    });

  it("fails closed on empty or malformed allowlists and never treats wildcards as everyone", () => {
    expect(parseOperationalOutcomePilotInstallerIds("")).toEqual([]);
    expect(parseOperationalOutcomePilotInstallerIds("*,all,true")).toEqual([]);
    expect(parseOperationalOutcomePilotInstallerIds("not-a-uuid")).toEqual([]);
    expect(
      operationalOutcomesAllowedForActor({
        actorId: BONFACE,
        globalEnabled: false,
        pilotInstallerIdsRaw: "",
      }),
    ).toBe(false);
    expect(
      operationalOutcomesAllowedForActor({
        actorId: BONFACE,
        globalEnabled: false,
        pilotInstallerIdsRaw: "*",
      }),
    ).toBe(false);
    expect(
      parseOperationalOutcomePilotInstallerIds(`*, ${BONFACE}, junk`),
    ).toEqual([BONFACE]);
  });

  it("allows Bonface on an assigned lead when only the pilot list is set", () => {
    expect(
      guardInstallerLeadAction({
        action: "follow_up",
        actorId: BONFACE,
        lead: bonfaceLead(),
        operationalOutcomesEnabled: false,
        pilotInstallerIdsRaw: PILOT,
      }).ok,
    ).toBe(true);
    const applied = applyFollowUpOutcome({
      lead: bonfaceLead(),
      actorId: BONFACE,
      reasonId: "no_answer",
      notes: "",
      callbackAt: "2026-11-24T05:00:00.000Z",
      now: "2026-11-23T12:00:00.000Z",
      operationalOutcomesEnabled: false,
      pilotInstallerIdsRaw: PILOT,
    });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(patchWritesAttribution(applied.patch as unknown as Record<string, unknown>)).toBe(
      false,
    );
    expect(applied.patch.metadata.teamRouting).toEqual({ mode: "direct_assign" });
  });

  it("rejects Bonface when he is not the current assignee", () => {
    expect(
      guardInstallerLeadAction({
        action: "unsuccessful",
        actorId: BONFACE,
        lead: bonfaceLead({ assignedAgentId: OTHER }),
        operationalOutcomesEnabled: false,
        pilotInstallerIdsRaw: PILOT,
      }),
    ).toMatchObject({ ok: false, status: 403, dispatch: false });
  });

  it("rejects Martin as originating agent and another installer", () => {
    expect(
      guardInstallerLeadAction({
        action: "follow_up",
        actorId: MARTIN,
        lead: bonfaceLead(),
        operationalOutcomesEnabled: false,
        pilotInstallerIdsRaw: PILOT,
      }),
    ).toMatchObject({ ok: false, status: 403, dispatch: false });
    expect(
      guardInstallerLeadAction({
        action: "follow_up",
        actorId: OTHER,
        lead: snapshot({ assignedAgentId: OTHER }),
        operationalOutcomesEnabled: false,
        pilotInstallerIdsRaw: PILOT,
      }),
    ).toMatchObject({ ok: false, status: 403, dispatch: false });
  });

  it("does not enable all installers when the global flag stays false", () => {
    expect(
      operationalOutcomesAllowedForActor({
        actorId: OTHER,
        globalEnabled: false,
        pilotInstallerIdsRaw: PILOT,
      }),
    ).toBe(false);
    expect(
      operationalOutcomesAllowedForActor({
        actorId: BONFACE,
        globalEnabled: true,
        pilotInstallerIdsRaw: "",
      }),
    ).toBe(true);
  });

  it("returns 503 when the allowlist is missing or malformed", () => {
    expect(
      operationalOutcomesAccess({
        actorId: BONFACE,
        globalEnabled: false,
        pilotInstallerIdsRaw: "*",
      }),
    ).toMatchObject({ allowed: false, status: 503 });
    expect(
      guardInstallerLeadAction({
        action: "unsuccessful",
        actorId: BONFACE,
        lead: bonfaceLead(),
        operationalOutcomesEnabled: false,
        pilotInstallerIdsRaw: "all,true",
      }),
    ).toMatchObject({ ok: false, status: 503, dispatch: false });
  });

  it("cannot bypass the Unsuccessful lock or trigger pool dispatch", () => {
    const lockedPilot = bonfaceLead({
      metadata: {
        teamRouting: { mode: "direct_assign" },
        operationalUnsuccessful: {
          reasonId: "not_interested",
          at: "2026-11-23T11:00:00.000Z",
        },
      },
    });
    expect(
      guardInstallerLeadAction({
        action: "follow_up",
        actorId: BONFACE,
        lead: lockedPilot,
        operationalOutcomesEnabled: false,
        pilotInstallerIdsRaw: PILOT,
      }),
    ).toMatchObject({ ok: false, status: 409, dispatch: false });
    expect(
      guardInstallerLeadAction({
        action: "release",
        actorId: BONFACE,
        lead: lockedPilot,
        operationalOutcomesEnabled: false,
        pilotInstallerIdsRaw: PILOT,
      }),
    ).toMatchObject({ ok: false, status: 409, dispatch: false });
  });

  it("keeps Contacted and Installed available during pilot", () => {
    expect(
      guardInstallerLeadAction({
        action: "kyc_completed",
        actorId: BONFACE,
        lead: bonfaceLead(),
        operationalOutcomesEnabled: false,
        pilotInstallerIdsRaw: "",
      }).ok,
    ).toBe(true);
    expect(
      guardInstallerLeadAction({
        action: "installed",
        actorId: OTHER,
        lead: snapshot({ assignedAgentId: OTHER }),
        operationalOutcomesEnabled: false,
        pilotInstallerIdsRaw: PILOT,
      }).ok,
    ).toBe(true);
    expect(
      guardInstallerLeadAction({
        action: "call_started",
        actorId: OTHER,
        lead: snapshot({ assignedAgentId: OTHER }),
        operationalOutcomesEnabled: false,
        pilotInstallerIdsRaw: PILOT,
      }).ok,
    ).toBe(true);
  });
});
