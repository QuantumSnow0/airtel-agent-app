import type { InboundLead } from "../dispatch/types";
import { operationalLeadStatus } from "./leadOperationalStatus";
import {
  currentHandlingInstallerId,
  isTeamDirectAssignedLead,
} from "./teamLeadClassification";

export type InstallerHomePerformanceRange = "7D" | "30D" | "90D";

export type InstallerHomeLeadRow = Pick<
  InboundLead,
  | "id"
  | "source"
  | "status"
  | "created_at"
  | "installed_at"
  | "assigned_agent_id"
  | "submitted_by_agent_id"
  | "attributed_agent_id"
  | "responsible_installer_id"
  | "metadata"
> &
  Partial<
    Pick<
      InboundLead,
      "registration_id" | "kyc_completed_at" | "callback_at" | "kyc_outcome"
    >
  >;

export type InstallerHomeLeadBucket = "personal" | "team";

export type InstallerHomeLeadPoint = {
  id: string;
  createdAt: string;
  installedAt: string | null;
  verifiedInstalled: boolean;
  bucket: InstallerHomeLeadBucket;
  currentlyHandled: boolean;
  registrationId: string | null;
};

export type InstallerHomeLeadCounts = {
  myLeads: number;
  agentLeads: number;
  installed: number;
};

export type TeamPerformanceBuckets = {
  labels: string[];
  myLeads: number[];
  agentLeads: number[];
  myInstalls: number[];
  agentInstalls: number[];
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function str(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

/** Personal: pool inbound assigned to the installer, or leads the installer submitted. */
export function isPersonalInstallerLead(
  lead: InstallerHomeLeadRow,
  installerId: string,
): boolean {
  if (!str(installerId) || isTeamDirectAssignedLead(lead)) return false;
  const assigned = str(lead.assigned_agent_id) === installerId;
  const submitted = str(lead.submitted_by_agent_id) === installerId;
  return assigned || submitted;
}

/**
 * Team-direct leads this installer currently handles (assigned / handling installer).
 * Historical origin remains attributed_agent_id + responsible_installer_id and is
 * not used for the Home Agent Leads number.
 */
export function isAgentLeadCurrentlyHandled(
  lead: InstallerHomeLeadRow,
  installerId: string,
): boolean {
  if (!str(installerId) || !isTeamDirectAssignedLead(lead)) return false;
  if (str(lead.assigned_agent_id) === installerId) return true;
  return currentHandlingInstallerId(lead) === installerId;
}

/**
 * Persisted completed install, matching Home “Lead installed”.
 * Excludes Contacted, Follow Up, Unsuccessful, and Safaricom pending_install.
 */
export function inboundLeadVerifiedInstalled(
  lead: Pick<
    InboundLead,
    | "status"
    | "installed_at"
    | "kyc_completed_at"
    | "callback_at"
    | "metadata"
    | "kyc_outcome"
  >,
): boolean {
  return operationalLeadStatus(lead) === "installed";
}

export function toInstallerHomeLeadPoint(
  lead: InstallerHomeLeadRow,
  installerId: string,
): InstallerHomeLeadPoint | null {
  const id = str(lead.id);
  const createdAt = str(lead.created_at);
  if (!id || !createdAt) return null;

  const team = isTeamDirectAssignedLead(lead);
  const personal = isPersonalInstallerLead(lead, installerId);
  if (!team && !personal) return null;

  return {
    id,
    createdAt,
    installedAt: str(lead.installed_at),
    verifiedInstalled: inboundLeadVerifiedInstalled(lead),
    bucket: team ? "team" : "personal",
    currentlyHandled: team
      ? isAgentLeadCurrentlyHandled(lead, installerId)
      : personal,
    registrationId: str(lead.registration_id),
  };
}

export function mergeInstallerHomeLeadRows(
  rows: InstallerHomeLeadRow[],
): InstallerHomeLeadRow[] {
  const map = new Map<string, InstallerHomeLeadRow>();
  for (const row of rows) {
    const id = str(row.id);
    if (!id) continue;
    map.set(id, row);
  }
  return [...map.values()];
}

export function countInstallerHomeLeads(
  rows: InstallerHomeLeadRow[],
  installerId: string,
): InstallerHomeLeadCounts {
  const unique = mergeInstallerHomeLeadRows(rows);
  let myLeads = 0;
  let agentLeads = 0;
  const seenPersonal = new Set<string>();
  const seenTeam = new Set<string>();

  for (const row of unique) {
    const point = toInstallerHomeLeadPoint(row, installerId);
    if (!point) continue;
    if (point.bucket === "personal") {
      if (seenPersonal.has(point.id)) continue;
      seenPersonal.add(point.id);
      myLeads += 1;
    } else if (point.currentlyHandled) {
      if (seenTeam.has(point.id)) continue;
      seenTeam.add(point.id);
      agentLeads += 1;
    }
  }

  return {
    myLeads,
    agentLeads,
    installed: countInstallerHomeInstalled(
      pointsFromInstallerHomeRows(unique, installerId),
    ),
  };
}

export function installerHomeInstalledLeadPoints(
  points: InstallerHomeLeadPoint[],
): InstallerHomeLeadPoint[] {
  return points.filter(
    (point) =>
      point.verifiedInstalled &&
      (point.bucket === "personal" || point.currentlyHandled),
  );
}

/**
 * Unique inbound installs plus installer registrations that are not the
 * same customer as an already-counted lead (`registration_id`).
 */
export function countInstallerHomeInstalled(
  points: InstallerHomeLeadPoint[],
  registrationIds: string[] = [],
): number {
  const installs = installerHomeInstalledLeadPoints(points);
  const leadIds = new Set<string>();
  const linkedRegs = new Set<string>();
  for (const point of installs) {
    leadIds.add(point.id);
    if (point.registrationId) linkedRegs.add(point.registrationId);
  }

  const extraRegs = new Set<string>();
  for (const raw of registrationIds) {
    const id = str(raw);
    if (!id || linkedRegs.has(id) || extraRegs.has(id)) continue;
    extraRegs.add(id);
  }

  return leadIds.size + extraRegs.size;
}

export function pointsFromInstallerHomeRows(
  rows: InstallerHomeLeadRow[],
  installerId: string,
): InstallerHomeLeadPoint[] {
  const out: InstallerHomeLeadPoint[] = [];
  for (const row of mergeInstallerHomeLeadRows(rows)) {
    const point = toInstallerHomeLeadPoint(row, installerId);
    if (point) out.push(point);
  }
  return out;
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addLocalDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function rangeSpec(
  range: InstallerHomePerformanceRange,
): { days: number; bucketCount: number } {
  if (range === "7D") return { days: 7, bucketCount: 7 };
  if (range === "30D") return { days: 30, bucketCount: 4 };
  return { days: 90, bucketCount: 3 };
}

function inHalfOpen(ts: number, start: number, end: number): boolean {
  return ts >= start && ts < end;
}

/**
 * Real date buckets for the existing 7D / 30D / 90D controls.
 * Installs use `installed_at` only when status is verified `installed`.
 */
export function bucketInstallerHomePerformance(
  points: InstallerHomeLeadPoint[],
  range: InstallerHomePerformanceRange,
  now: Date = new Date(),
): TeamPerformanceBuckets {
  const { days, bucketCount } = rangeSpec(range);
  const rangeEnd = addLocalDays(startOfLocalDay(now), 1);
  const rangeStart = addLocalDays(rangeEnd, -days);
  const span = rangeEnd.getTime() - rangeStart.getTime();
  const width = span / bucketCount;

  const myLeads = Array.from({ length: bucketCount }, () => 0);
  const agentLeads = Array.from({ length: bucketCount }, () => 0);
  const myInstalls = Array.from({ length: bucketCount }, () => 0);
  const agentInstalls = Array.from({ length: bucketCount }, () => 0);
  const labels: string[] = [];

  for (let i = 0; i < bucketCount; i++) {
    const start = rangeStart.getTime() + i * width;
    const end = i === bucketCount - 1 ? rangeEnd.getTime() : start + width;
    if (range === "7D") {
      labels.push(WEEKDAYS[new Date(start).getDay()]);
    } else if (range === "30D") {
      labels.push(`W${i + 1}`);
    } else {
      labels.push(`M${i + 1}`);
    }

    for (const point of points) {
      const created = Date.parse(point.createdAt);
      if (Number.isFinite(created) && inHalfOpen(created, start, end)) {
        if (point.bucket === "personal") myLeads[i] += 1;
        else if (point.currentlyHandled) agentLeads[i] += 1;
      }
      if (!point.verifiedInstalled || !point.installedAt) continue;
      const installed = Date.parse(point.installedAt);
      if (!Number.isFinite(installed) || !inHalfOpen(installed, start, end)) {
        continue;
      }
      if (point.bucket === "personal") myInstalls[i] += 1;
      else if (point.currentlyHandled) agentInstalls[i] += 1;
    }
  }

  return { labels, myLeads, agentLeads, myInstalls, agentInstalls };
}

export const INSTALLER_HOME_LEAD_SELECT =
  "id, source, status, created_at, installed_at, assigned_agent_id, submitted_by_agent_id, attributed_agent_id, responsible_installer_id, registration_id, kyc_completed_at, callback_at, kyc_outcome, metadata";
