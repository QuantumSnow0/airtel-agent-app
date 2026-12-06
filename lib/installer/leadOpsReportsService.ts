import { supabase } from "../supabase";
import {
  mapIssueReportRow,
  mapReassignmentRow,
  type LeadIssueReport,
  type LeadReassignmentRequest,
} from "./leadOpsReports";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

function rpcError(error: { message?: string } | null, data: unknown): string | null {
  const row = asRecord(data);
  if (row && row.ok === false) {
    return String(row.error ?? "Could not save");
  }
  if (error?.message) return error.message;
  return null;
}

export async function fetchLeadReassignmentRequests(
  leadId: string,
): Promise<{ requests: LeadReassignmentRequest[]; error: string | null }> {
  const { data, error } = await supabase.rpc("list_lead_reassignment_requests", {
    p_lead_id: leadId,
  });
  if (error) {
    if (/could not find the function|PGRST202/i.test(error.message)) {
      return { requests: [], error: null };
    }
    return { requests: [], error: error.message };
  }
  const rows = Array.isArray(data) ? data : [];
  return {
    requests: rows.map((row) => mapReassignmentRow(row as Record<string, unknown>)),
    error: null,
  };
}

export async function fetchLeadOpsRowsForNotifications(
  leadIds: string[],
): Promise<{
  reportsByLead: Record<string, LeadIssueReport[]>;
  requestsByLead: Record<string, LeadReassignmentRequest[]>;
}> {
  const unique = [...new Set(leadIds.map((id) => id.trim()).filter(Boolean))];
  const reportsByLead: Record<string, LeadIssueReport[]> = {};
  const requestsByLead: Record<string, LeadReassignmentRequest[]> = {};
  await Promise.all(
    unique.map(async (leadId) => {
      const [reports, requests] = await Promise.all([
        fetchLeadIssueReports(leadId),
        fetchLeadReassignmentRequests(leadId),
      ]);
      reportsByLead[leadId] = reports.reports;
      requestsByLead[leadId] = requests.requests;
    }),
  );
  return { reportsByLead, requestsByLead };
}

export async function fetchLeadIssueReports(
  leadId: string,
): Promise<{ reports: LeadIssueReport[]; error: string | null }> {
  const { data, error } = await supabase.rpc("list_lead_issue_reports", {
    p_lead_id: leadId,
  });
  if (error) {
    if (/could not find the function|PGRST202/i.test(error.message)) {
      return { reports: [], error: null };
    }
    return { reports: [], error: error.message };
  }
  const rows = Array.isArray(data) ? data : [];
  return {
    reports: rows.map((row) => mapIssueReportRow(row as Record<string, unknown>)),
    error: null,
  };
}

export async function submitLeadReassignmentRequest(input: {
  leadId: string;
  reasonId: string;
  notes: string;
}): Promise<{ ok: boolean; error: string | null; notified: boolean }> {
  const { data, error } = await supabase.rpc("request_lead_reassignment", {
    p_lead_id: input.leadId,
    p_reason_id: input.reasonId,
    p_notes: input.notes,
  });
  const mapped = rpcError(error, data);
  if (mapped) return { ok: false, error: mapped, notified: false };
  const row = asRecord(data);
  return {
    ok: true,
    error: null,
    notified: row?.notified === true,
  };
}

export async function withdrawLeadReassignmentRequest(
  requestId: string,
): Promise<{ ok: boolean; error: string | null }> {
  const { data, error } = await supabase.rpc("withdraw_lead_reassignment", {
    p_request_id: requestId,
  });
  const mapped = rpcError(error, data);
  if (mapped) return { ok: false, error: mapped };
  return { ok: true, error: null };
}

export async function submitLeadIssueReport(input: {
  leadId: string;
  categoryId: string;
  description: string;
}): Promise<{ ok: boolean; error: string | null; notified: boolean }> {
  const { data, error } = await supabase.rpc("submit_lead_issue_report", {
    p_lead_id: input.leadId,
    p_category_id: input.categoryId,
    p_description: input.description,
  });
  const mapped = rpcError(error, data);
  if (mapped) return { ok: false, error: mapped, notified: false };
  const row = asRecord(data);
  return {
    ok: true,
    error: null,
    notified: row?.notified === true,
  };
}
