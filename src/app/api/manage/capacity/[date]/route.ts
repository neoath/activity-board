import { NextRequest, NextResponse } from "next/server";
import { getDb, listDayCapacities } from "@/lib/db";
import { UpdateCapacitySchema } from "@/lib/types";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ date: string }> }
) {
  try {
    const { date } = await context.params;
    if (!DATE_RE.test(date)) {
      return NextResponse.json({ error: "日期格式无效" }, { status: 400 });
    }

    const body = await request.json();
    const parsed = UpdateCapacitySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "参数校验失败", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const db = getDb();
    if (parsed.data.hours === null) {
      db.prepare("DELETE FROM day_capacities WHERE date = ?").run(date);
    } else {
      db.prepare(
        "INSERT OR REPLACE INTO day_capacities (date, hours, label) VALUES (?, ?, ?)"
      ).run(date, parsed.data.hours, parsed.data.label ?? "");
    }

    return NextResponse.json({ dayCapacities: listDayCapacities(db) });
  } catch (err) {
    console.error("PUT /api/manage/capacity/[date] error:", err);
    return NextResponse.json({ error: "更新单日容量失败" }, { status: 500 });
  }
}
