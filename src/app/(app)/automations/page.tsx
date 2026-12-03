"use client";
import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { Badge, statusVariant } from "@/components/ui/badge";
import { formatRelative } from "@/lib/utils";

export default function AutomationsPage() {
  const [items, setItems] = useState<any[]>([]);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("stories");
  const [instructions, setInstructions] = useState("");
  const [intervalMinutes, setIntervalMinutes] = useState(1440);
  const [requireApproval, setRequireApproval] = useState(true);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    (async () => {
      try { const r = await fetch("/api/automations"); const d = await r.json(); setItems(d.automations || []); } catch {}
    })();
  }, []);
  async function load() { const r = await fetch("/api/automations"); const d = await r.json(); setItems(d.automations || []); }

  async function create(e: React.FormEvent) {
    e.preventDefault(); setLoading(true); setError("");
    try {
      const res = await fetch("/api/automations", { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ name, category, instructions, intervalMinutes, requireApproval }) });
      const d = await res.json(); if (!res.ok) throw new Error(d.error || "Failed"); setName(""); setInstructions(""); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Failed"); } finally { setLoading(false); }
  }

  async function toggle(a: any) {
    await fetch(`/api/automations/${a.id}`, { method: "PATCH", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ status: a.status === "active" ? "paused" : "active" }) });
    load();
  }
  async function remove(id: string) { await fetch(`/api/automations/${id}`, { method: "DELETE" }); load(); }

  return (
    <div className="space-y-6 max-w-6xl">
      <div><h1 className="text-2xl font-semibold text-white">Automations</h1><p className="text-sm text-muted">Schedule recurring content generation. Runs are queued through the background worker.</p></div>
      <div className="grid gap-6 lg:grid-cols-[1fr,1fr]">
        <Card><CardHeader><CardTitle>Create automation</CardTitle></CardHeader><CardContent><form onSubmit={create} className="space-y-4">
          <Field label="Name"><Input value={name} onChange={e=>setName(e.target.value)} required /></Field>
          <Field label="Category"><Select value={category} onChange={e=>setCategory(e.target.value)}>{["stories","cooking","educational","music","news","custom"].map(c=><option key={c} value={c}>{c}</option>)}</Select></Field>
          <Field label="Instructions"><Textarea value={instructions} onChange={e=>setInstructions(e.target.value)} required placeholder="What should be generated each run..." /></Field>
          <Field label="Interval"><Select value={intervalMinutes} onChange={e=>setIntervalMinutes(Number(e.target.value))}><option value={60}>Every hour</option><option value={360}>Every 6 hours</option><option value={1440}>Daily</option><option value={10080}>Weekly</option></Select></Field>
          <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={requireApproval} onChange={e=>setRequireApproval(e.target.checked)} /> Require approval before publishing</label>
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          <Button type="submit" loading={loading}>Create automation</Button>
        </form></CardContent></Card>
        <Card><CardHeader><CardTitle>Your automations</CardTitle></CardHeader><CardContent className="space-y-3">
          {items.length === 0 ? <p className="text-sm text-muted">No automations yet.</p> : items.map(a => (
            <div key={a.id} className="rounded-lg border border-border bg-bg-soft p-3 space-y-2">
              <div className="flex items-center justify-between gap-2"><div><div className="font-medium">{a.name}</div><div className="text-xs text-muted capitalize">{a.category} · every {a.intervalMinutes} min</div></div><Badge variant={statusVariant(a.status)}>{a.status}</Badge></div>
              <div className="text-xs text-muted">Next run: {a.nextRunAt ? formatRelative(a.nextRunAt) : "not scheduled"} · Last: {a.lastRunAt ? formatRelative(a.lastRunAt) : "never"}</div>
              <div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => toggle(a)}>{a.status === "active" ? "Pause" : "Resume"}</Button><Button size="sm" variant="ghost" onClick={() => remove(a.id)}>Delete</Button></div>
            </div>
          ))}
        </CardContent></Card>
      </div>
    </div>
  );
}
