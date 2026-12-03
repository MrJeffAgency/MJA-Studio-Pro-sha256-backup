"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge, statusVariant } from "@/components/ui/badge";

export default function ChannelsPage() {
  const [channels, setChannels] = useState<any[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    (async () => {
      try { const r = await fetch("/api/channels"); const d = await r.json(); setChannels(d.channels || []); } catch {}
    })();
  }, []);
  async function load() { const r = await fetch("/api/channels"); const d = await r.json(); setChannels(d.channels || []); }

  async function disconnect(id: string) {
    await fetch(`/api/channels/${id}`, { method: "DELETE" });
    load();
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div><h1 className="text-2xl font-semibold text-white">Connected Channels</h1><p className="text-sm text-muted">Connect publishing destinations. YouTube OAuth is implemented; other platforms can be added via the provider layer.</p></div>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <Card><CardHeader><CardTitle>YouTube</CardTitle><CardDescription>Connect your channel to upload and schedule videos. Requires YouTube OAuth env vars.</CardDescription></CardHeader><CardContent className="space-y-4">
        <Link href="/api/channels/youtube/connect"><Button>Connect YouTube channel</Button></Link>
        <div className="space-y-2">
          {channels.length === 0 ? <p className="text-sm text-muted">No channels connected.</p> : channels.map(c => (
            <div key={c.id} className="flex items-center justify-between rounded-lg border border-border bg-bg-soft px-4 py-3">
              <div><div className="font-medium">{c.name}</div><div className="text-xs text-muted capitalize">{c.provider} · {c.providerAccountId}</div></div>
              <div className="flex items-center gap-2"><Badge variant={statusVariant(c.status)}>{c.status}</Badge><Button size="sm" variant="ghost" onClick={() => disconnect(c.id)}>Disconnect</Button></div>
            </div>
          ))}
        </div>
      </CardContent></Card>
    </div>
  );
}
