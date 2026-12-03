import { db } from "@/lib/db";
import { users, generationJobs } from "@/lib/db/schema";
import { getSessionUser } from "@/lib/auth/session";
import { redirect } from "next/navigation";
import { sql, eq } from "drizzle-orm";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default async function AdminPage() {
  const session = await getSessionUser();
  if (!session || session.user.role !== "admin") redirect("/dashboard");

  const [userCount] = await db.select({ c: sql<number>`count(*)::int` }).from(users);
  const [jobCount] = await db.select({ c: sql<number>`count(*)::int` }).from(generationJobs);
  const [failedJobs] = await db.select({ c: sql<number>`count(*)::int` }).from(generationJobs).where(eq(generationJobs.status, "failed"));
  const recentJobs = await db.select().from(generationJobs).orderBy(sql`${generationJobs.createdAt} desc`).limit(10);

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold text-white">Admin</h1><p className="text-sm text-muted">Operational overview. Extend this page for user/provider management as needed.</p></div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Card><CardContent className="p-5"><div className="text-2xl font-semibold">{userCount?.c ?? 0}</div><div className="text-sm text-muted">Users</div></CardContent></Card>
        <Card><CardContent className="p-5"><div className="text-2xl font-semibold">{jobCount?.c ?? 0}</div><div className="text-sm text-muted">Jobs</div></CardContent></Card>
        <Card><CardContent className="p-5"><div className="text-2xl font-semibold">{failedJobs?.c ?? 0}</div><div className="text-sm text-muted">Failed jobs</div></CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>Recent jobs</CardTitle></CardHeader><CardContent className="space-y-2">{recentJobs.map(j => (<div key={j.id} className="rounded border border-border p-2 text-sm flex justify-between"><span>{j.kind} · {j.status}</span><span className="text-muted">{j.progress}%</span></div>))}</CardContent></Card>
    </div>
  );
}
