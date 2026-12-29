"use client";

import React, { useMemo } from "react";
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Inbox,
  Plus,
} from "lucide-react";
import { Source, Task, TASK_STATUS_META } from "@/lib/types";
import { formatHours } from "@/lib/workload";

interface BacklogSidebarProps {
  tasks: Task[];
  sources: Source[];
  collapsed: boolean;
  isEditable: boolean;
  highlightedSourceId: string | null;
  selectedTaskId: string | null;
  onToggleCollapse: () => void;
  onSelectTask: (task: Task) => void;
  onQuickAddBacklog: () => void;
  onQuickScheduleToday: (task: Task) => void;
}

export function BacklogSidebar({
  tasks,
  sources,
  collapsed,
  isEditable,
  highlightedSourceId,
  selectedTaskId,
  onToggleCollapse,
  onSelectTask,
  onQuickAddBacklog,
  onQuickScheduleToday,
}: BacklogSidebarProps) {
  const sourceById = useMemo(
    () => new Map(sources.map((s) => [s.id, s])),
    [sources]
  );

  const backlogTasks = useMemo(
    () =>
      tasks
        .filter((t) => !t.startDate || !t.endDate)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [tasks]
  );

  const activeBacklogHours = useMemo(() => {
    const sum = backlogTasks
      .filter((t) => t.status !== "done" && t.status !== "paused")
      .reduce((acc, t) => acc + t.estimatedHours, 0);
    return Math.round(sum * 10) / 10;
  }, [backlogTasks]);

  if (collapsed) {
    return (
      <aside className="flex w-11 shrink-0 flex-col items-center border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] py-3">
        <button
          type="button"
          id="expand-backlog-btn"
          onClick={onToggleCollapse}
          title="展开待排期池"
          className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        <div className="mt-4 flex flex-col items-center gap-2">
          <Inbox className="h-4 w-4 text-[var(--text-muted)]" />
          <span className="font-mono-num rounded bg-[var(--bg-surface-subtle)] px-1 py-0.5 text-[10px] font-semibold text-[var(--text-primary)]">
            {backlogTasks.length}
          </span>
          <span
            style={{ writingMode: "vertical-rl" }}
            className="text-[11px] font-medium tracking-widest text-[var(--text-muted)]"
          >
            待排期池 · {formatHours(activeBacklogHours)}
          </span>
        </div>
      </aside>
    );
  }

  return (
    <aside className="flex w-[244px] shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Inbox className="h-4 w-4 text-[var(--text-secondary)]" />
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            待排期池
          </span>
          <span className="font-mono-num rounded-full bg-[var(--bg-surface-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
            {backlogTasks.length}
          </span>
        </div>
        <div className="flex items-center gap-1">
          {isEditable && (
            <button
              type="button"
              id="backlog-quick-add-btn"
              onClick={onQuickAddBacklog}
              title="新增待排期任务"
              className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            id="collapse-backlog-btn"
            onClick={onToggleCollapse}
            title="收起待排期池"
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Total Backlog Hours Summary */}
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]/60 px-3.5 py-2">
        <span className="text-[11px] text-[var(--text-secondary)]">
          未排期积压工时
        </span>
        <span className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
          {formatHours(activeBacklogHours)}
        </span>
      </div>

      {/* Backlog Cards */}
      <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
        {backlogTasks.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[var(--border-subtle)] px-4 py-8 text-center">
            <Inbox className="h-6 w-6 text-[var(--text-muted)]/60" />
            <p className="mt-2 text-xs font-medium text-[var(--text-secondary)]">
              暂无待排期任务
            </p>
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              {isEditable
                ? "新建任务不填日期即自动进入这里，随时拖入右侧时间轴"
                : "所有任务均已落入排期"}
            </p>
          </div>
        ) : (
          backlogTasks.map((task) => {
            const src = sourceById.get(task.sourceId);
            const color = src?.color ?? "#64748B";
            const isSelected = selectedTaskId === task.id;
            const isDimmed =
              highlightedSourceId !== null &&
              highlightedSourceId !== task.sourceId;

            return (
              <div
                key={task.id}
                draggable={isEditable}
                onDragStart={(e) => {
                  if (!isEditable) return;
                  e.dataTransfer.setData("application/x-activity-task", task.id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onClick={() => onSelectTask(task)}
                className={`group relative rounded-lg border bg-[var(--bg-surface)] p-2.5 transition ${
                  isEditable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
                } ${
                  isSelected
                    ? "border-blue-500 ring-2 ring-blue-500/20"
                    : "border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:shadow-xs"
                } ${isDimmed ? "opacity-30" : ""}`}
              >
                <div className="flex items-start gap-1.5">
                  {isEditable && (
                    <GripVertical className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]/60 group-hover:text-[var(--text-secondary)]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-xs font-medium leading-snug text-[var(--text-primary)]">
                      {task.title}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-1.5">
                      <span className="inline-flex min-w-0 items-center gap-1 rounded bg-[var(--bg-surface-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                        <span
                          style={{ backgroundColor: color }}
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                        />
                        <span className="truncate">{src?.name ?? "未分类"}</span>
                      </span>

                      <div className="flex items-center gap-1.5">
                        {task.status !== "todo" && (
                          <span className="text-[10px] text-[var(--text-muted)]">
                            {TASK_STATUS_META[task.status].label}
                          </span>
                        )}
                        <span
                          style={{ color }}
                          className="font-mono-num text-[11px] font-bold"
                        >
                          {formatHours(task.estimatedHours)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {isEditable && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onQuickScheduleToday(task);
                    }}
                    title="一键排入今天"
                    className="mt-2 hidden w-full items-center justify-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] py-1 text-[10px] font-medium text-[var(--text-secondary)] transition hover:border-blue-500/60 hover:text-blue-600 group-hover:flex dark:hover:text-blue-400"
                  >
                    <CalendarPlus className="h-3 w-3" />
                    一键排入今天
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      {isEditable && backlogTasks.length > 0 && (
        <div className="border-t border-[var(--border-subtle)] px-3 py-2 text-[10px] text-[var(--text-muted)]">
          提示：直接拖拽卡片到右侧时间轴任意日期即可排期
        </div>
      )}
    </aside>
  );
}
