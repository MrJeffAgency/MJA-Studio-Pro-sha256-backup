"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

function VerifyEmailContent() {
  const search = useSearchParams();
  const token = search.get("token");
  const [status, setStatus] = useState<"loading" | "ok" | "error">(token ? "loading" : "error");
  const [error, setError] = useState(token ? "" : "Missing verification token.");

  useEffect(() => {
    if (!token) return;
    fetch("/api/auth/verify-email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error || "Verification failed."); setStatus("ok"); })
      .catch((e) => { setStatus("error"); setError(e.message); });
  }, [token]);

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md">
        <CardHeader><CardTitle>Email verification</CardTitle><CardDescription>Confirming your MJA Studio Pro account.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          {status === "loading" ? <p className="text-sm text-muted">Verifying…</p> : null}
          {status === "ok" ? <p className="text-sm text-success">Your email has been verified.</p> : null}
          {status === "error" ? <p className="text-sm text-danger">{error}</p> : null}
          <Link href="/dashboard"><Button className="w-full">Go to dashboard</Button></Link>
        </CardContent>
      </Card>
    </main>
  );
}

export default function VerifyEmailPage() {
  return <Suspense fallback={<main className="min-h-screen bg-bg" />}><VerifyEmailContent /></Suspense>;
}
