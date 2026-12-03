"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

function LoginForm() {
  const router = useRouter();
  const search = useSearchParams();
  const next = search.get("next") || "/dashboard";
  const oauthError = search.get("error");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(oauthError || "");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Sign in failed.");
      router.push(next);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-8 flex items-center justify-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-accent-2 font-bold text-white">M</div>
          <span className="text-xl font-semibold">MJA Studio Pro</span>
        </Link>
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">Sign in</CardTitle>
            <CardDescription>Welcome back to your creative studio.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit} className="space-y-4">
              <Field label="Email" htmlFor="email">
                <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
              </Field>
              <Field label="Password" htmlFor="password">
                <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
              </Field>
              {error ? <p className="text-sm text-danger">{error}</p> : null}
              <Button type="submit" className="w-full" loading={loading}>Sign in</Button>
            </form>
            <div className="mt-5 flex items-center justify-between text-sm">
              <Link href="/forgot-password" className="text-muted hover:text-accent">Forgot password?</Link>
              <Link href="/register" className="text-accent hover:underline">Create account</Link>
            </div>
            <div className="mt-6 border-t border-border pt-5">
              <p className="mb-3 text-center text-xs text-muted">Or continue with</p>
              <div className="grid grid-cols-2 gap-3">
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- OAuth endpoints redirect off-site */}
                <a href="/api/auth/oauth/google" className="inline-flex h-10 items-center justify-center rounded-lg border border-border bg-bg-soft text-sm hover:bg-panel-2">Google</a>
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- OAuth endpoints redirect off-site */}
                <a href="/api/auth/oauth/github" className="inline-flex h-10 items-center justify-center rounded-lg border border-border bg-bg-soft text-sm hover:bg-panel-2">GitHub</a>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return <Suspense fallback={<main className="min-h-screen bg-bg" />}><LoginForm /></Suspense>;
}
