"use client";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Field, Textarea, Select, Input } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { useJobPoll, JobStatus } from "@/components/ui/job";

export default function StoryStudioPage() {
  const [prompt, setPrompt] = useState("");
  const [genre, setGenre] = useState("adventure");
  const [duration, setDuration] = useState("60");
  const [jobId, setJobId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const job = useJobPoll(jobId);

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError(""); setJobId(null);
    try {
      const fullPrompt = `Create a structured story for a ${duration}-second video. Genre: ${genre}. Idea: ${prompt}. Return JSON with: title, synopsis, narration, scenes (array of {heading, visualPrompt, narration, durationSeconds}).`;
      const res = await fetch("/api/ai/text", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: fullPrompt, jsonMode: true, maxTokens: 3000 }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed.");
      setJobId(data.job.id);
    } catch (err) { setError(err instanceof Error ? err.message : "Failed"); }
    finally { setLoading(false); }
  }

  let story: any = null;
  try { if (job?.output?.text) story = JSON.parse(job.output.text); } catch {}

  return (
    <div className="space-y-6 max-w-6xl">
      <div><h1 className="text-2xl font-semibold text-white">Story Studio</h1><p className="text-sm text-muted">Generate structured stories, scenes, narration, and visual prompts.</p></div>
      <div className="grid gap-6 lg:grid-cols-[1fr,1fr]">
        <Card><CardHeader><CardTitle>Story brief</CardTitle></CardHeader><CardContent>
          <form onSubmit={generate} className="space-y-4">
            <Field label="Story idea"><Textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} required placeholder="A curious robot discovers a hidden garden..." /></Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Genre"><Select value={genre} onChange={(e) => setGenre(e.target.value)}>{["adventure","comedy","drama","sci-fi","fantasy","educational","documentary"].map(g => <option key={g} value={g}>{g}</option>)}</Select></Field>
              <Field label="Target length"><Select value={duration} onChange={(e) => setDuration(e.target.value)}>{["30","60","90","120"].map(d => <option key={d} value={d}>{d}s</option>)}</Select></Field>
            </div>
            {error ? <p className="text-sm text-danger">{error}</p> : null}
            <Button type="submit" loading={loading} className="w-full">Generate story</Button>
          </form>
        </CardContent></Card>
        <Card><CardHeader><CardTitle>Story output</CardTitle></CardHeader><CardContent>
          {!job ? <p className="text-sm text-muted py-10 text-center">Your story structure will appear here.</p> : null}
          {job && !story ? <JobStatus job={job as any} /> : null}
          {story ? (
            <div className="space-y-4">
              <div><h3 className="text-lg font-semibold">{story.title}</h3><p className="text-sm text-muted mt-1">{story.synopsis}</p></div>
              <div className="space-y-3">{(story.scenes || []).map((s: any, i: number) => (
                <div key={i} className="rounded-lg border border-border bg-bg-soft p-3">
                  <div className="text-sm font-medium">Scene {i + 1}: {s.heading}</div>
                  <p className="text-xs text-muted mt-1"><span className="text-text">Visual:</span> {s.visualPrompt}</p>
                  <p className="text-xs text-muted mt-1"><span className="text-text">Narration:</span> {s.narration}</p>
                </div>
              ))}</div>
            </div>
          ) : null}
        </CardContent></Card>
      </div>
    </div>
  );
}
