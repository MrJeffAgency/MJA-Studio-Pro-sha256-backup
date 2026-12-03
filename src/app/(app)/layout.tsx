import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { AppShell } from "@/components/app-shell";
import { db } from "@/lib/db";
import { subscriptions, plans } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSessionUser();
  if (!session) redirect("/login");
  const { user } = session;
  const [sub] = await db
    .select({ credits: subscriptions.creditsBalance, planName: plans.name, planId: subscriptions.planId })
    .from(subscriptions)
    .leftJoin(plans, eq(subscriptions.planId, plans.id))
    .where(eq(subscriptions.userId, user.id))
    .limit(1);

  return (
    <AppShell
      user={{
        name: user.name,
        email: user.email,
        role: user.role,
        credits: sub?.credits ?? 0,
        planName: sub?.planName ?? "Free",
      }}
    >
      {children}
    </AppShell>
  );
}
