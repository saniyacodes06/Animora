"use client";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Archive, ArchiveRestore, ArrowLeft, Trash2 } from "lucide-react";

import { ScriptPanel } from "@/components/script-panel";
import { VideoPanel } from "@/components/video-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  deleteProject,
  getProject,
  LANGUAGE_OPTIONS,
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
    if (!window.confirm("Delete this video permanently? This cannot be undone.")) return;
    await runAction(async (token) => {
      await deleteProject(token, projectId);
      router.push("/projects");
    });
  }

  if (!isLoaded || (isSignedIn && state.kind === "loading")) {
    return (
      <div className="flex flex-col gap-5">
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  if (!isSignedIn) {
    return <p className="text-muted-foreground">Sign in to view this video.</p>;
  }

  if (state.kind === "not_found") {
    return (
      <div className="surface flex flex-col items-start gap-5 p-8">
        <p className="text-muted-foreground">This video does not exist or you don&apos;t have access to it.</p>
        <Button variant="outline" className="rounded-full px-5" render={<Link href="/projects" />}>
          Back to my videos
        </Button>
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <div className="rounded-xl border border-destructive/25 bg-destructive/5 px-5 py-4">
        <p className="text-sm text-destructive">Could not load this video: {state.message}</p>
        <Button variant="outline" size="sm" className="mt-3 rounded-full px-4" onClick={load}>
          Try again
        </Button>
      </div>
    );
  }

  if (state.kind !== "loaded") return null;

  const { project } = state;
  const isArchived = project.status === "archived";
  const languageLabel =
    LANGUAGE_OPTIONS.find((o) => o.value === project.language)?.label ?? project.language;

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-5">
        <Link
          href="/projects"
          className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> My videos
        </Link>

        <form onSubmit={handleRename} className="flex flex-col gap-3">
          <Label htmlFor="title" className="sr-only">
            Video title
          </Label>
          <div className="flex items-center gap-3">
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={140}
              className="h-auto border-0 bg-transparent px-0 py-0 text-2xl font-semibold tracking-tight shadow-none focus-visible:ring-0 sm:text-3xl"
            />
            <Button
              type="submit"
              variant="outline"
              size="sm"
              className="shrink-0 rounded-full px-4"
              disabled={busy || !title.trim() || title.trim() === project.title}
            >
              Save
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
            <span>{project.duration_seconds} seconds</span>
            <span aria-hidden>·</span>
            <span>{languageLabel}</span>
            <span aria-hidden>·</span>
            <span>{project.aspect_ratio}</span>
            {isArchived && <Badge variant="outline" className="ml-1">Archived</Badge>}
          </div>
        </form>
      </div>

      {project.topic && (
        <blockquote className="border-l-2 border-primary/60 pl-5 text-[15px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
          {project.topic}
        </blockquote>
      )}

      <ScriptPanel projectId={project.id} hasTopic={project.topic.trim().length > 0} />

      <VideoPanel projectId={project.id} />

      {actionError && <p className="text-sm text-destructive">{actionError}</p>}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6">
        <Button variant="outline" className="rounded-full px-5" disabled={busy} onClick={() => handleToggleArchive(project)}>
          {isArchived ? <ArchiveRestore /> : <Archive />}
          {isArchived ? "Restore" : "Archive"}
        </Button>
        <Button
          variant="ghost"
          className="rounded-full px-5 text-muted-foreground hover:text-destructive"
          disabled={busy}
          onClick={handleDelete}
        >
          <Trash2 /> Delete video
        </Button>
      </div>
    </div>
  );
}
