export type PerformanceMetric = "leads" | "installations";
export type PerformanceRange = "7D" | "30D" | "90D";

export type InstallerActivityItem = {
  id: string;
  title: string;
  subtitle: string;
  atLabel: string;
  kind: "installation" | "lead" | "scheduled" | "registration" | "other";
  href?: string;
};
