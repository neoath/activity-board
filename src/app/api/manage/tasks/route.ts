import { NextRequest, NextResponse } from "next/server";
import { createTaskRecord, getDb } from "@/lib/db";
import { CreateTaskSchema } from "@/lib/types";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = CreateTaskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "参数校验失败", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { startDate, endDate } = parsed.data;
    if (startDate && endDate && startDate > endDate) {
      return NextResponse.json(
        { error: "开始日期不能晚于结束日期" },
        { status: 400 }
      );
    }

    const db = getDb();
    const task = createTaskRecord(db, parsed.data);
    return NextResponse.json({ task }, { status: 201 });
  } catch (err) {
    console.error("POST /api/manage/tasks error:", err);
    return NextResponse.json({ error: "创建任务失败" }, { status: 500 });
  }
}
