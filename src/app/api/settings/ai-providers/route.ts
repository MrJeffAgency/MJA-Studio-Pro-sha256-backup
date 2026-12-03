import { eq, and } from "drizzle-orm";
import { db } from "@/lib/db";
import { userAiProviders } from "@/lib/db/schema";
import { getSessionUser } from "@/lib/auth/session";
import { ok, parseJson, toErrorResponse } from "@/lib/api";
import { encryptSecret } from "@/lib/crypto";
import { z } from "zod";

const upsertSchema = z.object({
  kind: z.enum(["google_gemini", "github_models", "openai_compatible"]),
  label: z.string().trim().min(1).max(80).optional(),
  apiKey: z.string().trim().min(1).max(4000),
  baseUrl: z.string().trim().url().max(500).optional().nullable(),
  textModel: z.string().trim().max(200).optional().nullable(),
  isDefault: z.boolean().optional(),
});

const KIND_LABELS: Record<string, string> = {
  google_gemini: "Google Gemini",
  github_models: "GitHub Models",
  openai_compatible: "OpenAI Compatible",
};

export async function GET() {
  try {
    const session = await getSessionUser();
    if (!session) return ok({ providers: [] }, { status: 401 });
    const rows = await db.select().from(userAiProviders).where(eq(userAiProviders.userId, session.user.id));
    return ok({
      providers: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        label: r.label,
        baseUrl: r.baseUrl,
        textModel: r.textModel,
        isDefault: r.isDefault,
        hasKey: Boolean(r.apiKeyEnc),
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })),
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const session = await getSessionUser();
    if (!session) return ok({ error: "Unauthorized" }, { status: 401 });
    const input = await parseJson(req, upsertSchema);
    const label = input.label || KIND_LABELS[input.kind] || input.kind;
    const apiKeyEnc = encryptSecret(input.apiKey);
    const [existing] = await db
      .select({ id: userAiProviders.id })
      .from(userAiProviders)
      .where(and(eq(userAiProviders.userId, session.user.id), eq(userAiProviders.kind, input.kind)))
      .limit(1);

    if (input.isDefault) {
      await db.update(userAiProviders).set({ isDefault: false, updatedAt: new Date() }).where(eq(userAiProviders.userId, session.user.id));
    }

    if (existing) {
      const [row] = await db
        .update(userAiProviders)
        .set({
          label,
          apiKeyEnc,
          baseUrl: input.baseUrl ?? null,
          textModel: input.textModel ?? null,
          isDefault: input.isDefault ?? false,
          updatedAt: new Date(),
        })
        .where(eq(userAiProviders.id, existing.id))
        .returning();
      return ok({ provider: { id: row!.id, kind: row!.kind, label: row!.label, isDefault: row!.isDefault } });
    }

    const [row] = await db
      .insert(userAiProviders)
      .values({
        userId: session.user.id,
        kind: input.kind,
        label,
        apiKeyEnc,
        baseUrl: input.baseUrl ?? null,
        textModel: input.textModel ?? null,
        isDefault: input.isDefault ?? false,
      })
      .returning();
    return ok({ provider: { id: row!.id, kind: row!.kind, label: row!.label, isDefault: row!.isDefault } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
