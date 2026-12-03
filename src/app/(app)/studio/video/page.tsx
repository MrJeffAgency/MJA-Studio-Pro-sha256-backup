"use client";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Field, Textarea, Select, Input } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { useJobPoll, JobStatus } from "@/components/ui/job";

export default function VideoStudioPage() {
  const [prompt, setPrompt] = useState("");
  const [script, setScript] = useState("");
  const [style, setStyle] = useState("cinematic");
  const [aspectRatio, setAspectRatio] = useState("16:9");
  const [durationSeconds, setDurationSeconds] = useState(8);
  const [resolution, setResolution] = useState("720p");
  const [jobId, setJobId] = useState<string | null>(null);
  const [scriptJobId, setScriptJobId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [scriptLoading, setScriptLoading] = useState(false);
  const job = useJobPoll(jobId);
  const scriptJob = useJobPoll(scriptJobId);

  async function generateScript() {
    if (!prompt) return;
    setScriptLoading(true); setError("");
    try {
      const res = await fetch("/api/ai/text", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: `Write a short video script for: ${prompt}. Style: ${style}. Aspect ratio: ${aspectRatio}. Keep it concise and scene-based.` }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Script generation failed.");
      setScriptJobId(data.job.id);
    } catch (err) { setError(err instanceof Error ? err.message : "Failed"); }
    finally { setScriptLoading(false); }
  }

  // When script job completes, populate textarea
  if (scriptJob?.status === "succeeded" && scriptJob.output?.text && !script) {
    setScript(scriptJob.output.text);
  }

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError(""); setJobId(null);
    try {
      const res = await fetch("/api/ai/video", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt, script: script || undefined, style, aspectRatio, durationSeconds, resolution }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to start video generation.");
      setJobId(data.job.id);
    } catch (err) { setError(err instanceof Error ? err.message : "Failed"); }
    finally { setLoading(false); }
  }

  return (
    <div className="space-y-6 max-w-6xl">
      <div><h1 className="text-2xl font-semibold text-white">AI Video Studio</h1><p className="text-sm text-muted">Create video prompts, scripts, and generation jobs. Real video generation requires a configured video provider.</p></div>
      <div className="grid gap-6 lg:grid-cols-[1fr,1fr]">
        <Card><CardHeader><CardTitle>Video project</CardTitle><CardDescription>Describe the video, optionally generate a script, then submit a generation job.</CardDescription></CardHeader><CardContent>
          <form onSubmit={generate} className="space-y-4">
            <Field label="Video idea"><Textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} required placeholder="A product reveal video for a sleek headphones brand..." /></Field>
            <div className="flex gap-2"><Button type="button" variant="secondary" onClick={generateScript} loading={scriptLoading} disabled={!prompt}>Generate script</Button></div>
            <Field label="Script / storyboard"><Textarea value={script} onChange={(e) => setScript(e.target.value)} placeholder="Scene 1: ..." className="min-h-[140px]" /></Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Style"><Input value={style} onChange={(e) => setStyle(e.target.value)} /></Field>
              <Field label="Aspect ratio"><Select value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value)}>{["16:9","9:16","1:1"].map(r => <option key={r} value={r}>{r}</option>)}</Select></Field>
              <Field label="Duration"><Select value={durationSeconds} onChange={(e) => setDurationSeconds(Number(e.target.value))}>{[4,6,8,10,15,30].map(n => <option key={n} value={n}>{n}s</option>)}</Select></Field>
              <Field label="Resolution"><Select value={resolution} onChange={(e) => setResolution(e.target.value)}>{["480p","720p","1080p"].map(r => <option key={r} value={r}>{r}</option>)}</Select></Field>
            </div>
            {error ? <p className="text-sm text-danger">{error}</p> : null}
            <Button type="submit" loading={loading} className="w-full">Generate video</Button>
          </form>
        </CardContent></Card>
        <Card><CardHeader><CardTitle>Output</CardTitle><CardDescription>Job status and preview.</CardDescription></CardHeader><CardContent>
          {scriptJobId && !jobId ? <div className="mb-4"><p className="text-xs text-muted mb-2">Script job</p><JobStatus job={scriptJob as any} /></div> : null}
          {job ? <JobStatus job={job as any} /> : <p className="text-sm text-muted py-10 text-center">Video output will appear here.</p>}
        </CardContent></Card>
      </div>
    </div>
  );
}
