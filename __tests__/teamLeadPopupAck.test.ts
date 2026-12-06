import { beforeEach, describe, expect, it } from "vitest";
import {
  acknowledgeTeamLeadPopup,
  filterTeamLeadQueueAgainstAcks,
  loadTeamLeadPopupAcks,
  pruneTeamLeadPopupAcks,
  resetTeamLeadPopupAckWritesForTests,
  setTeamLeadPopupAckStoreForTests,
  teamLeadPopupAckStorageKey,
} from "../lib/installer/teamLeadPopupAck";
import { filterTeamLeadQueue } from "../lib/installer/teamLeadQueue";

const installerA = "f700b74d-ac1e-4033-85d0-840df1087698";
const installerB = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const graceLead = "lead-grace-wanjiku";
const nextLead = "lead-new-customer";

function memoryStore() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: async (key: string) => map.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

function recoverPending(ids: string[], acks: Set<string>) {
  return filterTeamLeadQueue(
    ids.map((leadId) => ({ leadId })),
    acks,
  ).map((i) => i.leadId);
}

describe("team lead popup persistent acknowledgement", () => {
  beforeEach(() => {
    resetTeamLeadPopupAckWritesForTests();
    setTeamLeadPopupAckStoreForTests(memoryStore());
  });

  it("shows a new lead and keeps it until acknowledged", async () => {
    const pending = recoverPending([graceLead], await loadTeamLeadPopupAcks(installerA));
    expect(pending).toEqual([graceLead]);
  });

  it("dismiss prevents replay after simulated Fast Refresh / full restart", async () => {
    await acknowledgeTeamLeadPopup(installerA, graceLead);
    const afterRefresh = await loadTeamLeadPopupAcks(installerA);
    expect(afterRefresh.has(graceLead)).toBe(true);
    expect(recoverPending([graceLead], afterRefresh)).toEqual([]);
  });

  it("view-lead acknowledgement is the same durable mark as dismiss", async () => {
    await acknowledgeTeamLeadPopup(installerA, graceLead);
    const acks = await loadTeamLeadPopupAcks(installerA);
    expect(
      filterTeamLeadQueueAgainstAcks([{ leadId: graceLead }], acks),
    ).toEqual([]);
  });

  it("startup recovery and push/realtime preferred ids skip acknowledged leads", async () => {
    await acknowledgeTeamLeadPopup(installerA, graceLead);
    const acks = await loadTeamLeadPopupAcks(installerA);
    const recovered = recoverPending([graceLead, graceLead, nextLead], acks);
    expect(recovered).toEqual([nextLead]);
  });

  it("a later new lead still displays", async () => {
    await acknowledgeTeamLeadPopup(installerA, graceLead);
    const acks = await loadTeamLeadPopupAcks(installerA);
    expect(recoverPending([graceLead, nextLead], acks)).toEqual([nextLead]);
  });

  it("does not mix acknowledgement across installer accounts", async () => {
    await acknowledgeTeamLeadPopup(installerA, graceLead);
    const other = await loadTeamLeadPopupAcks(installerB);
    expect(other.has(graceLead)).toBe(false);
    expect(recoverPending([graceLead], other)).toEqual([graceLead]);
    expect(teamLeadPopupAckStorageKey(installerA)).not.toBe(
      teamLeadPopupAckStorageKey(installerB),
    );
  });

  it("prunes stale acknowledgements so storage stays bounded", () => {
    const old = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString();
    const recent = new Date().toISOString();
    const pruned = pruneTeamLeadPopupAcks({
      stale: old,
      fresh: recent,
    });
    expect(pruned.stale).toBeUndefined();
    expect(pruned.fresh).toBe(recent);
  });
});
