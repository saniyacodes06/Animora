"use client";

import { useAuth } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  createProject,
  DEFAULT_DURATION_SECONDS,
  LANGUAGE_OPTIONS,
  MAX_DURATION_SECONDS,
  MIN_DURATION_SECONDS,
  type Language,
} from "@/lib/projects-api";

const TITLE_MAX = 120;
const TOPIC_MAX = 2000;

export function ProjectCreateForm({ onCreated }: { onCreated?: () => void }) {
  const { getToken } = useAuth();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [topic, setTopic] = useState("");
  const [language, setLanguage] = useState<Language>("en");
  const [duration, setDuration] = useState(DEFAULT_DURATION_SECONDS);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmedTitle = title.trim();
  const titleError =
    trimmedTitle.length === 0
      ? "Title is required."
      : trimmedTitle.length > TITLE_MAX
        ? `Title must be ${TITLE_MAX} characters or fewer.`
        : null;
  const topicError =
    topic.length > TOPIC_MAX ? `Topic must be ${TOPIC_MAX} characters or fewer.` : null;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (titleError || topicError) return;

    setSubmitting(true);
    setError(null);
    try {
      const token = await getToken();
      if (!token) throw new Error("Your session has expired. Please sign in again.");
      const project = await createProject(token, {
        title: trimmedTitle,
        topic: topic.trim(),
        language,
        duration_seconds: duration,
      });
      onCreated?.();
      router.push(`/projects/${project.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create project.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Title</span>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={TITLE_MAX + 20}
          className="rounded-md border border-zinc-300 px-3 py-2"
          aria-invalid={titleError ? true : undefined}
        />
        {titleError && <span className="text-red-700">{titleError}</span>}
      </label>

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Topic or prompt (optional)</span>
        <textarea
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          rows={3}
          className="rounded-md border border-zinc-300 px-3 py-2"
        />
        {topicError && <span className="text-red-700">{topicError}</span>}
      </label>

      <div className="grid grid-cols-2 gap-4">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Language</span>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as Language)}
            className="rounded-md border border-zinc-300 px-3 py-2"
          >
            {LANGUAGE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Duration (seconds)</span>
          <input
            type="number"
            min={MIN_DURATION_SECONDS}
            max={MAX_DURATION_SECONDS}
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
            className="rounded-md border border-zinc-300 px-3 py-2"
          />
          <span className="text-zinc-500">
            {MIN_DURATION_SECONDS}–{MAX_DURATION_SECONDS} seconds (up to 3 minutes)
          </span>
        </label>
      </div>

      {error && <p className="text-red-700">{error}</p>}

      <button
        type="submit"
        disabled={submitting || !!titleError || !!topicError}
        className="w-fit rounded-md bg-zinc-900 px-4 py-2 text-white disabled:opacity-50"
      >
        {submitting ? "Creating…" : "Create project"}
      </button>
    </form>
  );
}
