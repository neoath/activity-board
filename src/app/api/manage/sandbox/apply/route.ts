import { NextRequest, NextResponse } from "next/server";
import {
  createTaskRecord,
  getBoardPayload,
  getDb,
  updateTaskRecord,
} from "@/lib/db";
import { SandboxApplySchema } from "@/lib/types";

export async function POST(request: NextRequest) {
  const db = getDb();
  try {
    const body = await request.json();
    const parsed = SandboxApplySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "沙盒变更参数无效", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    db.exec("BEGIN IMMEDIATE");
    try {
      for (const delId of parsed.data.deletedIds) {
        db.prepare("DELETE FROM tasks WHERE id = ?").run(delId);
      }
      for (const item of parsed.data.updated) {
        updateTaskRecord(db, item.id, item.patch);
      }
      for (const item of parsed.data.created) {
        createTaskRecord(db, item);
      }
      db.exec("COMMIT");
    } catch (innerErr) {
      db.exec("ROLLBACK");
      throw innerErr;
    }

    return NextResponse.json(getBoardPayload("manage"));
  } catch (err) {
    console.error("POST /api/manage/sandbox/apply error:", err);
    return NextResponse.json({ error: "应用沙盒变更失败" }, { status: 500 });
  }
}
