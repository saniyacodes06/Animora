"use client";

import { Show, SignInButton, useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { ProjectCreateForm } from "@/components/project-create-form";
import { listProjects, type Project } from "@/lib/projects-api";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; projects: Project[] }
  | { kind: "error"; message: string };

export function ProjectList() {
  return (
    <>
      <Show when="signed-out">
        <div className="flex flex-col items-start gap-3">
          <p className="text-zinc-600">Sign in to see your projects.</p>
          <SignInButton>
            <button
              type="button"
              className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 hover:bg-zinc-100"
            >
              Sign in
            </button>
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
      setState({
        kind: "error",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    }
  }, [getToken, showArchived]);

  useEffect(() => {
    // Reloads when the page opens or the "Show archived" filter changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <h2 className="font-medium">New project</h2>
        <ProjectCreateForm onCreated={load} />
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">Your projects</h2>
          <label className="flex items-center gap-2 text-sm text-zinc-600">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
            />
            Show archived
          </label>
        </div>

        {state.kind === "loading" && <p className="text-zinc-600">Loading projects…</p>}

        {state.kind === "error" && (
          <div className="flex flex-col items-start gap-3">
            <p className="text-red-700">Could not load projects: {state.message}</p>
            <button
              type="button"
              onClick={load}
              className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 hover:bg-zinc-100"
            >
              Retry
            </button>
          </div>
        )}

        {state.kind === "loaded" && state.projects.length === 0 && (
          <p className="text-zinc-600">No projects yet. Create your first one above.</p>
        )}

        {state.kind === "loaded" && state.projects.length > 0 && (
          <ul className="flex flex-col divide-y divide-zinc-200 rounded-lg border border-zinc-200">
            {state.projects.map((project) => (
              <li key={project.id} className="flex items-center justify-between p-3">
                <Link href={`/projects/${project.id}`} className="font-medium hover:underline">
                  {project.title}
                </Link>
                <span className="text-sm text-zinc-500">
                  {project.status === "archived" && "Archived · "}
                  {project.duration_seconds}s · {project.language.toUpperCase()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
