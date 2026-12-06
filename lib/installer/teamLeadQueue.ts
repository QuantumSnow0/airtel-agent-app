export type IncomingTeamLeadQueueItem = {
  leadId: string;
};

export type IncomingTeamLeadDetail = {
  leadId: string;
  customerName: string;
  primaryPhone: string;
  alternatePhone: string | null;
  email: string | null;
  town: string | null;
  area: string | null;
  county: string | null;
  landmark: string | null;
  addressLine: string | null;
  packageLabel: string | null;
  notes: string | null;
  visitDate: string | null;
  visitTime: string | null;
  status: string;
  createdAt: string;
  googlePlace: {
    name?: string;
    formattedAddress?: string;
    lat: number;
    lng: number;
  } | null;
  submitter: {
    agentId: string | null;
    name: string | null;
  };
};

export function isEligibleForTeamLeadPopup(input: {
  isInstaller: boolean | null | undefined;
  status: string | null | undefined;
}): boolean {
  return input.isInstaller === true && input.status === "approved";
}

export function canInstallerAccessAssignedLead(input: {
  installerId: string;
  assignedAgentId: string | null | undefined;
  responsibleInstallerId: string | null | undefined;
}): boolean {
  const installerId = input.installerId.trim();
  if (!installerId) return false;
  return (
    input.assignedAgentId === installerId ||
    input.responsibleInstallerId === installerId
  );
}

export function mergeTeamLeadIntoQueue(
  queue: IncomingTeamLeadQueueItem[],
  lead: IncomingTeamLeadQueueItem,
): IncomingTeamLeadQueueItem[] {
  if (queue.some((item) => item.leadId === lead.leadId)) return queue;
  return [...queue, lead];
}

export function filterTeamLeadQueue(
  items: IncomingTeamLeadQueueItem[],
  dismissedIds: ReadonlySet<string>,
): IncomingTeamLeadQueueItem[] {
  const seen = new Set<string>();
  const next: IncomingTeamLeadQueueItem[] = [];
  for (const item of items) {
    const id = item.leadId.trim();
    if (!id || dismissedIds.has(id) || seen.has(id)) continue;
    seen.add(id);
    next.push({ leadId: id });
  }
  return next;
}
