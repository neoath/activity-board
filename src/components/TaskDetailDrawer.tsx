"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArchiveRestore,
  ChevronDown,
  ChevronUp,
  Lock,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import {
  BoardSettings,
  DayCapacityOverride,
  Source,
  Task,
  TaskStatus,
  TASK_STATUSES,
  TASK_STATUS_META,
} from "@/lib/types";
import {
  buildCapacityMap,
  computeTaskDailyHours,
  enumerateDates,
  formatHours,
  formatShortDate,
  getBaselineShift,
  getDayOfWeek,
  getEffectiveDayCapacity,
  getTodayStr,
  WEEKDAY_LABELS,
} from "@/lib/workload";

interface TaskDetailDrawerProps {
  task: Task | null;
  sources: Source[];
  settings: BoardSettings;
  dayCapacities: DayCapacityOverride[];
  isManageMode: boolean;
  isEditable: boolean;
  onClose: () => void;
  onUpdate: (
    taskId: string,
    patch: Partial<Task> & { resetBaseline?: boolean }
  ) => Promise<void> | void;
  onDelete: (taskId: string) => Promise<void> | void;
}

export function TaskDetailDrawer({
  task,
  sources,
  settings,
  dayCapacities,
  isManageMode,
  isEditable,
  onClose,
  onUpdate,
  onDelete,
}: TaskDetailDrawerProps) {
  const [title, setTitle] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [hours, setHours] = useState("4");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [status, setStatus] = useState<TaskStatus>("todo");
  const [note, setNote] = useState("");
  const [isDisplaced, setIsDisplaced] = useState(false);
  const [dailyOverrides, setDailyOverrides] = useState<Record<string, number>>(
    {}
  );
  const [showDailyEditor, setShowDailyEditor] = useState(false);
  const [saving, setSaving] = useState(false);

  const capacityMap = useMemo(
    () => buildCapacityMap(dayCapacities),
    [dayCapacities]
  );

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setSourceId(task.sourceId);
    setHours(String(task.estimatedHours));
    setStartDate(task.startDate ?? "");
    setEndDate(task.endDate ?? "");
    setStatus(task.status);
    setNote(task.note ?? "");
    setIsDisplaced(task.isDisplaced);
    setDailyOverrides(task.dailyOverrides ?? {});
    setShowDailyEditor(Object.keys(task.dailyOverrides ?? {}).length > 0);
  }, [task]);

  const draftTask: Task | null = useMemo(() => {
    if (!task) return null;
    const est = Number(hours);
    return {
      ...task,
      title,
      sourceId,
      estimatedHours: Number.isNaN(est) || est <= 0 ? task.estimatedHours : est,
      startDate: startDate && endDate ? startDate : null,
      endDate: startDate && endDate ? endDate : null,
      status,
      isDisplaced,
      dailyOverrides,
    };
  }, [
    task,
    title,
    sourceId,
    hours,
    startDate,
    endDate,
    status,
    isDisplaced,
    dailyOverrides,
  ]);

  const spanDates = useMemo(() => {
    if (!startDate || !endDate || startDate > endDate) return [];
    return enumerateDates(startDate, endDate);
  }, [startDate, endDate]);

  const computedDaily = useMemo(() => {
    if (!draftTask) return {};
    return computeTaskDailyHours(draftTask, settings, capacityMap, {
      includePaused: true,
    });
  }, [draftTask, settings, capacityMap]);

  if (!task || !draftTask) return null;

  const shift = getBaselineShift(draftTask);
  const src = sources.find((s) => s.id === sourceId);

  const handleSave = async () => {
    if (!isEditable) return;
    const trimmed = title.trim();
    const numHours = Number(hours);
    if (!trimmed || Number.isNaN(numHours) || numHours < 0.25) return;
    if (startDate && endDate && startDate > endDate) return;

    setSaving(true);
    try {
      await onUpdate(task.id, {
        title: trimmed,
        sourceId,
        estimatedHours: numHours,
        startDate: startDate && endDate ? startDate : null,
        endDate: startDate && endDate ? endDate : null,
        status,
        note: isManageMode ? note : undefined,
        isDisplaced,
        dailyOverrides,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleResetBaseline = async () => {
    if (!isEditable) return;
    setSaving(true);
    try {
      await onUpdate(task.id, { resetBaseline: true });
      setIsDisplaced(false);
    } finally {
      setSaving(false);
    }
  };

  const handleMoveToBacklog = async () => {
    if (!isEditable) return;
    setSaving(true);
    try {
      await onUpdate(task.id, {
        startDate: null,
        endDate: null,
        dailyOverrides: {},
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const overrideSum = Object.values(computedDaily).reduce((a, b) => a + b, 0);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/25 backdrop-blur-[1px]">
      <div className="flex-1" onClick={onClose} />
      <aside
        id="task-detail-drawer"
        className="flex h-full w-full max-w-[420px] flex-col border-l border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
          <div className="flex items-center gap-2">
            <span
              style={{ backgroundColor: src?.color ?? "#64748B" }}
              className="h-2.5 w-2.5 rounded-full"
            />
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              {isEditable ? "编辑任务与工时分配" : "任务详情（只读）"}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {/* Title */}
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
              任务标题
            </label>
            {isEditable ? (
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm font-medium text-[var(--text-primary)] outline-none focus:border-blue-500"
              />
            ) : (
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {task.title}
              </p>
            )}
          </div>

          {/* Source & Estimated Hours */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                来源
              </label>
              {isEditable ? (
                <select
                  value={sourceId}
                  onChange={(e) => setSourceId(e.target.value)}
                  className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-blue-500"
                >
                  {sources.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]">
                  <span
                    style={{ backgroundColor: src?.color }}
                    className="h-2 w-2 rounded-full"
                  />
                  {src?.name}
                </span>
              )}
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                预估总工时
              </label>
              {isEditable ? (
                <div className="relative">
                  <input
                    type="number"
                    min={0.25}
                    max={500}
                    step="any"
                    value={hours}
                    onChange={(e) => setHours(e.target.value)}
                    className="font-mono-num w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 pr-7 text-xs font-semibold text-[var(--text-primary)] outline-none focus:border-blue-500"
                  />
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[var(--text-muted)]">
                    h
                  </span>
                </div>
              ) : (
                <p className="font-mono-num py-1 text-sm font-bold text-[var(--text-primary)]">
                  {formatHours(task.estimatedHours)}
                </p>
              )}
            </div>
          </div>

          {/* Status */}
          <div>
            <label className="mb-1.5 block text-[11px] font-medium text-[var(--text-secondary)]">
              任务状态
              <span className="ml-1.5 font-normal text-[var(--text-muted)]">
                （已搁置不计入负载水位）
              </span>
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {TASK_STATUSES.map((st) => {
                const active = status === st;
                return (
                  <button
                    key={st}
                    type="button"
                    disabled={!isEditable}
                    onClick={() => setStatus(st)}
                    className={`rounded-md border py-1.5 text-xs font-medium transition ${
                      active
                        ? "border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)]"
                    } ${!isEditable ? "cursor-default" : "hover:border-[var(--border-strong)]"}`}
                  >
                    {TASK_STATUS_META[st].label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Schedule Dates */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]/50 p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[var(--text-primary)]">
                排期区间
              </span>
              {isEditable && startDate && endDate ? (
                <button
                  type="button"
                  onClick={handleMoveToBacklog}
                  className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-amber-600"
                >
                  <ArchiveRestore className="h-3 w-3" />
                  移回待排期池
                </button>
              ) : isEditable && (!startDate || !endDate) ? (
                <button
                  type="button"
                  onClick={() => {
                    const t = getTodayStr();
                    setStartDate(t);
                    setEndDate(t);
                  }}
                  className="text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  设为今天开始
                </button>
              ) : null}
            </div>

            {startDate && endDate ? (
              <div className="mt-2 flex items-center gap-2">
                {isEditable ? (
                  <>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => {
                        const v = e.target.value;
                        setStartDate(v);
                        if (v > endDate) setEndDate(v);
                      }}
                      className="font-mono-num w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-blue-500"
                    />
                    <span className="text-xs text-[var(--text-muted)]">至</span>
                    <input
                      type="date"
                      value={endDate}
                      min={startDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="font-mono-num w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-blue-500"
                    />
                  </>
                ) : (
                  <p className="font-mono-num text-xs font-medium text-[var(--text-primary)]">
                    {startDate} 至 {endDate}
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                当前位于待排期池（暂未安排具体日期）
              </p>
            )}

            {/* Expandable Per-Day Hour Overrides */}
            {spanDates.length > 0 && (
              <div className="mt-3 border-t border-[var(--border-subtle)] pt-2.5">
                <button
                  type="button"
                  onClick={() => setShowDailyEditor((v) => !v)}
                  className="flex w-full items-center justify-between text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    每日工时分配明细
                    {Object.keys(dailyOverrides).length > 0 && (
                      <span className="rounded bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                        已微调
                      </span>
                    )}
                  </span>
                  {showDailyEditor ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>

                {showDailyEditor && (
                  <div className="mt-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                      <span>
                        合计分配{" "}
                        <strong className="font-mono-num text-[var(--text-primary)]">
                          {formatHours(overrideSum)}
                        </strong>{" "}
                        / 预估 {formatHours(draftTask.estimatedHours)}
                      </span>
                      {isEditable && Object.keys(dailyOverrides).length > 0 && (
                        <button
                          type="button"
                          onClick={() => setDailyOverrides({})}
                          className="inline-flex items-center gap-1 text-blue-600 hover:underline dark:text-blue-400"
                        >
                          <RotateCcw className="h-2.5 w-2.5" />
                          恢复自动均摊
                        </button>
                      )}
                    </div>

                    <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
                      {spanDates.map((d) => {
                        const cap = getEffectiveDayCapacity(
                          d,
                          settings,
                          capacityMap
                        );
                        const isOverridden = d in dailyOverrides;
                        const allocated = computedDaily[d] ?? 0;

                        return (
                          <div
                            key={d}
                            className="flex items-center justify-between rounded bg-[var(--bg-surface)] px-2 py-1 text-xs"
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono-num text-[11px] font-medium text-[var(--text-primary)]">
                                {formatShortDate(d)}
                              </span>
                              <span className="text-[11px] text-[var(--text-muted)]">
                                周{WEEKDAY_LABELS[getDayOfWeek(d)]}
                              </span>
                              {cap.hours === 0 && (
                                <span className="rounded bg-slate-500/10 px-1 text-[10px] text-[var(--text-muted)]">
                                  休
                                </span>
                              )}
                            </div>

                            {isEditable ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min={0}
                                  max={24}
                                  step="any"
                                  value={
                                    isOverridden
                                      ? dailyOverrides[d]
                                      : allocated
                                  }
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    if (raw === "") {
                                      const next = { ...dailyOverrides };
                                      delete next[d];
                                      setDailyOverrides(next);
                                    } else {
                                      const val = Number(raw);
                                      if (!Number.isNaN(val) && val >= 0 && val <= 24) {
                                        setDailyOverrides({
                                          ...dailyOverrides,
                                          [d]: val,
                                        });
                                      }
                                    }
                                  }}
                                  className={`font-mono-num w-16 rounded border px-1.5 py-0.5 text-right text-[11px] outline-none focus:border-blue-500 ${
                                    isOverridden
                                      ? "border-blue-500/60 bg-blue-500/5 font-semibold text-blue-600 dark:text-blue-400"
                                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
                                  }`}
                                />
                                <span className="text-[10px] text-[var(--text-muted)]">
                                  h
                                </span>
                              </div>
                            ) : (
                              <span className="font-mono-num text-[11px] font-medium text-[var(--text-primary)]">
                                {formatHours(allocated)}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Baseline & Displacement Section */}
          {task.baselineStartDate && task.baselineEndDate && (
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]/50 p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[var(--text-primary)]">
                  原计划基线与顺延状态
                </span>
                {shift.isDelayed && (
                  <span className="font-mono-num inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="h-3 w-3" />
                    较原计划顺延 +{shift.delayDays} 天
                  </span>
                )}
              </div>
              <p className="font-mono-num mt-1 text-xs text-[var(--text-secondary)]">
                初始排期：{task.baselineStartDate} ~ {task.baselineEndDate}
              </p>

              {isEditable && (
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-primary)]">
                    <input
                      type="checkbox"
                      checked={isDisplaced}
                      onChange={(e) => setIsDisplaced(e.target.checked)}
                      className="rounded border-[var(--border-strong)] accent-amber-600"
                    />
                    标为「因插单顺延」
                  </label>
                  {shift.isShifted && (
                    <button
                      type="button"
                      onClick={handleResetBaseline}
                      className="text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      将当前排期设为新基线
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Private Note (Manage Mode ONLY — never rendered in public share mode) */}
          {isManageMode && (
            <div>
              <label className="mb-1 flex items-center justify-between text-[11px] font-medium text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1">
                  <Lock className="h-3 w-3 text-[var(--text-muted)]" />
                  私人备注（可选）
                </span>
                <span className="text-[10px] text-[var(--text-muted)]">
                  仅编辑端可见，只读分享页自动隐藏
                </span>
              </label>
              <textarea
                rows={3}
                disabled={!isEditable}
                placeholder="记录提出人、背景上下文、踩坑备忘..."
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full resize-none rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-blue-500"
              />
            </div>
          )}
        </div>

        {/* Footer Actions */}
        {isEditable && (
          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-4 py-3">
            <button
              type="button"
              onClick={async () => {
                await onDelete(task.id);
                onClose();
              }}
              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-500/10 dark:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
              删除任务
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)]"
              >
                取消
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="rounded-md bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? "保存中..." : "保存更改"}
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
