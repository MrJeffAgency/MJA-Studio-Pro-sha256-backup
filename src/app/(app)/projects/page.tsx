"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Badge, statusVariant } from "@/components/ui/badge";
import { formatRelative, formatBytes } from "@/lib/utils";

export default function ProjectsPage() {
  const [projects, setProjects] = useState<any[]>([]);
  const [assets, setAssets] = useState<any[]>([]);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("video");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [p, a] = await Promise.all([fetch("/api/projects").then(r=>r.json()), fetch("/api/assets").then(r=>r.json())]);
        setProjects(p.projects || []); setAssets(a.assets || []);
      } catch {}
    })();
  }, []);
  async function load() {
    const [p, a] = await Promise.all([fetch("/api/projects").then(r=>r.json()), fetch("/api/assets").then(r=>r.json())]);
    setProjects(p.projects || []); setAssets(a.assets || []);
  }

  async function createProject(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const res = await fetch("/api/projects", { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ title, kind }) });
      const data = await res.json(); if (!res.ok) throw new Error(data.error || "Failed"); setTitle(""); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Failed"); } finally { setBusy(false); }
  }

  async function uploadAsset(e: React.FormEvent) {
    e.preventDefault(); if (!file) return; setBusy(true); setError("");
    try {
      const fd = new FormData(); fd.append("file", file);
      const res = await fetch("/api/assets", { method: "POST", body: fd });
      const data = await res.json(); if (!res.ok) throw new Error(data.error || "Upload failed"); setFile(null); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Failed"); } finally { setBusy(false); }
  }

  async function deleteProject(id: string) { await fetch(`/api/projects/${id}`, { method: "DELETE" }); load(); }
  async function deleteAsset(id: string) { await fetch(`/api/assets/${id}`, { method: "DELETE" }); load(); }

  return (
    <div className="space-y-6 max-w-7xl">
      <div><h1 className="text-2xl font-semibold text-white">Projects & Assets</h1><p className="text-sm text-muted">Manage projects and reusable media assets.</p></div>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Create project</CardTitle></CardHeader><CardContent><form onSubmit={createProject} className="space-y-4">
          <Field label="Title"><Input value={title} onChange={e=>setTitle(e.target.value)} required /></Field>
          <Field label="Kind"><Select value={kind} onChange={e=>setKind(e.target.value)}>{["video","music","image","animation","story","editor","clipper"].map(k=><option key={k} value={k}>{k}</option>)}</Select></Field>
          <Button type="submit" loading={busy}>Create</Button>
        </form></CardContent></Card>
        <Card><CardHeader><CardTitle>Upload asset</CardTitle></CardHeader><CardContent><form onSubmit={uploadAsset} className="space-y-4">
          <Field label="File"><Input type="file" onChange={e=>setFile(e.target.files?.[0] || null)} accept="video/*,audio/*,image/*" /></Field>
          <Button type="submit" loading={busy} disabled={!file}>Upload</Button>
        </form></CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>Projects</CardTitle></CardHeader><CardContent className="space-y-2">
        {projects.length === 0 ? <p className="text-sm text-muted">No projects yet.</p> : projects.map(p => (
          <div key={p.id} className="flex items-center justify-between rounded-lg border border-border bg-bg-soft px-4 py-3 gap-3">
            <div className="min-w-0"><div className="font-medium truncate">{p.title}</div><div className="text-xs text-muted capitalize">{p.kind} · {formatRelative(p.updatedAt)}</div></div>
            <div className="flex items-center gap-2"><Badge variant={statusVariant(p.status)}>{p.status}</Badge><Button size="sm" variant="ghost" onClick={() => deleteProject(p.id)}>Delete</Button></div>
          </div>
        ))}
      </CardContent></Card>
      <Card><CardHeader><CardTitle>Assets</CardTitle></CardHeader><CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {assets.length === 0 ? <p className="text-sm text-muted">No assets yet.</p> : assets.map(a => (
          <div key={a.id} className="rounded-lg border border-border bg-bg-soft p-3 space-y-2">
            {a.kind === "image" ? <img src={a.url} alt={a.name} className="h-36 w-full rounded object-cover" /> : null}
            {a.kind === "video" ? <video src={a.url} className="h-36 w-full rounded object-cover" controls /> : null}
            {a.kind === "audio" ? <audio src={a.url} controls className="w-full" /> : null}
            <div className="text-sm font-medium truncate">{a.name}</div>
            <div className="text-xs text-muted capitalize">{a.kind} · {formatBytes(a.size)}</div>
            <div className="flex gap-2"><a href={a.url} download className="text-xs text-accent hover:underline">Download</a><button onClick={() => deleteAsset(a.id)} className="text-xs text-danger hover:underline">Delete</button></div>
          </div>
        ))}
      </CardContent></Card>
    </div>
  );
}
