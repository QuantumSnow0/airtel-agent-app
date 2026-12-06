export type AndroidCallbackPhase = "hidden" | "date" | "time";

export type CallbackPickerEventType = "set" | "dismissed" | "neutralButtonPressed";

/** Android has no native `datetime` picker. `datetime` makes dismiss() crash. */
export function androidPickerDismissSafe(mode: string): boolean {
  return mode === "date" || mode === "time";
}

export function formatFollowUpCallback(value: Date): string {
  const weekday = value.toLocaleDateString("en-GB", { weekday: "short" });
  const day = value.getDate();
  const month = value.toLocaleDateString("en-GB", { month: "short" });
  const year = value.getFullYear();
  const time = value.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return `${weekday}, ${day} ${month} ${year} · ${time}`;
}

export function defaultFollowUpCallback(now = new Date()): Date {
  const next = new Date(now);
  next.setDate(next.getDate() + 1);
  next.setHours(8, 0, 0, 0);
  return next;
}

export function isCallbackInPast(value: Date, now = new Date()): boolean {
  return value.getTime() <= now.getTime();
}

export function mergeCallbackDatePart(current: Date, selected: Date): Date {
  const next = new Date(current);
  next.setFullYear(selected.getFullYear(), selected.getMonth(), selected.getDate());
  next.setSeconds(0, 0);
  return next;
}

export function mergeCallbackTimePart(current: Date, selected: Date): Date {
  const next = new Date(current);
  next.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
  return next;
}

export function applyCallbackPickerChange(input: {
  platform: "ios" | "android" | "web" | string;
  phase: AndroidCallbackPhase;
  eventType?: string | null;
  selected?: Date | null;
  current: Date;
  baseline: Date;
}): { date: Date; phase: AndroidCallbackPhase } {
  const dismissed =
    input.eventType === "dismissed" || input.eventType === "neutralButtonPressed";

  if (input.platform === "ios") {
    if (dismissed || !input.selected) {
      return { date: input.current, phase: input.phase };
    }
    const next = new Date(input.selected);
    next.setSeconds(0, 0);
    return { date: next, phase: input.phase };
  }

  if (dismissed) {
    return { date: input.baseline, phase: "hidden" };
  }
  if (!input.selected) {
    return { date: input.current, phase: "hidden" };
  }
  if (input.phase === "date") {
    return {
      date: mergeCallbackDatePart(input.current, input.selected),
      phase: "time",
    };
  }
  if (input.phase === "time") {
    return {
      date: mergeCallbackTimePart(input.current, input.selected),
      phase: "hidden",
    };
  }
  return { date: input.current, phase: "hidden" };
}
