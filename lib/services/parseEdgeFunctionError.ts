/** Parse supabase.functions.invoke failures without relying on instanceof. */

export type ParsedEdgeFunctionError = {
  message: string;
  code?: string;
  duplicate: boolean;
  existingLeadId?: string;
  fields?: string[];
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export async function parseEdgeFunctionInvokeError(
  error: unknown,
): Promise<ParsedEdgeFunctionError> {
  const fallback =
    error instanceof Error ? error.message : "Could not submit lead";
  const ctx = (error as { context?: unknown } | null)?.context as
    | {
        status?: number;
        json?: () => Promise<unknown>;
        text?: () => Promise<string>;
      }
    | undefined;

  let body: Record<string, unknown> | null = null;
  if (ctx) {
    try {
      if (typeof ctx.json === "function") {
        body = asRecord(await ctx.json());
      }
    } catch {
      try {
        if (typeof ctx.text === "function") {
          const text = await ctx.text();
          body = asRecord(JSON.parse(text));
        }
      } catch {
        body = null;
      }
    }
  }

  const duplicate =
    body?.duplicate === true ||
    ctx?.status === 409 ||
    (typeof body?.message === "string" &&
      /active lead already exists/i.test(body.message));

  const fields = Array.isArray(body?.fields)
    ? body.fields.filter((f): f is string => typeof f === "string")
    : undefined;

  const message =
    (typeof body?.error === "string" && body.error.trim()) ||
    (typeof body?.message === "string" && body.message.trim()) ||
    (duplicate
      ? "An active lead already exists for this phone number"
      : null) ||
    fallback ||
    "Could not submit lead";

  const code =
    typeof body?.code === "string" && body.code.trim()
      ? body.code.trim()
      : duplicate
        ? "DUPLICATE_LEAD"
        : undefined;

  const existingLeadId =
    typeof body?.existingLeadId === "string" && body.existingLeadId.trim()
      ? body.existingLeadId.trim()
      : undefined;

  return {
    message,
    code,
    duplicate,
    existingLeadId,
    fields,
  };
}
