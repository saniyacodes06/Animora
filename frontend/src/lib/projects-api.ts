import { API_BASE_URL } from "@/lib/config";

export type Language = "en" | "hi" | "mr";
export type Audience = "general" | "students" | "professionals";
export type ExplanationLevel = "beginner" | "intermediate" | "advanced";
export type ProjectStatus = "draft" | "archived";

export type ProjectSettings = {
  template_id: string;
  audience: Audience;
  explanation_level: ExplanationLevel;
  duration_seconds: number;
  language: Language;
  aspect_ratio: "16:9";
  visual_style: "clean";
};

export type Project = ProjectSettings & {
  id: string;
  title: string;
  topic: string;
  status: ProjectStatus;
  created_at: string;
  updated_at: string;
};

export type ProjectCreateInput = Partial<ProjectSettings> & {
  title: string;
  topic?: string;
};

export type ProjectUpdateInput = Partial<ProjectSettings> & {
  title?: string;
  topic?: string;
  status?: ProjectStatus;
};

// Limits and labels for the UI. The backend enforces the same limits.
export const MIN_DURATION_SECONDS = 30;
export const MAX_DURATION_SECONDS = 180;
export const DEFAULT_DURATION_SECONDS = 90;

export const LANGUAGE_OPTIONS: { value: Language; label: string }[] = [
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
  { value: "mr", label: "Marathi" },
];

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function request<T>(
  path: string,
  token: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}/api/v1${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
  });

  if (!response.ok) {
    // Show the backend's own message when it sends one (e.g. "The AI service is busy").
    const body = await response.json().catch(() => null);
    const detail = typeof body?.detail === "string" ? body.detail : null;
    throw new ApiError(
      detail ?? `Request failed (HTTP ${response.status})`,
      response.status,
    );
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function listProjects(
  token: string,
  includeArchived = false,
): Promise<Project[]> {
  const query = includeArchived ? "?include_archived=true" : "";
  return request<Project[]>(`/projects${query}`, token);
}

export function getProject(token: string, id: string): Promise<Project> {
  return request<Project>(`/projects/${id}`, token);
}

export function createProject(
  token: string,
  input: ProjectCreateInput,
): Promise<Project> {
  return request<Project>("/projects", token, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateProject(
  token: string,
  id: string,
  input: ProjectUpdateInput,
): Promise<Project> {
  return request<Project>(`/projects/${id}`, token, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function deleteProject(token: string, id: string): Promise<void> {
  return request<void>(`/projects/${id}`, token, { method: "DELETE" });
}

export type ScriptSection = {
  title: string;
  narration: string;
  on_screen_points: string[];
};

export type Script = {
  id: string;
  version: number;
  model: string;
  created_at: string;
  content: { title: string; sections: ScriptSection[] };
};

export async function generateScript(token: string, projectId: string): Promise<Script> {
  return request<Script>(`/projects/${projectId}/script/generate`, token, { method: "POST" });
}

// Returns null when the project has no script yet (404), instead of throwing.
export async function getLatestScript(token: string, projectId: string): Promise<Script | null> {
  try {
    return await request<Script>(`/projects/${projectId}/script`, token);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export type VideoStatus = "queued" | "rendering" | "done" | "failed";

export type VideoJob = {
  id: string;
  project_id: string;
  status: VideoStatus;
  error: string | null;
  created_at: string;
  updated_at: string;
};

export function createVideo(token: string, projectId: string): Promise<VideoJob> {
  return request<VideoJob>(`/projects/${projectId}/videos`, token, { method: "POST" });
}

export function getVideo(token: string, projectId: string, jobId: string): Promise<VideoJob> {
  return request<VideoJob>(`/projects/${projectId}/videos/${jobId}`, token);
}

// The file endpoint needs the auth header, which a plain <video src> cannot send, so fetch it as a blob.
export async function downloadVideo(token: string, projectId: string, jobId: string): Promise<string> {
  const response = await fetch(`${API_BASE_URL}/api/v1/projects/${projectId}/videos/${jobId}/file`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!response.ok) throw new ApiError(`Request failed (HTTP ${response.status})`, response.status);
  return URL.createObjectURL(await response.blob());
}
