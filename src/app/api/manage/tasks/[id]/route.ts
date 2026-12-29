import { NextRequest, NextResponse } from "next/server";
import { getDb, updateTaskRecord } from "@/lib/db";
import { UpdateTaskSchema } from "@/lib/types";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = UpdateTaskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "参数校验失败", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    if (
      parsed.data.startDate &&
      parsed.data.endDate &&
      parsed.data.startDate > parsed.data.endDate
    ) {
      return NextResponse.json(
        { error: "开始日期不能晚于结束日期" },
        { status: 400 }
      );
    }

    const db = getDb();
    const task = updateTaskRecord(db, id, parsed.data);
    if (!task) {
      return NextResponse.json({ error: "任务不存在" }, { status: 404 });
    }
    return NextResponse.json({ task });
  } catch (err) {
    console.error("PATCH /api/manage/tasks/[id] error:", err);
    return NextResponse.json({ error: "更新任务失败" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const db = getDb();
    const res = db.prepare("DELETE FROM tasks WHERE id = ?").run(id);
    if (Number(res.changes) === 0) {
      return NextResponse.json({ error: "任务不存在" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/manage/tasks/[id] error:", err);
    return NextResponse.json({ error: "删除任务失败" }, { status: 500 });
  }
}
