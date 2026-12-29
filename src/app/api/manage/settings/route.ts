import { NextRequest, NextResponse } from "next/server";
import { getDb, getSettings } from "@/lib/db";
import { UpdateSettingsSchema } from "@/lib/types";

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = UpdateSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "参数校验失败", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const db = getDb();
    const upsert = db.prepare(
      "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)"
    );

    if (parsed.data.defaultDailyCapacity !== undefined) {
      upsert.run("defaultDailyCapacity", String(parsed.data.defaultDailyCapacity));
    }
    if (parsed.data.workdays !== undefined) {
      upsert.run("workdays", JSON.stringify(parsed.data.workdays));
    }
    if (parsed.data.boardTitle !== undefined) {
      upsert.run("boardTitle", parsed.data.boardTitle);
    }
    if (parsed.data.ownerName !== undefined) {
      upsert.run("ownerName", parsed.data.ownerName);
    }

    return NextResponse.json({ settings: getSettings(db) });
  } catch (err) {
    console.error("PATCH /api/manage/settings error:", err);
    return NextResponse.json({ error: "更新设置失败" }, { status: 500 });
  }
}
