"use client";

import React, { useEffect, useState } from "react";
import { Plus, Settings, Trash2, X } from "lucide-react";
import { BoardSettings, Source } from "@/lib/types";
import { WEEKDAY_LABELS } from "@/lib/workload";

interface SettingsModalProps {
  open: boolean;
  settings: BoardSettings;
  sources: Source[];
  onClose: () => void;
  onSaveSettings: (patch: Partial<BoardSettings>) => Promise<void>;
  onCreateSource: (input: {
    name: string;
    color: string;
    isInterrupt: boolean;
  }) => Promise<void>;
  onUpdateSource: (
    id: string,
    patch: Partial<Pick<Source, "name" | "color" | "isInterrupt">>
  ) => Promise<void>;
  onDeleteSource: (id: string) => Promise<void>;
}

const COLOR_SWATCHES = [
  "#DC2626",
  "#EA580C",
  "#D97706",
  "#16A34A",
  "#0D9488",
  "#0284C7",
  "#2563EB",
  "#4F46E5",
  "#64748B",
  "#DB2777",
];

export function SettingsModal({
  open,
  settings,
  sources,
  onClose,
  onSaveSettings,
  onCreateSource,
  onUpdateSource,
  onDeleteSource,
}: SettingsModalProps) {
  const [boardTitle, setBoardTitle] = useState(settings.boardTitle);
  const [ownerName, setOwnerName] = useState(settings.ownerName);
  const [dailyCap, setDailyCap] = useState(String(settings.defaultDailyCapacity));
  const [workdays, setWorkdays] = useState<number[]>(settings.workdays);
  const [newSourceName, setNewSourceName] = useState("");
  const [newSourceColor, setNewSourceColor] = useState("#0284C7");
  const [newSourceInterrupt, setNewSourceInterrupt] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBoardTitle(settings.boardTitle);
    setOwnerName(settings.ownerName);
    setDailyCap(String(settings.defaultDailyCapacity));
    setWorkdays(settings.workdays);
    setError("");
  }, [open, settings]);

  if (!open) return null;

  const toggleWorkday = (dayIdx: number) => {
    setWorkdays((prev) => {
      if (prev.includes(dayIdx)) {
        if (prev.length <= 1) return prev;
        return prev.filter((d) => d !== dayIdx);
      }
      return [...prev, dayIdx].sort((a, b) => a - b);
    });
  };

  const handleSaveGeneral = async () => {
    const cap = Number(dailyCap);
    if (Number.isNaN(cap) || cap < 0.5 || cap > 24) {
      setError("每日有效专注上限需在 0.5h ~ 24h 之间");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSaveSettings({
        boardTitle: boardTitle.trim() || "个人工作负载看板",
        ownerName: ownerName.trim() || "开发者",
        defaultDailyCapacity: cap,
        workdays,
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const handleAddSource = async () => {
    if (!newSourceName.trim()) return;
    setError("");
    try {
      await onCreateSource({
        name: newSourceName.trim(),
        color: newSourceColor,
        isInterrupt: newSourceInterrupt,
      });
      setNewSourceName("");
      setNewSourceInterrupt(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "新增来源失败");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 pt-[6vh] backdrop-blur-[1px]">
      <div
        id="settings-modal"
        className="flex max-h-[86vh] w-full max-w-[540px] flex-col rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              看板容量与来源设置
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

        <div className="flex-1 space-y-5 overflow-y-auto p-4">
          {/* General Capacity & Identity */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              基础配置与每日有效上限
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  看板标题
                </label>
                <input
                  type="text"
                  value={boardTitle}
                  onChange={(e) => setBoardTitle(e.target.value)}
                  className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  展示名称（对外可见）
                </label>
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  默认每日有效开发工时（h）
                </label>
                <input
                  type="number"
                  min={0.5}
                  max={24}
                  step="any"
                  value={dailyCap}
                  onChange={(e) => setDailyCap(e.target.value)}
                  className="font-mono-num w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  默认工作日
                </label>
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5, 6, 0].map((dow) => {
                    const active = workdays.includes(dow);
                    return (
                      <button
                        key={dow}
                        type="button"
                        onClick={() => toggleWorkday(dow)}
                        className={`h-7 flex-1 rounded border text-[11px] font-medium transition ${
                          active
                            ? "border-blue-500 bg-blue-600 text-white"
                            : "border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--text-muted)]"
                        }`}
                      >
                        {WEEKDAY_LABELS[dow]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* Source Management */}
          <section className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                任务来源与泳道配色
              </h3>
              <span className="text-[10px] text-[var(--text-muted)]">
                「插单类」会优先堆叠在水位柱顶部并计入插单占比
              </span>
            </div>

            <div className="space-y-1.5">
              {sources.map((src) => (
                <div
                  key={src.id}
                  className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]/50 px-2.5 py-1.5"
                >
                  <input
                    type="color"
                    value={src.color}
                    onChange={(e) =>
                      onUpdateSource(src.id, { color: e.target.value })
                    }
                    className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                    title="修改语义色"
                  />
                  <input
                    type="text"
                    defaultValue={src.name}
                    onBlur={(e) => {
                      const val = e.target.value.trim();
                      if (val && val !== src.name) {
                        onUpdateSource(src.id, { name: val });
                      }
                    }}
                    className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1.5 py-0.5 text-xs font-medium text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)] focus:bg-[var(--bg-surface)]"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={src.isInterrupt}
                      onChange={(e) =>
                        onUpdateSource(src.id, {
                          isInterrupt: e.target.checked,
                        })
                      }
                      className="accent-red-600"
                    />
                    插单类
                  </label>
                  <button
                    type="button"
                    onClick={async () => {
                      setError("");
                      try {
                        await onDeleteSource(src.id);
                      } catch (e) {
                        setError(
                          e instanceof Error ? e.message : "无法删除该来源"
                        );
                      }
                    }}
                    title="删除来源"
                    className="rounded p-1 text-[var(--text-muted)] hover:bg-red-500/10 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {/* Add New Source */}
            <div className="rounded-lg border border-dashed border-[var(--border-strong)] p-2.5">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={24}
                  placeholder="新增来源名称，如：技术债 / 招聘面试"
                  value={newSourceName}
                  onChange={(e) => setNewSourceName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddSource();
                    }
                  }}
                  className="min-w-0 flex-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-blue-500"
                />
                <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={newSourceInterrupt}
                    onChange={(e) => setNewSourceInterrupt(e.target.checked)}
                    className="accent-red-600"
                  />
                  插单类
                </label>
                <button
                  type="button"
                  onClick={handleAddSource}
                  className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  添加
                </button>
              </div>
              <div className="mt-2 flex items-center gap-1.5">
                {COLOR_SWATCHES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewSourceColor(c)}
                    style={{ backgroundColor: c }}
                    className={`h-4 w-4 rounded-full transition ${
                      newSourceColor === c
                        ? "scale-115 ring-2 ring-blue-500 ring-offset-1 ring-offset-[var(--bg-surface)]"
                        : "opacity-75 hover:opacity-100"
                    }`}
                  />
                ))}
              </div>
            </div>
          </section>

          {error && (
            <p className="rounded-md bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] px-4 py-3">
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
            onClick={handleSaveGeneral}
            className="rounded-md bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? "保存中..." : "保存配置"}
          </button>
        </div>
      </div>
    </div>
  );
}
