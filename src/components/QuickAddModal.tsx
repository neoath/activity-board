"use client";

import React, { useEffect, useRef, useState } from "react";
import { Calendar, Clock, Plus, X } from "lucide-react";
import { Source, TaskStatus, TASK_STATUSES, TASK_STATUS_META } from "@/lib/types";
import { addDays } from "@/lib/workload";

interface QuickAddModalProps {
  open: boolean;
  today: string;
  sources: Source[];
  defaultSourceId?: string;
  defaultStartDate?: string | null;
  isSandbox: boolean;
  onClose: () => void;
  onCreate: (input: {
    title: string;
    sourceId: string;
    estimatedHours: number;
    startDate: string | null;
    endDate: string | null;
    status: TaskStatus;
  }) => Promise<void> | void;
}

const HOUR_PRESETS = [1, 2, 3, 4, 6, 8, 12, 16];

export function QuickAddModal({
  open,
  today,
  sources,
  defaultSourceId,
  defaultStartDate,
  isSandbox,
  onClose,
  onCreate,
}: QuickAddModalProps) {
  const [title, setTitle] = useState("");
  const [sourceId, setSourceId] = useState(
    defaultSourceId || sources[0]?.id || ""
  );
  const [hours, setHours] = useState("4");
  const [scheduleMode, setScheduleMode] = useState<"scheduled" | "backlog">(
    defaultStartDate === null ? "backlog" : "scheduled"
  );
  const [startDate, setStartDate] = useState(defaultStartDate || today);
  const [endDate, setEndDate] = useState(defaultStartDate || today);
  const [status, setStatus] = useState<TaskStatus>("todo");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setSourceId(defaultSourceId || sources[0]?.id || "");
    setHours("4");
    setStatus("todo");
    setError("");
    if (defaultStartDate === null) {
      setScheduleMode("backlog");
      setStartDate(today);
      setEndDate(today);
    } else {
      const target = defaultStartDate || today;
      setScheduleMode("scheduled");
      setStartDate(target);
      setEndDate(target);
    }
    setTimeout(() => titleRef.current?.focus(), 20);
  }, [open, defaultSourceId, defaultStartDate, sources, today]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    const parsedHours = Number(hours);
    if (!trimmed) {
      setError("请输入任务标题");
      return;
    }
    if (Number.isNaN(parsedHours) || parsedHours < 0.25 || parsedHours > 500) {
      setError("预估工时需在 0.25h ~ 500h 之间");
      return;
    }
    if (scheduleMode === "scheduled" && startDate > endDate) {
      setError("开始日期不能晚于结束日期");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      await onCreate({
        title: trimmed,
        sourceId: sourceId || sources[0]?.id || "",
        estimatedHours: parsedHours,
        startDate: scheduleMode === "scheduled" ? startDate : null,
        endDate: scheduleMode === "scheduled" ? endDate : null,
        status,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建失败");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 pt-[10vh] backdrop-blur-[1px]">
      <div
        id="quick-add-modal"
        className="w-full max-w-[480px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
          <div className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              {isSandbox ? "添加虚拟插单（沙盒试算）" : "快速新建任务"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4 p-4">
          {/* 1. Title */}
          <div>
            <input
              ref={titleRef}
              id="quick-add-title"
              type="text"
              maxLength={120}
              placeholder="输入任务标题，按回车立即创建..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          {/* 2. Source */}
          <div>
            <label className="mb-1.5 block text-[11px] font-medium text-[var(--text-secondary)]">
              工作来源
            </label>
            <div className="flex flex-wrap gap-1.5">
              {sources.map((src) => {
                const active = src.id === sourceId;
                return (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => setSourceId(src.id)}
                    style={
                      active
                        ? {
                            backgroundColor: `${src.color}18`,
                            borderColor: src.color,
                            color: src.color,
                          }
                        : undefined
                    }
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                      active
                        ? "font-semibold"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <span
                      style={{ backgroundColor: src.color }}
                      className="h-2 w-2 rounded-full"
                    />
                    {src.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Estimated Hours */}
          <div>
            <label className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                预估工时（小时）
              </span>
              <span className="font-mono-num text-[var(--text-muted)]">
                跨多天自动按工作日均摊
              </span>
            </label>
            <div className="flex items-center gap-2">
              <input
                id="quick-add-hours"
                type="number"
                min={0.25}
                max={500}
                step="any"
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                className="font-mono-num w-20 shrink-0 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] outline-none focus:border-blue-500"
              />
              <div className="flex flex-wrap gap-1">
                {HOUR_PRESETS.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setHours(String(h))}
                    className={`font-mono-num rounded px-2 py-1 text-[11px] font-medium transition ${
                      Number(hours) === h
                        ? "bg-blue-600 text-white"
                        : "bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
                    }`}
                  >
                    {h}h
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 4. Schedule Date or Backlog */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-secondary)]">
                <Calendar className="h-3.5 w-3.5" />
                排期日期
              </label>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setScheduleMode("scheduled")}
                  className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                    scheduleMode === "scheduled"
                      ? "bg-blue-600/15 text-blue-600 dark:text-blue-400"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  直接排期
                </button>
                <button
                  type="button"
                  onClick={() => setScheduleMode("backlog")}
                  className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                    scheduleMode === "backlog"
                      ? "bg-blue-600/15 text-blue-600 dark:text-blue-400"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  先放待排期池
                </button>
              </div>
            </div>

            {scheduleMode === "scheduled" && (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      const v = e.target.value;
                      setStartDate(v);
                      if (v > endDate) setEndDate(v);
                    }}
                    className="font-mono-num w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-blue-500"
                  />
                  <span className="text-xs text-[var(--text-muted)]">至</span>
                  <input
                    type="date"
                    value={endDate}
                    min={startDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="font-mono-num w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-blue-500"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: "今天", s: today, e: today },
                    { label: "明天", s: addDays(today, 1), e: addDays(today, 1) },
                    { label: "今明两天", s: today, e: addDays(today, 1) },
                    { label: "未来 3 天", s: today, e: addDays(today, 2) },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setStartDate(p.s);
                        setEndDate(p.e);
                      }}
                      className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 5. Status */}
          <div>
            <label className="mb-1.5 block text-[11px] font-medium text-[var(--text-secondary)]">
              初始状态
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {TASK_STATUSES.map((st) => {
                const active = status === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatus(st)}
                    className={`rounded-md border py-1.5 text-xs font-medium transition ${
                      active
                        ? "border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    {TASK_STATUS_META[st].label}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <p className="rounded-md bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)]"
            >
              取消
            </button>
            <button
              type="submit"
              id="quick-add-submit"
              disabled={submitting}
              className={`rounded-md px-4 py-1.5 text-xs font-semibold text-white transition disabled:opacity-50 ${
                isSandbox
                  ? "bg-amber-600 hover:bg-amber-700"
                  : "bg-blue-600 hover:bg-blue-700"
              }`}
            >
              {submitting ? "创建中..." : isSandbox ? "加入沙盒试算" : "确认创建"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
