import type { InboundLead } from "../dispatch/types";
import { parseGooglePlace } from "../google-places/parseGooglePlace";
import { humanizePackageLabel } from "../notifications/leadOfferCopy";
import type { IncomingTeamLeadDetail } from "./teamLeadQueue";

function str(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

function notesFromLead(lead: InboundLead): string | null {
  const meta = lead.metadata ?? {};
  return (
    str(meta.notes) ||
    str(meta.customerNotes) ||
    str(meta.customer_notes) ||
    str(meta.comment) ||
    null
  );
}

export function mapInboundLeadToTeamPopup(
  lead: InboundLead,
  submitterName: string | null,
): IncomingTeamLeadDetail {
  const place = parseGooglePlace(lead.metadata?.googlePlace);
  const landmark = place?.name?.trim() || str(lead.delivery_landmark);
  const addressLine =
    place?.formattedAddress?.trim() ||
    [lead.installation_area, lead.installation_town, lead.county]
      .map((p) => str(p))
      .filter(Boolean)
      .join(", ") ||
    null;
  const rawPackage = str(lead.plan_label) || str(lead.preferred_package);
  return {
    leadId: lead.id,
    customerName: lead.customer_name?.trim() || "Customer",
    primaryPhone: lead.primary_phone,
    alternatePhone: str(lead.alternate_phone),
    email: str(lead.email),
    town: str(lead.installation_town),
    area: str(lead.installation_area),
    county: str(lead.county),
    landmark,
    addressLine,
    packageLabel: rawPackage ? humanizePackageLabel(rawPackage) : null,
    notes: notesFromLead(lead),
    visitDate: str(lead.visit_date),
    visitTime: str(lead.visit_time),
    status: lead.status,
    createdAt: lead.created_at,
    googlePlace: place
      ? {
          name: place.name,
          formattedAddress: place.formattedAddress,
          lat: place.lat,
          lng: place.lng,
        }
      : null,
    submitter: {
      agentId: lead.submitted_by_agent_id ?? null,
      name: submitterName,
    },
  };
}
