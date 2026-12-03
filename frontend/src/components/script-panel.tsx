"use client";

import { useAuth } from "@clerk/nextjs";
import { RefreshCw, Sparkles } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { generateScript, getLatestScript, type Script } from "@/lib/projects-api";

type State =
  | { kind: "loading" }
  | { kind: "loaded"; script: Script | null }
  | { kind: "error"; message: string };

// Shows the latest AI-generated script and lets the user generate a new version.
export function ScriptPanel({ projectId, hasTopic }: { projectId: string; hasTopic: boolean }) {
  const { getToken } = useAuth();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [generating, setGenerating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const token = await getToken();
      if (!token) throw new Error("Your session has expired. Please sign in again.");
      setState({ kind: "loaded", script: await getLatestScript(token, projectId) });
    } catch (error) {
      setState({ kind: "error", message: error instanceof Error ? error.message : "Unknown error" });
    }
  }, [getToken, projectId]);

  useEffect(() => {
    // Loads once per project; state updates happen after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function handleGenerate() {
    setGenerating(true);
    setActionError(null);
    try {
      const token = await getToken();
      if (!token) throw new Error("Your session has expired. Please sign in again.");
      const script = await generateScript(token, projectId);
      setState({ kind: "loaded", script });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not generate the script.");
    } finally {
      setGenerating(false);
    }
  }

  const hasScript = state.kind === "loaded" && !!state.script;

  return (
    <Card className="surface gap-0 py-0 ring-0">
      <CardHeader className="flex flex-row items-start justify-between gap-4 border-b border-border px-6 py-5 sm:px-7">
        <div className="flex flex-col gap-1">
          <CardTitle className="text-base font-semibold">Script</CardTitle>
          <CardDescription>Narration and on-screen points, section by section.</CardDescription>
        </div>
        <Button
          size="sm"
          onClick={handleGenerate}
          disabled={generating || !hasTopic}
          className="shrink-0 rounded-full px-4"
        >
          {hasScript ? <RefreshCw /> : <Sparkles />}
          {generating ? "Generating…" : hasScript ? "Regenerate" : "Generate script"}
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-6 p-6 sm:p-7">
        {!hasTopic && (
          <p className="text-sm text-muted-foreground">Add a topic to this project to generate a script.</p>
        )}
        {actionError && <p className="text-sm text-destructive">{actionError}</p>}

        {state.kind === "loading" && <p className="text-sm text-muted-foreground">Loading script…</p>}

        {state.kind === "error" && (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-destructive">Could not load the script: {state.message}</p>
            <Button variant="outline" size="sm" className="rounded-full px-4" onClick={load}>
              Retry
            </Button>
          </div>
        )}

        {state.kind === "loaded" && !state.script && !generating && (
          <p className="text-sm text-muted-foreground">No script yet. Generate one to see the scenes here.</p>
        )}

        {state.kind === "loaded" && state.script && <ScriptView script={state.script} />}
      </CardContent>
    </Card>
  );
}

// Shows one saved script version as a timeline. Shared by the project page and the create page.
export function ScriptView({ script }: { script: Script }) {
  const sections = script.content.sections;
  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-2">
        <p className="eyebrow">
          Version {script.version} · {script.model}
        </p>
        <h3 className="text-2xl font-semibold tracking-tight sm:text-3xl">{script.content.title}</h3>
      </div>
      <ol className="flex flex-col">
        {sections.map((section, index) => (
          <li key={index} className="relative grid grid-cols-[2.25rem_1fr] gap-5 pb-10 last:pb-0">
            {index < sections.length - 1 && (
              <span aria-hidden className="absolute left-[1.0625rem] top-9 bottom-0 w-px bg-border" />
            )}
            <span className="relative flex size-9 items-center justify-center rounded-full border border-primary/25 bg-surface font-mono text-xs font-medium text-primary">
              {String(index + 1).padStart(2, "0")}
            </span>
            <div className="flex min-w-0 flex-col gap-2.5 pt-1.5">
              <p className="font-semibold tracking-tight">{section.title}</p>
              <p className="text-[15px] leading-relaxed text-muted-foreground">{section.narration}</p>
              {section.on_screen_points.length > 0 && (
                <ul className="mt-1 flex flex-wrap gap-2">
                  {section.on_screen_points.map((point, i) => (
                    <li key={i} className="rounded-md border border-border bg-background px-2.5 py-1 text-xs text-foreground/80">
                      {point}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
