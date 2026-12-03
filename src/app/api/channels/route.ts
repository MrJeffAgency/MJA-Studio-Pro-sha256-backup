import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { socialAccounts } from "@/lib/db/schema";
import { requireApiUser } from "@/lib/auth/session";
import { toErrorResponse, ApiError } from "@/lib/api";

export async function GET() {
  try {
    const { user } = await requireApiUser();
    const rows = await db.select({
      id: socialAccounts.id, provider: socialAccounts.provider, name: socialAccounts.name,
      providerAccountId: socialAccounts.providerAccountId, status: socialAccounts.status, createdAt: socialAccounts.createdAt,
    }).from(socialAccounts).where(eq(socialAccounts.userId, user.id)).orderBy(desc(socialAccounts.createdAt));
    return NextResponse.json({ channels: rows });
  } catch (error) { return toErrorResponse(error); }
}
