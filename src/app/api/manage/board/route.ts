import { NextResponse } from "next/server";
import { connection } from "next/server";
import { getBoardPayload } from "@/lib/db";

export async function GET() {
  await connection();
  const payload = getBoardPayload("manage");
  return NextResponse.json(payload, {
    headers: { "Cache-Control": "no-store" },
  });
}
