import { describe, expect, it } from "vitest";
import {
  airtelLeadSubmitSuccessCopy,
  airtelRegisterHref,
  safaricomRegisterHref,
  shouldPromptMissingConnectOrderId,
} from "../lib/registrations/airtelRegisterFlow";

describe("airtel register routing", () => {
  it("sends installers to the customer registration form", () => {
    expect(airtelRegisterHref(true)).toBe("/register-customer");
  });

  it("sends agents to the customer lead form", () => {
    expect(airtelRegisterHref(false)).toBe("/submit-airtel-lead");
  });

  it("keeps Safaricom on the existing form", () => {
    expect(safaricomRegisterHref()).toBe("/register-safaricom-customer");
  });
});

describe("installer Airtel Connect handoff", () => {
  it("does not interrupt WAM-first save for a missing Order ID", () => {
    expect(
      shouldPromptMissingConnectOrderId({
        entryPath: "wam_first",
        orderId: "",
      }),
    ).toBe(false);
  });

  it("still requires Order ID only on the unused Connect-first path", () => {
    expect(
      shouldPromptMissingConnectOrderId({
        entryPath: "connect_first",
        orderId: "",
      }),
    ).toBe(true);
    expect(
      shouldPromptMissingConnectOrderId({
        entryPath: "connect_first",
        orderId: "AC-1",
      }),
    ).toBe(false);
  });
});

describe("agent lead success copy", () => {
  it("confirms direct assignment without mentioning Airtel Connect", () => {
    const copy = airtelLeadSubmitSuccessCopy({ outcome: "direct_assign" });
    expect(copy.body).toBe("Your customer has been sent to your installer.");
    expect(copy.body).not.toMatch(/Airtel Connect|Order ID/i);
  });

  it("uses a generic success message for other dispatch outcomes", () => {
    expect(airtelLeadSubmitSuccessCopy({ outcome: "offered" }).body).toBe(
      "Your customer lead was submitted successfully.",
    );
    expect(airtelLeadSubmitSuccessCopy({ outcome: "admin_queue" }).body).toBe(
      "Your customer lead was submitted successfully.",
    );
    expect(airtelLeadSubmitSuccessCopy(null).body).toBe(
      "Your customer lead was submitted successfully.",
    );
  });
});
