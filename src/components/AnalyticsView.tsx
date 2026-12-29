"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Flame,
  Gauge,
  Inbox,
  TrendingUp,
} from "lucide-react";
import {
  BoardSettings,
  DayCapacityOverride,
  Source,
  Task,
} from "@/lib/types";
import {
  addDays,
  buildCapacityMap,
  computePeriodAnalytics,
  formatHours,
  formatShortDate,
  getDayOfWeek,
  getMondayOfWeek,
  getMonthRange,
  WEEKDAY_LABELS,
} from "@/lib/workload";

interface AnalyticsViewProps {
  today: string;
  tasks: Task[];
  sources: Source[];
  settings: BoardSettings;
  dayCapacities: DayCapacityOverride[];
}

type PeriodPreset = "this_week" | "last_week" | "two_weeks" | "this_month";

export function AnalyticsView({
  today,
  tasks,
  sources,
  settings,
  dayCapacities,
}: AnalyticsViewProps) {
  const [preset, setPreset] = useState<PeriodPreset>("two_weeks");
  const capacityMap = useMemo(
    () => buildCapacityMap(dayCapacities),
    [dayCapacities]
  );

  const range = useMemo(() => {
    const mon = getMondayOfWeek(today);
    switch (preset) {
      case "this_week":
        return { start: mon, end: addDays(mon, 6), label: "本周" };
      case "last_week":
        return { start: addDays(mon, -7), end: addDays(mon, -1), label: "上周" };
      case "two_weeks":
        return { start: mon, end: addDays(mon, 13), label: "当前双周" };
      case "this_month": {
        const m = getMonthRange(today);
        return { start: m.start, end: m.end, label: "本月" };
      }
    }
  }, [preset, today]);

  const analytics = useMemo(
    () =>
      computePeriodAnalytics(
        range.start,
        range.end,
        tasks,
        sources,
        settings,
        capacityMap
      ),
    [range, tasks, sources, settings, capacityMap]
  );

  const overloadedDays = useMemo(
    () => analytics.dailyWorkloads.filter((d) => d.isOverloaded),
    [analytics]
  );

  return (
    <div
      id="analytics-view"
      className="flex-1 overflow-y-auto bg-[var(--bg-canvas)] p-5"
    >
      <div className="mx-auto max-w-5xl space-y-5">
        {/* Header & Period Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
              <BarChart3 className="h-4.5 w-4.5 text-blue-600 dark:text-blue-400" />
              周期工作负载复盘统计
            </h2>
            <p className="font-mono-num mt-0.5 text-xs text-[var(--text-muted)]">
              统计区间：{range.start} 至 {range.end}（{analytics.workdayCount}{" "}
              个有效工作日）
            </p>
          </div>

          <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
            {(
              [
                { id: "this_week", label: "本周" },
                { id: "two_weeks", label: "当前双周" },
                { id: "this_month", label: "本月" },
                { id: "last_week", label: "上周" },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPreset(p.id)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                  preset === p.id
                    ? "bg-blue-600 text-white shadow-xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* 4 Precision KPI Cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {/* Card 1: Total Utilization */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>总排期 / 可用容量</span>
              <Gauge className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono-num text-2xl font-bold text-[var(--text-primary)]">
                {analytics.utilizationPct}%
              </span>
              <span className="font-mono-num text-xs text-[var(--text-muted)]">
                {formatHours(analytics.totalScheduledHours)} /{" "}
                {formatHours(analytics.totalCapacityHours)}
              </span>
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-subtle)]">
              <div
                style={{
                  width: `${Math.min(100, analytics.utilizationPct)}%`,
                }}
                className={`h-full rounded-full transition-all ${
                  analytics.utilizationPct > 100
                    ? "bg-red-600"
                    : analytics.utilizationPct >= 85
                    ? "bg-amber-500"
                    : "bg-blue-600"
                }`}
              />
            </div>
          </div>

          {/* Card 2: Interrupt Ratio */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>插单 / 应急占比</span>
              <Flame className="h-4 w-4 text-red-500" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span
                className={`font-mono-num text-2xl font-bold ${
                  analytics.interruptRatioPct >= 30
                    ? "text-red-600 dark:text-red-400"
                    : "text-[var(--text-primary)]"
                }`}
              >
                {analytics.interruptRatioPct}%
              </span>
              <span className="font-mono-num text-xs text-[var(--text-muted)]">
                共 {formatHours(analytics.totalInterruptHours)}
              </span>
            </div>
            <p className="mt-2.5 text-[11px] text-[var(--text-muted)]">
              统计所有标记为「插单类」来源的工时占比
            </p>
          </div>

          {/* Card 3: Overload Days */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>超载天数与峰值</span>
              <AlertTriangle
                className={`h-4 w-4 ${
                  analytics.overloadDaysCount > 0
                    ? "text-red-500"
                    : "text-emerald-500"
                }`}
              />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span
                className={`font-mono-num text-2xl font-bold ${
                  analytics.overloadDaysCount > 0
                    ? "text-red-600 dark:text-red-400"
                    : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {analytics.overloadDaysCount} 天
              </span>
              {analytics.peakOverloadDay ? (
                <span className="font-mono-num text-xs font-semibold text-red-600 dark:text-red-400">
                  峰值 +{formatHours(analytics.peakOverloadDay.overloadHours)}
                </span>
              ) : (
                <span className="text-xs text-emerald-600 dark:text-emerald-400">
                  水位健康
                </span>
              )}
            </div>
            <p className="mt-2.5 text-[11px] text-[var(--text-muted)]">
              {analytics.peakOverloadDay
                ? `最满载日：${formatShortDate(analytics.peakOverloadDay.date)}（${formatHours(
                    analytics.peakOverloadDay.totalHours
                  )} / ${formatHours(analytics.peakOverloadDay.capacity.hours)}）`
                : "该区间内每日均未突破有效工时红线"}
            </p>
          </div>

          {/* Card 4: Displaced & Backlog */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>顺延影响与积压</span>
              <Inbox className="h-4 w-4 text-amber-500" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono-num text-2xl font-bold text-[var(--text-primary)]">
                {analytics.displacedTaskCount} 项
              </span>
              <span className="text-xs text-amber-600 dark:text-amber-400">
                因插单顺延
              </span>
            </div>
            <p className="mt-2.5 text-[11px] text-[var(--text-muted)]">
              待排期池积压：{analytics.backlogCount} 项（共{" "}
              <span className="font-mono-num font-semibold text-[var(--text-secondary)]">
                {formatHours(analytics.backlogHours)}
              </span>
              ）
            </p>
          </div>
        </div>

        {/* Two-Column Breakdown */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Source Distribution */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 lg:col-span-7">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                <TrendingUp className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                各来源工时投入分布
              </h3>
              <span className="font-mono-num text-xs text-[var(--text-muted)]">
                总计 {formatHours(analytics.totalScheduledHours)}
              </span>
            </div>

            {/* Stacked Composition Ribbon */}
            {analytics.totalScheduledHours > 0 && (
              <div className="mt-3.5 flex h-3 w-full overflow-hidden rounded-full bg-[var(--bg-surface-subtle)]">
                {analytics.sourceBreakdown
                  .filter((s) => s.hours > 0)
                  .map((s) => (
                    <div
                      key={s.sourceId}
                      style={{
                        width: `${s.pct}%`,
                        backgroundColor: s.color,
                      }}
                      title={`${s.name}: ${formatHours(s.hours)} (${s.pct}%)`}
                      className="h-full border-r border-white/30 last:border-r-0"
                    />
                  ))}
              </div>
            )}

            <div className="mt-4 space-y-3">
              {analytics.sourceBreakdown.map((item) => (
                <div key={item.sourceId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        style={{ backgroundColor: item.color }}
                        className="h-2.5 w-2.5 rounded-full"
                      />
                      <span className="font-medium text-[var(--text-primary)]">
                        {item.name}
                      </span>
                      {item.isInterrupt && (
                        <span className="rounded bg-red-500/10 px-1.5 py-0.5 text-[10px] font-medium text-red-600 dark:text-red-400">
                          插单类
                        </span>
                      )}
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {item.taskCount} 项任务
                      </span>
                    </div>
                    <div className="font-mono-num flex items-center gap-2.5">
                      <span className="font-semibold text-[var(--text-primary)]">
                        {formatHours(item.hours)}
                      </span>
                      <span className="w-9 text-right text-[var(--text-muted)]">
                        {item.pct}%
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-subtle)]">
                    <div
                      style={{
                        width: `${item.pct}%`,
                        backgroundColor: item.color,
                      }}
                      className="h-full rounded-full transition-all"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Overload Days Evidence List */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 lg:col-span-5">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                <AlertTriangle className="h-4 w-4 text-red-500" />
                超载日期明细
              </h3>
              <span className="font-mono-num text-xs text-[var(--text-muted)]">
                {overloadedDays.length} 天
              </span>
            </div>

            {overloadedDays.length === 0 ? (
              <div className="flex h-48 flex-col items-center justify-center text-center">
                <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  该周期内没有超载日期
                </p>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  每日排期均控制在有效专注工时上限以内
                </p>
              </div>
            ) : (
              <div className="mt-3 max-h-[300px] space-y-2.5 overflow-y-auto pr-1">
                {overloadedDays.map((day) => (
                  <div
                    key={day.date}
                    className="rounded-lg border border-red-500/25 bg-red-500/[0.04] p-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-num text-xs font-semibold text-[var(--text-primary)]">
                          {day.date}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)]">
                          周{WEEKDAY_LABELS[getDayOfWeek(day.date)]}
                        </span>
                        {day.capacity.label && (
                          <span className="rounded bg-amber-500/15 px-1 text-[10px] text-amber-700 dark:text-amber-300">
                            {day.capacity.label}
                          </span>
                        )}
                      </div>
                      <span className="font-mono-num rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        +{formatHours(day.overloadHours)}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                      <span>
                        已排{" "}
                        <strong className="font-mono-num text-[var(--text-primary)]">
                          {formatHours(day.totalHours)}
                        </strong>{" "}
                        / 上限 {formatHours(day.capacity.hours)}
                      </span>
                      <span className="font-mono-num text-red-600 dark:text-red-400">
                        {day.utilizationPct}%
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap gap-1">
                      {[...day.bySource].reverse().map((s) => (
                        <span
                          key={s.sourceId}
                          className="inline-flex items-center gap-1 rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)] ring-1 ring-[var(--border-subtle)]"
                        >
                          <span
                            style={{ backgroundColor: s.color }}
                            className="h-1.5 w-1.5 rounded-full"
                          />
                          {s.sourceName}{" "}
                          <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                            {formatHours(s.hours)}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
