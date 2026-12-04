"use client";

// All backend calls for the Animora screens, with the Clerk token attached.
// If a field name differs in your backend, change it here only.

import { useAuth } from "@clerk/nextjs";
import { useEffect, useMemo, useRef } from "react";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

export type VideoSettings = {
  language?: string;
  length?: string; // "60 seconds" | "90 seconds" | "3 minutes"
  audience?: string;
  level?: string;
  animationStyle?: string;
  templateId?: string;
};

// The screens use display labels; the backend uses codes and integer seconds.
const LANGUAGE_CODE: Record<string, string> = { English: "en", Hindi: "hi", Marathi: "mr" };
const AUDIENCE_CODE: Record<string, string> = { Everyone: "general", Students: "students", Professionals: "professionals" };
const LEVEL_CODE: Record<string, string> = { Beginner: "beginner", Intermediate: "intermediate", Expert: "advanced" };
const LENGTH_SECONDS: Record<string, number> = { "60 seconds": 60, "90 seconds": 90, "3 minutes": 180 };

const label = (map: Record<string, string>, code: string) =>
  Object.keys(map).find((k) => map[k] === code) ?? code;

export type SourceMode = "topic" | "script" | "spec";

function toBackendProject(body: { title: string; topic: string; settings: VideoSettings; sourceMode?: SourceMode }) {
  const s = body.settings;
  return {
    title: body.title,
    topic: body.topic,
    source_mode: body.sourceMode ?? "topic",
    template_id: s.templateId ?? "template1",
    language: LANGUAGE_CODE[s.language ?? "English"] ?? "en",
    duration_seconds: LENGTH_SECONDS[s.length ?? "90 seconds"] ?? 90,
    audience: AUDIENCE_CODE[s.audience ?? "Everyone"] ?? "general",
    explanation_level: LEVEL_CODE[s.level ?? "Beginner"] ?? "beginner",
  };
}

// Backend projects are flat; rebuild the settings object the screens read.
function fromBackendProject(p: Record<string, unknown>): Project {
  const seconds = Number(p.duration_seconds ?? 90);
  return {
    ...(p as unknown as Project),
    settings: {
      language: label(LANGUAGE_CODE, String(p.language)),
      length: seconds === 180 ? "3 minutes" : `${seconds} seconds`,
      audience: label(AUDIENCE_CODE, String(p.audience)),
      level: label(LEVEL_CODE, String(p.explanation_level)),
      templateId: String(p.template_id ?? ""),
    },
  };
}

export type Project = {
  id: string | number;
  title: string;
  topic: string | null;
  status: "draft" | "archived";
  settings: VideoSettings | null;
  created_at?: string;
  updated_at?: string;
};

export type ScriptVersion = {
  id: string | number;
  version?: number;
  origin?: "ai" | "user" | "user+ai";
  content: unknown; // normalised by toScenes()
  created_at?: string;
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** The backend's structured detail, e.g. { code: "language_mismatch", detected, selected } or { errors: [...] }. */
    public detail?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/** What the backend found in a pasted script before anything is made. */
export type TextCheck = {
  errors: string[];
  title: string;
  scenes: { narration: string; hint: string | null }[];
  detected_language: "en" | "hi" | "mr" | null;
  estimated_seconds: number | null;
  numbers: string[];
};

export type PolishSuggestion = { scene: number; before: string; after: string; why: string };

/** A term and how the voice says it. source: who decided (the user, the language lexicon, the AI, or spelled out). */
export type VideoJob = {
  id: string;
  status: "queued" | "rendering" | "done" | "failed";
  error: string | null;
};

export type PronunciationRow = { term: string; spoken: string; source: "you" | "lexicon" | "ai" | "spelled" };

export function useAnimoraApi() {
  const { getToken } = useAuth();
  // Keep the returned object stable even if getToken's identity changes between
  // renders; otherwise effects that depend on `api` would refetch in a loop.
  const tokenRef = useRef(getToken);
  useEffect(() => {
    tokenRef.current = getToken;
  }, [getToken]);

  return useMemo(() => {
    async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
      const token = await tokenRef.current();
      // Without a token the backend answers "Missing bearer token"; say what to do instead.
      if (!token) throw new ApiError(401, "Please sign in to continue.");
      let res: Response;
      try {
        res = await fetch(`${API_BASE}/api/v1${path}`, {
          ...init,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            ...init.headers,
          },
        });
      } catch {
        throw new ApiError(0, "Couldn't reach the Animora server. Check that the backend is running.");
      }
      if (!res.ok) {
        let message = `Request failed (HTTP ${res.status})`;
        let detail: Record<string, unknown> | undefined;
        try {
          const body = await res.json();
          if (typeof body?.detail === "string") message = body.detail;
          else if (body?.detail && typeof body.detail === "object") {
            detail = body.detail;
            if (Array.isArray(body.detail.errors)) message = body.detail.errors.join("\n");
            else if (typeof body.detail.message === "string") message = body.detail.message;
          }
        } catch {
          /* not JSON */
        }
        throw new ApiError(res.status, message, detail);
      }
      return (res.status === 204 ? undefined : await res.json()) as T;
    }

    return {
      listProjects: async (includeArchived = false) =>
        (await request<Record<string, unknown>[]>(`/projects${includeArchived ? "?include_archived=true" : ""}`)).map(
          fromBackendProject,
        ),
      getProject: async (id: string) =>
        fromBackendProject(await request<Record<string, unknown>>(`/projects/${encodeURIComponent(id)}`)),
      createProject: async (body: { title: string; topic: string; settings: VideoSettings; sourceMode?: SourceMode }) =>
        fromBackendProject(
          await request<Record<string, unknown>>("/projects", {
            method: "POST",
            body: JSON.stringify(toBackendProject(body)),
          }),
        ),
      updateProject: async (id: string, patch: Record<string, unknown>) =>
        fromBackendProject(
          await request<Record<string, unknown>>(`/projects/${encodeURIComponent(id)}`, {
            method: "PATCH",
            body: JSON.stringify(patch),
          }),
        ),
      /** Errors, detected language, estimated length and stated numbers for a pasted script. No AI. */
      checkText: (id: string, text: string, mode: "script" | "spec") =>
        request<TextCheck>(`/projects/${encodeURIComponent(id)}/script/check-text`, {
          method: "POST",
          body: JSON.stringify({ text, mode }),
        }),
      /** Makes the script from pasted text. 409 with detail.code "language_mismatch" asks the user first. */
      fromText: (id: string, text: string, mode: "script" | "spec", keepLanguage = false) =>
        request<ScriptVersion>(`/projects/${encodeURIComponent(id)}/script/from-text`, {
          method: "POST",
          body: JSON.stringify({ text, mode, keep_language: keepLanguage }),
        }),
      suggestPolish: (id: string, text: string) =>
        request<PolishSuggestion[]>(`/projects/${encodeURIComponent(id)}/script/suggest`, {
          method: "POST",
          body: JSON.stringify({ text, mode: "script" }),
        }),
      specPrompt: async (templateId: string, language: string) =>
        (await request<{ prompt: string }>(
          `/templates/${encodeURIComponent(templateId)}/spec-prompt?language=${encodeURIComponent(language)}`,
        )).prompt,
      /** Saves one scene's narration and slots as a new script version. */
      editScene: (id: string, index: number, body: { narration?: string; slots?: Record<string, string> }) =>
        request<ScriptVersion>(`/projects/${encodeURIComponent(id)}/script/scenes/${index}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        }),
      /** Terms to check in the text (or the latest script when text is omitted). */
      detectPronunciations: (id: string, text?: string) =>
        request<PronunciationRow[]>(`/projects/${encodeURIComponent(id)}/pronunciations/detect`, {
          method: "POST",
          body: JSON.stringify({ text: text ?? null }),
        }),
      /** Replaces the project's own entries (max 50). */
      savePronunciations: (id: string, entries: { term: string; spoken: string }[]) =>
        request<{ term: string; spoken: string }[]>(`/projects/${encodeURIComponent(id)}/pronunciations`, {
          method: "PUT",
          body: JSON.stringify(entries),
        }),
      /** The voice saying one spoken form, as an object URL to play. */
      previewPronunciation: async (id: string, spoken: string) => {
        const token = await tokenRef.current();
        if (!token) throw new ApiError(401, "Please sign in to continue.");
        const res = await fetch(`${API_BASE}/api/v1/projects/${encodeURIComponent(id)}/pronunciations/preview`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ spoken }),
        });
        if (!res.ok) throw new ApiError(res.status, "Couldn't play the preview.");
        return URL.createObjectURL(await res.blob());
      },
      makeVideo: (id: string) => request<VideoJob>(`/projects/${encodeURIComponent(id)}/videos`, { method: "POST" }),
      getVideo: (id: string, jobId: string) =>
        request<VideoJob>(`/projects/${encodeURIComponent(id)}/videos/${encodeURIComponent(jobId)}`),
      /** The MP4 as an object URL: a plain <video src> can't send the auth header. */
      videoFile: async (id: string, jobId: string) => {
        const token = await tokenRef.current();
        if (!token) throw new ApiError(401, "Please sign in to continue.");
        const res = await fetch(`${API_BASE}/api/v1/projects/${encodeURIComponent(id)}/videos/${encodeURIComponent(jobId)}/file`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (!res.ok) throw new ApiError(res.status, "Couldn't load the video.");
        return URL.createObjectURL(await res.blob());
      },
      generateScript: (id: string) =>
        request<ScriptVersion>(`/projects/${encodeURIComponent(id)}/script/generate`, { method: "POST" }),
      /** Latest script, or null when the project has none yet. */
      getScript: async (id: string) => {
        try {
          return await request<ScriptVersion>(`/projects/${encodeURIComponent(id)}/script`);
        } catch (e) {
          if (e instanceof ApiError && e.status === 404) return null;
          throw e;
        }
      },
    };
  }, []);
}

/* ---------- script content → scenes for the UI ---------- */

export type UiScene = {
  title: string;
  caption: string;
  narration: string;
  start: number; // seconds
  end: number;
  visual: string; // short label shown in the animated preview
};

type RawScene = {
  type?: string;
  title?: string;
  duration?: number;
  narration?: string;
  caption?: string;
  slots?: Record<string, string>;
};

const firstSentence = (s: string) => (s.match(/^.*?[.!?](\s|$)/)?.[0] ?? s).trim();
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Accepts the template-engine shape ({ scenes: [{ type, duration, narration, slots }] })
 * and simpler shapes ({ scenes: [{ title, narration, duration }] }). Returns [] if unknown.
 */
export function toScenes(content: unknown): UiScene[] {
  const raw = (content as { scenes?: RawScene[] } | null)?.scenes;
  if (!Array.isArray(raw)) return [];
  let t = 0;
  return raw.map((s, i) => {
    const slots = s.slots ?? {};
    const narration = (s.narration ?? "").trim();
    const duration = typeof s.duration === "number" && s.duration > 0 ? s.duration : 10;
    const stat = slots.number ? `${slots.number} ${slots.label ?? ""}`.trim() : "";
    const title = s.title || slots.tag || slots.headline || stat || (s.type ? cap(s.type) : `Scene ${i + 1}`);
    const caption = s.caption || slots.caption || slots.headline || stat || slots.board || firstSentence(narration);
    // Short word for the animated preview: the stat, else the title's first word if it fits, else the scene number.
    const word = (slots.number || title.split(/\s+/)[0] || "").replace(/[^\p{L}\p{N}%$.]/gu, "");
    const visual = (word.length && word.length <= 7 ? word : String(i + 1).padStart(2, "0")).toUpperCase();
    const niceTitle = title === title.toUpperCase() ? cap(title.toLowerCase()) : title; // "WHAT HAPPENED" → "What happened"
    const scene = { title: niceTitle, caption, narration, start: t, end: t + duration, visual };
    t += duration;
    return scene;
  });
}

export const formatTime = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

/** Expected scene count for a length setting, used for placeholders while generating. */
export const expectedScenes = (length?: string) => (length?.startsWith("60") ? 4 : length?.startsWith("3") ? 10 : 6);

export const LANGUAGE_LABEL: Record<string, string> = { en: "English", hi: "Hindi", mr: "Marathi" };
export const languageCode = (labelText: string) => LANGUAGE_CODE[labelText] ?? "en";

export const settingsLine = (s: VideoSettings | null | undefined) =>
  [s?.length, s?.language, s?.audience, s?.level, s?.animationStyle].filter(Boolean).join(" · ");
