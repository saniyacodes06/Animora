"use client";

import { useAuth } from "@clerk/nextjs";
import { useEffect, useState } from "react";

import { fetchMe, type MeResponse } from "@/lib/api";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; me: MeResponse }
  | { kind: "error"; message: string };

// Calls the protected backend endpoint /api/v1/me with the signed-in user's Clerk token.
export function CurrentUser() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;

    let cancelled = false;
    (async () => {
      try {
        const token = await getToken();
        if (!token) throw new Error("No session token available");
        const me = await fetchMe(token);
        if (!cancelled) setState({ kind: "loaded", me });
      } catch (error) {
        if (!cancelled) {
          setState({
            kind: "error",
            message: error instanceof Error ? error.message : "Unknown error",
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isLoaded, isSignedIn, getToken]);

  if (!isLoaded) return <p className="text-zinc-600">Loading account…</p>;
  if (!isSignedIn) return <p className="text-zinc-600">Sign in to see your account details.</p>;

  if (state.kind === "loading") return <p className="text-zinc-600">Loading account…</p>;
  if (state.kind === "error") {
    return <p className="text-red-700">Could not load your account: {state.message}</p>;
  }

  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      <dt className="text-zinc-500">Clerk user ID</dt>
      <dd className="font-mono">{state.me.clerk_user_id}</dd>
      <dt className="text-zinc-500">Local user ID</dt>
      <dd className="font-mono">{state.me.id}</dd>
    </dl>
  );
}
