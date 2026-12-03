"use client";
import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError("");
    try {
      const res = await fetch("/api/auth/forgot-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Request failed.");
      setSent(true);
    } catch (err) { setError(err instanceof Error ? err.message : "Request failed."); }
    finally { setLoading(false); }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md">
        <CardHeader><CardTitle>Reset password</CardTitle><CardDescription>We&apos;ll send a reset link if the account exists.</CardDescription></CardHeader>
        <CardContent>
          {sent ? (
            <div className="space-y-4"><p className="text-sm text-muted">If an account exists for <span className="text-text">{email}</span>, a reset link has been sent. In development, check the server log.</p><Link href="/login" className="text-sm text-accent hover:underline">Back to sign in</Link></div>
          ) : (
            <form onSubmit={onSubmit} className="space-y-4">
              <Field label="Email" htmlFor="email"><Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
              {error ? <p className="text-sm text-danger">{error}</p> : null}
              <Button type="submit" className="w-full" loading={loading}>Send reset link</Button>
              <Link href="/login" className="block text-center text-sm text-muted hover:text-accent">Back to sign in</Link>
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
