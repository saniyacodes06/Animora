"use client";

import { SignInButton, Show, UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { CurrentUser } from "@/components/current-user";
import { fetchHealth, type HealthResponse } from "@/lib/api";
import { API_BASE_URL } from "@/lib/config";

type Status =
  | { kind: "checking" }
  | { kind: "connected"; health: HealthResponse }
  | { kind: "error"; message: string };

export default function Home() {
  const [status, setStatus] = useState<Status>({ kind: "checking" });

  const checkBackend = useCallback(async () => {
    setStatus({ kind: "checking" });
    try {
      const health = await fetchHealth();
      setStatus({ kind: "connected", health });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown error";
      setStatus({ kind: "error", message });
    }
  }, []);

  useEffect(() => {
    // Initial backend check on page load; setState runs after the fetch resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    checkBackend();
  }, [checkBackend]);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col justify-center gap-6 p-8">
      <header className="flex items-center justify-between">
        <h1 className="text-3xl font-semibold tracking-tight">Animora</h1>
        <div className="flex items-center gap-4">
          <Show when="signed-in">
            <Link href="/projects" className="text-sm underline">
              Projects
            </Link>
          </Show>
          <Show when="signed-out">
            <SignInButton>
              <button
                type="button"
                className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 hover:bg-zinc-100"
              >
                Sign in
              </button>
            </SignInButton>
          </Show>
          <Show when="signed-in">
            <UserButton />
          </Show>
        </div>
      </header>

      <p className="text-zinc-600">
        Frontend is running. Backend API: <code>{API_BASE_URL}</code>
      </p>

      <section
        aria-live="polite"
        className="rounded-lg border border-zinc-200 p-4"
      >
        <h2 className="mb-2 font-medium">Backend connection</h2>

        {status.kind === "checking" && (
          <p className="text-zinc-600">Checking backend…</p>
        )}

        {status.kind === "connected" && (
          <p className="text-green-700">
            Connected to {status.health.service} (v{status.health.version},
            status: {status.health.status})
          </p>
        )}

        {status.kind === "error" && (
          <div className="flex flex-col gap-3">
            <p className="text-red-700">
              Cannot reach the backend: {status.message}
            </p>
            <button
              type="button"
              onClick={checkBackend}
              className="w-fit rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 hover:bg-zinc-100"
            >
              Retry
            </button>
          </div>
        )}
      </section>

      <section className="rounded-lg border border-zinc-200 p-4">
        <h2 className="mb-2 font-medium">Your account</h2>
        <CurrentUser />
      </section>
    </main>
  );
}
