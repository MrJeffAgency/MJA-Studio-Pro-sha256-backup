"use client";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Field, Input, Textarea, Select } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { useJobPoll, JobStatus } from "@/components/ui/job";

export default function ImageStudioPage() {
  const [prompt, setPrompt] = useState("");
  const [aspectRatio, setAspectRatio] = useState("1:1");
  const [count, setCount] = useState(1);
  const [provider, setProvider] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const job = useJobPoll(jobId);

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError(""); setJobId(null);
    try {
      const res = await fetch("/api/ai/image", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt, aspectRatio, count, provider: provider || undefined }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to start generation.");
      setJobId(data.job.id);
    } catch (err) { setError(err instanceof Error ? err.message : "Failed"); }
    finally { setLoading(false); }
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div><h1 className="text-2xl font-semibold text-white">AI Image Studio</h1><p className="text-sm text-muted">Generate images from prompts. Configure a provider in environment variables for real generation.</p></div>
      <div className="grid gap-6 lg:grid-cols-[1fr,1fr]">
        <Card>
          <CardHeader><CardTitle>Generate image</CardTitle><CardDescription>Describe the image you want to create.</CardDescription></CardHeader>
          <CardContent>
            <form onSubmit={generate} className="space-y-4">
              <Field label="Prompt" htmlFor="prompt"><Textarea id="prompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} required placeholder="A cinematic studio desk with neon lighting..." /></Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Aspect ratio"><Select value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value)}>{["1:1","16:9","9:16","4:5","3:2","2:3"].map(r => <option key={r} value={r}>{r}</option>)}</Select></Field>
                <Field label="Count"><Select value={count} onChange={(e) => setCount(Number(e.target.value))}>{[1,2,3,4].map(n => <option key={n} value={n}>{n}</option>)}</Select></Field>
              </div>
              <Field label="Provider (optional)"><Select value={provider} onChange={(e) => setProvider(e.target.value)}><option value="">Auto</option><option value="openai">OpenAI</option><option value="stability">Stability</option></Select></Field>
              {error ? <p className="text-sm text-danger">{error}</p> : null}
              <Button type="submit" loading={loading} className="w-full">Generate</Button>
            </form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Result</CardTitle><CardDescription>Generation status and output.</CardDescription></CardHeader>
          <CardContent>
            {job ? <JobStatus job={job as any} /> : <p className="text-sm text-muted py-10 text-center">Your generated image will appear here.</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
