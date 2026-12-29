import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { getDb, listSources } from "@/lib/db";
import { CreateSourceSchema } from "@/lib/types";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = CreateSourceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "参数校验失败", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const db = getDb();
    const maxRow = db
      .prepare("SELECT COALESCE(MAX(sort_order), -1) as max_order FROM sources")
      .get() as { max_order: number };
    const id = `src_${crypto.randomUUID().slice(0, 8)}`;

    db.prepare(
      "INSERT INTO sources (id, name, color, sort_order, is_interrupt) VALUES (?, ?, ?, ?, ?)"
    ).run(
      id,
      parsed.data.name,
      parsed.data.color,
      Number(maxRow?.max_order ?? -1) + 1,
      parsed.data.isInterrupt ? 1 : 0
    );

    return NextResponse.json(
      { id, sources: listSources(db) },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/manage/sources error:", err);
    return NextResponse.json({ error: "创建来源失败" }, { status: 500 });
  }
}
