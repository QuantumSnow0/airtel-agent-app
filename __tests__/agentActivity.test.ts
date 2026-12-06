import { beforeEach, describe, expect, it } from "vitest";
import {
  activityDayLabel,
  activityEventHref,
  agentOwnsOriginatedLead,
  categoryForKind,
  dedupeAgentActivity,
  eventFromAgentNotification,
  eventsFromOriginatedLead,
  filterAgentActivity,
  groupAgentActivity,
  isAgentActivityUnread,
} from "../lib/installer/agentActivity";
import {
  agentActivityReadStorageKey,
  loadAgentActivityReads,
  markAgentActivityRead,
  resetAgentActivityReadWritesForTests,
  setAgentActivityReadStoreForTests,
} from "../lib/installer/agentActivityRead";

const agentId = "965fa42e-bfaf-4f0b-824d-e0042e1348c4";
const otherId = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const leadId = "lead-grace";

function memoryStore() {
  const map = new Map<string, string>();
  return {
    getItem: async (key: string) => map.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

const leadEvents = eventsFromOriginatedLead({
  leadId,
  customerName: "Grace Wanjiku",
  createdAt: "2026-11-20T07:24:00.000Z",
  acceptedAt: "2026-11-20T07:32:00.000Z",
  kycCompletedAt: "2026-11-20T08:05:00.000Z",
  installedAt: "2026-11-18T11:36:00.000Z",
  installerName: "Bonface Muthuri",
});

describe("agent activity mapping and ownership", () => {
  it("maps recorded timestamps into the approved categories", () => {
    expect(leadEvents.map((e) => e.kind)).toEqual([
      "lead_submitted",
      "installer_assigned",
      "customer_contacted",
      "install_verified",
    ]);
    expect(categoryForKind("lead_submitted")).toBe("leads");
    expect(categoryForKind("installer_assigned")).toBe("leads");
    expect(categoryForKind("customer_contacted")).toBe("leads");
    expect(categoryForKind("install_verified")).toBe("installations");
    expect(categoryForKind("team_invitation")).toBe("team");
  });

  it("shows recorded Follow Up and Unsuccessful reasons without inventing times", () => {
    const events = eventsFromOriginatedLead({
      leadId,
      customerName: "Grace Wanjiku",
      followUpAt: "2026-11-20T10:00:00.000Z",
      followUpReason: "No Answer",
      followUpCallbackAt: "2026-11-24T05:00:00.000Z",
      unsuccessfulAt: "2026-11-20T11:00:00.000Z",
      unsuccessfulReason: "Customer Denied / Not Interested",
    });
    const follow = events.find((e) => e.id.startsWith("follow_up:"));
    expect(follow).toMatchObject({
      at: "2026-11-20T10:00:00.000Z",
      title: "Follow-up needed",
    });
    expect(follow?.description).toContain("No Answer");
    expect(follow?.description).toMatch(/24/);
    expect(events.find((e) => e.id.startsWith("unsuccessful:"))).toMatchObject({
      at: "2026-11-20T11:00:00.000Z",
      title: "Installation could not proceed",
      description: "Customer Denied / Not Interested",
    });
    expect(
      eventsFromOriginatedLead({
        leadId,
        customerName: "Grace Wanjiku",
        followUpReason: "No Answer",
      }).some((e) => e.id.startsWith("follow_up:")),
    ).toBe(false);
    const pg = eventsFromOriginatedLead({
      leadId,
      customerName: "Grace Wanjiku",
      followUpAt: "2026-11-23 15:07:25.614315+00",
      followUpReason: "Customer already received",
    });
    expect(pg.find((e) => e.id.startsWith("follow_up:"))?.at).toBe(
      "2026-11-23T15:07:25.614Z",
    );
  });

  it("labels Airtel installer-reported install as complete, not payment approval", () => {
    const events = eventsFromOriginatedLead({
      leadId,
      customerName: "Grace Wanjiku",
      installedAt: "2026-11-20T11:00:00.000Z",
      installStatus: "installed",
    });
    expect(events[0]?.title).toBe("Installation marked complete");
    expect(events[0]?.description).toMatch(/payment is confirmed separately/i);
  });

  it("does not label a Safaricom review submission as independently verified", () => {
    const events = eventsFromOriginatedLead({
      leadId,
      customerName: "Grace Wanjiku",
      installedAt: "2026-11-20T11:00:00.000Z",
      installStatus: "pending_install",
    });
    expect(events[0]?.title).toBe("Install submitted for review");
    expect(events[0]?.description).toMatch(/not independent verification/i);
  });

  it("does not invent events from status without timestamps", () => {
    expect(
      eventsFromOriginatedLead({
        leadId,
        customerName: "Grace Wanjiku",
        createdAt: "2026-11-20T07:24:00.000Z",
      }).map((e) => e.kind),
    ).toEqual(["lead_submitted"]);
  });

  it("only includes originated leads for the authenticated agent", () => {
    expect(
      agentOwnsOriginatedLead({
        viewerId: agentId,
        attributedAgentId: agentId,
        submittedByAgentId: agentId,
      }),
    ).toBe(true);
    expect(
      agentOwnsOriginatedLead({
        viewerId: otherId,
        attributedAgentId: agentId,
        submittedByAgentId: agentId,
      }),
    ).toBe(false);
  });

  it("navigates customer events to that lead", () => {
    expect(activityEventHref(leadEvents[0]!)).toBe(`/lead/${leadId}`);
  });

  it("drops installer-only notification types", () => {
    expect(
      eventFromAgentNotification({
        id: "n1",
        type: "LEAD_TEAM_ASSIGNED",
        title: "Team lead",
        message: "Assigned",
        isRead: false,
        createdAt: "2026-11-20T07:00:00.000Z",
        relatedId: leadId,
      }),
    ).toBeNull();
    expect(
      eventFromAgentNotification({
        id: "n2",
        type: "LEAD_OFFER",
        title: "Offer",
        message: "New offer",
        isRead: false,
        createdAt: "2026-11-20T07:00:00.000Z",
      }),
    ).toBeNull();
  });
});

describe("timeline grouping, filter, and dedupe", () => {
  it("sorts newest first and groups Today / Yesterday / older dates", () => {
    const now = new Date("2026-11-20T12:00:00");
    const grouped = groupAgentActivity(leadEvents, new Set(), now);
    expect(grouped[0]?.label).toBe("Today");
    expect(grouped[0]?.events[0]?.kind).toBe("customer_contacted");
    expect(grouped.map((g) => g.label).join(" ")).toContain("18 Nov 2026");
  });

  it("filters by category without fabricating rows", () => {
    const installs = filterAgentActivity(leadEvents, "installations");
    expect(installs).toHaveLength(1);
    expect(installs[0]?.kind).toBe("install_verified");
    expect(filterAgentActivity(leadEvents, "team")).toEqual([]);
  });

  it("deduplicates the same install event from lead + notification", () => {
    const fromNotif = eventFromAgentNotification({
      id: "notif-1",
      type: "LEAD_INSTALLED",
      title: "Installed",
      message: "Done",
      isRead: false,
      createdAt: "2026-11-19T12:00:00.000Z",
      relatedId: leadId,
    });
    const merged = dedupeAgentActivity([...leadEvents, fromNotif!]);
    expect(
      merged.filter((e) => e.kind === "install_verified"),
    ).toHaveLength(1);
    expect(merged.find((e) => e.kind === "install_verified")?.unreadFromNotification).toBe(
      true,
    );
  });
});

describe("read state", () => {
  beforeEach(() => {
    resetAgentActivityReadWritesForTests();
    setAgentActivityReadStoreForTests(memoryStore());
  });

  it("persists read state per agent and does not mix accounts", async () => {
    const eventId = "lead_submitted:lead-grace";
    expect(isAgentActivityUnread(leadEvents[0]!, new Set(), Date.parse("2026-11-20T08:00:00.000Z"))).toBe(
      true,
    );
    await markAgentActivityRead(agentId, eventId);
    const mine = await loadAgentActivityReads(agentId);
    const other = await loadAgentActivityReads(otherId);
    expect(mine.has(eventId)).toBe(true);
    expect(other.has(eventId)).toBe(false);
    expect(isAgentActivityUnread(leadEvents[0]!, mine)).toBe(false);
    expect(agentActivityReadStorageKey(agentId)).not.toBe(
      agentActivityReadStorageKey(otherId),
    );
  });
});
