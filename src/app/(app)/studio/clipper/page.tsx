"use client";
import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { useJobPoll, JobStatus } from "@/components/ui/job";

export default function ClipperPage() {
  const [assets, setAssets] = useState<any[]>([]);
  const [assetId, setAssetId] = useState("");
  const [analysisJobId, setAnalysisJobId] = useState<string | null>(null);
  const [clipJobId, setClipJobId] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const analysisJob = useJobPoll(analysisJobId);
  const clipJob = useJobPoll(clipJobId);

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch("/api/assets?kind=video");
        const d = await r.json();
        setAssets(d.assets || []);
      } catch {}
    })();
  }, []);
  useEffect(() => {
    if (analysisJob?.status === "succeeded" && analysisJob.output?.suggestions) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sync derived state from polled job
      setSuggestions(analysisJob.output.suggestions);
    }
  }, [analysisJob?.status, analysisJob?.output]);

  async function analyze() {
    if (!assetId) return;
    setLoading(true); setError(""); setSuggestions([]);
    try {
      const res = await fetch("/api/ai/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assetId }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Analysis failed");
      setAnalysisJobId(data.job.id);
    } catch (err) { setError(err instanceof Error ? err.message : "Failed"); }
    finally { setLoading(false); }
  }

  async function exportClip(s: any, i: number) {
    setError("");
    try {
      const res = await fetch("/api/render/clip", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assetId, start: s.start, end: s.end, aspectRatio: "9:16" }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Export failed");
      setClipJobId(data.job.id);
    } catch (err) { setError(err instanceof Error ? err.message : "Failed"); }
  }

  return (
    <div className="space-y-6 max-w-6xl">
      <div><h1 className="text-2xl font-semibold text-white">AI Clipper</h1><p className="text-sm text-muted">Analyze video audio for silence-based clip suggestions. Review boundaries before exporting.</p></div>
      <div className="grid gap-6 lg:grid-cols-[1fr,1fr]">
        <Card><CardHeader><CardTitle>Source media</CardTitle><CardDescription>Choose an uploaded video asset. Uploads are managed in Projects & Assets.</CardDescription></CardHeader><CardContent className="space-y-4">
          <Field label="Video asset"><Select value={assetId} onChange={(e) => setAssetId(e.target.value)}><option value="">Select a video...</option>{assets.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
          <Button onClick={analyze} loading={loading} disabled={!assetId}>Analyze media</Button>
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          {analysisJob ? <JobStatus job={analysisJob as any} /> : null}
        </CardContent></Card>
        <Card><CardHeader><CardTitle>Suggested clips</CardTitle></CardHeader><CardContent className="space-y-3">
          {suggestions.length === 0 ? <p className="text-sm text-muted py-8 text-center">Run analysis to see clip suggestions.</p> : suggestions.map((s, i) => (
            <div key={i} className="rounded-lg border border-border bg-bg-soft p-3 space-y-2">
              <div className="flex items-center justify-between"><div className="text-sm font-medium">{s.title}</div><div className="text-xs text-muted">{s.start}s – {s.end}s</div></div>
              <p className="text-xs text-muted">{s.reason}</p>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Start"><Input type="number" step="0.1" value={s.start} onChange={(e) => { const v=[...suggestions]; v[i]={...v[i], start:Number(e.target.value)}; setSuggestions(v); }} /></Field>
                <Field label="End"><Input type="number" step="0.1" value={s.end} onChange={(e) => { const v=[...suggestions]; v[i]={...v[i], end:Number(e.target.value)}; setSuggestions(v); }} /></Field>
              </div>
              <Button size="sm" variant="secondary" onClick={() => exportClip(s, i)}>Export clip</Button>
            </div>
          ))}
          {clipJob ? <div className="pt-2"><p className="text-xs text-muted mb-2">Clip export</p><JobStatus job={clipJob as any} /></div> : null}
        </CardContent></Card>
      </div>
    </div>
  );
}
