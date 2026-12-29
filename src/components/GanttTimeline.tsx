"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Circle,
  Clock,
  PauseCircle,
  Plus,
  SlidersHorizontal,
} from "lucide-react";
import {
  BoardSettings,
  DayCapacityOverride,
  Source,
  Task,
  TaskStatus,
} from "@/lib/types";
import {
  addDays,
  buildCapacityMap,
  computeTaskDailyHours,
  diffDays,
  formatHours,
  getBaselineShift,
  getEffectiveDayCapacity,
  packTasksIntoTracks,
} from "@/lib/workload";
import { LEFT_COL_WIDTH } from "./WaterlineChart";

export type TimelineGroupMode = "swimlane" | "flat";

interface GanttTimelineProps {
  dates: string[];
  today: string;
  colWidth: number;
  tasks: Task[];
  sources: Source[];
  settings: BoardSettings;
  dayCapacities: DayCapacityOverride[];
  groupMode: TimelineGroupMode;
  isEditable: boolean;
  hoveredDate: string | null;
  highlightedSourceId: string | null;
  selectedTaskId: string | null;
  onHoverDate: (date: string | null) => void;
  onSelectTask: (task: Task) => void;
  onQuickAddInSource: (sourceId: string, startDate?: string) => void;
  onPreviewDrag: (
    preview: { taskId: string; startDate: string; endDate: string } | null
  ) => void;
  onCommitDrag: (
    task: Task,
    newStartDate: string,
    newEndDate: string,
    newSourceId?: string
  ) => void;
  onDropBacklogTask: (
    taskId: string,
    startDate: string,
    targetSourceId?: string
  ) => void;
  onCycleTaskStatus: (task: Task) => void;
}

interface ActiveDragState {
  task: Task;
  mode: "move" | "resize-left" | "resize-right";
  startX: number;
  origStart: string;
  origEnd: string;
  curStart: string;
  curEnd: string;
  hasMoved: boolean;
}

const TRACK_HEIGHT = 40;
const STATUS_ICONS: Record<TaskStatus, React.ReactNode> = {
  todo: <Circle className="h-3.5 w-3.5 text-slate-400" />,
  in_progress: <Clock className="h-3.5 w-3.5 text-blue-500" />,
  done: <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />,
  paused: <PauseCircle className="h-3.5 w-3.5 text-amber-500" />,
};

export function GanttTimeline({
  dates,
  today,
  colWidth,
  tasks,
  sources,
  settings,
  dayCapacities,
  groupMode,
  isEditable,
  hoveredDate,
  highlightedSourceId,
  selectedTaskId,
  onHoverDate,
  onSelectTask,
  onQuickAddInSource,
  onPreviewDrag,
  onCommitDrag,
  onDropBacklogTask,
  onCycleTaskStatus,
}: GanttTimelineProps) {
  const [dragState, setDragState] = useState<ActiveDragState | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    date: string;
    sourceId?: string;
  } | null>(null);

  const dragRef = useRef<ActiveDragState | null>(null);

  const capacityMap = useMemo(
    () => buildCapacityMap(dayCapacities),
    [dayCapacities]
  );
  const sourceById = useMemo(
    () => new Map(sources.map((s) => [s.id, s])),
    [sources]
  );

  const windowStart = dates[0];
  const windowEnd = dates[dates.length - 1];
  const totalGridWidth = dates.length * colWidth;

  // Apply active drag preview coordinates to tasks so rendering & baseline ghost bars stay in sync
  const displayTasks = useMemo(() => {
    if (!dragState) return tasks;
    return tasks.map((t) =>
      t.id === dragState.task.id
        ? { ...t, startDate: dragState.curStart, endDate: dragState.curEnd }
        : t
    );
  }, [tasks, dragState]);

  const scheduledTasks = useMemo(
    () => displayTasks.filter((t) => t.startDate && t.endDate),
    [displayTasks]
  );

  // Per-source hours in current visible window
  const sourceWindowHours = useMemo(() => {
    const map = new Map<string, number>();
    const dateSet = new Set(dates);
    for (const t of scheduledTasks) {
      const perDay = computeTaskDailyHours(t, settings, capacityMap);
      let sum = 0;
      for (const [d, h] of Object.entries(perDay)) {
        if (dateSet.has(d)) sum += h;
      }
      map.set(t.sourceId, Math.round(((map.get(t.sourceId) ?? 0) + sum) * 10) / 10);
    }
    return map;
  }, [scheduledTasks, dates, settings, capacityMap]);

  const startPointerDrag = (
    e: React.PointerEvent,
    task: Task,
    mode: "move" | "resize-left" | "resize-right"
  ) => {
    if (!isEditable || !task.startDate || !task.endDate) return;
    if (e.button !== 0) return;
    e.stopPropagation();

    const initial: ActiveDragState = {
      task,
      mode,
      startX: e.clientX,
      origStart: task.startDate,
      origEnd: task.endDate,
      curStart: task.startDate,
      curEnd: task.endDate,
      hasMoved: false,
    };
    dragRef.current = initial;
    setDragState(initial);

    const handleMove = (ev: PointerEvent) => {
      const st = dragRef.current;
      if (!st) return;
      const dx = ev.clientX - st.startX;
      const deltaDays = Math.round(dx / colWidth);
      if (Math.abs(dx) > 4) st.hasMoved = true;

      let nextStart = st.origStart;
      let nextEnd = st.origEnd;

      if (st.mode === "move") {
        nextStart = addDays(st.origStart, deltaDays);
        nextEnd = addDays(st.origEnd, deltaDays);
      } else if (st.mode === "resize-left") {
        const candidate = addDays(st.origStart, deltaDays);
        nextStart = candidate <= st.origEnd ? candidate : st.origEnd;
      } else if (st.mode === "resize-right") {
        const candidate = addDays(st.origEnd, deltaDays);
        nextEnd = candidate >= st.origStart ? candidate : st.origStart;
      }

      if (nextStart !== st.curStart || nextEnd !== st.curEnd) {
        const updated = { ...st, curStart: nextStart, curEnd: nextEnd };
        dragRef.current = updated;
        setDragState(updated);
        onPreviewDrag({
          taskId: st.task.id,
          startDate: nextStart,
          endDate: nextEnd,
        });
      }
    };

    const handleUp = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      const st = dragRef.current;
      dragRef.current = null;
      setDragState(null);
      onPreviewDrag(null);

      if (!st) return;
      if (st.curStart !== st.origStart || st.curEnd !== st.origEnd) {
        onCommitDrag(st.task, st.curStart, st.curEnd);
      } else if (!st.hasMoved) {
        onSelectTask(st.task);
      }
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
  };

  const getSpanGeometry = (startDate: string, endDate: string) => {
    if (endDate < windowStart || startDate > windowEnd) return null;
    const clampedStart = startDate < windowStart ? windowStart : startDate;
    const clampedEnd = endDate > windowEnd ? windowEnd : endDate;
    const startIdx = diffDays(windowStart, clampedStart);
    const spanDays = diffDays(clampedStart, clampedEnd) + 1;
    return {
      left: startIdx * colWidth + 3,
      width: Math.max(colWidth - 6, spanDays * colWidth - 6),
      clippedLeft: startDate < windowStart,
      clippedRight: endDate > windowEnd,
    };
  };

  const renderGridBackdrop = (rowHeight: number, sourceId?: string) => (
    <div
      className="absolute inset-0 flex"
      style={{ width: totalGridWidth, height: rowHeight }}
    >
      {dates.map((d) => {
        const cap = getEffectiveDayCapacity(d, settings, capacityMap);
        const isToday = d === today;
        const isRest = cap.hours === 0;
        const isHovered = hoveredDate === d;
        const isDrop =
          dropTarget?.date === d &&
          (sourceId === undefined || dropTarget.sourceId === sourceId);

        return (
          <div
            key={d}
            style={{ width: colWidth, minWidth: colWidth }}
            onMouseEnter={() => onHoverDate(d)}
            onDragOver={(e) => {
              if (!isEditable) return;
              if (e.dataTransfer.types.includes("application/x-activity-task")) {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                setDropTarget({ date: d, sourceId });
              }
            }}
            onDragLeave={() => {
              setDropTarget((prev) =>
                prev?.date === d && prev?.sourceId === sourceId ? null : prev
              );
            }}
            onDrop={(e) => {
              if (!isEditable) return;
              const taskId = e.dataTransfer.getData("application/x-activity-task");
              setDropTarget(null);
              if (taskId) {
                e.preventDefault();
                onDropBacklogTask(taskId, d, sourceId);
              }
            }}
            onDoubleClick={() => {
              if (isEditable) {
                onQuickAddInSource(sourceId ?? sources[0]?.id ?? "", d);
              }
            }}
            className={`relative h-full border-r border-[var(--border-subtle)]/75 transition-colors ${
              isDrop
                ? "bg-blue-500/15 ring-1 ring-inset ring-blue-500/50"
                : isToday
                ? "bg-[var(--today-tint)]"
                : isRest
                ? "bg-[var(--weekend-tint)]"
                : isHovered
                ? "bg-[var(--bg-surface-subtle)]/45"
                : ""
            }`}
          >
            {isToday && (
              <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-blue-500/30" />
            )}
          </div>
        );
      })}
    </div>
  );

  const renderTaskBar = (task: Task, trackIndex: number) => {
    if (!task.startDate || !task.endDate) return null;
    const src = sourceById.get(task.sourceId);
    const color = src?.color ?? "#64748B";
    const geom = getSpanGeometry(task.startDate, task.endDate);
    const shift = getBaselineShift(task);
    const baselineGeom =
      shift.isShifted && task.baselineStartDate && task.baselineEndDate
        ? getSpanGeometry(task.baselineStartDate, task.baselineEndDate)
        : null;

    if (!geom && !baselineGeom) return null;

    const top = trackIndex * TRACK_HEIGHT + 5;
    const barHeight = TRACK_HEIGHT - 10;
    const isSelected = selectedTaskId === task.id;
    const isDragging = dragState?.task.id === task.id;
    const isDimmed =
      highlightedSourceId !== null && highlightedSourceId !== task.sourceId;
    const hasCustomDaily = Object.keys(task.dailyOverrides ?? {}).length > 0;
    const isPaused = task.status === "paused";
    const isDone = task.status === "done";

    return (
      <React.Fragment key={task.id}>
        {/* Baseline Ghost Outline Bar */}
        {baselineGeom && (
          <div
            style={{
              left: baselineGeom.left,
              width: baselineGeom.width,
              top,
              height: barHeight,
              opacity: isDimmed ? 0.15 : 0.85,
            }}
            title={`原计划排期：${task.baselineStartDate} ~ ${task.baselineEndDate}`}
            className="baseline-hatch pointer-events-none absolute z-[3] flex items-center rounded-[6px] border border-dashed border-slate-400/90 px-2 dark:border-slate-500/90"
          >
            <span className="truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
              原计划
            </span>
          </div>
        )}

        {/* Active Task Bar */}
        {geom && (
          <div
            id={`task-bar-${task.id}`}
            style={{
              left: geom.left,
              width: geom.width,
              top,
              height: barHeight,
              opacity: isDimmed ? 0.2 : isPaused ? 0.55 : 1,
              borderColor: isSelected ? color : `${color}55`,
            }}
            onPointerDown={(e) => startPointerDrag(e, task, "move")}
            onClick={(e) => {
              if (!isEditable) {
                e.stopPropagation();
                onSelectTask(task);
              }
            }}
            className={`group absolute z-[10] flex items-center overflow-hidden rounded-[6px] border bg-[var(--bg-surface)] transition-shadow ${
              isEditable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
            } ${
              isDragging
                ? "z-30 shadow-lg ring-2 ring-blue-500/50"
                : isSelected
                ? "z-20 shadow-md ring-2 ring-blue-500/35"
                : "hover:z-20 hover:shadow-sm"
            } ${geom.clippedLeft ? "rounded-l-none border-l-0" : ""} ${
              geom.clippedRight ? "rounded-r-none border-r-0" : ""
            }`}
          >
            {/* Semantic Tinted Surface Layer (opaque base underneath prevents ghost text bleed) */}
            <div
              style={{ backgroundColor: `${color}16` }}
              className="pointer-events-none absolute inset-0"
            />

            {/* Left Solid Semantic Strip */}
            {!geom.clippedLeft && (
              <span
                style={{ backgroundColor: color }}
                className="relative z-[1] h-full w-[3.5px] shrink-0"
              />
            )}

            {/* Left Resize Handle */}
            {isEditable && !geom.clippedLeft && (
              <div
                onPointerDown={(e) => startPointerDrag(e, task, "resize-left")}
                className="absolute inset-y-0 left-0 z-20 w-2 cursor-ew-resize hover:bg-blue-500/25"
                title="拖动调整开始日期"
              />
            )}

            {/* Bar Content */}
            <div className="relative z-[1] flex min-w-0 flex-1 items-center gap-1.5 px-2">
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  if (isEditable) onCycleTaskStatus(task);
                }}
                title={isEditable ? "点击快速切换状态" : undefined}
                className={`shrink-0 ${
                  isEditable ? "cursor-pointer hover:scale-110" : "cursor-default"
                } transition-transform`}
              >
                {STATUS_ICONS[task.status]}
              </button>

              <span
                className={`truncate text-xs font-medium text-[var(--text-primary)] ${
                  isDone ? "line-through opacity-70" : ""
                }`}
              >
                {task.title}
              </span>

              {task.isDisplaced && (
                <span className="font-mono-num inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-500/20 px-1 py-[1px] text-[9px] font-semibold text-amber-700 dark:text-amber-300">
                  顺延{shift.isDelayed && shift.delayDays > 0 ? ` +${shift.delayDays}d` : ""}
                </span>
              )}

              {hasCustomDaily && (
                <span
                  title="已按天微调工时"
                  className="shrink-0 text-[var(--text-muted)]"
                >
                  <SlidersHorizontal className="h-2.5 w-2.5" />
                </span>
              )}

              <span
                style={{ color }}
                className="font-mono-num ml-auto shrink-0 rounded bg-[var(--bg-surface)]/90 px-1.5 py-[1px] text-[10px] font-semibold"
              >
                {formatHours(task.estimatedHours)}
              </span>
            </div>

            {/* Right Resize Handle */}
            {isEditable && !geom.clippedRight && (
              <div
                onPointerDown={(e) => startPointerDrag(e, task, "resize-right")}
                className="absolute inset-y-0 right-0 z-20 w-2 cursor-ew-resize hover:bg-blue-500/25"
                title="拖动调整结束日期"
              />
            )}
          </div>
        )}
      </React.Fragment>
    );
  };

  // SWIMLANE MODE
  if (groupMode === "swimlane") {
    return (
      <div className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-canvas)]">
        {sources.map((src) => {
          const laneTasks = scheduledTasks.filter((t) => t.sourceId === src.id);
          const tracks = packTasksIntoTracks(laneTasks);
          const rowCount = Math.max(1, tracks.length);
          const laneHeight = rowCount * TRACK_HEIGHT + 8;
          const windowHours = sourceWindowHours.get(src.id) ?? 0;
          const isDimmed =
            highlightedSourceId !== null && highlightedSourceId !== src.id;

          return (
            <div
              key={src.id}
              className={`flex transition-opacity ${isDimmed ? "opacity-45" : ""}`}
            >
              {/* Sticky Left Swimlane Label */}
              <div
                style={{
                  width: LEFT_COL_WIDTH,
                  minWidth: LEFT_COL_WIDTH,
                  minHeight: laneHeight,
                }}
                className="sticky left-0 z-10 flex flex-col justify-between border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      style={{ backgroundColor: src.color }}
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                    />
                    <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {src.name}
                    </span>
                    {src.isInterrupt && (
                      <span className="shrink-0 rounded bg-red-500/10 px-1 py-[1px] text-[9px] font-medium text-red-600 dark:text-red-400">
                        插单
                      </span>
                    )}
                  </div>
                  {isEditable && (
                    <button
                      type="button"
                      onClick={() => onQuickAddInSource(src.id)}
                      title={`在「${src.name}」中快速新建`}
                      className="rounded p-0.5 text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="mt-1 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span>{laneTasks.length} 项排期</span>
                  <span className="font-mono-num font-medium text-[var(--text-secondary)]">
                    {formatHours(windowHours)}
                  </span>
                </div>
              </div>

              {/* Swimlane Timeline Grid */}
              <div
                style={{ width: totalGridWidth, height: laneHeight }}
                className="relative bg-[var(--bg-surface)]/40"
              >
                {renderGridBackdrop(laneHeight, src.id)}
                {tracks.length === 0 ? (
                  <div className="pointer-events-none relative z-[1] flex h-full items-center pl-4 text-[11px] text-[var(--text-muted)]/70">
                    {isEditable
                      ? "双击任意日期新建，或从左侧待排期池拖入任务"
                      : "当前周期暂无排期"}
                  </div>
                ) : (
                  <div className="relative pt-1">
                    {tracks.map((track, trackIdx) =>
                      track.map((t) => renderTaskBar(t, trackIdx))
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  // FLAT LIST MODE
  const flatTasks = [...scheduledTasks].sort((a, b) => {
    const aStart = a.startDate ?? "";
    const bStart = b.startDate ?? "";
    if (aStart !== bStart) return aStart.localeCompare(bStart);
    return a.sortOrder - b.sortOrder;
  });

  return (
    <div className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-canvas)]">
      {flatTasks.length === 0 ? (
        <div className="flex h-36 items-center justify-center text-xs text-[var(--text-muted)]">
          当前暂无已排期任务
        </div>
      ) : (
        flatTasks.map((task) => {
          const src = sourceById.get(task.sourceId);
          return (
            <div key={task.id} className="flex">
              <div
                style={{
                  width: LEFT_COL_WIDTH,
                  minWidth: LEFT_COL_WIDTH,
                  height: TRACK_HEIGHT,
                }}
                onClick={() => onSelectTask(task)}
                className="sticky left-0 z-10 flex cursor-pointer items-center gap-2 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 hover:bg-[var(--bg-surface-subtle)]"
              >
                <span
                  style={{ backgroundColor: src?.color ?? "#64748B" }}
                  className="h-2 w-2 shrink-0 rounded-full"
                />
                <span className="truncate text-xs font-medium text-[var(--text-primary)]">
                  {task.title}
                </span>
                <span className="font-mono-num ml-auto shrink-0 text-[10px] text-[var(--text-muted)]">
                  {formatHours(task.estimatedHours)}
                </span>
              </div>

              <div
                style={{ width: totalGridWidth, height: TRACK_HEIGHT }}
                className="relative bg-[var(--bg-surface)]/40"
              >
                {renderGridBackdrop(TRACK_HEIGHT)}
                {renderTaskBar(task, 0)}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
