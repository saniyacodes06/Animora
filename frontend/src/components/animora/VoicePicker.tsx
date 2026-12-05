"use client";

import { useState } from "react";
import { useAnimoraApi, type Project } from "@/lib/animora-api";
import { ErrorNote, Spinner } from "./ui";

// Must match backend app/services/narration.py VOICE_CHOICES.
const VOICES = [
  { id: "", label: "Classic", note: "The original voice" },
  { id: "Achird", label: "Achird", note: "Friendly, male" },
  { id: "Sulafat", label: "Sulafat", note: "Warm, female" },
  { id: "Puck", label: "Puck", note: "Upbeat, male" },
  { id: "Aoede", label: "Aoede", note: "Breezy, female" },
  { id: "Charon", label: "Charon", note: "Clear, male" },
  { id: "Kore", label: "Kore", note: "Confident, female" },
];

/** Studio: pick the narrator. ▶ plays a short line in the video's language; the next render uses the pick. */
export function VoicePicker({ project, onChange }: { project: Project; onChange: (p: Project) => void }) {
  const api = useAnimoraApi();
  const id = String(project.id);
  const current = project.voice ?? "";
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pick(voice: string) {
    if (voice === current) return;
    setBusy(`pick:${voice}`);
    setError(null);
    try {
      onChange(await api.updateProject(id, { voice }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't change the voice.");
    } finally {
      setBusy(null);
    }
  }

  async function play(voice: string) {
    setBusy(`play:${voice}`);
    setError(null);
    try {
      const url = await api.previewVoice(id, voice);
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't play the voice.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-0.5">
        <span className="text-[15px] font-bold text-ink">Voice</span>
        <span className="text-xs text-muted">Press ▶ to hear a voice. Your next video uses the one you pick.</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7">
        {VOICES.map((v) => {
          const on = v.id === current;
          return (
            <div key={v.id || "classic"}
              className={`flex items-center gap-2 rounded-2xl border-[1.5px] px-3 py-2.5 transition-colors ${on ? "border-brand bg-blush" : "border-line bg-paper hover:border-brand"}`}>
              <button type="button" onClick={() => play(v.id)} disabled={busy !== null} aria-label={`Play ${v.label}`}
                className="flex size-8 flex-none cursor-pointer items-center justify-center rounded-full bg-brand text-xs text-on-brand disabled:cursor-wait disabled:opacity-60">
                {busy === `play:${v.id}` ? <Spinner size={12} className="border-on-brand/30 border-t-on-brand" /> : "▶"}
              </button>
              <button type="button" onClick={() => pick(v.id)} disabled={busy !== null} aria-pressed={on}
                className="flex min-w-0 flex-1 cursor-pointer flex-col items-start text-left disabled:cursor-wait">
                <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  {v.label} {busy === `pick:${v.id}` && <Spinner size={12} />}
                </span>
                <span className="truncate text-xs text-muted">{on ? "Selected" : v.note}</span>
              </button>
            </div>
          );
        })}
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
    </div>
  );
}
