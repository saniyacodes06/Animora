"use client";

import { Show, SignInButton, useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Film, Plus } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LANGUAGE_OPTIONS, listProjects, type Project } from "@/lib/projects-api";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; projects: Project[] }
  | { kind: "error"; message: string };

export function ProjectList() {
  return (
    <>
      <Show when="signed-out">
        <div className="surface flex flex-col items-start gap-5 p-8">
          <p className="text-muted-foreground">Sign in to see your videos.</p>
          <SignInButton>
            <Button className="rounded-full px-6">Sign in</Button>
          </SignInButton>
        </div>
      </Show>
      <Show when="signed-in">
        <SignedInProjects />
      </Show>
    </>
  );
}

function SignedInProjects() {
  const { getToken } = useAuth();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [showArchived, setShowArchived] = useState(false);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const token = await getToken();
      if (!token) throw new Error("Your session has expired. Please sign in again.");
      setState({ kind: "loaded", projects: await listProjects(token, showArchived) });
    } catch (error) {
      setState({ kind: "error", message: error instanceof Error ? error.message : "Unknown error" });
    }
  }, [getToken, showArchived]);

  useEffect(() => {
    // Reloads when the page opens or the "Show archived" filter changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <label className="flex cursor-pointer items-center gap-2.5 text-sm text-muted-foreground">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />
          Show archived
        </label>
        <Button className="rounded-full px-4" render={<Link href="/create" />}>
          <Plus /> New video
        </Button>
      </div>

      {state.kind === "loading" && (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[72px] rounded-xl" />
          ))}
        </div>
      )}

      {state.kind === "error" && (
        <div className="rounded-xl border border-destructive/25 bg-destructive/5 px-5 py-4">
          <p className="text-sm text-destructive">Could not load your videos: {state.message}</p>
          <Button variant="outline" size="sm" className="mt-3 rounded-full px-4" onClick={load}>
            Try again
          </Button>
        </div>
      )}

      {state.kind === "loaded" && state.projects.length === 0 && (
        <div className="flex flex-col items-center gap-5 rounded-2xl border border-dashed border-input px-8 py-16 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
            <Film className="size-5" />
          </span>
          <div className="flex flex-col gap-1.5">
            <p className="font-semibold tracking-tight">No videos yet</p>
            <p className="text-sm text-muted-foreground">Describe your first idea and start from there.</p>
          </div>
          <Button className="rounded-full px-5" render={<Link href="/create" />}>
            Create your first video
          </Button>
        </div>
      )}

      {state.kind === "loaded" && state.projects.length > 0 && (
        <ul className="surface divide-y divide-border overflow-hidden">
          {state.projects.map((project) => (
            <li key={project.id}>
              <Link
                href={`/projects/${project.id}`}
                className="group flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-accent/40 sm:px-6"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="truncate font-medium tracking-tight">{project.title}</p>
                  <p className="text-sm text-muted-foreground">
                    {project.duration_seconds} seconds ·{" "}
                    {LANGUAGE_OPTIONS.find((o) => o.value === project.language)?.label ?? project.language}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  {project.status === "archived" && <Badge variant="outline">Archived</Badge>}
                  <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
