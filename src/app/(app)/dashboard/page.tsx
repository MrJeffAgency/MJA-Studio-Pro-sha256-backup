import { db } from "@/lib/db";
import { projects, assets, generationJobs, automations, socialAccounts } from "@/lib/db/schema";
import { getSessionUser } from "@/lib/auth/session";
import { eq, desc, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Clapperboard, Music2, ImageIcon, FolderOpen, Zap, Share2, Plus, ArrowRight } from "lucide-react";
import { Badge, statusVariant } from "@/components/ui/badge";
import { formatRelative } from "@/lib/utils";

export default async function DashboardPage() {
  const session = await getSessionUser();
  if (!session) redirect("/login");
  const userId = session.user.id;

  const [[projectCount], [assetCount], [jobCount], [autoCount], [channelCount], recentProjects, recentJobs] = await Promise.all([
    db.select({ c: sql<number>`count(*)::int` }).from(projects).where(eq(projects.userId, userId)),
    db.select({ c: sql<number>`count(*)::int` }).from(assets).where(eq(assets.userId, userId)),
    db.select({ c: sql<number>`count(*)::int` }).from(generationJobs).where(eq(generationJobs.userId, userId)),
    db.select({ c: sql<number>`count(*)::int` }).from(automations).where(eq(automations.userId, userId)),
    db.select({ c: sql<number>`count(*)::int` }).from(socialAccounts).where(eq(socialAccounts.userId, userId)),
    db.select().from(projects).where(eq(projects.userId, userId)).orderBy(desc(projects.updatedAt)).limit(5),
    db.select().from(generationJobs).where(eq(generationJobs.userId, userId)).orderBy(desc(generationJobs.createdAt)).limit(6),
  ]);

  const stats = [
    { label: "Projects", value: projectCount?.c ?? 0, icon: FolderOpen, href: "/projects" },
    { label: "Assets", value: assetCount?.c ?? 0, icon: ImageIcon, href: "/projects" },
    { label: "Jobs", value: jobCount?.c ?? 0, icon: Clapperboard, href: "/projects" },
    { label: "Automations", value: autoCount?.c ?? 0, icon: Zap, href: "/automations" },
    { label: "Channels", value: channelCount?.c ?? 0, icon: Share2, href: "/channels" },
  ];

  const quick = [
    { href: "/studio/video", label: "New Video", icon: Clapperboard, color: "text-violet-400" },
    { href: "/studio/music", label: "New Music", icon: Music2, color: "text-cyan-400" },
    { href: "/studio/image", label: "New Image", icon: ImageIcon, color: "text-emerald-400" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-white">Dashboard</h1>
          <p className="text-sm text-muted">Welcome back, {session.user.name}. Your studio is ready.</p>
        </div>
        <div className="flex gap-2">
          {quick.map((q) => (
            <Link key={q.href} href={q.href} className="inline-flex items-center gap-2 rounded-lg border border-border bg-panel px-3 py-2 text-sm hover:bg-panel-2">
              <q.icon className={`h-4 w-4 ${q.color}`} /> {q.label}
            </Link>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {stats.map((s) => (
          <Link key={s.label} href={s.href}>
            <Card className="hover:border-border-strong transition-colors">
              <CardContent className="flex items-center gap-4 p-5">
                <div className="rounded-lg bg-accent/10 p-2.5 text-accent"><s.icon className="h-5 w-5" /></div>
                <div><div className="text-2xl font-semibold text-white">{s.value}</div><div className="text-sm text-muted">{s.label}</div></div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recent projects</CardTitle>
            <Link href="/projects" className="text-sm text-accent hover:underline inline-flex items-center gap-1">All projects <ArrowRight className="h-3.5 w-3.5" /></Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {recentProjects.length === 0 ? <p className="text-sm text-muted py-6 text-center">No projects yet. Create one from a studio.</p> :
              recentProjects.map((p) => (
                <Link key={p.id} href={`/projects/${p.id}`} className="flex items-center justify-between rounded-lg border border-border bg-bg-soft px-4 py-3 hover:bg-panel-2">
                  <div className="min-w-0"><div className="truncate text-sm font-medium text-text">{p.title}</div><div className="text-xs text-muted capitalize">{p.kind} · {formatRelative(p.updatedAt)}</div></div>
                  <Badge variant={statusVariant(p.status)}>{p.status}</Badge>
                </Link>
              ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Recent jobs</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {recentJobs.length === 0 ? <p className="text-sm text-muted py-6 text-center">No generation jobs yet.</p> :
              recentJobs.map((j) => (
                <div key={j.id} className="flex items-center justify-between rounded-lg border border-border bg-bg-soft px-4 py-3">
                  <div className="min-w-0"><div className="truncate text-sm font-medium text-text capitalize">{j.kind.replace(/_/g, " ")}</div><div className="text-xs text-muted">{formatRelative(j.createdAt)}{j.error ? ` · ${j.error.slice(0, 60)}` : ""}</div></div>
                  <div className="flex items-center gap-2"><span className="text-xs text-muted">{j.progress}%</span><Badge variant={statusVariant(j.status)}>{j.status}</Badge></div>
                </div>
              ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
