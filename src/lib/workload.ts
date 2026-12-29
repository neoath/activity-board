import {
  BoardSettings,
  DayCapacityOverride,
  Source,
  Task,
  TASK_STATUS_META,
} from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

export function parseDateUTC(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function formatDateUTC(utcMs: number): string {
  const dt = new Date(utcMs);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr: string, delta: number): string {
  return formatDateUTC(parseDateUTC(dateStr) + delta * DAY_MS);
}

export function diffDays(startStr: string, endStr: string): number {
  return Math.round((parseDateUTC(endStr) - parseDateUTC(startStr)) / DAY_MS);
}

export function getDayOfWeek(dateStr: string): number {
  return new Date(parseDateUTC(dateStr)).getUTCDay();
}

export function getMondayOfWeek(dateStr: string): string {
  const dow = getDayOfWeek(dateStr); // 0=Sun..6=Sat
  const offset = dow === 0 ? -6 : 1 - dow;
  return addDays(dateStr, offset);
}

export function getMonthRange(dateStr: string): { start: string; end: string } {
  const [y, m] = dateStr.split("-").map(Number);
  const start = `${y}-${String(m).padStart(2, "0")}-01`;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const end = `${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  return { start, end };
}

export function enumerateDates(startStr: string, endStr: string): string[] {
  const count = diffDays(startStr, endStr);
  if (count < 0) return [];
  const result: string[] = [];
  const startMs = parseDateUTC(startStr);
  for (let i = 0; i <= count; i++) {
    result.push(formatDateUTC(startMs + i * DAY_MS));
  }
  return result;
}

export const WEEKDAY_LABELS = ["日", "一", "二", "三", "四", "五", "六"] as const;

export function formatShortDate(dateStr: string): string {
  const [, m, d] = dateStr.split("-");
  return `${Number(m)}/${Number(d)}`;
}

export function formatHours(h: number): string {
  const rounded = Math.round(h * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}h` : `${rounded.toFixed(1)}h`;
}

export function buildCapacityMap(
  overrides: DayCapacityOverride[]
): Map<string, DayCapacityOverride> {
  const map = new Map<string, DayCapacityOverride>();
  for (const item of overrides) {
    map.set(item.date, item);
  }
  return map;
}

export interface EffectiveDayCapacity {
  date: string;
  hours: number;
  isOverride: boolean;
  label: string;
  isDefaultWorkday: boolean;
}

export function getEffectiveDayCapacity(
  dateStr: string,
  settings: BoardSettings,
  capacityMap: Map<string, DayCapacityOverride>
): EffectiveDayCapacity {
  const dow = getDayOfWeek(dateStr);
  const isDefaultWorkday = settings.workdays.includes(dow);
  const override = capacityMap.get(dateStr);
  if (override) {
    return {
      date: dateStr,
      hours: override.hours,
      isOverride: true,
      label: override.label,
      isDefaultWorkday,
    };
  }
  return {
    date: dateStr,
    hours: isDefaultWorkday ? settings.defaultDailyCapacity : 0,
    isOverride: false,
    label: isDefaultWorkday ? "" : "休息",
    isDefaultWorkday,
  };
}

/**
 * Computes per-day hour allocation for a single task.
 * - Automatically skips days with 0 effective capacity unless explicitly overridden
 *   (falls back to all days in span if task lies purely on non-working days).
 * - Respects explicit per-day overrides in `task.dailyOverrides` and splits remaining
 *   hours evenly across non-overridden working days.
 */
export function computeTaskDailyHours(
  task: Task,
  settings: BoardSettings,
  capacityMap: Map<string, DayCapacityOverride>,
  options?: { includePaused?: boolean }
): Record<string, number> {
  if (!task.startDate || !task.endDate) return {};
  if (
    !options?.includePaused &&
    !TASK_STATUS_META[task.status].countsTowardLoad
  ) {
    return {};
  }

  const dates = enumerateDates(task.startDate, task.endDate);
  if (dates.length === 0) return {};

  const overrides = task.dailyOverrides ?? {};
  const result: Record<string, number> = {};
  const autoWorkdays: string[] = [];
  let overriddenSum = 0;

  for (const d of dates) {
    if (typeof overrides[d] === "number" && !Number.isNaN(overrides[d])) {
      const val = Math.max(0, Math.round(overrides[d] * 100) / 100);
      if (val > 0) result[d] = val;
      overriddenSum += val;
    } else {
      const cap = getEffectiveDayCapacity(d, settings, capacityMap);
      if (cap.hours > 0) {
        autoWorkdays.push(d);
      }
    }
  }

  const remaining = Math.max(0, task.estimatedHours - overriddenSum);
  const targetDays =
    autoWorkdays.length > 0
      ? autoWorkdays
      : Object.keys(overrides).some((d) => dates.includes(d))
      ? []
      : dates;

  if (targetDays.length > 0 && remaining > 0) {
    const rawPerDay = remaining / targetDays.length;
    const roundedPerDay = Math.round(rawPerDay * 100) / 100;
    let allocated = 0;
    targetDays.forEach((d, idx) => {
      if (idx === targetDays.length - 1) {
        const last = Math.max(0, Math.round((remaining - allocated) * 100) / 100);
        if (last > 0) result[d] = last;
      } else {
        if (roundedPerDay > 0) result[d] = roundedPerDay;
        allocated += roundedPerDay;
      }
    });
  }

  return result;
}

export interface DaySourceContribution {
  sourceId: string;
  sourceName: string;
  color: string;
  isInterrupt: boolean;
  hours: number;
  tasks: {
    taskId: string;
    title: string;
    hours: number;
    status: Task["status"];
    isDisplaced: boolean;
  }[];
}

export interface DailyWorkload {
  date: string;
  capacity: EffectiveDayCapacity;
  totalHours: number;
  overloadHours: number;
  isOverloaded: boolean;
  utilizationPct: number;
  bySource: DaySourceContribution[];
}

export function computeDailyWorkloads(
  dates: string[],
  tasks: Task[],
  sources: Source[],
  settings: BoardSettings,
  capacityMap: Map<string, DayCapacityOverride>
): DailyWorkload[] {
  const dateSet = new Set(dates);
  const sourceOrder = new Map(sources.map((s, idx) => [s.id, idx]));
  const sourceById = new Map(sources.map((s) => [s.id, s]));

  // Map date -> sourceId -> contribution
  const bucket = new Map<string, Map<string, DaySourceContribution>>();
  for (const d of dates) {
    bucket.set(d, new Map());
  }

  for (const task of tasks) {
    if (!task.startDate || !task.endDate) continue;
    if (!TASK_STATUS_META[task.status].countsTowardLoad) continue;
    const perDay = computeTaskDailyHours(task, settings, capacityMap);
    const src = sourceById.get(task.sourceId) ?? {
      id: task.sourceId,
      name: "其他",
      color: "#64748B",
      sortOrder: 999,
      isInterrupt: false,
    };

    for (const [d, hrs] of Object.entries(perDay)) {
      if (!dateSet.has(d) || hrs <= 0) continue;
      const dayMap = bucket.get(d)!;
      let entry = dayMap.get(src.id);
      if (!entry) {
        entry = {
          sourceId: src.id,
          sourceName: src.name,
          color: src.color,
          isInterrupt: src.isInterrupt,
          hours: 0,
          tasks: [],
        };
        dayMap.set(src.id, entry);
      }
      entry.hours = Math.round((entry.hours + hrs) * 100) / 100;
      entry.tasks.push({
        taskId: task.id,
        title: task.title,
        hours: hrs,
        status: task.status,
        isDisplaced: task.isDisplaced,
      });
    }
  }

  return dates.map((d) => {
    const cap = getEffectiveDayCapacity(d, settings, capacityMap);
    const dayMap = bucket.get(d)!;
    // Stack planned/regular work at bottom, interrupts on top so the "who blew the cap" story is crystal clear!
    const bySource = Array.from(dayMap.values()).sort((a, b) => {
      if (a.isInterrupt !== b.isInterrupt) return a.isInterrupt ? 1 : -1;
      return (sourceOrder.get(a.sourceId) ?? 999) - (sourceOrder.get(b.sourceId) ?? 999);
    });
    const totalHours = Math.round(
      bySource.reduce((acc, s) => acc + s.hours, 0) * 100
    ) / 100;
    const overloadHours = Math.max(
      0,
      Math.round((totalHours - cap.hours) * 100) / 100
    );
    const isOverloaded = overloadHours > 0.01;
    const utilizationPct =
      cap.hours > 0
        ? Math.round((totalHours / cap.hours) * 100)
        : totalHours > 0
        ? 999
        : 0;

    return {
      date: d,
      capacity: cap,
      totalHours,
      overloadHours,
      isOverloaded,
      utilizationPct,
      bySource,
    };
  });
}

export interface BaselineShiftInfo {
  hasBaseline: boolean;
  isShifted: boolean;
  isDelayed: boolean;
  delayDays: number;
}

export function getBaselineShift(task: Task): BaselineShiftInfo {
  if (
    !task.baselineStartDate ||
    !task.baselineEndDate ||
    !task.startDate ||
    !task.endDate
  ) {
    return { hasBaseline: false, isShifted: false, isDelayed: false, delayDays: 0 };
  }
  const startDiff = diffDays(task.baselineStartDate, task.startDate);
  const endDiff = diffDays(task.baselineEndDate, task.endDate);
  const isShifted = startDiff !== 0 || endDiff !== 0;
  const isDelayed = endDiff > 0 || startDiff > 0;
  return {
    hasBaseline: true,
    isShifted,
    isDelayed,
    delayDays: Math.max(endDiff, startDiff, 0),
  };
}

/**
 * Packs scheduled tasks into minimal non-overlapping visual rows inside a swimlane.
 * Accounts for baseline ghost bars so ghost overlays never collide with neighboring tasks.
 */
export function packTasksIntoTracks(tasks: Task[]): Task[][] {
  const scheduled = tasks
    .filter((t) => t.startDate && t.endDate)
    .sort((a, b) => {
      const aMin =
        a.baselineStartDate && a.baselineStartDate < a.startDate!
          ? a.baselineStartDate
          : a.startDate!;
      const bMin =
        b.baselineStartDate && b.baselineStartDate < b.startDate!
          ? b.baselineStartDate
          : b.startDate!;
      if (aMin !== bMin) return aMin.localeCompare(bMin);
      return a.sortOrder - b.sortOrder;
    });

  const tracks: { endDate: string; tasks: Task[] }[] = [];

  for (const task of scheduled) {
    const visualStart =
      task.baselineStartDate && task.baselineStartDate < task.startDate!
        ? task.baselineStartDate
        : task.startDate!;
    const visualEnd =
      task.baselineEndDate && task.baselineEndDate > task.endDate!
        ? task.baselineEndDate
        : task.endDate!;

    let placed = false;
    for (const track of tracks) {
      if (track.endDate < visualStart) {
        track.tasks.push(task);
        track.endDate = visualEnd;
        placed = true;
        break;
      }
    }
    if (!placed) {
      tracks.push({ endDate: visualEnd, tasks: [task] });
    }
  }

  return tracks.map((tr) => tr.tasks);
}

export interface PeriodAnalytics {
  startDate: string;
  endDate: string;
  workdayCount: number;
  totalCapacityHours: number;
  totalScheduledHours: number;
  totalInterruptHours: number;
  interruptRatioPct: number;
  utilizationPct: number;
  overloadDaysCount: number;
  peakOverloadDay: DailyWorkload | null;
  displacedTaskCount: number;
  backlogCount: number;
  backlogHours: number;
  sourceBreakdown: {
    sourceId: string;
    name: string;
    color: string;
    isInterrupt: boolean;
    hours: number;
    pct: number;
    taskCount: number;
  }[];
  dailyWorkloads: DailyWorkload[];
}

export function computePeriodAnalytics(
  startDate: string,
  endDate: string,
  tasks: Task[],
  sources: Source[],
  settings: BoardSettings,
  capacityMap: Map<string, DayCapacityOverride>
): PeriodAnalytics {
  const dates = enumerateDates(startDate, endDate);
  const dailyWorkloads = computeDailyWorkloads(
    dates,
    tasks,
    sources,
    settings,
    capacityMap
  );

  let totalCapacityHours = 0;
  let totalScheduledHours = 0;
  let totalInterruptHours = 0;
  let workdayCount = 0;
  let overloadDaysCount = 0;
  let peakOverloadDay: DailyWorkload | null = null;

  const sourceHours = new Map<string, number>();
  const sourceTaskIds = new Map<string, Set<string>>();

  for (const day of dailyWorkloads) {
    if (day.capacity.hours > 0) workdayCount++;
    totalCapacityHours += day.capacity.hours;
    totalScheduledHours += day.totalHours;
    if (day.isOverloaded) {
      overloadDaysCount++;
      if (!peakOverloadDay || day.overloadHours > peakOverloadDay.overloadHours) {
        peakOverloadDay = day;
      }
    }
    for (const seg of day.bySource) {
      if (seg.isInterrupt) totalInterruptHours += seg.hours;
      sourceHours.set(seg.sourceId, (sourceHours.get(seg.sourceId) ?? 0) + seg.hours);
      if (!sourceTaskIds.has(seg.sourceId)) {
        sourceTaskIds.set(seg.sourceId, new Set());
      }
      for (const t of seg.tasks) {
        sourceTaskIds.get(seg.sourceId)!.add(t.taskId);
      }
    }
  }

  totalCapacityHours = Math.round(totalCapacityHours * 10) / 10;
  totalScheduledHours = Math.round(totalScheduledHours * 10) / 10;
  totalInterruptHours = Math.round(totalInterruptHours * 10) / 10;

  const sourceBreakdown = sources
    .map((s) => {
      const hours = Math.round((sourceHours.get(s.id) ?? 0) * 10) / 10;
      const pct =
        totalScheduledHours > 0
          ? Math.round((hours / totalScheduledHours) * 100)
          : 0;
      return {
        sourceId: s.id,
        name: s.name,
        color: s.color,
        isInterrupt: s.isInterrupt,
        hours,
        pct,
        taskCount: sourceTaskIds.get(s.id)?.size ?? 0,
      };
    })
    .sort((a, b) => b.hours - a.hours);

  const displacedTaskCount = tasks.filter(
    (t) =>
      t.isDisplaced &&
      t.startDate &&
      t.endDate &&
      t.startDate <= endDate &&
      t.endDate >= startDate
  ).length;

  const backlogTasks = tasks.filter(
    (t) => (!t.startDate || !t.endDate) && t.status !== "done" && t.status !== "paused"
  );
  const backlogCount = backlogTasks.length;
  const backlogHours =
    Math.round(backlogTasks.reduce((sum, t) => sum + t.estimatedHours, 0) * 10) / 10;

  return {
    startDate,
    endDate,
    workdayCount,
    totalCapacityHours,
    totalScheduledHours,
    totalInterruptHours,
    interruptRatioPct:
      totalScheduledHours > 0
        ? Math.round((totalInterruptHours / totalScheduledHours) * 100)
        : 0,
    utilizationPct:
      totalCapacityHours > 0
        ? Math.round((totalScheduledHours / totalCapacityHours) * 100)
        : 0,
    overloadDaysCount,
    peakOverloadDay,
    displacedTaskCount,
    backlogCount,
    backlogHours,
    sourceBreakdown,
    dailyWorkloads,
  };
}
