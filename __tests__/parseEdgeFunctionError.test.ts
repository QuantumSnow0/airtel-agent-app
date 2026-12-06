import { describe, expect, it } from "vitest";
import { parseEdgeFunctionInvokeError } from "../lib/services/parseEdgeFunctionError";

describe("parseEdgeFunctionInvokeError", () => {
  it("reads duplicate 409 message instead of the generic invoke text", async () => {
    const parsed = await parseEdgeFunctionInvokeError({
      message: "Edge Function returned a non-2xx status code",
      context: {
        status: 409,
        json: async () => ({
          success: false,
          duplicate: true,
          existingLeadId: "lead-1",
          message: "An active lead already exists for this phone number",
        }),
      },
    });
    expect(parsed.duplicate).toBe(true);
    expect(parsed.existingLeadId).toBe("lead-1");
    expect(parsed.message).toMatch(/active lead already exists/i);
    expect(parsed.code).toBe("DUPLICATE_LEAD");
  });

  it("reads TEAM_DIRECT_ASSIGN_UNAVAILABLE from JSON error", async () => {
    const parsed = await parseEdgeFunctionInvokeError({
      message: "Edge Function returned a non-2xx status code",
      context: {
        status: 503,
        json: async () => ({
          success: false,
          error:
            "Could not assign this lead to your installer. Your details were not submitted. Please retry.",
          code: "TEAM_DIRECT_ASSIGN_UNAVAILABLE",
        }),
      },
    });
    expect(parsed.duplicate).toBe(false);
    expect(parsed.code).toBe("TEAM_DIRECT_ASSIGN_UNAVAILABLE");
    expect(parsed.message).toMatch(/assign this lead to your installer/i);
  });

  it("falls back to text JSON when context.json throws", async () => {
    const parsed = await parseEdgeFunctionInvokeError({
      message: "Edge Function returned a non-2xx status code",
      context: {
        status: 403,
        json: async () => {
          throw new Error("already consumed");
        },
        text: async () =>
          JSON.stringify({
            error: "Account must be approved to submit leads",
          }),
      },
    });
    expect(parsed.message).toBe("Account must be approved to submit leads");
  });

  it("surfaces lead-outcome 403 and 503 bodies without marking them duplicate", async () => {
    const denied = await parseEdgeFunctionInvokeError({
      message: "Edge Function returned a non-2xx status code",
      context: {
        status: 403,
        json: async () => ({
          error: "Follow Up and Unsuccessful are not enabled for this installer",
        }),
      },
    });
    expect(denied.duplicate).toBe(false);
    expect(denied.message).toMatch(/not enabled for this installer/i);

    const unavailable = await parseEdgeFunctionInvokeError({
      message: "Edge Function returned a non-2xx status code",
      context: {
        status: 503,
        json: async () => ({
          error: "Follow Up and Unsuccessful are not enabled yet",
        }),
      },
    });
    expect(unavailable.duplicate).toBe(false);
    expect(unavailable.message).toMatch(/not enabled yet/i);
  });
});
