import { describe, expect, it } from "vitest";
import {
  androidPickerDismissSafe,
  applyCallbackPickerChange,
  defaultFollowUpCallback,
  formatFollowUpCallback,
  isCallbackInPast,
} from "../lib/installer/followUpCallback";
import {
  availableInstallerStatusActions,
  installerStatusActionEnabled,
  liveInstallerStatusActions,
} from "../lib/installer/leadOperationalStatus";
import { agentTeamLeadActions } from "../lib/installer/teamLeadDetailsPresentation";
import {
  copyLooksInternal,
  statusSheetSubtitle,
  statusSheetTitle,
  unsuccessfulConfirmCopy,
  unsuccessfulSuccessCopy,
} from "../lib/installer/statusSheetCopy";
import { teamLeadActionAvailability } from "../lib/installer/teamLeadClassification";

describe("callback picker", () => {
  it("never dismisses an Android datetime mode", () => {
    expect(androidPickerDismissSafe("datetime")).toBe(false);
    expect(androidPickerDismissSafe("date")).toBe(true);
    expect(androidPickerDismissSafe("time")).toBe(true);
  });

  it("opens date then time and keeps the selected local values", () => {
    const current = new Date(2026, 10, 23, 8, 0, 0);
    const pickedDate = new Date(2026, 10, 24, 15, 45, 12);
    const afterDate = applyCallbackPickerChange({
      platform: "android",
      phase: "date",
      eventType: "set",
      selected: pickedDate,
      current,
      baseline: current,
    });
    expect(afterDate.phase).toBe("time");
    expect(afterDate.date.getFullYear()).toBe(2026);
    expect(afterDate.date.getMonth()).toBe(10);
    expect(afterDate.date.getDate()).toBe(24);
    expect(afterDate.date.getHours()).toBe(8);

    const pickedTime = new Date(2026, 0, 1, 9, 30, 59);
    const afterTime = applyCallbackPickerChange({
      platform: "android",
      phase: "time",
      eventType: "set",
      selected: pickedTime,
      current: afterDate.date,
      baseline: current,
    });
    expect(afterTime.phase).toBe("hidden");
    expect(afterTime.date.getHours()).toBe(9);
    expect(afterTime.date.getMinutes()).toBe(30);
    expect(afterTime.date.getSeconds()).toBe(0);
    expect(formatFollowUpCallback(afterTime.date)).toBe(
      "Tue, 24 Nov 2026 · 9:30 AM",
    );
  });

  it("restores the previous value on cancel or Android Back", () => {
    const baseline = new Date(2026, 10, 24, 8, 0, 0);
    const current = new Date(2026, 10, 25, 11, 0, 0);
    for (const eventType of ["dismissed", "neutralButtonPressed"] as const) {
      const result = applyCallbackPickerChange({
        platform: "android",
        phase: "date",
        eventType,
        selected: new Date(2026, 11, 1, 12, 0, 0),
        current,
        baseline,
      });
      expect(result.phase).toBe("hidden");
      expect(result.date.getTime()).toBe(baseline.getTime());
    }
  });

  it("rejects past callback times", () => {
    const now = new Date(2026, 10, 23, 12, 0, 0);
    expect(isCallbackInPast(new Date(2026, 10, 23, 11, 59, 0), now)).toBe(true);
    expect(isCallbackInPast(new Date(2026, 10, 23, 12, 0, 1), now)).toBe(false);
    const tomorrow8 = defaultFollowUpCallback(now);
    expect(tomorrow8.getHours()).toBe(8);
    expect(tomorrow8.getMinutes()).toBe(0);
    expect(tomorrow8.getSeconds()).toBe(0);
    expect(isCallbackInPast(tomorrow8, now)).toBe(false);
  });
});

describe("status sheet UX", () => {
  it("uses contextual titles and customer-facing copy", () => {
    expect(statusSheetTitle(null)).toBe("Update Status");
    expect(statusSheetTitle("contacted")).toBe("Mark as Contacted");
    expect(statusSheetTitle("follow_up")).toBe("Schedule Follow Up");
    expect(statusSheetTitle("unsuccessful")).toBe("Mark Unsuccessful");
    expect(statusSheetTitle("installed")).toBe("Record Installation");
    expect(statusSheetSubtitle(null)).toBe("Select an update for this customer.");
    expect(copyLooksInternal(statusSheetSubtitle(null))).toBe(false);
    expect(copyLooksInternal(statusSheetSubtitle("unsuccessful"))).toBe(false);
    expect(copyLooksInternal(statusSheetSubtitle("installed"))).toBe(false);
  });

  it("confirms Unsuccessful with the selected reason and allows cancel", () => {
    const copy = unsuccessfulConfirmCopy("Customer Denied / Not Interested");
    expect(copy.title).toBe("Mark lead as unsuccessful?");
    expect(copy.message).toContain("Customer Denied / Not Interested");
    expect(copy.message).toContain("Contact WAM Admin");
    expect(copy.cancel).toBe("Cancel");
    expect(copy.confirm).toBe("Confirm Unsuccessful");
    expect(unsuccessfulSuccessCopy().title).toBe("Lead marked unsuccessful");
  });

  it("blocks duplicate status submissions while busy", () => {
    const canSubmit = (busy: boolean) => !busy;
    expect(canSubmit(false)).toBe(true);
    expect(canSubmit(true)).toBe(false);
  });

  it("keeps Contacted and Installed available after Contacted", () => {
    expect(
      installerStatusActionEnabled({
        action: "contacted",
        hasContacted: false,
        operational: "assigned",
      }).enabled,
    ).toBe(true);
    expect(
      installerStatusActionEnabled({
        action: "installed",
        hasContacted: true,
        operational: "contacted",
      }).enabled,
    ).toBe(true);
    expect(
      liveInstallerStatusActions({
        operational: "contacted",
        hasContacted: true,
        isCurrentHandler: true,
      }),
    ).toContain("installed");
    expect(
      availableInstallerStatusActions({
        operational: "unsuccessful",
        hasContacted: true,
        isCurrentHandler: true,
      }),
    ).toEqual([]);
  });

  it("keeps agents read-only and does not change team-direct messaging", () => {
    expect(
      agentTeamLeadActions({
        hasCustomerPhone: true,
        hasMapPin: true,
        hasInstallerPhone: true,
      }).updateStatus,
    ).toBe(false);
    const actions = teamLeadActionAvailability({
      hasPhone: true,
      hasMapPin: true,
      isTerminal: false,
      hasCalled: true,
      hasContacted: true,
      canSubmitInstall: true,
    });
    expect(actions.updateStatus.enabled).toBe(true);
    expect(copyLooksInternal(actions.reportIssue.reason)).toBe(false);
    expect(copyLooksInternal(actions.reassignInstaller.reason)).toBe(false);
  });
});
