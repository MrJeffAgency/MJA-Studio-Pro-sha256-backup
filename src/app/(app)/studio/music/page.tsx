"use client";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Field, Textarea, Select, Input } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { useJobPoll, JobStatus } from "@/components/ui/job";

export default function MusicStudioPage() {
  const [prompt, setPrompt] = useState("");
  const [lyrics, setLyrics] = useState("");
  const [style, setStyle] = useState("");
  const [mood, setMood] = useState("");
  const [durationSeconds, setDurationSeconds] = useState(30);
  const [instrumental, setInstrumental] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const job = useJobPoll(jobId);

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError(""); setJobId(null);
    try {
      const res = await fetch("/api/ai/music", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt, lyrics: lyrics || undefined, style: style || undefined, mood: mood || undefined, durationSeconds, instrumental }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to start generation.");
      setJobId(data.job.id);
    } catch (err) { setError(err instanceof Error ? err.message : "Failed"); }
    finally { setLoading(false); }
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div><h1 className="text-2xl font-semibold text-white">AI Music Studio</h1><p className="text-sm text-muted">Generate music tracks from prompts. Requires a configured music provider (Replicate).</p></div>
      <div className="grid gap-6 lg:grid-cols-[1fr,1fr]">
        <Card><CardHeader><CardTitle>Compose</CardTitle><CardDescription>Describe the track you want.</CardDescription></CardHeader><CardContent>
          <form onSubmit={generate} className="space-y-4">
            <Field label="Prompt"><Textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} required placeholder="An uplifting electronic track with warm synths..." /></Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Style"><Input value={style} onChange={(e) => setStyle(e.target.value)} placeholder="Electronic" /></Field>
              <Field label="Mood"><Input value={mood} onChange={(e) => setMood(e.target.value)} placeholder="Uplifting" /></Field>
            </div>
            <Field label="Duration (seconds)"><Select value={durationSeconds} onChange={(e) => setDurationSeconds(Number(e.target.value))}>{[15,30,45,60,90,120].map(n => <option key={n} value={n}>{n}s</option>)}</Select></Field>
            <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={instrumental} onChange={(e) => setInstrumental(e.target.checked)} /> Instrumental only</label>
            {!instrumental ? <Field label="Lyrics (optional)"><Textarea value={lyrics} onChange={(e) => setLyrics(e.target.value)} placeholder="Optional lyrics..." /></Field> : null}
            {error ? <p className="text-sm text-danger">{error}</p> : null}
            <Button type="submit" loading={loading} className="w-full">Generate music</Button>
          </form>
        </CardContent></Card>
        <Card><CardHeader><CardTitle>Result</CardTitle></CardHeader><CardContent>{job ? <JobStatus job={job as any} /> : <p className="text-sm text-muted py-10 text-center">Generated audio will appear here.</p>}</CardContent></Card>
      </div>
    </div>
  );
}
