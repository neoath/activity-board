import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { getBoardPayload, getShareToken } from "@/lib/db";

export async function GET(request: NextRequest) {
  await connection();
  const requiredToken = getShareToken();
  if (requiredToken) {
    const provided =
      request.nextUrl.searchParams.get("token")?.trim() ||
      request.headers.get("x-share-token")?.trim() ||
      "";
    if (provided !== requiredToken) {
      return NextResponse.json(
        { error: "分享令牌无效或缺失" },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  const payload = getBoardPayload("public");
  return NextResponse.json(payload, {
    headers: { "Cache-Control": "no-store" },
  });
}
