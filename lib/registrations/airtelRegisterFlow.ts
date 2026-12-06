export function airtelRegisterHref(isInstaller: boolean): "/register-customer" | "/submit-airtel-lead" {
  return isInstaller ? "/register-customer" : "/submit-airtel-lead";
}

export function safaricomRegisterHref(): "/register-safaricom-customer" {
  return "/register-safaricom-customer";
}

/** WAM-first installer save always continues to Connect; Order ID is added later. */
export function shouldPromptMissingConnectOrderId(input: {
  entryPath: "wam_first" | "connect_first";
  orderId: string;
}): boolean {
  if (input.entryPath === "wam_first") return false;
  return !input.orderId.trim();
}

export function airtelLeadSubmitSuccessCopy(dispatch?: {
  outcome?: string;
} | null): { title: string; body: string } {
  if (dispatch?.outcome === "direct_assign") {
    return {
      title: "Lead submitted",
      body: "Your customer has been sent to your installer.",
    };
  }
  return {
    title: "Lead submitted",
    body: "Your customer lead was submitted successfully.",
  };
}
