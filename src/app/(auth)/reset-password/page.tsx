"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

function ResetPasswordForm() {
  const search = useSearchParams();
  const router = useRouter();
  const token = search.get("token") || "";
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError("");
    try {
      const res = await fetch("/api/auth/reset-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, password }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Reset failed.");
      router.push("/login?reset=1");
    } catch (err) { setError(err instanceof Error ? err.message : "Reset failed."); }
    finally { setLoading(false); }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md">
        <CardHeader><CardTitle>Choose a new password</CardTitle><CardDescription>Enter a new password for your account.</CardDescription></CardHeader>
        <CardContent>
          {!token ? <p className="text-sm text-danger">Missing reset token. Request a new reset link.</p> : (
            <form onSubmit={onSubmit} className="space-y-4">
              <Field label="New password" htmlFor="password" hint="At least 8 characters."><Input id="password" type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
              {error ? <p className="text-sm text-danger">{error}</p> : null}
              <Button type="submit" className="w-full" loading={loading}>Update password</Button>
            </form>
          )}
          <Link href="/login" className="mt-4 block text-center text-sm text-muted hover:text-accent">Back to sign in</Link>
        </CardContent>
      </Card>
    </main>
  );
}

export default function ResetPasswordPage() {
  return <Suspense fallback={<main className="min-h-screen bg-bg" />}><ResetPasswordForm /></Suspense>;
}
