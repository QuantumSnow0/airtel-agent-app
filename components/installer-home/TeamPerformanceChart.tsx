import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Polyline } from "react-native-svg";
import {
  bucketInstallerHomePerformance,
  type InstallerHomeLeadPoint,
} from "../../lib/installer/installerHomeStats";
import { scaleFont, scaleHeight, scaleWidth } from "../../lib/utils/responsive";
import type { PerformanceMetric, PerformanceRange } from "./types";

const RED = "#E11900";
const PURPLE = "#7C3AED";

type Props = {
  points?: InstallerHomeLeadPoint[];
};

function polylinePoints(
  values: number[],
  width: number,
  height: number,
  maxValue: number,
): string {
  if (!values.length) return "";
  const padY = height * 0.08;
  const usable = Math.max(height - padY * 2, 1);
  const last = Math.max(values.length - 1, 1);
  return values
    .map((value, i) => {
      const x = values.length === 1 ? width / 2 : (i / last) * width;
      const y = height - padY - (value / maxValue) * usable;
      return `${x},${y}`;
    })
    .join(" ");
}

export function TeamPerformanceChart({ points = [] }: Props) {
  const [metric, setMetric] = useState<PerformanceMetric>("leads");
  const [range, setRange] = useState<PerformanceRange>("7D");

  const buckets = useMemo(
    () => bucketInstallerHomePerformance(points, range),
    [points, range],
  );

  const series = metric === "leads"
    ? { mine: buckets.myLeads, agent: buckets.agentLeads }
    : { mine: buckets.myInstalls, agent: buckets.agentInstalls };

  const hasSeriesData = points.length > 0;
  const maxValue = Math.max(1, ...series.mine, ...series.agent);

  const chartW = scaleWidth(300);
  const chartH = hasSeriesData ? scaleHeight(132) : scaleHeight(52);
  const mineLine = polylinePoints(series.mine, chartW, chartH, maxValue);
  const agentLine = polylinePoints(series.agent, chartW, chartH, maxValue);

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Team Performance</Text>
      <Text style={styles.subtitle}>Leads and installations over time</Text>

      <View style={styles.controls}>
        <View style={styles.metricToggle}>
          <Pressable
            onPress={() => setMetric("leads")}
            style={[styles.metricBtn, metric === "leads" && styles.metricBtnOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: metric === "leads" }}
          >
            <Text
              style={[
                styles.metricText,
                metric === "leads" && styles.metricTextOn,
              ]}
            >
              Leads
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setMetric("installations")}
            style={[
              styles.metricBtn,
              metric === "installations" && styles.metricBtnOn,
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected: metric === "installations" }}
          >
            <Text
              style={[
                styles.metricText,
                metric === "installations" && styles.metricTextOn,
              ]}
            >
              Installations
            </Text>
          </Pressable>
        </View>

        <View style={styles.rangeRow}>
          {(["7D", "30D", "90D"] as PerformanceRange[]).map((r) => (
            <Pressable
              key={r}
              onPress={() => setRange(r)}
              style={styles.rangeBtn}
              accessibilityRole="button"
              accessibilityState={{ selected: range === r }}
            >
              <Text
                style={[styles.rangeText, range === r && styles.rangeTextOn]}
              >
                {r}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {hasSeriesData ? (
        <View style={styles.chartWrap}>
          <Svg width={chartW} height={chartH}>
            {[0.25, 0.5, 0.75].map((t) => (
              <Line
                key={t}
                x1={0}
                y1={chartH * t}
                x2={chartW}
                y2={chartH * t}
                stroke="#F1F5F9"
                strokeWidth={1}
              />
            ))}
            <Polyline
              points={mineLine}
              fill="none"
              stroke={RED}
              strokeWidth={2}
            />
            <Polyline
              points={agentLine}
              fill="none"
              stroke={PURPLE}
              strokeWidth={2}
            />
            {series.mine.map((value, i) => {
              const last = Math.max(series.mine.length - 1, 1);
              const x =
                series.mine.length === 1 ? chartW / 2 : (i / last) * chartW;
              const padY = chartH * 0.08;
              const usable = Math.max(chartH - padY * 2, 1);
              const y = chartH - padY - (value / maxValue) * usable;
              return (
                <Circle
                  key={`my-${i}`}
                  cx={x}
                  cy={y}
                  r={3}
                  fill={RED}
                />
              );
            })}
            {series.agent.map((value, i) => {
              const last = Math.max(series.agent.length - 1, 1);
              const x =
                series.agent.length === 1 ? chartW / 2 : (i / last) * chartW;
              const padY = chartH * 0.08;
              const usable = Math.max(chartH - padY * 2, 1);
              const y = chartH - padY - (value / maxValue) * usable;
              return (
                <Circle
                  key={`ag-${i}`}
                  cx={x}
                  cy={y}
                  r={3}
                  fill={PURPLE}
                />
              );
            })}
          </Svg>
          <View style={styles.dayRow}>
            {buckets.labels.map((d, i) => (
              <Text key={`${d}-${i}`} style={styles.dayLabel}>
                {d}
              </Text>
            ))}
          </View>
          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: RED }]} />
              <Text style={styles.legendText}>
                {metric === "leads" ? "My Leads" : "My Installs"}
              </Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: PURPLE }]} />
              <Text style={styles.legendText}>
                {metric === "leads" ? "Agent Leads" : "Agent Installs"}
              </Text>
            </View>
          </View>
        </View>
      ) : (
        <View style={[styles.emptyWrap, { minHeight: chartH + scaleHeight(8) }]}>
          <View style={styles.emptyRule} />
          <Text style={styles.emptyTitle}>Metrics coming soon</Text>
          <Text style={styles.emptySub}>
            Trends appear when team data is connected.
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: scaleWidth(14),
    paddingHorizontal: scaleWidth(14),
    paddingTop: scaleHeight(12),
    paddingBottom: scaleHeight(12),
    marginBottom: scaleHeight(12),
    borderWidth: 1,
    borderColor: "#EEF2F7",
  },
  title: {
    fontFamily: "Poppins_700Bold",
    fontSize: scaleFont(15),
    color: "#0F172A",
  },
  subtitle: {
    marginTop: scaleHeight(1),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(11),
    color: "#94A3B8",
    marginBottom: scaleHeight(10),
  },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: scaleHeight(10),
    gap: scaleWidth(6),
    flexWrap: "wrap",
  },
  metricToggle: {
    flexDirection: "row",
    backgroundColor: "#F8FAFC",
    borderRadius: scaleWidth(16),
    padding: scaleWidth(2),
  },
  metricBtn: {
    paddingHorizontal: scaleWidth(10),
    paddingVertical: scaleHeight(5),
    borderRadius: scaleWidth(14),
  },
  metricBtnOn: {
    backgroundColor: RED,
  },
  metricText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(11),
    color: "#64748B",
  },
  metricTextOn: {
    color: "#FFFFFF",
  },
  rangeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(8),
  },
  rangeBtn: {
    paddingVertical: scaleHeight(3),
  },
  rangeText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: scaleFont(11),
    color: "#94A3B8",
  },
  rangeTextOn: {
    color: RED,
  },
  chartWrap: {
    alignItems: "center",
  },
  emptyWrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: scaleHeight(6),
  },
  emptyRule: {
    width: "72%",
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#E2E8F0",
    marginBottom: scaleHeight(10),
  },
  emptyTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: scaleFont(12),
    color: "#475569",
    textAlign: "center",
  },
  emptySub: {
    marginTop: scaleHeight(3),
    fontFamily: "Inter_400Regular",
    fontSize: scaleFont(11),
    color: "#94A3B8",
    textAlign: "center",
  },
  dayRow: {
    width: "100%",
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: scaleHeight(6),
    paddingHorizontal: scaleWidth(2),
  },
  dayLabel: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(10),
    color: "#94A3B8",
  },
  legend: {
    flexDirection: "row",
    justifyContent: "center",
    gap: scaleWidth(16),
    marginTop: scaleHeight(8),
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleWidth(5),
  },
  dot: {
    width: scaleWidth(7),
    height: scaleWidth(7),
    borderRadius: scaleWidth(4),
  },
  legendText: {
    fontFamily: "Inter_500Medium",
    fontSize: scaleFont(11),
    color: "#64748B",
  },
});
