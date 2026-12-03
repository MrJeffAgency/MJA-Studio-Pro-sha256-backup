"use client";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Field, Textarea, Select, Input } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { useJobPoll, JobStatus } from "@/components/ui/job";

export default function AnimationStudioPage() {
  const [scenes, setScenes] = useState([{ narration: "Welcome to MJA Studio Pro.", duration: 4, motion: "zoom-in" }]);
  const [aspectRatio, setAspectRatio] = useState("16:9");
  const [jobId, setJobId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const job = useJobPoll(jobId);

  function updateScene(i: number, patch: any) { setScenes((prev) => prev.map((s, idx) => idx === i ? { ...s, ...patch } : s)); }
  function addScene() { setScenes((prev) => [...prev, { narration: "New scene narration.", duration: 4, motion: "pan" }]); }

  async function render() {
    setLoading(true); setError(""); setJobId(null);
    try {
      const res = await fetch("/api/render/animation", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scenes, aspectRatio }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Render failed.");
      setJobId(data.job.id);
    } catch (err) { setError(err instanceof Error ? err.message : "Failed"); }
    finally { setLoading(false); }
  }

  return (
    <div className="space-y-6 max-w-6xl">
      <div><h1 className="text-2xl font-semibold text-white">Animation Studio</h1><p className="text-sm text-muted">Create scene-based animations with narration and motion. Renders via FFmpeg worker.</p></div>
      <div className="grid gap-6 lg:grid-cols-[1fr,1fr]">
        <Card><CardHeader><CardTitle>Scenes</CardTitle><CardDescription>Basic keyframe/scene animation with text and motion.</CardDescription></CardHeader><CardContent className="space-y-4">
          <Field label="Aspect ratio"><Select value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value)}>{["16:9","9:16","1:1"].map(r => <option key={r} value={r}>{r}</option>)}</Select></Field>
          {scenes.map((scene, i) => (
            <div key={i} className="rounded-lg border border-border bg-bg-soft p-3 space-y-3">
              <div className="text-sm font-medium">Scene {i + 1}</div>
              <Field label="Narration / text"><Textarea value={scene.narration} onChange={(e) => updateScene(i, { narration: e.target.value })} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Duration (s)"><Input type="number" min={1} max={20} value={scene.duration} onChange={(e) => updateScene(i, { duration: Number(e.target.value) })} /></Field>
                <Field label="Motion"><Select value={scene.motion} onChange={(e) => updateScene(i, { motion: e.target.value })}><option value="none">None</option><option value="zoom-in">Zoom in</option><option value="zoom-out">Zoom out</option><option value="pan">Pan</option></Select></Field>
              </div>
            </div>
          ))}
          <div className="flex gap-2"><Button type="button" variant="secondary" onClick={addScene}>Add scene</Button><Button onClick={render} loading={loading}>Render animation</Button></div>
          {error ? <p className="text-sm text-danger">{error}</p> : null}
        </CardContent></Card>
        <Card><CardHeader><CardTitle>Preview / export</CardTitle></CardHeader><CardContent>{job ? <JobStatus job={job as any} /> : <p className="text-sm text-muted py-10 text-center">Rendered animation will appear here.</p>}</CardContent></Card>
      </div>
    </div>
  );
}
