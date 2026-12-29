import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  BoardPayload,
  BoardSettings,
  DayCapacityOverride,
  Source,
  Task,
  TaskStatus,
} from "./types";
import { addDays, getMondayOfWeek, getTodayStr } from "./workload";

const DEFAULT_SETTINGS: BoardSettings = {
  defaultDailyCapacity: 6,
  workdays: [1, 2, 3, 4, 5],
  boardTitle: "个人工作负载看板",
  ownerName: "开发者",
};

const DEFAULT_SOURCES: Source[] = [
  { id: "src_exec", name: "上层插单", color: "#DC2626", sortOrder: 0, isInterrupt: true },
  { id: "src_oncall", name: "线上应急", color: "#EA580C", sortOrder: 1, isInterrupt: true },
  { id: "src_team", name: "本组计划", color: "#2563EB", sortOrder: 2, isInterrupt: false },
  { id: "src_cross", name: "跨组协作", color: "#0D9488", sortOrder: 3, isInterrupt: false },
  { id: "src_self", name: "自我建设", color: "#64748B", sortOrder: 4, isInterrupt: false },
];

declare global {
  var __activityBoardDb: DatabaseSync | undefined;
}

function getDbPath(): string {
  const configured = process.env.DATABASE_PATH?.trim();
  if (configured) return configured;
  return path.join(process.cwd(), "data", "activity-board.db");
}

function ensureSchema(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sources (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      color TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_interrupt INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      source_id TEXT NOT NULL,
      estimated_hours REAL NOT NULL,
      start_date TEXT,
      end_date TEXT,
      status TEXT NOT NULL DEFAULT 'todo',
      note TEXT NOT NULL DEFAULT '',
      baseline_start_date TEXT,
      baseline_end_date TEXT,
      is_displaced INTEGER NOT NULL DEFAULT 0,
      daily_overrides TEXT NOT NULL DEFAULT '{}',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS day_capacities (
      date TEXT PRIMARY KEY,
      hours REAL NOT NULL,
      label TEXT NOT NULL DEFAULT ''
    );
  `);
}

function seedInitialDataIfEmpty(db: DatabaseSync) {
  const sourceCountRow = db
    .prepare("SELECT COUNT(*) as cnt FROM sources")
    .get() as { cnt: number };
  if (Number(sourceCountRow?.cnt ?? 0) > 0) return;

  const insertSetting = db.prepare(
    "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)"
  );
  insertSetting.run("defaultDailyCapacity", String(DEFAULT_SETTINGS.defaultDailyCapacity));
  insertSetting.run("workdays", JSON.stringify(DEFAULT_SETTINGS.workdays));
  insertSetting.run("boardTitle", DEFAULT_SETTINGS.boardTitle);
  insertSetting.run("ownerName", DEFAULT_SETTINGS.ownerName);

  const insertSource = db.prepare(
    "INSERT INTO sources (id, name, color, sort_order, is_interrupt) VALUES (?, ?, ?, ?, ?)"
  );
  for (const s of DEFAULT_SOURCES) {
    insertSource.run(s.id, s.name, s.color, s.sortOrder, s.isInterrupt ? 1 : 0);
  }

  // Seed realistic initial workload anchored to the current workweek
  const today = getTodayStr();
  const mon = getMondayOfWeek(today);
  const tue = addDays(mon, 1);
  const wed = addDays(mon, 2);
  const thu = addDays(mon, 3);
  const fri = addDays(mon, 4);
  const nextMon = addDays(mon, 7);
  const nextTue = addDays(mon, 8);
  const nextWed = addDays(mon, 9);
  const nextThu = addDays(mon, 10);
  const nextFri = addDays(mon, 11);

  const nowIso = new Date().toISOString();

  const insertTask = db.prepare(`
    INSERT INTO tasks (
      id, title, source_id, estimated_hours, start_date, end_date, status, note,
      baseline_start_date, baseline_end_date, is_displaced, daily_overrides, sort_order,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const seedTasks: Array<{
    title: string;
    sourceId: string;
    hours: number;
    start: string | null;
    end: string | null;
    status: TaskStatus;
    note: string;
    baseStart: string | null;
    baseEnd: string | null;
    displaced: boolean;
    overrides?: Record<string, number>;
  }> = [
    {
      title: "季度大促限流降级方案评审与紧急改造",
      sourceId: "src_exec",
      hours: 7,
      start: tue,
      end: wed,
      status: "in_progress",
      note: "VP 周二早会临时要求周三前给压测基线，优先于原定重构任务",
      baseStart: tue,
      baseEnd: wed,
      displaced: false,
      overrides: { [tue]: 4, [wed]: 3 },
    },
    {
      title: "排查结算回调偶发超时告警",
      sourceId: "src_oncall",
      hours: 3,
      start: tue,
      end: tue,
      status: "done",
      note: "定位到连接池耗尽，已先热修扩容，后续补长效隔离",
      baseStart: tue,
      baseEnd: tue,
      displaced: false,
    },
    {
      title: "订单状态机 V2 重构与灰度发布",
      sourceId: "src_team",
      hours: 14,
      start: wed,
      end: nextMon,
      status: "in_progress",
      note: "原定周一到周四完成，因周二插单被迫顺延 2 个工作日",
      baseStart: mon,
      baseEnd: thu,
      displaced: true,
    },
    {
      title: "核心接口 OpenTelemetry 链路埋点",
      sourceId: "src_team",
      hours: 8,
      start: mon,
      end: tue,
      status: "done",
      note: "基础 Span 与 TraceContext 透传已合入主干",
      baseStart: mon,
      baseEnd: tue,
      displaced: false,
    },
    {
      title: "数据中台埋点字段联调与 Schema 对齐",
      sourceId: "src_cross",
      hours: 5,
      start: thu,
      end: fri,
      status: "todo",
      note: "数据组小李约了周四下午对字段枚举",
      baseStart: thu,
      baseEnd: fri,
      displaced: false,
    },
    {
      title: "支付网关 SDK 升级兼容性评审",
      sourceId: "src_cross",
      hours: 3,
      start: nextTue,
      end: nextTue,
      status: "todo",
      note: "",
      baseStart: nextTue,
      baseEnd: nextTue,
      displaced: false,
    },
    {
      title: "工作流引擎批处理性能优化",
      sourceId: "src_team",
      hours: 12,
      start: nextTue,
      end: nextThu,
      status: "todo",
      note: "重点优化 SQL 批量 upsert 与索引命中率",
      baseStart: nextTue,
      baseEnd: nextThu,
      displaced: false,
    },
    {
      title: "补齐核心模块集成测试 & CI 提速",
      sourceId: "src_self",
      hours: 4,
      start: nextFri,
      end: nextFri,
      status: "todo",
      note: "争取把单测耗时从 9min 压到 3min 内",
      baseStart: nextFri,
      baseEnd: nextFri,
      displaced: false,
    },
    // Backlog tasks (unscheduled)
    {
      title: "梳理旧版权限校验中间件下线清单",
      sourceId: "src_team",
      hours: 4,
      start: null,
      end: null,
      status: "todo",
      note: "等状态机灰度稳定后排期",
      baseStart: null,
      baseEnd: null,
      displaced: false,
    },
    {
      title: "协助风控组排查历史规则同步延迟",
      sourceId: "src_cross",
      hours: 3,
      start: null,
      end: null,
      status: "todo",
      note: "对方暂未明确截止时间",
      baseStart: null,
      baseEnd: null,
      displaced: false,
    },
    {
      title: "搭建本地压测脚本模板库",
      sourceId: "src_self",
      hours: 5,
      start: null,
      end: null,
      status: "todo",
      note: "",
      baseStart: null,
      baseEnd: null,
      displaced: false,
    },
  ];

  seedTasks.forEach((t, idx) => {
    insertTask.run(
      `task_${crypto.randomUUID().slice(0, 8)}`,
      t.title,
      t.sourceId,
      t.hours,
      t.start,
      t.end,
      t.status,
      t.note,
      t.baseStart,
      t.baseEnd,
      t.displaced ? 1 : 0,
      JSON.stringify(t.overrides ?? {}),
      idx,
      nowIso,
      nowIso
    );
  });

  // Add one realistic capacity override (heavy meeting / review day on Thursday)
  db.prepare(
    "INSERT OR REPLACE INTO day_capacities (date, hours, label) VALUES (?, ?, ?)"
  ).run(thu, 4, "评审日");
}

export function getDb(): DatabaseSync {
  if (!global.__activityBoardDb) {
    const dbPath = getDbPath();
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const db = new DatabaseSync(dbPath);
    ensureSchema(db);
    seedInitialDataIfEmpty(db);
    global.__activityBoardDb = db;
  }
  return global.__activityBoardDb;
}

export function getShareToken(): string {
  return process.env.SHARE_TOKEN?.trim() ?? "";
}

export function getSharePath(): string {
  const token = getShareToken();
  return token ? `/share/${encodeURIComponent(token)}` : "/share";
}

export function getSettings(db: DatabaseSync): BoardSettings {
  const rows = db.prepare("SELECT key, value FROM settings").all() as {
    key: string;
    value: string;
  }[];
  const map = new Map(rows.map((r) => [r.key, r.value]));
  let workdays = DEFAULT_SETTINGS.workdays;
  try {
    const parsed = JSON.parse(map.get("workdays") ?? "[]");
    if (Array.isArray(parsed) && parsed.length > 0) workdays = parsed;
  } catch {
    // fallback default
  }
  return {
    defaultDailyCapacity: Number(
      map.get("defaultDailyCapacity") ?? DEFAULT_SETTINGS.defaultDailyCapacity
    ),
    workdays,
    boardTitle: map.get("boardTitle") ?? DEFAULT_SETTINGS.boardTitle,
    ownerName: map.get("ownerName") ?? DEFAULT_SETTINGS.ownerName,
  };
}

export function listSources(db: DatabaseSync): Source[] {
  const rows = db
    .prepare(
      "SELECT id, name, color, sort_order, is_interrupt FROM sources ORDER BY sort_order ASC, id ASC"
    )
    .all() as {
    id: string;
    name: string;
    color: string;
    sort_order: number;
    is_interrupt: number;
  }[];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    color: r.color,
    sortOrder: Number(r.sort_order),
    isInterrupt: Number(r.is_interrupt) === 1,
  }));
}

function rowToTask(r: Record<string, unknown>, includeNote: boolean): Task {
  let dailyOverrides: Record<string, number> = {};
  try {
    const parsed = JSON.parse(String(r.daily_overrides ?? "{}"));
    if (parsed && typeof parsed === "object") dailyOverrides = parsed;
  } catch {
    dailyOverrides = {};
  }

  const task: Task = {
    id: String(r.id),
    title: String(r.title),
    sourceId: String(r.source_id),
    estimatedHours: Number(r.estimated_hours),
    startDate: r.start_date ? String(r.start_date) : null,
    endDate: r.end_date ? String(r.end_date) : null,
    status: String(r.status) as TaskStatus,
    baselineStartDate: r.baseline_start_date ? String(r.baseline_start_date) : null,
    baselineEndDate: r.baseline_end_date ? String(r.baseline_end_date) : null,
    isDisplaced: Number(r.is_displaced) === 1,
    dailyOverrides,
    sortOrder: Number(r.sort_order),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };

  if (includeNote) {
    task.note = String(r.note ?? "");
  }
  return task;
}

export function listTasks(db: DatabaseSync, includeNote: boolean): Task[] {
  const rows = db
    .prepare(
      "SELECT * FROM tasks ORDER BY sort_order ASC, created_at ASC"
    )
    .all();
  return rows.map((r) => rowToTask(r, includeNote));
}

export function getTaskById(
  db: DatabaseSync,
  id: string,
  includeNote: boolean
): Task | null {
  const row = db.prepare("SELECT * FROM tasks WHERE id = ?").get(id);
  return row ? rowToTask(row, includeNote) : null;
}

export function listDayCapacities(db: DatabaseSync): DayCapacityOverride[] {
  const rows = db
    .prepare("SELECT date, hours, label FROM day_capacities ORDER BY date ASC")
    .all() as { date: string; hours: number; label: string }[];
  return rows.map((r) => ({
    date: r.date,
    hours: Number(r.hours),
    label: r.label,
  }));
}

export function getBoardPayload(mode: "manage" | "public"): BoardPayload {
  const db = getDb();
  const includeNote = mode === "manage";
  return {
    mode,
    settings: getSettings(db),
    sources: listSources(db),
    tasks: listTasks(db, includeNote),
    dayCapacities: listDayCapacities(db),
    sharePath: mode === "manage" ? getSharePath() : "",
  };
}

export function createTaskRecord(
  db: DatabaseSync,
  input: {
    title: string;
    sourceId: string;
    estimatedHours: number;
    startDate: string | null;
    endDate: string | null;
    status: TaskStatus;
    note: string;
    isDisplaced?: boolean;
    dailyOverrides?: Record<string, number>;
    baselineStartDate?: string | null;
    baselineEndDate?: string | null;
  }
): Task {
  const id = `task_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  const maxRow = db
    .prepare("SELECT COALESCE(MAX(sort_order), -1) as max_order FROM tasks")
    .get() as { max_order: number };
  const nextOrder = Number(maxRow?.max_order ?? -1) + 1;

  const hasSchedule = Boolean(input.startDate && input.endDate);
  const startDate = hasSchedule ? input.startDate : null;
  const endDate = hasSchedule ? input.endDate : null;

  // Automatically capture initial baseline upon first scheduling
  const baselineStartDate =
    input.baselineStartDate !== undefined
      ? input.baselineStartDate
      : startDate;
  const baselineEndDate =
    input.baselineEndDate !== undefined ? input.baselineEndDate : endDate;

  db.prepare(`
    INSERT INTO tasks (
      id, title, source_id, estimated_hours, start_date, end_date, status, note,
      baseline_start_date, baseline_end_date, is_displaced, daily_overrides, sort_order,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.title,
    input.sourceId,
    input.estimatedHours,
    startDate,
    endDate,
    input.status,
    input.note,
    baselineStartDate,
    baselineEndDate,
    input.isDisplaced ? 1 : 0,
    JSON.stringify(input.dailyOverrides ?? {}),
    nextOrder,
    now,
    now
  );

  return getTaskById(db, id, true)!;
}

export function updateTaskRecord(
  db: DatabaseSync,
  id: string,
  patch: {
    title?: string;
    sourceId?: string;
    estimatedHours?: number;
    startDate?: string | null;
    endDate?: string | null;
    status?: TaskStatus;
    note?: string;
    baselineStartDate?: string | null;
    baselineEndDate?: string | null;
    resetBaseline?: boolean;
    isDisplaced?: boolean;
    dailyOverrides?: Record<string, number>;
    sortOrder?: number;
  }
): Task | null {
  const existing = getTaskById(db, id, true);
  if (!existing) return null;

  const nextStartDate =
    patch.startDate !== undefined ? patch.startDate : existing.startDate;
  const nextEndDate =
    patch.endDate !== undefined ? patch.endDate : existing.endDate;
  const isScheduled = Boolean(nextStartDate && nextEndDate);
  const finalStart = isScheduled ? nextStartDate : null;
  const finalEnd = isScheduled ? nextEndDate : null;

  let nextBaselineStart =
    patch.baselineStartDate !== undefined
      ? patch.baselineStartDate
      : existing.baselineStartDate;
  let nextBaselineEnd =
    patch.baselineEndDate !== undefined
      ? patch.baselineEndDate
      : existing.baselineEndDate;
  let nextIsDisplaced =
    patch.isDisplaced !== undefined ? patch.isDisplaced : existing.isDisplaced;

  if (patch.resetBaseline) {
    nextBaselineStart = finalStart;
    nextBaselineEnd = finalEnd;
    nextIsDisplaced = false;
  } else if (!existing.baselineStartDate && finalStart && finalEnd) {
    // First time moving from Backlog onto the timeline -> auto-capture initial baseline!
    nextBaselineStart = finalStart;
    nextBaselineEnd = finalEnd;
  } else if (!isScheduled) {
    // Returned to backlog
    nextBaselineStart = null;
    nextBaselineEnd = null;
    nextIsDisplaced = false;
  }

  // Prune dailyOverrides outside new [finalStart, finalEnd] if dates changed
  let nextOverrides =
    patch.dailyOverrides !== undefined
      ? patch.dailyOverrides
      : existing.dailyOverrides;
  if (
    patch.dailyOverrides === undefined &&
    (finalStart !== existing.startDate || finalEnd !== existing.endDate)
  ) {
    if (!finalStart || !finalEnd) {
      nextOverrides = {};
    } else {
      const pruned: Record<string, number> = {};
      for (const [d, hrs] of Object.entries(existing.dailyOverrides)) {
        if (d >= finalStart && d <= finalEnd) {
          pruned[d] = hrs;
        }
      }
      nextOverrides = pruned;
    }
  }

  const now = new Date().toISOString();

  db.prepare(`
    UPDATE tasks SET
      title = ?,
      source_id = ?,
      estimated_hours = ?,
      start_date = ?,
      end_date = ?,
      status = ?,
      note = ?,
      baseline_start_date = ?,
      baseline_end_date = ?,
      is_displaced = ?,
      daily_overrides = ?,
      sort_order = ?,
      updated_at = ?
    WHERE id = ?
  `).run(
    patch.title ?? existing.title,
    patch.sourceId ?? existing.sourceId,
    patch.estimatedHours ?? existing.estimatedHours,
    finalStart,
    finalEnd,
    patch.status ?? existing.status,
    patch.note !== undefined ? patch.note : existing.note ?? "",
    nextBaselineStart,
    nextBaselineEnd,
    nextIsDisplaced ? 1 : 0,
    JSON.stringify(nextOverrides),
    patch.sortOrder ?? existing.sortOrder,
    now,
    id
  );

  return getTaskById(db, id, true);
}
