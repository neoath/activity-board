import { z } from "zod";

export const TASK_STATUSES = ["todo", "in_progress", "done", "paused"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_STATUS_META: Record<
  TaskStatus,
  { label: string; countsTowardLoad: boolean; dotClass: string }
> = {
  todo: {
    label: "待办",
    countsTowardLoad: true,
    dotClass: "bg-slate-400 dark:bg-slate-500",
  },
  in_progress: {
    label: "进行中",
    countsTowardLoad: true,
    dotClass: "bg-blue-500",
  },
  done: {
    label: "已完成",
    countsTowardLoad: true,
    dotClass: "bg-emerald-500",
  },
  paused: {
    label: "已搁置",
    countsTowardLoad: false,
    dotClass: "bg-amber-400/70",
  },
};

export interface Source {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
  isInterrupt: boolean;
}

export interface Task {
  id: string;
  title: string;
  sourceId: string;
  estimatedHours: number;
  startDate: string | null;
  endDate: string | null;
  status: TaskStatus;
  note?: string;
  baselineStartDate: string | null;
  baselineEndDate: string | null;
  isDisplaced: boolean;
  dailyOverrides: Record<string, number>;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface DayCapacityOverride {
  date: string;
  hours: number;
  label: string;
}

export interface BoardSettings {
  defaultDailyCapacity: number;
  workdays: number[];
  boardTitle: string;
  ownerName: string;
}

export interface BoardPayload {
  mode: "manage" | "public";
  settings: BoardSettings;
  sources: Source[];
  tasks: Task[];
  dayCapacities: DayCapacityOverride[];
  sharePath: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const CreateTaskSchema = z.object({
  title: z.string().trim().min(1, "标题不能为空").max(120),
  sourceId: z.string().min(1),
  estimatedHours: z.number().min(0.25).max(500),
  startDate: z.string().regex(DATE_RE).nullable().optional().default(null),
  endDate: z.string().regex(DATE_RE).nullable().optional().default(null),
  status: z.enum(TASK_STATUSES).optional().default("todo"),
  note: z.string().max(2000).optional().default(""),
  isDisplaced: z.boolean().optional().default(false),
  dailyOverrides: z.record(z.string().regex(DATE_RE), z.number().min(0).max(24)).optional().default({}),
});

export const UpdateTaskSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  sourceId: z.string().min(1).optional(),
  estimatedHours: z.number().min(0.25).max(500).optional(),
  startDate: z.string().regex(DATE_RE).nullable().optional(),
  endDate: z.string().regex(DATE_RE).nullable().optional(),
  status: z.enum(TASK_STATUSES).optional(),
  note: z.string().max(2000).optional(),
  baselineStartDate: z.string().regex(DATE_RE).nullable().optional(),
  baselineEndDate: z.string().regex(DATE_RE).nullable().optional(),
  resetBaseline: z.boolean().optional(),
  isDisplaced: z.boolean().optional(),
  dailyOverrides: z.record(z.string().regex(DATE_RE), z.number().min(0).max(24)).optional(),
  sortOrder: z.number().int().optional(),
});

export const SandboxApplySchema = z.object({
  created: z.array(
    CreateTaskSchema.extend({
      clientId: z.string().optional(),
      baselineStartDate: z.string().regex(DATE_RE).nullable().optional(),
      baselineEndDate: z.string().regex(DATE_RE).nullable().optional(),
    })
  ),
  updated: z.array(
    z.object({
      id: z.string().min(1),
      patch: UpdateTaskSchema,
    })
  ),
  deletedIds: z.array(z.string().min(1)),
});

export const UpdateCapacitySchema = z.object({
  hours: z.number().min(0).max(24).nullable(),
  label: z.string().trim().max(32).optional().default(""),
});

export const UpdateSettingsSchema = z.object({
  defaultDailyCapacity: z.number().min(0.5).max(24).optional(),
  workdays: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
  boardTitle: z.string().trim().min(1).max(60).optional(),
  ownerName: z.string().trim().min(1).max(40).optional(),
});

export const CreateSourceSchema = z.object({
  name: z.string().trim().min(1).max(24),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  isInterrupt: z.boolean().optional().default(false),
});

export const UpdateSourceSchema = z.object({
  name: z.string().trim().min(1).max(24).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  sortOrder: z.number().int().optional(),
  isInterrupt: z.boolean().optional(),
});
