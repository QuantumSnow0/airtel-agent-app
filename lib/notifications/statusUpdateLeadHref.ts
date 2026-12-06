export function statusUpdateLeadHref(
  relatedId?: unknown,
  metadata?: Record<string, unknown> | null,
): string | null {
  const fromRelated =
    typeof relatedId === "string" && relatedId.trim() ? relatedId.trim() : "";
  const fromMeta =
    typeof metadata?.leadId === "string" && metadata.leadId.trim()
      ? metadata.leadId.trim()
      : "";
  const id = fromRelated || fromMeta;
  return id ? `/lead/${id}` : null;
}
