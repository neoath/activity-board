"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Eye,
  FlaskConical,
  Layers,
  List,
  Moon,
  Plus,
  RotateCcw,
  Settings,
  Sun,
  X,
} from "lucide-react";
import {
  BoardPayload,
  BoardSettings,
  Source,
  Task,
  TaskStatus,
} from "@/lib/types";
import {
  addDays,
  buildCapacityMap,
  computeDailyWorkloads,
  enumerateDates,
  formatHours,
  getBaselineShift,
  getEffectiveDayCapacity,
  getMondayOfWeek,
  getTodayStr,
} from "@/lib/workload";
import { WaterlineChart } from "./WaterlineChart";
import { GanttTimeline, TimelineGroupMode } from "./GanttTimeline";
import { BacklogSidebar } from "./BacklogSidebar";
import { QuickAddModal } from "./QuickAddModal";
import { TaskDetailDrawer } from "./TaskDetailDrawer";
import { AnalyticsView } from "./AnalyticsView";
import { SettingsModal } from "./SettingsModal";

interface ActivityBoardAppProps {
  mode: "manage" | "public";
  shareToken?: string;
}

type ActiveTab = "timeline" | "analytics";
type SpanDays = 7 | 14 | 30;

interface DelayPromptState {
  taskId: string;
  taskTitle: string;
  delayDays: number;
}

export function ActivityBoardApp({ mode, shareToken }: ActivityBoardAppProps) {
  const isManageMode = mode === "manage";
  const [today, setToday] = useState<string>("");

  const [board, setBoard] = useState<BoardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // View controls
  const [activeTab, setActiveTab] = useState<ActiveTab>("timeline");
  const [spanDays, setSpanDays] = useState<SpanDays>(14);
  const [windowStart, setWindowStart] = useState<string>("");
  const [groupMode, setGroupMode] = useState<TimelineGroupMode>("swimlane");
  const [backlogCollapsed, setBacklogCollapsed] = useState(false);
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);
  const [highlightedSourceId, setHighlightedSourceId] = useState<string | null>(
    null
  );
  const [isDark, setIsDark] = useState(false);

  // Modals / Drawers
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddDefaults, setQuickAddDefaults] = useState<{
    sourceId?: string;
    startDate?: string | null;
  }>({});
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Live Drag Preview (so Waterline updates at 60fps while dragging!)
  const [dragPreview, setDragPreview] = useState<{
    taskId: string;
    startDate: string;
    endDate: string;
  } | null>(null);

  // Post-drag delay prompt
  const [delayPrompt, setDelayPrompt] = useState<DelayPromptState | null>(null);

  // Toast feedback
  const [toast, setToast] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);

  // Full What-if Sandbox state (Manage mode only)
  const [isSandbox, setIsSandbox] = useState(false);
  const [sandboxTasks, setSandboxTasks] = useState<Task[]>([]);
  const [applyingSandbox, setApplyingSandbox] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  const fetchBoard = useCallback(async () => {
    try {
      const endpoint = isManageMode
        ? "/api/manage/board"
        : shareToken
        ? `/api/public/board?token=${encodeURIComponent(shareToken)}`
        : "/api/public/board";
      const res = await fetch(endpoint, { cache: "no-store" });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(
          errData.error ||
            (res.status === 403
              ? "访问受限：需要有效的分享链接令牌"
              : "加载看板数据失败")
        );
      }
      const data: BoardPayload = await res.json();
      setBoard(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, [isManageMode, shareToken]);

  useEffect(() => {
    const t = getTodayStr();
    setToday(t);
    setWindowStart(getMondayOfWeek(t));
    fetchBoard();
  }, [fetchBoard]);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("activity-board-theme", next ? "dark" : "light");
    } catch {
      // ignore storage failure
    }
  };

  // Keyboard shortcuts (Manage mode)
  useEffect(() => {
    if (!isManageMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        if (e.key === "Escape") {
          setQuickAddOpen(false);
          setSelectedTaskId(null);
          setSettingsOpen(false);
        }
        return;
      }
      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        setQuickAddDefaults({});
        setQuickAddOpen(true);
      } else if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        if (!isSandbox && board) {
          setSandboxTasks(structuredClone(board.tasks));
          setIsSandbox(true);
        }
      } else if (e.key === "Escape") {
        setQuickAddOpen(false);
        setSelectedTaskId(null);
        setSettingsOpen(false);
        setDelayPrompt(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isManageMode, isSandbox, board]);

  // Visible date array
  const dates = useMemo(
    () =>
      windowStart
        ? enumerateDates(windowStart, addDays(windowStart, spanDays - 1))
        : [],
    [windowStart, spanDays]
  );

  const colWidth = spanDays === 7 ? 114 : spanDays === 14 ? 68 : 44;

  // Effective tasks list (real or sandbox) + live drag preview
  const activeTasks = useMemo(() => {
    const base = isSandbox ? sandboxTasks : board?.tasks ?? [];
    if (!dragPreview) return base;
    return base.map((t) =>
      t.id === dragPreview.taskId
        ? {
            ...t,
            startDate: dragPreview.startDate,
            endDate: dragPreview.endDate,
          }
        : t
    );
  }, [board, isSandbox, sandboxTasks, dragPreview]);

  const capacityMap = useMemo(
    () => buildCapacityMap(board?.dayCapacities ?? []),
    [board?.dayCapacities]
  );

  const dailyWorkloads = useMemo(() => {
    if (!board) return [];
    return computeDailyWorkloads(
      dates,
      activeTasks,
      board.sources,
      board.settings,
      capacityMap
    );
  }, [board, dates, activeTasks, capacityMap]);

  // Compare sandbox daily loads vs real board daily loads
  const realDailyWorkloads = useMemo(() => {
    if (!board || !isSandbox) return [];
    return computeDailyWorkloads(
      dates,
      board.tasks,
      board.sources,
      board.settings,
      capacityMap
    );
  }, [board, isSandbox, dates, capacityMap]);

  const sandboxDeltaByDate = useMemo(() => {
    if (!isSandbox || realDailyWorkloads.length === 0) return undefined;
    const map: Record<string, number> = {};
    dailyWorkloads.forEach((d, idx) => {
      const real = realDailyWorkloads[idx];
      if (!real) return;
      const delta = Math.round((d.totalHours - real.totalHours) * 10) / 10;
      if (Math.abs(delta) >= 0.1) map[d.date] = delta;
    });
    return map;
  }, [isSandbox, dailyWorkloads, realDailyWorkloads]);

  // Compute Sandbox diff counts
  const sandboxDiff = useMemo(() => {
    if (!isSandbox || !board) {
      return { created: [] as Task[], updated: [] as Task[], deletedIds: [] as string[] };
    }
    const origMap = new Map(board.tasks.map((t) => [t.id, t]));
    const draftMap = new Map(sandboxTasks.map((t) => [t.id, t]));

    const created: Task[] = [];
    const updated: Task[] = [];
    const deletedIds: string[] = [];

    for (const dt of sandboxTasks) {
      const orig = origMap.get(dt.id);
      if (!orig) {
        created.push(dt);
      } else if (JSON.stringify(orig) !== JSON.stringify(dt)) {
        updated.push(dt);
      }
    }
    for (const ot of board.tasks) {
      if (!draftMap.has(ot.id)) deletedIds.push(ot.id);
    }

    return { created, updated, deletedIds };
  }, [isSandbox, board, sandboxTasks]);

  // Window KPI summary
  const windowStats = useMemo(() => {
    let cap = 0;
    let total = 0;
    let interrupt = 0;
    let overloadDays = 0;
    let maxOverload = 0;

    for (const d of dailyWorkloads) {
      cap += d.capacity.hours;
      total += d.totalHours;
      if (d.isOverloaded) {
        overloadDays++;
        if (d.overloadHours > maxOverload) maxOverload = d.overloadHours;
      }
      for (const s of d.bySource) {
        if (s.isInterrupt) interrupt += s.hours;
      }
    }

    const displacedCount = activeTasks.filter(
      (t) =>
        t.isDisplaced &&
        t.startDate &&
        t.endDate &&
        t.startDate <= dates[dates.length - 1] &&
        t.endDate >= dates[0]
    ).length;

    return {
      cap: Math.round(cap * 10) / 10,
      total: Math.round(total * 10) / 10,
      utilPct: cap > 0 ? Math.round((total / cap) * 100) : 0,
      interrupt: Math.round(interrupt * 10) / 10,
      interruptPct: total > 0 ? Math.round((interrupt / total) * 100) : 0,
      overloadDays,
      maxOverload: Math.round(maxOverload * 10) / 10,
      displacedCount,
    };
  }, [dailyWorkloads, activeTasks, dates]);

  const selectedTask = useMemo(
    () => activeTasks.find((t) => t.id === selectedTaskId) ?? null,
    [activeTasks, selectedTaskId]
  );

  // --- CRUD & Sandbox Handlers ---
  const enterSandbox = () => {
    if (!board || !isManageMode) return;
    setSandboxTasks(structuredClone(board.tasks));
    setIsSandbox(true);
    setDelayPrompt(null);
    showToast("已进入插单试算沙盒，任意调整排期不会影响线上数据");
  };

  const exitSandbox = () => {
    setIsSandbox(false);
    setSandboxTasks([]);
    setDelayPrompt(null);
    setSelectedTaskId(null);
    showToast("已退出试算并还原原排期");
  };

  const applySandbox = async () => {
    if (!isManageMode || !isSandbox) return;
    const totalChanges =
      sandboxDiff.created.length +
      sandboxDiff.updated.length +
      sandboxDiff.deletedIds.length;
    if (totalChanges === 0) {
      setIsSandbox(false);
      setSandboxTasks([]);
      return;
    }

    setApplyingSandbox(true);
    try {
      const res = await fetch("/api/manage/sandbox/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          created: sandboxDiff.created.map((t) => ({
            title: t.title,
            sourceId: t.sourceId,
            estimatedHours: t.estimatedHours,
            startDate: t.startDate,
            endDate: t.endDate,
            status: t.status,
            note: t.note ?? "",
            isDisplaced: t.isDisplaced,
            dailyOverrides: t.dailyOverrides,
            baselineStartDate: t.baselineStartDate,
            baselineEndDate: t.baselineEndDate,
          })),
          updated: sandboxDiff.updated.map((t) => ({
            id: t.id,
            patch: {
              title: t.title,
              sourceId: t.sourceId,
              estimatedHours: t.estimatedHours,
              startDate: t.startDate,
              endDate: t.endDate,
              status: t.status,
              note: t.note ?? "",
              baselineStartDate: t.baselineStartDate,
              baselineEndDate: t.baselineEndDate,
              isDisplaced: t.isDisplaced,
              dailyOverrides: t.dailyOverrides,
            },
          })),
          deletedIds: sandboxDiff.deletedIds,
        }),
      });
      if (!res.ok) throw new Error("应用沙盒变更失败");
      const fresh: BoardPayload = await res.json();
      setBoard(fresh);
      setIsSandbox(false);
      setSandboxTasks([]);
      setDelayPrompt(null);
      showToast(`已应用 ${totalChanges} 项沙盒变更`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "应用失败");
    } finally {
      setApplyingSandbox(false);
    }
  };

  const handleCreateTask = async (input: {
    title: string;
    sourceId: string;
    estimatedHours: number;
    startDate: string | null;
    endDate: string | null;
    status: TaskStatus;
  }) => {
    if (!isManageMode) return;
    if (isSandbox) {
      const now = new Date().toISOString();
      const virtualTask: Task = {
        id: `sandbox_${Math.random().toString(36).slice(2, 10)}`,
        title: input.title,
        sourceId: input.sourceId,
        estimatedHours: input.estimatedHours,
        startDate: input.startDate,
        endDate: input.endDate,
        status: input.status,
        note: "",
        baselineStartDate: input.startDate,
        baselineEndDate: input.endDate,
        isDisplaced: false,
        dailyOverrides: {},
        sortOrder: sandboxTasks.length,
        createdAt: now,
        updatedAt: now,
      };
      setSandboxTasks((prev) => [...prev, virtualTask]);
      showToast("已添加虚拟任务到沙盒");
      return;
    }

    const res = await fetch("/api/manage/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "创建失败");
    }
    const { task } = await res.json();
    setBoard((prev) =>
      prev ? { ...prev, tasks: [...prev.tasks, task] } : prev
    );
    showToast("任务已创建");
  };

  const handleUpdateTask = async (
    taskId: string,
    patch: Partial<Task> & { resetBaseline?: boolean }
  ) => {
    if (!isManageMode) return;

    if (isSandbox) {
      setSandboxTasks((prev) =>
        prev.map((t) => {
          if (t.id !== taskId) return t;
          const nextStart =
            patch.startDate !== undefined ? patch.startDate : t.startDate;
          const nextEnd =
            patch.endDate !== undefined ? patch.endDate : t.endDate;
          const scheduled = Boolean(nextStart && nextEnd);
          let nextBaseStart =
            patch.baselineStartDate !== undefined
              ? patch.baselineStartDate
              : t.baselineStartDate;
          let nextBaseEnd =
            patch.baselineEndDate !== undefined
              ? patch.baselineEndDate
              : t.baselineEndDate;
          let nextDisplaced =
            patch.isDisplaced !== undefined ? patch.isDisplaced : t.isDisplaced;

          if (patch.resetBaseline) {
            nextBaseStart = scheduled ? nextStart : null;
            nextBaseEnd = scheduled ? nextEnd : null;
            nextDisplaced = false;
          } else if (!t.baselineStartDate && scheduled) {
            nextBaseStart = nextStart;
            nextBaseEnd = nextEnd;
          } else if (!scheduled) {
            nextBaseStart = null;
            nextBaseEnd = null;
            nextDisplaced = false;
          }

          return {
            ...t,
            ...patch,
            startDate: scheduled ? nextStart : null,
            endDate: scheduled ? nextEnd : null,
            baselineStartDate: nextBaseStart,
            baselineEndDate: nextBaseEnd,
            isDisplaced: nextDisplaced,
          };
        })
      );
      return;
    }

    const res = await fetch(`/api/manage/tasks/${encodeURIComponent(taskId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      showToast("更新任务失败");
      return;
    }
    const { task: updated } = await res.json();
    setBoard((prev) =>
      prev
        ? {
            ...prev,
            tasks: prev.tasks.map((t) => (t.id === taskId ? updated : t)),
          }
        : prev
    );
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!isManageMode) return;
    if (isSandbox) {
      setSandboxTasks((prev) => prev.filter((t) => t.id !== taskId));
      return;
    }
    const res = await fetch(`/api/manage/tasks/${encodeURIComponent(taskId)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      showToast("删除任务失败");
      return;
    }
    setBoard((prev) =>
      prev
        ? { ...prev, tasks: prev.tasks.filter((t) => t.id !== taskId) }
        : prev
    );
    showToast("任务已删除");
  };

  const handleCommitDrag = async (
    task: Task,
    newStartDate: string,
    newEndDate: string
  ) => {
    await handleUpdateTask(task.id, {
      startDate: newStartDate,
      endDate: newEndDate,
    });

    const hypothetical: Task = {
      ...task,
      startDate: newStartDate,
      endDate: newEndDate,
    };
    const shift = getBaselineShift(hypothetical);
    if (shift.isDelayed && shift.delayDays > 0 && !task.isDisplaced) {
      setDelayPrompt({
        taskId: task.id,
        taskTitle: task.title,
        delayDays: shift.delayDays,
      });
    }
  };

  // Compute smart default endDate spanning needed working days when dropping from Backlog
  const computeSmartEndDate = (startDate: string, hours: number): string => {
    if (!board) return startDate;
    const neededDays = Math.max(
      1,
      Math.ceil(hours / Math.max(1, board.settings.defaultDailyCapacity))
    );
    let cursor = startDate;
    let workdaysFound = 0;
    for (let i = 0; i < 30; i++) {
      const cap = getEffectiveDayCapacity(cursor, board.settings, capacityMap);
      if (cap.hours > 0 || i === 0) {
        workdaysFound++;
        if (workdaysFound >= neededDays) return cursor;
      }
      cursor = addDays(cursor, 1);
    }
    return cursor;
  };

  const handleDropBacklogTask = async (
    taskId: string,
    startDate: string,
    targetSourceId?: string
  ) => {
    const task = activeTasks.find((t) => t.id === taskId);
    if (!task) return;
    const endDate = computeSmartEndDate(startDate, task.estimatedHours);
    await handleUpdateTask(task.id, {
      startDate,
      endDate,
      ...(targetSourceId ? { sourceId: targetSourceId } : {}),
    });
    showToast(`已排期：${task.title}（${startDate} ~ ${endDate}）`);
  };

  const handleCycleTaskStatus = async (task: Task) => {
    const order: TaskStatus[] = ["todo", "in_progress", "done", "paused"];
    const next = order[(order.indexOf(task.status) + 1) % order.length];
    await handleUpdateTask(task.id, { status: next });
  };

  const handleUpdateDayCapacity = async (
    date: string,
    hours: number | null,
    label: string
  ) => {
    if (!isManageMode) return;
    const res = await fetch(`/api/manage/capacity/${encodeURIComponent(date)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hours, label }),
    });
    if (!res.ok) {
      showToast("更新单日容量失败");
      return;
    }
    const { dayCapacities } = await res.json();
    setBoard((prev) => (prev ? { ...prev, dayCapacities } : prev));
    showToast(
      hours === null ? `${date} 已恢复默认容量` : `${date} 容量已设为 ${hours}h`
    );
  };

  const handleSaveSettings = async (patch: Partial<BoardSettings>) => {
    const res = await fetch("/api/manage/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) throw new Error("保存配置失败");
    const { settings } = await res.json();
    setBoard((prev) => (prev ? { ...prev, settings } : prev));
    showToast("全局设置已保存");
  };

  const handleCreateSource = async (input: {
    name: string;
    color: string;
    isInterrupt: boolean;
  }) => {
    const res = await fetch("/api/manage/sources", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error("新增来源失败");
    const { sources } = await res.json();
    setBoard((prev) => (prev ? { ...prev, sources } : prev));
  };

  const handleUpdateSource = async (
    id: string,
    patch: Partial<Pick<Source, "name" | "color" | "isInterrupt">>
  ) => {
    const res = await fetch(`/api/manage/sources/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return;
    const { sources } = await res.json();
    setBoard((prev) => (prev ? { ...prev, sources } : prev));
  };

  const handleDeleteSource = async (id: string) => {
    const res = await fetch(`/api/manage/sources/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "删除来源失败");
    }
    const { sources } = await res.json();
    setBoard((prev) => (prev ? { ...prev, sources } : prev));
  };

  const copyShareUrl = async () => {
    if (!board?.sharePath) return;
    const fullUrl = `${window.location.origin}${board.sharePath}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedShare(true);
      showToast(`已复制只读分享链接：${board.sharePath}`);
      setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      showToast(`只读分享路径：${fullUrl}`);
    }
  };

  // --- Loading / Error States ---
  if (loading || !today) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--bg-canvas)]">
        <div className="flex items-center gap-2.5 text-sm text-[var(--text-secondary)]">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
          正在加载工作负载看板...
        </div>
      </div>
    );
  }

  if (loadError || !board) {
    return (
      <div className="flex h-screen flex-col items-center justify-center bg-[var(--bg-canvas)] px-6 text-center">
        <div className="max-w-md rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-sm">
          <AlertTriangle className="mx-auto h-8 w-8 text-amber-500" />
          <h1 className="mt-3 text-base font-semibold text-[var(--text-primary)]">
            无法访问工作负载看板
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {loadError || "数据加载异常"}
          </p>
        </div>
      </div>
    );
  }

  const totalSandboxChanges =
    sandboxDiff.created.length +
    sandboxDiff.updated.length +
    sandboxDiff.deletedIds.length;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top Navigation & Controls Bar */}
      <header className="flex h-[52px] shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4">
        {/* Left: Brand & Mode */}
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold tracking-tight text-white dark:bg-slate-100 dark:text-slate-900">
            AB
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-sm font-semibold tracking-tight text-[var(--text-primary)]">
              {board.settings.boardTitle}
            </h1>
            <span className="hidden rounded bg-[var(--bg-surface-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] sm:inline-block">
              {board.settings.ownerName}
            </span>
            {!isManageMode && (
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/12 px-2 py-0.5 text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                <Eye className="h-3 w-3" />
                只读视图
              </span>
            )}
          </div>
        </div>

        {/* Center: View Tabs & Timeline Navigation */}
        <div className="flex items-center gap-2">
          {/* Primary Tab Switcher */}
          <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-0.5">
            <button
              type="button"
              id="tab-timeline"
              onClick={() => setActiveTab("timeline")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                activeTab === "timeline"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <CalendarRange className="h-3.5 w-3.5" />
              负载排期
            </button>
            <button
              type="button"
              id="tab-analytics"
              onClick={() => setActiveTab("analytics")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                activeTab === "analytics"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              周期复盘
            </button>
          </div>

          {/* Timeline-only Controls */}
          {activeTab === "timeline" && (
            <>
              <div className="hidden h-4 w-px bg-[var(--border-subtle)] md:block" />

              {/* Date Range Navigation */}
              <div className="hidden items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] md:flex">
                <button
                  type="button"
                  onClick={() =>
                    setWindowStart((s) =>
                      addDays(s, spanDays === 30 ? -14 : -7)
                    )
                  }
                  title="向前翻页"
                  className="px-1.5 py-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setWindowStart(getMondayOfWeek(today))}
                  className="border-x border-[var(--border-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                >
                  本周
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setWindowStart((s) => addDays(s, spanDays === 30 ? 14 : 7))
                  }
                  title="向后翻页"
                  className="px-1.5 py-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Span Zoom */}
              <div className="hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-0.5 lg:inline-flex">
                {([7, 14, 30] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setSpanDays(n)}
                    className={`font-mono-num rounded-md px-2 py-1 text-[11px] font-medium transition ${
                      spanDays === n
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {n === 7 ? "周" : n === 14 ? "双周" : "月"}
                  </button>
                ))}
              </div>

              {/* Swimlane vs Flat Toggle */}
              <div className="hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-0.5 xl:inline-flex">
                <button
                  type="button"
                  onClick={() => setGroupMode("swimlane")}
                  title="按来源分泳道"
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                    groupMode === "swimlane"
                      ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  <Layers className="h-3 w-3" />
                  泳道
                </button>
                <button
                  type="button"
                  onClick={() => setGroupMode("flat")}
                  title="按时间扁平列表"
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                    groupMode === "flat"
                      ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  <List className="h-3 w-3" />
                  列表
                </button>
              </div>
            </>
          )}
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-1.5">
          {isManageMode && (
            <>
              <button
                type="button"
                id="quick-add-btn"
                onClick={() => {
                  setQuickAddDefaults({});
                  setQuickAddOpen(true);
                }}
                title="新建任务 (快捷键 N)"
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white shadow-xs transition ${
                  isSandbox
                    ? "bg-amber-600 hover:bg-amber-700"
                    : "bg-blue-600 hover:bg-blue-700"
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {isSandbox ? "加虚拟插单" : "新建任务"}
                </span>
              </button>

              <button
                type="button"
                id="sandbox-toggle-btn"
                onClick={() => (isSandbox ? exitSandbox() : enterSandbox())}
                title="进入/退出插单试算沙盒 (快捷键 S)"
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  isSandbox
                    ? "border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                }`}
              >
                <FlaskConical className="h-3.5 w-3.5" />
                <span className="hidden md:inline">
                  {isSandbox ? "退出试算" : "插单试算"}
                </span>
              </button>

              {/* Share Link Copy + Preview */}
              <div className="hidden items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] sm:flex">
                <button
                  type="button"
                  id="copy-share-btn"
                  onClick={copyShareUrl}
                  title={`复制只读分享链接 (${board.sharePath})`}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
                >
                  {copiedShare ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden lg:inline">分享链接</span>
                </button>
                <a
                  href={board.sharePath}
                  target="_blank"
                  rel="noreferrer"
                  title="在新标签页预览只读分享页"
                  className="border-l border-[var(--border-subtle)] px-1.5 py-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>

              <button
                type="button"
                id="settings-btn"
                onClick={() => setSettingsOpen(true)}
                title="看板容量与来源设置"
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              >
                <Settings className="h-3.5 w-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            id="theme-toggle-btn"
            onClick={toggleTheme}
            title={isDark ? "切换为浅色模式" : "切换为深色模式"}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            {isDark ? (
              <Sun className="h-3.5 w-3.5" />
            ) : (
              <Moon className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </header>

      {/* What-if Sandbox Active Banner */}
      {isSandbox && isManageMode && (
        <div
          id="sandbox-banner"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/40 bg-amber-500/12 px-4 py-2 text-xs"
        >
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-white">
              <FlaskConical className="h-3 w-3" />
              插单试算沙盒
            </span>
            <span className="text-amber-900 dark:text-amber-200">
              当前处于隔离草稿态：自由添加虚拟插单、拖拽现有任务腾位置，实时观察水位线变化。
            </span>
            <span className="font-mono-num rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
              新增 {sandboxDiff.created.length} · 调整{" "}
              {sandboxDiff.updated.length} · 删除{" "}
              {sandboxDiff.deletedIds.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exitSandbox}
              className="inline-flex items-center gap-1 rounded-md border border-amber-600/30 bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
            >
              <RotateCcw className="h-3 w-3" />
              放弃并还原
            </button>
            <button
              type="button"
              id="apply-sandbox-btn"
              disabled={applyingSandbox}
              onClick={applySandbox}
              className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              {applyingSandbox
                ? "应用中..."
                : `应用变更${totalSandboxChanges > 0 ? ` (${totalSandboxChanges})` : ""}`}
            </button>
          </div>
        </div>
      )}

      {/* Live Window KPI & Interactive Source Filter Ribbon */}
      {activeTab === "timeline" && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]/65 px-4 py-1.5 text-xs">
          {/* Left: High-Signal Metrics */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-[var(--text-muted)]">
                当前窗口负载
              </span>
              <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                {formatHours(windowStats.total)} / {formatHours(windowStats.cap)}
              </span>
              <span className="font-mono-num rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)] ring-1 ring-[var(--border-subtle)]">
                {windowStats.utilPct}%
              </span>
            </div>

            <div className="h-3.5 w-px bg-[var(--border-subtle)]" />

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-[var(--text-muted)]">
                插单占比
              </span>
              <span
                className={`font-mono-num font-semibold ${
                  windowStats.interruptPct >= 30
                    ? "text-red-600 dark:text-red-400"
                    : "text-[var(--text-primary)]"
                }`}
              >
                {windowStats.interruptPct}%
              </span>
              <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                ({formatHours(windowStats.interrupt)})
              </span>
            </div>

            <div className="h-3.5 w-px bg-[var(--border-subtle)]" />

            {windowStats.overloadDays > 0 ? (
              <span className="font-mono-num inline-flex items-center gap-1 rounded-full bg-red-600/12 px-2 py-0.5 text-[11px] font-semibold text-red-600 dark:text-red-400">
                <AlertTriangle className="h-3 w-3" />
                {windowStats.overloadDays} 天超载 · 峰值 +
                {formatHours(windowStats.maxOverload)}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                无超载日
              </span>
            )}

            {windowStats.displacedCount > 0 && (
              <span className="font-mono-num rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                {windowStats.displacedCount} 项因插单顺延
              </span>
            )}
          </div>

          {/* Right: Clickable Source Spotlight Pills */}
          <div className="flex flex-wrap items-center gap-1">
            {board.sources.map((src) => {
              const active = highlightedSourceId === src.id;
              return (
                <button
                  key={src.id}
                  type="button"
                  onClick={() =>
                    setHighlightedSourceId((prev) =>
                      prev === src.id ? null : src.id
                    )
                  }
                  title="点击高亮该来源在水位图与时间轴的分布"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium transition ${
                    active
                      ? "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                      : highlightedSourceId !== null
                      ? "border-transparent text-[var(--text-muted)] opacity-50 hover:opacity-100"
                      : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]"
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
            {highlightedSourceId && (
              <button
                type="button"
                onClick={() => setHighlightedSourceId(null)}
                className="ml-1 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                title="取消来源高亮"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      {activeTab === "timeline" ? (
        <main className="flex min-h-0 flex-1 overflow-hidden">
          {/* Left Backlog Sidebar */}
          <BacklogSidebar
            tasks={activeTasks}
            sources={board.sources}
            collapsed={backlogCollapsed}
            isEditable={isManageMode}
            highlightedSourceId={highlightedSourceId}
            selectedTaskId={selectedTaskId}
            onToggleCollapse={() => setBacklogCollapsed((c) => !c)}
            onSelectTask={(t) => setSelectedTaskId(t.id)}
            onQuickAddBacklog={() => {
              setQuickAddDefaults({ startDate: null });
              setQuickAddOpen(true);
            }}
            onQuickScheduleToday={(task) => handleDropBacklogTask(task.id, today)}
          />

          {/* Right Synchronized Waterline + Gantt Scroll Container */}
          <section className="flex-1 overflow-auto bg-[var(--bg-canvas)]">
            <div className="min-w-max">
              <WaterlineChart
                workloads={dailyWorkloads}
                today={today}
                colWidth={colWidth}
                settings={board.settings}
                isEditable={isManageMode && !isSandbox}
                hoveredDate={hoveredDate}
                highlightedSourceId={highlightedSourceId}
                onHoverDate={setHoveredDate}
                onUpdateDayCapacity={handleUpdateDayCapacity}
                sandboxDeltaByDate={sandboxDeltaByDate}
              />

              <GanttTimeline
                dates={dates}
                today={today}
                colWidth={colWidth}
                tasks={activeTasks}
                sources={board.sources}
                settings={board.settings}
                dayCapacities={board.dayCapacities}
                groupMode={groupMode}
                isEditable={isManageMode}
                hoveredDate={hoveredDate}
                highlightedSourceId={highlightedSourceId}
                selectedTaskId={selectedTaskId}
                onHoverDate={setHoveredDate}
                onSelectTask={(t) => setSelectedTaskId(t.id)}
                onQuickAddInSource={(sourceId, startDate) => {
                  setQuickAddDefaults({ sourceId, startDate });
                  setQuickAddOpen(true);
                }}
                onPreviewDrag={setDragPreview}
                onCommitDrag={handleCommitDrag}
                onDropBacklogTask={handleDropBacklogTask}
                onCycleTaskStatus={handleCycleTaskStatus}
              />
            </div>
          </section>
        </main>
      ) : (
        <AnalyticsView
          today={today}
          tasks={activeTasks}
          sources={board.sources}
          settings={board.settings}
          dayCapacities={board.dayCapacities}
        />
      )}

      {/* Post-drag Auto Baseline Delay Prompt */}
      {delayPrompt && isManageMode && (
        <div
          id="delay-prompt-toast"
          className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-amber-500/40 bg-[var(--bg-surface)] px-4 py-2.5 shadow-2xl"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
          <span className="text-xs text-[var(--text-primary)]">
            「<strong className="font-semibold">{delayPrompt.taskTitle}</strong>」
            较原计划顺延{" "}
            <span className="font-mono-num font-bold text-amber-600 dark:text-amber-400">
              +{delayPrompt.delayDays} 天
            </span>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={async () => {
                await handleUpdateTask(delayPrompt.taskId, { isDisplaced: true });
                setDelayPrompt(null);
                showToast("已标记为「因插单顺延」");
              }}
              className="rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
            >
              标为「因插单顺延」
            </button>
            <button
              type="button"
              onClick={async () => {
                await handleUpdateTask(delayPrompt.taskId, {
                  resetBaseline: true,
                });
                setDelayPrompt(null);
                showToast("已更新为新计划基线");
              }}
              className="rounded-md border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)]"
            >
              更新为新基线
            </button>
            <button
              type="button"
              onClick={() => setDelayPrompt(null)}
              className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Subtle Bottom-Right Toast */}
      {toast && !delayPrompt && (
        <div className="pointer-events-none fixed right-5 bottom-5 z-50 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] shadow-lg">
          {toast}
        </div>
      )}

      {/* Quick Add Modal (Manage Mode) */}
      {isManageMode && (
        <QuickAddModal
          open={quickAddOpen}
          today={today}
          sources={board.sources}
          defaultSourceId={quickAddDefaults.sourceId}
          defaultStartDate={quickAddDefaults.startDate}
          isSandbox={isSandbox}
          onClose={() => setQuickAddOpen(false)}
          onCreate={handleCreateTask}
        />
      )}

      {/* Task Detail Drawer */}
      <TaskDetailDrawer
        task={selectedTask}
        sources={board.sources}
        settings={board.settings}
        dayCapacities={board.dayCapacities}
        isManageMode={isManageMode}
        isEditable={isManageMode}
        onClose={() => setSelectedTaskId(null)}
        onUpdate={handleUpdateTask}
        onDelete={handleDeleteTask}
      />

      {/* Settings Modal (Manage Mode) */}
      {isManageMode && (
        <SettingsModal
          open={settingsOpen}
          settings={board.settings}
          sources={board.sources}
          onClose={() => setSettingsOpen(false)}
          onSaveSettings={handleSaveSettings}
          onCreateSource={handleCreateSource}
          onUpdateSource={handleUpdateSource}
          onDeleteSource={handleDeleteSource}
        />
      )}
    </div>
  );
}
