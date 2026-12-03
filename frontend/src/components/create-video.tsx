"use client";

import { Show, SignInButton, useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Loader2, Plus, RotateCcw } from "lucide-react";

import { ScriptView } from "@/components/script-panel";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { listTemplates, type TemplateSummary } from "@/features/video-templates/api";
import {
  createProject,
  generateScript,
  LANGUAGE_OPTIONS,
  MAX_DURATION_SECONDS,
  MIN_DURATION_SECONDS,
  type Audience,
  type ExplanationLevel,
  type Language,
  type Script,
} from "@/lib/projects-api";

const PROMPT_MAX = 2000;
const TITLE_MAX_LENGTH = 60;
const DURATION_CHOICES = [30, 60, 90, 120, 150, 180].filter(
  (s) => s >= MIN_DURATION_SECONDS && s <= MAX_DURATION_SECONDS,
);
const AUDIENCE_OPTIONS: { value: Audience; label: string }[] = [
  { value: "general", label: "Everyone" },
  { value: "students", label: "Students" },
  { value: "professionals", label: "Professionals" },
];
const LEVEL_OPTIONS: { value: ExplanationLevel; label: string }[] = [
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
];

// The title is the start of the prompt, so users never have to type one.
function titleFromPrompt(prompt: string): string {
  const oneLine = prompt.replace(/\s+/g, " ").trim();
  return oneLine.length > TITLE_MAX_LENGTH
    ? `${oneLine.slice(0, TITLE_MAX_LENGTH).trimEnd()}…`
    : oneLine;
}

type Phase =
  | { kind: "idle" }
  | { kind: "working"; step: "creating" | "writing" }
  | { kind: "error"; message: string; projectId: string | null }
  | { kind: "done"; projectId: string; script: Script };

export function CreateVideo() {
  return (
    <>
      <Show when="signed-out">
        <Card className="surface gap-0 py-0 ring-0">
          <CardContent className="flex flex-col items-start gap-5 p-8">
            <p className="text-muted-foreground">Sign in to create your first video.</p>
            <SignInButton>
              <Button className="rounded-full px-6">Sign in</Button>
            </SignInButton>
          </CardContent>
        </Card>
      </Show>
      <Show when="signed-in">
        <CreateForm />
      </Show>
    </>
  );
}

function CreateForm() {
  const { getToken } = useAuth();
  const [prompt, setPrompt] = useState("");
  const [language, setLanguage] = useState<Language>("en");
  const [duration, setDuration] = useState(90);
  const [audience, setAudience] = useState<Audience>("general");
  const [level, setLevel] = useState<ExplanationLevel>("beginner");
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [templateId, setTemplateId] = useState("template1");

  useEffect(() => {
    listTemplates().then(setTemplates).catch(() => setTemplates([]));
  }, []);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  // Keeps the project from the first attempt, so "Try again" never creates a duplicate.
  const [projectId, setProjectId] = useState<string | null>(null);

  const trimmed = prompt.trim();
  const busy = phase.kind === "working";
  const canSubmit = trimmed.length > 0 && prompt.length <= PROMPT_MAX && !busy;

  async function run(): Promise<void> {
    setPhase({ kind: "working", step: "creating" });
    let id = projectId;
    try {
      const token = await getToken();
      if (!token) throw new Error("Your session has expired. Please sign in again.");

      if (!id) {
        const project = await createProject(token, {
          title: titleFromPrompt(trimmed),
          topic: trimmed,
          template_id: templateId,
          language,
          duration_seconds: duration,
          audience,
          explanation_level: level,
        });
        id = project.id;
        setProjectId(id);
      }

      setPhase({ kind: "working", step: "writing" });
      const script = await generateScript(token, id);
      setPhase({ kind: "done", projectId: id, script });
    } catch (error) {
      setPhase({
        kind: "error",
        message: error instanceof Error ? error.message : "Something went wrong.",
        projectId: id,
      });
    }
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (canSubmit) void run();
  }

  // After a finished script, the user can start a new video from scratch.
  function startOver() {
    setPrompt("");
    setProjectId(null);
    setPhase({ kind: "idle" });
  }

  if (phase.kind === "done") {
    return (
      <div className="flex flex-col gap-10">
        <Card className="surface gap-0 py-0 ring-0">
          <CardContent className="p-7 sm:p-9">
            <ScriptView script={phase.script} />
          </CardContent>
        </Card>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" className="rounded-full px-5" render={<Link href={`/projects/${phase.projectId}`} />}>
            Open project
          </Button>
          <Button onClick={startOver} className="rounded-full px-5">
            <Plus /> Create another video
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6" noValidate>
      <Card className="surface gap-0 py-0 ring-0">
        <CardContent className="flex flex-col gap-4 p-6 sm:p-7">
          <Label htmlFor="prompt" className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Your idea
          </Label>
          <Textarea
            id="prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={6}
            disabled={busy}
            placeholder="For example: How does a vaccine teach your body to fight a virus?"
            className="min-h-40 resize-none border-0 bg-transparent px-0 py-0 text-base leading-relaxed shadow-none focus-visible:ring-0 placeholder:text-muted-foreground/60"
          />
          <div className="flex items-center justify-between border-t border-border pt-4 text-xs text-muted-foreground">
            <span>Any topic, concept or question works.</span>
            <span className={prompt.length > PROMPT_MAX ? "text-destructive" : ""}>
              {prompt.length}/{PROMPT_MAX}
            </span>
          </div>
        </CardContent>
      </Card>

      {templates.length > 0 && (
        <fieldset disabled={busy} className="flex flex-col gap-3">
          <legend className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Style
          </legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {templates.map((t) => {
              const selected = t.id === templateId;
              return (
                <label
                  key={t.id}
                  className={`flex cursor-pointer flex-col gap-1.5 rounded-xl border p-4 transition-colors ${
                    selected ? "border-primary bg-accent/50" : "border-border bg-surface hover:border-primary/40"
                  }`}
                >
                  <input
                    type="radio"
                    name="template"
                    value={t.id}
                    checked={selected}
                    onChange={() => setTemplateId(t.id)}
                    className="sr-only"
                  />
                  <span className="text-sm font-semibold">{t.name}</span>
                  <span className="text-xs leading-relaxed text-muted-foreground">{t.description}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      <Card className="surface gap-0 py-0 ring-0">
        <CardContent className="grid grid-cols-1 gap-6 p-6 sm:grid-cols-2 sm:p-7">
          <OptionField label="Language">
            <SelectBox
              value={language}
              disabled={busy}
              onChange={(v) => setLanguage(v as Language)}
              options={LANGUAGE_OPTIONS}
            />
          </OptionField>
          <OptionField label="Length">
            <SelectBox
              value={String(duration)}
              disabled={busy}
              onChange={(v) => setDuration(Number(v))}
              options={DURATION_CHOICES.map((s) => ({ value: String(s), label: `${s} seconds` }))}
            />
          </OptionField>
          <OptionField label="Audience">
            <SelectBox
              value={audience}
              disabled={busy}
              onChange={(v) => setAudience(v as Audience)}
              options={AUDIENCE_OPTIONS}
            />
          </OptionField>
          <OptionField label="Level">
            <SelectBox
              value={level}
              disabled={busy}
              onChange={(v) => setLevel(v as ExplanationLevel)}
              options={LEVEL_OPTIONS}
            />
          </OptionField>
        </CardContent>
      </Card>

      {busy && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
          <Loader2 className="size-4 animate-spin" />
          {phase.step === "creating"
            ? "Saving your project…"
            : "Writing the script. This can take up to two minutes when the AI is busy."}
        </p>
      )}

      {phase.kind === "error" && (
        <div className="rounded-xl border border-destructive/25 bg-destructive/5 px-5 py-4 text-sm">
          <p className="font-medium text-destructive">{phase.message}</p>
          <p className="mt-1 text-muted-foreground">
            {phase.projectId
              ? "Your project was saved. You can try the script again."
              : "Nothing was saved. You can try again."}
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" size="lg" disabled={!canSubmit} className="h-11 rounded-full px-8">
          {busy ? (
            "Working…"
          ) : phase.kind === "error" ? (
            <>
              <RotateCcw /> Try again
            </>
          ) : (
            <>
              Create video script <ArrowRight />
            </>
          )}
        </Button>
        {phase.kind === "error" && phase.projectId && (
          <Button variant="link" render={<Link href={`/projects/${phase.projectId}`} />}>
            Open project
          </Button>
        )}
      </div>
    </form>
  );
}

function OptionField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5">
      <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function SelectBox({
  value,
  onChange,
  options,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  disabled?: boolean;
}) {
  const current = options.find((o) => o.value === value)?.label;
  return (
    <Select value={value} onValueChange={(v) => v && onChange(v)} disabled={disabled}>
      <SelectTrigger className="h-10 w-full bg-background">
        <SelectValue>{current}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
