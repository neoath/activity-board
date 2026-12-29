"use client";

import React, { useMemo, useState } from "react";
import { AlertTriangle, CalendarCog, RotateCcw, X } from "lucide-react";
import { BoardSettings, DayCapacityOverride } from "@/lib/types";
import {
  DailyWorkload,
  formatHours,
  formatShortDate,
  getDayOfWeek,
  WEEKDAY_LABELS,
} from "@/lib/workload";

export const LEFT_COL_WIDTH = 196;

interface WaterlineChartProps {
  workloads: DailyWorkload[];
  today: string;
  colWidth: number;
  settings: BoardSettings;
  isEditable: boolean;
  hoveredDate: string | null;
  highlightedSourceId: string | null;
  onHoverDate: (date: string | null) => void;
  onUpdateDayCapacity: (
    date: string,
    hours: number | null,
    label: string
  ) => Promise<void> | void;
  sandboxDeltaByDate?: Record<string, number>;
}

interface CapacityPopoverState {
  date: string;
  hours: string;
  label: string;
  rect: { left: number; top: number };
}

export function WaterlineChart({
  workloads,
  today,
  colWidth,
  settings,
  isEditable,
  hoveredDate,
  highlightedSourceId,
  onHoverDate,
  onUpdateDayCapacity,
  sandboxDeltaByDate,
}: WaterlineChartProps) {
  const [popover, setPopover] = useState<CapacityPopoverState | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{
    x: number;
    y: number;
    day: DailyWorkload;
  } | null>(null);
  const [savingCap, setSavingCap] = useState(false);

  const chartHeight = 136;

  // Compute clean Y-axis maximum so waterline & peaks have clear headroom
  const yMax = useMemo(() => {
    let peak = Math.max(settings.defaultDailyCapacity, 6);
    for (const d of workloads) {
      peak = Math.max(peak, d.totalHours, d.capacity.hours);
    }
    const padded = peak * 1.18 + 1;
    // Round up to a neat multiple of 2
    return Math.max(8, Math.ceil(padded / 2) * 2);
  }, [workloads, settings.defaultDailyCapacity]);

  const yTicks = useMemo(() => {
    const step = yMax <= 10 ? 2 : yMax <= 16 ? 3 : 4;
    const ticks: number[] = [];
    for (let v = 0; v <= yMax; v += step) {
      ticks.push(v);
    }
    if (ticks[ticks.length - 1] !== yMax) ticks.push(yMax);
    return ticks;
  }, [yMax]);

  const openCapacityEditor = (
    e: React.MouseEvent<HTMLButtonElement>,
    day: DailyWorkload
  ) => {
    if (!isEditable) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clampedLeft = Math.min(
      Math.max(12, rect.left - 80),
      window.innerWidth - 280
    );
    setPopover({
      date: day.date,
      hours: String(day.capacity.hours),
      label: day.capacity.label,
      rect: { left: clampedLeft, top: rect.bottom + 6 },
    });
  };

  const applyCapacity = async (hours: number | null, label: string) => {
    if (!popover) return;
    setSavingCap(true);
    try {
      await onUpdateDayCapacity(popover.date, hours, label);
      setPopover(null);
    } finally {
      setSavingCap(false);
    }
  };

  const barWidth = Math.max(16, Math.min(36, Math.round(colWidth * 0.56)));

  return (
    <div className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] select-none">
      {/* Date Header Row */}
      <div className="flex border-b border-[var(--border-subtle)]">
        <div
          style={{ width: LEFT_COL_WIDTH, minWidth: LEFT_COL_WIDTH }}
          className="sticky left-0 z-30 flex items-center justify-between border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2"
        >
          <div className="flex flex-col">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              每日负载水位
            </span>
            <span className="text-[11px] text-[var(--text-secondary)]">
              基准上限{" "}
              <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                {formatHours(settings.defaultDailyCapacity)}
              </span>
              /天
            </span>
          </div>
          {isEditable && (
            <span
              className="text-[10px] text-[var(--text-muted)]"
              title="点击右侧任意日期可修改当天可用工时（请假/开会/加班）"
            >
              点日期调容量
            </span>
          )}
        </div>

        <div className="flex">
          {workloads.map((day) => {
            const dow = getDayOfWeek(day.date);
            const isToday = day.date === today;
            const isRest = day.capacity.hours === 0;
            const isHovered = hoveredDate === day.date;

            return (
              <button
                key={day.date}
                type="button"
                id={`day-header-${day.date}`}
                onClick={(e) => openCapacityEditor(e, day)}
                onMouseEnter={() => onHoverDate(day.date)}
                onMouseLeave={() => onHoverDate(null)}
                style={{ width: colWidth, minWidth: colWidth }}
                className={`group relative flex flex-col items-center justify-center border-r border-[var(--border-subtle)] py-1.5 transition-colors ${
                  isEditable ? "cursor-pointer" : "cursor-default"
                } ${
                  isToday
                    ? "bg-[var(--today-tint)]"
                    : isRest
                    ? "bg-[var(--weekend-tint)]"
                    : isHovered
                    ? "bg-[var(--bg-surface-subtle)]"
                    : ""
                }`}
              >
                <div className="flex items-center gap-1">
                  <span
                    className={`text-[10px] font-medium ${
                      isToday
                        ? "text-blue-600 dark:text-blue-400"
                        : isRest
                        ? "text-[var(--text-muted)]"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    周{WEEKDAY_LABELS[dow]}
                  </span>
                  <span
                    className={`font-mono-num text-[11px] font-semibold ${
                      isToday
                        ? "rounded bg-blue-600 px-1 py-0.5 leading-none text-white"
                        : "text-[var(--text-primary)]"
                    }`}
                  >
                    {formatShortDate(day.date)}
                  </span>
                </div>

                {/* Capacity Pill */}
                <div className="mt-0.5 flex items-center gap-0.5">
                  <span
                    className={`font-mono-num inline-flex items-center gap-0.5 rounded px-1 py-[1px] text-[10px] leading-tight ${
                      day.capacity.isOverride
                        ? "bg-amber-500/15 font-semibold text-amber-700 dark:text-amber-300"
                        : isRest
                        ? "text-[var(--text-muted)]"
                        : "text-[var(--text-muted)] group-hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {day.capacity.hours === 0
                      ? day.capacity.label || "休"
                      : `${formatHours(day.capacity.hours)}${
                          day.capacity.label ? ` · ${day.capacity.label.slice(0, 3)}` : ""
                        }`}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Stacked Waterline Bars Row */}
      <div className="flex">
        {/* Sticky Left Y-Axis Scale & Legend */}
        <div
          style={{ width: LEFT_COL_WIDTH, minWidth: LEFT_COL_WIDTH, height: chartHeight + 28 }}
          className="sticky left-0 z-30 flex flex-col justify-between border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5"
        >
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
              <span className="inline-block h-0 w-4 border-t-2 border-dashed border-slate-400 dark:border-slate-500" />
              <span>每日可用水位线</span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
              <span className="overload-hatch inline-block h-3 w-4 rounded-[2px] border border-red-600/80 bg-red-600/85" />
              <span className="font-medium text-red-600 dark:text-red-400">
                超出水位（超载）
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-0.5 border-t border-[var(--border-subtle)] pt-2">
            <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
              <span>刻度范围</span>
              <span className="font-mono-num">0h — {yMax}h</span>
            </div>
            <div className="text-[10px] text-[var(--text-muted)]">
              柱顶优先堆叠插单来源，一目了然定位爆载元凶
            </div>
          </div>
        </div>

        {/* Chart Columns */}
        <div
          className="relative flex"
          style={{ height: chartHeight + 28 }}
        >
          {/* Horizontal Reference Gridlines */}
          <div
            className="pointer-events-none absolute inset-x-0 top-[20px]"
            style={{ height: chartHeight }}
          >
            {yTicks.map((tick) => {
              const bottomPct = (tick / yMax) * 100;
              return (
                <div
                  key={tick}
                  style={{ bottom: `${bottomPct}%` }}
                  className="absolute inset-x-0 flex items-center border-t border-slate-200/70 dark:border-slate-800/80"
                >
                  <span className="font-mono-num -translate-y-1/2 bg-[var(--bg-surface)]/85 px-1 text-[9px] text-[var(--text-muted)]">
                    {tick}h
                  </span>
                </div>
              );
            })}
          </div>

          {/* Per-Day Columns */}
          {workloads.map((day) => {
            const isToday = day.date === today;
            const isRest = day.capacity.hours === 0;
            const isHovered = hoveredDate === day.date;
            const capPct = Math.min(100, (day.capacity.hours / yMax) * 100);
            const totalPct = Math.min(100, (day.totalHours / yMax) * 100);
            const overloadPct = day.isOverloaded
              ? Math.max(0, totalPct - capPct)
              : 0;
            const sandboxDelta = sandboxDeltaByDate?.[day.date] ?? 0;

            return (
              <div
                key={day.date}
                style={{ width: colWidth, minWidth: colWidth }}
                onMouseEnter={(e) => {
                  onHoverDate(day.date);
                  setTooltipPos({ x: e.clientX, y: e.clientY, day });
                }}
                onMouseMove={(e) => {
                  setTooltipPos({ x: e.clientX, y: e.clientY, day });
                }}
                onMouseLeave={() => {
                  onHoverDate(null);
                  setTooltipPos(null);
                }}
                className={`relative border-r border-[var(--border-subtle)] transition-colors ${
                  isToday
                    ? "bg-[var(--today-tint)]"
                    : isRest
                    ? "bg-[var(--weekend-tint)]"
                    : isHovered
                    ? "bg-[var(--bg-surface-subtle)]/75"
                    : ""
                }`}
              >
                {/* Today Vertical Guide */}
                {isToday && (
                  <div className="pointer-events-none absolute inset-y-0 left-1/2 z-0 w-px -translate-x-1/2 bg-blue-500/30" />
                )}

                {/* Plotting Area */}
                <div
                  className="relative mx-auto mt-[20px] flex items-end justify-center"
                  style={{ height: chartHeight }}
                >
                  {/* Per-day Stepped Capacity Waterline */}
                  {day.capacity.hours > 0 && (
                    <div
                      style={{ bottom: `${capPct}%` }}
                      className={`pointer-events-none absolute inset-x-0 z-10 border-t-[1.5px] border-dashed transition-all ${
                        day.isOverloaded
                          ? "border-red-500 dark:border-red-400"
                          : "border-slate-400/80 dark:border-slate-500/80"
                      }`}
                    />
                  )}

                  {/* Top Callout Label (Overload +Xh or Normal Total) */}
                  {day.totalHours > 0 && (
                    <div
                      style={{
                        bottom: `calc(${totalPct}% + 4px)`,
                      }}
                      className="pointer-events-none absolute z-20 flex flex-col items-center"
                    >
                      {day.isOverloaded ? (
                        <span className="font-mono-num inline-flex items-center rounded bg-red-600 px-1 py-[1px] text-[10px] font-bold leading-none text-white shadow-xs">
                          +{formatHours(day.overloadHours)}
                        </span>
                      ) : (
                        <span className="font-mono-num text-[10px] font-medium leading-none text-[var(--text-secondary)]">
                          {formatHours(day.totalHours)}
                        </span>
                      )}
                      {Math.abs(sandboxDelta) >= 0.1 && (
                        <span
                          className={`font-mono-num mt-0.5 rounded px-1 text-[9px] font-semibold leading-tight ${
                            sandboxDelta > 0
                              ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                              : "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                          }`}
                        >
                          {sandboxDelta > 0 ? "+" : ""}
                          {formatHours(sandboxDelta)}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Stacked Source Bar */}
                  {day.totalHours > 0 && (
                    <div
                      style={{
                        width: barWidth,
                        height: `${totalPct}%`,
                      }}
                      className={`relative z-[5] flex flex-col-reverse overflow-hidden rounded-t-[4px] transition-all duration-150 ${
                        day.isOverloaded
                          ? "ring-1 ring-red-500/70"
                          : "ring-1 ring-black/5 dark:ring-white/10"
                      }`}
                    >
                      {day.bySource.map((seg) => {
                        const segPct = (seg.hours / day.totalHours) * 100;
                        const dimmed =
                          highlightedSourceId !== null &&
                          highlightedSourceId !== seg.sourceId;
                        return (
                          <div
                            key={seg.sourceId}
                            style={{
                              height: `${segPct}%`,
                              backgroundColor: seg.color,
                              opacity: dimmed ? 0.22 : 0.92,
                            }}
                            className="w-full border-t border-white/25 first:border-t-0 transition-opacity"
                          />
                        );
                      })}

                      {/* Diagonal Red Hatched Overlay strictly above capacity waterline */}
                      {day.isOverloaded && overloadPct > 0 && (
                        <div
                          style={{
                            height: `${(overloadPct / totalPct) * 100}%`,
                          }}
                          className="overload-hatch pointer-events-none absolute inset-x-0 top-0 border-b-2 border-red-600/90 bg-red-600/25"
                        />
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Rich Floating Hover Tooltip */}
      {tooltipPos && !popover && (
        <div
          style={{
            left: Math.min(tooltipPos.x + 14, window.innerWidth - 290),
            top: Math.min(tooltipPos.y + 14, window.innerHeight - 240),
          }}
          className="pointer-events-none fixed z-50 w-[272px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
            <div className="flex items-center gap-1.5">
              <span className="font-mono-num text-xs font-semibold text-[var(--text-primary)]">
                {tooltipPos.day.date}
              </span>
              <span className="text-xs text-[var(--text-muted)]">
                周{WEEKDAY_LABELS[getDayOfWeek(tooltipPos.day.date)]}
              </span>
              {tooltipPos.day.capacity.label && (
                <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                  {tooltipPos.day.capacity.label}
                </span>
              )}
            </div>
            {tooltipPos.day.isOverloaded ? (
              <span className="font-mono-num inline-flex items-center gap-1 rounded bg-red-600/15 px-1.5 py-0.5 text-[11px] font-bold text-red-600 dark:text-red-400">
                <AlertTriangle className="h-3 w-3" />+
                {formatHours(tooltipPos.day.overloadHours)}
              </span>
            ) : (
              <span className="font-mono-num text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                {tooltipPos.day.capacity.hours > 0
                  ? `${tooltipPos.day.utilizationPct}%`
                  : "休息日"}
              </span>
            )}
          </div>

          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-[var(--text-secondary)]">当日已排 / 上限</span>
            <span className="font-mono-num font-semibold text-[var(--text-primary)]">
              {formatHours(tooltipPos.day.totalHours)} /{" "}
              {formatHours(tooltipPos.day.capacity.hours)}
            </span>
          </div>

          {tooltipPos.day.bySource.length === 0 ? (
            <p className="mt-2 text-[11px] text-[var(--text-muted)]">
              当日暂无排期任务
            </p>
          ) : (
            <div className="mt-2 space-y-2">
              {[...tooltipPos.day.bySource].reverse().map((seg) => (
                <div key={seg.sourceId} className="space-y-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: seg.color }}
                      />
                      {seg.sourceName}
                    </span>
                    <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                      {formatHours(seg.hours)}
                    </span>
                  </div>
                  {seg.tasks.map((t) => (
                    <div
                      key={t.taskId}
                      className="flex items-center justify-between pl-3.5 text-[11px] text-[var(--text-secondary)]"
                    >
                      <span className="truncate pr-2">{t.title}</span>
                      <span className="font-mono-num shrink-0 text-[var(--text-muted)]">
                        {formatHours(t.hours)}
                      </span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Day Capacity Override Popover (Manage Mode) */}
      {popover && isEditable && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setPopover(null)}
          />
          <div
            style={{ left: popover.rect.left, top: popover.rect.top }}
            className="fixed z-50 w-[264px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <CalendarCog className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <span className="font-mono-num text-xs font-semibold text-[var(--text-primary)]">
                  {popover.date} 容量调整
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPopover(null)}
                className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Quick Presets */}
            <div className="mt-2.5 grid grid-cols-2 gap-1.5">
              {[
                { label: "请假 / 休息", hours: 0, tag: "请假" },
                { label: "开会日 (3h)", hours: 3, tag: "开会日" },
                { label: "半天 (3h)", hours: 3, tag: "半天" },
                { label: "加班 (8h)", hours: 8, tag: "加班" },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  disabled={savingCap}
                  onClick={() => applyCapacity(preset.hours, preset.tag)}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2 py-1.5 text-left text-[11px] font-medium text-[var(--text-primary)] transition hover:border-blue-500/60 hover:bg-blue-500/5"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="mt-3 space-y-2 border-t border-[var(--border-subtle)] pt-2.5">
              <div className="flex items-center gap-2">
                <label className="w-14 shrink-0 text-[11px] text-[var(--text-secondary)]">
                  可用工时
                </label>
                <input
                  type="number"
                  min={0}
                  max={24}
                  step={0.5}
                  value={popover.hours}
                  onChange={(e) =>
                    setPopover({ ...popover, hours: e.target.value })
                  }
                  className="font-mono-num w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-blue-500"
                />
              </div>
              <div className="flex items-center gap-2">
                <label className="w-14 shrink-0 text-[11px] text-[var(--text-secondary)]">
                  标签备注
                </label>
                <input
                  type="text"
                  maxLength={20}
                  placeholder="如：评审日 / 调休"
                  value={popover.label}
                  onChange={(e) =>
                    setPopover({ ...popover, label: e.target.value })
                  }
                  className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-blue-500"
                />
              </div>
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  disabled={savingCap}
                  onClick={() => applyCapacity(null, "")}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
                >
                  <RotateCcw className="h-3 w-3" />
                  恢复默认
                </button>
                <button
                  type="button"
                  disabled={savingCap}
                  onClick={() => {
                    const num = Number(popover.hours);
                    if (!Number.isNaN(num) && num >= 0 && num <= 24) {
                      applyCapacity(num, popover.label.trim());
                    }
                  }}
                  className="rounded-md bg-blue-600 px-3 py-1 text-[11px] font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  保存
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
