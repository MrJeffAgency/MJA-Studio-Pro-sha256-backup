"use client";
import { useEffect, useState } from "react";
import { Badge, statusVariant } from "./badge";
import { Spinner } from "./feedback";

export interface JobState {
  id: string;
  status: string;
  progress: number;
  error?: string | null;
  output?: any;
  resultAssetId?: string | null;
}

export function useJobPoll(jobId: string | null) {
  const [job, setJob] = useState<JobState | null>(null);
  useEffect(() => {
    if (!jobId) return;
    let active = true;
    const tick = async () => {
      try {
        const res = await fetch(`/api/jobs/${jobId}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (active) setJob({ ...data.job, output: data.job.output, asset: data.asset });
        if (active && ["queued", "running"].includes(data.job.status)) setTimeout(tick, 2000);
      } catch {}
    };
    tick();
    return () => { active = false; };
  }, [jobId]);
  return job;
}

export function JobStatus({ job }: { job: (JobState & { asset?: any }) | null }) {
  if (!job) return null;
  return (
    <div className="rounded-lg border border-border bg-bg-soft p-4 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {["queued", "running"].includes(job.status) ? <Spinner className="h-4 w-4" /> : null}
          <span className="text-sm font-medium capitalize">{job.status}</span>
        </div>
        <Badge variant={statusVariant(job.status)}>{job.progress}%</Badge>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-border"><div className="h-full bg-accent transition-all" style={{ width: `${job.progress}%` }} /></div>
      {job.error ? <p className="text-sm text-danger">{job.error}</p> : null}
      {job.asset?.url ? (
        <div className="pt-2">
          {job.asset.kind === "image" ? <img src={job.asset.url} alt="Result" className="max-h-96 rounded-lg border border-border" /> : null}
          {job.asset.kind === "audio" ? <audio controls src={job.asset.url} className="w-full" /> : null}
          {job.asset.kind === "video" ? <video controls src={job.asset.url} className="max-h-96 w-full rounded-lg border border-border" /> : null}
          <a href={job.asset.url} download className="mt-2 inline-block text-sm text-accent hover:underline">Download</a>
        </div>
      ) : null}
      {job.output?.text && !job.asset ? <pre className="whitespace-pre-wrap text-sm text-muted max-h-64 overflow-auto">{job.output.text}</pre> : null}
    </div>
  );
}
