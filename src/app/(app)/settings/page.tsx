"use client";
import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { Button } from "@/components/ui/button";

type AiProvider = { id: string; kind: string; label: string; baseUrl?: string | null; textModel?: string | null; isDefault: boolean; hasKey: boolean };
type StorageStatus = {
  connected: boolean;
  login: string | null;
  scope?: string | null;
  repo: { owner: string; name: string; branch: string } | null;
  maxFileMb?: number;
};

const KIND_OPTIONS = [
  { value: "google_gemini", label: "Google Gemini (Google login)", hint: "Used when you log in with Google. Get a key from Google AI Studio." },
  { value: "github_models", label: "GitHub Models (GitHub login)", hint: "Used when you log in with GitHub. Use a GitHub Models token/PAT with models access." },
  { value: "openai_compatible", label: "OpenAI Compatible", hint: "Any OpenAI-compatible API key/base URL/model." },
] as const;

export default function SettingsPage() {
  const [user, setUser] = useState<any>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const [providers, setProviders] = useState<AiProvider[]>([]);
  const [aiKind, setAiKind] = useState<string>("google_gemini");
  const [aiKey, setAiKey] = useState("");
  const [aiBaseUrl, setAiBaseUrl] = useState("");
  const [aiModel, setAiModel] = useState("");
  const [aiDefault, setAiDefault] = useState(true);
  const [aiMsg, setAiMsg] = useState("");
  const [aiError, setAiError] = useState("");
  const [aiLoading, setAiLoading] = useState(false);

  const [storage, setStorage] = useState<StorageStatus | null>(null);
  const [storageMsg, setStorageMsg] = useState("");
  const [storageError, setStorageError] = useState("");
  const [storageLoading, setStorageLoading] = useState(false);

  async function loadProviders() {
    try {
      const r = await fetch("/api/settings/ai-providers");
      const d = await r.json().catch(() => ({}));
      if (r.ok) setProviders(d.providers || []);
    } catch {
      // ignore
    }
  }

  async function createMediaRepo() {
    setStorageLoading(true); setStorageMsg(""); setStorageError("");
    try {
      const r = await fetch("/api/settings/storage", { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Could not create the GitHub media repository.");
      setStorage(d.github || null);
      setStorageMsg("Private GitHub media repository is ready.");
    } catch (err) {
      setStorageError(err instanceof Error ? err.message : "Could not create the GitHub media repository.");
    } finally {
      setStorageLoading(false);
    }
  }

  useEffect(() => {
    // OAuth "connect GitHub" returns here with a status message. Defer the
    // state update so it happens after the effect body (avoids cascading renders).
    const params = new URLSearchParams(window.location.search);
    const storageParam = params.get("storage");
    if (!storageParam) return;
    const message = params.get("msg");
    queueMicrotask(() => {
      if (storageParam === "connected") {
        setStorageMsg("GitHub connected. Your media will be stored in a private repo on your account.");
      } else if (storageParam === "error") {
        setStorageError(message || "Could not connect GitHub storage.");
      }
    });
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch("/api/auth/me");
        const d = await r.json().catch(() => ({}));
        if (d.user) {
          setUser(d.user);
          setName(d.user.name || "");
          setEmail(d.user.email || "");
        }
      } catch {
        // ignore
      }
      try {
        const r = await fetch("/api/settings/ai-providers");
        const d = await r.json().catch(() => ({}));
        if (r.ok) setProviders(d.providers || []);
      } catch {
        // ignore
      }
      try {
        const r = await fetch("/api/settings/storage");
        const d = await r.json().catch(() => ({}));
        if (r.ok) setStorage(d.github || null);
      } catch {
        // ignore
      }
    })();
  }, []);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault(); setLoading(true); setMsg(""); setError("");
    try {
      const r = await fetch("/api/settings/profile", { method: "PATCH", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ name, email }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || "Failed"); setMsg("Profile updated."); setUser(d.user);
    } catch (err) { setError(err instanceof Error ? err.message : "Failed"); } finally { setLoading(false); }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault(); setLoading(true); setMsg(""); setError("");
    try {
      const r = await fetch("/api/settings/password", { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ currentPassword, newPassword }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || "Failed"); setMsg("Password updated."); setCurrentPassword(""); setNewPassword("");
    } catch (err) { setError(err instanceof Error ? err.message : "Failed"); } finally { setLoading(false); }
  }

  async function saveAiProvider(e: React.FormEvent) {
    e.preventDefault(); setAiLoading(true); setAiMsg(""); setAiError("");
    try {
      const r = await fetch("/api/settings/ai-providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: aiKind,
          apiKey: aiKey,
          baseUrl: aiBaseUrl || undefined,
          textModel: aiModel || undefined,
          isDefault: aiDefault,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Failed to save AI provider");
      setAiMsg("AI provider key saved. It will be used for your generations when matched.");
      setAiKey("");
      await loadProviders();
    } catch (err) { setAiError(err instanceof Error ? err.message : "Failed"); } finally { setAiLoading(false); }
  }

  async function exportData() {
    const r = await fetch("/api/settings/export");
    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "mja-studio-export.json"; a.click(); URL.revokeObjectURL(url);
  }

  async function deleteAccount() {
    if (!confirm("Delete your account and all data? This cannot be undone.")) return;
    const r = await fetch("/api/settings/account", { method: "DELETE" });
    if (r.ok) window.location.href = "/";
  }

  const selectedKind = KIND_OPTIONS.find((k) => k.value === aiKind);

  return (
    <div className="space-y-6 max-w-3xl">
      <div><h1 className="text-2xl font-semibold text-white">Account Settings</h1><p className="text-sm text-muted">Manage your profile, AI providers, security, and data.</p></div>
      {msg ? <p className="text-sm text-success">{msg}</p> : null}
      {error ? <p className="text-sm text-danger">{error}</p> : null}

      <Card>
        <CardHeader>
          <CardTitle>Media storage (your GitHub)</CardTitle>
          <CardDescription>
            New uploads and job results are stored in a <strong>private GitHub repository on your own account</strong>. No shared storage bill.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {storageMsg ? <p className="text-sm text-success">{storageMsg}</p> : null}
          {storageError ? <p className="text-sm text-danger">{storageError}</p> : null}
          {!storage ? (
            <p className="text-sm text-muted">Loading storage status…</p>
          ) : storage.connected ? (
            <div className="space-y-3">
              <p className="text-sm text-muted">
                Connected as <span className="text-white">@{storage.login ?? "GitHub user"}</span>.
                {storage.repo ? (
                  <> Media repo: <a className="text-accent hover:underline" href={`https://github.com/${storage.repo.owner}/${storage.repo.name}`} target="_blank" rel="noreferrer">{storage.repo.owner}/{storage.repo.name}</a> ({storage.repo.branch}).</>
                ) : (
                  <> A private media repo is created automatically on your first upload/job.</>
                )}
              </p>
              <p className="text-xs text-muted">
                GitHub contents storage supports files up to {storage.maxFileMb ?? 70} MB. Larger files stay on server storage.
              </p>
              <Button variant="secondary" onClick={createMediaRepo} loading={storageLoading}>
                {storage.repo ? "Re-check media repo" : "Create private media repo now"}
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted">
                Connect GitHub to create a private repo for your media. You can also sign in with GitHub, which requests this access automatically.
              </p>
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- OAuth endpoint redirects off-site */}
              <a
                href="/api/auth/oauth/github?intent=connect&next=/settings"
                className="inline-flex h-10 items-center justify-center rounded-lg border border-border bg-bg-soft px-4 text-sm hover:bg-panel-2"
              >
                Connect GitHub storage
              </a>
            </div>
          )}
        </CardContent>
      </Card>

      <Card><CardHeader><CardTitle>AI Providers (Bring your own key)</CardTitle><CardDescription>Free app. Connect your own AI key. If you log in with Google, your Google Gemini key is preferred; GitHub login prefers GitHub Models key. Keys are encrypted at rest.</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        {aiMsg ? <p className="text-sm text-success">{aiMsg}</p> : null}
        {aiError ? <p className="text-sm text-danger">{aiError}</p> : null}
        <div className="space-y-2">
          {providers.length === 0 ? <p className="text-sm text-muted">No user AI keys configured yet. MJA Server/system providers may be used for testing if configured.</p> : providers.map((p) => (
            <div key={p.id} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
              <div><div className="font-medium text-white">{p.label}</div><div className="text-muted">{p.kind}{p.textModel ? ` · ${p.textModel}` : ""}{p.isDefault ? " · default" : ""}</div></div>
              <span className="text-xs text-emerald-400">{p.hasKey ? "Key saved" : "Missing key"}</span>
            </div>
          ))}
        </div>
        <form onSubmit={saveAiProvider} className="space-y-4 border-t border-border pt-4">
          <Field label="Provider">
            <select className="w-full rounded-md border border-border bg-bg px-3 py-2 text-sm" value={aiKind} onChange={e=>setAiKind(e.target.value)}>
              {KIND_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
          {selectedKind ? <p className="text-xs text-muted">{selectedKind.hint}</p> : null}
          <Field label="API key"><Input type="password" value={aiKey} onChange={e=>setAiKey(e.target.value)} required placeholder="Paste your API key/token" /></Field>
          <Field label="Base URL (optional)"><Input value={aiBaseUrl} onChange={e=>setAiBaseUrl(e.target.value)} placeholder="Leave empty for provider default" /></Field>
          <Field label="Text model (optional)"><Input value={aiModel} onChange={e=>setAiModel(e.target.value)} placeholder="Leave empty for provider default" /></Field>
          <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={aiDefault} onChange={e=>setAiDefault(e.target.checked)} /> Use as default user AI provider</label>
          <Button type="submit" loading={aiLoading}>Save AI provider</Button>
        </form>
      </CardContent></Card>

      <Card><CardHeader><CardTitle>Profile</CardTitle></CardHeader><CardContent><form onSubmit={saveProfile} className="space-y-4">
        <Field label="Name"><Input value={name} onChange={e=>setName(e.target.value)} required /></Field>
        <Field label="Email"><Input type="email" value={email} onChange={e=>setEmail(e.target.value)} required /></Field>
        <Button type="submit" loading={loading}>Save profile</Button>
      </form></CardContent></Card>
      <Card><CardHeader><CardTitle>Password</CardTitle></CardHeader><CardContent><form onSubmit={changePassword} className="space-y-4">
        <Field label="Current password"><Input type="password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)} /></Field>
        <Field label="New password"><Input type="password" minLength={8} value={newPassword} onChange={e=>setNewPassword(e.target.value)} required /></Field>
        <Button type="submit" loading={loading}>Change password</Button>
      </form></CardContent></Card>
      <Card><CardHeader><CardTitle>Data & privacy</CardTitle><CardDescription>Export or delete your account data.</CardDescription></CardHeader><CardContent className="flex gap-3">
        <Button variant="secondary" onClick={exportData}>Export data</Button>
        <Button variant="danger" onClick={deleteAccount}>Delete account</Button>
      </CardContent></Card>
    </div>
  );
}
