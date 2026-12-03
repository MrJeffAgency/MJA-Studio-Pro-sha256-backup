"use client";
import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { useJobPoll, JobStatus } from "@/components/ui/job";

type Clip = { assetId: string; name: string; kind: "video" | "image"; start: number; end: number; transition: "none" | "fade" };
type Overlay = { text: string; start: number; end: number; position: "top" | "center" | "bottom"; fontSize: number; color: string };

export default function EditorPage() {
  const [assets, setAssets] = useState<any[]>([]);
  const [clips, setClips] = useState<Clip[]>([]);
  const [overlays, setOverlays] = useState<Overlay[]>([]);
  const [aspectRatio, setAspectRatio] = useState("16:9");
  const [quality, setQuality] = useState("720p");
  const [jobId, setJobId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const job = useJobPoll(jobId);

  useEffect(() => { fetch("/api/assets").then(r => r.json()).then(d => setAssets((d.assets || []).filter((a: any) => ["video","image","audio"].includes(a.kind)))).catch(() => {}); }, []);

  function addClip(asset: any) {
    setClips((p) => [...p, { assetId: asset.id, name: asset.name, kind: asset.kind === "image" ? "image" : "video", start: 0, end: asset.kind === "image" ? 4 : 10, transition: "fade" }]);
  }
  function updateClip(i: number, patch: Partial<Clip>) { setClips((p) => p.map((c, idx) => idx === i ? { ...c, ...patch } : c)); }
  function removeClip(i: number) { setClips((p) => p.filter((_, idx) => idx !== i)); }
  function moveClip(i: number, dir: -1 | 1) { setClips((p) => { const n=[...p]; const j=i+dir; if(j<0||j>=n.length) return p; [n[i],n[j]]=[n[j],n[i]]; return n; }); }
  function addOverlay() { setOverlays((p) => [...p, { text: "New caption", start: 0, end: 3, position: "bottom", fontSize: 42, color: "#ffffff" }]); }

  async function exportTimeline() {
    setError(""); setJobId(null);
    try {
      const timeline = { clips, overlays, audio: [] };
      const res = await fetch("/api/render/edit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ timeline, aspectRatio, quality }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Export failed");
      setJobId(data.job.id);
    } catch (err) { setError(err instanceof Error ? err.message : "Failed"); }
  }

  return (
    <div className="space-y-6 max-w-7xl">
      <div><h1 className="text-2xl font-semibold text-white">AI Video Editor</h1><p className="text-sm text-muted">Build a timeline from assets, add captions, and export via FFmpeg worker. This is a functional timeline editor; advanced NLE effects are limited.</p></div>
      <div className="grid gap-6 xl:grid-cols-[320px,1fr]">
        <Card><CardHeader><CardTitle>Assets</CardTitle><CardDescription>Click to add to timeline.</CardDescription></CardHeader><CardContent className="space-y-2 max-h-[420px] overflow-auto">
          {assets.length === 0 ? <p className="text-sm text-muted">No assets found. Upload in Projects & Assets.</p> : assets.map(a => (
            <button key={a.id} onClick={() => addClip(a)} className="w-full text-left rounded-lg border border-border bg-bg-soft px-3 py-2 hover:bg-panel-2">
              <div className="text-sm font-medium truncate">{a.name}</div><div className="text-xs text-muted capitalize">{a.kind}</div>
            </button>
          ))}
        </CardContent></Card>
        <div className="space-y-6">
          <Card><CardHeader><CardTitle>Timeline</CardTitle><CardDescription>Reorder, trim, and set transitions. Export renders a real MP4.</CardDescription></CardHeader><CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-4 max-w-md">
              <Field label="Aspect ratio"><Select value={aspectRatio} onChange={e => setAspectRatio(e.target.value)}>{["16:9","9:16","1:1"].map(r=><option key={r} value={r}>{r}</option>)}</Select></Field>
              <Field label="Quality"><Select value={quality} onChange={e => setQuality(e.target.value)}>{["480p","720p","1080p"].map(r=><option key={r} value={r}>{r}</option>)}</Select></Field>
            </div>
            {clips.length === 0 ? <p className="text-sm text-muted py-6 text-center border border-dashed border-border rounded-lg">Add clips from assets.</p> : clips.map((clip, i) => (
              <div key={i} className="rounded-lg border border-border bg-bg-soft p-3 space-y-2">
                <div className="flex items-center justify-between gap-2"><div className="text-sm font-medium truncate">{i+1}. {clip.name}</div><div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => moveClip(i,-1)}>↑</Button><Button size="sm" variant="ghost" onClick={() => moveClip(i,1)}>↓</Button><Button size="sm" variant="ghost" onClick={() => removeClip(i)}>Remove</Button></div></div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  <Field label="Start"><Input type="number" step="0.1" value={clip.start} onChange={e => updateClip(i,{start:Number(e.target.value)})} /></Field>
                  <Field label="End"><Input type="number" step="0.1" value={clip.end} onChange={e => updateClip(i,{end:Number(e.target.value)})} /></Field>
                  <Field label="Transition"><Select value={clip.transition} onChange={e => updateClip(i,{transition:e.target.value as any})}><option value="none">None</option><option value="fade">Fade</option></Select></Field>
                  <div className="text-xs text-muted self-end pb-2 capitalize">{clip.kind}</div>
                </div>
              </div>
            ))}
            <div className="flex gap-2"><Button variant="secondary" onClick={addOverlay}>Add caption</Button><Button onClick={exportTimeline} disabled={clips.length===0}>Export video</Button></div>
          </CardContent></Card>
          <Card><CardHeader><CardTitle>Captions / overlays</CardTitle></CardHeader><CardContent className="space-y-3">
            {overlays.length === 0 ? <p className="text-sm text-muted">No overlays.</p> : overlays.map((o, i) => (
              <div key={i} className="rounded-lg border border-border bg-bg-soft p-3 space-y-2">
                <Field label="Text"><Input value={o.text} onChange={e => { const n=[...overlays]; n[i]={...n[i], text:e.target.value}; setOverlays(n); }} /></Field>
                <div className="grid grid-cols-3 gap-2">
                  <Field label="Start"><Input type="number" step="0.1" value={o.start} onChange={e => { const n=[...overlays]; n[i]={...n[i], start:Number(e.target.value)}; setOverlays(n); }} /></Field>
                  <Field label="End"><Input type="number" step="0.1" value={o.end} onChange={e => { const n=[...overlays]; n[i]={...n[i], end:Number(e.target.value)}; setOverlays(n); }} /></Field>
                  <Field label="Position"><Select value={o.position} onChange={e => { const n=[...overlays]; n[i]={...n[i], position:e.target.value as any}; setOverlays(n); }}><option value="bottom">Bottom</option><option value="center">Center</option><option value="top">Top</option></Select></Field>
                </div>
              </div>
            ))}
            {error ? <p className="text-sm text-danger">{error}</p> : null}
            {job ? <JobStatus job={job as any} /> : null}
          </CardContent></Card>
        </div>
      </div>
    </div>
  );
}
