import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sql } from "drizzle-orm";

export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return NextResponse.json({ ok: true, service: "mja-studio-pro", db: "ok" });
  } catch (error) {
    return NextResponse.json(
      { ok: false, db: "error", error: error instanceof Error ? error.message : "unknown" },
      { status: 503 },
    );
  }
}
