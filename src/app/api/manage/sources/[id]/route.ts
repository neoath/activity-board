import { NextRequest, NextResponse } from "next/server";
import { getDb, listSources } from "@/lib/db";
import { UpdateSourceSchema } from "@/lib/types";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = UpdateSourceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "参数校验失败", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const db = getDb();
    const existing = db
      .prepare("SELECT * FROM sources WHERE id = ?")
      .get(id) as
      | {
          id: string;
          name: string;
          color: string;
          sort_order: number;
          is_interrupt: number;
        }
      | undefined;

    if (!existing) {
      return NextResponse.json({ error: "来源不存在" }, { status: 404 });
    }

    db.prepare(
      "UPDATE sources SET name = ?, color = ?, sort_order = ?, is_interrupt = ? WHERE id = ?"
    ).run(
      parsed.data.name ?? existing.name,
      parsed.data.color ?? existing.color,
      parsed.data.sortOrder ?? existing.sort_order,
      parsed.data.isInterrupt !== undefined
        ? parsed.data.isInterrupt
          ? 1
          : 0
        : existing.is_interrupt,
      id
    );

    return NextResponse.json({ sources: listSources(db) });
  } catch (err) {
    console.error("PATCH /api/manage/sources/[id] error:", err);
    return NextResponse.json({ error: "更新来源失败" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const db = getDb();
    const allSources = listSources(db);
    if (allSources.length <= 1) {
      return NextResponse.json(
        { error: "至少需要保留一个任务来源" },
        { status: 400 }
      );
    }

    const taskCountRow = db
      .prepare("SELECT COUNT(*) as cnt FROM tasks WHERE source_id = ?")
      .get(id) as { cnt: number };
    if (Number(taskCountRow?.cnt ?? 0) > 0) {
      return NextResponse.json(
        { error: "该来源下仍有任务，请先将任务迁移到其他来源后再删除" },
        { status: 409 }
      );
    }

    const res = db.prepare("DELETE FROM sources WHERE id = ?").run(id);
    if (Number(res.changes) === 0) {
      return NextResponse.json({ error: "来源不存在" }, { status: 404 });
    }
    return NextResponse.json({ sources: listSources(db) });
  } catch (err) {
    console.error("DELETE /api/manage/sources/[id] error:", err);
    return NextResponse.json({ error: "删除来源失败" }, { status: 500 });
  }
}
