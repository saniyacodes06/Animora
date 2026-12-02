"use client";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { ScriptPanel } from "@/components/script-panel";
import {
  deleteProject,
  getProject,
  updateProject,
  type Project,
} from "@/lib/projects-api";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; project: Project }
  | { kind: "not_found" }
  | { kind: "error"; message: string };

export function ProjectDetail() {
  // Read the ID on the client so the route can be prerendered in Cache Components mode.
  const { id } = useParams<{ id: string }>();
  const projectId = id;
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const token = await getToken();
      if (!token) throw new Error("Your session has expired. Please sign in again.");
      const project = await getProject(token, projectId);
      setTitle(project.title);
      setState({ kind: "loaded", project });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      setState(message.includes("404") ? { kind: "not_found" } : { kind: "error", message });
    }
  }, [getToken, projectId]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    // Loads once per project; state updates happen after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [isLoaded, isSignedIn, load]);

  async function runAction(action: (token: string) => Promise<void>) {
    setBusy(true);
    setActionError(null);
    try {
      const token = await getToken();
      if (!token) throw new Error("Your session has expired. Please sign in again.");
      await action(token);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRename(event: React.FormEvent) {
    event.preventDefault();
    const newTitle = title.trim();
    if (!newTitle || newTitle.length > 120) return;
    await runAction(async (token) => {
      const project = await updateProject(token, projectId, { title: newTitle });
      setState({ kind: "loaded", project });
    });
  }

  async function handleToggleArchive(project: Project) {
    const status = project.status === "archived" ? "draft" : "archived";
    await runAction(async (token) => {
      const updated = await updateProject(token, projectId, { status });
      setState({ kind: "loaded", project: updated });
    });
  }

  async function handleDelete() {
    if (!window.confirm("Delete this project permanently? This cannot be undone.")) return;
    await runAction(async (token) => {
      await deleteProject(token, projectId);
      router.push("/projects");
    });
  }

  if (!isLoaded) return <p className="text-zinc-600">Loading…</p>;
  if (!isSignedIn) return <p className="text-zinc-600">Sign in to view this project.</p>;

  if (state.kind === "loading") return <p className="text-zinc-600">Loading project…</p>;

  if (state.kind === "not_found") {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-zinc-700">This project does not exist or you don&apos;t have access to it.</p>
        <Link href="/projects" className="underline">Back to projects</Link>
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-red-700">Could not load project: {state.message}</p>
        <button
          type="button"
          onClick={load}
          className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 hover:bg-zinc-100"
        >
          Retry
        </button>
      </div>
    );
  }

  const { project } = state;
  const isArchived = project.status === "archived";

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={handleRename} className="flex flex-col gap-2">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Title</span>
          <div className="flex gap-2">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={140}
              className="flex-1 rounded-md border border-zinc-300 px-3 py-2"
            />
            <button
              type="submit"
              disabled={busy || !title.trim() || title.trim() === project.title}
              className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </label>
      </form>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-zinc-500">Status</dt>
        <dd>{project.status}</dd>
        <dt className="text-zinc-500">Language</dt>
        <dd>{project.language.toUpperCase()}</dd>
        <dt className="text-zinc-500">Duration</dt>
        <dd>{project.duration_seconds} seconds</dd>
        <dt className="text-zinc-500">Aspect ratio</dt>
        <dd>{project.aspect_ratio}</dd>
        <dt className="text-zinc-500">Topic</dt>
        <dd className="whitespace-pre-wrap">{project.topic || "—"}</dd>
      </dl>

      <ScriptPanel projectId={project.id} hasTopic={project.topic.trim().length > 0} />

      {actionError && <p className="text-red-700">{actionError}</p>}

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => handleToggleArchive(project)}
          className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 hover:bg-zinc-100 disabled:opacity-50"
        >
          {isArchived ? "Restore" : "Archive"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={handleDelete}
          className="rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50"
        >
          Delete
        </button>
      </div>

      <Link href="/projects" className="text-sm underline">Back to projects</Link>
    </div>
  );
}
