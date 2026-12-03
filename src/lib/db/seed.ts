import { db } from "@/lib/db";
import { plans, adminSettings } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

export async function seed() {
  const defaults = [
    {
      id: "free",
      name: "Free",
      description: "Explore MJA Studio Pro with starter credits.",
      priceCents: 0,
      currency: "USD",
      interval: "month",
      monthlyCredits: 50,
      features: ["50 starter credits", "All creative studios", "1 automation", "Community support"],
      isActive: true,
      isDefault: true,
      sortOrder: 0,
    },
    {
      id: "creator",
      name: "Creator",
      description: "For regular creators publishing content.",
      priceCents: 1900,
      currency: "USD",
      interval: "month",
      monthlyCredits: 500,
      features: ["500 monthly credits", "All studios & editor", "5 automations", "YouTube publishing", "Priority queue"],
      isActive: true,
      isDefault: false,
      sortOrder: 1,
    },
    {
      id: "studio",
      name: "Studio",
      description: "High-volume production for teams and power users.",
      priceCents: 4900,
      currency: "USD",
      interval: "month",
      monthlyCredits: 2000,
      features: ["2000 monthly credits", "Unlimited automations", "Advanced exports", "Priority support", "Admin reporting"],
      isActive: true,
      isDefault: false,
      sortOrder: 2,
    },
  ] as const;

  for (const plan of defaults) {
    const [existing] = await db.select().from(plans).where(eq(plans.id, plan.id)).limit(1);
    if (!existing) {
      await db.insert(plans).values({ ...plan, features: [...plan.features] });
    }
  }

  const [setting] = await db.select().from(adminSettings).where(eq(adminSettings.key, "app")).limit(1);
  if (!setting) {
    await db.insert(adminSettings).values({
      key: "app",
      value: { name: "MJA Studio Pro", initializedAt: new Date().toISOString() },
    });
  }
}
