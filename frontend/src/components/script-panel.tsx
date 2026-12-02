"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useState } from "react";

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

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-medium">Script</h2>
        <button
          type="button"
          onClick={handleGenerate}
          disabled={generating || !hasTopic}
          className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm text-white disabled:opacity-50"
        >
          {generating ? "Generating…" : state.kind === "loaded" && state.script ? "Regenerate" : "Generate script"}
        </button>
      </div>

      {!hasTopic && (
        <p className="text-sm text-zinc-600">Add a topic or prompt to this project to generate a script.</p>
      )}
      {actionError && <p className="text-red-700">{actionError}</p>}

      {state.kind === "loading" && <p className="text-zinc-600">Loading script…</p>}

      {state.kind === "error" && (
        <div className="flex flex-col items-start gap-2">
          <p className="text-red-700">Could not load the script: {state.message}</p>
          <button
            type="button"
            onClick={load}
            className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 hover:bg-zinc-100"
          >
            Retry
          </button>
        </div>
      )}

      {state.kind === "loaded" && !state.script && !generating && (
        <p className="text-zinc-600">No script yet.</p>
      )}

      {state.kind === "loaded" && state.script && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-zinc-500">
            Version {state.script.version} · {state.script.model}
          </p>
          <h3 className="text-lg font-semibold">{state.script.content.title}</h3>
          <ol className="flex flex-col gap-4">
            {state.script.content.sections.map((section, index) => (
              <li key={index} className="flex flex-col gap-1">
                <p className="font-medium">
                  {index + 1}. {section.title}
                </p>
                <p className="text-zinc-700">{section.narration}</p>
                {section.on_screen_points.length > 0 && (
                  <ul className="list-disc pl-6 text-sm text-zinc-500">
                    {section.on_screen_points.map((point, i) => (
                      <li key={i}>{point}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
