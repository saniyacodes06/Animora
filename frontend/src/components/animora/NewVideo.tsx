"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useAnimoraApi } from "@/lib/animora-api";
import { PasteScript } from "./PasteScript";
import { ArrowIcon, Card, DuoHeading, ErrorNote, FieldLabel, SelectField, Spinner } from "./ui";

const MAX = 2000;
const EXAMPLES = ["How does RAG work?", "Why is the sky blue?", "What is compound interest?"];
const LANGUAGES = ["English", "Hindi", "Marathi"] as const;
const LENGTHS = ["60 seconds", "90 seconds", "3 minutes"] as const;
const AUDIENCES = ["Everyone", "Students", "Professionals"] as const;
const LEVELS = ["Beginner", "Intermediate", "Expert"] as const;

// Each style can point at a template pack (templates/<id>). Change the ids to match yours.
const STYLES = [
  { label: "Shapes", templateId: "template1" },
  { label: "Sketch", templateId: "template2" },
  { label: "Kinetic type", templateId: "template1" },
] as const;

const STEPS = [
  { n: "01", title: "Write", body: "Gemini drafts a narrated script tuned to your audience and length." },
  { n: "02", title: "Storyboard", body: "The script is split into scenes, each with its own visual idea." },
  { n: "03", title: "Animate", body: "Every scene comes to life with motion, captions and voice." },
];

/** Short project title from the idea: first sentence, at most 80 characters. */
function titleFrom(idea: string) {
  const first = idea.trim().split(/(?<=[.?!])\s|\n/)[0].replace(/[?.!]+$/, "");
  return first.length > 80 ? `${first.slice(0, 77).trimEnd()}…` : first;
}

export function NewVideo() {
  const api = useAnimoraApi();
  const router = useRouter();
  const [idea, setIdea] = useState("");
  const [language, setLanguage] = useState<string>("English");
  const [length, setLength] = useState<string>("90 seconds");
  const [audience, setAudience] = useState<string>("Everyone");
  const [level, setLevel] = useState<string>("Beginner");
  const [style, setStyle] = useState<string>("Shapes");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<"topic" | "script">("topic");
  const templateId = STYLES.find((s) => s.label === style)?.templateId;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (source === "script") return; // the script tab has its own buttons
    if (!idea.trim()) {
      setError("Write an idea first, or pick one of the examples.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const project = await api.createProject({
        title: titleFrom(idea),
        topic: idea.trim(),
        settings: { language, length, audience, level, animationStyle: style, templateId },
      });
      router.push(`/videos/${project.id}?generate=1`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex max-w-[1248px] flex-col gap-8 px-6 pt-10 pb-20">
      {/* Hero */}
      <section className="relative flex flex-wrap items-center gap-10 overflow-hidden rounded-[28px] bg-brand px-14 pt-14 pb-12 text-on-brand max-sm:px-7 max-sm:pt-10">
        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-2">
          <span className="ml-1.5 font-medium italic text-[40px] leading-none max-sm:text-[30px]">Explain anything</span>
          <h1 className="m-0 font-extrabold tracking-tight text-[72px] leading-[0.95] uppercase max-sm:text-5xl">
            In Motion.
          </h1>
          <p className="mt-4 mb-0 max-w-[520px] text-[17px] leading-relaxed text-on-brand-muted">
            Type an idea. Animora writes the script, breaks it into scenes and animates every one — in about a minute.
          </p>
        </div>
        <HeroArt />
      </section>

      {/* Idea + style */}
      <form onSubmit={onSubmit} className="flex flex-wrap items-start gap-6">
        <Card className="flex min-w-0 flex-[999_1_626px] flex-col gap-5">
          <div role="tablist" aria-label="How to start" className="flex gap-1 self-start rounded-full bg-blush-soft p-1">
            {(["topic", "script"] as const).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={source === t} onClick={() => setSource(t)}
                className={`min-h-10 cursor-pointer rounded-full px-4 text-[13px] font-semibold transition-colors ${
                  source === t ? "bg-brand text-on-brand" : "text-brand-dark hover:bg-blush"}`}>
                {t === "topic" ? "Describe a topic" : "Paste a script"}
              </button>
            ))}
          </div>
          <DuoHeading script="Your" title={source === "topic" ? "Idea" : "Script"} />
          {source === "script" ? (
            <PasteScript settings={{ language, length, audience, level, animationStyle: style, templateId }} onLanguage={setLanguage} />
          ) : (
          <>
          <label htmlFor="idea" className="text-sm text-muted-strong">
            What would you like to explain? A topic, a question, or a few sentences.
          </label>
          <textarea
            id="idea"
            value={idea}
            maxLength={MAX}
            onChange={(e) => {
              setIdea(e.target.value.slice(0, MAX));
              if (error) setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
            }}
            placeholder="For example: How does a vaccine teach your body to fight a virus?"
            className="min-h-40 w-full resize-y rounded-2xl border-[1.5px] border-line bg-paper p-[18px] text-[17px] leading-[1.55] text-ink placeholder:text-muted/70 focus:border-brand focus:shadow-[0_0_0_3px_rgba(179,25,31,.15)] focus:outline-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => {
                    setIdea(ex);
                    setError(null);
                  }}
                  className="min-h-10 cursor-pointer rounded-full border border-line-strong bg-chip px-3.5 py-2.5 text-[13px] font-medium text-brand-dark transition-colors hover:border-brand hover:bg-brand hover:text-on-brand"
                >
                  {ex}
                </button>
              ))}
            </div>
            <span className="text-[13px] text-muted tabular-nums">
              {idea.length}/{MAX}
            </span>
          </div>
          {error && <ErrorNote>{error}</ErrorNote>}
          </>
          )}
        </Card>

        <Card className="flex min-w-0 flex-[1_1_386px] flex-col gap-[18px]">
          <DuoHeading script="The" title="Style" />
          <div className="grid grid-cols-2 gap-3.5">
            <SelectField label="Language" options={LANGUAGES} value={language} onChange={(e) => setLanguage(e.target.value)} />
            <SelectField label="Length" options={LENGTHS} value={length} onChange={(e) => setLength(e.target.value)} />
            <SelectField label="Audience" options={AUDIENCES} value={audience} onChange={(e) => setAudience(e.target.value)} />
            <SelectField label="Level" options={LEVELS} value={level} onChange={(e) => setLevel(e.target.value)} />
          </div>
          <FieldLabel>Animation style</FieldLabel>
          <div role="group" aria-label="Animation style" className="grid grid-cols-3 gap-2.5">
            {STYLES.map(({ label }) => {
              const on = style === label;
              return (
                <button
                  key={label}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setStyle(label)}
                  className={`min-h-12 cursor-pointer rounded-xl border-[1.5px] p-2 text-[13px] font-semibold transition-colors ${
                    on ? "border-brand bg-brand text-on-brand" : "border-line-strong bg-paper text-muted-strong hover:border-brand"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {source === "topic" && <button
            type="submit"
            disabled={busy}
            className="mt-1.5 flex h-14 cursor-pointer items-center justify-center gap-2.5 rounded-full bg-brand text-base font-semibold text-on-brand transition-colors hover:bg-brand-dark disabled:cursor-wait disabled:opacity-70"
          >
            {busy ? (
              <>
                <Spinner className="border-on-brand/30 border-t-on-brand" /> Creating…
              </>
            ) : (
              <>
                Generate scenes <ArrowIcon />
              </>
            )}
          </button>}
        </Card>
      </form>

      {/* How it works */}
      <section className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4">
        {STEPS.map((s) => (
          <div key={s.n} className="flex flex-col gap-2.5 rounded-[20px] bg-brand p-6 text-on-brand">
            <span className="font-extrabold tracking-tight text-[28px] leading-none">{s.n}</span>
            <strong className="text-[17px]">{s.title}</strong>
            <span className="text-sm leading-[1.55] text-on-brand-muted">{s.body}</span>
          </div>
        ))}
      </section>
    </main>
  );
}

function HeroArt() {
  return (
    <div aria-hidden="true" className="relative h-[260px] min-w-[280px] flex-[1_1_300px] max-sm:hidden">
      <div className="absolute top-5 left-2.5 h-[140px] w-[200px] animate-float-a rounded-2xl bg-on-brand p-2.5 shadow-[0_18px_40px_rgba(60,0,0,.3)]">
        <div className="flex size-full items-end justify-center gap-2 rounded-[10px] bg-blush p-3.5">
          {["bg-brand", "bg-brand-dark", "bg-brand", "bg-brand-dark"].map((c, i) => (
            <div key={i} className={`w-4 animate-grow rounded ${c}`} style={{ animationDelay: `${i * 0.4}s` }} />
          ))}
        </div>
      </div>
      <div className="absolute right-0 bottom-0 h-[150px] w-[190px] animate-float-b rounded-2xl bg-on-brand p-2.5 shadow-[0_18px_40px_rgba(60,0,0,.3)]">
        <div className="relative flex size-full items-center justify-center rounded-[10px] bg-brand-dark">
          <div className="size-[70px] animate-spin-slow rounded-full border-[3px] border-dashed border-blush" />
          <div className="absolute size-[26px] animate-pulse-soft rounded-full bg-on-brand" />
        </div>
      </div>
    </div>
  );
}
