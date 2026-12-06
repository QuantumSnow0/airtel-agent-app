import { describe, expect, it } from "vitest";
import {
  bucketInstallerHomePerformance,
  countInstallerHomeInstalled,
  countInstallerHomeLeads,
  inboundLeadVerifiedInstalled,
  isAgentLeadCurrentlyHandled,
  isPersonalInstallerLead,
  pointsFromInstallerHomeRows,
  type InstallerHomeLeadRow,
} from "../lib/installer/installerHomeStats";
import { inboundLeadToHomeActivities } from "../lib/services/homeActivityMapping";

const BONFACE = "f700b74d-ac1e-4033-85d0-840df1087698";
const MARTIN = "965fa42e-bfaf-4f0b-824d-e0042e1348c4";
const OTHER_INSTALLER = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

function poolLead(
  id: string,
  source: "internetkenya" | "airtel5grouter",
  extra: Partial<InstallerHomeLeadRow> = {},
): InstallerHomeLeadRow {
  return {
    id,
    source,
    status: "assigned",
    created_at: "2026-10-01T10:00:00.000Z",
    installed_at: null,
    assigned_agent_id: BONFACE,
    submitted_by_agent_id: null,
    attributed_agent_id: null,
    responsible_installer_id: BONFACE,
    metadata: {},
    ...extra,
  };
}

function teamLead(
  id: string,
  createdAt: string,
  extra: Partial<InstallerHomeLeadRow> = {},
): InstallerHomeLeadRow {
  return {
    id,
    source: "agent_own",
    status: "assigned",
    created_at: createdAt,
    installed_at: null,
    assigned_agent_id: BONFACE,
    submitted_by_agent_id: MARTIN,
    attributed_agent_id: MARTIN,
    responsible_installer_id: BONFACE,
    metadata: { teamRouting: { mode: "direct_assign", atomic: true } },
    ...extra,
  };
}

function installerOwnLead(id: string): InstallerHomeLeadRow {
  return {
    id,
    source: "agent_own",
    status: "assigned",
    created_at: "2026-11-18T09:00:00.000Z",
    installed_at: null,
    assigned_agent_id: BONFACE,
    submitted_by_agent_id: BONFACE,
    attributed_agent_id: BONFACE,
    responsible_installer_id: BONFACE,
    metadata: {},
  };
}

function bonfaceFixture(): InstallerHomeLeadRow[] {
  const internetkenya = Array.from({ length: 32 }, (_, i) =>
    poolLead(`ik-${i}`, "internetkenya"),
  );
  const airtel = Array.from({ length: 12 }, (_, i) =>
    poolLead(`ar-${i}`, "airtel5grouter"),
  );
  return [
    ...internetkenya,
    ...airtel,
    teamLead("7a75e20f-4d27-4b9c-b5da-5ffc4b0ffbf5", "2026-11-19T18:46:58.070Z"),
    teamLead("401c4ea5-d76d-4884-a3bc-86cb1233489a", "2026-11-20T08:09:12.479Z"),
  ];
}

describe("installer home lead classification", () => {
  it("counts Bonface fixture as 44 personal and 2 team", () => {
    const counts = countInstallerHomeLeads(bonfaceFixture(), BONFACE);
    expect(counts.myLeads).toBe(44);
    expect(counts.agentLeads).toBe(2);
    expect(counts.installed).toBe(0);
    expect(counts.myLeads + counts.agentLeads).toBe(46);
  });

  it("increments Agent Leads only when Martin submits another team lead", () => {
    const before = countInstallerHomeLeads(bonfaceFixture(), BONFACE);
    const after = countInstallerHomeLeads(
      [
        ...bonfaceFixture(),
        teamLead("new-martin-lead", "2026-11-20T10:00:00.000Z"),
      ],
      BONFACE,
    );
    expect(after.myLeads).toBe(before.myLeads);
    expect(after.agentLeads).toBe(before.agentLeads + 1);
  });

  it("never counts the same lead in both cards", () => {
    const rows = [
      ...bonfaceFixture(),
      installerOwnLead("own-1"),
      teamLead("dup-team", "2026-11-20T11:00:00.000Z"),
      teamLead("dup-team", "2026-11-20T11:00:00.000Z"),
    ];
    const counts = countInstallerHomeLeads(rows, BONFACE);
    const points = pointsFromInstallerHomeRows(rows, BONFACE);
    const ids = points.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(counts.myLeads + counts.agentLeads).toBe(ids.length);
    expect(points.filter((p) => p.bucket === "personal").length).toBe(
      counts.myLeads,
    );
    expect(
      points.filter((p) => p.bucket === "team" && p.currentlyHandled).length,
    ).toBe(counts.agentLeads);
  });

  it("classifies installer-generated agent_own leads as personal", () => {
    const row = installerOwnLead("own-1");
    expect(isPersonalInstallerLead(row, BONFACE)).toBe(true);
    expect(isAgentLeadCurrentlyHandled(row, BONFACE)).toBe(false);
    expect(countInstallerHomeLeads([row], BONFACE)).toEqual({
      myLeads: 1,
      agentLeads: 0,
      installed: 0,
    });
  });

  it("classifies ordinary accepted pool leads as personal", () => {
    const row = poolLead("pool-1", "internetkenya");
    expect(isPersonalInstallerLead(row, BONFACE)).toBe(true);
    expect(isAgentLeadCurrentlyHandled(row, BONFACE)).toBe(false);
  });

  it("keeps historical attribution on Martin after a membership transfer would occur", () => {
    const transferredMembershipIgnored = teamLead(
      "hist-1",
      "2026-11-19T18:46:58.070Z",
      {
        attributed_agent_id: MARTIN,
        submitted_by_agent_id: MARTIN,
      },
    );
    expect(isAgentLeadCurrentlyHandled(transferredMembershipIgnored, BONFACE)).toBe(
      true,
    );
    expect(transferredMembershipIgnored.attributed_agent_id).toBe(MARTIN);
    expect(isPersonalInstallerLead(transferredMembershipIgnored, BONFACE)).toBe(
      false,
    );
  });

  it("does not double-count a team lead handed to another installer", () => {
    const handedOff = teamLead("hand-1", "2026-11-20T12:00:00.000Z", {
      assigned_agent_id: OTHER_INSTALLER,
      responsible_installer_id: BONFACE,
    });
    expect(isAgentLeadCurrentlyHandled(handedOff, BONFACE)).toBe(false);
    expect(countInstallerHomeLeads([handedOff], BONFACE)).toEqual({
      myLeads: 0,
      agentLeads: 0,
      installed: 0,
    });
  });

  it("does not treat pending_install as verified installed", () => {
    expect(
      inboundLeadVerifiedInstalled({
        status: "pending_install",
        installed_at: "2026-11-20T12:00:00.000Z",
      }),
    ).toBe(false);
    expect(
      inboundLeadVerifiedInstalled({
        status: "installed",
        installed_at: "2026-11-20T12:00:00.000Z",
      }),
    ).toBe(true);
    expect(
      inboundLeadVerifiedInstalled({
        status: "installed",
        installed_at: null,
      }),
    ).toBe(true);
    expect(
      inboundLeadVerifiedInstalled({
        status: "assigned",
        installed_at: null,
        metadata: {
          operationalFollowUp: {
            reasonId: "no_answer",
            at: "2026-11-20T12:00:00.000Z",
          },
        },
      }),
    ).toBe(false);
    expect(
      inboundLeadVerifiedInstalled({
        status: "needs_reassignment",
        installed_at: null,
      }),
    ).toBe(false);
  });

  it("scopes classification to the authenticated installer id", () => {
    const rows = bonfaceFixture();
    expect(countInstallerHomeLeads(rows, OTHER_INSTALLER)).toEqual({
      myLeads: 0,
      agentLeads: 0,
      installed: 0,
    });
  });
});

describe("team performance bucketing", () => {
  const now = new Date("2026-11-20T12:00:00+03:00");

  it("places Martin's two leads in the 7D agent series and leaves installs at zero", () => {
    const points = pointsFromInstallerHomeRows(bonfaceFixture(), BONFACE);
    const buckets = bucketInstallerHomePerformance(points, "7D", now);
    expect(buckets.labels).toHaveLength(7);
    expect(buckets.agentLeads.reduce((a, b) => a + b, 0)).toBe(2);
    expect(buckets.agentInstalls.reduce((a, b) => a + b, 0)).toBe(0);
    expect(buckets.myInstalls.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it("uses 4 week buckets for 30D and 3 month buckets for 90D", () => {
    const points = pointsFromInstallerHomeRows(bonfaceFixture(), BONFACE);
    const month = bucketInstallerHomePerformance(points, "30D", now);
    const quarter = bucketInstallerHomePerformance(points, "90D", now);
    expect(month.labels).toEqual(["W1", "W2", "W3", "W4"]);
    expect(quarter.labels).toEqual(["M1", "M2", "M3"]);
    expect(month.agentLeads.reduce((a, b) => a + b, 0)).toBe(2);
    expect(quarter.agentLeads.reduce((a, b) => a + b, 0)).toBe(2);
  });

  it("counts unique own and team installs, ignoring pending and handed-off leads", () => {
    const rows: InstallerHomeLeadRow[] = [
      teamLead("grace", "2026-11-20T08:09:12.479Z", {
        status: "installed",
        installed_at: "2026-11-23T15:00:00.000Z",
      }),
      poolLead("own-inst", "internetkenya", {
        status: "installed",
        installed_at: "2026-11-22T10:00:00.000Z",
      }),
      poolLead("own-inst", "internetkenya", {
        status: "installed",
        installed_at: "2026-11-22T10:00:00.000Z",
      }),
      poolLead("pending", "airtel5grouter", {
        status: "pending_install",
        installed_at: "2026-11-22T11:00:00.000Z",
      }),
      teamLead("handed", "2026-11-20T12:00:00.000Z", {
        status: "installed",
        installed_at: "2026-11-22T12:00:00.000Z",
        assigned_agent_id: OTHER_INSTALLER,
      }),
    ];
    const points = pointsFromInstallerHomeRows(rows, BONFACE);
    expect(countInstallerHomeInstalled(points)).toBe(2);
    expect(countInstallerHomeLeads(rows, BONFACE).installed).toBe(2);
  });

  it("does not double-count a lead that also has a customer_registration", () => {
    const rows: InstallerHomeLeadRow[] = [
      poolLead("own-inst", "internetkenya", {
        status: "installed",
        installed_at: "2026-11-22T10:00:00.000Z",
        registration_id: "reg-1",
      }),
    ];
    const points = pointsFromInstallerHomeRows(rows, BONFACE);
    expect(countInstallerHomeInstalled(points, ["reg-1", "reg-2"])).toBe(2);
  });

  it("buckets verified installs on installed_at, not pending_install", () => {
    const rows: InstallerHomeLeadRow[] = [
      teamLead("t-inst", "2026-11-18T10:00:00.000Z", {
        status: "installed",
        installed_at: "2026-11-20T08:00:00.000Z",
      }),
      poolLead("p-pending", "internetkenya", {
        status: "pending_install",
        created_at: "2026-11-20T08:00:00.000Z",
        installed_at: null,
      }),
    ];
    const buckets = bucketInstallerHomePerformance(
      pointsFromInstallerHomeRows(rows, BONFACE),
      "7D",
      now,
    );
    expect(buckets.agentInstalls.reduce((a, b) => a + b, 0)).toBe(1);
    expect(buckets.myInstalls.reduce((a, b) => a + b, 0)).toBe(0);
  });
});

describe("recent activity labels", () => {
  it("labels team-direct assignment as New team lead", () => {
    const events = inboundLeadToHomeActivities({
      id: "401c4ea5-d76d-4884-a3bc-86cb1233489a",
      customer_name: "Grace Wanjiku",
      status: "assigned",
      product: "airtel",
      source: "agent_own",
      created_at: "2026-11-20T08:09:12.479Z",
      accepted_at: "2026-11-20T08:09:12.479Z",
      submitted_by_agent_id: MARTIN,
      attributed_agent_id: MARTIN,
      responsible_installer_id: BONFACE,
      assigned_agent_id: BONFACE,
      metadata: { teamRouting: { mode: "direct_assign" } },
    });
    expect(events[0]?.title).toBe("New team lead");
    expect(events.some((e) => e.title === "Lead accepted")).toBe(false);
  });

  it("keeps ordinary inbound acceptance as Lead accepted", () => {
    const events = inboundLeadToHomeActivities({
      id: "pool-1",
      customer_name: "Jane Pool",
      status: "assigned",
      product: "airtel",
      source: "internetkenya",
      created_at: "2026-10-01T10:00:00.000Z",
      accepted_at: "2026-10-01T11:00:00.000Z",
      assigned_agent_id: BONFACE,
      metadata: {},
    });
    expect(events[0]?.title).toBe("Lead accepted");
  });
});
